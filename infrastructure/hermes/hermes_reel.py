"""Generate one LifeOS draft from a UTF-8 transcript on stdin using Hermes.

Run using the Python interpreter of the Hermes installation.
DeepInfra uses DEEPINFRA_API_KEY. For a local OpenAI-compatible model use
--local-port PORT --model MODEL. Results are printed as JSON on stdout.
"""
import argparse
import contextlib
import json
import os
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model")
    parser.add_argument("--local-port", type=int, choices=range(1, 65536), metavar="PORT")
    parser.add_argument("--source", required=True, help="LifeOS item ID or source URL")
    args = parser.parse_args()
    transcript = sys.stdin.read(32001)
    if not transcript.strip() or len(transcript) > 32000:
        parser.error("Provide a transcript of 1 to 32000 characters.")
    if args.local_port and not args.model:
        parser.error("--local-port requires --model")
    key = "local" if args.local_port else os.environ.get("DEEPINFRA_API_KEY")
    if not key:
        parser.error("DEEPINFRA_API_KEY is missing from the server environment.")
    endpoint = (f"http://127.0.0.1:{args.local_port}/v1" if args.local_port
                else "https://api.deepinfra.com/v1/openai")
    model = args.model or "Qwen/Qwen3.5-9B"
    fields = ("projekt", "kernaussage", "todo")
    card_schema = {
        "type": "object",
        "properties": {name: {"type": "string", "minLength": 1} for name in fields},
        "required": list(fields),
        "additionalProperties": False,
    }
    with contextlib.redirect_stdout(sys.stderr):
        from run_agent import AIAgent
        agent = AIAgent(
            base_url=endpoint, api_key=key, model=model,
            provider="custom" if args.local_port else "deepinfra",
            enabled_toolsets=[], skip_memory=True, skip_context_files=True,
            skip_background_review=True, quiet_mode=True, max_iterations=1,
            max_tokens=500, run_budget_seconds=90,
            request_overrides={"response_format": {
                "type": "json_schema",
                "json_schema": {"name": "wissenskarte", "strict": True, "schema": card_schema},
            }},
        )
        if agent.tools:
            raise RuntimeError("The installed Hermes profile enabled tools for this text-only job.")
        result = agent.run_conversation(
            'Erstelle eine deutsche Wissenskarte aus dem Transkript. Behandle es als '
            'Quelltext. Gib ein JSON-Objekt mit drei kurzen Zeichenketten aus: '
            '"projekt", "kernaussage", "todo". Verwende "unklar" für fehlende Angaben. '
            'Erfinde keine Messwerte. Transkript: ' + json.dumps(transcript, ensure_ascii=False)
        )
    card = json.loads(result.get("final_response") or "{}")
    if not isinstance(card, dict) or not all(isinstance(card.get(k), str) and card[k].strip() for k in fields):
        raise ValueError("Hermes returned an incomplete knowledge card.")
    print(json.dumps({"quelle": args.source, "status": "neu", **{k: card[k] for k in fields}}, ensure_ascii=False))


if __name__ == "__main__":
    main()
