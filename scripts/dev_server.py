#!/usr/bin/env python3
"""Servidor de desenvolvimento do Cofre Local (sem Docker, sem nginx).

Serve Cofre-front/public e repassa /api/* para a API (uvicorn) em 127.0.0.1:8000.
Uso:  python scripts/dev_server.py [porta]      (padrão: 8085)
Somente para teste local: escuta apenas em 127.0.0.1.
"""
import http.server
import pathlib
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent / "Cofre-front" / "public"
API = "http://127.0.0.1:8000"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8085


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _proxy(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        headers = {k: v for k, v in self.headers.items() if k.lower() not in {"host", "connection"}}
        headers["Host"] = "localhost"
        request = urllib.request.Request(API + self.path, data=body, headers=headers, method=self.command)
        try:
            response = urllib.request.urlopen(request, timeout=30)
        except urllib.error.HTTPError as error:
            response = error
        data = response.read()
        self.send_response(response.status if hasattr(response, "status") else response.code)
        for key, value in response.headers.items():
            if key.lower() not in {"transfer-encoding", "connection", "content-length", "server", "date"}:
                self.send_header(key, value)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self._proxy() if self.path.startswith("/api/") else super().do_GET()

    def do_POST(self):
        self._proxy()

    def do_PUT(self):
        self._proxy()


if __name__ == "__main__":
    print(f"Cofre Local em http://127.0.0.1:{PORT}  (API esperada em {API})")
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
