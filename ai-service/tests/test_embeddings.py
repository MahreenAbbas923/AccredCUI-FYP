import json
import tempfile
import unittest
from pathlib import Path

from knowledge.embeddings import generate_embeddings, load_embeddings, segment_chunk, validate_embeddings, vector_problems
from tests.fakes import FakeModel, chunk

REVISION = "abc123def4567890"


def write_kb(folder, chunks):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "chunks.jsonl").write_text("".join(json.dumps(c) + "\n" for c in chunks), encoding="utf-8")


class SegmentationTests(unittest.TestCase):
    def test_short_chunk_is_one_segment(self):
        segments = segment_chunk(FakeModel(), chunk("A:unit-1:x", "ABC101 T | Unit 1\nshort text"))
        self.assertEqual([(s["segment_index"], s["segment_count"]) for s in segments], [(0, 1)])

    def test_long_chunk_split_without_truncation(self):
        body = " ".join(f"w{i}" for i in range(50))
        source = chunk("A:contents:x", f"ABC101 T | Contents\n{body}")
        segments = segment_chunk(FakeModel(max_seq_length=20), source)
        self.assertGreater(len(segments), 1)
        self.assertTrue(all(s["token_count"] <= 20 for s in segments))
        self.assertTrue(all(s["segment_text"].startswith("ABC101 T | Contents\n") for s in segments))
        self.assertEqual(" ".join(s["segment_text"].split("\n", 1)[1] for s in segments), body)
        self.assertEqual({(s["chunk_id"], s["content_hash"]) for s in segments}, {(source["chunk_id"], source["content_hash"])})

    def test_unsplittable_segment_raises(self):
        with self.assertRaises(ValueError):
            segment_chunk(FakeModel(max_seq_length=3), chunk("A:x:y", "one two three four\nfive"))


class VectorTests(unittest.TestCase):
    def test_vector_checks(self):
        self.assertEqual(vector_problems([1.0] + [0.0] * 383), [])
        self.assertTrue(vector_problems([1.0] * 10))
        self.assertTrue(vector_problems([float("nan")] + [0.0] * 383))
        self.assertTrue(vector_problems([0.5] + [0.0] * 383))


class GenerationTests(unittest.TestCase):
    def test_resumable_without_duplicates_and_metadata_kept(self):
        with tempfile.TemporaryDirectory() as root:
            kb, base = Path(root) / "kb", Path(root) / "emb"
            chunks = [chunk(f"ABC101:unit-{i}:h", f"ABC101 T | Unit {i}\ntopic {i} " + "word " * (i * 15)) for i in range(1, 6)]
            write_kb(kb, chunks)
            model = FakeModel(max_seq_length=40)
            first = generate_embeddings(kb, base, model, "org/model", REVISION, batch_size=2, limit=3, progress=lambda m: None)
            self.assertEqual(first["embedded_now"], 3)
            second = generate_embeddings(kb, base, model, "org/model", REVISION, batch_size=2, progress=lambda m: None)
            self.assertEqual(second["remaining"], 0)
            third = generate_embeddings(kb, base, model, "org/model", REVISION, progress=lambda m: None)
            self.assertEqual(third["embedded_now"], 0)
            self.assertEqual(model.encoded, first["planned"])
            manifest, rows = load_embeddings(base / "model" / REVISION[:12])
            self.assertEqual((manifest["model_revision"], manifest["dimension"], manifest["normalized"]), (REVISION, 384, True))
            self.assertEqual(len(rows), first["planned"])
            self.assertEqual({r["chunk_id"] for r in rows}, {c["chunk_id"] for c in chunks})
            self.assertTrue(all(r["content_hash"] == next(c["content_hash"] for c in chunks if c["chunk_id"] == r["chunk_id"]) for r in rows))
            report = validate_embeddings(chunks, rows, manifest)
            self.assertTrue(report["passed"], report["problems"])
            self.assertGreater(report["split_chunks"], 0)

    def test_damaged_trailing_line_is_dropped_and_recomputed(self):
        with tempfile.TemporaryDirectory() as root:
            kb, base = Path(root) / "kb", Path(root) / "emb"
            chunks = [chunk("A:unit-1:h", "A T | Unit 1\nalpha"), chunk("A:unit-2:h", "A T | Unit 2\nbeta")]
            write_kb(kb, chunks)
            generate_embeddings(kb, base, FakeModel(), "org/model", REVISION, progress=lambda m: None)
            path = base / "model" / REVISION[:12] / "embeddings.jsonl"
            lines = path.read_text().splitlines(keepends=True)
            path.write_text(lines[0] + lines[1][:40])
            result = generate_embeddings(kb, base, FakeModel(), "org/model", REVISION, progress=lambda m: None)
            self.assertEqual(result["embedded_now"], 1)
            manifest, rows = load_embeddings(path.parent)
            self.assertTrue(validate_embeddings(chunks, rows, manifest)["passed"])

    def test_validation_detects_problems(self):
        chunks = [chunk("A:unit-1:h", "A T | Unit 1\nalpha"), chunk("A:unit-2:h", "A T | Unit 2\nbeta")]
        manifest = {"model_name": "m", "model_revision": "r", "dimension": 384, "max_seq_length": 256}
        good = {"chunk_id": "A:unit-1:h", "content_hash": chunks[0]["content_hash"], "segment_index": 0, "segment_count": 1, "token_count": 5,
                "model_name": "m", "model_revision": "r", "embedding": [1.0] + [0.0] * 383}
        report = validate_embeddings(chunks, [good, dict(good), dict(good, model_revision="other", embedding=[0.1] * 384)], manifest)
        self.assertFalse(report["passed"])
        text = " ".join(report["problems"])
        for expected in ("duplicate embedding", "model metadata", "norm", "A:unit-2:h: missing"):
            self.assertIn(expected, text)


if __name__ == "__main__":
    unittest.main()
