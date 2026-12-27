"""Local launch for built static sites. Identity is always optional."""
from contextlib import ExitStack
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Event, Thread
from urllib.parse import urlsplit


class World(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".wasm": "application/wasm", ".js": "text/javascript"}

    def end_headers(self):
        if self.path.startswith(("/.well-known/", "/sdk/")):
            self.send_header("Access-Control-Allow-Origin", "*")
        if urlsplit(self.path).path in ("/", "/index.html", "/authorize.html"):
            self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_request(self, code="-", size="-"):
        pass


def main():
    root = Path(__file__).resolve().parent
    if not (root / "browser").is_dir():
        root = root.parent / "dist" / "sites"
    with ExitStack() as stack:
        for site in ("browser", "garden", "coast", "rally"):
            folder = root / site
            if not folder.is_dir():
                continue
            setup = json.loads((folder / "client.json").read_text())
            url = setup["client"] if site == "browser" else setup["home"]
            host = ThreadingHTTPServer(("127.0.0.1", urlsplit(url).port),partial(World,directory=str(folder)))
            stack.enter_context(host)
            Thread(target=host.serve_forever, daemon=True).start()
            stack.callback(host.shutdown)
            print(site.ljust(10), url, flush=True)
        Event().wait()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
