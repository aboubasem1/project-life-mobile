import importlib.util
import pathlib
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("infra_snapshot", pathlib.Path(__file__).with_name("infra-snapshot.py"))
snapshot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(snapshot)


class InfrastructureTests(unittest.TestCase):
    def test_docker_projection_and_units(self):
        with patch.object(snapshot, "docker_rows", side_effect=[
            [{"Names": "api", "State": "running", "Status": "Up (healthy)", "Command": "secret", "Ports": "secret"},
             {"Names": "stopped", "State": "exited", "Status": "Exited"}],
            [{"Name": "api", "CPUPerc": "125.25%", "MemUsage": "100MiB / 4GiB"}],
        ]):
            rows = snapshot.docker_metrics()
        self.assertEqual(rows[0], {"name": "api", "state": "running", "health": "healthy", "cpuPct": 125.25, "ramBytes": 104857600})
        self.assertIsNone(rows[1]["ramBytes"])
        self.assertNotIn("secret", str(rows))

    def test_degraded_docker(self):
        with patch.object(snapshot, "host_metrics", return_value={"cpuPct": 10}), patch.object(snapshot, "docker_metrics", side_effect=OSError):
            result = snapshot.collect("/")
        self.assertFalse(result["dockerAvailable"])
        self.assertEqual(result["containers"], [])
        self.assertEqual(result["host"]["cpuPct"], 10)

    def test_real_host_metrics(self):
        host = snapshot.host_metrics("/")
        self.assertGreater(host["cpuCores"], 0)
        self.assertGreater(host["ramTotal"], 0)
        self.assertGreater(host["diskTotal"], 0)


if __name__ == "__main__":
    unittest.main()
