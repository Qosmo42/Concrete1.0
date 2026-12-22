import unittest
from unittest.mock import Mock, patch

from bolidiff.prediction import openai_booking


class PredictionTests(unittest.TestCase):
    def test_offline_prediction(self):
        client = Mock()
        response = client.post.return_value
        response.status_code = 200
        choice = {"finish_reason": "stop", "message": {"content": '{"day":16}'}}
        response.json.return_value = {"choices": [choice]}
        with patch.dict("sys.modules", {"requests": client}):
            predict = openai_booking("test", "example")
            self.assertEqual(predict("the 16th"), {"day": 16})
            self.assertFalse(client.post.call_args.kwargs["json"]["store"])
            self.assertFalse(client.post.call_args.kwargs["allow_redirects"])
            choice["message"]["refusal"] = "refused"
            with self.assertRaises(ValueError):
                predict("the 16th")
            response.status_code = 429
            with self.assertRaisesRegex(ValueError, "429"):
                predict("the 16th")

    def test_no_key(self):
        with self.assertRaises(ValueError):
            openai_booking("test", "")
