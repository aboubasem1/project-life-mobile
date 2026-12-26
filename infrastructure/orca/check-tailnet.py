"""Open Orca the way a phone does: through the tailnet, with certificate check and WebSocket."""
import base64, os, ssl, subprocess, sys, threading

host = sys.argv[1]
# Paperclip's device is a second member of the same tailnet, so this is a real remote path.
pipe = subprocess.Popen(["docker", "exec", "-i", "lifeos-paperclip-tailnet", "tailscale", "nc", host, "443"],
                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
threading.Timer(45, pipe.kill).start()
incoming, outgoing = ssl.MemoryBIO(), ssl.MemoryBIO()
tls = ssl.create_default_context().wrap_bio(incoming, outgoing, server_hostname=host)


def step(action):
    while True:
        try:
            result = action()
            pipe.stdin.write(outgoing.read()); pipe.stdin.flush()
            return result
        except ssl.SSLWantReadError:
            pipe.stdin.write(outgoing.read()); pipe.stdin.flush()
            data = os.read(pipe.stdout.fileno(), 65536)
            if not data:
                raise SystemExit("TAILNET_CHECK=connection_closed")
            incoming.write(data)


try:
    step(tls.do_handshake)
    key = base64.b64encode(os.urandom(16)).decode()
    step(lambda: tls.write((f"GET / HTTP/1.1\r\nHost: {host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n"
                            f"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {key}\r\n\r\n").encode()))
    status = step(lambda: tls.read(4096)).split(b"\r\n")[0].decode()
    print("TAILNET_CHECK=" + ("ok" if " 101" in status else "unexpected"), status)
except ssl.SSLCertVerificationError:
    print("TAILNET_CHECK=bad_certificate")
except (OSError, ssl.SSLError) as problem:
    print("TAILNET_CHECK=failed", type(problem).__name__)
finally:
    pipe.kill()
sys.stdout.flush()
os._exit(0)
