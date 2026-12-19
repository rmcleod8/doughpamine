"""Serve only the generated site on loopback, honoring its project path."""

import argparse
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1] / "dist"


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        base = self.server.site_base
        if path.startswith(base):
            path = "/" + path[len(base) :]
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=8000, type=int)
    args = parser.parse_args()
    url = re.search(r'<link rel="canonical" href="([^"]+)"', (ROOT / "index.html").read_text())
    base = urlsplit(url[1]).path
    server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, directory=str(ROOT)))
    server.site_base = base
    print(f"Cookbook at http://127.0.0.1:{args.port}{base}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
