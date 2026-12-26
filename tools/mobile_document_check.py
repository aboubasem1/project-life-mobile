"""Offline regression test against a built LifeOS web directory."""
import argparse
import json
from tempfile import TemporaryDirectory
from document_import import prepare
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


def mixed_pdf(browser):
    with TemporaryDirectory() as folder:
        source = Path(folder) / "mixed.pdf"
        page = browser.new_page()
        page.set_content("""<div style="break-after:page">Rechnung 12 EUR</div>
            <canvas width="720" height="180"></canvas>
            <script>
              const ctx = document.querySelector("canvas").getContext("2d")
              ctx.font = "bold 42px sans-serif"
              ctx.fillText("Zahlbar bis 02.01.2027", 40, 100)
            </script>""")
        page.pdf(path=source, format="A4")
        page.close()
        data = prepare(source, Path(folder), "hybrid", "eng").read_bytes()
        assert b"OCR Seite 2" in data and b"OCR Seite 1" not in data
        return {"name": "mixed.md", "mimeType": "text/markdown", "buffer": data}


def check_radar(page):
    page.get_by_text("Marktradar · Einkauf", exact=True).click()
    panel = page.locator("details").filter(has_text="Marktradar · Einkauf")
    for shop, amount, unit, price, shipping in [
        ("Nord", "500", "g", "12", "4"), ("West", "1", "kg", "26,99", "0")
    ]:
        for name, value in [("product","Resin"), ("shop",shop), ("quantity",amount),
                            ("price",price), ("shipping",shipping)]:
            panel.locator(f'input[name="{name}"]').fill(value)
        panel.locator("select").select_option(label=unit)
        panel.get_by_role("button", name="Angebot speichern").click()
    entries = panel.locator("section div > strong")
    expect(entries).to_have_count(2)
    expect(entries.first).to_contain_text("West · 26,99")
    expect(entries.last).to_contain_text("Nord · 32,00")
    demand = panel.get_by_label("Bedarf (g)")
    demand.fill("450")
    prices = panel.locator("ol li")
    expect(prices.first).to_contain_text("Nord · 16,00")
    expect(prices.first).to_contain_text("50 g übrig")
    demand.fill("1000")
    expect(prices.first).to_contain_text("West · 26,99")
    expect(prices.last).to_contain_text("Nord · 28,00")
    assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    stock = panel.get_by_label("Freier Bestand (g)")
    stock.fill("1200")
    expect(panel.get_by_text("Bedarf gedeckt", exact=False)).to_be_visible()
    expect(prices).to_have_count(0)
    panel.get_by_text("InvenTree-Bestand einlesen").click()
    item = {"pk": 42, "name": "Resin", "units": "kg", "unallocated_stock": 0.5, "in_stock": 4}
    picker = panel.get_by_label("InvenTree-Datei")
    picker.set_input_files({"name":"part.json", "mimeType":"application/json", "buffer":json.dumps(item).encode()})
    expect(panel.get_by_text("Teil #42", exact=False)).to_be_visible()
    expect(stock).to_have_value("1200")
    panel.get_by_text("Bestand übernehmen").click()
    expect(stock).to_have_value("500")
    expect(prices.first).to_contain_text("Nord · 16,00")
    item["units"] = "ml"
    picker.set_input_files({"name":"wrong.json", "mimeType":"application/json", "buffer":json.dumps(item).encode()})
    expect(panel.get_by_role("alert")).to_be_visible()
    expect(stock).to_have_value("500")
    assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    stock.fill("")
    demand.fill("0")
    expect(panel.get_by_role("alert")).to_be_visible()
    expect(prices).to_have_count(0)
    demand.fill("1500")
    panel.get_by_text("Bedarf zurücksetzen").click()
    expect(demand).to_have_value("")
    expect(prices).to_have_count(0)
    panel.get_by_text("Angebot entfernen").first.click()
    panel.get_by_text("Abbrechen", exact=True).click()
    expect(entries).to_have_count(2)
    panel.get_by_text("Angebot entfernen").first.click()
    panel.get_by_text("Entfernen bestätigen").click()
    expect(entries).to_have_count(1)
    assert page.evaluate("JSON.parse(localStorage['lifeos.workshop.offers.v1'])[0].shop === 'Nord'")
    demand.fill("1000")
    stock.fill("500")
    budget = panel.get_by_label("Einkaufsbudget")
    expect(budget).to_contain_text("Geplanter Einkauf · 16,00")
    for name, value in [("product","Papier"), ("shop","Nord"), ("quantity","25"),
                        ("price","5"), ("shipping","2")]:
        panel.locator(f'input[name="{name}"]').fill(value)
    panel.locator("select").select_option(label="Blatt")
    panel.get_by_role("button", name="Angebot speichern").click()
    paper = panel.get_by_label("Bedarf (Blatt)")
    paper.fill("50")
    expect(budget).to_contain_text("Geplanter Einkauf · 28,00")
    expect(budget).to_contain_text("Versand 6,00")
    assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    paper.fill("1,5")
    expect(budget).to_have_count(0)
    paper.fill("50")
    stock.fill("1000")
    expect(budget).to_contain_text("Geplanter Einkauf · 12,00")
    expect(budget).to_contain_text("Aus Bestand gedeckte Positionen · 1")


def check_search(page):
    page.evaluate("""() => {
        const now = new Date().toISOString()
        const knowledge = Array.from({length:45}, (_,i) => ({
            id:'doc-'+i, title:'Resin '+i, content:i===44?'KI für 3D-Druck':'Werkstatt',
            summary:'', topics:[], tags:i===44?['Labor']:[], source:'', type:'thought',
            createdAt:now, updatedAt:now
        }))
        localStorage.setItem('life-os-v1-life', JSON.stringify({version:2, knowledge, events:[], deleted:{}}))
        location.hash='/knowledge'
    }""")
    page.reload()
    page.get_by_role("button", name="Später fortsetzen").click()
    query = page.get_by_label("Wissen durchsuchen")
    count = page.locator(".knowledge-library__count")
    query.fill("#Labor")
    expect(count).to_have_text("1 Eintrag")
    query.fill("Resin")
    more = page.get_by_role("button", name="Mehr laden (5 übrig)")
    expect(more).to_be_visible()
    more.click()
    expect(page.get_by_text("Resin 44", exact=True).first).to_be_visible()
    query.fill("#Labor")
    expect(count).to_have_text("1 Eintrag")
    query.fill("Resin")
    expect(count).to_have_text("45 Einträge")
    expect(more).to_be_visible()
    query.fill("3D")
    expect(count).to_have_text("1 Eintrag")
    expect(page.get_by_text("Resin 44", exact=True).first).to_be_visible()
    page.get_by_text("Repository & Skills", exact=True).click()
    page.get_by_role("button", name="Katalog übernehmen").click()
    expect(page.get_by_text("53 Quellen gespeichert.", exact=True)).to_be_visible()
    expect(count).to_have_text("53 Einträge")
    page.get_by_role("button", name="Katalog übernehmen").click()
    expect(page.get_by_text("Keine neuen Quellen.", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    assert page.evaluate("JSON.parse(localStorage['life-os-v1-life']).knowledge.length") == 98
    query.fill("Impeccable")
    expect(count).to_have_text("1 Eintrag")
    page.get_by_text("Impeccable", exact=True).click()
    expect(page.get_by_role("link", name="Quelle auf GitHub öffnen")).to_have_attribute("href", "https://github.com/pbakaus/impeccable")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def check(browser, root, width, height, document=None, search=False):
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
    if search:
        check_search(page)
        assert not errors and not writes, (errors, writes)
        context.close()
        print(f"PASS knowledge {width}x{height}")
        return
    question = page.get_by_role("button", name="Diese Frage auslassen")
    question.click()
    expect(page.get_by_role("heading", name="Wie erholt fühlst du dich?")).to_be_visible()
    page.get_by_role("button", name="Stimmung & Erholung auslassen").click()
    expect(page.get_by_role("dialog")).to_contain_text("Schritt 2 von 7")
    page.get_by_role("button", name="Später fortsetzen").click()
    nav = page.get_by_role("navigation", name="Mobile Navigation")
    nav.get_by_role("button", name="Eingang").click()
    nav.get_by_role("button", name="Heute").click()
    page.get_by_role("button", name="Morning Gate 6 Schritte offen Fortsetzen").click()
    expect(page.get_by_role("dialog")).to_contain_text("Schritt 2 von 7")
    page.reload()
    expect(page.get_by_role("dialog")).to_contain_text("Schritt 2 von 7")
    page.get_by_role("button", name="Später fortsetzen").click()
    if not document:
        page.evaluate("location.hash = 'werkstatt='")
        check_radar(page)
        page.get_by_role("dialog", name="Werkstatt").get_by_role("button", name="Schließen").click()
    page.get_by_role("navigation", name="Mobile Navigation").get_by_role("button", name="Eingang").click()
    page.get_by_role("button", name="Erfassen", exact=True).click()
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
    picker.set_input_files(document or {"name": "invoice.json", "mimeType": "application/json",
                            "buffer": json.dumps(TABLE).encode()})
    expect(page.get_by_text("12 EUR · 2027-01-02")).to_be_visible()
    save = page.get_by_role("button", name="Im Eingang speichern")
    expect(save).to_be_enabled()
    save.click(trial=True)
    box = save.bounding_box()
    assert box and box["x"] >= 0 and box["x"] + box["width"] <= width + 1, box
    assert box["height"] >= 44 and box["y"] >= 0 and box["y"] + box["height"] <= height + 1, box
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    save.click()
    expect(page.get_by_text("Mögliche Fristen · 2027-01-02")).to_be_visible()
    marker = "OCR Seite 2" if document else "Summe | 12 EUR"
    page.wait_for_function("value => localStorage['life-os-v1-life']?.includes(value)", arg=marker)
    assert not errors, errors
    assert not writes, writes
    context.close()
    print(f"PASS {width}x{height}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dist", type=Path)
    parser.add_argument("--chromium")
    parser.add_argument("--mixed-pdf", action="store_true")
    args = parser.parse_args()
    root = args.dist.resolve(strict=True)
    if not (root / "index.html").is_file():
        parser.error("Expected a Vite build with index.html")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        for size in [(320, 568), (390, 844), (768, 1024)]:
            check(browser, root, *size)
            check(browser, root, *size, search=True)
        if args.mixed_pdf:
            check(browser, root, 390, 844, mixed_pdf(browser))
            print("PASS mixed PDF to Inbox")
        browser.close()
