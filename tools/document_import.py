"""Local-only text preparation for LifeOS. No upload or background service."""
import argparse
from pathlib import Path
import subprocess
import tempfile


def convert(source, engine="auto", lang="deu"):
    source = source.resolve(strict=True)
    suffix = source.suffix.lower()
    if not source.is_file() or suffix not in {".pdf", ".png", ".jpg", ".jpeg"}:
        raise ValueError("PDF, PNG oder JPEG erwartet")
    if source.stat().st_size > 25 * 1024**2:
        raise ValueError("Datei größer als 25 MiB")
    if engine == "docling":
        from docling.document_converter import DocumentConverter
        result = DocumentConverter().convert(source, max_num_pages=50)
        if result.status.value != "success":
            raise ValueError("Docling konnte das Dokument nicht vollständig lesen")
        text = result.document.export_to_markdown()
    elif suffix == ".pdf":
        text = subprocess.run(["pdftotext", "-enc", "UTF-8", str(source), "-"],
                              check=True, capture_output=True, timeout=60).stdout.decode()
        if not text.strip() or any(not page.strip() for page in text.rstrip("\n").removesuffix("\f").split("\f")):
            raise ValueError("Leere oder gescannte Seite. Bitte Docling verwenden")
    else:
        text = subprocess.run(["tesseract", str(source), "stdout", "-l", lang],
                              check=True, capture_output=True, timeout=90).stdout.decode()
    text = text.replace("\f", "\n\n").strip()
    if not text or "\x00" in text or len(text.encode("utf-16-le")) > 60000:
        raise ValueError("Text fehlt oder überschreitet das Limit von 30.000 Zeichen")
    return text


def prepare(source, folder, engine="auto", lang="deu"):
    text = convert(source, engine, lang)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=folder,
                                     prefix="LifeOS-", suffix=".md", delete=False) as out:
        out.write(text)
    return Path(out.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--out", type=Path, default=Path.cwd())
    parser.add_argument("--engine", choices=["auto", "docling"], default="auto")
    parser.add_argument("--lang", default="deu")
    args = parser.parse_args()
    try:
        print(prepare(args.source, args.out, args.engine, args.lang))
    except (OSError, ValueError, ImportError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Import fehlgeschlagen: {error}\n")
