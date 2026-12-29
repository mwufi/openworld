#!/usr/bin/env python3
"""Serve Doorway's two worlds on separate local origins with Python 3.7+."""

import argparse
import errno
import webbrowser
from contextlib import ExitStack
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
from urllib.parse import urlencode, urlsplit


class WorldHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm",
        ".js": "text/javascript",
    }

    def log_request(self, code="-", size="-"):
        # Keep the launch URLs visible. The default error logger still runs.
        pass


def serve(stack, folder, port):
    if not (folder / "index.html").is_file():
        raise SystemExit(f"Missing {folder / 'index.html'}. Extract the full download or run npm run build.")
    handler = partial(WorldHandler, directory=str(folder))
    try:
        server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    except OSError as error:
        if error.errno != errno.EADDRINUSE:
            raise
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    stack.enter_context(server)
    Thread(target=server.serve_forever, args=(0.1,), daemon=True).start()
    stack.callback(server.shutdown)
    return f"http://127.0.0.1:{server.server_port}/"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--open", action="store_true", help="Open the coast in your default browser")
    parser.add_argument("--door", metavar="URL", help="Use a hosted world instead of serving the garden")
    args = parser.parse_args()
    if args.door is not None:
        url = urlsplit(args.door)
        if url.scheme not in ("http", "https") or not url.hostname:
            parser.error("--door needs a complete HTTP or HTTPS URL")

    root = Path(__file__).resolve().parent
    if not (root / "coast").is_dir() and root.name == "tools":
        root = root.parents[1] / "dist"
    with ExitStack() as stack:
        coast = serve(stack, root / "coast", 8080)
        garden = args.door or serve(stack, root / "garden", 8081)
        start = coast + "?" + urlencode({"door": garden})
        print(f"Start on the coast  {start}\nVisit the garden    {garden}")
        print("Press Ctrl+C to stop.", flush=True)
        if args.open:
            webbrowser.open(start)
        Event().wait()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped.")
