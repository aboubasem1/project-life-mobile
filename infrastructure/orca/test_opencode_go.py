import copy
import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('go', pathlib.Path(__file__).with_name('install-opencode-go.py'))
go = importlib.util.module_from_spec(spec)
spec.loader.exec_module(go)

class GoTest(unittest.TestCase):
    def setUp(self):
        self.config = {'model': 'venice/flash', 'permissions': [{'action': '*', 'effect': 'ask'}], 'providers': {'venice': {'existing': True}}}
        self.catalog = {'data': [{'id': go.MODEL, 'go': {'training': False, 'zdr': True}}]}

    def test_existing_default_permissions_and_venice_are_unchanged(self):
        config = go.patched_config(copy.deepcopy(self.config), self.catalog)
        self.assertEqual(config['model'], self.config['model'])
        self.assertEqual(config['permissions'], self.config['permissions'])
        self.assertEqual(config['providers']['venice'], self.config['providers']['venice'])
        p = config['providers'][go.PROVIDER]
        self.assertEqual(p['settings']['baseURL'], go.BASE)
        self.assertEqual(p['headers']['x-opencode-session'], go.SESSION)
        self.assertEqual(go.patched_config(copy.deepcopy(config), self.catalog), config)

    def test_rejects_missing_or_unsafe_model_and_unmanaged_config(self):
        for metadata in ({}, {'training': True, 'zdr': True}, {'training': False, 'zdr': False}):
            with self.assertRaises(ValueError):
                go.patched_config(copy.deepcopy(self.config), {'data': [{'id': go.MODEL, 'go': metadata}]})
        with self.assertRaises(ValueError):
            go.patched_config({}, self.catalog)

    def test_wrapper_is_idempotent_and_preserves_existing_rules(self):
        original = '#!/bin/bash\n# approval rules\n' + go.EXEC + '\n'
        changed = go.patched_wrapper(original)
        self.assertIn('# approval rules', changed)
        self.assertEqual(go.patched_wrapper(changed), changed)
        self.assertIn('LIFEOS_GO_SESSION', changed)
        with self.assertRaises(ValueError):
            go.patched_wrapper('#!/bin/bash\nexit 0')

if __name__ == '__main__': unittest.main()
