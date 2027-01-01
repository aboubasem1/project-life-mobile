#!/usr/bin/env python3
"""One bounded Venice smoke request, no private context, no raw response logging."""
import json, os, sys, urllib.error, urllib.request
key=os.environ.get("VENICE_API_KEY","").strip()
if not key: sys.exit("VENICE_KEY_MISSING")
body={"model":"mistral-5-nano","messages":[{"role":"user","content":"Reply with OK only."}],"max_completion_tokens":64,"reasoning_effort":"low","venice_parameters":{"enable_web_search":"off"}}
req=urllib.request.Request("https://api.venice.ai/api/v1/chat/completions",data=json.dumps(body).encode(),headers={"Authorization":"Bearer "+key,"Content-Type":"application/json"})
try:
    with urllib.request.urlopen(req,timeout=45) as response:
        payload=json.load(response)
except urllib.error.HTTPError as error:
    sys.exit(f"VENICE_INFERENCE_FAILED HTTP {error.code}")
except (urllib.error.URLError, ValueError):
    sys.exit("VENICE_INFERENCE_FAILED network or JSON error")
choices=payload.get("choices",[])
content=choices[0].get("message",{}).get("content","") if choices else ""
usage=payload.get("usage",{})
if not isinstance(content,str) or not content.strip():
    sys.exit("VENICE_INFERENCE_FAILED empty text")
print("VENICE_INFERENCE_OK", "input_tokens="+str(usage.get("prompt_tokens","unknown")), "output_tokens="+str(usage.get("completion_tokens","unknown")))
