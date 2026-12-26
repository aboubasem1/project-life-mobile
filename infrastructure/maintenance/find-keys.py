"""find-keys.py ARCHIVE KEYS: exit 0 only if no known key stands in the archive.

KEYS holds the key files of Hermes and Paperclip. Prints nothing about a match."""
import gzip, re, sys, tarfile

FILES = {".hermes/.env", ".hermes/lifeos-key"}
KNOWN_FORMS = re.compile(rb"sk-or-v1-[0-9a-f]{32}|sk-ant-[A-Za-z0-9_-]{24}|sk-proj-[A-Za-z0-9_-]{24}|-----BEGIN [A-Z ]*PRIVATE KEY")

keys, seen = set(), set()
with tarfile.open(sys.argv[2]) as tar:
    for member in tar:
        if not member.isfile():
            continue
        seen.add(member.name)
        data = tar.extractfile(member).read()
        # A raw binary key has no text form, every other secret is one long word.
        keys.add(data.strip())
        for line in data.splitlines():
            name, _, value = line.partition(b"=")
            if re.search(rb"KEY|TOKEN|SECRET|PASS", name.upper()):
                keys.add(value.strip().strip(b"\"'"))
        if member.name.endswith(".json"):
            keys.update(re.findall(rb'"([A-Za-z0-9._-]{32,})"', data))
if not FILES <= seen:
    sys.exit(2)
keys = {key for key in keys if len(key) >= 16}
if not keys:
    sys.exit(2)

with tarfile.open(sys.argv[1]) as tar:
    for member in tar:
        if not member.isfile():
            continue
        data = tar.extractfile(member).read()
        if member.name.endswith(".gz"):
            data = gzip.decompress(data)
        if KNOWN_FORMS.search(data) or any(key in data for key in keys):
            sys.exit(1)
