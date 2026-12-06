#!/usr/bin/env python3
"""Serve the sample topology. Binds 0.0.0.0 and $PORT (default 3000)."""

import os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT", "3000"))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"推理链路拓扑样例 http://0.0.0.0:{PORT}  （样例数据，不是实时集群）")
    server.serve_forever()
