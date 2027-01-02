import contextlib
import importlib.util
import io
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("autonomy", Path(__file__).with_name("autonomy.py"))
autonomy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(autonomy)


class Host:
    """A host in memory: files by path, and a trial that passes or fails per call."""

    def __init__(self, rules, trials=(True, True), fail=""):
        self.files = {autonomy.RULES: json.dumps(rules)}
        self.trials, self.fail, self.ran = list(trials), fail, []

    def root(self, *command, stdin=None, timeout=0):
        self.ran.append(" ".join(command))
        code, out = 0, ""
        if self.fail and self.fail in self.ran[-1]:
            code = 1
        elif command[0] == "cat":
            out = self.files.get(command[1], "")
        elif command[0] == "tee":
            self.files[command[1]] = stdin
        elif command[0] == "mv":
            self.files[command[3]] = self.files.pop(command[2])
        elif command[0] == "sysctl":
            out = "1"
        return SimpleNamespace(returncode=code, stdout=out, stderr="")

    def go(self, action):
        autonomy.root = self.root
        autonomy.trial = lambda folder=None: self.trials.pop(0)
        autonomy.bots_check.run = lambda *command: (1, "")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = getattr(autonomy, action)()
        return code, out.getvalue(), json.loads(self.files[autonomy.RULES])


class Autonomy(unittest.TestCase):
    def test_rules_keep_the_limits(self):
        rules = autonomy.wanted()
        self.assertEqual(rules["permissions"]["disableBypassPermissionsMode"], "disable")
        self.assertEqual(rules["permissions"]["disableAutoMode"], "disable")
        self.assertEqual(rules["permissions"]["allow"], ["Edit(./**)"])
        self.assertIn("Bash(git push *)", rules["permissions"]["ask"])
        self.assertTrue(rules["sandbox"]["enabled"] and rules["sandbox"]["network"]["allowManagedDomainsOnly"])
        self.assertEqual(rules["sandbox"]["network"]["allowedDomains"], ["registry.npmjs.org"])

    def test_on_after_two_passed_trials(self):
        code, out, rules = Host(autonomy.STRICT).go("on")
        self.assertEqual((code, rules), (0, autonomy.wanted()))
        self.assertIn("AUTONOMY=on rules=sandboxed", out)

    def test_nothing_goes_live_when_the_first_trial_fails(self):
        host = Host(autonomy.STRICT, trials=[False])
        code, out, rules = host.go("on")
        self.assertEqual((code, rules), (1, autonomy.STRICT))
        self.assertIn("step=trial rules=strict", out)
        self.assertFalse([line for line in host.ran if line.startswith("mv") and line.endswith(autonomy.RULES)])

    def test_old_rules_come_back_when_the_live_trial_fails(self):
        host = Host(autonomy.STRICT, trials=[True, False])
        code, out, rules = host.go("on")
        self.assertEqual((code, rules), (1, autonomy.STRICT))
        self.assertIn("step=live_trial rules=strict", out)
        self.assertTrue(any(line.startswith("rm -rf " + autonomy.PROFILE) for line in host.ran))

    def test_failed_profile_changes_nothing(self):
        code, out, rules = Host(autonomy.STRICT, fail="apparmor_parser -r").go("on")
        self.assertEqual((code, rules), (1, autonomy.STRICT))
        self.assertIn("step=profile", out)

    def test_rules_of_someone_else_stay(self):
        other = {"permissions": {"deny": ["Bash"]}}
        for action in ("on", "off"):
            code, out, rules = Host(other).go(action)
            self.assertEqual((code, rules), (1, other))
            self.assertIn("refused_unknown_rules", out)

    def test_off_is_strict_again(self):
        code, _, rules = Host(autonomy.wanted()).go("off")
        self.assertEqual((code, rules), (0, autonomy.STRICT))

    def test_only_known_words_reach_the_log(self):
        self.assertEqual(autonomy.modes("default=ask codex=auto secret=abc x=/home/me"), "default=ask codex=auto")


if __name__ == "__main__":
    unittest.main()
