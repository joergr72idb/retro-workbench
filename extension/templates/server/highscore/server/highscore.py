#!/usr/bin/env python3
"""The high score list of all machines.

    python3 server/highscore.py          for the emulators and your browser (--lan: for real machines too)

    GET /add?n=ABC&s=180&m=c64           adds a score:  "PLACE 3", then the ten best
    GET /top                             the ten best:  " 1 ABC 00180 C64"

The name TST is for automatic tests: it gets an answer like the others, but stays out of the list.
The list is kept in server/scores.json. Anybody who can reach the server can make up a score.
"""
import web

PORT = 6580
KEEP, SHOWN = 1000, 10
scores = web.load("scores.json", [])                    # best first


def top(q):
    return "".join(f"{i:2} {e['name']:3} {e['score']:05} {e['machine'].upper()}\n" for i, e in enumerate(scores[:SHOWN], 1))


def add(q):
    name = web.value(q, "n", "[A-Za-z0-9]{1,3}").upper()
    score = int(web.value(q, "s", "[0-9]{1,5}"))
    machine = web.value(q, "m", "[A-Za-z0-9-]{1,12}").lower()
    place = sum(e["score"] >= score for e in scores)    # behind those who had the same score before
    print(f"{name} {score} {machine}: place {place + 1}")
    if name != "TST":
        scores.insert(place, {"name": name, "score": score, "machine": machine})
        del scores[KEEP:]
        web.save("scores.json", scores)
    return f"PLACE {place + 1}\n" + top(q)


PAGE = web.STYLE + """<title>High scores</title><h1>HIGH SCORES</h1><pre id=list></pre><script>
const show = async () => { list.textContent = await (await fetch('/top')).text() || 'no scores yet'; };
show(); setInterval(show, 3000);
</script>"""

if __name__ == "__main__":
    web.serve("High scores", PORT, {"/add": add, "/top": top}, PAGE)
