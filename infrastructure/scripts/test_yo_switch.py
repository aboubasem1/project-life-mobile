import contextlib
import importlib.util
import io
import json
import unittest
from pathlib import Path
from unittest import mock

spec = importlib.util.spec_from_file_location("yo_switch", Path(__file__).with_name("yo-switch.py"))
yo_switch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(yo_switch)


class YoSwitch(unittest.TestCase):
    def go(self, target, bots, on_set=None, reachable=True):
        """A small Orca: `on_set(bot, agent)` decides what a change does."""
        sets = []

        def orca(*command):
            if not reachable:
                return 124, ""
            if command[:2] == ("bot", "list"):
                return 0, json.dumps({"result": {"bots": bots}})
            name, agent = command[3], command[5]
            sets.append((name, agent))
            bot = next(bot for bot in bots if bot["name"] == name)
            return on_set(bot, agent) if on_set else (bot.update(agent=agent), (0, "{}"))[1]

        out = io.StringIO()
        with mock.patch.object(yo_switch, "orca", side_effect=orca), contextlib.redirect_stdout(out):
            code = yo_switch.main(target)
        return code, out.getvalue().strip(), sets

    def bots(self, agent="codex"):
        return [{"name": "Vision · Design", "agent": "codex"}, {"name": "YO · Chief of Staff", "agent": agent}, {"name": "YOLO", "agent": "codex"}]

    def test_changes_only_yo_and_back(self):
        bots = self.bots()
        self.assertEqual(self.go("claude", bots), (0, "YO_SWITCH=done from=codex to=claude", [("YO · Chief of Staff", "claude")]))
        self.assertEqual([bot["agent"] for bot in bots], ["codex", "claude", "codex"])
        self.assertEqual(self.go("codex", bots)[1], "YO_SWITCH=done from=claude to=codex")

    def test_does_nothing_when_already_there(self):
        self.assertEqual(self.go("claude", self.bots("claude")), (0, "YO_SWITCH=already agent=claude", []))

    def test_a_lost_answer_counts_as_done_when_orca_saved_it(self):
        code, text, _ = self.go("claude", self.bots(), lambda bot, agent: (bot.update(agent=agent), (124, ""))[1])
        self.assertEqual((code, text), (0, "YO_SWITCH=done from=codex to=claude"))

    def test_a_refused_change_leaves_the_old_agent(self):
        code, text, sets = self.go("claude", self.bots(), lambda bot, agent: (1, ""))
        self.assertEqual((code, text, len(sets)), (1, "YO_SWITCH=failed exit=1 agent=codex", 1))

    def test_an_unexpected_agent_is_set_back(self):
        def odd(bot, agent):
            bot["agent"] = "other" if agent == "claude" else agent
            return 0, "{}"
        code, text, sets = self.go("claude", self.bots(), odd)
        self.assertEqual((code, text), (1, "YO_SWITCH=failed exit=0 agent=codex"))
        self.assertEqual(sets[-1][1], "codex")

    def test_stops_without_a_clear_bot_or_target(self):
        self.assertEqual(self.go("claude", self.bots() + [{"name": "YO", "agent": "codex"}]), (1, "YO_SWITCH=bot-not-found", []))
        self.assertEqual(self.go("claude", self.bots(), reachable=False)[1], "YO_SWITCH=bot-not-found")
        self.assertEqual(self.go("opencode", self.bots())[0], 2)


if __name__ == "__main__":
    unittest.main()
