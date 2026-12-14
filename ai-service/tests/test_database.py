import json
import os
import tempfile
import unittest
from pathlib import Path

from knowledge import database
from tests.fakes import chunk

DOC = "aaaaaaaaaaaa"


def kb_fixture(root):
    (Path(root) / "documents").mkdir()
    record = {"document_id": DOC, "course": {"code": "ABC101"}}
    (Path(root) / "documents" / f"{DOC}.json").write_text(json.dumps(record))
    relations = {
        "documents": [{"document_id": DOC, "sha256": "f" * 64, "course_code": "ABC101", "course_title": "Testing", "cdf_version": "4.0",
                       "extraction_status": "partial", "parser_version": "1.8", "pages": 2, "programs": ["BSCS", "BSSE"],
                       "occurrences": [{"path": "BSSE/a.pdf", "program": "BSSE", "file": "a.pdf", "version_from_name": "4.0"},
                                       {"path": "BSCS/a.pdf", "program": "BSCS", "file": "a.pdf", "version_from_name": "4.0"}]}],
        "prerequisites": [
            {"document_id": DOC, "course_code": "ABC101", "prerequisite_code": "XYZ100", "prerequisite_title_raw": "Basics", "raw": "XYZ100- Basics", "resolved": True, "title_matches": True},
            {"document_id": DOC, "course_code": "ABC101", "prerequisite_code": None, "prerequisite_title_raw": None, "raw": "CS303-Design", "resolved": False, "title_matches": None},
        ],
    }
    base = chunk("ABC101:unit-1:abc", "ABC101 Testing | Unit 1\nUnit testing")
    chunks = [dict(base, course_code="ABC101", course_title="Testing", section_type="unit", section_key="unit-1", data={"unit": 1},
                   programs=["BSCS", "BSSE"], cdf_versions=["4.0"], variant_count=2, quality_flags=[{"field": "x", "document_id": DOC}],
                   char_count=len(base["text"]), sources=[{"document_id": DOC, "pages": [1, 2]}])]
    manifest = {"model_name": "m", "model_revision": "r", "dimension": 384, "max_seq_length": 256, "normalized": True}
    vectors = [{"content_hash": base["content_hash"], "model_name": "m", "model_revision": "r", "segment_index": 0, "segment_count": 1,
                "segment_text": base["text"], "token_count": 9, "embedding": [1.0] + [0.0] * 383, "embedded_at": "2026-12-13T00:00:00+00:00"},
               {"content_hash": "0" * 64, "model_name": "m", "model_revision": "r", "segment_index": 0, "segment_count": 1, "segment_text": "old",
                "token_count": 1, "embedding": [1.0] + [0.0] * 383, "embedded_at": "2026-12-13T00:00:00+00:00"}]
    return chunks, relations, manifest, vectors


class RowBuildingTests(unittest.TestCase):
    def test_rows_preserve_metadata_and_traceability(self):
        with tempfile.TemporaryDirectory() as root:
            chunks, relations, manifest, vectors = kb_fixture(root)
            rows = database.build_rows(root, chunks, relations, manifest, vectors)
        self.assertEqual({t: len(r) for t, r in rows.items()}, {"source_documents": 1, "document_occurrences": 2, "chunks": 1, "chunk_sources": 1,
                                                                 "prerequisites": 2, "embedding_models": 1, "chunk_embeddings": 1})
        self.assertEqual(rows["chunk_sources"][0], ("ABC101:unit-1:abc", DOC, [1, 2]))
        chunk_row = dict(zip(database.COLUMNS["chunks"], rows["chunks"][0]))
        self.assertEqual((chunk_row["content_hash"], chunk_row["programs"], chunk_row["variant_count"]), (chunks[0]["content_hash"], ["BSCS", "BSSE"], 2))
        self.assertEqual(json.loads(chunk_row["quality_flags"])[0]["document_id"], DOC)
        self.assertEqual([r[3] for r in rows["prerequisites"]], ["XYZ100", "CS303-Design"])
        embedding = dict(zip(database.COLUMNS["chunk_embeddings"], rows["chunk_embeddings"][0]))
        self.assertTrue(embedding["embedding"].startswith("[1.0,0.0"))
        self.assertEqual((embedding["model_name"], embedding["model_revision"]), ("m", "r"))

    def test_upserts_are_idempotent_statements(self):
        self.assertIn("WHERE kb.chunks.content_hash IS DISTINCT FROM EXCLUDED.content_hash", database.upsert_sql("chunks"))
        self.assertIn("WHERE kb.source_documents.record_hash IS DISTINCT FROM EXCLUDED.record_hash", database.upsert_sql("source_documents"))
        self.assertIn("ON CONFLICT (content_hash, model_name, model_revision, segment_index) DO NOTHING", database.upsert_sql("chunk_embeddings"))
        self.assertIn("ON CONFLICT (document_id, course_code, prerequisite_key) DO NOTHING", database.upsert_sql("prerequisites"))
        self.assertEqual(database.TABLES.index("chunks") < database.TABLES.index("chunk_embeddings"), True)

    def test_env_file_parsing(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / ".env"
            path.write_text("# comment\nKB_DATABASE_URL='postgresql://u:p@h/db?sslmode=require'\n")
            self.assertEqual(database.read_env(path)["KB_DATABASE_URL"], "postgresql://u:p@h/db?sslmode=require")


@unittest.skipUnless(os.environ.get("KB_TEST_DATABASE_URL"), "set KB_TEST_DATABASE_URL to a disposable database with pgvector")
class ImportIntegrationTests(unittest.TestCase):
    def test_repeated_import_creates_no_duplicates(self):
        with tempfile.TemporaryDirectory() as root:
            rows = database.build_rows(root, *kb_fixture(root))
        with database.connect(os.environ["KB_TEST_DATABASE_URL"]) as conn:
            database.apply_schema(conn)
            database.import_knowledge_base(conn, rows)
            second = database.import_knowledge_base(conn, rows)
            for table in database.TABLES:
                self.assertEqual((second[table]["inserted"], second[table]["updated"]), (0, 0), table)
            with conn.cursor() as cur:
                cur.execute("SELECT count(*) FROM kb.chunk_embeddings WHERE content_hash = %s", (rows["chunks"][0][1],))
                self.assertEqual(cur.fetchone()[0], 1)
            conn.rollback()


if __name__ == "__main__":
    unittest.main()
