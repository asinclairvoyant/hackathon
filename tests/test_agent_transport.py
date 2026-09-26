import json
import os
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from agent_transport import is_retryable_transport_error, run_with_transport_recovery


class TransportRecoveryTests(unittest.TestCase):
    def test_wrapped_proxy_reset_recovers_same_thread_without_replaying_task(self):
        error = RuntimeError(json.dumps({'error': {'code': 'proxy_error',
            'type': 'invalid_request_error', 'message': 'Post https://upstream/responses: connection reset by peer'}}))
        expected = SimpleNamespace(error=None)
        thread = SimpleNamespace(id='same-thread', run=Mock(side_effect=[error, expected]))
        with patch.dict(os.environ, {'ARCBENCH_MODEL_TRANSPORT_RETRIES': '2'}), \
                patch('agent_transport.time.sleep') as sleep, patch('agent_transport.random.uniform', return_value=0):
            self.assertIs(run_with_transport_recovery(thread, 'Create one workbook and checkpoint'), expected)
        prompts = [call.args[0] for call in thread.run.call_args_list]
        self.assertEqual(prompts[0], 'Create one workbook and checkpoint')
        self.assertNotEqual(prompts[1], prompts[0])
        self.assertIn('do not\nrepeat successful operations', prompts[1])
        self.assertIn('commit-authorization restrictions still apply', prompts[1])
        sleep.assert_called_once_with(2)

    def test_permanent_errors_are_not_retried(self):
        for message in ('invalid API key', 'model not found', 'context length exceeded',
                        'Permission denied', 'unsupported parameter', 'invalid request body'):
            with self.subTest(message=message):
                thread = SimpleNamespace(run=Mock(side_effect=RuntimeError(message)))
                with patch('agent_transport.time.sleep') as sleep:
                    with self.assertRaisesRegex(RuntimeError, message):
                        run_with_transport_recovery(thread, 'task')
                self.assertEqual(thread.run.call_count, 1)
                sleep.assert_not_called()

    def test_recovery_is_bounded_and_preserves_final_error(self):
        error = RuntimeError('connection reset by peer')
        thread = SimpleNamespace(id='thread', run=Mock(side_effect=error))
        with patch.dict(os.environ, {'ARCBENCH_MODEL_TRANSPORT_RETRIES': '2'}), \
                patch('agent_transport.time.sleep') as sleep, patch('agent_transport.random.uniform', return_value=0):
            with self.assertRaises(RuntimeError) as raised:
                run_with_transport_recovery(thread, 'task')
        self.assertIs(raised.exception, error)
        self.assertEqual(thread.run.call_count, 3)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [2, 4])

    def test_recovery_can_be_disabled(self):
        thread = SimpleNamespace(run=Mock(side_effect=RuntimeError('connection reset by peer')))
        with patch.dict(os.environ, {'ARCBENCH_MODEL_TRANSPORT_RETRIES': '0'}), patch('agent_transport.time.sleep') as sleep:
            with self.assertRaises(RuntimeError):
                run_with_transport_recovery(thread, 'task')
        self.assertEqual(thread.run.call_count, 1)
        sleep.assert_not_called()

    def test_returned_transport_error_is_recovered(self):
        success = SimpleNamespace(error=None)
        failure = SimpleNamespace(error=SimpleNamespace(message='stream disconnected unexpectedly'))
        thread = SimpleNamespace(id='thread', run=Mock(side_effect=[failure, success]))
        with patch('agent_transport.time.sleep'):
            self.assertIs(run_with_transport_recovery(thread, 'task'), success)

    def test_programming_errors_do_not_trigger_network_recovery(self):
        self.assertFalse(is_retryable_transport_error(ValueError('connection reset by peer')))

    def test_retry_logs_redact_credentials(self):
        thread = SimpleNamespace(id='thread', run=Mock(side_effect=[
            RuntimeError('connection reset by peer token=private-test-key'), SimpleNamespace(error=None)]))
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'private-test-key'}), \
                patch('agent_transport.time.sleep'), patch('agent_transport.sys.stderr') as stderr:
            run_with_transport_recovery(thread, 'task')
        written = ''.join(call.args[0] for call in stderr.write.call_args_list)
        self.assertNotIn('private-test-key', written)
        self.assertIn('[redacted]', written)


if __name__ == '__main__':
    unittest.main()
