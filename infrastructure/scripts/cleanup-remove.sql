-- Used once by "cleanup-remove" in server-action.sh, after cleanup-candidates.sql and after a backup.
-- The owner approved exactly 32 rooms on 2027-01-02. Any other number stops it and nothing changes.
-- Unfinished uploads stay: a file was found in the storage for at least one of them.
DO $$
DECLARE removed bigint; rooms_before bigint; rooms_after bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM unknown_table) THEN RAISE EXCEPTION 'a table is not checked'; END IF;
  IF (SELECT count(*) FROM empty_room WHERE NOT young AND NOT shared AND NOT has_rows) <> 32 THEN
    RAISE EXCEPTION 'number of rooms differs from the approved one';
  END IF;
  SELECT count(*) INTO rooms_before FROM lifeos_sync_rooms;
  DELETE FROM lifeos_sync_rooms r USING empty_room e
    WHERE r.room_id = e.room_id AND NOT e.young AND NOT e.shared AND NOT e.has_rows AND r.snapshot IS NULL;
  GET DIAGNOSTICS removed = ROW_COUNT;
  IF removed <> 32 THEN RAISE EXCEPTION 'unexpected number of removed rooms'; END IF;
  SELECT count(*) INTO rooms_after FROM lifeos_sync_rooms;
  IF rooms_before - rooms_after <> 32 THEN RAISE EXCEPTION 'unexpected number of rooms left'; END IF;
END $$;
COMMIT;
SELECT 'REMOVED_ROOMS=32 ROOMS_LEFT=' || count(*) FROM lifeos_sync_rooms;
