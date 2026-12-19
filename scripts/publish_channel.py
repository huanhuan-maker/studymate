"""Publish the verified release index on its own branch after the Release exists."""
import base64
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

repository = os.environ['GITHUB_REPOSITORY']
if repository.lower() != 'huanhuan-maker/studymate':
    raise SystemExit('Release channel only publishes for the official repository.')

base = f'https://api.github.com/repos/{repository}'
headers = {
    'Authorization': 'Bearer ' + os.environ['GH_TOKEN'],
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'StudyMate release channel',
    'Content-Type': 'application/json',
}

def api(method, endpoint, payload=None, missing=False):
    data = None if payload is None else json.dumps(payload).encode('utf8')
    request = urllib.request.Request(base + endpoint, headers=headers, method=method, data=data)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        if missing and error.code == 404:
            return None
        raise

index = Path('dist/channel.json').read_bytes()
release = json.loads(index)['release']
tag = release['tag_name']
if tag != os.environ['GITHUB_REF_NAME']:
    raise SystemExit('Tag does not match the packaged version.')

# Confirm the release step uploaded the exact assets before announcing it.
for attempt in range(5):
    published = api('GET', '/releases/tags/' + tag)
    verified = not published['draft'] and all(any(
        remote['name'] == asset['name'] and remote['state'] == 'uploaded'
        and remote['size'] == asset['size'] and remote.get('digest') == asset['digest']
        for remote in published['assets']) for asset in release['assets'])
    if verified:
        break
    time.sleep(2)
else:
    raise SystemExit('Release assets have not been verified.')

branch = 'release-channel'
if not api('GET', '/git/ref/heads/' + branch, missing=True):
    try:
        api('POST', '/git/refs', {'ref': 'refs/heads/' + branch, 'sha': os.environ['GITHUB_SHA']})
    except urllib.error.HTTPError as error:
        if error.code != 422:
            raise

def version(value):
    return tuple(int(part) for part in value.removeprefix('v').split('.'))

for attempt in range(3):
    previous = api('GET', f'/contents/channel.json?ref={branch}', missing=True)
    if previous:
        old = json.loads(base64.b64decode(previous['content']))['release']['tag_name']
        if version(old) > version(tag):
            print('A newer release is already indexed.')
            break
    payload = {'message': f'Publish StudyMate update channel {tag}', 'branch': branch,
               'content': base64.b64encode(index).decode('ascii')}
    if previous:
        payload['sha'] = previous['sha']
    try:
        api('PUT', '/contents/channel.json', payload)
        print('Published update channel', tag)
        break
    except urllib.error.HTTPError as error:
        if error.code not in (409, 422) or attempt == 2:
            raise
        time.sleep(2)
