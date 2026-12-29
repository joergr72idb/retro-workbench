#!/usr/bin/env python3
"""The other side of net.c, on 127.0.0.1 only: a web server on port 6570 with a long header (as real ones have), an echo
server on 6571; nothing on 6572. Prints one line per request, Ctrl+C ends."""
import socketserver
import threading

TEXTS = {"/TEXT": "Hello, Retro!\nLINE 2: 100%\n", "/CUT": "HELLO WORLD",
         "/LONG": "".join(chr(65 + i % 26) for i in range(600))}


class Web(socketserver.StreamRequestHandler):
    def handle(self):
        path = self.rfile.readline().decode("latin-1").split(" ")[1]
        while self.rfile.readline().strip():
            pass
        text = TEXTS.get(path)
        filler = "".join(f"X-Filler-{i}: {'x' * 60}\r\n" for i in range(10))
        status = "200 OK" if text else "404 Not Found"
        self.wfile.write(f"HTTP/1.0 {status}\r\n{filler}\r\n{text or 'NO SUCH TEXT'}".encode())
        print("GET", path, status, flush=True)


class Echo(socketserver.BaseRequestHandler):
    def handle(self):
        while data := self.request.recv(100):
            self.request.sendall(data)


socketserver.ThreadingTCPServer.allow_reuse_address = True
threading.Thread(target=socketserver.ThreadingTCPServer(("127.0.0.1", 6571), Echo).serve_forever, daemon=True).start()
print("web 6570, echo 6571", flush=True)
try:
    socketserver.ThreadingTCPServer(("127.0.0.1", 6570), Web).serve_forever()
except KeyboardInterrupt:
    pass
