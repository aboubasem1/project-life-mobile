import importlib.util
import io
import json
import os
import pathlib
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import Mock, patch

HERE = pathlib.Path(__file__).resolve().parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, HERE / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def archive(files):
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w:gz") as tar:
        for name, data in files.items():
            info = tarfile.TarInfo("repo-main/" + name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
        link = tarfile.TarInfo("repo-main/link")
        link.type, link.linkname = tarfile.SYMTYPE, "/etc/passwd"
        tar.addfile(link)
    return raw.getvalue()


class PluginTests(unittest.TestCase):
    def setUp(self):
        self.plugin = load("lifeos_read", "lifeos-read/__init__.py")
        self.tools = {}
        outer = self

        class Context:
            def register_tool(self, name, toolset, schema, handler):
                outer.assertEqual(toolset, "lifeos_read")
                outer.tools[name] = handler
        self.plugin.register(Context())
        self.data = archive({"AGENTS.md": b"# Guide\nTwo\nThree\n", "a/b.ts": b"const Two = 2\n", "x.png": b"\0\1"})

    def call(self, name, **args):
        with patch.object(self.plugin.urllib.request, "urlopen", return_value=io.BytesIO(self.data)):
            return json.loads(self.tools[name](args, task_id="t"))

    def test_only_reading_tools(self):
        self.assertEqual(sorted(self.tools), ["code_list", "code_read", "code_search", "knowledge_read", "knowledge_search"])

    def test_code(self):
        self.assertEqual(self.call("code_list")["paths"], ["AGENTS.md", "a/b.ts"])
        self.assertEqual(self.call("code_search", text="two")["hits"], ["AGENTS.md:2: Two", "a/b.ts:1: const Two = 2"])
        self.assertEqual(self.call("code_search", text="two", prefix="a/")["hits"], ["a/b.ts:1: const Two = 2"])
        self.assertEqual(self.call("code_read", path="AGENTS.md", start=2, lines=1)["text"], "Two")
        self.assertEqual(self.call("code_read", path="AGENTS.md", start="x")["total"], 3)

    def test_no_server_files(self):
        for path in ("/etc/passwd", "../../etc/passwd", "link", "/paperclip/.hermes/.env"):
            self.assertIn("error", self.call("code_read", path=path))

    def test_lifeos_sends_key_and_hides_errors(self):
        with tempfile.TemporaryDirectory() as home:
            (pathlib.Path(home) / "lifeos-read-key").write_text("lm_test\n")
            reply = json.dumps({"result": {"content": [{"type": "text", "text": "[]"}]}}).encode()
            with patch.dict(os.environ, HERMES_HOME=home, LIFEOS_READ_URL="https://example.org/api/mcp"):
                with patch.object(self.plugin.urllib.request, "urlopen", return_value=io.BytesIO(reply)) as opened:
                    self.assertEqual(json.loads(self.tools["knowledge_search"]({"query": "x"})), {"entries": "[]"})
                sent = opened.call_args[0][0]
                self.assertEqual(sent.get_header("Authorization"), "Bearer lm_test")
                self.assertEqual(json.loads(sent.data)["params"]["name"], "memory_search")
                with patch.object(self.plugin.urllib.request, "urlopen", side_effect=OSError("secret address")):
                    self.assertEqual(json.loads(self.tools["knowledge_read"]({"id": "x"})), {"error": "OSError"})


class AnswerGuardTests(unittest.TestCase):
    def run_guard(self, body, code=0, suffix="\nsession_id: test\n"):
        with tempfile.TemporaryDirectory() as home:
            hermes = pathlib.Path(home) / "hermes"
            hermes.write_text("#!/usr/bin/env node\nprocess.stdout.write(" + json.dumps(body + suffix) +
                              "); process.exitCode = " + str(code) + ";\n")
            hermes.chmod(0o700)
            env = dict(os.environ, PATH=home + os.pathsep + os.environ["PATH"])
            return subprocess.run(["node", str(HERE / "analysis-answer-guard.cjs"), "chat", "-q", "test", "-Q"],
                                  env=env, text=True, capture_output=True, timeout=10)

    def test_exact_limit_is_passed_without_changes(self):
        for body in ("a" * 1800, "😀" * 900):
            result = self.run_guard(body)
            self.assertEqual(result.returncode, 0)
            self.assertEqual(result.stdout, body + "\nsession_id: test\n")

    def test_over_limit_never_publishes_partial_answer(self):
        for body in ("a" * 1801, "😀" * 901):
            result = self.run_guard(body)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, "")
            self.assertIn("1800", result.stderr)

    def test_failed_or_invalid_output_is_not_published(self):
        for body, code, suffix in (("answer", 1, "\nsession_id: test\n"),
                                   ("answer", 0, ""), ("", 0, "\nsession_id: test\n")):
            result = self.run_guard(body, code, suffix)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, "")


class ConnectTests(unittest.TestCase):
    def setUp(self):
        self.connect = load("connect_analysis", "connect-analysis.py")
        self.sql = Mock(return_value="0")
        patch("builtins.print").start()
        self.addCleanup(patch.stopall)

    def test_access(self):
        sent = []
        with patch.object(self.connect, "lifeos_sql", side_effect=lambda text: sent.append(text) or "3"):
            key, access = self.connect.create_access("room-1")
            self.assertRaises(SystemExit, self.connect.create_access, "x'; drop")
        self.assertRegex(key, r"^lm_[A-Za-z0-9_-]{43}$")
        self.assertNotIn(key, " ".join(sent))
        self.assertIn(f"'{access}', 'room-1', 'Hermes Analyse', false, false", sent[1])

    def test_address(self):
        for host, allowed in (("life.example.org", True), (":80", False), ("a b.org", False)):
            with patch.object(self.connect.paperclip, "run", side_effect=["web", host]):
                if allowed:
                    self.assertEqual(self.connect.lifeos_url(), "https://life.example.org/api/mcp")
                else:
                    self.assertRaises(SystemExit, self.connect.lifeos_url)

    def test_owner_is_not_asked_when_lifeos_is_unreachable(self):
        c = self.connect
        for state, asked in (("http_401", 1), ("unreachable", 0)):
            with patch.object(c.paperclip, "owner_room"), patch.object(c, "box", return_value="model:\n  max_tokens: 1200\n"), \
                 patch.object(c, "lifeos_url"), patch.object(c, "offered_tools", return_value=state), patch.object(c.paperclip, "ask") as ask:
                try:
                    c.request()
                except SystemExit:
                    pass
                self.assertEqual(ask.call_count, asked)

    def test_config(self):
        live = "model:\n  default: m\n  max_tokens: 1200\nfallback_providers:\n  - provider: opencode-go\n"
        own = self.connect.own_config(live)
        self.assertIn("  max_tokens: 4000\n", own)
        self.assertIn("fallback_providers:", own)
        self.assertTrue(own.endswith("plugins:\n  enabled:\n    - lifeos-read\n"))
        self.assertRaises(SystemExit, self.connect.own_config, own)

    def finish(self, trial_answer, existing=False):
        """Whole second half against a pretended Paperclip."""
        calls, boxes = [], []
        # A new agent looks paused while it is prepared. An existing one rests until it is resumed.
        phases = ["resuming", "ready"] if existing else ["preparing", "verifying", "ready"]
        reels = {"id": "r", "name": "Hermes · LifeOS Reels", "status": "idle"}
        own = {"id": "n", "name": "Hermes · Analyse", "status": "paused"}

        def api(method, path, body=None):
            calls.append((method, path, body))
            if path == "/companies": return [{"id": "c", "name": "LifeOS"}]
            if path == "/companies/c/agents": return [reels, own] if existing else [reels]
            if path == "/agents/r": return reels
            if path == "/companies/c/agent-hires": return {"agent": {"id": "n"}}
            if path == "/agents/n":
                if existing and ("POST", "/agents/n/resume", {}) not in calls: return {"status": "paused", "lifecycleState": "paused"}
                state = phases.pop(0) if len(phases) > 1 else phases[0]
                return {"status": "idle" if state == "ready" else "paused", "lifecycleState": state}
            if "instructions-bundle" in path: return {"content": "old", "contentHash": "h"}
            if path == "/companies/c/issues": return {"id": "i"}
            if path == "/issues/i/comments": return [{"body": trial_answer}]
            if path == "/issues/i": return {"status": "done"}
            return {}

        def box(script, *args, stdin=""):
            boxes.append((script, args, stdin))
            return "model:\n  max_tokens: 1200\n" if "config.yaml" in script else ""
        c = self.connect
        with patch.object(c, "api", api), patch.object(c.paperclip, "api", api), patch.object(c, "box", box), \
             patch.object(c.paperclip, "owner_room", return_value="room"), patch.object(c, "create_access", return_value=("lm_x", "access-1")), \
             patch.object(c, "lifeos_sql", self.sql), \
             patch.object(c.paperclip, "wait_for_approval"), patch.object(c, "lifeos_url", return_value="https://example.org/api/mcp"), patch.object(c, "offered_tools", return_value="memory_read,memory_search"), patch.object(c.time, "sleep"):
            try:
                c.finish()
                stopped = False
            except SystemExit:
                stopped = True
        return calls, boxes, stopped

    def test_new_agent(self):
        calls, boxes, stopped = self.finish("# LifeOS: short guide for agents")
        self.assertFalse(stopped)
        hired = next(body for _, path, body in calls if path.endswith("agent-hires"))
        self.assertEqual(hired["adapterConfig"]["enabledToolsets"], ["lifeos_read"])
        self.assertEqual(hired["adapterConfig"]["hermesCommand"], "/paperclip/.hermes-analysis/analysis-answer-guard.cjs")
        self.assertTrue(any("chmod 700" in script and args[0].endswith("analysis-answer-guard.cjs") for script, args, _ in boxes))
        self.assertEqual(hired["adapterConfig"]["env"]["LIFEOS_READ_URL"], "https://example.org/api/mcp")
        self.assertNotIn("lm_x", json.dumps(calls))
        self.assertNotIn(("POST", "/agents/n/pause", {}), calls)
        self.assertNotIn(("POST", "/agents/n/resume", {}), calls)  # Paperclip answers 409 to that during the preparation
        self.assertFalse([path for method, path, _ in calls if method != "GET" and path.startswith("/agents/r")])
        self.assertEqual(calls[-1][1], "/cli-auth/revoke-current")

    def test_existing_agent_is_updated(self):
        calls, _, stopped = self.finish("short guide for agents", existing=True)
        self.assertFalse(stopped)
        self.assertIn(("POST", "/agents/n/resume", {}), calls)
        updated = next(body for method, path, body in calls if method == "PATCH" and path == "/agents/n")
        self.assertEqual(updated["adapterConfig"]["hermesCommand"], "/paperclip/.hermes-analysis/analysis-answer-guard.cjs")
        self.assertFalse([path for _, path, _ in calls if path.endswith("agent-hires")])

    def test_failed_trial_takes_back(self):
        calls, boxes, stopped = self.finish("Ich kann das nicht lesen.")
        self.assertTrue(stopped)
        self.assertTrue(boxes[-1][0].startswith("rm -f"))
        self.sql.assert_called_once_with("delete from lifeos_agents where id = 'access-1'")
        self.assertIn(("POST", "/agents/n/pause", {}), calls)
        self.assertEqual(calls[-1][1], "/cli-auth/revoke-current")


if __name__ == "__main__":
    unittest.main()
