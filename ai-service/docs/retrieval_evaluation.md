# Retrieval evaluation plan (leakage-safe)

Written before any reference answers or relevance labels exist. The order below matters: queries and labels are fixed before anyone looks at what the retriever returns.

## 1. What is evaluated

Three modes on identical queries and filters: `semantic`, `bm25`, `hybrid` (RRF). Defaults stay frozen during labelling: `rrf_k=60`, equal weights, 50 candidates per ranker.

## 2. Split by course, not by query

Tuning (tokenizer, RRF k, weights, candidate depth) may only use **dev** courses. **Test** courses are untouched until the final run.

- Assignment is deterministic and blind to content: a course is **test** when `int(sha256(course_code).hexdigest(), 16) % 10 < 3` (about 30% of the 98 codes), otherwise **dev**.
- All variants and program copies of a course fall in the same split, so a near-duplicate CDF in dev cannot leak the answer to a test query.

## 3. Writing queries without leakage

- Write queries from information needs, not from chunk text. Use sources independent of the knowledge base: faculty requests, accreditation (NCEAC/HEC) wording, and the course syllabus the department already keeps.
- No copying or near-copying of CLO statements, unit topics or objectives. A query must not share any run of five or more consecutive words with its relevant chunks. Check this automatically before freezing.
- Course codes may appear only in queries of the "code lookup" type.
- Query types (aim for at least 10 test queries per type):
  1. code lookup ("CSE302 assessment of CLO-3")
  2. topic, no code ("courses that teach reinforcement learning")
  3. outcome or Bloom level ("design-level outcomes for software quality")
  4. filtered ("BSCS version 3.1 neural network outcomes")
  5. version conflict (questions whose answer differs between CDF versions)
  6. negative (topics absent from the dataset; the correct output is no relevant chunk in the top k)
- Freeze the query file (`queries_test.jsonl`, with its SHA-256 recorded) before running any retrieval on test courses.

## 4. Labelling relevance

- Label against the knowledge base, not against system output. For each query, the annotator selects relevant chunks by `(course_code, section_type, section_key)` from the structured JSON or `chunks.jsonl`. Every variant of a key is relevant unless the query names a version or program.
- Grades: 2 = directly answers, 1 = partially relevant, 0 = not relevant.
- To catch relevant chunks the annotator missed, pool the top 10 of all three modes **after** the first labelling pass. Judge pooled items blind to which mode returned them, and record them as additions without changing earlier labels.
- Two annotators label at least 20% of queries independently; report Cohen's kappa. Disagreements are resolved before the test run, never after seeing scores.

## 5. Metrics

- Recall@5 and @10, MRR@10, nDCG@10 (graded), per mode and per query type.
- Filter correctness: every returned source satisfies the program and version filters (expected 100%).
- Attribution completeness: every result carries a document ID, a file path and pages (expected 100%).
- Negative queries: the share with no grade-2 chunk in the top 5.
- 95% confidence intervals by bootstrap over queries (1,000 resamples), plus a paired comparison of hybrid against each baseline.

## 6. Rules

- Dev results may change parameters; test results may not. A parameter change after the test run needs a new, unseen test set.
- Report every run, including failed configurations, with the code revision and model revision (`kb.embedding_models.model_revision`).
- Reference answers for generation (a later phase) are written from the labelled chunks and source PDFs only, never from retriever or LLM output.
