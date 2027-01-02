#!/bin/sh
set -eu

patch_file=${1:-}
env_file=${LIFEOS_ENV_FILE:-/opt/lifeos/shared/.env}

[ -n "$patch_file" ] || { echo "Encoded environment patch path is required." >&2; exit 1; }
[ -f "$patch_file" ] || { echo "Encoded environment patch is missing." >&2; exit 1; }
[ -f "$env_file" ] || { echo "Protected server environment is missing." >&2; exit 1; }

case "$env_file" in
  /*) ;;
  *) echo "LIFEOS_ENV_FILE must be an absolute path." >&2; exit 1 ;;
esac

allowed_key() {
  case "$1" in
    LIFEOS_SITE_ADDRESS|R2_ACCOUNT_ID|R2_ENDPOINT|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|R2_BUCKET|R2_REGION|\
    UPSTASH_REDIS_REST_URL|UPSTASH_REDIS_REST_TOKEN|SYNC_UPSTASH_BRIDGE|OPENAI_API_KEY|\
    LLM_API_KEY|LLM_API_URL|LLM_MODEL|LLM_TIMEOUT_MS|\
    DEEPINFRA_API_KEY|DEEPINFRA_ENABLED|DEEPINFRA_TEXT_MODEL|DEEPINFRA_VISION_MODEL|DEEPINFRA_EMBEDDING_MODEL|DEEPINFRA_TRANSCRIPTION_MODEL|AI_BUDGET_MONTHLY_EUR|AI_BUDGET_USD_EUR|AI_BUDGET_FX_DATED|AI_BUDGET_TAX_FACTOR|AI_BUDGET_SAFETY_FACTOR|TRANSCRIPTION_PROVIDER|HF_LOCAL_WHISPER_ENABLED|COMPOSE_PROFILES|REEL_WORKER_CONCURRENCY|REEL_CREATIVE_ANALYSIS_ENABLED|AI_EMBEDDINGS_ENABLED|\
    TRANSCRIPTION_API_KEY|TRANSCRIPTION_API_URL|TRANSCRIPTION_ENABLED|\
    TRANSCRIPTION_LANGUAGE|TRANSCRIPTION_MODEL|TRANSCRIPTION_TIMEOUT_MS|\
    OPENROUTER_API_KEY|VENICE_API_KEY|ANTHROPIC_API_KEY|JO_FREE_MODELS|\
    JEV_API_KEY|TYPESAFE_API_KEY|JEV_API_URL|JEV_MODEL|\
    JEV_ENABLED|JEV_AUTO_ACTIONS_ENABLED|JEV_LLM_FALLBACK_ENABLED|JEV_TIMEOUT_MS|\
    REEL_ANALYSIS_MODEL|REEL_OCR_ENABLED|REEL_OCR_MODEL|REEL_FACTCHECK_ENABLED|REEL_FACTCHECK_MODEL|\
    VITE_JEV_ENABLED|VITE_JEV_AUTO_ACTIONS_ENABLED|\
    AVENKIN_AGENT_ROOM_ID|AVENKIN_PAPERCLIP_URL|AVENKIN_PAPERCLIP_TOKEN|AVENKIN_PAPERCLIP_COMPANY_ID|AVENKIN_OPENCODE_AGENT_ID|AVENKIN_HERMES_AGENT_ID|\
    GITHUB_ADMIN_TOKEN) return 0 ;;
    *) return 1 ;;
  esac
}

umask 077
work_dir=$(mktemp -d "${env_file}.merge.XXXXXX")
trap 'rm -rf -- "$work_dir" "$patch_file"' EXIT HUP INT TERM
cp "$env_file" "$work_dir/current"

while IFS=':' read -r key encoded_value; do
  [ -n "$key" ] || continue
  allowed_key "$key" || { echo "Refusing unsupported environment key: $key" >&2; exit 1; }
  [ -n "$encoded_value" ] || { echo "Refusing empty encoded value for $key." >&2; exit 1; }

  value_file="$work_dir/value"
  if ! printf '%s' "$encoded_value" | base64 -d > "$value_file" 2>/dev/null; then
    echo "Invalid base64 value for $key." >&2
    exit 1
  fi
  [ -s "$value_file" ] || { echo "Refusing empty value for $key." >&2; exit 1; }
  if LC_ALL=C grep -q '[[:cntrl:]]' "$value_file"; then
    echo "Refusing control characters in $key." >&2
    exit 1
  fi

  # Keep the new feature switches narrowly scoped; no arbitrary Compose profiles.
  case "$key" in
    HF_LOCAL_WHISPER_ENABLED)
      grep -qxE '(true|false)' "$value_file" || { echo "Invalid local Whisper switch." >&2; exit 1; } ;;
    COMPOSE_PROFILES)
      grep -qxE '(default|hf-local)' "$value_file" || { echo "Invalid local model profile." >&2; exit 1; } ;;
  esac

  next_file="$work_dir/next"
  awk -F= -v wanted="$key" '$1 != wanted { print }' "$work_dir/current" > "$next_file"
  printf '%s=' "$key" >> "$next_file"
  cat "$value_file" >> "$next_file"
  printf '\n' >> "$next_file"
  mv "$next_file" "$work_dir/current"
done < "$patch_file"

install -m 0600 "$env_file" "$env_file.previous"
install -m 0600 "$work_dir/current" "$env_file"
echo "Protected LifeOS server environment updated."
