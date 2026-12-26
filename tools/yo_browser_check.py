"""Offline browser regression for YO; no real API calls or credentials."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

ORIGIN = "https://lifeos.invalid"
STATE = {
    "freeOnly": True, "freeReady": True,
    "paid": {"ready": False, "model": "Test", "maxEur": 0, "monthEur": 0, "monthLimitEur": 0},
    "subscription": {"available": False, "connected": False, "needsLogin": False, "ready": False},
    "turns": [],
}


def check(browser, root, width, height):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  has_touch=width <= 860, service_workers="block",
                                  timezone_id="Europe/Berlin", locale="de-DE",
                                  reduced_motion="reduce")
    context.add_init_script("""localStorage.setItem('life-os-v1-device-sync',
        JSON.stringify({roomId:'test-room',deviceToken:'test-token'}));""")
    page = context.new_page()
    page.set_default_timeout(10000)
    errors, asks = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def serve(route):
        request = route.request
        parsed = urlsplit(request.url)
        if parsed.path == "/api/jo" and request.method == "GET":
            assert request.headers.get("authorization") == "Bearer test-token"
            return route.fulfill(json=STATE)
        if parsed.path == "/api/jo/ask":
            asks.append(request.post_data_json)
            return route.fulfill(json=STATE)
        if request.url.startswith(ORIGIN + "/") and request.method == "GET":
            asset = (root / (parsed.path.lstrip("/") or "index.html")).resolve()
            if asset.is_relative_to(root) and asset.is_file():
                return route.fulfill(path=asset)
        route.abort()

    context.route("**/*", serve)
    page.goto(ORIGIN + "/#/heute?action=yo&text=Testfrage", wait_until="domcontentloaded")
    dialog = page.get_by_role("dialog", name="YO fragen")
    expect(dialog).to_be_visible()
    composer = dialog.get_by_role("textbox", name="Frage an YO")
    expect(composer).to_have_value("Testfrage")
    assert not asks, "Shortcut must not send automatically"
    assert "action=yo" not in page.url
    expect(dialog.get_by_role("switch", name="Kostenlos", exact=False)).to_be_checked()
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    if width <= 860:
        bounds = dialog.bounding_box()
        assert bounds["width"] >= width - 2 and bounds["height"] >= height - 2, bounds
    page.keyboard.press("Escape")
    expect(dialog).not_to_be_visible()
    launcher = page.get_by_role("button", name="YO öffnen", exact=True)
    expect(launcher).to_be_visible()
    assert launcher.bounding_box()["width"] >= 44
    assert launcher.bounding_box()["height"] >= 44
    launcher.click()
    expect(dialog).to_be_visible()
    expect(composer).to_have_value("")
    composer.fill("Hallo YO")
    dialog.get_by_role("button", name="Frage senden").click()
    expect(composer).to_have_value("")
    assert len(asks) == 1 and asks[0]["question"] == "Hallo YO"
    dialog.get_by_role("button", name="Schließen").click()
    expect(dialog).not_to_be_visible()
    assert not errors, errors
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    context.close()
    print(f"PASS YO {width}x{height}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dist", type=Path)
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        for size in [(320, 568), (390, 844), (1440, 900)]:
            check(browser, args.dist.resolve(), *size)
        browser.close()
