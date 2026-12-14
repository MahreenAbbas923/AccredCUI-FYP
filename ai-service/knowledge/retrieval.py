import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

from ingestion.dataset import read_json

MODES = ("hybrid", "semantic", "bm25")
SECTIONS = ("course_information", "prerequisites", "objectives", "contents", "unit", "clo", "assessment", "references")
STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have", "in", "into", "is", "it", "its", "of", "on", "or",
    "that", "the", "their", "this", "to", "was", "were", "which", "with", "using", "use", "what", "how", "about", "course", "courses",
}
CODE_PATTERN = re.compile(r"\b([A-Za-z]{2,4})\s*[-_]?\s*(\d{3})\b")
TOKEN_PATTERN = re.compile(r"[a-z0-9]+(?:[+#]+|(?:[.\-/][a-z0-9]+)+)?")


def course_prefixes(chunks):
    prefixes = {chunk["course_code"][:3] for chunk in chunks if chunk.get("course_code")}
    for chunk in chunks:
        prefixes.update(match.group(1) for match in CODE_PATTERN.finditer(chunk["text"]) if match.group(1).isupper())
    return {prefix.lower() for prefix in prefixes}


def tokenize(text, prefixes=frozenset()):
    def join_code(match):
        prefix = match.group(1).lower()
        return f"{prefix}{match.group(2)}" if prefix in prefixes or match.group(1).isupper() else match.group(0)

    text = CODE_PATTERN.sub(join_code, text or "").lower().replace("’", "'")
    tokens = []
    for token in TOKEN_PATTERN.findall(text):
        if token in STOPWORDS:
            continue
        tokens.append(token)
        if re.search(r"[.\-/]", token):
            tokens += [part for part in re.split(r"[.\-/]", token) if len(part) > 1 and part not in STOPWORDS]
    return tokens


def build_bm25(chunks, k1=1.5, b=0.75):
    prefixes = course_prefixes(chunks)
    postings, lengths = defaultdict(dict), {}
    for chunk in chunks:
        counts = Counter(tokenize(chunk["text"], prefixes))
        lengths[chunk["chunk_id"]] = sum(counts.values())
        for term, count in counts.items():
            postings[term][chunk["chunk_id"]] = count
    total = len(lengths)
    return {"postings": postings, "lengths": lengths, "avgdl": sum(lengths.values()) / total if total else 0,
            "n": total, "k1": k1, "b": b, "prefixes": prefixes}


def bm25_rank(index, query, allowed, limit):
    scores = defaultdict(float)
    for term in set(tokenize(query, index["prefixes"])):
        docs = index["postings"].get(term)
        if not docs:
            continue
        idf = math.log(1 + (index["n"] - len(docs) + 0.5) / (len(docs) + 0.5))
        for chunk_id, tf in docs.items():
            if chunk_id not in allowed:
                continue
            norm = index["k1"] * (1 - index["b"] + index["b"] * index["lengths"][chunk_id] / index["avgdl"])
            scores[chunk_id] += idf * tf * (index["k1"] + 1) / (tf + norm)
    return sorted(scores.items(), key=lambda item: (-item[1], item[0]))[:limit]


def reciprocal_rank_fusion(rankings, k=60, weights=None):
    weights = weights or {}
    fused, ranks = defaultdict(float), defaultdict(dict)
    for name, ranking in rankings.items():
        for rank, (chunk_id, _) in enumerate(ranking, start=1):
            fused[chunk_id] += weights.get(name, 1.0) / (k + rank)
            ranks[chunk_id][name] = rank
    return [(chunk_id, score, ranks[chunk_id]) for chunk_id, score in sorted(fused.items(), key=lambda item: (-item[1], item[0]))]


def version_matches(wanted, actual):
    try:
        return actual is not None and float(wanted) == float(actual)
    except ValueError:
        return wanted == actual


def matching_sources(chunk, filters):
    versions, programs = filters.get("versions"), filters.get("programs")
    matched = []
    for source in chunk["sources"]:
        if versions and not any(version_matches(v, source["cdf_version"]) for v in versions):
            continue
        occurrences = [o for o in source["occurrences"] if not programs or o["program"] in programs]
        if occurrences:
            matched.append(dict(source, occurrences=occurrences))
    return matched


def normalize_filters(courses=None, programs=None, versions=None, sections=None):
    unknown = sorted(set(sections or ()) - set(SECTIONS))
    if unknown:
        raise ValueError(f"unknown section(s) {unknown}; choose from {list(SECTIONS)}")
    return {
        "courses": {re.sub(r"[\s_-]", "", c).upper() for c in courses or ()},
        "programs": {p.upper() for p in programs or ()},
        "versions": set(versions or ()),
        "sections": set(sections or ()),
    }


def filter_chunks(chunks, filters):
    allowed = {}
    for chunk in chunks:
        if filters["courses"] and chunk["course_code"] not in filters["courses"]:
            continue
        if filters["sections"] and chunk["section_type"] not in filters["sections"]:
            continue
        sources = matching_sources(chunk, filters)
        if sources:
            allowed[chunk["chunk_id"]] = sources
    return allowed


def variant_map(chunks):
    groups = defaultdict(list)
    for chunk in chunks:
        groups[(chunk["course_code"], chunk["section_type"], chunk["section_key"])].append(chunk)
    return groups


def describe(chunk, sources, variants):
    return {
        "chunk_id": chunk["chunk_id"], "content_hash": chunk["content_hash"], "course_code": chunk["course_code"], "course_title": chunk["course_title"],
        "section_type": chunk["section_type"], "section_key": chunk["section_key"], "text": chunk["text"],
        "sources": [{"document_id": s["document_id"], "cdf_version": s["cdf_version"], "extraction_status": s["extraction_status"], "pages": s["pages"],
                     "programs": sorted({o["program"] for o in s["occurrences"]}), "files": [o["file_path"] for o in s["occurrences"]]} for s in sources],
        "quality_flags": chunk.get("quality_flags", []),
        "variant_count": len(variants),
        "other_variants": [{"chunk_id": v["chunk_id"], "cdf_versions": v["cdf_versions"], "programs": v["programs"],
                            "document_ids": sorted(s["document_id"] for s in v["sources"])} for v in variants if v["chunk_id"] != chunk["chunk_id"]],
    }


def retrieve(query, corpus, mode="hybrid", top_k=5, filters=None, vector_search=None, embed_query=None, rrf_k=60, candidates=50, weights=None):
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}")
    if top_k < 1 or candidates < 1 or rrf_k < 0:
        raise ValueError("top_k and candidates must be positive and rrf_k non-negative")
    filters = filters or normalize_filters()
    chunks = {chunk["chunk_id"]: chunk for chunk in corpus["chunks"]}
    allowed = filter_chunks(corpus["chunks"], filters)
    response = {"query": query, "mode": mode, "top_k": top_k, "filters": {k: sorted(v) for k, v in filters.items()}, "candidates_after_filters": len(allowed),
                "results": []}
    if not allowed:
        response["reason"] = "no chunks match the filters"
        return response
    rankings = {}
    if mode in ("semantic", "hybrid"):
        rankings["semantic"] = vector_search(embed_query(query), sorted(allowed), max(candidates, top_k))
    if mode in ("bm25", "hybrid"):
        rankings["bm25"] = bm25_rank(corpus["bm25"], query, allowed, max(candidates, top_k))
    scores = {name: dict(ranking) for name, ranking in rankings.items()}
    if mode == "hybrid":
        ordered = reciprocal_rank_fusion(rankings, rrf_k, weights)
    else:
        ordered = [(chunk_id, score, {mode: rank}) for rank, (chunk_id, score) in enumerate(rankings[mode], start=1)]
    variants = variant_map(corpus["chunks"])
    for position, (chunk_id, score, ranks) in enumerate(ordered[:top_k], start=1):
        chunk = chunks[chunk_id]
        result = describe(chunk, allowed[chunk_id], variants[(chunk["course_code"], chunk["section_type"], chunk["section_key"])])
        result.update(rank=position, score=round(score, 6), ranks=ranks,
                      semantic_similarity=round(scores["semantic"][chunk_id], 6) if chunk_id in scores.get("semantic", {}) else None,
                      bm25_score=round(scores["bm25"][chunk_id], 6) if chunk_id in scores.get("bm25", {}) else None)
        response["results"].append(result)
    if not response["results"]:
        response["reason"] = "no query terms matched" if mode == "bm25" else "no results"
    return response


def finish_corpus(chunks, model=None):
    return {"chunks": chunks, "bm25": build_bm25(chunks), "model": model}


def load_corpus_local(processed_dir):
    kb = Path(processed_dir) / "knowledge_base"
    relations = read_json(kb / "relations.json")
    occurrences = {d["document_id"]: [{"program": o["program"], "file_path": o["path"]} for o in d["occurrences"]] for d in relations["documents"]}
    status = {d["document_id"]: d["extraction_status"] for d in relations["documents"]}
    chunks = []
    with open(kb / "chunks.jsonl", encoding="utf-8") as handle:
        for line in handle:
            chunk = json.loads(line)
            chunk["sources"] = [{"document_id": s["document_id"], "cdf_version": s["cdf_version"], "extraction_status": status[s["document_id"]],
                                 "pages": s["pages"], "occurrences": occurrences[s["document_id"]]} for s in chunk["sources"]]
            chunks.append(chunk)
    return finish_corpus(chunks)


def load_corpus_db(conn, model_name):
    with conn.cursor() as cur:
        cur.execute("SELECT model_name, model_revision, dimension FROM kb.embedding_models WHERE model_name = %s ORDER BY created_at DESC LIMIT 1", (model_name,))
        model = cur.fetchone()
        if not model:
            raise SystemExit(f"No embeddings for {model_name} in kb.embedding_models")
        cur.execute("SELECT document_id, program, file_path FROM kb.document_occurrences ORDER BY document_id, file_path")
        occurrences = defaultdict(list)
        for document_id, program, file_path in cur.fetchall():
            occurrences[document_id].append({"program": program, "file_path": file_path})
        cur.execute("""SELECT cs.chunk_id, cs.document_id, cs.pages, d.cdf_version, d.extraction_status
                       FROM kb.chunk_sources cs JOIN kb.source_documents d USING (document_id) ORDER BY cs.chunk_id, cs.document_id""")
        sources = defaultdict(list)
        for chunk_id, document_id, pages, version, status in cur.fetchall():
            sources[chunk_id].append({"document_id": document_id, "cdf_version": version, "extraction_status": status, "pages": list(pages),
                                      "occurrences": occurrences[document_id]})
        cur.execute("""SELECT chunk_id, content_hash, course_code, course_title, section_type, section_key, content, programs, cdf_versions,
                              variant_count, quality_flags FROM kb.chunks ORDER BY chunk_id""")
        chunks = [{"chunk_id": r[0], "content_hash": r[1], "course_code": r[2], "course_title": r[3], "section_type": r[4], "section_key": r[5],
                   "text": r[6], "programs": list(r[7]), "cdf_versions": list(r[8]), "variant_count": r[9], "quality_flags": r[10],
                   "sources": sources[r[0]]} for r in cur.fetchall()]
    conn.rollback()
    return finish_corpus(chunks, {"model_name": model[0], "model_revision": model[1], "dimension": model[2]})


EXACT_SEARCH_SQL = """
SELECT c.chunk_id, max(1 - (e.embedding <=> %(query)s::vector)) AS similarity
FROM kb.chunk_embeddings e JOIN kb.chunks c ON c.content_hash = e.content_hash
WHERE e.model_name = %(model_name)s AND e.model_revision = %(model_revision)s AND c.chunk_id = ANY(%(chunk_ids)s)
GROUP BY c.chunk_id
ORDER BY similarity DESC, c.chunk_id
LIMIT %(limit)s
"""


def db_vector_search(conn, model):
    def search(vector, chunk_ids, limit):
        literal = "[" + ",".join(repr(float(v)) for v in vector) + "]"
        with conn.cursor() as cur:
            cur.execute(EXACT_SEARCH_SQL, {"query": literal, "model_name": model["model_name"], "model_revision": model["model_revision"],
                                           "chunk_ids": chunk_ids, "limit": limit})
            rows = [(chunk_id, float(similarity)) for chunk_id, similarity in cur.fetchall()]
        conn.rollback()
        return rows
    return search


def memory_vector_search(embedding_rows, chunks):
    by_hash = {chunk["content_hash"]: chunk["chunk_id"] for chunk in chunks}
    vectors = defaultdict(list)
    for row in embedding_rows:
        if row["content_hash"] in by_hash:
            vectors[by_hash[row["content_hash"]]].append(row["embedding"])

    def search(vector, chunk_ids, limit):
        scored = [(chunk_id, max(sum(a * b for a, b in zip(vector, v)) for v in vectors[chunk_id])) for chunk_id in chunk_ids if vectors.get(chunk_id)]
        return sorted(scored, key=lambda item: (-item[1], item[0]))[:limit]
    return search


def query_embedder(model):
    def embed(query):
        from .embeddings import token_count
        if token_count(model, query) > model.max_seq_length:
            raise ValueError(f"query exceeds the model's {model.max_seq_length}-token limit")
        return [float(v) for v in model.encode([query], normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False)[0]]
    return embed


def format_text(response, width=220):
    lines = [f"{response['mode']} | top {response['top_k']} | {response['candidates_after_filters']} chunks after filters"]
    if not response["results"]:
        return "\n".join(lines + [f"No results: {response.get('reason', 'none')}"])
    for r in response["results"]:
        parts = [f"rrf {r['score']:.4f}" if response["mode"] == "hybrid" else f"score {r['score']:.4f}"]
        parts += [f"{name} #{rank}" for name, rank in r["ranks"].items()]
        lines.append(f"\n{r['rank']}. {r['chunk_id']}  [{r['section_type']}]  " + " | ".join(parts))
        lines.append("   " + r["text"].replace("\n", " / ")[:width])
        for s in r["sources"]:
            lines.append(f"   source {s['document_id']} V{s['cdf_version']} {s['extraction_status']} pages {s['pages']} {s['programs']}: {'; '.join(s['files'])}")
        if r["other_variants"]:
            lines.append(f"   conflicting variants ({r['variant_count']}): " + "; ".join(f"{v['chunk_id']} V{','.join(v['cdf_versions'])} {v['programs']}" for v in r["other_variants"]))
        if r["quality_flags"]:
            lines.append("   quality flags: " + "; ".join(f"{f['field']}: {f['message']}" for f in r["quality_flags"]))
    context = response.get("graph_context")
    if context is not None:
        lines.append(f"\nGraph context for {', '.join(context['focus_courses']) or 'no course'}:")
        if not context["prerequisites"]:
            lines.append("  no prerequisites recorded for these courses")
        for item in context["prerequisites"]:
            name = item["code"] or item.get("raw")
            lines.append(f"  {item['focus_course']} requires {name} (depth {item['depth']})" + ("" if item["in_dataset"] else " [unresolved: not in dataset]"))
        for r in context["results"]:
            pages = "; ".join(f"{s['document_id']} V{s['cdf_version']} p{s['pages']}" for s in r["sources"])
            lines.append(f"  - {r['chunk_id']}: {r['text'].replace(chr(10), ' / ')[:width]} [{pages}]")
    return "\n".join(lines)
