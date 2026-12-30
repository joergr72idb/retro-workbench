#!/usr/bin/env python3
"""A chat for all machines.

    python3 server/chat.py               for the emulators and your browser (--lan: for real machines too)

    GET /new?after=12                    what was said after number 12:  "14", then the lines
    GET /say?after=12&n=BOB&t=HELLO      says something, then answers like /new

The clients ask every few seconds: a request is easier for an old machine than a connection that stays open.
The first number of an answer is the "after" of the next question. Nothing is kept when the server ends.
"""
import textwrap

import web

PORT = 6581
WIDTH, LINES = 31, 12                                   # an answer has at most this many lines
said = []                                               # (number, lines), oldest first
count = 0


def new(q):
    after = int(web.value(q, "after", "[0-9]{1,5}"))
    if after > count:                                   # the server was started again meanwhile
        after = 0
    if after == 0 and len(said) > 4:                    # somebody new: only the last few
        after = said[-4][0] - 1
    lines = []
    for number, text in said:
        if number > after and len(lines) + len(text) <= LINES:
            lines += text
            after = number
        elif number > after:
            break                                       # the rest with the next question
    return "\n".join([str(after), *lines]) + "\n"


def say(q):
    global count
    name = web.value(q, "n", "[A-Za-z0-9]{1,8}").upper()
    text = web.value(q, "t", "[ -~]{1,60}").upper().strip()
    if text:
        count += 1
        said.append((count, textwrap.wrap(f"{name}: {text}", WIDTH, subsequent_indent=" ")))
        del said[:-100]
        print(f"{count} {name}: {text}")
    return new(q)


PAGE = web.STYLE + """<title>Chat</title><h1>CHAT</h1><pre id=list></pre>
<form id=form><input id=player size=8 maxlength=8 value=PC pattern='[A-Za-z0-9]+' required> <input id=text size=40 maxlength=60 autofocus> <button>Say</button></form><script>
let after = 0;
const ask = async (url) => { const [n, ...lines] = (await (await fetch(url)).text()).trimEnd().split('\\n'); if (+n > 0 && n != after) list.append(lines.join('\\n') + '\\n'); after = n; };
form.onsubmit = (e) => { e.preventDefault(); if (text.value) ask('/say?' + new URLSearchParams({ after, n: player.value, t: text.value })); text.value = ''; };
ask('/new?after=0'); setInterval(() => ask('/new?after=' + after), 2000);
</script>"""

if __name__ == "__main__":
    web.serve("Chat", PORT, {"/new": new, "/say": say}, PAGE)
