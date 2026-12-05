import os
import stat
import tempfile
import unittest
from pathlib import Path

from ponte_local import config


class ConfigTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["PONTE_HOME"] = self.tmp.name

    def tearDown(self):
        os.environ.pop("PONTE_HOME", None)
        self.tmp.cleanup()

    def test_modos_ida_e_volta(self):
        base = config.normalize({"server": "https://x", "token": "t"})
        esperado = {
            "off": (False, False, False),
            "supervised": (True, False, False),
            "auto": (True, True, False),
            "god": (True, False, True),
        }
        for modo, flags in esperado.items():
            cfg = config.apply_mode(base, modo)
            self.assertEqual((cfg["run"], cfg["auto"], cfg["godMode"]), flags)
            self.assertEqual(config.mode_from_config(cfg), modo)
        with self.assertRaises(ValueError):
            config.apply_mode(base, "invalido")

    def test_token_em_branco_nao_apaga(self):
        atual = config.normalize({"server": "https://x", "token": "segredo"})
        self.assertEqual(config.merge_config(atual, {"token": ""})["token"], "segredo")
        self.assertEqual(config.merge_config(atual, {})["token"], "segredo")
        self.assertEqual(config.merge_config(atual, {"token": "novo"})["token"], "novo")
        self.assertNotEqual(config.merge_config(atual, {"home": ""})["home"], "")

    def test_config_0600(self):
        config.write_config({"server": "https://relay", "token": "abc", "run": True})
        arquivo = config.config_file()
        self.assertEqual(stat.S_IMODE(arquivo.stat().st_mode), 0o600)
        self.assertEqual(config.read_config()["token"], "abc")

    def test_versoes(self):
        self.assertEqual(config.agent_version('const VERSION = "1.20.3";'), "1.20.3")
        self.assertIsNone(config.agent_version("nada"))
        self.assertEqual(config.compare_versions("1.20.4", "1.20.3"), 1)
        self.assertEqual(config.compare_versions("1.9.9", "1.10.0"), -1)
        self.assertEqual(config.compare_versions("2.0.0", "2.0"), 0)

    def test_sync_bundled_agent_sem_downgrade(self):
        local = config.local_agent_path()
        local.write_text('const VERSION = "1.0.0";', encoding="utf-8")
        r = config.sync_bundled_agent()
        self.assertTrue(r["updated"])
        self.assertEqual(config.read_agent_version(local), config.read_agent_version(config.bundled_agent_path()))
        local.write_text('const VERSION = "99.0.0";', encoding="utf-8")
        self.assertFalse(config.sync_bundled_agent()["updated"])
        self.assertEqual(config.read_agent_version(local), "99.0.0")

    def test_token(self):
        a, b = config.generate_token(32), config.generate_token(32)
        self.assertGreaterEqual(len(a), 24)
        self.assertNotEqual(a, b)


if __name__ == "__main__":
    unittest.main()
