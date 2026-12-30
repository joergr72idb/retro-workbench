#!/usr/bin/env python3
"""A turn-based game for two, each on any machine: three in a row.

    python3 server/turns.py              for the emulators and your browser (--lan: for real machines too)

    GET /join?n=BOB                      a seat: with the player who waits already, or in a new game
    GET /state?k=123456                  how the game stands (ask every few seconds while the other one thinks)
    GET /move?k=123456&c=5               a mark on field 5

Every answer has four lines: the player's key, the state, the board, the player's mark and the other one's name.

    123456
    YOUR TURN                            or WAITING, THEIR TURN, YOU WIN, YOU LOSE, DRAW, OTHER LEFT
    X...O....
    X ANN

The server knows the rules and decides; a client only shows the board and asks for a move. So nobody can cheat, and
another game needs another class Board (and the client another picture). Try it alone: your browser is the second player.
"""
import secrets
import time

import web

PORT = 6582
GONE = 30                                               # seconds without a question: the player has left


class Board:
    """The rules. Another game: the same three functions, and size and text of cells as you like."""
    ROWS = (0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6)

    def __init__(self):
        self.cells = ["."] * 9

    def move(self, mark, field):
        """false: not allowed"""
        if not 1 <= field <= 9 or self.cells[field - 1] != ".":
            return False
        self.cells[field - 1] = mark
        return True

    def result(self):
        """the winner's mark, "DRAW", or None: the game goes on"""
        for a, b, c in self.ROWS:
            if self.cells[a] == self.cells[b] == self.cells[c] != ".":
                return self.cells[a]
        return None if "." in self.cells else "DRAW"


class Game:
    def __init__(self):
        self.board, self.turn, self.players = Board(), "X", {}      # players: mark -> [name, last question]

    def left(self, mark):
        return time.monotonic() - self.players[mark][1] > GONE


seats = {}                                              # key -> (game, mark)
waiting = None                                          # the game with one player


def answer(key):
    game, mark = seats[key]
    other = "O" if mark == "X" else "X"
    game.players[mark][1] = time.monotonic()
    result = game.board.result()
    if other not in game.players:
        state = "WAITING"
    elif result:
        state = "DRAW" if result == "DRAW" else "YOU WIN" if result == mark else "YOU LOSE"
    elif game.left(other):
        state = "OTHER LEFT"
    else:
        state = "YOUR TURN" if game.turn == mark else "THEIR TURN"
    name = game.players[other][0] if other in game.players else "-"
    return f"{key}\n{state}\n{''.join(game.board.cells)}\n{mark} {name}\n"


def join(q):
    global waiting
    name = web.value(q, "n", "[A-Za-z0-9]{1,8}").upper()
    for key, (game, _) in list(seats.items()):          # tidy up: games without players
        if all(game.left(m) for m in game.players):
            del seats[key]
    if waiting and not waiting.left("X"):
        game, mark, waiting = waiting, "O", None
        print(f"{game.players['X'][0]} plays {name}")
    else:
        game = waiting = Game()
        mark = "X"
        print(f"{name} waits")
    game.players[mark] = [name, time.monotonic()]
    key = f"{secrets.randbelow(900000) + 100000}"
    seats[key] = game, mark
    return answer(key)


def seat(q):
    key = web.value(q, "k", "[0-9]{6}")
    if key not in seats:
        raise web.Bad(f"no game for {key}")
    return key


def state(q):
    return answer(seat(q))


def move(q):
    key = seat(q)
    game, mark = seats[key]
    field = int(web.value(q, "c", "[0-9]{1,2}"))
    if len(game.players) == 2 and game.turn == mark and not game.board.result() and game.board.move(mark, field):
        game.turn = "O" if mark == "X" else "X"
    return answer(key)                                  # a wrong move changes nothing: it is still your turn


PAGE = web.STYLE + """<title>Three in a row</title><style>#board button{width:3em;height:3em;margin:.1em;font-size:1.4em}</style>
<h1>THREE IN A ROW</h1><form id=form><input id=player size=8 maxlength=8 value=PC pattern='[A-Za-z0-9]+' required> <button>Play</button></form><p id=info></p><div id=board></div><script>
let key = '';
const ask = async (url) => {
  const r = await fetch(url); if (!r.ok) { key = ''; info.textContent = 'The server does not know this game any more: play again.'; return; }
  const [k, state, cells, who] = (await r.text()).split('\\n');
  key = /WIN|LOSE|DRAW|LEFT/.test(state) ? '' : k; info.textContent = state + ' - you are ' + who[0] + ', the other: ' + who.slice(2);
  board.replaceChildren(...[...cells].flatMap((c, i) => { const b = document.createElement('button'); b.textContent = c === '.' ? ' ' : c; b.disabled = c !== '.' || state !== 'YOUR TURN'; b.onclick = () => ask('/move?k=' + k + '&c=' + (i + 1)); return i % 3 === 2 ? [b, document.createElement('br')] : [b]; }));
};
form.onsubmit = (e) => { e.preventDefault(); ask('/join?n=' + player.value); };
setInterval(() => { if (key) ask('/state?k=' + key); }, 1500);
</script>"""

if __name__ == "__main__":
    web.serve("Three in a row", PORT, {"/join": join, "/state": state, "/move": move}, PAGE)
