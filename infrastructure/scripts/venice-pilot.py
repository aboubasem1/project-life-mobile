#!/usr/bin/env python3
"""Read Venice model metadata only; no token-generating calls, no secret output."""
import argparse, getpass, json, os, re, sys, urllib.request, urllib.error
p=argparse.ArgumentParser()
p.add_argument("--model", help="Exact text model ID from catalog; print optional OpenCode config fragment")
p.add_argument("--opencode-version", choices=["1","2"], default="2")
args=p.parse_args()
key=os.environ.get("VENICE_API_KEY") or getpass.getpass("Venice API key (hidden): ")
if not key.strip():
    sys.exit("No API key; nothing sent.")
request=urllib.request.Request("https://api.venice.ai/api/v1/models?type=text", headers={"Authorization":"Bearer "+key.strip(),"Accept":"application/json"})
try:
    with urllib.request.urlopen(request, timeout=20) as response:
        payload=json.load(response)
except (urllib.error.URLError, ValueError):
    sys.exit("Venice catalog unavailable or key rejected; no inference attempted.")
data={row["id"]:row for row in payload.get("data",[]) if isinstance(row,dict) and isinstance(row.get("id"),str)}
if not data:
    sys.exit("No text models returned.")
if not args.model:
    print("\n".join(sorted(data)))
    sys.exit(0)
if args.model not in data:
    sys.exit("Model not in catalog; no config generated.")
if not re.fullmatch(r"[A-Za-z0-9._:/-]+",args.model):
    sys.exit("Unexpected model ID format.")
model={args.model:{"name":args.model}}
url="https://api.venice.ai/api/v1"
if args.opencode_version=="2":
    fragment={"providers":{"venice":{"name":"Venice","env":["VENICE_API_KEY"],"package":"@opencode/ai/providers/openai-compatible","settings":{"baseURL":url},"models":model}}}
else:
    fragment={"provider":{"venice":{"name":"Venice","npm":"@ai-sdk/openai-compatible","options":{"baseURL":url,"apiKey":"{env:VENICE_API_KEY}"},"models":model}}}
print(json.dumps(fragment,indent=2))
