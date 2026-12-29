"""
Local development server for Ropar District Teachers Portal.
Serves static files on http://localhost:8080 and provides POST /api/git-push
so the Admin Workspace's "Push to GitHub" button works in 1 click locally.
"""

import http.server
import json
import os
import subprocess

PORT = 8080
ROOT = os.path.dirname(os.path.abspath(__file__))


class PortalHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_POST(self):
        if self.path != '/api/git-push':
            self.send_error(404, 'Not Found')
            return

        length = int(self.headers.get('Content-Length', 0))
        raw = self.rfile.read(length) if length else b'{}'
        try:
            payload = json.loads(raw.decode('utf-8'))
        except Exception:
            payload = {}

        msg = str(payload.get('message') or 'Update portal from local Admin').strip()
        try:
            subprocess.run(['git', 'add', '-A'], cwd=ROOT, check=True, capture_output=True, text=True)
            status = subprocess.run(['git', 'status', '--porcelain'], cwd=ROOT, check=True, capture_output=True, text=True)
            if status.stdout.strip():
                subprocess.run(['git', 'commit', '-m', msg], cwd=ROOT, check=True, capture_output=True, text=True)
            push = subprocess.run(['git', 'push', 'origin', 'main'], cwd=ROOT, check=True, capture_output=True, text=True)
            body = json.dumps({'ok': True, 'output': (push.stdout + push.stderr).strip() or 'Pushed to GitHub'}).encode('utf-8')
            self.send_response(200)
        except subprocess.CalledProcessError as err:
            err_msg = (err.stderr or err.stdout or str(err)).strip()
            body = json.dumps({'ok': False, 'error': err_msg}).encode('utf-8')
            self.send_response(500)

        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), PortalHandler) as httpd:
        print(f'Serving Ropar Portal at http://localhost:{PORT} (Ctrl+C to stop)')
        httpd.serve_forever()
