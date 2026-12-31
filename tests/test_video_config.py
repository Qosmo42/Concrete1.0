import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from media_api.config import load_env_file, load_provider

class VideoConfigTests(unittest.TestCase):
    def test_env_file_parses_without_executing_and_preserves_environment(self):
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ, {'LIVING_POEM_VIDEO_API_KEY': 'existing'}, clear=True):
            path = Path(d) / '.env'
            path.write_text('LIVING_POEM_VIDEO_API_KEY=ignored\nLIVING_POEM_VIDEO_BASE_URL=https://example.com/v1\n')
            load_env_file(path)
            self.assertEqual(os.environ['LIVING_POEM_VIDEO_API_KEY'], 'existing')
            self.assertEqual(os.environ['LIVING_POEM_VIDEO_BASE_URL'], 'https://example.com/v1')

    def test_provider_uses_configured_env_names(self):
        with patch.dict(os.environ, {'LIVING_POEM_VIDEO_BASE_URL': 'https://example.com/v1'}, clear=True):
            provider = load_provider(ROOT / 'providers.example.json')
            self.assertEqual(provider['base_url'], 'https://example.com/v1')
            self.assertEqual(provider['api_key_env'], 'LIVING_POEM_VIDEO_API_KEY')
            self.assertEqual(provider['video']['request_format'], 'prompt-images')

if __name__ == '__main__':
    unittest.main()
