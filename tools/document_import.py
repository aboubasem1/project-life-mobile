"""Local-only text preparation for LifeOS. No upload or background service."""
import argparse
from pathlib import Path
import subprocess
import sys
import tempfile


def scan_page(source, page_number, lang):
    # Only the selected page is rasterized. No scan is written to disk.
    number = str(page_number)
    image = subprocess.run(
        ["pdftoppm", "-f", number, "-l", number, "-singlefile", "-scale-to", "2500",
         "-gray", str(source)], check=True, capture_output=True, timeout=30).stdout
    if not image.startswith(b"P5"):
        raise ValueError(f"Seite {number} konnte nicht gerendert werden")
    text = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", lang], input=image,
        check=True, capture_output=True, timeout=90).stdout.decode().strip()
    if not text:
        raise ValueError(f"Seite {number} ohne lesbaren Text. Bitte Original prüfen")
    return f"[OCR Seite {number} · bitte prüfen]\n{text}"


def convert(source, engine="auto", lang="deu", *, converter=None):
    source = source.resolve(strict=True)
    suffix = source.suffix.lower()
    if not source.is_file() or suffix not in {".pdf", ".png", ".jpg", ".jpeg"}:
        raise ValueError("PDF, PNG oder JPEG erwartet")
    if source.stat().st_size > 25 * 1024**2:
        raise ValueError("Datei größer als 25 MiB")
    if engine == "hybrid" and suffix != ".pdf":
        raise ValueError("Hybridmodus nur für PDF")
    if engine == "docling":
        if converter is None:
            from docling.document_converter import DocumentConverter
            converter = DocumentConverter()
        result = converter.convert(source, max_num_pages=50)
        if result.status.value != "success":
            raise ValueError("Docling konnte das Dokument nicht vollständig lesen")
        text = result.document.export_to_markdown()
    elif suffix == ".pdf":
        text = subprocess.run(["pdftotext", "-enc", "UTF-8", str(source), "-"],
                              check=True, capture_output=True, timeout=60).stdout.decode()
        pages = text.rstrip("\n").removesuffix("\f").split("\f")
        if engine == "hybrid" and len(pages) > 50:
            raise ValueError("Hybridmodus unterstützt maximal 50 Seiten")
        for index, page in enumerate(pages):
            if page.strip():
                continue
            if engine != "hybrid":
                raise ValueError("Leere oder gescannte Seite. Bitte --engine hybrid oder docling verwenden")
            pages[index] = scan_page(source, index + 1, lang)
        text = "\f".join(pages)
    else:
        text = subprocess.run(["tesseract", str(source), "stdout", "-l", lang],
                              check=True, capture_output=True, timeout=90).stdout.decode()
    text = text.replace("\f", "\n\n").strip()
    if not text or "\x00" in text or len(text.encode("utf-16-le")) > 60000:
        raise ValueError("Text fehlt oder überschreitet das Limit von 30.000 Zeichen")
    return text


def prepare(source, folder, engine="auto", lang="deu", *, converter=None):
    text = convert(source, engine, lang, converter=converter)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=folder,
                                     prefix="LifeOS-", suffix=".md", delete=False) as out:
        out.write(text)
    return Path(out.name)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path, nargs="+", help="1 bis 20 lokale Dateien")
    parser.add_argument("--out", type=Path, default=Path.cwd())
    parser.add_argument("--engine", choices=["auto", "hybrid", "docling"], default="auto")
    parser.add_argument("--lang", default="deu")
    args = parser.parse_args(argv)
    if len(args.sources) > 20:
        parser.error("Maximal 20 Dateien pro Aufruf")
    converter = None
    if args.engine == "docling" and len(args.sources) > 1:
        try:
            from docling.document_converter import DocumentConverter
            converter = DocumentConverter()
        except Exception as error:
            parser.exit(1, f"Docling nicht verfügbar ({type(error).__name__})\n")

    seen = set()
    failed = False
    for index, source in enumerate(args.sources, 1):
        try:
            path = source.resolve(strict=True)
            if path in seen:
                print(f"Datei {index} bereits verarbeitet", file=sys.stderr)
                continue
            seen.add(path)
            output = prepare(path, args.out, args.engine, args.lang, converter=converter)
        except Exception as error:
            # Third-party converters may include document content in exceptions.
            reason = str(error) if type(error) is ValueError and args.engine != "docling" else type(error).__name__
            print(f"Import fehlgeschlagen (Datei {index}): {reason}", file=sys.stderr)
            failed = True
            continue
        if len(args.sources) > 1:
            print(f"Datei {index} erfolgreich", file=sys.stderr)
        print(output, flush=True)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
