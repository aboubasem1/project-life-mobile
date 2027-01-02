-- Used by "status" in server-action.sh. Reads sizes and counts, never content or ids. The log is public.
BEGIN READ ONLY;
SELECT 'DATABASE_MB=' || pg_database_size(current_database()) / 1048576;
SELECT 'SYNC_FILL=' || coalesce(round(max(length(snapshot::text)) / 14000.0), 0) || '%' FROM lifeos_sync_rooms;
SELECT 'ROOMS_TOTAL=' || count(*)
    || ' NEVER_SYNCED=' || count(*) FILTER (WHERE snapshot IS NULL)
    || ' USED_LAST_30_DAYS=' || count(*) FILTER (WHERE updated_at > now() - interval '30 days')
  FROM lifeos_sync_rooms;
-- Attachments still inside an entry. The API moves them to the file storage at the next sync.
SELECT 'FILES_IN_ENTRIES=' || count(*)
  FROM lifeos_sync_rooms, jsonb_path_query(snapshot, '$.lifeOs.captures[*] ? (@.fileDataUrl starts with "data:")') AS capture
  WHERE capture->>'fileStorageKey' IS NULL;
SELECT 'FILES=' || count(*) || ' FILES_MB=' || coalesce(sum(size_bytes), 0)::bigint / 1048576
    || ' UPLOADS_NOT_FINISHED=' || count(*) FILTER (WHERE status = 'pending' AND created_at < now() - interval '1 day')
  FROM lifeos_objects;
ROLLBACK;
