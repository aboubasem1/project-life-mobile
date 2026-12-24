from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from document_import import convert, main, prepare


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

    @patch("document_import.subprocess.run")
    def test_batch_continues_and_skips_duplicate(self, run):
        run.return_value.stdout = b"Invoice\f"
        other = self.folder / "other.pdf"
        other.touch()
        with redirect_stdout(StringIO()) as out, redirect_stderr(StringIO()) as err:
            status = main([str(self.source), str(self.folder / "missing.pdf"),
                           str(self.source), str(other), "--out", str(self.folder)])
        self.assertEqual(status, 1)
        self.assertIn("Datei 2", err.getvalue())
        self.assertEqual(run.call_count, 2)
        paths = out.getvalue().splitlines()
        self.assertEqual(len(set(paths)), 2)
        self.assertTrue(all(Path(path).read_text() == "Invoice" for path in paths))

    def test_batch_limit_before_conversion(self):
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit) as error:
            main([str(self.source)] * 21)
        self.assertEqual(error.exception.code, 2)

    def test_docling_batch_reuses_converter_and_rejects_partial_result(self):
        module = Mock()
        converter = module.DocumentConverter.return_value
        partial, success = Mock(), Mock()
        partial.status.value = "partial_success"
        success.status.value = "success"
        success.document.export_to_markdown.return_value = "# Test"
        converter.convert.side_effect = [partial, RuntimeError("private"), success]
        paths = [self.folder / f"{index}.pdf" for index in range(3)]
        for path in paths:
            path.touch()
        with patch.dict("sys.modules", {"docling": Mock(), "docling.document_converter": module}), \
                redirect_stdout(StringIO()) as out, redirect_stderr(StringIO()) as err:
            status = main(["--engine", "docling", "--out", str(self.folder), *map(str, paths)])
        self.assertEqual(status, 1)
        module.DocumentConverter.assert_called_once_with()
        partial.document.export_to_markdown.assert_not_called()
        self.assertNotIn("private", err.getvalue())
        self.assertEqual(list(self.folder.glob("*.md")), [Path(out.getvalue().strip())])
        self.assertEqual(Path(out.getvalue().strip()).read_text(), "# Test")

    def test_unsupported(self):
        path = self.folder / "data.bin"
        path.touch()
        with self.assertRaises(ValueError):
            convert(path)


if __name__ == "__main__":
    unittest.main()
