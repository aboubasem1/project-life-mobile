#!/usr/bin/env python3
"""The gate between LifeOS and the coding agents on the host. Runs as the Orca account, started by gate.sh.

LifeOS reaches it only through a local socket and can do four things: start a job, read it, stop it, remove it.
There are no free commands and no list of projects to choose from: it works on copies of this one repository.
It has no GitHub sign-in, so neither the gate nor an agent can publish. That happens in LifeOS after the owner's yes.
Agents work with the sandbox rules of autonomy.py (Claude Code) and with the sandbox of Codex. Nobody can approve here,
so a step that would leave the sandbox is refused. Logs hold states only, never a brief or an answer.
"""
import http.server
import json
import os
import re
import shutil
import signal
import socket
import socketserver
import struct
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(os.environ.get("GATE_ROOT", "/var/lib/lifeos-gate"))
SOCKET = os.environ.get("GATE_SOCKET", "/var/lib/lifeos-gate-socket/gate.sock")
SOURCE = os.environ.get("GATE_SOURCE", "https://github.com/aboubasem1/project-life-mobile.git")
CALLER = int(os.environ.get("GATE_CALLER", "1000"))  # the account of the LifeOS API inside its container
HOME = os.environ.get("HOME", "/var/lib/lifeos-orca")
PATH = os.environ.get("GATE_PATH", f"{HOME}/.local/bin:/usr/local/bin:/usr/bin:/bin")
ORDER = ("claude", "codex")
UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
LIMIT = re.compile(r"(usage|session|weekly|hour|plan|rate)[- ]limit|hit your [\w -]*limit|limit (reached|exceeded)", re.I)
MAX_BRIEF, MAX_PATCH, MAX_WAITING, MAX_KEPT = 4_000, 1_500_000, 5, 4
RUN_SECONDS = int(os.environ.get("GATE_RUN_SECONDS", "2700"))
LIMIT_SECONDS = 3600
MIN_FREE_MB = int(os.environ.get("GATE_MIN_FREE_MB", "900"))
MIN_DISK_MB = 2500
ACTIVE = ("queued", "running")

# The sandbox shows empty stand-ins under these names while a command runs. They are no change.
PLACEHOLDERS = "".join(f"/{name}\n" for name in (".bash_profile", ".bashrc", ".claude/", ".gitconfig", ".gitmodules", ".idea", ".mcp.json", ".profile",
                                                 ".ripgreprc", ".vscode", ".zprofile", ".zshrc"))

RULES = """
RULES
- Work only in this folder. It is a copy of the repository. Nothing goes live from here.
- Make the smallest complete change. Search with grep and read only the lines you need, never whole large files.
- Keep stored user data and unrelated features as they are. No new dependencies.
- Nobody can answer questions. If something is unclear, take the most sensible assumption and name it at the end.
- Dependencies are installed. When you changed code, run what fits: npm --prefix projectdashboardv1 run typecheck, npm --prefix projectdashboardv1 test. Fix what your change broke.
- Do not commit, push or publish. Never quote keys, tokens or environment variables.
- If the task only asks a question, change nothing and answer it.
- Finish with at most five short lines in the language of the task: what changed or the answer, your assumption, and what was not checked.
"""


class Refused(Exception):
    def __init__(self, status, text):
        super().__init__(text)
        self.status = status


def environment(job_id):
    """Nothing from the service itself reaches an agent."""
    return {"HOME": HOME, "PATH": PATH, "LANG": "C.UTF-8", "TERM": "dumb", "CI": "1", "LIFEOS_JOB": job_id, "DISABLE_AUTOUPDATER": "1", "VITEST_MAX_WORKERS": "2"}


def git(*command, work=None, index=None, timeout=300):
    """Always with the gate's own repository. The copy inside the work folder belongs to the agent and is never trusted:
    its settings and hooks could start programs."""
    env = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": str(ROOT), "GIT_CONFIG_NOSYSTEM": "1", "GIT_TERMINAL_PROMPT": "0",
           "GIT_DIR": str(ROOT / "mirror.git"), "LC_ALL": "C.UTF-8",
           **{name: os.environ[name] for name in ("HTTPS_PROXY", "SSL_CERT_FILE", "GIT_SSL_CAINFO") if name in os.environ}}
    if work:
        env.update(GIT_WORK_TREE=str(work), GIT_INDEX_FILE=str(index))
    result = subprocess.run(["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", *command], env=env, cwd=work or ROOT,
                            stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError("git " + command[0])
    return result.stdout


def megabytes():
    values = dict(re.findall(r"^(\w+):\s+(\d+)", Path("/proc/meminfo").read_text(), re.M))
    return int(values["MemAvailable"]) // 1024


def kill_all(job_id):
    """The whole job, also what an agent put into a session of its own."""
    mark = f"LIFEOS_JOB={job_id}".encode()
    for _ in range(20):
        found = 0
        for entry in Path("/proc").iterdir():
            if not entry.name.isdigit() or int(entry.name) == os.getpid():
                continue
            try:
                if mark in (entry / "environ").read_bytes().split(b"\0") and b"Z (zombie)" not in (entry / "status").read_bytes():
                    os.kill(int(entry.name), signal.SIGKILL)
                    found += 1
            except OSError:
                pass
        if not found:
            return True
        time.sleep(0.2)
    return False


def step_of(event):
    """A word for the owner. Never a command or a file name."""
    text = json.dumps(event)
    if re.search(r"run (typecheck|build)|npm[^\"]* test|vitest|unittest", text):
        return "prüft"
    if re.search(r'"name": "(Edit|Write|NotebookEdit)"|"type": "file_change"', text):
        return "ändert"
    return "liest" if re.search(r'"type": "(tool_use|command_execution)"', text) else None


def command_of(agent, work):
    if agent == "claude":
        return ["claude", "-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "default",
                "--permission-prompts", "none", "--strict-mcp-config", "--no-session-persistence"]
    return ["codex", "exec", "--json", "--ephemeral", "--ignore-user-config", "--sandbox", "workspace-write", "--cd", str(work), "-"]


class Gate:
    def __init__(self):
        self.lock = threading.RLock()
        self.wake = threading.Event()
        self.blocked = {}  # agent -> end of its usage limit
        self.seen = {}  # agent -> (when it last answered, whether its limit is near)
        self.stopping = set()
        (ROOT / "jobs").mkdir(parents=True, exist_ok=True)
        self.jobs = {}
        for path in (ROOT / "jobs").iterdir():
            try:
                job = json.loads((path / "job.json").read_text())
            except (OSError, ValueError):
                shutil.rmtree(path, ignore_errors=True)
                continue
            self.jobs[job["id"]] = job
            if job["state"] == "running":
                kill_all(job["id"])
                self.change(job, state="failed", step="", note="Der Auftrag wurde durch einen Neustart unterbrochen.")

    def folder(self, job):
        return ROOT / "jobs" / job["id"]

    def change(self, job, **values):
        with self.lock:
            job.update(values, updated=int(time.time()))
            if job["id"] not in self.jobs:
                return
            folder = self.folder(job)
            folder.mkdir(parents=True, exist_ok=True)
            new = folder / "job.json.new"
            new.write_text(json.dumps(job))
            new.replace(folder / "job.json")

    def start(self, body):
        job_id, brief, agent, before = (body.get(name) for name in ("id", "brief", "agent", "continueOf"))
        if not isinstance(job_id, str) or not UUID.fullmatch(job_id) or not isinstance(brief, str) or not brief.strip() or len(brief) > MAX_BRIEF:
            raise Refused(422, "invalid")
        if agent not in (None, *ORDER) or not (before is None or isinstance(before, str) and UUID.fullmatch(before)):
            raise Refused(422, "invalid")
        with self.lock:
            if job_id in self.jobs:  # a repeated request starts nothing twice
                return self.jobs[job_id]
            if sum(job["state"] in ACTIVE for job in self.jobs.values()) >= MAX_WAITING:
                raise Refused(429, "busy")
            old = self.jobs.get(before)
            if before and (not old or old["state"] in ACTIVE or not (self.folder(old) / "work").is_dir()):
                raise Refused(409, "gone")
            job = self.jobs[job_id] = {"id": job_id, "state": "queued", "brief": brief.strip(), "wish": agent, "agent": None, "step": "", "note": "",
                                       "answer": "", "files": [], "base": "", "created": time.time()}
            self.change(job)
            if old:  # the new job takes the work over, so one change never exists twice
                (self.folder(old) / "work").rename(self.folder(job) / "work")
                self.change(job, base=old["base"], earlier=old["brief"][:1500])
        self.wake.set()
        return job

    def stop(self, job_id):
        with self.lock:
            job = self.job(job_id)
            if job["state"] == "queued":
                self.change(job, state="stopped", step="")
            elif job["state"] == "running":
                self.stopping.add(job_id)
        kill_all(job_id)
        return job

    def remove(self, job_id):
        job = self.stop(job_id)
        for _ in range(100):
            if job["state"] not in ACTIVE:
                break
            time.sleep(0.1)
        else:
            raise Refused(409, "busy")
        with self.lock:
            self.jobs.pop(job_id, None)
            shutil.rmtree(self.folder(job), ignore_errors=True)
        return {"id": job_id, "state": "removed"}

    def job(self, job_id):
        if job_id not in self.jobs:
            raise Refused(404, "unknown")
        return self.jobs[job_id]

    def view(self, job, patch=False):
        shown = {name: job[name] for name in ("id", "state", "agent", "step", "note", "answer", "files", "base") if name in job}
        if patch and job["state"] == "done" and job["files"]:
            shown["patch"] = (self.folder(job) / "change.patch").read_bytes().decode("utf-8", "replace")  # keeps the line ends
        return shown

    def health(self):
        now = time.time()
        return {"ok": True, "waiting": sum(job["state"] in ACTIVE for job in self.jobs.values()),
                "agents": [{"name": agent, "installed": shutil.which(agent, path=PATH) is not None,
                            "blockedUntil": int(self.blocked[agent]) if self.blocked.get(agent, 0) > now else None,
                            "near": self.seen.get(agent, (0, False))[1], "seenAt": int(self.seen[agent][0]) if agent in self.seen else None} for agent in ORDER]}

    # One job at a time: the memory of the host is enough for one agent.
    def work(self):
        while True:
            with self.lock:
                waiting = sorted((job for job in self.jobs.values() if job["state"] == "queued"), key=lambda job: job["created"])
            if not waiting:
                self.wake.wait(30)
                self.wake.clear()
                continue
            job = waiting[0]
            if not self.choose(job):
                self.change(job, step="wartet auf das Ende des Limits")
                self.wake.wait(60)
                self.wake.clear()
                continue
            if megabytes() < MIN_FREE_MB:
                self.change(job, step="wartet auf freien Speicher")
                self.wake.wait(30)
                self.wake.clear()
                continue
            with self.lock:
                if job["state"] != "queued":
                    continue
                self.change(job, state="running", step="bereitet vor")
            try:
                self.run(job)
            except Exception as problem:  # one broken job must not stop the gate
                print(f"JOB=error {type(problem).__name__}", flush=True)
                self.change(job, state="failed", step="", note="Der Auftrag konnte auf dem Server nicht ausgeführt werden.")
            kill_all(job["id"])
            self.stopping.discard(job["id"])
            self.tidy()

    def choose(self, job, without=()):
        now = time.time()
        for agent in [job["wish"]] if job["wish"] else ORDER:
            if agent not in without and self.blocked.get(agent, 0) <= now and shutil.which(agent, path=PATH):
                return agent
        return None

    def prepare(self, job):
        folder, mirror = self.folder(job), ROOT / "mirror.git"
        work = folder / "work"
        if work.is_dir():
            return work
        if shutil.disk_usage(ROOT).free // 1_048_576 < MIN_DISK_MB:
            raise RuntimeError("disk")
        if not mirror.is_dir():
            subprocess.run(["git", "init", "-q", "--bare", str(mirror)], check=True, stdin=subprocess.DEVNULL)
        git("fetch", "-q", "--depth", "50", SOURCE, "+refs/heads/main:refs/heads/main")
        self.change(job, base=git("rev-parse", "refs/heads/main").decode().strip())
        subprocess.run(["git", "clone", "-q", "--no-hardlinks", "--branch", "main", str(mirror), str(work)], check=True, stdin=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, env={"PATH": "/usr/bin:/bin", "HOME": str(ROOT), "GIT_CONFIG_NOSYSTEM": "1"})
        for info in (mirror / "info", work / ".git/info"):
            info.mkdir(exist_ok=True)
            (info / "exclude").write_text(PLACEHOLDERS)
        for place in (work, work / "projectdashboardv1"):
            # Without install scripts: only the locked packages of `main`, and none of them starts a program here.
            if (place / "package-lock.json").is_file():
                code, _ = self.call(job, ["npm", "ci", "--silent", "--ignore-scripts", "--no-audit", "--no-fund"], place, 600)
                if code:
                    shutil.rmtree(work, ignore_errors=True)
                    raise RuntimeError("npm")
        return work

    def call(self, job, command, place, seconds, text=None, line=None):
        """Runs one program of a job and returns (exit code, error output). Every line of its answer goes to `line`."""
        process = subprocess.Popen(command, cwd=place, env=environment(job["id"]), text=True, errors="replace", start_new_session=True,
                                   stdin=subprocess.PIPE if text else subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        errors = []
        reader = threading.Thread(target=lambda: errors.append(process.stderr.read()[-4000:]), daemon=True)
        reader.start()
        late = threading.Event()
        timer = threading.Timer(seconds, lambda: (late.set(), kill_all(job["id"])))
        timer.start()
        try:
            if text:
                try:
                    process.stdin.write(text)
                    process.stdin.close()
                except BrokenPipeError:
                    pass
            for raw in process.stdout:
                if line:
                    line(raw)
            code = process.wait()
        finally:
            timer.cancel()
        reader.join(5)
        process.stdout.close()
        if late.is_set():
            raise TimeoutError
        return code, "".join(errors)

    def run(self, job):
        stopped = lambda: job["id"] in self.stopping
        try:
            work = self.prepare(job)
            tried = []
            while not stopped():
                agent = self.choose(job, tried)
                if not agent:
                    # Everything is at its limit. The work so far stays and goes on afterwards.
                    return self.change(job, state="queued", step="wartet auf das Ende des Limits", agent=None)
                self.change(job, agent=agent, step="liest", note="ChatGPT-Abo am Limit, Claude macht weiter." if tried == ["codex"] else
                            "Claude am Limit, Codex macht weiter." if tried == ["claude"] else "")
                code, answer, problem = self.ask(job, agent, work, bool(tried) or job.get("began", False))
                self.change(job, began=True)
                if stopped():
                    break
                if code == 0 and answer and not problem:
                    return self.finish(job, work, answer)
                if LIMIT.search(problem or answer or ""):
                    now = time.time()
                    # Claude Code names the end. Without one, or with an odd one, the next try is in an hour.
                    end = job.pop("reset", None)
                    self.blocked[agent] = end if end and now < end < now + 8 * 86_400 else now + LIMIT_SECONDS
                    print(f"AGENT={agent} limit", flush=True)
                    tried.append(agent)
                    continue
                print(f"AGENT={agent} failed exit={code}", flush=True)
                return self.change(job, state="failed", step="", answer=(answer or "")[:4000], note="Der Agent ist nicht fertig geworden.")
            self.change(job, state="stopped", step="")
        except TimeoutError:
            self.change(job, state="failed", step="", note="Der Auftrag hat zu lange gedauert und wurde beendet.")
        except Exception:
            if not stopped():
                raise
            self.change(job, state="stopped", step="")

    def ask(self, job, agent, work, goes_on):
        found = {"answer": "", "problem": ""}
        if agent in self.seen:  # an old warning counts only until the next run
            self.seen[agent] = (self.seen[agent][0], False)

        def line(raw):
            try:
                event = json.loads(raw)
            except ValueError:
                return
            if not isinstance(event, dict):
                return
            kind, item = event.get("type"), event.get("item") or {}
            if kind == "rate_limit_event":
                info = event.get("rate_limit_info") or {}
                if info.get("status") == "rejected" and isinstance(info.get("resetsAt"), (int, float)):
                    job["reset"] = info["resetsAt"]
                self.seen[agent] = (time.time(), info.get("status") == "allowed_warning")
                return
            if kind == "result":
                found["problem" if event.get("is_error") else "answer"] = str(event.get("result") or event.get("errors") or "error")
            elif kind == "item.completed" and item.get("type") == "agent_message":
                found["answer"] = str(item.get("text", ""))
            elif kind == "turn.failed":
                found["problem"] = str((event.get("error") or {}).get("message") or "error")
            step = step_of(event)
            if step and step != job["step"]:
                self.change(job, step=step)

        text = "Read AGENTS.md first, it tells you where things are.\n\nTASK\n" + job["brief"] + "\n" + RULES
        if job.get("earlier"):
            text += "\nThis folder already holds the change for an earlier task. Improve it. The earlier task was:\n" + job["earlier"] + "\n"
        if goes_on:
            text += "\nAnother agent started and had to stop. Look at `git status` and `git diff` and go on from there.\n"
        code, errors = self.call(job, command_of(agent, work), work, RUN_SECONDS, text, line)
        if found["answer"] and not code:
            self.seen[agent] = (time.time(), self.seen.get(agent, (0, False))[1])
        if code and not found["problem"]:
            found["problem"] = errors or "error"
        return code, found["answer"].strip(), found["problem"]

    def finish(self, job, work, answer):
        index = self.folder(job) / "index"
        index.unlink(missing_ok=True)
        git("read-tree", job["base"], work=work, index=index)
        git("add", "-A", work=work, index=index)
        patch = git("diff", "--cached", "--binary", "--no-ext-diff", "--no-textconv", "--no-renames", job["base"], work=work, index=index)
        files = []
        for row in git("diff", "--cached", "--numstat", "--no-ext-diff", "--no-textconv", "--no-renames", "-z", job["base"], work=work, index=index).decode("utf-8", "replace").split("\0"):
            if row:
                added, removed, path = row.split("\t", 2)
                files.append({"path": path[:300], "added": int(added) if added.isdigit() else 0, "removed": int(removed) if removed.isdigit() else 0})
        if len(patch) > MAX_PATCH:
            return self.change(job, state="failed", step="", answer=answer[:4000], note="Die Änderung ist zu groß, um sie hier zu zeigen.")
        (self.folder(job) / "change.patch").write_bytes(patch)
        self.change(job, state="done", step="", answer=answer[:4000], files=files[:300])

    def tidy(self):
        """Old copies need much space. What LifeOS already read stays there."""
        with self.lock:
            ended = sorted((job for job in self.jobs.values() if job["state"] not in ACTIVE), key=lambda job: -job.get("updated", 0))
            for job in ended[MAX_KEPT:]:
                shutil.rmtree(self.folder(job) / "work", ignore_errors=True)
            for job in ended[50:]:
                self.jobs.pop(job["id"])
                shutil.rmtree(self.folder(job), ignore_errors=True)


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True

    def verify_request(self, request, _):
        uid = struct.unpack("3i", request.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))[1]
        return uid in (0, CALLER)  # the kernel says who calls, so an agent on the host gets no answer


class Handler(http.server.BaseHTTPRequestHandler):
    gate = None
    timeout = 20

    def address_string(self):
        return "local"

    def log_message(self, *_):
        pass

    def answer(self, action):
        try:
            status, value = 200, action()
        except Refused as problem:
            status, value = problem.status, {"error": str(problem)}
        except Exception as problem:
            print(f"REQUEST=error {type(problem).__name__}", flush=True)
            status, value = 500, {"error": "failed"}
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read(self):
        size = int(self.headers.get("Content-Length") or 0)
        if not 0 < size <= 20_000:
            raise Refused(413, "invalid")
        try:
            body = json.loads(self.rfile.read(size))
        except ValueError:
            raise Refused(422, "invalid")
        if not isinstance(body, dict):
            raise Refused(422, "invalid")
        return body

    def target(self, end=""):
        match = re.fullmatch(r"/jobs/(" + UUID.pattern + ")" + end, self.path)
        return match.group(1) if match else None

    def do_GET(self):
        if self.path == "/health":
            return self.answer(self.gate.health)
        job = self.target()
        patch = self.target("/patch")
        self.answer(lambda: self.gate.view(self.gate.job(job or patch or ""), bool(patch)))

    def do_POST(self):
        if self.path == "/jobs":
            return self.answer(lambda: self.gate.view(self.gate.start(self.read())))
        job = self.target("/stop")
        self.answer(lambda: self.gate.view(self.gate.stop(job or "")))

    def do_DELETE(self):
        job = self.target()
        self.answer(lambda: self.gate.remove(job or ""))


def main():
    os.umask(0o077)
    Path(SOCKET).unlink(missing_ok=True)
    Handler.gate = Gate()
    server = Server(SOCKET, Handler)
    os.chmod(SOCKET, 0o666)  # who may speak is checked per call
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    threading.Thread(target=Handler.gate.work, daemon=True).start()
    print("GATE=ready", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
