-- Used by "cleanup-preview" in server-action.sh. Counts what could be removed and removes nothing.
-- Prints counts only, never ids or content: the log is public.
-- A room is free to remove when it never got data, is older than 7 days, has one device and nothing else belongs to it.
BEGIN READ ONLY;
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
), room AS (
  SELECT r.created_at > now() - interval '7 days' AS young,
         cardinality(r.device_tokens) > 1 AS shared,
         EXISTS (SELECT 1 FROM used WHERE used.room_id = r.room_id) AS has_rows
  FROM lifeos_sync_rooms r WHERE r.snapshot IS NULL
)
SELECT 'ROOMS_EMPTY=' || count(*)
    || ' FREE_TO_REMOVE=' || count(*) FILTER (WHERE NOT young AND NOT shared AND NOT has_rows)
    || ' KEEP_YOUNG=' || count(*) FILTER (WHERE young)
    || ' KEEP_SEVERAL_DEVICES=' || count(*) FILTER (WHERE shared)
    || ' KEEP_HAS_DATA=' || count(*) FILTER (WHERE has_rows)
FROM room;
SELECT 'ROOMS_EMPTY_CREATED=' || to_char(created_at, 'YYYY-MM') || ' COUNT=' || count(*)
FROM lifeos_sync_rooms WHERE snapshot IS NULL GROUP BY to_char(created_at, 'YYYY-MM') ORDER BY 1;
WITH upload AS (
  SELECT o.size_bytes,
         EXISTS (SELECT 1 FROM lifeos_reels x WHERE x.object_id = o.id)
           OR EXISTS (SELECT 1 FROM lifeos_sync_rooms r WHERE r.room_id = o.room_id
                AND (strpos(r.snapshot::text, o.id::text) > 0 OR strpos(r.snapshot::text, o.storage_key) > 0)) AS linked
  FROM lifeos_objects o WHERE o.status = 'pending' AND o.created_at < now() - interval '1 day'
)
SELECT 'UPLOADS_NOT_FINISHED=' || count(*)
    || ' FREE_TO_REMOVE=' || count(*) FILTER (WHERE NOT linked)
    || ' KEEP_LINKED=' || count(*) FILTER (WHERE linked)
    || ' ANNOUNCED_MB=' || coalesce(sum(size_bytes) FILTER (WHERE NOT linked), 0)::bigint / 1048576
FROM upload;
-- Anything but 0 means a new table belongs to rooms and is missing in the list above.
SELECT 'TABLES_NOT_CHECKED=' || count(*) FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'room_id' AND table_name NOT IN (
  'lifeos_sync_rooms', 'lifeos_objects', 'lifeos_reels', 'lifeos_reel_audit', 'lifeos_reel_jobs',
  'lifeos_knowledge_documents', 'lifeos_knowledge_chunks', 'lifeos_ai_spend', 'lifeos_jo_settings', 'lifeos_jo_turns',
  'lifeos_jo_jobs', 'lifeos_agents', 'lifeos_avenkin_agent_jobs', 'lifeos_memory_proposals', 'lifeos_swarm_notes');
ROLLBACK;
