"""Small Responses probes; save status/timing/usage, never credentials or prompts."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', required=True)
args = parser.parse_args()
key = os.environ['OPENAI_API_KEY']
endpoint = os.environ['OPENAI_BASE_URL'].rstrip('/') + '/responses'
model = os.environ['MODEL']
results = []
for streaming in (False, True):
    start = time.monotonic()
    result = {'stream': streaming, 'started_at': datetime.now(timezone.utc).isoformat()}
    request = Request(endpoint, data=json.dumps({'model': model,
        'input': 'Reply with the single word OK.', 'stream': streaming,
        'max_output_tokens': 128}).encode(), headers={
            'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'}, method='POST')
    try:
        with urlopen(request, timeout=90) as response:
            result['http_status'] = response.status
            result['content_type'] = response.headers.get('Content-Type')
            result['request_id'] = response.headers.get('x-request-id')
            if streaming:
                count = 0
                for raw in response:
                    if not raw.startswith(b'data:'):
                        continue
                    data = raw[5:].strip()
                    if data == b'[DONE]':
                        continue
                    event = json.loads(data)
                    count += 1
                    kind = event.get('type')
                    if kind == 'response.completed':
                        result['response_status'] = event.get('response', {}).get('status')
                        result['usage'] = event.get('response', {}).get('usage')
                    elif kind in ('error', 'response.failed'):
                        result['error'] = event.get('error') or event.get('response', {}).get('error')
                result['stream_events'] = count
            else:
                data = json.load(response)
                result['response_status'] = data.get('status')
                result['usage'] = data.get('usage')
                if data.get('error'):
                    result['error'] = data['error']
    except HTTPError as error:
        result.update(http_status=error.code, error=error.read(5000).decode(errors='replace'))
    except Exception as error:
        result['error'] = f'{type(error).__name__}: {error}'
    result['duration_seconds'] = round(time.monotonic() - start, 3)
    results.append(result)
    report = {'endpoint': endpoint, 'model': model, 'results': results}
    sanitized = json.dumps(report, ensure_ascii=False, indent=2).replace(key, '[redacted]')
    Path(args.output).write_text(sanitized + '\n')
    print(json.dumps(result, ensure_ascii=False).replace(key, '[redacted]'), flush=True)
