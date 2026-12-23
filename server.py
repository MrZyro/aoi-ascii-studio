#!/usr/bin/env python3
"""Tiny static server for Aoi ASCII Studio (AoiNetwork / local use).
No dependencies. Serves this folder on $PORT (default 8000)."""
import http.server
import os
import socketserver

PORT = int(os.environ.get("PORT", "8000"))
os.chdir(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("0.0.0.0", PORT), Handler) as httpd:
        print(f"Aoi ASCII Studio running on port {PORT}")
        httpd.serve_forever()
