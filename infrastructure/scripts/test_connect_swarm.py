import contextlib
import importlib.util
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

spec = importlib.util.spec_from_file_location("connect_swarm", Path(__file__).with_name("connect-swarm.py"))
swarm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(swarm)

RULES = json.dumps({"model": "m", "permissions": [{"action": "*", "resource": "*", "effect": "ask"}, {"action": "read", "resource": "*", "effect": "allow"}]})
URL = "https://life.test/api/mcp"


class ConnectSwarm(unittest.TestCase):
    """Uses the real programs when they are installed, otherwise small stand-ins."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home, self.sql, self.commands = Path(folder.name), [], []
        self.broken, self.tools, self.valid = "", swarm.TOOLS, True
        self.rules = self.home / "opencode.json"
        self.rules.write_text(RULES)

    def orca(self, *command, stdin=""):
        self.commands.append(command)
        if command[2:3] == (swarm.LIST_TOOLS,):
            known = json.loads(stdin)["key"] in self.keys_before
            return self.tools if self.valid or not known else ""
        if command[0] == self.broken:
            raise SystemExit("Stop: a step as the Orca account failed")
        if command[0] != "python3" and not shutil.which(command[0]):
            return self.stand_in(command, stdin)
        result = subprocess.run(command, input=stdin, text=True, capture_output=True, cwd="/",
                                env={"HOME": str(self.home), "PATH": os.environ["PATH"]})
        swarm.need(result.returncode == 0, "a step as the Orca account failed")
        return result.stdout

    def stand_in(self, command, stdin):
        if command[0] == "opencode":
            return json.dumps([{"type": "directory"}, {"info": json.loads(self.rules.read_text())}])
        if command[0] == "codex":
            return json.dumps({"transport": {"url": URL if "[mcp_servers.lifeos]" in self.codex() else ""}})
        file = self.home / ".claude.json"
        state = json.loads(file.read_text()) if file.exists() else {}
        servers = state.setdefault("mcpServers", {})
        if command[2] == "remove":
            del servers["lifeos"]
        else:
            servers["lifeos"] = json.loads(stdin)
        file.write_text(json.dumps(state))
        return ""

    def codex(self):
        file = self.home / ".codex/config.toml"
        return file.read_text() if file.exists() else ""

    def claude(self):
        return json.loads((self.home / ".claude.json").read_text()).get("mcpServers", {}).get("lifeos")

    def go(self):
        out = io.StringIO()
        with mock.patch.object(swarm, "orca", side_effect=self.orca), mock.patch.object(swarm, "RULES", self.rules):
            self.keys_before = [swarm.current_key(agent) for agent in swarm.NAMES]
        with mock.patch.object(swarm, "orca", side_effect=self.orca), \
                mock.patch.object(swarm, "RULES", self.rules), mock.patch.object(swarm, "rules_write", side_effect=self.rules.write_text), \
                mock.patch.object(swarm.analysis, "lifeos_sql", side_effect=lambda text: self.sql.append(text) or "0"), \
                mock.patch.object(swarm.analysis.paperclip, "owner_room", return_value="room"), \
                mock.patch.object(swarm.analysis, "lifeos_url", return_value=URL), contextlib.redirect_stdout(out):
            code = swarm.main()
        return code, out.getvalue()

    def test_connects_both_and_hides_the_keys(self):
        (self.home / ".codex").mkdir()
        (self.home / ".codex/config.toml").write_text('model = "x"\n\n[features]\na = true\n')
        code, out = self.go()
        self.assertEqual((code, out), (0, "SWARM_CODEX=connected\nSWARM_CLAUDE=connected\nSWARM_OPENCODE=connected\n"))
        self.assertTrue(self.codex().startswith('model = "x"\n\n[features]\na = true\n\n' + swarm.BEGIN))
        self.assertEqual((self.home / ".codex/config.toml").stat().st_mode & 0o777, 0o600)
        key = self.claude()["headers"]["Authorization"].removeprefix("Bearer ")
        self.assertRegex(key, r"^lm_[A-Za-z0-9_-]{43}$")
        self.assertNotIn("lm_", out + str(self.commands) + str(self.sql))
        self.assertNotIn(key, self.codex())
        self.assertEqual(self.codex().count('approval_mode = "approve"'), 4)
        self.assertNotIn("propose", self.codex())
        for row in (text for text in self.sql if text.startswith("insert")):
            self.assertIn("true, false, true)", row)  # propose, no private entries, share

    def test_keeps_own_rules_and_adds_the_guide_once(self):
        for folder, name, text in ((".claude", "settings.json", '{"model": "x", "permissions": {"deny": ["Bash(rm *)"], "allow": ["Read"]}}'), (".codex", "AGENTS.md", "# Mine\n")):
            (self.home / folder).mkdir()
            (self.home / folder / name).write_text(text)
        for self.valid in (True, False):
            self.assertEqual(self.go()[0], 0)
        rules = json.loads((self.home / ".claude/settings.json").read_text())
        self.assertEqual((rules["model"], rules["permissions"]["deny"]), ("x", ["Bash(rm *)"]))
        self.assertEqual(rules["permissions"]["allow"], ["Read"] + [f"mcp__lifeos__{tool}" for tool in swarm.QUIET])
        guide = (self.home / ".codex/AGENTS.md").read_text()
        self.assertTrue(guide.startswith("# Mine\n\n" + swarm.GUIDE_BEGIN))
        self.assertEqual(guide.count("swarm_read"), 1)

    def test_second_run_keeps_what_works_and_replaces_the_rest(self):
        self.go()
        first, claude = self.codex(), self.claude()
        self.assertEqual(self.go(), (0, "SWARM_CODEX=already_connected\nSWARM_CLAUDE=already_connected\nSWARM_OPENCODE=already_connected\n"))
        self.assertEqual((self.codex(), self.claude()), (first, claude))
        self.tools = "memory_read,memory_search"  # the owner took rights away
        self.assertIn("SWARM_CODEX=already_connected", self.go()[1])
        self.tools = swarm.TOOLS
        self.valid = False  # the owner disconnected them in LifeOS
        self.assertEqual(self.go()[0], 0)
        self.assertEqual(self.codex().count("[mcp_servers.lifeos]"), 1)
        self.assertNotEqual((self.codex(), self.claude()), (first, claude))

    def test_failure_keeps_old_settings_and_removes_access(self):
        self.go()
        first, claude = self.codex(), self.claude()
        self.broken, self.sql, self.valid = "codex", [], False
        code, out = self.go()
        self.assertEqual(code, 1)
        self.assertIn("SWARM_CODEX=failed Stop:", out)
        self.assertIn("SWARM_CLAUDE=connected", out)
        self.assertEqual(self.codex(), first)
        self.assertEqual(sum("where id = " in text for text in self.sql), 1)
        self.broken, self.tools, claude = "", "memory_read", self.claude()
        self.assertEqual(self.go()[0], 1)
        self.assertEqual((self.codex(), self.claude()), (first, claude))

    def test_opencode_rules_stay_strict(self):
        self.go()
        rules, before = json.loads(self.rules.read_text()), json.loads(RULES)
        self.assertEqual(rules["permissions"][:2], before["permissions"])
        self.assertEqual([rule["action"] for rule in rules["permissions"][2:]], [f"lifeos_{tool}" for tool in swarm.QUIET])
        self.assertNotIn("lm_", self.rules.read_text())
        key = self.home / swarm.KEY_FILE
        self.assertEqual(key.stat().st_mode & 0o777, 0o600)
        text, old = self.rules.read_text(), key.read_text()
        self.broken, self.valid = "opencode", False
        self.assertIn("SWARM_OPENCODE=failed", self.go()[1])
        self.assertEqual((self.rules.read_text(), key.read_text()), (text, old))
        self.broken = ""
        self.rules.write_text('{"permissions": []}')
        self.assertIn("no protected rules", self.go()[1])
        self.assertEqual(self.rules.read_text(), '{"permissions": []}')

    def test_leaves_an_entry_made_by_hand(self):
        (self.home / ".codex").mkdir()
        mine = '[mcp_servers."lifeos"]\nurl = "https://other.test"\n'
        (self.home / ".codex/config.toml").write_text(mine)
        code, out = self.go()
        self.assertEqual(code, 1)
        self.assertIn("its own LifeOS entry", out)
        self.assertEqual(self.codex(), mine)


if __name__ == "__main__":
    unittest.main()
