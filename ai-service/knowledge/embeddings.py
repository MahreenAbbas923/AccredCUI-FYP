import hashlib
import json
import math
import os
import time
from datetime import datetime, timezone
from pathlib import Path

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
DIMENSION = 384
NORM_TOLERANCE = 1e-3
MODEL_FILES = ["*.json", "*.txt", "model.safetensors"]


def load_chunks(kb_dir):
    with open(Path(kb_dir) / "chunks.jsonl", encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


def load_model(model_name=MODEL_NAME, revision="main", local_files_only=False):
    from huggingface_hub import snapshot_download
    from sentence_transformers import SentenceTransformer

    path = snapshot_download(model_name, revision=revision, allow_patterns=MODEL_FILES, local_files_only=local_files_only)
    model = SentenceTransformer(path, device="cpu")
    return model, Path(path).name


def model_dimension(model):
    method = getattr(model, "get_embedding_dimension", None) or model.get_sentence_embedding_dimension
    return method()


def token_count(model, text):
    return len(model.tokenizer(text, add_special_tokens=True, truncation=False)["input_ids"])


def segment_chunk(model, chunk):
    limit = model.max_seq_length
    text = chunk["text"]
    count = token_count(model, text)
    if count <= limit:
        parts = [(text, count)]
    else:
        header, _, body = text.partition("\n")
        pieces, current = [], []
        for word in body.split():
            if current and token_count(model, f"{header}\n{' '.join(current + [word])}") > limit:
                pieces.append(current)
                current = [word]
            else:
                current.append(word)
        if current:
            pieces.append(current)
        parts = [(f"{header}\n{' '.join(words)}", token_count(model, f"{header}\n{' '.join(words)}")) for words in pieces]
    for segment_text, tokens in parts:
        if tokens > limit:
            raise ValueError(f"{chunk['chunk_id']}: segment of {tokens} tokens exceeds the {limit}-token limit")
    return [
        {"chunk_id": chunk["chunk_id"], "content_hash": chunk["content_hash"], "segment_index": index, "segment_count": len(parts),
         "segment_text": segment_text, "token_count": tokens, "full_token_count": count}
        for index, (segment_text, tokens) in enumerate(parts)
    ]


def token_report(model, chunks):
    segments = [segment for chunk in chunks for segment in segment_chunk(model, chunk)]
    full = {s["chunk_id"]: s["full_token_count"] for s in segments}
    lengths = sorted(full.values())
    return {
        "max_seq_length": model.max_seq_length, "chunks": len(chunks), "segments": len(segments),
        "chunks_over_limit": sorted(chunk_id for chunk_id, n in full.items() if n > model.max_seq_length),
        "tokens": {"min": lengths[0], "median": lengths[len(lengths) // 2], "p95": lengths[int(len(lengths) * 0.95)], "max": lengths[-1]} if lengths else None,
    }


def vector_problems(vector, dimension=DIMENSION):
    if len(vector) != dimension:
        return [f"dimension {len(vector)} != {dimension}"]
    if not all(math.isfinite(value) for value in vector):
        return ["non-finite value"]
    norm = math.sqrt(sum(value * value for value in vector))
    return [] if abs(norm - 1) <= NORM_TOLERANCE else [f"norm {norm:.6f} is not 1"]


def output_dir(base, model_name, revision):
    return Path(base) / model_name.split("/")[-1] / revision[:12]


def read_embeddings(path):
    rows, valid_lines, damaged = [], [], 0
    if path.exists():
        with open(path, encoding="utf-8") as handle:
            for line in handle:
                try:
                    rows.append(json.loads(line))
                    valid_lines.append(line if line.endswith("\n") else line + "\n")
                except json.JSONDecodeError:
                    damaged += 1
    if damaged:
        path.write_text("".join(valid_lines), encoding="utf-8")
    return rows, damaged


def generate_embeddings(kb_dir, embeddings_base, model, model_name, revision, batch_size=32, limit=None, progress=print):
    if model_dimension(model) != DIMENSION:
        raise ValueError(f"model dimension {model_dimension(model)} != {DIMENSION}")
    out = output_dir(embeddings_base, model_name, revision)
    out.mkdir(parents=True, exist_ok=True)
    path = out / "embeddings.jsonl"
    existing, damaged = read_embeddings(path)
    done = {(row["content_hash"], row["segment_index"]) for row in existing}
    chunks = load_chunks(kb_dir)
    planned = [segment for chunk in chunks for segment in segment_chunk(model, chunk)]
    pending = [s for s in planned if (s["content_hash"], s["segment_index"]) not in done]
    pending = pending[:limit] if limit else pending
    progress(f"{len(planned)} segments for {len(chunks)} chunks; {len(planned) - len(pending)} already embedded; {len(pending)} to embed"
             + (f"; {damaged} damaged line(s) removed" if damaged else ""))
    started = time.time()
    with open(path, "a", encoding="utf-8") as handle:
        for start in range(0, len(pending), batch_size):
            batch = pending[start:start + batch_size]
            vectors = model.encode([s["segment_text"] for s in batch], batch_size=batch_size, normalize_embeddings=True,
                                   convert_to_numpy=True, show_progress_bar=False)
            stamp = datetime.now(timezone.utc).isoformat()
            for segment, vector in zip(batch, vectors):
                values = [float(value) for value in vector]
                problems = vector_problems(values)
                if problems:
                    raise ValueError(f"{segment['chunk_id']} segment {segment['segment_index']}: {problems}")
                row = {key: segment[key] for key in ("chunk_id", "content_hash", "segment_index", "segment_count", "segment_text", "token_count")}
                row.update(segment_hash=hashlib.sha256(segment["segment_text"].encode()).hexdigest(), model_name=model_name, model_revision=revision,
                           dimension=DIMENSION, normalized=True, embedded_at=stamp, embedding=[round(value, 7) for value in values])
                handle.write(json.dumps(row) + "\n")
            handle.flush()
            os.fsync(handle.fileno())
            progress(f"  {min(start + batch_size, len(pending))}/{len(pending)} embedded ({time.time() - started:.0f}s)")
    manifest = {"model_name": model_name, "model_revision": revision, "dimension": DIMENSION, "max_seq_length": model.max_seq_length,
                "normalized": True, "device": "cpu", "updated_at": datetime.now(timezone.utc).isoformat()}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return {"output": str(out), "planned": len(planned), "embedded_now": len(pending), "remaining": len(planned) - len(done) - len(pending)}


def validate_embeddings(chunks, rows, manifest):
    problems = []
    by_hash = {chunk["content_hash"]: chunk for chunk in chunks}
    seen = {}
    for row in rows:
        key = (row["content_hash"], row["segment_index"])
        if key in seen:
            problems.append(f"duplicate embedding {key}")
        seen[key] = row
        chunk = by_hash.get(row["content_hash"])
        if not chunk:
            problems.append(f"orphan embedding {row['chunk_id']}")
        elif chunk["chunk_id"] != row["chunk_id"]:
            problems.append(f"{row['chunk_id']}: chunk id does not match content hash")
        if (row["model_name"], row["model_revision"]) != (manifest["model_name"], manifest["model_revision"]):
            problems.append(f"{row['chunk_id']}: model metadata differs from manifest")
        if row["token_count"] > manifest["max_seq_length"]:
            problems.append(f"{row['chunk_id']}: {row['token_count']} tokens exceed {manifest['max_seq_length']}")
        problems += [f"{row['chunk_id']}#{row['segment_index']}: {p}" for p in vector_problems(row["embedding"], manifest["dimension"])]
    grouped = {}
    for (content_hash, _), row in seen.items():
        grouped.setdefault(content_hash, []).append(row)
    for chunk in chunks:
        segments = grouped.get(chunk["content_hash"], [])
        count = segments[0]["segment_count"] if segments else 0
        if not segments or sorted(r["segment_index"] for r in segments) != list(range(count)):
            problems.append(f"{chunk['chunk_id']}: missing embedding segments")
    return {"chunks": len(chunks), "embeddings": len(rows), "split_chunks": sum(1 for r in rows if r["segment_index"] == 1),
            "passed": not problems, "problem_count": len(problems), "problems": problems[:50]}


def load_embeddings(embeddings_dir):
    embeddings_dir = Path(embeddings_dir)
    manifest = json.loads((embeddings_dir / "manifest.json").read_text(encoding="utf-8"))
    rows, _ = read_embeddings(embeddings_dir / "embeddings.jsonl")
    return manifest, rows


def latest_embeddings_dir(embeddings_base, model_name=MODEL_NAME):
    folder = Path(embeddings_base) / model_name.split("/")[-1]
    candidates = sorted(folder.glob("*/manifest.json"), key=lambda p: p.stat().st_mtime) if folder.exists() else []
    return candidates[-1].parent if candidates else None
