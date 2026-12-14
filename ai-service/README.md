# AccredCUI AI service

Python service for Module 3 (CLO/CDF generation). Current phase: CDF ingestion only.

## Setup (Windows PowerShell)

```powershell
cd ai-service
py -3.12 -m venv .venv          # any Python 3.10+ works
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## Data

Place the institutional CDF PDFs in `data/raw/` (for example `data/raw/CDFs/<PROGRAM>/<file>.pdf`). `data/raw/` and `data/processed/` are excluded from Git.

## Commands

```powershell
python main.py inventory                  # files, versions, SHA-256 duplicate groups
python main.py process --max-seconds 150  # dedupe, classify, extract every unique PDF (resumable; run again to continue)
python main.py process --force            # re-extract everything
python main.py report                     # dataset_index.json, quality_report.json, quality_report.md
python main.py extract data/raw/CDFs/BSSE/CSE302_SQE_CDF_V4.0.pdf
python main.py render <document_id>       # page images for manual verification
python main.py kb                         # section-aware chunks, relations and KB report
python -m unittest discover -s tests -t .
```

Outputs in `data/processed/`:

- `documents/<id>.json`: one record per unique CDF (id = first 12 hex chars of SHA-256), with every program/file occurrence, original and normalised values, section page regions, issues and validation.
- `excluded/<id>.json`: syllabus and FYP forms, kept with their page text but not parsed as CDFs.
- `dataset_index.json`, `quality_report.json`, `quality_report.md`: totals, statuses, missing fields, inconsistencies, prerequisite graph edges, program associations and version conflicts.
- `verification/manual_verification.json`: field-level results of manual checks against the rendered pages.

Values that cannot be read reliably are flagged in `issues`, never guessed. Differing versions of the same course are all kept and reported as conflicts; none is chosen automatically. Extraction tests skip when the institutional PDFs are not present.

## Knowledge base (phase 2)

`python main.py kb` reads the processed records and writes `data/processed/knowledge_base/`:

- `chunks.jsonl`: one chunk per course-information block, prerequisites, objectives, contents, unit, CLO, per-CLO assessment mapping and references. Identical chunks from different documents are merged once, and every source document, program, version, file and page is kept. Differing versions stay as separate chunks, and `variant_count` shows how many there are. Extraction issues and failed validation checks are carried as `quality_flags`.
- `relations.json`: source documents with program occurrences, prerequisite edges (resolved and unresolved) and excluded documents, ready for the knowledge graph.
- `kb_report.json` / `kb_report.md`: chunk counts, section distribution, lengths, duplicates and validation.

`db/kb_schema.sql` is the proposed PostgreSQL/pgvector schema (separate `kb` schema). It has not been applied to any database.

## Embeddings and database import (phase 3)

CPU-only install (in the existing `.venv`):

```powershell
pip install --no-cache-dir torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
pip install --no-cache-dir -r requirements-embeddings.txt
```

```powershell
python main.py tokens                   # downloads the model once (~91 MB, safetensors only) and checks token lengths
python main.py embed --batch-size 32    # resumable; rerun to continue, already-embedded chunks are skipped
python main.py validate-embeddings
python main.py db-import --dry-run      # row counts, no connection
python main.py db-check                 # read-only: connection, pgvector, kb tables
python main.py db-schema --yes          # only after approval: creates the kb schema
python main.py db-import                # transactional upsert; repeat runs insert nothing new
```

The database URL is read from `KB_DATABASE_URL` in `.env` (Git-ignored; see `.env.example`). Chunks longer than the model's 256-token limit are split into segments that each repeat the chunk header and keep the same `chunk_id` and `content_hash`, so nothing is silently truncated.

## Retrieval (phase 4)

```powershell
python main.py search "software quality plan" --top-k 5                      # hybrid (RRF) over Neon, read-only
python main.py search "CSE302 assessment" --mode bm25 --course CSE302
python main.py search "neural networks" --mode semantic --program BSAI --version 3.1 --section clo
python main.py search "deep learning" --local                                # offline: local files and embeddings
```

- **Semantic:** exact cosine search with pgvector (`<=>`, no approximate index) over the stored embeddings of the same model revision. The query is embedded locally from the cached model; nothing is downloaded.
- **BM25:** Okapi BM25 (k1 = 1.5, b = 0.75) with a tokenizer that keeps course codes (`CSE-302` becomes `cse302`) and terms like `c++` and `node.js`.
- **Hybrid:** weighted RRF (`--rrf-k`, `--semantic-weight`, `--bm25-weight`, `--candidates`).
- **Filters:** program and version filters must match the same source document. Results list only the matching sources (document, version, pages, files) and any conflicting variants of the same section.
- **Evaluation:** see `docs/retrieval_evaluation.md`.

## Curriculum knowledge graph (phase 5)

```powershell
python main.py graph-stats                    # node/edge counts, prerequisite chains, cycles, unresolved references, conflicts
python main.py graph-stats --export           # also writes data/processed/graph/curriculum_graph.json
python main.py prereq CSC496                  # transitive prerequisites, dependents, related courses, prerequisite topics
python main.py prereq AIC380 --direct --program BSAI --version 4.0
python main.py search "software quality plan" --course CSE302 --graph   # hybrid results plus prerequisite-course context
```

The graph is a NetworkX `DiGraph` built from the processed records and knowledge base files in about 3 seconds. It writes nothing to the database.

- **Nodes:** courses (including codes that appear only as prerequisites), CDF documents (one per version or program variant), programs, units, CLOs, topics, and unresolved references that have no course code.
- **Edges:** `described_by`, `offered_in` (with files), `contains` (with pages), `addresses_unit` (CLO to unit, from the CDF's own unit column), `covers` (unit to topic) and `requires`. Each `requires` edge carries its source documents, versions, programs and raw text.
- **Topics** are the unit's own phrases split on `:`, `;` and `,`. Generic headings ("Overview", "Challenges") are skipped. Nothing is inferred beyond the text.
- **Filters:** program and version filters apply to the document that states each prerequisite. The version filter applies to the first level only, because a prerequisite course has its own CDF versions.
- **Checks:** cycles, prerequisites with no CDF in the dataset, references without a course code, title mismatches (minor singular/plural differences are labelled as such) and versions of a course that list different prerequisites. All are reported, never resolved automatically.
- **No progression data:** no semester order, difficulty or student mastery is inferred.

## Topic ranking and selection (phase 6)

```powershell
python main.py topics --course CSE302                                         # revise an existing course (hybrid retrieval over Neon)
python main.py topics --course CSE302 --query "automated testing devops metrics" --program BSSE --count 8
python main.py topics --new-course --query "mobile application development with cloud backend" --prerequisite CSC241 --program BSSE
python main.py topics --course CSC496 --retrieval-mode bm25 --local --json    # offline, JSON output
```

**Candidates.** Unit topics are retrieved with the existing hybrid pipeline (semantic search, BM25 and RRF), restricted to the program. In revision mode the course's own units are always included. Each unit is split into topic phrases with the knowledge graph's rules.

**Foundation.** The foundation is the course's direct and transitive prerequisites from the curriculum graph, or the declared `--prerequisite` courses and their prerequisites for a new course. Prerequisites without a CDF are reported, not assumed.

**Score** (all components normalised to 0–1):

`S(t) = w1·Relevance + w2·PrerequisiteCompatibility + w3·CurriculumCoverage − w4·Redundancy`

- **Relevance:** the mean of the min-max-normalised retrieval score of the topic's best chunk and the phrase's similarity to the query. Similarity is cosine with the cached embedding model, or word overlap in BM25-only mode.
- **Prerequisite compatibility:** the share of the source course's prerequisites (transitive, within the program) that lie inside the foundation.
  - Topics from the course itself or from the foundation score 1.
  - Topics from a course that builds on the target course score 0.1.
  - Courses with no prerequisite records get a neutral 0.5, and this is labelled.
- **Curriculum coverage:** the query or course-content terms the topic adds that the already-selected topics do not cover. It is recalculated every round and divided by the round's best gain.
- **Redundancy:** the larger of two values: the similarity to an already-selected topic, and the similarity to a topic of a prerequisite course.

**Foundational revision versus repetition.** A topic whose similarity to a prerequisite topic is at least 0.6 counts as **foundational revision** when it is still relevant (relevance ≥ 0.5) and fewer than two revision topics are already selected. Its prerequisite penalty is then reduced to 25%. Otherwise it counts as **repetition** and receives the full penalty. Mastery of prerequisite topics is never assumed: revision is allowed but capped.

**Revision output.** Revising a course never replaces it. The response lists:
- `existing_core`: every topic of the course's own units, all retained, with sources. Overlaps with prerequisite topics are flagged.
- `recommended_additions`: new content only.
- `foundational_revision`: at most `max_revision` brief recaps of prerequisite content.
- `not_selected`: the remaining candidates, with the reason each was not picked.

`--review-existing` adds `review_suggestions` for existing topics that repeat prerequisite content or fit the requested focus poorly. These are suggestions only; nothing is removed. A new course returns `selected` and `foundational_revision`.

**Repetition.** A topic classified as repetition is never selected automatically. Prerequisite content counts as foundational revision only when it is still relevant, the revision cap is not reached, and the existing or already-selected topics do not already cover it.

**Selection.** Topics are picked greedily, one per round, until `--count` topics are chosen or the best score falls below `--min-score`. Every topic reports its score breakdown, classification, source documents with versions, pages, programs and files, and flags: topics present in only some CDF versions, evidence only from partially extracted CDFs, or a single supporting CDF.

**Default weights.** These are heuristic starting values that have not been evaluated yet; change them with `--w-relevance`, `--w-compatibility`, `--w-coverage` and `--w-redundancy`.

| Setting | Default |
|---|---|
| w1 relevance | 0.40 |
| w2 prerequisite compatibility | 0.25 |
| w3 curriculum coverage | 0.20 |
| w4 redundancy | 0.35 |
| overlap threshold | 0.60 |
| revision relevance | 0.50 |
| maximum revision topics | 2 |
| revision discount | 0.25 |
| minimum score | 0.10 |

## CLO/CDF generation with Gemini (phase 7)

### Configuration

1. Install nothing new: `google-genai==3.9.0` and `pydantic` are already in `.venv` (pinned in `requirements-generation.txt`).
2. In `.env` (Git-ignored), set `GEMINI_API_KEY`. Then list the models your key can use and pick one for `GEMINI_MODEL`. A flash-class model usually suits the free tier; check its limits on your quota page.

```powershell
python main.py gemini-check          # lists models only; uses no generation quota
python main.py gemini-check --ping   # optional: one tiny request to GEMINI_MODEL
```

Optional settings: `GEMINI_TIMEOUT_SECONDS` (90), `GEMINI_MAX_ATTEMPTS` (3), `GEMINI_MAX_OUTPUT_TOKENS` (8192) and `GEMINI_THINKING_BUDGET` (unset; for models that think, a budget limits the output tokens spent on thinking).

### Architecture

| Module | Role |
|---|---|
| `generation/context.py` | Builds the evidence context |
| `generation/generator.py` | Builds the prompt, calls the provider, parses the response, validates it and assembles the draft |
| `generation/providers.py` | Provider interface plus the Gemini implementation. An OpenAI provider only needs the same `generate(system, prompt, schema, max_output_tokens, temperature)` method |
| `generation/schemas.py` | Pydantic models for the structured output and the final result |

### Workflow

1. **Retrieve and rank.** Hybrid retrieval and the curriculum graph rank candidate topics (`knowledge/topics.py`). Candidates with relevance below 0.25, or from courses that build on the target course, are excluded with a reason. Repetition topics are never used.
2. **Build the context.** Evidence items `E1…En`, each with source documents, versions, pages, programs and files, in priority order:
   - the existing CDF (revision only);
   - the recommended topics;
   - foundational revision topics;
   - the real reference lists of the source courses;
   - the units of the direct prerequisites.

   The context is capped at 30,000 characters, and each item is capped and cleaned so it cannot close its evidence tag.
3. **Add dataset conventions.** For the program: the mapping type (GA or SO), the mapping numbers in use, common assessment tools, the contact-hour rule (15 × theory credit hours) and Bloom levels.
4. **Generate.** Gemini returns JSON matching the Pydantic schema (`CDFDraft`, or `CLODraftSet` with `--clo-only`). The response is cached by a hash of the request, so identical requests are never sent twice (`--no-cache` to bypass).
5. **Validate and assemble.** The structure is checked and every cited evidence ID must exist:
   - Unknown IDs are removed and reported.
   - A reference without evidence is rejected.
   - Existing units omitted by the model are restored unchanged, and omitted CLOs are listed as retained.
   - The course code is never generated: `TO BE ASSIGNED` for new courses.

   Every result is marked `DRAFT - requires academic review` and lists what faculty must confirm. Items without evidence are kept as
   new AI proposals (warnings), not rejected; the academic validation engine flags them for verification.

### Commands

```powershell
python main.py generate --course CSE302 --program BSSE --query "automated testing devops software metrics" --dry-run
python main.py generate --course CSE302 --program BSSE --query "automated testing devops software metrics" --save
python main.py generate --course CSE302 --program BSSE --clo-only --json
python main.py generate --new-course --title "Cloud-Native Application Development" --query "containers microservices cloud deployment devops security" --program BSSE --credit-hours "3(2,1)" --prerequisite CSC241 --prerequisite CSC291 --save
```

Drafts are saved to `data/processed/drafts/` and the response cache to `data/processed/generation_cache/`; both are Git-ignored. `--dry-run` shows the evidence and the exact prompt without an API key or any request.

### Limitations

- **Academic checks:** see the academic validation section below.
- **Mappings need confirmation:** the dataset holds no GA/PLO definitions, so mapping numbers are limited to those used in the program's CDFs and must be confirmed by faculty.
- **References:** limited to books already listed in institutional CDFs.
- **Topic quality:** candidate topics inherit the limits of topic ranking (heuristic weights; lexical overlap in BM25-only mode).
- **Variable output:** Gemini output varies between runs. Use the cache or saved drafts for repeatability.

## Academic validation (phase 8)

`validation/` is a separate module that checks a generated draft against academic constraints. It is reused by `generate` and by
`validate-draft`, which validates a saved draft without any Gemini request.

| Module | Role |
|---|---|
| `validation/bloom.py` | Bloom verb lists for the cognitive, psychomotor and affective domains; context-aware verb checks |
| `validation/engine.py` | Rules, thresholds, heuristic similarity, provenance and the report (`validate_draft`) |
| `validation/resources.py` | Loads the original CDF, program conventions and graph data for a draft (`load_resources`) |
| `validation/report.py` | Text output |

### Commands

```powershell
# Validate a saved draft (no API call). Older drafts do not store the requirements, so pass them.
python main.py validate-draft data\processed\drafts\20261214-172803_CSE302_revision_cdf.json --requirements "automated testing, devops, software metrics"
python main.py validate-draft data\processed\drafts\20261214-173453_Cloud-Native-Application-Development_new_course_cdf.json --requirements "containers, microservices, cloud deployment, devops, security" --report-out cloud_validation.json
python main.py validate-draft <draft.json> --similarity lexical --json   # no model load; word overlap only

# Generate with validation (always on), optionally refine (each attempt is one extra API request; max 2)
python main.py generate --course CSE302 --program BSSE --query "automated testing, devops, software metrics" --save --report-out cse302_validation.json
python main.py generate --course CSE302 --program BSSE --query "automated testing, devops, software metrics" --refine 1 --save
python main.py generate ... --no-academic-validation   # Phase 10 behaviour
```

Requirements are split on commas, semicolons and "and"; without separators each word is a concept, so prefer commas. `--similarity auto`
(default) uses the cached all-MiniLM-L6-v2 model if available offline, otherwise word overlap. Nothing is downloaded and no embeddings are regenerated.

### Rules

Deterministic rules check facts in the draft; heuristic rules use similarity or verb lists and can be wrong. The kind is shown on every issue.

| ID | Kind | Check | Severity |
|---|---|---|---|
| STR-01/02 | deterministic | Units numbered consecutively; CLO IDs sequential | Error |
| BLM-01 | deterministic | CLO starts with a measurable verb (not understand, know, learn…) | Error |
| BLM-02 | deterministic | Bloom level belongs to the domain | Error |
| BLM-03 | heuristic | Verb matches the level; ambiguous verbs accept any listed level; limiting context ("using a given…") lowers the level | Warning |
| BLM-04 | heuristic | At least one higher-order theory CLO | Information |
| COV-01 | deterministic | Every unit is covered by a CLO | Error |
| COV-02/03 | deterministic | CLOs map to existing units; every CLO maps to a unit | Error |
| COV-04 | deterministic | CLO not mapped to too many units (configurable) | Warning |
| COV-05 | heuristic | CLO statement aligned with its units | Warning |
| LAB-01 | deterministic | Lab CLOs exist if and only if there are lab credit hours | Error |
| LAB-02 | deterministic | A theory unit is not covered only by lab CLOs | Warning |
| HRS-01/02/03 | deterministic | Credit split adds up; unit hours equal the target (15 × theory credits); hours positive | Error |
| HRS-04 | deterministic | Hours of existing units unchanged (revision) | Warning, faculty confirmation |
| PRE-01 | deterministic | Prerequisite has a CDF | Warning |
| PRE-02 | deterministic | No prerequisite cycle involving the course | Error |
| PRE-03 | deterministic | Evidence courses do not need prerequisites outside the course's foundation | Warning |
| PRE-04 | heuristic | Units do not repeat prerequisite units (unless marked as revision) | Warning |
| RED-01/02 | heuristic | No overlapping units or CLOs | Warning |
| OBJ-01/02 | det./heuristic | Objectives present and reflected in units or CLOs | Warning |
| ASM-01/02 | deterministic | Every CLO assessed; assessment refers to real CLOs | Error |
| ASM-03 | heuristic | Lab CLOs have a lab/project task; higher-order CLOs are not assessed only by exams | Warning |
| ASM-04 | deterministic | Tool names used in the program's CDFs | Information |
| GA-01/02 | deterministic | Mapping present, no duplicates; numbers used in the program's CDFs | Error / Warning |
| GA-03 | deterministic | Mapping of existing CLOs unchanged | Warning |
| GA-04 | deterministic | GA/SO definitions are not in the dataset, so all mappings need faculty confirmation | Warning (always) |
| REQ-01 | heuristic | Requested concepts appear; explains via excluded recommendations or unused candidates | Warning |
| EVD-01 | deterministic | Cited evidence IDs exist | Error |
| EVD-02 | deterministic | Reference text appears in the cited evidence (Information if the stored evidence is truncated) | Error |
| EVD-03 | heuristic | Cited evidence supports the item | Warning |
| EVD-04 | deterministic | Evidence has source document and pages | Warning |
| PRV-01 | heuristic | Item without supporting evidence is a new AI proposal requiring verification (never rejected) | Information |

Every unit, CLO and addition is classified as `institutional_evidence`, `ai_proposal_partially_supported` or
`ai_proposal_requires_verification`. Gemini may propose emerging topics with no evidence; they are flagged, not removed.

### Report

`status` is `errors_found`, `warnings_found` or `no_issues_found`, and `academically_approved` is always `false`. The report has counts
of passed, failed, warning and information checks; each issue has rule ID, category, kind, severity, target, explanation, suggestion,
evidence and whether faculty confirmation is required. Heuristic issues include a similarity score labelled as an estimate, not accuracy.

### Refinement

`--refine N` (0–2) sends the errors and warnings (except GA-04 and prerequisite-record issues, which Gemini cannot fix) with the
previous draft back to Gemini, asking it to fix them and keep everything else. The new draft is reassembled, so existing units are
still restored if dropped, and revalidated. It is kept only if it has fewer issues (error = 10, warning = 1); otherwise the previous
draft is kept and refinement stops. Unresolved issues are listed under `refinement.unresolved_issues`.

### Thresholds

In `validation/engine.py` (`DEFAULTS`), per similarity method: alignment, duplicate, repetition, objective, evidence support,
strong support and requirement thresholds; `max_units_per_clo` 4 and `max_unit_share` 0.6. **These are initial values, not
calibrated:** they need empirical evaluation against faculty-reviewed drafts before heuristic results are relied on. Pass
`settings={...}` to `validate_draft` to change them.

### Limitations

- Verb lists are a fixed taxonomy; verbs with several meanings are matched to any listed level, and context detection is pattern-based.
- Lexical similarity misses synonyms (for example "containerized" vs "containers"); embeddings are better but still heuristic.
- GA/SO definitions are not in the dataset, so mappings cannot be checked for meaning.
- Drafts saved before this phase do not store the requirements or candidate list, so `REQ-01` cannot explain why a topic was left out.

## Internal HTTP API (phase 9)

`api/` exposes the existing pipeline to the AccredCUI backend through FastAPI. It reuses `generation/`, `knowledge/` and `validation/` and adds no AI logic of its own.

```powershell
pip install -r requirements-api.txt
uvicorn api.app:app --host 127.0.0.1 --port 8001
```

The graph, corpus and embedding model are loaded once at start-up. Every endpoint except `GET /health` needs the `X-Internal-Key` header (`AI_SERVICE_KEY`). There are no public docs.

| Endpoint | Purpose | Gemini |
|---|---|---|
| `GET /health`, `GET /ready` | Liveness; readiness (knowledge base, model, provider configured, mock mode) | no |
| `GET /cdfs`, `GET /cdfs/lookup`, `GET /cdfs/{id}` | Institutional CDF versions and content | no |
| `POST /topics` | Topic ranking (hybrid retrieval and curriculum graph) | no |
| `POST /generate` | CLOs, CDF revision or new-course CDF, with validation; `refine_attempts` defaults to 0; `use_cache` reuses identical responses | yes |
| `POST /validate` | Academic validation of any draft, including manual ones | no |
| `POST /refine` | Bounded refinement of an AI draft (1–2 attempts) | yes |

Errors are returned as structured JSON with safe messages:

- `QUOTA_EXHAUSTED` / `RATE_LIMITED`: 429, with `Retry-After`
- `PROVIDER_UNAVAILABLE`: 503
- `TIMEOUT`: 504
- `DUPLICATE_REQUEST` / `BUSY`: 409

A failed live request is never replaced by mock output. Mock mode (`AI_MOCK_PROVIDER=1`, development and test only) replays saved drafts, or the unchanged institutional CDF for revision and CLO modes. Tests: `tests/test_api_service.py` (always) and `tests/test_api_app.py` (needs fastapi and httpx); both use mocked providers.
