import contextlib
import importlib.util
import io
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

spec = importlib.util.spec_from_file_location("yo_auto", Path(__file__).with_name("yo-auto.py"))
yo_auto = importlib.util.module_from_spec(spec)
spec.loader.exec_module(yo_auto)
NOW = 1_800_000_000
HOUR = 3600


class YoAuto(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        home = Path(folder.name)
        (home / ".config/orca/state").mkdir(parents=True)
        self.path = home / ".config/orca/state/agent-session-domain.db"
        self.db = sqlite3.connect(self.path)
        self.addCleanup(self.db.close)
        self.db.executescript("""PRAGMA journal_mode=WAL;
            CREATE TABLE agent_session_records (session_id TEXT PRIMARY KEY, record_json TEXT NOT NULL);
            CREATE TABLE journal_items (session_id TEXT, kind TEXT, hidden INTEGER DEFAULT 0, payload_json TEXT);""")
        sqlite3.connect(home / ".config/orca/other.db").close()
        for name, value in (("HOME", str(home)), ("STATE", str(home / "state.json"))):
            patch = mock.patch.object(yo_auto, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.bots = {"YO · Chief of Staff": "codex", "Vision · Design": "codex", "Forge · Developer": "codex"}
        self.refuse, self.calls = set(), 0

    def orca(self, *command):
        self.calls += 1
        if command[:2] == ("bot", "set") and command[5] not in self.refuse:
            self.bots[command[3]] = command[5]
        return json.dumps({"result": {"bots": [{"name": name, "agent": agent} for name, agent in self.bots.items()]}})

    def limit(self, agent="codex", seen=NOW, resets=NOW + HOUR, named=True, record=None, kind="usageLimitReached"):
        usage = {"resetsAt": resets * 1000} if resets else {}
        if named:
            usage = {"blockers": [{"provider": agent, "scope": "window", **usage}]}
        body = {"kind": "status", "text": "GEHEIM", "failure": {"kind": kind, "usageLimit": usage}}
        session = str(self.db.total_changes)
        self.db.execute("INSERT INTO agent_session_records VALUES (?, ?)", (session, json.dumps(record or {"provider": agent})))
        self.db.execute("INSERT INTO journal_items (session_id, kind, payload_json) VALUES (?, 'status', ?)",
                        (session, json.dumps({"observedAt": seen * 1000, "body": body})))
        self.db.commit()

    def go(self, now=NOW, mode="run"):
        out = io.StringIO()
        with mock.patch.object(yo_auto, "orca", side_effect=self.orca), contextlib.redirect_stdout(out):
            self.assertEqual(yo_auto.main(mode, now), 0)
        self.assertNotIn("GEHEIM", out.getvalue())
        return out.getvalue()

    def agents(self):
        return list(self.bots.values())

    def test_without_a_limit_orca_is_not_even_called(self):
        self.assertEqual((self.go(), self.calls), ("", 0))

    def test_moves_away_at_the_limit_and_back_after_the_reset(self):
        self.limit()
        self.assertIn("BOT=YO switched from=codex to=claude", self.go())
        self.assertEqual(self.agents(), ["claude", "opencode", "codex"])
        self.go(NOW + HOUR)
        self.assertEqual(self.agents()[0], "claude")
        self.go(NOW + HOUR + 180)
        self.assertEqual(self.agents(), ["codex", "codex", "codex"])
        calls = self.calls
        self.go(NOW + HOUR + 300)
        self.assertEqual(self.calls, calls)

    def test_takes_the_next_one_and_still_finds_home(self):
        self.limit()
        self.go()
        self.limit("claude", NOW + 60, NOW + 5 * HOUR)
        self.go(NOW + 120)
        self.assertEqual(self.agents()[0], "opencode")
        self.go(NOW + 2 * HOUR)
        self.assertEqual(self.agents()[0], "codex")

    def test_stays_when_everything_is_at_its_limit(self):
        for agent in ("codex", "claude", "opencode"):
            self.limit(agent)
        self.go()
        self.assertEqual(self.agents()[0], "codex")

    def test_a_choice_of_the_owner_wins(self):
        self.bots["YO · Chief of Staff"] = "claude"
        self.go()
        self.limit()
        self.go(NOW + 3 * HOUR)
        self.assertEqual(self.agents()[0], "claude")
        self.bots["Vision · Design"] = "grok"
        self.go()
        self.assertEqual(self.agents()[1], "grok")

    def test_the_switch_by_hand_of_tonight_goes_home_after_the_reset(self):
        self.bots["YO · Chief of Staff"] = "claude"
        self.limit()
        self.go(mode="seed")
        self.go()
        self.assertEqual(self.agents()[0], "claude")
        self.go(NOW + 2 * HOUR)
        self.assertEqual(self.agents()[0], "codex")

    def test_other_errors_old_and_unclear_notes_do_not_count(self):
        self.limit(kind="networkError")
        self.limit(seen=NOW - 3 * HOUR, resets=None)
        self.limit(named=False, record={"provider": "codex", "providerSwitchedAtFence": 3})
        self.db.execute("INSERT INTO journal_items (session_id, kind, payload_json) VALUES ('x', 'status', 'kaputt')")
        self.db.commit()
        self.go()
        self.assertEqual(self.agents(), ["codex"] * 3)

    def test_a_note_without_time_or_name_counts_for_an_hour(self):
        self.limit(named=False, resets=None)
        self.go()
        self.assertEqual(self.agents()[0], "claude")
        self.go(NOW + 2 * HOUR)
        self.assertEqual(self.agents()[0], "codex")

    def test_a_refused_agent_is_skipped_next_time(self):
        self.limit()
        self.refuse = {"claude"}
        self.assertIn("BOT=YO refused=claude", self.go())
        self.assertEqual(self.agents()[0], "codex")
        self.go(NOW + 120)
        self.assertEqual(self.agents()[0], "opencode")

    def test_check_changes_nothing(self):
        self.limit()
        text = self.go(mode="check")
        self.assertIn("LIMIT_SOURCE=ok databases=1 notes=1\nNOTE seen=2027-01-15T08:00Z codex until=2027-01-15T09:00Z\nLIMIT=codex until=2027-01-15T09:00Z", text)
        self.assertIn("BOT=YO agent=codex home=- next=claude", text)
        self.assertEqual(self.agents(), ["codex"] * 3)

    def test_check_names_a_note_it_does_not_understand(self):
        self.limit(named=False, record={"provider": "codex", "providerSwitchedAtFence": 3})
        self.assertIn("notes=1\nNOTE seen=2027-01-15T08:00Z unclear", self.go(mode="check"))

    def test_an_unreachable_orca_changes_nothing(self):
        self.limit()
        with mock.patch.object(yo_auto, "orca", return_value=""), contextlib.redirect_stdout(io.StringIO()) as out:
            yo_auto.main("run", NOW)
        self.assertIn("BOT=YO state=not-found", out.getvalue())


if __name__ == "__main__":
    unittest.main()
