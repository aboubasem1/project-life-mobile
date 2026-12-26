# Hugging Face in LifeOS

Hugging Face is a model registry, not an additional chat provider. DeepInfra already serves the public Whisper, Qwen and BGE models in our existing budgeted pipeline. Venice and OpenCode remain unchanged.

## Offline pilot: faster-whisper-small

The optional Compose profile `hf-local` adds a CPU/int8 worker to the existing transcription pipeline, with no public port or Hugging Face API calls. The 486 MB [model repository](https://huggingface.co/Systran/faster-whisper-small/tree/536b0662742c02347bc0e980a01041f333bce120) (MIT in its model card) is pinned by commit and downloaded when deliberately building the profile. Runtime inference runs with a read-only filesystem, a private internal network, two CPU cores, 2 GiB and one concurrent inference. Audio is limited to 25 MiB and five minutes. No automatic cloud fallback when local is explicitly selected. The existing background pause remains active; local inference does not reserve paid API budget.

### Activation on OVH

1. Check free disk, RAM, CPU and production load. Start with one short, non-sensitive German voice sample; only then enable batch imports.
2. In GitHub production repository/environment variables set:
   - `COMPOSE_PROFILES=hf-local`
   - `HF_LOCAL_WHISPER_ENABLED=true`
   - `TRANSCRIPTION_PROVIDER=huggingface-local`
   - `TRANSCRIPTION_TIMEOUT_MS=120000` (raise only after timing the pilot).
   - `REEL_WORKER_CONCURRENCY=1` for the pilot.
3. Run the existing **Deploy OVH** workflow with deploy confirmation. Existing GitHub Actions uses its normal SSH and rollback procedure; no new API token.
4. Verify `docker compose --env-file /opt/lifeos/shared/.env --profile hf-local ps` from the active release and try voice capture and a short Reel in the deployed app. Inspect duration, transcript quality, status, and memory.
5. Rollback: set the provider back to `auto`, set `HF_LOCAL_WHISPER_ENABLED=false`, set COMPOSE_PROFILES to `default` (no optional services), deploy, and stop/remove only the local worker if still running. No database migration or cache deletion necessary.

Do not switch production blindly: no model download/build, CPU throughput, license audit or real audio inference has been verified in this branch's development sandbox.

## Model decisions

| Capability | Current implementation | Next step |
|---|---|---|
| Whisper | DeepInfra/OpenAI + opt-in local Systran/faster-whisper-small | CPU pilot |
| OCR | tools/document_import.py: pdftotext, Tesseract, optional Docling | Benchmark existing OCR before adding PaddleOCR |
| Knowledge embeddings | Optional DeepInfra BAAI/bge-m3 ingestion; search remains lexical | Implement actual vector search and model-version-aware reindex before changing models |
| Vision | Existing DeepInfra Qwen | Evaluate local only once hardware warrants it |

No paid Hugging Face subscription, new model router, vector DB or separate server is needed for this pilot. Model weights and dependency licenses need review before commercial rollout.
