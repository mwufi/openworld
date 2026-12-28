"""Local launch for built static sites. Identity is always optional."""
import argparse
from contextlib import ExitStack
import errno
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Event, Thread
from urllib.parse import urlsplit
import webbrowser


class World(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".wasm": "application/wasm", ".js": "text/javascript"}

    def end_headers(self):
        if self.path.startswith(("/.well-known/", "/sdk/", "/preview/")):
            self.send_header("Access-Control-Allow-Origin", "*")
        if urlsplit(self.path).path in ("/", "/index.html", "/authorize.html"):
            self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_request(self, code="-", size="-"):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--open", action="store_true", help="open Door in your default browser")
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    if not (root / "browser").is_dir():
        root = root.parent / "dist" / "sites"
    urls = []
    with ExitStack() as stack:
        for site in ("browser", "garden", "coast", "rally"):
            folder = root / site
            if not folder.is_dir():
                continue
            setup = json.loads((folder / "client.json").read_text())
            url = setup["client"] if site == "browser" else setup["home"]
            parsed = urlsplit(url)
            if parsed.hostname not in ("localhost", "127.0.0.1") or not parsed.port:
                raise SystemExit(f"{url} isn't a local build. Build again with localhost ports.")
            try:
                handler = partial(World, directory=str(folder))
                host = ThreadingHTTPServer(("127.0.0.1", parsed.port), handler)
            except OSError as error:
                if error.errno != errno.EADDRINUSE:
                    raise
                raise SystemExit(
                    f"Port {parsed.port} is in use. Stop the other server and try again. "
                    "If you're already running Door in Docker, open that copy instead."
                ) from None
            stack.enter_context(host)
            Thread(target=host.serve_forever, daemon=True).start()
            stack.callback(host.shutdown)
            urls.append((site, url))
        if not urls:
            raise SystemExit("Build Door with npm run build:sites or extract the whole guest archive first.")
        for site, url in urls:
            print(site.ljust(10), url, flush=True)
        if args.open:
            webbrowser.open(urls[0][1])
        Event().wait()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
