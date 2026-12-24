"""Offline regression test against a built LifeOS web directory."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = "https://lifeos.invalid"
CELLS = [
    {"start_row_offset_idx": n // 2, "start_col_offset_idx": n % 2, "text": value}
    for n, value in enumerate(["Summe", "12 EUR", "Fällig", "02.01.2027"])
]
TABLE = {"schema_name": "DoclingDocument", "texts": [],
         "tables": [{"data": {"table_cells": CELLS}}]}


def check(browser, root, width, height):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  has_touch=True, service_workers="block",
                                  timezone_id="Europe/Berlin", locale="de-DE")
    page = context.new_page()
    page.set_default_timeout(6000)
    errors = []
    writes = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def serve(route):
        request = route.request
        if request.method not in ("GET", "HEAD"):
            writes.append(urlsplit(request.url).path)
        elif request.url.startswith(ORIGIN + "/"):
            path = urlsplit(request.url).path.lstrip("/") or "index.html"
            asset = (root / path).resolve()
            if asset.is_relative_to(root) and asset.is_file():
                return route.fulfill(path=asset)
        route.abort()

    context.route("**/*", serve)
    page.clock.set_fixed_time("2026-12-24T07:00:00Z")
    page.goto(ORIGIN, wait_until="domcontentloaded")
    page.get_by_role("button", name="Später fortsetzen").click()
    page.get_by_role("button", name="Mit Jo AI erfassen").click()
    picker = page.locator('input[accept*=".json"]')
    editor = page.locator(".capture-sheet__input")
    for name, data in [("bad.json", b"{}"), ("bad.txt", b"Rechnung \xff 12 EUR"),
                       ("large.txt", b"x" * (512 * 1024 + 1))]:
        picker.set_input_files({"name": name, "mimeType": "text/plain", "buffer": data})
        expect(page.locator(".capture-sheet__error")).to_be_visible()
        expect(editor).to_have_value("")
        expect(picker).to_be_visible()

    picker.set_input_files({"name": "draft.txt", "mimeType": "text/plain", "buffer": b"Draft"})
    page.get_by_role("button", name="Import verwerfen").click()
    expect(editor).to_have_value("")
    picker.set_input_files({"name": "invoice.json", "mimeType": "application/json",
                            "buffer": json.dumps(TABLE).encode()})
    expect(page.get_by_text("12 EUR · 2027-01-02")).to_be_visible()
    save = page.get_by_role("button", name="In Inbox speichern")
    expect(save).to_be_enabled()
    save.click(trial=True)
    box = save.bounding_box()
    assert box and box["x"] >= 0 and box["x"] + box["width"] <= width + 1, box
    assert box["height"] >= 44 and box["y"] >= 0 and box["y"] + box["height"] <= height + 1, box
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    save.click()
    expect(page.get_by_text("Mögliche Fristen · 2027-01-02")).to_be_visible()
    page.wait_for_function("localStorage['life-os-v1-life']?.includes('Summe | 12 EUR')")
    assert not errors, errors
    assert not writes, writes
    context.close()
    print(f"PASS {width}x{height}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dist", type=Path)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    root = args.dist.resolve(strict=True)
    if not (root / "index.html").is_file():
        parser.error("Expected a Vite build with index.html")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        for size in [(320, 568), (390, 844), (768, 1024)]:
            check(browser, root, *size)
        browser.close()
