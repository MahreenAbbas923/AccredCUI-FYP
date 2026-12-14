import argparse
import sys
from contextlib import contextmanager
import json
from pathlib import Path

import pymupdf

from ingestion.cdf_parser import parse_cdf
from ingestion.dataset import build_index, process_dataset, read_json, write_json
from ingestion.inventory import build_inventory
from ingestion.pdf_document import read_document
from ingestion.quality import build_quality_report, markdown_report
from ingestion.validate import validate_record
from knowledge.base import build_knowledge_base
from knowledge import database, embeddings, retrieval
from knowledge import topics as knowledge_topics

ROOT = Path(__file__).parent
RAW = ROOT / "data" / "raw" / "CDFs"
PROCESSED = ROOT / "data" / "processed"


def extract(pdf_path, output_dir):
    record = parse_cdf(pdf_path)
    record["validation"] = validate_record(record, read_document(pdf_path)["page_text"])
    output = Path(output_dir) / f"{Path(pdf_path).stem}.json"
    write_json(output, record)
    validation = record["validation"]
    print(f"Extracted {record['source']['file']} -> {output} [{record['status']}]")
    print(f"Text coverage: {validation['coverage']['coverage_percent']}% | checks passed: {len(validation['checks']) - len(validation['failed_checks'])}/{len(validation['checks'])} | issues: {len(record['issues'])}")
    for failed in validation["failed_checks"]:
        print(f"  FAILED  {failed['check']}: {failed['detail']}")
    for item in record["issues"]:
        print(f"  {item['severity'].upper():7} {item['field']}: {item['message']}")


def process(raw_dir, output_dir, force, max_seconds):
    result = process_dataset(raw_dir, output_dir, force=force, max_seconds=max_seconds)
    if not result["complete"]:
        print(f"Paused: {result['processed']} processed, {result['skipped']} already done, {result['remaining']} remaining. Run the same command again to continue.")
        return
    index = read_json(Path(output_dir) / "dataset_index.json")
    print(f"Complete: {result['processed']} processed, {result['skipped']} reused. Totals: {json.dumps(index['totals'])}")


def report(raw_dir, output_dir):
    index = build_index(build_inventory(raw_dir), output_dir)
    write_json(Path(output_dir) / "dataset_index.json", index)
    quality = build_quality_report(output_dir, index)
    write_json(Path(output_dir) / "quality_report.json", quality)
    (Path(output_dir) / "quality_report.md").write_text(markdown_report(quality), encoding="utf-8")
    print(f"Wrote dataset_index.json, quality_report.json and quality_report.md to {output_dir}")


def render(document_id, raw_dir, output_dir):
    record = next(r for folder in ("documents", "excluded") for r in [read_json(p) for p in (Path(output_dir) / folder).glob(f"{document_id}*.json")])
    target = Path(output_dir) / "verification"
    target.mkdir(parents=True, exist_ok=True)
    with pymupdf.open(Path(raw_dir) / record["occurrences"][0]["path"]) as document:
        for number, page in enumerate(document, start=1):
            page.get_pixmap(dpi=110).save(target / f"{record['document_id']}_p{number}.png")
    print(f"Rendered {record['occurrences'][0]['path']} to {target}")


def search_with_options(args, corpus, options):
    if not args.graph:
        return retrieval.retrieve(args.query, corpus, **options)
    from knowledge import graph as curriculum
    built = curriculum.build_graph(args.out)
    filters = options.pop("filters")
    top_k = options.pop("top_k")
    return curriculum.retrieve_with_graph(args.query, corpus, built, filters, top_k, args.graph_k, args.transitive, **options)


def topic_settings(args):
    values = {"count": args.count, "candidate_chunks": args.candidate_chunks, "min_score": args.min_score,
              "review_existing": True if args.review_existing else None, "w_relevance": args.w_relevance, "w_compatibility": args.w_compatibility, "w_coverage": args.w_coverage, "w_redundancy": args.w_redundancy}
    return {key: value for key, value in values.items() if value is not None}


@contextmanager
def retrieval_session(args):
    options = {"mode": args.retrieval_mode}
    needs_model = args.retrieval_mode != "bm25"
    if args.local:
        corpus, model = retrieval.load_corpus_local(args.out), None
        if needs_model:
            manifest, rows = embeddings.load_embeddings(embeddings.latest_embeddings_dir(Path(args.out) / "embeddings"))
            model, _ = embeddings.load_model(manifest["model_name"], manifest["model_revision"], local_files_only=True)
            options["vector_search"] = retrieval.memory_vector_search(rows, corpus["chunks"])
        yield corpus, model, options
        return
    with database.connect(database.database_url()) as conn:
        conn.read_only = True
        corpus, model = retrieval.load_corpus_db(conn, embeddings.MODEL_NAME), None
        if needs_model:
            model, _ = embeddings.load_model(corpus["model"]["model_name"], corpus["model"]["model_revision"], local_files_only=True)
            options["vector_search"] = retrieval.db_vector_search(conn, corpus["model"])
        yield corpus, model, options


def run_gemini_check(args):
    from generation.providers import GeminiProvider, ProviderError, settings_from_env
    values = settings_from_env()
    try:
        provider = GeminiProvider(values.get("GEMINI_API_KEY"), values.get("GEMINI_MODEL") or "(not set)")
        report = provider.check(ping=args.ping)
    except ProviderError as error:
        raise SystemExit(f"Gemini check failed ({error.kind}): {error}")
    if not values.get("GEMINI_MODEL"):
        report["note"] = "GEMINI_MODEL is not set; choose one of generate_content_models and add it to .env"
    if args.json:
        print(json.dumps(report, indent=2))
        return
    print(f"Connected. Configured model: {report['configured_model']} (available: {report['configured_model_available']})")
    print("Models that support generateContent:")
    for model in report["generate_content_models"]:
        print(f"  {model['name']}  input {model['input_token_limit']}  output {model['output_token_limit']}  thinking {model['thinking']}")
    print("Flash-class candidates (usually free-tier friendly; check your quota page): " + (", ".join(report["flash_candidates"]) or "none"))
    if "ping" in report:
        print(f"Ping: '{report['ping']['text']}' in {report['ping']['latency_ms']} ms, usage {report['ping']['usage']}")
    if report.get("note"):
        print(report["note"])


def run_generate(args):
    from generation.context import build_context
    from generation.generator import GenerationError, generate, save_draft
    from generation.providers import GeminiProvider, ProviderError, settings_from_env
    from knowledge import graph as curriculum
    if args.new_course and (not args.title or not args.query):
        raise SystemExit("--new-course needs --title and --query")
    provider = None
    if not args.dry_run:
        try:
            provider = GeminiProvider.from_env(model=args.model)
        except ProviderError as error:
            raise SystemExit(f"{error} (use --dry-run to inspect the context without the API)")
    built = curriculum.build_graph(args.out)
    request = {"course": args.course, "title": args.title, "query": args.query, "program": args.program, "version": args.version,
               "credit_hours": args.credit_hours, "prerequisites": args.prerequisite, "clo_only": args.clo_only}
    with retrieval_session(args) as (corpus, model, options):
        if model is not None:
            options["embed_query"] = retrieval.query_embedder(model)
        embed_texts = (lambda texts: model.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False)) if model else None
        try:
            context = build_context(args.out, corpus, built, request, options, embed_texts)
        except (KeyError, ValueError) as error:
            raise SystemExit(str(error).strip("'\""))
    max_tokens = args.max_output_tokens or int(settings_from_env().get("GEMINI_MAX_OUTPUT_TOKENS") or 8192)
    validator = None
    if not args.no_academic_validation:
        from validation.engine import validate_draft
        from validation.resources import load_resources
        validator = lambda draft: validate_draft(draft, load_resources(args.out, draft, built), embed=embed_texts)
    try:
        result = generate(context, provider, args.dry_run, max_tokens, args.temperature, None if args.no_cache else Path(args.out) / "generation_cache",
                          validator=validator, refine_attempts=args.refine)
    except ProviderError as error:
        raise SystemExit(f"Generation failed ({error.kind}): {error}")
    except GenerationError as error:
        raise SystemExit(f"Generation failed: {error}")
    if args.save:
        print(f"Saved to {save_draft(result, Path(args.out) / 'drafts', context)}", file=sys.stderr)
    if args.report_out and result.get("academic_validation"):
        Path(args.report_out).write_text(json.dumps(result["academic_validation"], indent=2, ensure_ascii=False), encoding="utf-8")
    text = format_generation(result)
    if result.get("academic_validation"):
        from validation.report import format_report
        text += "\n\n" + format_report(result["academic_validation"])
        if result.get("refinement"):
            history = result["refinement"]["history"]
            text += "\nrefinement: " + ("; ".join(f"attempt {h['attempt']}: {h['outcome']}" for h in history) if history else "no refinable issues")
    print(json.dumps(result, indent=2, ensure_ascii=False) if args.json else text)


def similarity_embedder(args):
    if args.similarity == "lexical":
        return None, "lexical (requested)"
    try:
        folder = embeddings.latest_embeddings_dir(Path(args.out) / "embeddings")
        manifest, _ = embeddings.load_embeddings(folder)
        model, _ = embeddings.load_model(manifest["model_name"], manifest["model_revision"], local_files_only=True)
    except Exception as error:
        if args.similarity == "embeddings":
            raise SystemExit(f"Embedding model not available offline: {error}")
        return None, f"lexical (embedding model unavailable: {type(error).__name__})"
    return (lambda texts: model.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False)), \
        f"embeddings ({manifest['model_name']})"


def run_validate_draft(args):
    from knowledge import graph as curriculum
    from validation.engine import validate_draft
    from validation.report import format_report
    from validation.resources import load_resources
    result = json.loads(Path(args.draft).read_text(encoding="utf-8"))
    if result.get("dry_run") or "generated_cdf" not in result:
        raise SystemExit("This file is not a generated draft (dry-run contexts cannot be validated).")
    embed, method = similarity_embedder(args)
    resources = load_resources(args.out, result, curriculum.build_graph(args.out), args.requirements)
    report = validate_draft(result, resources, embed=embed)
    report["draft_file"] = str(args.draft)
    report["similarity_source"] = method
    if args.report_out:
        Path(args.report_out).write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False) if args.json else format_report(report))


def format_generation(result):
    if result.get("dry_run"):
        c = result["context"]
        lines = [f"DRY RUN (no API call) | {c['mode']}{' | CLOs only' if c['clo_only'] else ''} | course {c['course'] or '(new)'} {c['title'] or ''}",
                 f"evidence items: {c['evidence_items']} {c['evidence_by_kind']} | prompt ~{c['estimated_prompt_tokens']} tokens",
                 "included candidate topics: " + (", ".join(c["included_topics"]) or "none")]
        lines += [f"excluded: {e['topic']} ({e['reason']})" for e in c["excluded_recommendations"]]
        lines += [f"warning: {w}" for w in c["warnings"]] + [f"unresolved: {u}" for u in c["unresolved"]]
        lines += [f"  {e['id']} [{e['kind']}] {e['section']}: {e['text'][:110]}" for e in result["evidence"]]
        return "\n".join(lines)
    cdf, info = result["generated_cdf"], result["generated_cdf"]["course_information"]
    lines = [f"{result['status']} | {result['mode']}{' | CLOs only' if result['clo_only'] else ''} | {info['code']} {info['title'] or ''}",
             f"model {result['provider']['model']} | usage {result['usage']} | {result['latency_ms']} ms{' | cached' if result['cached'] else ''}",
             f"credit hours {info['credit_hours'].get('raw')} | contact hours {info['total_contact_hours']} (target {info['target_contact_hours']}) | "
             f"prerequisites {', '.join(p['code'] + ('' if p['in_dataset'] else ' (no CDF)') for p in info['prerequisites']) or 'none'}"]
    if not result["clo_only"]:
        lines.append("\nObjectives:")
        lines += [f"- {o}" for o in cdf["objectives"]]
        lines.append("\nUnits:")
        lines += [f"{u['unit']}. [{u['status']}] {u['topics']} ({u['teaching_hours']} h) {u['evidence_ids']}" for u in cdf["units"]]
    lines.append("\nCLOs:")
    lines += [f"{c['clo_id']} ({c['clo_type']}) [{c['status']}] {c['statement']} | {c['bloom_domain']}/{c['bloom_level']} | units {c['units']} | "
              f"{info['mapping_type']} {c['mapping']} {c['evidence_ids']}" for c in cdf["clos"]]
    lines.append("Assessment: " + "; ".join(f"{a['clo_id']}: {', '.join(a['tools'])}" for a in cdf["assessment"]))
    if not result["clo_only"]:
        lines.append("\nReferences (from evidence): " + (" | ".join(r["citation"] for r in cdf["references"]) or "none"))
    lines.append("\nProposed additions:")
    lines += [f"- {a['topic']}: {a['justification']} {a['evidence_ids']}" for a in result["proposed_additions"]] or ["- none"]
    lines += [f"excluded candidate: {e['topic']} ({e['reason']})" for e in result["excluded_recommendations"]]
    lines += [f"prerequisite note: {p}" for p in result["prerequisite_considerations"]]
    lines += [f"warning: {w}" for w in result["warnings"]] + [f"unresolved: {u}" for u in result["unresolved"]]
    lines.append("needs faculty confirmation: " + "; ".join(result["needs_faculty_confirmation"]))
    lines.append(f"validation: {'passed' if result['validation']['passed'] else 'issues found'}")
    lines += [f"  - {p}" for p in result["validation"]["problems"]]
    lines.append(f"supporting evidence: " + ", ".join(f"{e['id']} {e['sources'][0]['course_code']} {e['sources'][0]['document_id']} "
                                                       f"V{e['sources'][0]['cdf_version']} p{e['sources'][0]['pages']}" for e in result["supporting_evidence"] if e["sources"]))
    return "\n".join(lines)


def run_topics(args):
    from knowledge import graph as curriculum
    built = curriculum.build_graph(args.out)
    options = {"mode": args.retrieval_mode}

    def rank(corpus, model):
        embed_texts = None
        if model is not None:
            options["embed_query"] = retrieval.query_embedder(model)
            embed_texts = lambda texts: model.encode(texts, batch_size=64, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False)
        try:
            return knowledge_topics.rank_topics(built, args.query, corpus, args.course, args.prerequisite, args.program, args.version,
                                                topic_settings(args), embed_texts, **options)
        except (KeyError, ValueError) as error:
            raise SystemExit(str(error).strip("'\""))

    needs_model = args.retrieval_mode != "bm25"
    if args.local:
        corpus = retrieval.load_corpus_local(args.out)
        model = None
        if needs_model:
            manifest, rows = embeddings.load_embeddings(embeddings.latest_embeddings_dir(Path(args.out) / "embeddings"))
            model, _ = embeddings.load_model(manifest["model_name"], manifest["model_revision"], local_files_only=True)
            options["vector_search"] = retrieval.memory_vector_search(rows, corpus["chunks"])
        response = rank(corpus, model)
    else:
        with database.connect(database.database_url()) as conn:
            conn.read_only = True
            corpus = retrieval.load_corpus_db(conn, embeddings.MODEL_NAME)
            model = None
            if needs_model:
                model, _ = embeddings.load_model(corpus["model"]["model_name"], corpus["model"]["model_revision"], local_files_only=True)
                options["vector_search"] = retrieval.db_vector_search(conn, corpus["model"])
            response = rank(corpus, model)
    print(json.dumps(response, indent=2, ensure_ascii=False) if args.json else knowledge_topics.format_topics(response))


def run_search(args):
    filters = retrieval.normalize_filters(args.course, args.program, args.version, args.section)
    options = dict(mode=args.mode, top_k=args.top_k, filters=filters, rrf_k=args.rrf_k, candidates=args.candidates,
                   weights={"semantic": args.semantic_weight, "bm25": args.bm25_weight})
    needs_model = args.mode != "bm25"
    if args.local:
        corpus = retrieval.load_corpus_local(args.out)
        if needs_model:
            folder = embeddings.latest_embeddings_dir(Path(args.out) / "embeddings")
            manifest, rows = embeddings.load_embeddings(folder)
            model, _ = embeddings.load_model(manifest["model_name"], manifest["model_revision"], local_files_only=True)
            options.update(vector_search=retrieval.memory_vector_search(rows, corpus["chunks"]), embed_query=retrieval.query_embedder(model))
        response = search_with_options(args, corpus, options)
    else:
        with database.connect(database.database_url()) as conn:
            conn.read_only = True
            corpus = retrieval.load_corpus_db(conn, embeddings.MODEL_NAME)
            if needs_model:
                model, _ = embeddings.load_model(corpus["model"]["model_name"], corpus["model"]["model_revision"], local_files_only=True)
                options.update(vector_search=retrieval.db_vector_search(conn, corpus["model"]), embed_query=retrieval.query_embedder(model))
            response = search_with_options(args, corpus, options)
    print(json.dumps(response, indent=2, ensure_ascii=False) if args.json else retrieval.format_text(response))


def main():
    parser = argparse.ArgumentParser(description="AccredCUI CDF ingestion")
    commands = parser.add_subparsers(dest="command", required=True)
    one = commands.add_parser("extract", help="Extract one CDF PDF into structured JSON")
    one.add_argument("pdf")
    one.add_argument("--out", default=str(PROCESSED))
    inventory = commands.add_parser("inventory", help="Inventory the raw dataset")
    inventory.add_argument("--raw", default=str(RAW))
    inventory.add_argument("--out", default=str(PROCESSED))
    full = commands.add_parser("process", help="Deduplicate, classify and extract the whole dataset (resumable)")
    full.add_argument("--raw", default=str(RAW))
    full.add_argument("--out", default=str(PROCESSED))
    full.add_argument("--force", action="store_true", help="Re-extract documents that are already processed")
    full.add_argument("--max-seconds", type=float, default=None, help="Pause after this many seconds; run again to continue")
    quality = commands.add_parser("report", help="Build the dataset index and data-quality report")
    quality.add_argument("--raw", default=str(RAW))
    quality.add_argument("--out", default=str(PROCESSED))
    pages = commands.add_parser("render", help="Render a processed document's pages for manual verification")
    pages.add_argument("document_id")
    pages.add_argument("--raw", default=str(RAW))
    pages.add_argument("--out", default=str(PROCESSED))
    knowledge = commands.add_parser("kb", help="Build the section-aware knowledge base from processed records")
    knowledge.add_argument("--out", default=str(PROCESSED))
    tokens = commands.add_parser("tokens", help="Check tokenizer lengths against the model limit (no embedding)")
    tokens.add_argument("--out", default=str(PROCESSED))
    tokens.add_argument("--revision", default="main")
    embed = commands.add_parser("embed", help="Generate normalised CPU embeddings for the knowledge base (resumable)")
    embed.add_argument("--out", default=str(PROCESSED))
    embed.add_argument("--revision", default="main")
    embed.add_argument("--batch-size", type=int, default=32)
    embed.add_argument("--limit", type=int, default=None, help="Embed at most this many pending segments, then stop")
    check = commands.add_parser("validate-embeddings", help="Validate stored embeddings against the knowledge base")
    check.add_argument("--out", default=str(PROCESSED))
    commands.add_parser("db-check", help="Read-only check of the database connection, pgvector and kb schema")
    schema = commands.add_parser("db-schema", help="Apply db/kb_schema.sql (creates the kb schema; never touches Prisma tables)")
    schema.add_argument("--yes", action="store_true", help="Required: confirm that the schema may be applied")
    load = commands.add_parser("db-import", help="Transactional, repeatable import of the knowledge base and embeddings")
    load.add_argument("--out", default=str(PROCESSED))
    load.add_argument("--dry-run", action="store_true", help="Build and count rows without connecting")
    load.add_argument("--without-embeddings", action="store_true")
    load.add_argument("--prune", action="store_true", help="Delete kb rows that are no longer in the current knowledge base")
    search = commands.add_parser("search", help="Retrieve knowledge chunks (hybrid, semantic or bm25)")
    search.add_argument("query")
    search.add_argument("--mode", choices=retrieval.MODES, default="hybrid")
    search.add_argument("--top-k", type=int, default=5)
    search.add_argument("--course", action="append", help="Course code filter (repeatable)")
    search.add_argument("--program", action="append", help="Program filter, e.g. BSSE (repeatable)")
    search.add_argument("--version", action="append", help="CDF version filter, e.g. 4.0 (repeatable)")
    search.add_argument("--section", action="append", choices=retrieval.SECTIONS, help="Section filter (repeatable)")
    search.add_argument("--rrf-k", type=int, default=60)
    search.add_argument("--candidates", type=int, default=50, help="Candidates per ranker before fusion")
    search.add_argument("--semantic-weight", type=float, default=1.0)
    search.add_argument("--bm25-weight", type=float, default=1.0)
    search.add_argument("--local", action="store_true", help="Use local knowledge base files and embeddings instead of the database")
    search.add_argument("--json", action="store_true")
    search.add_argument("--graph", action="store_true", help="Add prerequisite context from the curriculum graph")
    search.add_argument("--graph-k", type=int, default=5, help="Context chunks from prerequisite courses")
    search.add_argument("--transitive", action="store_true", help="Follow prerequisites transitively for graph context")
    search.add_argument("--out", default=str(PROCESSED))
    stats = commands.add_parser("graph-stats", help="Curriculum graph statistics and detected issues")
    stats.add_argument("--out", default=str(PROCESSED))
    stats.add_argument("--json", action="store_true")
    stats.add_argument("--export", action="store_true", help="Write the graph to data/processed/graph/curriculum_graph.json")
    prereq = commands.add_parser("prereq", help="Prerequisite analysis for one course")
    prereq.add_argument("course")
    prereq.add_argument("--direct", action="store_true", help="Direct prerequisites only (default: transitive)")
    prereq.add_argument("--program")
    prereq.add_argument("--version")
    prereq.add_argument("--json", action="store_true")
    prereq.add_argument("--out", default=str(PROCESSED))
    topics = commands.add_parser("topics", help="Prerequisite-aware topic ranking for course revision or a new course")
    target = topics.add_mutually_exclusive_group(required=True)
    target.add_argument("--course", help="Existing course to revise, e.g. CSE302")
    target.add_argument("--new-course", action="store_true", help="Recommend topics for a new course described by --query")
    topics.add_argument("--query", help="Focus of the revision, or the description of the new course")
    topics.add_argument("--prerequisite", action="append", default=[], help="Declared prerequisite course (repeatable; mainly for new courses)")
    topics.add_argument("--program")
    topics.add_argument("--version", help="CDF version of the course being revised")
    topics.add_argument("--retrieval-mode", choices=retrieval.MODES, default="hybrid")
    topics.add_argument("--count", type=int, help=f"Topics to select (default {knowledge_topics.DEFAULTS['count']})")
    topics.add_argument("--candidate-chunks", type=int, help=f"Unit chunks retrieved per query (default {knowledge_topics.DEFAULTS['candidate_chunks']})")
    topics.add_argument("--min-score", type=float)
    topics.add_argument("--review-existing", action="store_true",
                        help="Also list existing topics that repeat prerequisites or fit the focus poorly (review only; nothing is removed)")
    for name in ("relevance", "compatibility", "coverage", "redundancy"):
        topics.add_argument(f"--w-{name}", type=float, help=f"Weight (default {knowledge_topics.DEFAULTS['w_' + name]})")
    topics.add_argument("--local", action="store_true", help="Use local knowledge base files and embeddings instead of the database")
    topics.add_argument("--json", action="store_true")
    topics.add_argument("--out", default=str(PROCESSED))
    check = commands.add_parser("gemini-check", help="Check Gemini credentials and list models that support generation")
    check.add_argument("--ping", action="store_true", help="Also send one tiny request to GEMINI_MODEL (uses one request of quota)")
    check.add_argument("--json", action="store_true")
    generate = commands.add_parser("generate", help="Generate a draft CDF or CLOs with Gemini, grounded in hybrid retrieval, the graph and topic ranking")
    target_group = generate.add_mutually_exclusive_group(required=True)
    target_group.add_argument("--course", help="Existing course to revise, e.g. CSE302")
    target_group.add_argument("--new-course", action="store_true", help="Draft a CDF for a new course (needs --title and --query)")
    generate.add_argument("--title", help="Title of the new course")
    generate.add_argument("--query", help="Requirements and academic focus (new course) or the focus of the revision")
    generate.add_argument("--program")
    generate.add_argument("--version", help="CDF version of the course being revised")
    generate.add_argument("--credit-hours", help="Credit hours of a new course in CDF form, e.g. 3(2,1)")
    generate.add_argument("--prerequisite", action="append", default=[], help="Prerequisite course of a new course (repeatable)")
    generate.add_argument("--clo-only", action="store_true", help="Generate CLOs, Bloom levels, mappings and assessment only")
    generate.add_argument("--dry-run", action="store_true", help="Build and show the generation context without calling the API")
    generate.add_argument("--save", action="store_true", help="Save the draft (or dry-run context) to data/processed/drafts/")
    generate.add_argument("--no-cache", action="store_true", help="Ignore cached responses for an identical request")
    generate.add_argument("--model", help="Override GEMINI_MODEL for this run")
    generate.add_argument("--max-output-tokens", type=int)
    generate.add_argument("--temperature", type=float, default=0.2)
    generate.add_argument("--retrieval-mode", choices=retrieval.MODES, default="hybrid")
    generate.add_argument("--local", action="store_true", help="Use local knowledge base files and embeddings instead of the database")
    generate.add_argument("--json", action="store_true")
    generate.add_argument("--refine", type=int, default=0, help="Refinement attempts after validation (0-2; each uses one API request)")
    generate.add_argument("--no-academic-validation", action="store_true", help="Skip Phase 11 academic validation")
    generate.add_argument("--report-out", help="Also write the academic validation report to this JSON file")
    generate.add_argument("--out", default=str(PROCESSED))
    check_draft = commands.add_parser("validate-draft", help="Validate a saved generated draft (no API call)")
    check_draft.add_argument("draft", help="Path to a saved draft JSON file")
    check_draft.add_argument("--requirements", help="Requirements text to check coverage against (defaults to the request stored in the draft)")
    check_draft.add_argument("--similarity", choices=("auto", "embeddings", "lexical"), default="auto",
                             help="auto uses the cached embedding model when available, otherwise word overlap")
    check_draft.add_argument("--json", action="store_true")
    check_draft.add_argument("--report-out", help="Write the validation report to this JSON file")
    check_draft.add_argument("--out", default=str(PROCESSED))
    args = parser.parse_args()
    if args.command == "extract":
        extract(args.pdf, args.out)
    elif args.command == "inventory":
        result = build_inventory(args.raw)
        write_json(Path(args.out) / "inventory.json", result)
        print(f"{result['files']} files, {result['unique_documents']} unique documents -> {Path(args.out) / 'inventory.json'}")
    elif args.command == "tokens":
        model, revision = embeddings.load_model(revision=args.revision)
        report = embeddings.token_report(model, embeddings.load_chunks(Path(args.out) / "knowledge_base"))
        print(json.dumps(dict(report, model_revision=revision), indent=2))
    elif args.command == "embed":
        model, revision = embeddings.load_model(revision=args.revision)
        result = embeddings.generate_embeddings(Path(args.out) / "knowledge_base", Path(args.out) / "embeddings", model, embeddings.MODEL_NAME,
                                                revision, args.batch_size, args.limit)
        print(json.dumps(result, indent=2))
    elif args.command == "validate-embeddings":
        folder = embeddings.latest_embeddings_dir(Path(args.out) / "embeddings")
        if not folder:
            raise SystemExit("No embeddings found; run: python main.py embed")
        manifest, rows = embeddings.load_embeddings(folder)
        report = embeddings.validate_embeddings(embeddings.load_chunks(Path(args.out) / "knowledge_base"), rows, manifest)
        write_json(folder / "validation.json", report)
        print(json.dumps({k: v for k, v in report.items() if k != "problems"} | {"problems": report["problems"][:10]}, indent=2))
    elif args.command == "db-check":
        with database.connect(database.database_url()) as conn:
            print(json.dumps(database.check_database(conn), indent=2))
    elif args.command == "db-schema":
        if not args.yes:
            raise SystemExit("Refusing to apply the schema without --yes")
        with database.connect(database.database_url()) as conn:
            database.apply_schema(conn)
            print(json.dumps(database.check_database(conn), indent=2))
    elif args.command == "db-import":
        kb_dir = Path(args.out) / "knowledge_base"
        manifest, vectors = None, []
        if not args.without_embeddings:
            folder = embeddings.latest_embeddings_dir(Path(args.out) / "embeddings")
            if not folder:
                raise SystemExit("No embeddings found; run embed first or pass --without-embeddings")
            manifest, vectors = embeddings.load_embeddings(folder)
            report = embeddings.validate_embeddings(embeddings.load_chunks(kb_dir), vectors, manifest)
            if not report["passed"]:
                raise SystemExit(f"Embedding validation failed ({report['problem_count']} problems); run validate-embeddings")
        rows = database.build_rows(args.out, embeddings.load_chunks(kb_dir), read_json(kb_dir / "relations.json"), manifest, vectors)
        if args.dry_run:
            print(json.dumps({table: len(items) for table, items in rows.items()}, indent=2))
        else:
            with database.connect(database.database_url()) as conn:
                if not database.check_database(conn)["schema_ready"]:
                    raise SystemExit("kb schema not found; apply it first (python main.py db-schema --yes)")
                print(json.dumps(database.import_knowledge_base(conn, rows, args.prune), indent=2))
    elif args.command == "graph-stats":
        from knowledge import graph as curriculum
        built = curriculum.build_graph(args.out)
        report = dict(curriculum.graph_stats(built), details=curriculum.detect_issues(built))
        if args.export:
            curriculum.export_graph(built, Path(args.out) / "graph" / "curriculum_graph.json")
        print(json.dumps(report, indent=2, ensure_ascii=False) if args.json else curriculum.format_stats(report))
    elif args.command == "prereq":
        from knowledge import graph as curriculum
        built = curriculum.build_graph(args.out)
        try:
            analysis = curriculum.course_analysis(built, args.course, not args.direct, args.program and args.program.upper(), args.version)
        except KeyError as error:
            raise SystemExit(str(error))
        print(json.dumps(analysis, indent=2, ensure_ascii=False) if args.json else curriculum.format_analysis(analysis))
    elif args.command == "gemini-check":
        run_gemini_check(args)
    elif args.command == "generate":
        run_generate(args)
    elif args.command == "validate-draft":
        run_validate_draft(args)
    elif args.command == "topics":
        run_topics(args)
    elif args.command == "search":
        run_search(args)
    elif args.command == "kb":
        report = build_knowledge_base(args.out)
        c = report["chunks"]
        print(f"{c['unique']} chunks ({c['merged_duplicates']} duplicates merged), validation {'passed' if report['validation']['passed'] else 'FAILED'} -> {Path(args.out) / 'knowledge_base'}")
    elif args.command == "process":
        process(args.raw, args.out, args.force, args.max_seconds)
    elif args.command == "report":
        report(args.raw, args.out)
    else:
        render(args.document_id, args.raw, args.out)


if __name__ == "__main__":
    main()
