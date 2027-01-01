"""Offline browser regression for YO; no real API calls or credentials."""
import argparse
import json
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
        JSON.stringify({roomId:'test-room',deviceToken:'test-token'}));
        const today = new Date();
        const date = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');
        localStorage.setItem('project-life-entries', JSON.stringify([{date, anchors:['Test 1','Test 2','Test 3','Test 4','Test 5','Test 6'], anchorsDone:[false,false,false,false,false,false]}]));""")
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
            quiz = dict(kind="yo-learning-v1", answer="BPM misst das Tempo.", question="Was misst BPM?",
                        options=["Tempo", "Lautstärke"], correctIndex=0, explanation="Schläge pro Minute.")
            turn = dict(id="test-turn", parentId=None, question=request.post_data_json["question"],
                        answer=json.dumps(quiz), status="done", route="free", model="test",
                        costEur=0, private=False, inherited=False, sources=[], notice=None, createdAt="2026-12-26")
            return route.fulfill(json={**STATE, "turns": [turn]})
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
    focus_home = page.get_by_role("region", name="Heute", exact=True)
    expect(focus_home).to_be_visible()
    assert focus_home.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    # Real daily priorities: completion is immediate, no backlog refill, undo restores the same row.
    expect(focus_home.locator(".focus-home__tasks li")).to_have_count(5)
    period = focus_home.get_by_role("combobox", name="Tageszeit für Test 1", exact=True)
    period.select_option("pm")
    expect(focus_home.locator("li[data-priority='0']")).to_have_attribute("data-time", "pm")
    expect(focus_home.get_by_role("textbox", name="Frag YO")).to_have_count(0)
    brief = focus_home.get_by_role("button", name="Briefing & Projekte", exact=False)
    brief.click()
    expect(focus_home.get_by_text("Morning Briefing", exact=True)).to_be_visible()
    brief.click()
    first = focus_home.get_by_role("button", name="Test 1 erledigen", exact=True)
    first.focus()
    page.keyboard.press("Enter")
    expect(focus_home.locator(".focus-home__tasks li")).to_have_count(4)
    expect(focus_home.get_by_role("button", name="Test 2 erledigen", exact=True)).to_be_focused()
    expect(focus_home.get_by_role("progressbar")).to_have_attribute("aria-valuenow", "1")
    expect(focus_home.locator(".focus-home__priorities-head > span[aria-hidden=true]")).to_have_text("4")
    focus_home.get_by_role("button", name="Abgeschlossen (1)").click()
    focus_home.get_by_role("button", name="Test 1 wieder öffnen").click()
    expect(focus_home.locator(".focus-home__tasks li")).to_have_count(5)
    expect(focus_home.get_by_role("progressbar")).to_have_attribute("aria-valuenow", "0")
    expect(focus_home.locator(".focus-home__priorities-head > span[aria-hidden=true]")).to_have_text("5")
    expect(period).to_have_value("pm")
    routine = focus_home.get_by_role("button", name="Routine Mode öffnen")
    routine.click()
    selector = page.get_by_role("dialog", name="Welcher Modus?")
    expect(selector).to_be_visible()
    expect(selector.get_by_role("button", name="Morning", exact=False)).to_be_visible()
    expect(selector.get_by_role("button", name="Evening", exact=False)).to_be_visible()
    page.keyboard.press("Escape")
    expect(selector).not_to_be_visible()
    routine.click()
    expect(selector.get_by_role("button", name="Morning", exact=False)).to_be_focused()
    page.keyboard.press("Tab")
    expect(selector.get_by_role("button", name="Evening", exact=False)).to_be_focused()
    page.keyboard.press("Tab")
    expect(selector.get_by_role("button", name="Schließen", exact=True)).to_be_focused()
    selector.get_by_role("button", name="Schließen", exact=True).click()
    expect(selector).not_to_be_visible()
    launcher = page.get_by_role("button", name="YO öffnen", exact=True)
    expect(launcher).to_be_visible()
    assert launcher.bounding_box()["width"] == launcher.bounding_box()["height"] >= 94
    assert launcher.bounding_box()["height"] >= 44
    page.get_by_role("button", name="Navigation öffnen").click()
    areas = page.get_by_role("dialog", name="Alle Bereiche")
    expect(areas.locator(".areaGrid button")).to_have_count(32)
    areas.get_by_role("searchbox").fill("Reels")
    expect(areas.locator(".areaGrid button")).to_have_count(2)
    areas.get_by_role("button", name="Schließen").click()
    expect(areas).not_to_be_visible()
    launcher.click()
    field = focus_home.get_by_role("textbox", name="Frag YO")
    expect(field).to_be_focused()
    expect(focus_home.locator(".quickIcons button")).to_have_count(4)
    expect(focus_home.get_by_role("button", name="Diktieren")).to_be_visible()
    focus_home.get_by_role("button", name="Hinzufügen", exact=True).click()
    additions = page.get_by_role("dialog", name="Hinzufügen")
    for item in ["Task erstellen", "Notiz", "Link", "Video", "Reel-Transkript", "Upload"]:
        expect(additions.get_by_role("button", name=item, exact=True)).to_be_visible()
    additions.get_by_role("button", name="Schließen").click()
    expect(dialog).not_to_be_visible()
    focus_home.get_by_role("button", name="Im YO-Chat öffnen").click()
    expect(dialog).to_be_visible()
    expect(composer).to_have_value("")
    dialog.get_by_label("Antwortstil").select_option("interactive")
    composer.fill("Hallo YO")
    dialog.get_by_role("button", name="Frage senden").click()
    expect(composer).to_have_value("")
    assert len(asks) == 1 and asks[0]["question"] == "Hallo YO" and asks[0]["style"] == "interactive"
    expect(dialog.get_by_text("Verständnischeck")).to_be_visible()
    dialog.get_by_role("button", name="Sicher", exact=True).click()
    dialog.get_by_role("button", name="Tempo", exact=True).click()
    expect(dialog.get_by_role("status")).to_contain_text("Richtig")
    dialog.get_by_role("button", name="Praxisaufgabe vorbereiten").click()
    assert "Praxisaufgabe" in composer.input_value() and len(asks) == 1
    composer.fill("")
    dialog.get_by_role("button", name="Nochmal üben").click()
    dialog.get_by_role("button", name="Unsicher", exact=True).click()
    expect(dialog.get_by_role("button", name="Tempo", exact=True)).to_be_enabled()
    dialog.get_by_role("button", name="Schließen").click()
    expect(dialog).not_to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    launcher.click()
    field = focus_home.get_by_role("textbox", name="Frag YO")
    expect(field).to_be_focused()
    expect(dialog).not_to_be_visible()
    field.fill("Direkt vom Start")
    focus_home.get_by_role("button", name="An YO senden").click()
    expect(dialog.get_by_text("Verständnischeck")).to_be_visible()
    assert len(asks) == 2 and asks[-1]["question"] == "Direkt vom Start"
    expect(dialog.get_by_label("Antwortstil")).to_have_value("interactive")
    expect(dialog.get_by_role("link", name="Coding")).to_have_attribute("href", "/developer/")
    dialog.get_by_role("button", name="Agenten", exact=True).click()
    expect(dialog).not_to_be_visible()
    assert "#/integrations" in page.url
    # Workspace: a single active integration group, keyboard-accessible disclosure.
    integration_group = page.get_by_role("group", name="Integrationsbereiche")
    expect(integration_group.get_by_role("button", name="KI & Agenten")).to_have_attribute("aria-pressed", "true")
    infra = page.get_by_role("heading", name="Infrastructure Command Center")
    expect(infra).not_to_be_visible()
    integration_group.get_by_role("button", name="Geräte & Server").click()
    expect(infra).to_be_visible()
    integration_group.get_by_role("button", name="Connectoren & Webhooks").click()
    expect(infra).not_to_be_visible()
    expect(page.get_by_role("heading", name="Verbindungen", exact=True)).to_be_visible()
    logs = page.locator("details").filter(has_text="Webhook-Protokoll")
    expect(logs).not_to_have_attribute("open", "")
    logs.locator("summary").focus()
    page.keyboard.press("Enter")
    expect(logs).to_have_attribute("open", "")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    assert not errors, errors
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
