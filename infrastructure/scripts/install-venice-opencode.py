#!/usr/bin/env python3
"""Install optional Venice config only for the existing isolated Orca account.
The key is received via stdin over SSH. No default provider or production config is changed.
"""
import json, os, pathlib, pwd, re, shutil, subprocess, sys, tempfile
if pwd.getpwuid(os.getuid()).pw_name != "lifeos-orca":
    sys.exit("Refusing to configure unexpected account")
home=pathlib.Path(pwd.getpwuid(os.getuid()).pw_dir)
key=(home/".config"/"lifeos-venice"/"key").read_text().strip() if sys.argv[1:]==["--reuse-key"] else sys.stdin.read().strip()
if not key or len(key)>1024 or any(c.isspace() for c in key):
    sys.exit("Missing or invalid credential")
home=pathlib.Path(pwd.getpwuid(os.getuid()).pw_dir)
directory=home/".config"/"lifeos-venice"
os.umask(0o077)
directory.mkdir(parents=True,exist_ok=True)
directory.chmod(0o700)
def write_atomic(path,data,mode):
    with tempfile.NamedTemporaryFile(mode="w",dir=path.parent,delete=False) as f:
        f.write(data)
        temp=pathlib.Path(f.name)
    temp.chmod(mode)
    temp.replace(path)
write_atomic(directory/"key",key+"\n",0o600)
model="mistral-5-nano"
v1={"provider":{"venice":{"name":"Venice","npm":"@ai-sdk/openai-compatible","options":{"baseURL":"https://api.venice.ai/api/v1","apiKey":"{env:VENICE_API_KEY}"},"models":{model:{"name":"Mistral 5 Nano","limit":{"context":1000000,"output":2048},"tool_call":True}}}}}
v2={"providers":{"venice":{"name":"Venice","env":["VENICE_API_KEY"],"package":"@opencode/ai/providers/openai-compatible","settings":{"baseURL":"https://api.venice.ai/api/v1"},"models":{model:{"name":"Mistral 5 Nano","capabilities":{"tools":True,"input":["text"],"output":["text"]},"limit":{"context":1000000,"output":2048}}}}}}
for ver,config in [(1,v1),(2,v2)]:
    write_atomic(directory/f"opencode-v{ver}.json",json.dumps(config,indent=2)+"\n",0o600)
bin_dir=home/".local"/"bin"
bin_dir.mkdir(parents=True,exist_ok=True)
wrapper="""#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
config="$HOME/.config/lifeos-venice"
command -v opencode >/dev/null || { echo "OpenCode is not installed for this account."; exit 2; }
version="$(opencode --version 2>/dev/null | head -n1)"
version="${version##* }"
case "$version" in
  1.*|v1.*) major=1;;
  2.*|v2.*) major=2;;
  *) echo "Unsupported OpenCode version; inspect before running."; exit 2;;
esac
export VENICE_API_KEY="$(cat "$config/key")"
export OPENCODE_CONFIG="$config/opencode-v$major.json"
if [[ "${1:-}" == run ]]; then
  shift
  if [[ "$major" == 2 ]]; then
    exec opencode run --standalone --model venice/mistral-5-nano "$@"
  fi
  exec opencode run --model venice/mistral-5-nano "$@"
fi
exec opencode --model venice/mistral-5-nano "$@"
"""
write_atomic(bin_dir/"venice-opencode",wrapper,0o700)
binary=shutil.which("opencode",path=str(bin_dir)+":"+os.environ.get("PATH",""))
print("VENICE_OVH_CONFIG_OK: isolated user only; default model unchanged.")
print("OPENCODE_FOUND" if binary else "OPENCODE_NOT_FOUND")
