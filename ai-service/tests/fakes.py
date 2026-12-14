import hashlib
import math


class FakeTokenizer:
    def __call__(self, text, add_special_tokens=True, truncation=False):
        return {"input_ids": [0] * (len(text.split()) + (2 if add_special_tokens else 0))}


class FakeModel:
    def __init__(self, max_seq_length=256, dimension=384):
        self.tokenizer = FakeTokenizer()
        self.max_seq_length = max_seq_length
        self.dimension = dimension
        self.encoded = 0

    def get_embedding_dimension(self):
        return self.dimension


    def encode(self, texts, batch_size=32, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False):
        self.encoded += len(texts)
        vectors = []
        for text in texts:
            seed = hashlib.sha256(text.encode()).digest()
            raw = [(seed[i % 32] + i) % 17 + 1.0 for i in range(self.dimension)]
            norm = math.sqrt(sum(v * v for v in raw))
            vectors.append([v / norm for v in raw])
        return vectors

class LegacyFakeModel(FakeModel):
    get_embedding_dimension = None

    def get_sentence_embedding_dimension(self):
        return self.dimension


def chunk(chunk_id, text, content_hash=None):
    return {"chunk_id": chunk_id, "content_hash": content_hash or hashlib.sha256(text.encode()).hexdigest(), "text": text}
