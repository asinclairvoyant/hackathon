"""Bounded recovery for failed model turns without replaying workspace actions."""
from __future__ import annotations

import json
import os
import random
import re
import sys
import time
from typing import Any


_CONTINUE_AFTER_TRANSPORT_FAILURE = """The previous turn stopped because the model provider connection failed.
Continue the same assigned task using this thread's history and the current workspace.
First inspect Git status and the existing files. Preserve work already completed; do not
repeat successful operations that create records, modify data, or make commits. All previous
role, file-scope, test-protection and commit-authorization restrictions still apply.
If the assigned task and any authorized checkpoint are already complete, verify that state
and return without creating another commit or repeating the implementation.
"""


def is_retryable_transport_error(error: BaseException) -> bool:
    """Do not retry credentials, invalid requests or programming errors."""
    if not isinstance(error, (RuntimeError, ConnectionError, TimeoutError)):
        return False
    message = str(error)
    try:
        payload = json.loads(message)
    except (ValueError, TypeError):
        payload = None
    if isinstance(payload, dict) and isinstance(payload.get('error'), dict):
        details = payload['error']
        code = str(details.get('code') or '').lower()
        if code in {'invalid_api_key', 'insufficient_quota', 'context_length_exceeded',
                    'model_not_found', 'permission_denied', 'authentication_error'}:
            return False
        message = str(details.get('message') or '')
    lower = message.lower()
    if any(value in lower for value in ('invalid api key', 'incorrect api key',
            'insufficient quota', 'context length exceeded', 'permission denied', 'unauthorized')):
        return False
    return isinstance(error, (ConnectionError, TimeoutError)) or any(value in lower for value in (
        'connection reset by peer', 'connection reset', 'connection aborted',
        'broken pipe', 'tls handshake timeout', 'unexpected eof',
        'stream disconnected', 'stream idle timeout', 'request timed out',
        'error sending request', 'http 429', 'http 502', 'http 503', 'http 504',
        'status code: 429', 'status code: 502', 'status code: 503', 'status code: 504',
    ))


def _safe_error_summary(error: BaseException) -> str:
    message = str(error)
    key = os.environ.get('OPENAI_API_KEY', '')
    if key:
        message = message.replace(key, '[redacted]')
    message = re.sub(r'(?i)(authorization\s*[:=]\s*bearer\s+)\S+', r'\1[redacted]', message)
    return ' '.join(message.split())[:1000]


def run_with_transport_recovery(thread: Any, prompt: str) -> Any:
    """Resume a failed turn on the same thread; never rerun the original prompt."""
    retries = int(os.environ.get('ARCBENCH_MODEL_TRANSPORT_RETRIES', '2'))
    if not 0 <= retries <= 10:
        raise ValueError('ARCBENCH_MODEL_TRANSPORT_RETRIES must be between 0 and 10')
    current_prompt = prompt
    for attempt in range(retries + 1):
        try:
            result = thread.run(current_prompt)
            failure = getattr(result, 'error', None)
            if failure is not None:
                raise RuntimeError(getattr(failure, 'message', str(failure)))
            return result
        except Exception as error:
            if attempt == retries or not is_retryable_transport_error(error):
                raise
            delay = min(30, 2 ** (attempt + 1)) + random.uniform(0, 1)
            print(f'[codex][transport-retry] thread={getattr(thread, "id", "unknown")} '
                  f'recovery={attempt + 1}/{retries} delay_seconds={delay:.2f} '
                  f'error={_safe_error_summary(error)}', file=sys.stderr, flush=True)
            time.sleep(delay)
            current_prompt = _CONTINUE_AFTER_TRANSPORT_FAILURE
