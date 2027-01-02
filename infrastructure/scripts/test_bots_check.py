import contextlib
import importlib.util
import io
import json
import unittest
from pathlib import Path
from unittest import mock

spec = importlib.util.spec_from_file_location("bots_check", Path(__file__).with_name("bots-check.py"))
bots_check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bots_check)


class BotsCheck(unittest.TestCase):
    def report(self, answers):
        out = io.StringIO()
        with mock.patch.object(bots_check, "run", side_effect=lambda *command: answers.get(command[1:3], (1, ""))), contextlib.redirect_stdout(out):
            bots_check.main()
        return out.getvalue()

    def test_reports_bots_without_private_fields(self):
        listed = {"ok": True, "result": {"bots": [{"name": "YO", "agent": "codex", "launch": {"model": "gpt-6"}, "purpose": "GEHEIM", "owner": "a@b.de"}]}}
        text = self.report({("bot", "set"): (0, "--agent <agent> --model <id>"), ("bot", "list"): (0, json.dumps(listed))})
        self.assertIn("CAN_SET_AGENT=yes CAN_SET_MODEL=yes", text)
        self.assertIn("BOT=YO agent=codex model=gpt-6 paused=False", text)
        self.assertNotIn("GEHEIM", text)
        self.assertNotIn("a@b.de", text)

    def test_survives_an_unreachable_orca(self):
        self.assertIn("BOTS=0 exit=1", self.report({}))

    def test_hides_addresses_and_keys(self):
        self.assertEqual(bots_check.plain("me@x.de " + "a" * 30), "hidden hidden")


if __name__ == "__main__":
    unittest.main()
