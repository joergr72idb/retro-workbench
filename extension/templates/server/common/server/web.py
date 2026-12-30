"""What the servers of this folder have in common: a small web server for old machines. Only Python itself is needed.

A server is a list of routes: a path and a function that gets the values behind the "?" and returns the answer as text.

    def hello(q):
        return f"HELLO {q['n']}\\n"

    web.serve("My server", 6580, {"/hello": hello}, page="<h1>My server</h1>")

An answer is plain ASCII, at most 31 characters a line (the ZX Spectrum has 32). Two functions never run at the same time.

It listens on this computer only: that is enough for the emulators and your browser. For real machines start it with --lan.
There is no password and no encryption: it is made for your own network, not for the internet.
"""
import argparse
import json
import os
import re
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))


class Bad(Exception):
    """Raise it when a value is wrong: the client gets RP_NET_REFUSED."""


def value(q, name, pattern):
    """q[name] when all of it fits the regular expression, else the request is refused. Check everything: anybody can send anything."""
    text = q.get(name, "")
    if not re.fullmatch(pattern, text, re.ASCII):
        raise Bad(f"{name}={text[:20]!r}")
    return text


def load(file, empty):
    """What save() kept in server/FILE, or empty."""
    try:
        with open(os.path.join(HERE, file), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return empty


def save(file, data):
    path = os.path.join(HERE, file)
    with open(path + ".new", "w", encoding="utf-8") as f:      # never a half-written file
        json.dump(data, f, indent=1)
    os.replace(path + ".new", path)


def own_address():
    """This computer's address in the local network (nothing is sent)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))
            return s.getsockname()[0]
        except OSError:
            return "ADDRESS-OF-THIS-COMPUTER"


def serve(title, port, routes, page):
    p = argparse.ArgumentParser(description=title)
    p.add_argument("--port", type=int, default=port)
    p.add_argument("--lan", action="store_true", help="also for real machines in the local network, not only this computer")
    a = p.parse_args()
    lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        timeout = 10                                    # a silent client does not block for ever

        def do_GET(self):
            url = urlsplit(self.path)
            if url.path == "/":
                return self.answer(200, "text/html; charset=utf-8", page)
            if url.path not in routes:
                return self.answer(404, "text/plain", "NOT FOUND\n")
            try:
                with lock:
                    text = routes[url.path](dict(parse_qsl(url.query)))
            except Bad as e:
                print(f"{time.strftime('%H:%M:%S')} {self.client_address[0]} {url.path} refused: {e}")
                return self.answer(400, "text/plain", "BAD REQUEST\n")
            return self.answer(200, "text/plain; charset=us-ascii", text)

        def answer(self, code, kind, text):
            """HTTP/1.0 with the shortest header: the old machines read all of it"""
            self.wfile.write(f"HTTP/1.0 {code} {'OK' if code == 200 else 'ERROR'}\r\nContent-Type: {kind}\r\n\r\n".encode()
                             + text.encode("ascii", "replace"))

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("" if a.lan else "127.0.0.1", a.port), Handler) as s:
        print(f"{title}: http://127.0.0.1:{a.port}/ in your browser, Ctrl+C ends")
        if a.lan:
            print(f'for real machines, in core/server.h: #define SERVER "{own_address()}:{a.port}"')
        try:
            s.serve_forever()
        except KeyboardInterrupt:
            pass


STYLE = """<!DOCTYPE html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width'>
<style>body{background:#111;color:#eee;font:1.1em monospace;max-width:40em;margin:2em auto;padding:0 1em}h1{color:#fd2}
input,button{font:inherit;background:#222;color:#eee;border:1px solid #666;padding:.3em}td{padding:.2em .8em}</style>
"""
