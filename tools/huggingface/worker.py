"""Private, offline Whisper inference. The LifeOS API remains the only public entrypoint."""
import json
import re
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BYTES = 25 * 1024 * 1024
MAX_SECONDS = 300
RATE = 16000
SLOT = threading.BoundedSemaphore(1)


class AudioLimit(Exception):
    pass


def decode_audio(data):
    # Bound decoded PCM as well as compressed input; disallow remote references.
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-nostdin", "-protocol_whitelist", "pipe",
         "-i", "pipe:0", "-vn", "-t", str(MAX_SECONDS + 1),
         "-ac", "1", "-ar", str(RATE), "-f", "s16le", "pipe:1"],
        input=data, capture_output=True, timeout=30, check=True,
    )
    if len(result.stdout) > MAX_SECONDS * RATE * 2:
        raise AudioLimit()
    import numpy as np
    return np.frombuffer(result.stdout, dtype="<i2").astype(np.float32) / 32768


def transcribe(model, data, language=None):
    audio = decode_audio(data)
    if not len(audio):
        return {"text": "", "segments": []}
    segments, info = model.transcribe(audio, language=language, beam_size=1, vad_filter=True)
    rows = [{"start": s.start, "end": s.end, "text": s.text.strip()} for s in segments if s.text.strip()]
    return {"text": " ".join(s["text"] for s in rows), "segments": rows,
            "language": info.language, "duration": info.duration}


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *_):
        # Do not log request content, language, IP addresses, or transcripts.
        pass

    def send_json(self, status, payload):
        encoded = json.dumps(payload, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Connection", "close")
        if status == 429:
            self.send_header("Retry-After", "15")
        self.end_headers()
        self.wfile.write(encoded)
        self.close_connection = True

    def do_GET(self):
        self.send_json(200 if self.path == "/health" else 404,
                       {"ok": self.path == "/health"})

    def do_POST(self):
        if self.path != "/transcribe":
            self.send_json(404, {"error": "not_found"})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            size = 0
        if not 32 <= size <= MAX_BYTES:
            self.send_json(413 if size > MAX_BYTES else 400, {"error": "invalid_size"})
            return
        language = self.headers.get("X-Language") or None
        if language and not re.fullmatch(r"[a-z]{2,3}", language):
            self.send_json(400, {"error": "invalid_language"})
            return
        if not SLOT.acquire(blocking=False):
            self.send_json(429, {"error": "busy"})
            return
        try:
            data = self.rfile.read(size)
            if len(data) != size:
                self.send_json(400, {"error": "incomplete_audio"})
                return
            result = transcribe(self.server.model, data, language)
            self.send_json(200 if result["text"] else 422, result)
        except AudioLimit:
            self.send_json(413, {"error": "audio_too_long"})
        except (ValueError, subprocess.CalledProcessError):
            self.send_json(422, {"error": "invalid_audio"})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        except Exception:
            self.send_json(503, {"error": "inference_failed"})
        finally:
            SLOT.release()


def main():
    from faster_whisper import WhisperModel
    model = WhisperModel("/opt/model", device="cpu", compute_type="int8",
                         cpu_threads=2, num_workers=1, local_files_only=True)
    server = ThreadingHTTPServer(("0.0.0.0", 8765), Handler)
    server.model = model
    server.serve_forever()


if __name__ == "__main__":
    main()
