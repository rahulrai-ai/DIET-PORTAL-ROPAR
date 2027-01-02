"""
Local development server for Ropar District Teachers Portal.
Serves static files on http://localhost:8080 and provides POST /api/git-push
so the Admin Workspace's "Push to GitHub" button works in 1 click locally.
"""

import http.server
import json
import os
import subprocess

import re

PORT = 8080
ROOT = os.path.dirname(os.path.abspath(__file__))


class PortalHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def _send_json(self, code, data):
        body = json.dumps(data).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        length = int(self.headers.get('Content-Length', 0))
        raw = self.rfile.read(length) if length else b'{}'
        try:
            payload = json.loads(raw.decode('utf-8'))
        except Exception:
            payload = {}

        if self.path == '/api/set-default-url':
            url = str(payload.get('url') or '').strip()
            if not url.startswith('https://script.google.com/') or '/exec' not in url:
                return self._send_json(400, {'ok': False, 'error': 'Invalid Apps Script /exec URL'})
            app_js_path = os.path.join(ROOT, 'app.js')
            with open(app_js_path, 'r', encoding='utf-8') as f:
                content = f.read()
            updated = re.sub(
                r"const DEFAULT_APPS_SCRIPT_URL = '[^']*';",
                f"const DEFAULT_APPS_SCRIPT_URL = '{url}';",
                content,
                count=1
            )
            with open(app_js_path, 'w', encoding='utf-8') as f:
                f.write(updated)
            return self._send_json(200, {'ok': True})

        if self.path != '/api/git-push':
            self.send_error(404, 'Not Found')
            return

        msg = str(payload.get('message') or 'Update portal from local Admin').strip()
        try:
            subprocess.run(['git', 'add', '-A'], cwd=ROOT, check=True, capture_output=True, text=True)
            status = subprocess.run(['git', 'status', '--porcelain'], cwd=ROOT, check=True, capture_output=True, text=True)
            if status.stdout.strip():
                subprocess.run(['git', 'commit', '-m', msg], cwd=ROOT, check=True, capture_output=True, text=True)
            push = subprocess.run(['git', 'push', 'origin', 'main'], cwd=ROOT, check=True, capture_output=True, text=True)
            return self._send_json(200, {'ok': True, 'output': (push.stdout + push.stderr).strip() or 'Pushed to GitHub'})
        except subprocess.CalledProcessError as err:
            err_msg = (err.stderr or err.stdout or str(err)).strip()
            return self._send_json(500, {'ok': False, 'error': err_msg})


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), PortalHandler) as httpd:
        print(f'Serving Ropar Portal at http://localhost:{PORT} (Ctrl+C to stop)')
        httpd.serve_forever()
