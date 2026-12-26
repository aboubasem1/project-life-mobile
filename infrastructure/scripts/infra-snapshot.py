#!/usr/bin/env python3
"""Read-only host sampler; emits a private, atomic JSON snapshot, never stdout."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone


def cpu_times():
    values = [int(x) for x in Path("/proc/stat").read_text().splitlines()[0].split()[1:9]]
    return sum(values), values[3] + values[4]


def host_metrics(root):
    total1, idle1 = cpu_times()
    time.sleep(0.35)
    total2, idle2 = cpu_times()
    delta = total2 - total1
    cpu = round(max(0, min(100, 100 * (1 - (idle2-idle1)/delta))), 1) if delta else None
    mem = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        key, value = line.split(":", 1)
        if key in ("MemTotal", "MemAvailable"):
            mem[key] = int(value.split()[0]) * 1024
    disk = shutil.disk_usage(root)
    return {
        "cpuPct": cpu, "cpuCores": os.cpu_count(),
        "ramTotal": mem["MemTotal"], "ramAvailable": mem["MemAvailable"],
        "diskTotal": disk.total, "diskUsed": disk.used, "diskFree": disk.free,
        "load1": os.getloadavg()[0], "uptimeSeconds": int(float(Path("/proc/uptime").read_text().split()[0])),
    }


def percent(value):
    try:
        n = float(value.strip().removesuffix("%"))
        return round(n, 2) if 0 <= n < 100000 else None
    except (AttributeError, ValueError):
        return None


def memory_bytes(value):
    match = re.fullmatch(r"([0-9.]+)\s*(B|kB|KB|MB|GB|TB|KiB|MiB|GiB|TiB)", value.strip())
    if not match:
        return None
    scales = {"B": 1, "kB": 1000, "KB": 1000, "MB": 1000**2, "GB": 1000**3, "TB": 1000**4,
              "KiB": 1024, "MiB": 1024**2, "GiB": 1024**3, "TiB": 1024**4}
    try:
        return int(float(match[1]) * scales[match[2]])
    except (ValueError, OverflowError):
        return None


def docker_rows(args):
    result = subprocess.run(["docker", *args, "--format", "{{json .}}"], capture_output=True,
                            text=True, timeout=20, check=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.strip()][:200]


def docker_metrics():
    statuses = docker_rows(["ps", "-a"])
    values = {row["Name"]: row for row in docker_rows(["stats", "--no-stream"])}
    containers = []
    for row in statuses:
        name = row.get("Names", "")
        if not re.fullmatch(r"[a-zA-Z0-9_.-]{1,128}", name):
            continue
        stat = values.get(name, {})
        state = row.get("State", "unknown")
        status = row.get("Status", "")
        health = "unhealthy" if "(unhealthy)" in status else "healthy" if "(healthy)" in status else "starting" if "(health: starting)" in status else None
        containers.append({
            "name": name, "state": state if state in ("running", "exited", "created", "paused", "restarting", "dead", "removing") else "unknown",
            "health": health, "cpuPct": percent(stat.get("CPUPerc", "")),
            "ramBytes": memory_bytes(stat.get("MemUsage", "").split("/")[0]),
        })
    return sorted(containers, key=lambda x: (x["state"] != "running", -(x["ramBytes"] or 0), x["name"]))


def collect(root):
    host = host_metrics(root)
    try:
        containers = docker_metrics()
        docker_available = True
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        containers = []
        docker_available = False
    return {"version": 1, "sampledAt": datetime.now(timezone.utc).isoformat(),
            "host": host, "dockerAvailable": docker_available, "containers": containers}


def main():
    directory = Path(sys.argv[1]).resolve(strict=True)
    with (directory / ".collect.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        payload = collect(directory)
        with tempfile.NamedTemporaryFile(mode="w", dir=directory, delete=False) as out:
            json.dump(payload, out, allow_nan=False, separators=(",", ":"))
            name = out.name
        os.chmod(name, 0o644)
        os.replace(name, directory / "snapshot.json")


if __name__ == "__main__":
    main()
