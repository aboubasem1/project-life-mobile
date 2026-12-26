import json
import threading
import unittest
from unittest.mock import patch
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import worker


class WorkerTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), worker.Handler)
        self.server.model = object()
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, method, path, body=None, headers=None):
        conn = HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        try:
            conn.request(method, path, body=body, headers=headers or {})
            response = conn.getresponse()
            return response.status, json.loads(response.read())
        finally:
            conn.close()

    def test_health(self):
        self.assertEqual(self.request("GET", "/health"), (200, {"ok": True}))

    def test_transcribe(self):
        output = {"text": "Hallo", "segments": [{"start": 0, "end": 1, "text": "Hallo"}]}
        with patch.object(worker, "transcribe", return_value=output) as mock:
            self.assertEqual(self.request("POST", "/transcribe", b"a"*64, {"X-Language": "de"}), (200, output))
            mock.assert_called_once_with(self.server.model, b"a"*64, "de")

    def test_busy_and_invalid_inputs(self):
        self.assertEqual(self.request("POST", "/transcribe", b"a")[0], 400)
        self.assertEqual(self.request("POST", "/transcribe", b"a"*64, {"X-Language": "invalid"} )[0], 400)
        worker.SLOT.acquire()
        try:
            self.assertEqual(self.request("POST", "/transcribe", b"a"*64)[0], 429)
        finally:
            worker.SLOT.release()

    def test_audio_length_and_no_speech(self):
        with patch.object(worker, "transcribe", side_effect=worker.AudioLimit):
            self.assertEqual(self.request("POST", "/transcribe", b"a"*64)[0], 413)
        with patch.object(worker, "transcribe", return_value={"text": "", "segments": []}):
            self.assertEqual(self.request("POST", "/transcribe", b"a"*64)[0], 422)


if __name__ == "__main__":
    unittest.main()
