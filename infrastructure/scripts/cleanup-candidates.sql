-- What may be removed. Shared by cleanup-preview.sql and cleanup-remove.sql, runs inside their transaction.
-- A room is free to remove when it never got data, is older than 7 days, has one device and nothing else belongs to it.
CREATE TEMP TABLE empty_room ON COMMIT DROP AS
WITH used(room_id) AS (
  SELECT room_id FROM lifeos_objects
  UNION SELECT room_id FROM lifeos_reels
  UNION SELECT room_id FROM lifeos_reel_audit
  UNION SELECT room_id FROM lifeos_reel_jobs
  UNION SELECT room_id FROM lifeos_knowledge_documents
  UNION SELECT room_id FROM lifeos_knowledge_chunks
  UNION SELECT room_id FROM lifeos_ai_spend
  UNION SELECT room_id FROM lifeos_jo_settings
  UNION SELECT room_id FROM lifeos_jo_turns
  UNION SELECT room_id FROM lifeos_jo_jobs
  UNION SELECT room_id FROM lifeos_agents
  UNION SELECT room_id FROM lifeos_avenkin_agent_jobs
  UNION SELECT room_id FROM lifeos_memory_proposals
  UNION SELECT room_id FROM lifeos_swarm_notes
)
SELECT r.room_id, r.created_at,
       r.created_at > now() - interval '7 days' AS young,
       cardinality(r.device_tokens) > 1 AS shared,
       EXISTS (SELECT 1 FROM used WHERE used.room_id = r.room_id) AS has_rows
FROM lifeos_sync_rooms r WHERE r.snapshot IS NULL;
CREATE TEMP TABLE open_upload ON COMMIT DROP AS
SELECT o.id, o.storage_key, o.size_bytes,
       EXISTS (SELECT 1 FROM lifeos_reels x WHERE x.object_id = o.id)
         OR EXISTS (SELECT 1 FROM lifeos_sync_rooms r WHERE r.room_id = o.room_id
              AND (strpos(r.snapshot::text, o.id::text) > 0 OR strpos(r.snapshot::text, o.storage_key) > 0)) AS linked
FROM lifeos_objects o WHERE o.status = 'pending' AND o.created_at < now() - interval '1 day';
-- Tables that belong to rooms and are missing in the list above.
CREATE TEMP TABLE unknown_table ON COMMIT DROP AS
SELECT table_name FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'room_id' AND table_name NOT IN (
  'lifeos_sync_rooms', 'lifeos_objects', 'lifeos_reels', 'lifeos_reel_audit', 'lifeos_reel_jobs',
  'lifeos_knowledge_documents', 'lifeos_knowledge_chunks', 'lifeos_ai_spend', 'lifeos_jo_settings', 'lifeos_jo_turns',
  'lifeos_jo_jobs', 'lifeos_agents', 'lifeos_avenkin_agent_jobs', 'lifeos_memory_proposals', 'lifeos_swarm_notes');
