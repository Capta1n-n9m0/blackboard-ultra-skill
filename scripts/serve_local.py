"""Serve a local folder over HTTP with the CORS headers a page on
https://ada.blackboard.com needs to fetch from it.

    python ~/.claude/skills/blackboard-ultra/scripts/serve_local.py 8765 .

Run it from the course repo's root, so the tab can fetch repo-relative
paths:  fetch('http://127.0.0.1:8765/blackboard/kc/01-x.qti.zip')
This is how files on disk reach Blackboard: the tab fetches the bytes from
here and POSTs them to Blackboard.  Standard library only.

Two routes beside the served folder:

  GET  /_skill/<file>   a file from this script's own folder, whatever folder
                        is served.  The tab loads the helper from
                        http://127.0.0.1:8765/_skill/bb.js
  POST /_save/<path>    write the request body to <path> under the served
                        folder.  Accepted only below blackboard/exports/
                        (student activity saved before a destructive change;
                        that folder is git-ignored in the course repos).
                        bb.saveLocal(path, data) calls it.

Chrome blocks a public HTTPS page from touching 127.0.0.1 unless the
preflight answer carries Access-Control-Allow-Private-Network: true. Without
it the fetch hangs forever with no error.  Keep that header.
"""
import http.server
import os
import sys
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
SAVE_ROOT = 'blackboard/exports/'


class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS')
        super().end_headers()

    def translate_path(self, path):
        clean = urllib.parse.unquote(path.split('?', 1)[0].split('#', 1)[0])
        if clean.startswith('/_skill/'):
            return os.path.join(HERE, os.path.basename(clean))
        return super().translate_path(path)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Content-Length', '0')
        self.end_headers()

    def reply(self, status, text):
        body = text.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        data = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        clean = urllib.parse.unquote(self.path.split('?', 1)[0])
        rel = clean[len('/_save/'):] if clean.startswith('/_save/') else ''
        parts = rel.split('/')
        if not rel.startswith(SAVE_ROOT) or any(p in ('', '.', '..') or ':' in p or '\\' in p for p in parts):
            return self.reply(403, 'POST only to /_save/' + SAVE_ROOT + '<path>')
        target = os.path.join(os.getcwd(), *parts)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, 'wb') as f:
            f.write(data)
        self.reply(201, '%s %d bytes' % (rel, len(data)))

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    os.chdir(sys.argv[2] if len(sys.argv) > 2 else '.')
    http.server.ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
