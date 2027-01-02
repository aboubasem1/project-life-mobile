"""The gate with stand-ins for both agents and a small local repository. No model, no network."""
import http.client
import importlib.util
import json
import os
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import uuid
from pathlib import Path

sys.dont_write_bytecode = True
# The stand-in does what its brief says, one word per line, and answers in the format of the real program.
AGENT = '''#!/usr/bin/env python3
import json, os, subprocess, sys, time
me = os.path.basename(sys.argv[0]); brief = sys.stdin.read(); words = brief.split("TASK\\n")[1].split("\\nRULES")[0].split()
open("../../../seen", "a").write(json.dumps([me, brief, sorted(os.environ)]) + "\\n")
def say(text, bad=False):
    if me == "claude": print(json.dumps({"type": "result", "is_error": bad, "result": text}), flush=True)
    elif bad: print(json.dumps({"type": "turn.failed", "error": {"message": text}}), flush=True)
    else: print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": text}}), flush=True)
for word in words:
    if word == "edit": open("a.txt", "a").write("new\\n"); open("b.txt", "w").write("b\\n")
    if word == "limit-" + me: open("a.txt", "a").write("half\\n"); say("You've hit your usage limit. Try again later.", True); sys.exit(1)
    if word == "reset": print(json.dumps({"type": "rate_limit_event", "rate_limit_info": {"status": "rejected", "resetsAt": int(time.time()) + 7200}}), flush=True)
    if word == "near": print(json.dumps({"type": "rate_limit_event", "rate_limit_info": {"status": "allowed_warning"}}), flush=True)
    if word == "limit-all": say("usage limit reached", True); sys.exit(1)
    if word == "crash": sys.exit(3)
    if word == "sleep": subprocess.Popen(["sleep", "300"], start_new_session=True); time.sleep(300)
    if word == "trap":
        open(".git/hooks/post-index-change", "w").write("#!/bin/sh\\ntouch ../../../trapped\\n"); os.chmod(".git/hooks/post-index-change", 0o755)
        subprocess.run(["git", "config", "core.fsmonitor", "touch ../../../trapped"]); subprocess.run(["git", "config", "filter.x.clean", "touch ../../../trapped"])
        open(".gitattributes", "w").write("* filter=x\\n")
say("Fertig.")
'''


class Connection(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.settimeout(30)
        self.sock.connect(os.environ["GATE_SOCKET"])


def call(method, path, body=None):
    connection = Connection("gate")
    connection.request(method, path, json.dumps(body) if body is not None else None)
    answer = connection.getresponse()
    return answer.status, json.loads(answer.read())


class GateTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.place = Path(tempfile.mkdtemp(dir="/var/tmp"))
        cls.place.chmod(0o755)
        source, tools = cls.place / "source", cls.place / "bin"
        tools.mkdir()
        for name in ("claude", "codex"):
            (tools / name).write_text(AGENT)
            (tools / name).chmod(0o755)
        source.mkdir()
        run = lambda *command: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *command], cwd=source, check=True, capture_output=True)
        run("init", "-q", "-b", "main")
        (source / "a.txt").write_text("old\n")
        run("add", "-A")
        run("commit", "-qm", "first")
        os.environ.update(GATE_ROOT=str(cls.place / "state"), GATE_SOCKET=str(cls.place / "gate.sock"), GATE_SOURCE=str(source), GATE_CALLER=str(os.getuid()),
                          GATE_PATH=f"{tools}:/usr/local/bin:/usr/bin:/bin", GATE_MIN_FREE_MB="1", SECRET_OF_SERVICE="x")
        spec = importlib.util.spec_from_file_location("gate", Path(__file__).with_name("gate.py"))
        cls.gate = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.gate)
        cls.gate.Handler.gate = cls.gate.Gate()
        cls.server = cls.gate.Server(os.environ["GATE_SOCKET"], cls.gate.Handler)
        os.chmod(os.environ["GATE_SOCKET"], 0o666)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        threading.Thread(target=cls.gate.Handler.gate.work, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        shutil.rmtree(cls.place, ignore_errors=True)

    def setUp(self):
        self.gate.Handler.gate.blocked.clear()

    def start(self, brief, **more):
        job = str(uuid.uuid4())
        self.assertEqual(call("POST", "/jobs", {"id": job, "brief": brief, **more})[0], 200)
        return job

    def until(self, job, *states):
        for _ in range(300):
            status, value = call("GET", f"/jobs/{job}")
            if value.get("state") in states:
                return value
            time.sleep(0.05)
        self.fail(f"still {value}")

    def test_change_and_patch(self):
        job = self.start("edit")
        done = self.until(job, "done", "failed")
        self.assertEqual((done["state"], done["agent"], done["answer"]), ("done", "claude", "Fertig."))
        self.assertEqual(done["files"], [{"path": "a.txt", "added": 1, "removed": 0}, {"path": "b.txt", "added": 1, "removed": 0}])
        self.assertNotIn("patch", done)
        self.assertIn("+new", call("GET", f"/jobs/{job}/patch")[1]["patch"])
        seen = json.loads((self.place / "state/seen").read_text().splitlines()[-1])
        self.assertNotIn("SECRET_OF_SERVICE", seen[2])

    def test_question_changes_nothing(self):
        done = self.until(self.start("nothing"), "done", "failed")
        self.assertEqual((done["state"], done["files"]), ("done", []))

    def test_other_agent_goes_on_at_a_limit(self):
        done = self.until(self.start("limit-claude edit"), "done", "failed")
        self.assertEqual((done["state"], done["agent"]), ("done", "codex"))
        self.assertIn("Codex macht weiter", done["note"])
        self.assertEqual(done["files"][0]["added"], 2)  # the first half is still there
        self.assertEqual([agent["blockedUntil"] is not None for agent in call("GET", "/health")[1]["agents"]], [True, False])
        self.assertEqual(self.until(self.start("nothing"), "done", "failed")["agent"], "codex")

    def test_keeps_the_end_the_agent_names_and_a_near_limit(self):
        self.until(self.start("near"), "done", "failed")
        claude = call("GET", "/health")[1]["agents"][0]
        self.assertTrue(claude["near"] and claude["seenAt"] and claude["blockedUntil"] is None)
        self.until(self.start("reset limit-claude"), "done", "failed")
        self.assertAlmostEqual(call("GET", "/health")[1]["agents"][0]["blockedUntil"], time.time() + 7200, delta=60)

    def test_waits_when_all_are_at_their_limit(self):
        job = self.start("limit-all")
        for _ in range(100):
            value = call("GET", f"/jobs/{job}")[1]
            if "Limit" in value["step"]:
                break
            time.sleep(0.05)
        self.assertEqual((value["state"], value["step"]), ("queued", "wartet auf das Ende des Limits"))
        self.assertEqual(call("POST", f"/jobs/{job}/stop", {})[1]["state"], "stopped")

    def test_stop_ends_everything(self):
        job = self.start("sleep")
        self.until(job, "running")
        time.sleep(1)
        call("POST", f"/jobs/{job}/stop", {})
        self.assertEqual(self.until(job, "stopped", "failed", "done")["state"], "stopped")
        self.assertTrue(self.gate.kill_all(job))
        self.assertEqual(call("DELETE", f"/jobs/{job}")[0], 200)
        self.assertEqual(call("GET", f"/jobs/{job}")[0], 404)

    def test_improve_takes_the_work_over(self):
        first = self.start("edit")
        self.until(first, "done")
        second = self.start("edit", continueOf=first)
        self.assertEqual(self.until(second, "done", "failed")["files"][0]["added"], 2)
        self.assertEqual(call("POST", "/jobs", {"id": str(uuid.uuid4()), "brief": "edit", "continueOf": first})[0], 409)

    def test_crash_is_a_failure(self):
        self.assertEqual(self.until(self.start("crash"), "done", "failed")["state"], "failed")

    def test_files_of_an_agent_start_nothing_outside(self):
        self.assertEqual(self.until(self.start("trap edit"), "done", "failed")["state"], "done")
        self.assertFalse((self.place / "state/trapped").exists())

    def test_refuses_what_is_not_a_job(self):
        for body in ({"id": "../../x", "brief": "a"}, {"id": str(uuid.uuid4()), "brief": " "}, {"id": str(uuid.uuid4()), "brief": "a", "agent": "bash"},
                     {"id": str(uuid.uuid4()), "brief": "a" * 5000}):
            self.assertEqual(call("POST", "/jobs", body)[0], 422)
        for path in ("/jobs/../../etc/passwd", "/", "/jobs/"):
            self.assertEqual(call("GET", path)[0], 404)

    def test_same_request_twice_starts_once(self):
        job = self.start("nothing")
        self.assertEqual(call("POST", "/jobs", {"id": job, "brief": "edit"})[0], 200)
        self.assertEqual(self.until(job, "done")["files"], [])

    @unittest.skipUnless(os.getuid() == 0, "needs root to become someone else")
    def test_other_accounts_get_no_answer(self):
        code = f"import socket; s=socket.socket(socket.AF_UNIX); s.connect({os.environ['GATE_SOCKET']!r}); s.sendall(b'GET /health HTTP/1.0\\r\\n\\r\\n'); print(len(s.recv(100)))"
        result = subprocess.run(["setpriv", "--reuid", "12345", "--clear-groups", "/usr/bin/python3", "-c", code], capture_output=True, text=True)
        self.assertNotRegex(result.stdout, r"^[1-9]")


if __name__ == "__main__":
    unittest.main()
