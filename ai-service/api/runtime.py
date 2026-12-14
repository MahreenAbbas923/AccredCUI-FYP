"""Resources the API loads once and keeps between requests: curriculum graph, retrieval corpus and embedding model."""
import threading
import time
from contextlib import contextmanager
from pathlib import Path

from knowledge import database, embeddings, retrieval
from knowledge import graph as curriculum


class Runtime:
    def __init__(self, settings, graph=None, corpus=None, model=None, vector_rows=None):
        self.settings = settings
        self.graph = graph
        self.corpus = corpus
        self.model = model
        self.vector_rows = vector_rows
        self.memory_search = None
        self.loaded_at = None
        self.load_error = None
        self.generation_lock = threading.Lock()
        self.inflight = set()
        self.inflight_lock = threading.Lock()

    @property
    def processed_dir(self):
        return Path(self.settings.processed_dir)

    @property
    def needs_model(self):
        return self.settings.retrieval_mode != "bm25"

    def load(self):
        """Load everything once. Failures are kept so readiness can report them without exposing details."""
        try:
            self.graph = curriculum.build_graph(self.processed_dir)
            if self.settings.retrieval_source == "local":
                self.corpus = retrieval.load_corpus_local(self.processed_dir)
                if self.needs_model:
                    manifest, rows = embeddings.load_embeddings(embeddings.latest_embeddings_dir(self.processed_dir / "embeddings"))
                    self.vector_rows = rows
                    self.memory_search = retrieval.memory_vector_search(rows, self.corpus["chunks"])
                    self.model, _ = embeddings.load_model(manifest["model_name"], manifest["model_revision"], local_files_only=True)
            else:
                with database.connect(database.database_url()) as conn:
                    conn.read_only = True
                    self.corpus = retrieval.load_corpus_db(conn, embeddings.MODEL_NAME)
                if self.needs_model:
                    self.model, _ = embeddings.load_model(self.corpus["model"]["model_name"], self.corpus["model"]["model_revision"], local_files_only=True)
            self.loaded_at = time.time()
            self.load_error = None
        except Exception as error:  # reported by readiness, never with secrets
            self.load_error = type(error).__name__
        return self

    @property
    def ready(self):
        return self.graph is not None and self.corpus is not None and (self.model is not None or not self.needs_model)

    def embed_texts(self):
        if self.model is None:
            return None
        return lambda texts: self.model.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False)

    @contextmanager
    def retrieval_options(self):
        """Retrieval options for one request. Database mode opens a read-only connection only for this request."""
        options = {"mode": self.settings.retrieval_mode if self.model is not None or not self.needs_model else "bm25"}
        if self.model is not None:
            options["embed_query"] = retrieval.query_embedder(self.model)
        if self.model is None or self.settings.retrieval_source == "local":
            if self.model is not None:
                options["vector_search"] = self.memory_search or retrieval.memory_vector_search(self.vector_rows, self.corpus["chunks"])
            yield options
            return
        with database.connect(database.database_url()) as conn:
            conn.read_only = True
            options["vector_search"] = retrieval.db_vector_search(conn, self.corpus["model"])
            yield options

    @contextmanager
    def claim(self, key):
        """Reject a second identical request while the first one is still running (for example a double click)."""
        with self.inflight_lock:
            if key in self.inflight:
                raise DuplicateRequest()
            self.inflight.add(key)
        try:
            yield
        finally:
            with self.inflight_lock:
                self.inflight.discard(key)


class DuplicateRequest(Exception):
    pass
