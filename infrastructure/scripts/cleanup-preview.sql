-- Used by "cleanup-preview" in server-action.sh, after cleanup-candidates.sql. Removes nothing.
-- Prints counts only, never ids or content: the log is public.
SET TRANSACTION READ ONLY;
SELECT 'ROOMS_EMPTY=' || count(*)
    || ' FREE_TO_REMOVE=' || count(*) FILTER (WHERE NOT young AND NOT shared AND NOT has_rows)
    || ' KEEP_YOUNG=' || count(*) FILTER (WHERE young)
    || ' KEEP_SEVERAL_DEVICES=' || count(*) FILTER (WHERE shared)
    || ' KEEP_HAS_DATA=' || count(*) FILTER (WHERE has_rows)
FROM empty_room;
SELECT 'ROOMS_EMPTY_CREATED=' || to_char(created_at, 'YYYY-MM') || ' COUNT=' || count(*)
FROM empty_room GROUP BY to_char(created_at, 'YYYY-MM') ORDER BY 1;
SELECT 'UPLOADS_NOT_FINISHED=' || count(*)
    || ' FREE_TO_REMOVE=' || count(*) FILTER (WHERE NOT linked)
    || ' KEEP_LINKED=' || count(*) FILTER (WHERE linked)
    || ' ANNOUNCED_MB=' || coalesce(sum(size_bytes) FILTER (WHERE NOT linked), 0)::bigint / 1048576
FROM open_upload;
-- Must be 0, otherwise add the new table to the list in cleanup-candidates.sql.
SELECT 'TABLES_NOT_CHECKED=' || count(*) FROM unknown_table;
ROLLBACK;
