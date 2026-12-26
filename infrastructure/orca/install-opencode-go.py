#!/usr/bin/env python3
"""Extend the existing root-managed Orca OpenCode configuration, without replacing it."""
import fcntl
import json
import os
import pathlib
import pwd
import stat
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

CATALOG = 'https://opencode.ai/inference/go/v1/models'
BASE = 'https://opencode.ai/inference/go/openai/v1'
MODEL = 'glm-5.3-flash'
PROVIDER = 'lifeos-go'
CONFIG = pathlib.Path('/etc/opencode/opencode.json')
WRAPPER = pathlib.Path('/opt/lifeos-orca-opencode/opencode')
KEY = pathlib.Path('/etc/opencode/lifeos-go.key')
MARKER = '# LifeOS Go session (one per OpenCode process)'
EXEC = 'exec /opt/lifeos-orca-opencode/program "${args[@]}"'
SESSION = '{env:LIFEOS_GO_SESSION}'


def patched_config(config, catalog):
    row = next((r for r in catalog.get('data', []) if r.get('id') == MODEL), None)
    if not row or row.get('go', {}).get('training') is not False or row.get('go', {}).get('zdr') is not True:
        raise ValueError('Selected Go model unavailable or privacy metadata not approved')
    # The existing root-owned rules are mandatory; never initialize an empty config.
    if not isinstance(config.get('permissions'), list) or not config['permissions'] or 'venice' not in config.get('providers', {}):
        raise ValueError('Existing protected OpenCode configuration not found')
    config['providers'][PROVIDER] = {
        'name': 'OpenCode Go (Abo)',
        'package': '@opencode/ai/providers/openai-compatible',
        'settings': {'baseURL': BASE, 'apiKey': '{file:' + str(KEY) + '}'},
        'headers': {'x-opencode-session': SESSION},
        'models': {MODEL: {'name': 'GLM 5.3 Flash (Go)', 'capabilities': {'tools': True, 'input': ['text'], 'output': ['text']},
                          'limit': {'context': 128000, 'output': 8192}}},
    }
    # Keep Venice and the current default. Switch explicitly with /models.
    return config


def patched_wrapper(wrapper):
    line = MARKER + '\nexport LIFEOS_GO_SESSION="ses_$(cat /proc/sys/kernel/random/uuid)"\n'
    if wrapper.count(EXEC) != 1:
        raise ValueError('Unexpected managed OpenCode wrapper')
    if MARKER in wrapper:
        if line not in wrapper:
            raise ValueError('Unknown Go session configuration')
        return wrapper
    return wrapper.replace(EXEC, line + EXEC)


def snapshot(path, optional=False):
    try:
        meta = path.lstat()
    except FileNotFoundError:
        if optional:
            return None
        raise
    if not stat.S_ISREG(meta.st_mode) or meta.st_uid != 0 or meta.st_mode & 0o022:
        raise ValueError('Expected root-owned regular file without group/other write rights')
    return path.read_bytes(), stat.S_IMODE(meta.st_mode), meta.st_uid, meta.st_gid


def atomic_write(path, data, mode, uid, gid):
    fd, tmp = tempfile.mkstemp(prefix='.lifeos-go-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
            os.fchown(stream.fileno(), uid, gid)
            os.fchmod(stream.fileno(), mode)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def catalog_for(key):
    request = urllib.request.Request(CATALOG, headers={'Authorization': 'Bearer ' + key, 'Accept': 'application/json', 'User-Agent': 'LifeOS-OpenCode-Go/1.0'})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)


def main():
    if os.geteuid() != 0 or len(sys.argv) != 2:
        raise ValueError('Run as root, pass protected key file')
    source = pathlib.Path(sys.argv[1])
    key = source.read_text().strip()
    if not key.startswith('oc_sk_') or len(key) > 1024 or any(ch.isspace() for ch in key):
        raise ValueError('Invalid or missing Go key')
    account = pwd.getpwnam('lifeos-orca')
    with open('/run/lock/lifeos-opencode-go.lock', 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        originals = {CONFIG: snapshot(CONFIG), WRAPPER: snapshot(WRAPPER), KEY: snapshot(KEY, optional=True)}
        # Authenticated model catalog is a read-only preflight, not a model call.
        catalog = catalog_for(key)
        config = patched_config(json.loads(originals[CONFIG][0]), catalog)
        wrapper = patched_wrapper(originals[WRAPPER][0].decode())
        changed = []
        try:
            for path, data, metadata in [(KEY, key.encode() + b'\n', (0o640, 0, account.pw_gid)),
                    (CONFIG, (json.dumps(config, indent=2) + '\n').encode(), originals[CONFIG][1:]),
                    (WRAPPER, wrapper.encode(), originals[WRAPPER][1:])]:
                atomic_write(path, data, *metadata)
                changed.append(path)
            subprocess.run(['bash', '-n', str(WRAPPER)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            # Run the same managed executable as Orca, never model inference or shell tools.
            result = subprocess.run(['runuser', '-u', account.pw_name, '--', 'env', 'HOME=' + account.pw_dir,
                'PATH=/usr/local/bin:/usr/bin:/bin', str(WRAPPER), 'models', '--standalone'], cwd=account.pw_dir,
                capture_output=True, timeout=35, check=True, text=True)
            if PROVIDER + '/' + MODEL not in result.stdout.split():
                raise ValueError('Go model missing from managed OpenCode catalog')
            print('OPENCODE_GO=available_in_managed_catalog')
        except BaseException:
            for path in reversed(changed):
                old = originals[path]
                if old is None:
                    path.unlink(missing_ok=True)
                else:
                    atomic_write(path, *old)
            raise
    print('OPENCODE_GO_CONFIG=installed; inference_not_tested')


def verify():
    """One bounded, synthetic inference using the actual managed executable."""
    if os.geteuid() != 0:
        raise ValueError('Run as root')
    account = pwd.getpwnam('lifeos-orca')
    snapshot(CONFIG)
    snapshot(WRAPPER)
    snapshot(KEY)
    with tempfile.TemporaryDirectory(prefix='lifeos-go-smoke-') as work:
        os.chown(work, account.pw_uid, account.pw_gid)
        result = subprocess.run(['runuser', '-u', account.pw_name, '--', 'env',
            'HOME=' + account.pw_dir, 'PATH=/usr/local/bin:/usr/bin:/bin',
            str(WRAPPER), 'run', '--standalone', '--format', 'json',
            '--model', PROVIDER + '/' + MODEL,
            'Reply exactly GO_OK. Do not call tools.'],
            cwd=work, capture_output=True, timeout=100, check=True, text=True)
        texts = []
        for line in result.stdout.splitlines():
            try:
                event = json.loads(line)
            except ValueError:
                continue
            kind = event.get('type', '')
            if 'tool' in kind:
                raise ValueError('Unexpected tool call in smoke test')
            if 'text' in kind:
                text = (event.get('part') or {}).get('text') or event.get('text')
                if isinstance(text, str):
                    texts.append(text)
        if 'GO_OK' not in ''.join(texts):
            raise ValueError('Unexpected or missing model response')
    print('OPENCODE_GO_SMOKE=passed')


if __name__ == '__main__':
    try:
        if sys.argv[1:] == ['--verify']:
            verify()
        else:
            main()
    except urllib.error.HTTPError as error:
        print('OPENCODE_GO=failed_http_' + str(error.code), file=sys.stderr)
        media = error.headers.get('Content-Type', '').lower()
        body = error.read(8192).decode('utf-8', 'replace').lower()
        # Log only fixed categories. Never print the error body, headers, keys or account details.
        if error.headers.get('cf-mitigated', '').lower() == 'challenge' or 'just a moment' in body or 'cloudflare' in body:
            category = 'edge_security'
        elif 'json' in media:
            if 'permission' in body or 'scope' in body or 'models' in body and 'read' in body:
                category = 'api_permission'
            elif 'invalid' in body and ('key' in body or 'token' in body):
                category = 'api_credential'
            elif 'subscription' in body or 'allowance' in body:
                category = 'api_subscription'
            else:
                category = 'api_other'
        elif 'html' in media:
            category = 'html_denial'
        else:
            category = 'unknown_denial'
        print('OPENCODE_GO_ERROR_CATEGORY=' + category, file=sys.stderr)
        sys.exit(1)
    except Exception as error:
        # Public workflow logs must not contain exception bodies, tokens or model text.
        print('OPENCODE_GO=failed_' + type(error).__name__, file=sys.stderr)
        sys.exit(1)
