import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from ingestion.dataset import read_json

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
SCHEMA_FILE = Path(__file__).resolve().parent.parent / "db" / "kb_schema.sql"
TABLES = ["source_documents", "document_occurrences", "chunks", "chunk_sources", "prerequisites", "embedding_models", "chunk_embeddings"]


def read_env(path=ENV_FILE):
    values = {}
    if Path(path).exists():
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def database_url(path=ENV_FILE):
    url = os.environ.get("KB_DATABASE_URL") or read_env(path).get("KB_DATABASE_URL")
    if not url:
        raise SystemExit("KB_DATABASE_URL is not set (ai-service/.env or environment)")
    return url


def connect(url):
    import psycopg

    return psycopg.connect(url, autocommit=False, connect_timeout=15)


def vector_literal(values):
    return "[" + ",".join(repr(float(value)) for value in values) + "]"


def record_hash(record):
    return hashlib.sha256(json.dumps(record, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def build_rows(processed_dir, chunks, relations, manifest=None, embeddings=()):
    processed_dir = Path(processed_dir)
    documents, occurrences = [], []
    for document in relations["documents"]:
        record = read_json(processed_dir / "documents" / f"{document['document_id']}.json")
        documents.append((document["document_id"], document["sha256"], document["course_code"], document["course_title"], document["cdf_version"],
                          document["extraction_status"], document["parser_version"], document["pages"], json.dumps(record, ensure_ascii=False), record_hash(record)))
        occurrences += [(document["document_id"], o["path"], o["program"], o["version_from_name"]) for o in document["occurrences"]]
    chunk_rows, sources = [], []
    for chunk in chunks:
        chunk_rows.append((chunk["chunk_id"], chunk["content_hash"], chunk["course_code"], chunk["course_title"], chunk["section_type"], chunk["section_key"],
                           chunk["text"], json.dumps(chunk["data"], ensure_ascii=False), chunk["programs"], chunk["cdf_versions"], chunk["variant_count"],
                           json.dumps(chunk["quality_flags"], ensure_ascii=False), chunk["char_count"]))
        sources += [(chunk["chunk_id"], source["document_id"], source["pages"]) for source in chunk["sources"]]
    prerequisites = [(p["document_id"], p["course_code"], p["prerequisite_code"], p["prerequisite_code"] or p["raw"], p["prerequisite_title_raw"],
                      p["raw"], p["resolved"], p["title_matches"]) for p in relations["prerequisites"]]
    models, vectors = [], []
    if manifest:
        models.append((manifest["model_name"], manifest["model_revision"], manifest["dimension"], manifest["max_seq_length"], manifest["normalized"]))
        known = {chunk["content_hash"] for chunk in chunks}
        vectors = [(row["content_hash"], row["model_name"], row["model_revision"], row["segment_index"], row["segment_count"], row["segment_text"],
                    row["token_count"], vector_literal(row["embedding"]), row["embedded_at"]) for row in embeddings if row["content_hash"] in known]
    return {"source_documents": documents, "document_occurrences": occurrences, "chunks": chunk_rows, "chunk_sources": sources,
            "prerequisites": prerequisites, "embedding_models": models, "chunk_embeddings": vectors}


COLUMNS = {
    "source_documents": ["document_id", "sha256", "course_code", "course_title", "cdf_version", "extraction_status", "parser_version", "page_count", "record", "record_hash"],
    "document_occurrences": ["document_id", "file_path", "program", "version_from_name"],
    "chunks": ["chunk_id", "content_hash", "course_code", "course_title", "section_type", "section_key", "content", "data", "programs", "cdf_versions",
               "variant_count", "quality_flags", "char_count"],
    "chunk_sources": ["chunk_id", "document_id", "pages"],
    "prerequisites": ["document_id", "course_code", "prerequisite_code", "prerequisite_key", "prerequisite_title_raw", "raw", "resolved", "title_matches"],
    "embedding_models": ["model_name", "model_revision", "dimension", "max_seq_length", "normalized"],
    "chunk_embeddings": ["content_hash", "model_name", "model_revision", "segment_index", "segment_count", "segment_text", "token_count", "embedding", "embedded_at"],
}
CONFLICT = {
    "source_documents": ("document_id", "record_hash"),
    "document_occurrences": ("document_id, file_path", None),
    "chunks": ("chunk_id", "content_hash"),
    "chunk_sources": ("chunk_id, document_id", "pages"),
    "prerequisites": ("document_id, course_code, prerequisite_key", None),
    "embedding_models": ("model_name, model_revision", None),
    "chunk_embeddings": ("content_hash, model_name, model_revision, segment_index", None),
}
UPDATE_EXTRA = {"source_documents": ", updated_at = now()", "chunks": ", updated_at = now()"}


def upsert_sql(table):
    columns = COLUMNS[table]
    keys, changed = CONFLICT[table]
    key_set = {key.strip() for key in keys.split(",")}
    column_list = ", ".join(columns)
    if changed:
        updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in columns if c not in key_set) + UPDATE_EXTRA.get(table, "")
        action = f"DO UPDATE SET {updates} WHERE kb.{table}.{changed} IS DISTINCT FROM EXCLUDED.{changed}"
    else:
        action = "DO NOTHING"
    return f"INSERT INTO kb.{table} ({column_list}) SELECT {column_list} FROM staging_{table} ON CONFLICT ({keys}) {action} RETURNING (xmax = 0) AS inserted"


def check_database(conn):
    with conn.cursor() as cur:
        cur.execute("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
        extension = cur.fetchone()
        cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = 'kb'")
        tables = sorted(row[0] for row in cur.fetchall())
    conn.rollback()
    return {"pgvector": extension[0] if extension else None, "kb_tables": tables, "schema_ready": set(TABLES) <= set(tables)}


def apply_schema(conn, path=SCHEMA_FILE):
    with conn.transaction():
        conn.execute(Path(path).read_text(encoding="utf-8"))


def stale_counts(cur, rows):
    cur.execute("SELECT count(*) FROM kb.chunks WHERE chunk_id NOT IN (SELECT chunk_id FROM staging_chunks)")
    chunks = cur.fetchone()[0]
    cur.execute("SELECT count(*) FROM kb.source_documents WHERE document_id NOT IN (SELECT document_id FROM staging_source_documents)")
    return {"chunks_not_in_current_kb": chunks, "documents_not_in_current_kb": cur.fetchone()[0]}


def import_knowledge_base(conn, rows, prune=False):
    started = datetime.now(timezone.utc)
    counts = {}
    with conn.transaction():
        with conn.cursor() as cur:
            for table in TABLES:
                cur.execute(f"CREATE TEMP TABLE staging_{table} (LIKE kb.{table} INCLUDING DEFAULTS) ON COMMIT DROP")
                with cur.copy(f"COPY staging_{table} ({', '.join(COLUMNS[table])}) FROM STDIN") as copy:
                    for row in rows[table]:
                        copy.write_row(row)
            stale = stale_counts(cur, rows)
            if prune:
                cur.execute("DELETE FROM kb.chunks WHERE chunk_id NOT IN (SELECT chunk_id FROM staging_chunks)")
                cur.execute("DELETE FROM kb.source_documents WHERE document_id NOT IN (SELECT document_id FROM staging_source_documents)")
            for table in TABLES:
                cur.execute(upsert_sql(table))
                results = [row[0] for row in cur.fetchall()]
                inserted = sum(1 for value in results if value)
                counts[table] = {"staged": len(rows[table]), "inserted": inserted, "updated": len(results) - inserted,
                                 "unchanged": len(rows[table]) - len(results)}
            counts["stale"] = stale
            counts["pruned"] = prune
            cur.execute("INSERT INTO kb.import_runs (started_at, counts) VALUES (%s, %s)", (started, json.dumps(counts)))
    return counts
