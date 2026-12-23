#!/usr/bin/env bash
# seal-recovery.sh lifeos|paperclip INPUT PUBLIC_RECIPIENT_FILE NEW_ARCHIVE.age
# Local preparation only. Use a recipient verified independently on another device.
set -euo pipefail
umask 077
[[ $# == 4 && $4 == *.age && ! -e $4 && ! -L $4 ]] || exit 2
[[ -f $3 && ! -L $3 && ! -L $2 ]] || exit 2
recipient=$(cat < "$3")
[[ "$recipient" =~ ^age1[a-z0-9]{58}$ ]] || exit 2
command -v age >/dev/null
out=$(mktemp -d -- "$(dirname -- "$4")/.seal.XXXXXXXX")
trap 'rm -rf -- "$out"' EXIT
case "$1" in
  lifeos)
    [[ -s $2 && -f $2 && $(head -c 5 < "$2") == PGDMP ]] || exit 2
    pg_restore --list < "$2" >/dev/null
    age -r "$recipient" < "$2" > "$out/blob"
    ;;
  paperclip)
    [[ -d $2 ]] || exit 2
    (
      cd -- "$2"
      files=(db-owner image db.tar.gz deployment.tar.gz files.tar.gz)
      for f in SHA256SUMS "${files[@]}"; do
        [[ -s "$f" && -f "$f" && ! -L "$f" ]] || exit 2
      done
      verify() { sha256sum "${files[@]}" | cmp -s SHA256SUMS -; }
      verify
      tar -cf - SHA256SUMS "${files[@]}"
      verify
    ) | age -r "$recipient" > "$out/blob"
    ;;
  *) exit 2 ;;
esac
# Atomic no-replace on the same filesystem, including if another writer raced us.
[[ -s $out/blob ]]
ln -T -- "$out/blob" "$4"
echo 'SEALED=local_only'
