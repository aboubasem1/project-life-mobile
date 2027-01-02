import { Pool, type PoolClient, type PoolConfig, type QueryResult, type QueryResultRow } from 'pg'

let pool: Pool | null = null
let schemaPromise: Promise<void> | null = null

function env(name: string): string {
  return process.env[name]?.trim() ?? ''
}

export function databaseConfigured(): boolean {
  return Boolean(env('DATABASE_URL') || env('PGHOST'))
}

function poolConfig(): PoolConfig {
  const connectionString = env('DATABASE_URL')
  const sslMode = env('PGSSL').toLowerCase()
  const ssl = sslMode === 'require' || sslMode === 'true'
    ? { rejectUnauthorized: env('PGSSL_REJECT_UNAUTHORIZED').toLowerCase() !== 'false' }
    : undefined

  if (connectionString) {
    return {
      connectionString,
      max: Number(env('PGPOOL_MAX')) || 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      application_name: 'lifeos-api',
      ssl,
    }
  }

  return {
    host: env('PGHOST'),
    port: Number(env('PGPORT')) || 5432,
    user: env('PGUSER'),
    password: env('PGPASSWORD'),
    database: env('PGDATABASE'),
    max: Number(env('PGPOOL_MAX')) || 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'lifeos-api',
    ssl,
  }
}

export function databasePool(): Pool {
  if (!databaseConfigured()) {
    throw new Error('PostgreSQL ist nicht konfiguriert.')
  }
  if (!pool) pool = new Pool(poolConfig())
  return pool
}

export async function ensureDatabaseSchema(): Promise<void> {
  if (!databaseConfigured()) return
  if (schemaPromise) return schemaPromise

  schemaPromise = databasePool().query(`
    CREATE TABLE IF NOT EXISTS lifeos_sync_rooms (
      room_id text PRIMARY KEY,
      device_tokens text[] NOT NULL DEFAULT ARRAY[]::text[],
      pair_code text,
      pair_code_expires_at timestamptz,
      snapshot jsonb,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS lifeos_sync_rooms_pair_code_idx
      ON lifeos_sync_rooms (pair_code)
      WHERE pair_code IS NOT NULL;

    CREATE INDEX IF NOT EXISTS lifeos_sync_rooms_updated_at_idx
      ON lifeos_sync_rooms (updated_at DESC);

    CREATE TABLE IF NOT EXISTS lifeos_objects (
      id uuid PRIMARY KEY,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE RESTRICT,
      category text NOT NULL,
      storage_key text NOT NULL UNIQUE,
      original_name text NOT NULL,
      content_type text NOT NULL,
      size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
      checksum_sha256 text,
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready')),
      created_at timestamptz NOT NULL DEFAULT now(),
      uploaded_at timestamptz
    );

    CREATE INDEX IF NOT EXISTS lifeos_objects_room_created_idx
      ON lifeos_objects (room_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS lifeos_reels (
      id uuid PRIMARY KEY,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE RESTRICT,
      object_id uuid NOT NULL REFERENCES lifeos_objects(id) ON DELETE RESTRICT,
      checksum_sha256 text,
      status text NOT NULL DEFAULT 'UPLOADED' CHECK (status IN (
        'UPLOADED', 'PROCESSING', 'EXTRACTED', 'CLASSIFIED', 'FACT_CHECK_PENDING',
        'REVIEW_READY', 'USER_REVIEWED', 'APPROVED_CANDIDATE', 'REJECTED',
        'SOURCE_ONLY', 'MORE_EVIDENCE', 'FAILED', 'DUPLICATE', 'SUPERSEDED'
      )),
      title text NOT NULL DEFAULT '',
      summary text NOT NULL DEFAULT '',
      transcript text NOT NULL DEFAULT '',
      transcript_provider text,
      transcript_model text,
      life_area text,
      topics jsonb NOT NULL DEFAULT '[]'::jsonb,
      usefulness_score integer CHECK (usefulness_score BETWEEN 0 AND 100),
      risk_level text NOT NULL DEFAULT 'medium' CHECK (risk_level IN ('low', 'medium', 'high')),
      suggested_target text CHECK (suggested_target IS NULL OR suggested_target IN ('knowledge', 'guideline', 'source_only', 'reject')),
      jev_result jsonb,
      analysis jsonb,
      reviewer_note text NOT NULL DEFAULT '',
      processing_attempts integer NOT NULL DEFAULT 0,
      error_message text,
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      reviewed_at timestamptz,
      approved_at timestamptz
    );

    CREATE UNIQUE INDEX IF NOT EXISTS lifeos_reels_object_idx
      ON lifeos_reels (object_id);

    CREATE INDEX IF NOT EXISTS lifeos_reels_room_status_idx
      ON lifeos_reels (room_id, status, created_at DESC);

    CREATE UNIQUE INDEX IF NOT EXISTS lifeos_reels_room_checksum_active_idx
      ON lifeos_reels (room_id, checksum_sha256)
      WHERE checksum_sha256 IS NOT NULL AND status NOT IN ('DUPLICATE', 'SUPERSEDED');

    CREATE TABLE IF NOT EXISTS lifeos_reel_claims (
      id uuid PRIMARY KEY,
      reel_id uuid NOT NULL REFERENCES lifeos_reels(id) ON DELETE CASCADE,
      position integer NOT NULL,
      claim_text text NOT NULL,
      claim_type text NOT NULL DEFAULT 'general',
      verification_status text NOT NULL DEFAULT 'REVIEW_REQUIRED' CHECK (verification_status IN (
        'SUPPORTED', 'PARTIALLY_SUPPORTED', 'CONTRADICTED', 'UNVERIFIED', 'REVIEW_REQUIRED'
      )),
      confidence numeric(5,4),
      evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
      verifier_note text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (reel_id, position)
    );

    CREATE INDEX IF NOT EXISTS lifeos_reel_claims_reel_idx
      ON lifeos_reel_claims (reel_id, position);

    CREATE TABLE IF NOT EXISTS lifeos_reel_audit (
      id bigserial PRIMARY KEY,
      reel_id uuid NOT NULL REFERENCES lifeos_reels(id) ON DELETE CASCADE,
      room_id text NOT NULL,
      actor text NOT NULL,
      action text NOT NULL,
      from_status text,
      to_status text,
      details jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS lifeos_reel_audit_reel_idx
      ON lifeos_reel_audit (reel_id, created_at DESC);

    ALTER TABLE lifeos_reels ADD COLUMN IF NOT EXISTS knowledge_item_id text;
    ALTER TABLE lifeos_reels ADD COLUMN IF NOT EXISTS published_at timestamptz;
    ALTER TABLE lifeos_reels ADD COLUMN IF NOT EXISTS publish_snapshot jsonb;

    ALTER TABLE lifeos_reels DROP CONSTRAINT IF EXISTS lifeos_reels_status_check;
    ALTER TABLE lifeos_reels ADD CONSTRAINT lifeos_reels_status_check CHECK (status IN (
      'UPLOADED', 'PROCESSING', 'EXTRACTED', 'CLASSIFIED', 'FACT_CHECK_PENDING',
      'REVIEW_READY', 'USER_REVIEWED', 'APPROVED_CANDIDATE', 'REJECTED',
      'SOURCE_ONLY', 'MORE_EVIDENCE', 'FAILED', 'DUPLICATE', 'SUPERSEDED', 'PUBLISHED'
    ));

    CREATE UNIQUE INDEX IF NOT EXISTS lifeos_reels_room_knowledge_idx
      ON lifeos_reels (room_id, knowledge_item_id)
      WHERE knowledge_item_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS lifeos_reel_jobs (
      id uuid PRIMARY KEY,
      reel_id uuid NOT NULL REFERENCES lifeos_reels(id) ON DELETE CASCADE,
      room_id text NOT NULL,
      status text NOT NULL CHECK (status IN ('queued', 'running', 'retry', 'succeeded', 'dead')),
      attempts integer NOT NULL DEFAULT 0,
      max_attempts integer NOT NULL DEFAULT 4,
      run_after timestamptz NOT NULL DEFAULT now(),
      locked_at timestamptz,
      locked_by text,
      last_error text,
      life_areas jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS lifeos_reel_jobs_claim_idx
      ON lifeos_reel_jobs (run_after, created_at)
      WHERE status IN ('queued', 'retry', 'running');

    CREATE INDEX IF NOT EXISTS lifeos_reel_jobs_reel_idx
      ON lifeos_reel_jobs (reel_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS lifeos_reel_jobs_room_created_idx
      ON lifeos_reel_jobs (room_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS lifeos_knowledge_documents (
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      knowledge_id text NOT NULL,
      title text NOT NULL,
      body text NOT NULL,
      topics jsonb NOT NULL DEFAULT '[]'::jsonb,
      source_updated_at text NOT NULL,
      search_vector tsvector NOT NULL,
      PRIMARY KEY (room_id, knowledge_id)
    );

    CREATE INDEX IF NOT EXISTS lifeos_knowledge_documents_search_idx
      ON lifeos_knowledge_documents USING gin (search_vector);

    ALTER TABLE lifeos_reel_jobs DROP CONSTRAINT IF EXISTS lifeos_reel_jobs_status_check;
    ALTER TABLE lifeos_reel_jobs ADD CONSTRAINT lifeos_reel_jobs_status_check
      CHECK (status IN ('queued', 'running', 'retry', 'succeeded', 'dead', 'budget_paused'));

    CREATE TABLE IF NOT EXISTS lifeos_ai_budget_periods (
      period_ym text PRIMARY KEY,
      limit_eur numeric(12,6) NOT NULL,
      spent_eur numeric(12,6) NOT NULL DEFAULT 0,
      reserved_eur numeric(12,6) NOT NULL DEFAULT 0,
      assumptions jsonb NOT NULL DEFAULT '{}'::jsonb,
      queue_resume text NOT NULL DEFAULT 'manual'
        CHECK (queue_resume IN ('manual', 'auto_next_month')),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS lifeos_ai_spend (
      id uuid PRIMARY KEY,
      period_ym text NOT NULL REFERENCES lifeos_ai_budget_periods(period_ym) ON DELETE CASCADE,
      room_id text NOT NULL,
      user_ref text,
      job_id uuid,
      reel_id uuid,
      step text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('background', 'interactive', 'enrichment')),
      provider text NOT NULL,
      model text NOT NULL,
      request_id text,
      status text NOT NULL CHECK (status IN ('reserved', 'settled', 'released', 'uncertain')),
      reserved_eur numeric(12,6) NOT NULL DEFAULT 0,
      settled_eur numeric(12,6) NOT NULL DEFAULT 0,
      cost_usd numeric(12,8),
      cost_source text NOT NULL DEFAULT 'estimate',
      price_version text NOT NULL,
      fx_usd_eur numeric(12,6) NOT NULL,
      fx_dated text NOT NULL,
      tax_factor numeric(8,4) NOT NULL,
      safety_factor numeric(8,4) NOT NULL,
      input_tokens integer,
      output_tokens integer,
      audio_ms integer,
      meta jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS lifeos_ai_spend_period_status_idx
      ON lifeos_ai_spend (period_ym, status);

    CREATE INDEX IF NOT EXISTS lifeos_ai_spend_room_created_idx
      ON lifeos_ai_spend (room_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS lifeos_knowledge_chunks (
      id uuid PRIMARY KEY,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      knowledge_id text NOT NULL,
      chunk_index integer NOT NULL,
      text text NOT NULL,
      source_kind text NOT NULL DEFAULT 'body',
      start_ms integer,
      end_ms integer,
      embedding_model text,
      embedding_version text,
      embedding jsonb,
      content_hash text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (room_id, knowledge_id, chunk_index)
    );

    CREATE INDEX IF NOT EXISTS lifeos_knowledge_chunks_room_knowledge_idx
      ON lifeos_knowledge_chunks (room_id, knowledge_id);

    CREATE TABLE IF NOT EXISTS lifeos_jo_settings (
      room_id text PRIMARY KEY REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      free_only boolean NOT NULL DEFAULT true,
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS lifeos_jo_turns (
      id uuid PRIMARY KEY,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      parent_id uuid UNIQUE REFERENCES lifeos_jo_turns(id) ON DELETE CASCADE,
      question text NOT NULL,
      answer text NOT NULL DEFAULT '',
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done')),
      route text NOT NULL DEFAULT 'sources' CHECK (route IN ('sources', 'free', 'subscription', 'paid')),
      model text,
      cost_eur numeric(12,6) NOT NULL DEFAULT 0,
      private boolean NOT NULL DEFAULT true,
      sources jsonb NOT NULL DEFAULT '[]'::jsonb,
      notice text,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE lifeos_jo_turns ADD COLUMN IF NOT EXISTS inherited boolean NOT NULL DEFAULT false;
    -- Turns from before there were several chats have none and stay together as one chat.
    ALTER TABLE lifeos_jo_turns ADD COLUMN IF NOT EXISTS chat_id uuid;
    ALTER TABLE lifeos_jo_settings ADD COLUMN IF NOT EXISTS subscription_private boolean NOT NULL DEFAULT false;
    ALTER TABLE lifeos_jo_settings ADD COLUMN IF NOT EXISTS claude_on boolean NOT NULL DEFAULT false;
    ALTER TABLE lifeos_jo_settings ADD COLUMN IF NOT EXISTS claude_private boolean NOT NULL DEFAULT false;
    ALTER TABLE lifeos_jo_turns DROP CONSTRAINT IF EXISTS lifeos_jo_turns_route_check;
    ALTER TABLE lifeos_jo_turns ADD CONSTRAINT lifeos_jo_turns_route_check CHECK (route IN ('sources', 'free', 'subscription', 'paid'));

    CREATE INDEX IF NOT EXISTS lifeos_jo_turns_room_created_idx
      ON lifeos_jo_turns (room_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS lifeos_agents (
      id uuid PRIMARY KEY,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      name text NOT NULL,
      client_id text,
      can_propose boolean NOT NULL DEFAULT true,
      allow_private boolean NOT NULL DEFAULT false,
      areas jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_used_at timestamptz
    );

    ALTER TABLE lifeos_agents ADD COLUMN IF NOT EXISTS can_delegate boolean NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS lifeos_agent_tokens (
      token_hash text PRIMARY KEY,
      agent_id uuid NOT NULL REFERENCES lifeos_agents(id) ON DELETE CASCADE,
      kind text NOT NULL CHECK (kind IN ('access', 'refresh')),
      expires_at timestamptz,
      used_at timestamptz
    );

    CREATE INDEX IF NOT EXISTS lifeos_agent_tokens_agent_idx ON lifeos_agent_tokens (agent_id);

    CREATE TABLE IF NOT EXISTS lifeos_agent_requests (
      secret_hash text PRIMARY KEY,
      user_code text NOT NULL UNIQUE,
      client_id text NOT NULL,
      client_name text NOT NULL,
      redirect_uri text NOT NULL,
      state text,
      code_challenge text NOT NULL,
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'issued')),
      agent_id uuid REFERENCES lifeos_agents(id) ON DELETE CASCADE,
      code_hash text UNIQUE,
      expires_at timestamptz NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lifeos_avenkin_agent_jobs (
      id uuid PRIMARY KEY,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      fingerprint text NOT NULL,
      target text NOT NULL CHECK (target IN ('opencode', 'hermes')),
      dispatch_state text NOT NULL CHECK (dispatch_state IN ('submitting', 'submitted', 'uncertain')),
      issue_id text,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (room_id, fingerprint)
    );
    CREATE INDEX IF NOT EXISTS lifeos_avenkin_agent_jobs_room_created_idx
      ON lifeos_avenkin_agent_jobs (room_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS lifeos_memory_proposals (
      id uuid PRIMARY KEY,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      agent_id uuid REFERENCES lifeos_agents(id) ON DELETE SET NULL,
      agent_name text NOT NULL,
      title text NOT NULL,
      content text NOT NULL,
      source text NOT NULL DEFAULT '',
      content_hash text NOT NULL,
      status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'rejected')),
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (room_id, content_hash)
    );
    ALTER TABLE lifeos_memory_proposals ADD COLUMN IF NOT EXISTS steps jsonb;

    ALTER TABLE lifeos_agents ADD COLUMN IF NOT EXISTS can_share boolean NOT NULL DEFAULT false;
    CREATE TABLE IF NOT EXISTS lifeos_swarm_notes (
      id uuid PRIMARY KEY,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      agent_id uuid REFERENCES lifeos_agents(id) ON DELETE SET NULL,
      agent_name text NOT NULL,
      project text NOT NULL,
      task text NOT NULL DEFAULT '',
      kind text NOT NULL CHECK (kind IN ('started', 'done', 'learned', 'blocked')),
      note text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS lifeos_swarm_notes_room_created_idx ON lifeos_swarm_notes (room_id, created_at DESC);

    -- A coding job belongs to the message that started it and goes with it.
    CREATE TABLE IF NOT EXISTS lifeos_jo_jobs (
      turn_id uuid PRIMARY KEY REFERENCES lifeos_jo_turns(id) ON DELETE CASCADE,
      room_id text NOT NULL REFERENCES lifeos_sync_rooms(room_id) ON DELETE CASCADE,
      state text NOT NULL DEFAULT 'queued',
      agent text,
      step text NOT NULL DEFAULT '',
      note text NOT NULL DEFAULT '',
      answer text NOT NULL DEFAULT '',
      files jsonb NOT NULL DEFAULT '[]'::jsonb,
      patch text,
      patch_hash text,
      base text,
      pr_url text,
      published_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS lifeos_jo_jobs_room_state_idx ON lifeos_jo_jobs (room_id, state);
  `).then(() => undefined).catch(error => {
    schemaPromise = null
    throw error
  })

  return schemaPromise
}

let syncSchemaPromise: Promise<void> | null = null

/** Pairing must remain available even if a separate Reel/Knowledge migration fails. */
export async function syncDatabaseQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  if (!syncSchemaPromise) {
    syncSchemaPromise = databasePool().query(`
      CREATE TABLE IF NOT EXISTS lifeos_sync_rooms (
        room_id text PRIMARY KEY,
        device_tokens text[] NOT NULL DEFAULT ARRAY[]::text[],
        pair_code text,
        pair_code_expires_at timestamptz,
        snapshot jsonb,
        created_at timestamptz NOT NULL,
        updated_at timestamptz NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS lifeos_sync_rooms_pair_code_idx
        ON lifeos_sync_rooms (pair_code) WHERE pair_code IS NOT NULL;
      CREATE INDEX IF NOT EXISTS lifeos_sync_rooms_updated_at_idx
        ON lifeos_sync_rooms (updated_at DESC);
    `).then(() => undefined).catch(error => {
      syncSchemaPromise = null
      throw error
    })
  }
  await syncSchemaPromise
  return databasePool().query<T>(text, values)
}

export async function databaseQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  await ensureDatabaseSchema()
  return databasePool().query<T>(text, values)
}

export type SqlQuery = <T extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: unknown[],
) => Promise<QueryResult<T>>

export async function databaseTransaction<T>(fn: (query: SqlQuery, client: PoolClient) => Promise<T>): Promise<T> {
  await ensureDatabaseSchema()
  const client = await databasePool().connect()
  const query: SqlQuery = (text, values = []) => client.query(text, values)
  try {
    await client.query('BEGIN')
    const result = await fn(query, client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

export async function probeDatabase(): Promise<{
  ok: boolean
  status: 'ok' | 'not_configured' | 'error'
  error?: string
}> {
  if (!databaseConfigured()) return { ok: false, status: 'not_configured' }
  try {
    await ensureDatabaseSchema()
    await databasePool().query('SELECT 1')
    return { ok: true, status: 'ok' }
  } catch (error) {
    return {
      ok: false,
      status: 'error',
      error: error instanceof Error ? error.message : 'PostgreSQL nicht erreichbar.',
    }
  }
}

export async function closeDatabase(): Promise<void> {
  if (!pool) return
  const current = pool
  pool = null
  schemaPromise = null
  syncSchemaPromise = null
  await current.end()
}
