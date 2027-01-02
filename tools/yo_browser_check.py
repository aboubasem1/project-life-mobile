"""Offline browser regression for YO; no real API calls or credentials."""
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import expect, sync_playwright

ORIGIN = "https://lifeos.invalid"
STATE = {
    "freeOnly": True, "freeReady": True,
    "paid": {"ready": False, "model": "Test", "maxEur": 0, "monthEur": 0, "monthLimitEur": 0},
    "subscription": {"available": False, "connected": False, "needsLogin": False, "ready": False},
    "turns": [], "chats": [], "chatId": None, "codeReady": True,
}
DIFF = "diff --git a/server/database.ts b/server/database.ts\nindex 1..2 100644\n--- a/server/database.ts\n+++ b/server/database.ts\n@@ -1 +1 @@\n-alt\n+" + "neu " * 60 + "\n"
FORMATTED = "**Kurz:** Sechs Stunden.\n\n1. Box vorkühlen\n2. Akkus laden\n\n```\nkuehlzeit = 6  # " + "lange Zeile " * 12 + "\n```\n<img src=x onerror=alert(1)>"


def shot(page, folder, name):
    if folder:
        folder.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=folder / f"{name}.png")


def check(browser, root, width, height, shots=None):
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
    errors, asks, chats, codes = [], [], {}, []
    settings = {"freeOnly": True, "claude": {"ready": True, "on": False, "privateOk": False}}
    page.on("pageerror", lambda error: errors.append(str(error)))

    def view(chat):
        """Same rules as the server: the latest chat without a name, an unknown one is empty."""
        listed = [dict(id=key, title=turns[0]["question"], updatedAt=turns[-1]["createdAt"], private=False, pending=False)
                  for key, turns in reversed(chats.items())]
        shown = chat or (listed[0]["id"] if listed else None)
        return {**STATE, **settings, "chats": listed, "chatId": shown, "turns": chats.get(shown, [])}

    def serve(route):
        request = route.request
        parsed = urlsplit(request.url)
        if parsed.path == "/api/jo" and request.method == "GET":
            assert request.headers.get("authorization") == "Bearer test-token"
            return route.fulfill(json=view(parse_qs(parsed.query).get("chat", [None])[0]))
        if parsed.path == "/api/jo" and request.method == "DELETE":
            chats.pop(parse_qs(parsed.query)["chat"][0])
            return route.fulfill(json=view(None))
        if parsed.path == "/api/jo/limits":
            soon = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
            return route.fulfill(json=dict(ok=True, limits=[
                dict(id="chatgpt", label="ChatGPT · Chat", state="out", text="Limit erreicht, nächster Versuch", until=soon),
                dict(id="claude", label="Claude · Coding", state="ok", text="Kein Limit bekannt", until=None),
                dict(id="paid", label="Claude und bezahlte Modelle · Chat", state="near", text="1,70 € von 2 € im Monat", until=None)]))
        if parsed.path == "/api/jo/settings":
            body = request.post_data_json
            if "freeOnly" in body:
                settings["freeOnly"] = body["freeOnly"]
            for key, name in (("claudeOn", "on"), ("claudePrivate", "privateOk")):
                if key in body:
                    settings["claude"][name] = body[key]
            return route.fulfill(json=view(None))
        if parsed.path.startswith("/api/jo/code/"):
            body, action = request.post_data_json, parsed.path.rsplit("/", 1)[1]
            codes.append((action, body))
            if action == "diff":
                return route.fulfill(json=dict(ok=True, hash="h1", cut=False, diff=DIFF))
            if action == "start":
                job = dict(state="running", agent="claude", step="liest", note="", files=[], hash=None, prUrl=None, startedAt=datetime.now(timezone.utc).isoformat())
                chats.setdefault(body["chatId"], []).append(dict(id=body["id"], parentId=None, question=body["question"], answer="", status="done", route="sources",
                    model="LifeOS-Coding", costEur=0, private=False, inherited=False, sources=[], notice=None, createdAt=job["startedAt"], job=job))
                return route.fulfill(json=view(body["chatId"]))
            chat, turn = next((key, turn) for key, turns in chats.items() for turn in turns if turn["id"] == body["id"])
            if action == "publish":
                assert body["hash"] == "h1"
                turn["job"].update(state="published", prUrl="https://github.com/aboubasem1/project-life-mobile/pull/1")
            return route.fulfill(json=view(chat))
        if parsed.path == "/api/jo/ask":
            asks.append(request.post_data_json)
            body = request.post_data_json
            quiz = json.dumps(dict(kind="yo-learning-v1", answer="BPM misst das Tempo.", question="Was misst BPM?",
                        options=["Tempo", "Lautstärke"], correctIndex=0, explanation="Schläge pro Minute."))
            answer = FORMATTED + "\n\nAbsatz" * 40 if body["question"] == "Format lang" else FORMATTED if body["question"].startswith("Format") else quiz
            turn = dict(id=body["id"], parentId=None, question=body["question"], answer=answer, status="done", route="free", model="test",
                        costEur=0, private=False, inherited=False, sources=[], notice=None, createdAt=datetime.now(timezone.utc).isoformat())
            chats.setdefault(body["chatId"], []).append(turn)
            return route.fulfill(json=view(body["chatId"]))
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
    options = dialog.get_by_role("button", name="Modell:", exact=False)
    options.click()
    expect(dialog.get_by_role("switch", name="Kostenlos", exact=False)).to_be_checked()
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    expect(dialog.locator("select")).to_have_count(0)
    # Claude needs its own yes, and private questions a second one.
    claude = dialog.get_by_role("switch", name="Claude als Ersatz")
    expect(claude).to_be_disabled()
    expect(dialog.get_by_text("Limit erreicht, nächster Versuch ab")).to_be_visible()
    dialog.get_by_role("switch", name="Kostenlos", exact=False).click()
    expect(claude).to_be_enabled()
    expect(dialog.get_by_role("switch", name="Auch für Privates")).to_have_count(0)
    claude.click()
    private = dialog.get_by_role("switch", name="Auch für Privates")
    expect(private).not_to_be_checked()
    private.click()
    expect(private).to_be_checked()
    assert settings == {"freeOnly": False, "claude": {"ready": True, "on": True, "privateOk": True}}
    dialog.locator(".jo-options").evaluate("el => el.scrollTo(0, 0)")
    shot(page, shots, f"{width}-options")
    page.evaluate("document.documentElement.dataset.theme = 'dark'")
    shot(page, shots, f"{width}-options-dark")
    page.evaluate("document.documentElement.dataset.theme = 'light'")
    page.keyboard.press("Escape")
    expect(dialog.get_by_role("switch")).to_have_count(0)
    expect(dialog).to_be_visible()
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
    expect(focus_home.get_by_role("combobox", name="Frag YO")).to_have_count(0)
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
    expect(areas.locator(".areaGrid button")).to_have_count(28)
    areas.get_by_role("searchbox").fill("Reels")
    expect(areas.locator(".areaGrid button")).to_have_count(2)
    areas.get_by_role("button", name="Schließen").click()
    expect(areas).not_to_be_visible()
    launcher.click()
    field = focus_home.get_by_role("combobox", name="Frag YO")
    expect(field).to_be_focused()
    # Live search: on the device, without a question to YO, and nothing for a single character.
    hits = focus_home.get_by_role("listbox", name="Suchtreffer")
    field.fill("A")
    expect(hits).to_have_count(0)
    # With no results, keep native input keyboard behavior.
    assert field.evaluate("el => el.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowDown', bubbles:true, cancelable:true}))")
    field.fill("Arbeit")
    expect(hits.get_by_role("option", name="Arbeit Projekt")).to_be_visible()
    assert hits.evaluate("el => el.scrollWidth <= el.clientWidth")
    # Modified arrows remain text-editing commands, even with live hits.
    assert field.evaluate("el => el.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowDown', shiftKey:true, bubbles:true, cancelable:true}))")
    expect(hits.locator("[aria-selected=true]")).to_have_count(0)
    field.press("ArrowDown")
    expect(hits.locator("[aria-selected=true]")).to_have_count(1)
    field.fill("")
    expect(hits).to_have_count(0)
    assert not asks
    expect(focus_home.locator(".quickIcons button")).to_have_count(4)
    expect(focus_home.get_by_role("button", name="Diktieren")).to_be_visible()
    focus_home.get_by_role("button", name="Hinzufügen", exact=True).click()
    additions = page.get_by_role("dialog", name="Hinzufügen")
    for item in ["Aufgabe erstellen", "Notiz", "Link", "Video", "Reel-Transkript", "Upload"]:
        expect(additions.get_by_role("button", name=item, exact=True)).to_be_visible()
    additions.get_by_role("button", name="Schließen").click()
    expect(dialog).not_to_be_visible()
    focus_home.get_by_role("button", name="Im YO-Chat öffnen").click()
    expect(dialog).to_be_visible()
    expect(composer).to_have_value("")
    options.click()
    dialog.get_by_role("radio", name="Interaktiv").check()
    page.keyboard.press("Escape")
    expect(options).to_be_focused()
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
    field = focus_home.get_by_role("combobox", name="Frag YO")
    expect(field).to_be_focused()
    expect(dialog).not_to_be_visible()
    field.fill("Direkt vom Start")
    focus_home.get_by_role("button", name="An YO senden").click()
    # The first chat is still open, so wait for the second answer and not for any answer.
    expect(dialog.get_by_text("Verständnischeck")).to_have_count(2)
    assert len(asks) == 2 and asks[-1]["question"] == "Direkt vom Start"
    options.click()
    expect(dialog.get_by_role("radio", name="Interaktiv")).to_be_checked()
    dialog.get_by_role("button", name="Einstellungen schließen").click()
    # A new chat starts empty, its first question carries a new id, and the old one stays in the list.
    assert asks[0]["chatId"] == asks[1]["chatId"]
    dialog.get_by_role("button", name="Neuer Chat", exact=True).click()
    expect(dialog.get_by_text("Womit kann ich helfen?")).to_be_visible()
    expect(dialog.get_by_text("Hallo YO")).to_have_count(0)
    shot(page, shots, f"{width}-empty")
    dialog.get_by_role("button", name="Idee prüfen").click()
    expect(composer).to_have_value("Idee: ")
    assert len(asks) == 2, "A suggestion must not send"
    composer.fill("Format bitte")
    dialog.get_by_role("button", name="Frage senden").click()
    expect(dialog.locator(".jo-text ol li")).to_have_count(2)
    expect(dialog.locator(".jo-text strong")).to_have_text("Kurz:")
    expect(dialog.locator(".jo-text img")).to_have_count(0)
    assert asks[2]["chatId"] != asks[0]["chatId"]
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    # A coding job: nothing is published without the second press, and only the change that was shown.
    dialog.get_by_role("button", name="Coding", exact=True).click()
    expect(composer).to_be_focused()
    composer.fill("Mach die Suche schneller")
    dialog.get_by_role("button", name="Frage senden").click()
    card = dialog.locator(".jo-code")
    expect(card.get_by_role("status")).to_contain_text("Läuft")
    assert len(asks) == 3 and codes[0][0] == "start" and codes[0][1]["chatId"] == asks[2]["chatId"]
    expect(dialog.get_by_role("button", name="Coding", exact=True)).to_have_attribute("aria-pressed", "false")
    chats[asks[2]["chatId"]][-1].update(answer="Die Suche lädt jetzt schneller.\n\n- Annahme: Verlauf bleibt gleich")
    chats[asks[2]["chatId"]][-1]["job"].update(state="done", step="", hash="h1", files=[
        dict(path="projectdashboardv1/src/views/lifeos/HomeComposer.tsx", added=12, removed=4, critical=False),
        dict(path="server/database.ts", added=1, removed=1, critical=True)])
    expect(card.get_by_role("status")).to_contain_text("wartet auf dein OK")
    expect(card.locator(".jo-code__files li").first).to_contain_text("Kritisch")
    shot(page, shots, f"{width}-code")
    card.get_by_text("Änderungen ansehen").click()
    expect(card.locator(".jo-code__diff .added")).to_be_visible()
    shot(page, shots, f"{width}-code-diff")
    assert card.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), "A long line must not hide the buttons"
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    card.get_by_role("button", name="Veröffentlichen", exact=True).click()
    expect(card.get_by_text("öffentlich auf GitHub")).to_be_visible()
    assert [name for name, _ in codes] == ["start", "diff"]
    expect(card.get_by_role("button", name="Ja, veröffentlichen")).to_be_in_viewport()
    shot(page, shots, f"{width}-code-confirm")
    for button in card.get_by_role("button").all():
        assert button.bounding_box()["height"] >= 43
    card.get_by_role("button", name="Ja, veröffentlichen").click()
    expect(card.get_by_role("link", name="Auf GitHub öffnen")).to_be_visible()
    assert [name for name, _ in codes] == ["start", "diff", "publish"]
    small = dialog.evaluate("el => [...el.querySelectorAll('button')].filter(b => b.offsetParent && b.offsetHeight < 44).map(b => b.textContent || b.ariaLabel)")
    assert not small, small
    shot(page, shots, f"{width}-answer")
    composer.fill("Format lang")
    dialog.get_by_role("button", name="Frage senden").click()
    expect(dialog.get_by_text("Format lang")).to_be_in_viewport()
    dialog.get_by_role("button", name="Chats anzeigen").click()
    history = dialog.get_by_role("navigation", name="Chats")
    expect(history.locator("li")).to_have_count(2)
    expect(history.get_by_role("link", name="Coding")).to_have_attribute("href", "/developer/")
    shot(page, shots, f"{width}-history")
    history.get_by_role("button", name="Hallo YO", exact=True).click()
    expect(history).to_have_count(0)
    expect(dialog.get_by_text("Direkt vom Start")).to_be_visible()
    dialog.get_by_role("button", name="Chats anzeigen").click()
    history.get_by_role("button", name="Chat löschen: Hallo YO").click()
    assert len(chats) == 2, "Deleting needs a confirmation"
    history.get_by_role("button", name="Löschen", exact=True).click()
    expect(history.locator("li")).to_have_count(1)
    page.keyboard.press("Escape")
    expect(history).to_have_count(0)
    expect(dialog.get_by_text("Womit kann ich helfen?")).to_be_visible()
    dialog.get_by_role("button", name="Chats anzeigen").click()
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
    # Plan: one menu per task, closing it returns the focus.
    page.evaluate("location.hash = '/lab/plan'")
    titles = page.locator(".plan-task strong")
    expect(titles.first).to_have_text("Test 1")
    more = page.get_by_role("button", name="Aktionen für Test 1", exact=True)
    more.click()
    expect(page.get_by_role("menuitem", name="Fokus starten")).to_be_focused()
    expect(page.get_by_role("menuitem", name="Nach oben")).to_have_count(0)
    page.keyboard.press("Escape")
    expect(more).to_be_focused()
    more.click()
    page.get_by_role("menuitem", name="Nach unten").click()
    expect(titles.first).to_have_text("Test 2")
    page.get_by_role("button", name="Test 2 erledigen").click()
    expect(page.get_by_role("button", name="Test 2 als offen markieren")).to_have_attribute("aria-pressed", "true")
    # Review: the period switch changes the chart, details start closed.
    page.evaluate("location.hash = '/lab'")
    expect(page.locator(".review-bars > div")).to_have_count(7)
    page.get_by_role("radio", name="Jahr").check()
    expect(page.locator(".review-bars > div")).to_have_count(12)
    expect(page.get_by_role("grid", name="Monatskalender")).not_to_be_visible()
    page.locator("summary", has_text="Kalender").click()
    expect(page.get_by_role("grid", name="Monatskalender")).to_be_visible()
    # Lab: on the phone a list of areas with a way back.
    page.evaluate("location.hash = '/lab/daten/overview'")
    if width <= 860:
        page.locator(".lab-areas").get_by_role("button", name="Einkauf").click()
        expect(page.get_by_role("heading", name="Einkauf", level=1)).to_be_visible()
        page.get_by_role("button", name="Zurück zum Lab").click()
        expect(page.get_by_role("heading", name="Lab", level=1)).to_be_visible()
    else:
        expect(page.get_by_role("tab", name="Einkauf")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    assert not errors, errors
    context.close()
    print(f"PASS YO {width}x{height}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dist", type=Path)
    parser.add_argument("--chromium")
    parser.add_argument("--shots", type=Path, help="folder for screenshots")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        for size in [(320, 568), (390, 844), (1440, 900)]:
            check(browser, args.dist.resolve(), *size, args.shots)
        browser.close()
