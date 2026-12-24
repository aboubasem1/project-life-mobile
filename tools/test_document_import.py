import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from document_import import convert, prepare


class ImportTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.source = self.folder / "invoice.pdf"
        self.source.touch()

    @patch("document_import.subprocess.run")
    def test_repeated_import_preserves_both_files(self, run):
        run.return_value.stdout = b"Invoice\n\fPage 2\n\f"
        first, second = [prepare(self.source, self.folder) for _ in range(2)]
        self.assertNotEqual(first, second)
        self.assertEqual(first.read_text(), second.read_text())
        self.assertIn("Page 2", first.read_text())
        self.assertFalse(first.stat().st_mode & 0o077)

    @patch("document_import.subprocess.run")
    def test_no_partial_output(self, run):
        for content in [b"", b"Page 1\f\f", b"a"*30001, b"abc\x00"]:
            run.return_value.stdout = content
            with self.assertRaises(ValueError):
                prepare(self.source, self.folder)
        self.assertFalse(list(self.folder.glob("*.md")))

    @patch("document_import.subprocess.run")
    def test_hybrid_renders_only_missing_page(self, run):
        run.side_effect = [Mock(stdout=b"Start\f\fEnd\f"), Mock(stdout=b"P5\nimage"),
                           Mock(stdout=b"12 EUR")]
        text = convert(self.source, "hybrid")
        self.assertEqual(text, "Start\n\n[OCR Seite 2 · bitte prüfen]\n12 EUR\n\nEnd")
        self.assertEqual(run.call_args_list[1].args[0][1:5], ["-f", "2", "-l", "2"])
        self.assertEqual(run.call_args_list[2].kwargs["input"], b"P5\nimage")

    @patch("document_import.subprocess.run")
    def test_hybrid_rejects_empty_ocr_and_overflow_without_output(self, run):
        run.side_effect = [Mock(stdout=b"Start\f\f"), Mock(stdout=b"P5\nimage"),
                           Mock(stdout=b" "), Mock(stdout=b"x\f"*51)]
        for _ in range(2):
            with self.assertRaises(ValueError):
                prepare(self.source, self.folder, "hybrid")
        self.assertEqual(run.call_count, 4)
        self.assertFalse(list(self.folder.glob("*.md")))

    def test_unsupported(self):
        path = self.folder / "data.bin"
        path.touch()
        with self.assertRaises(ValueError):
            convert(path)


if __name__ == "__main__":
    unittest.main()
