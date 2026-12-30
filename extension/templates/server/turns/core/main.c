/* A turn-based game for two machines over a server (server/turns.py): the same C on every machine of this
 * project. The server knows the rules; this program shows the board and asks for a move.
 * The rules for the C in this folder are in retro_platform.h.
 */
#include <string.h>
#include "retro_platform.h"
#include "rp_net.h"
#include "online.h"

#define EVERY   2                       /* seconds between two questions while the other one thinks */
#define BOARD   7                       /* the first row of the board */

static char name[10];
static char key[8];                     /* who we are for the server */
static char answer[80];
static const char *state, *board, *who;       /* the lines of the answer */
static unsigned char refused;           /* the server does not know our game any more */

/* sends the question; 1 = there is an answer, cut into its four lines */
static unsigned char play(void)
{
    char *s;
    unsigned char line = 0;
    int r = url_get(answer, sizeof answer);

    refused = r == RP_NET_REFUSED;
    if (r < 0) {
        rp_text(4, 0, url_error(r), 31);
        return 0;
    }
    state = board = who = "";
    for (s = answer; *s; ++s)
        if (*s == '\n') {
            *s = 0;
            ++line;
            if (line == 1)
                state = s + 1;
            else if (line == 2)
                board = s + 1;
            else if (line == 3)
                who = s + 1;
        }
    if (line < 4 || strlen(answer) >= sizeof key || strlen(board) != 9)
        return 0;
    strcpy(key, answer);
    return 1;
}

static void show(void)
{
    static char row[] = "1 | 2 | 3";
    unsigned char i, c;

    rp_text(2, 0, "YOU ARE", 7);
    rp_text(2, 8, who, 1);
    rp_text(2, 10, "AGAINST", 7);
    rp_text(2, 17, who + 1, 10);           /* a blank and the name */
    rp_text(4, 0, state, 31);
    for (i = 0; i < 9; ++i) {
        c = board[i];
        row[i % 3 * 4] = c == '.' ? '1' + i : c;        /* a free field shows its number */
        if (i % 3 == 2) {
            rp_text(BOARD + i / 3 * 2, 4, row, 9);
            if (i < 8)
                rp_text(BOARD + 1 + i / 3 * 2, 4, "--+---+--", 9);
        }
    }
    rp_text(14, 0, strcmp(state, "YOUR TURN") ? "" : "WHICH FIELD, 1 TO 9?", 31);
}

static void ask_state(void)
{
    url("/state?k=");
    url(key);
}

int main(void)
{
    unsigned char k, ok;
    unsigned int start;

    rp_init();
    do {
        rp_clear();
        rp_text(0, 0, "3 IN A ROW ON " RP_TITLE, 31);
        ask(2, "YOUR NAME: ", name, 8);
        rp_text(2, 0, "", 31);
        url("/join?n=");
        url_text(name);
        ok = play();
        while (ok) {
            show();
            if (strcmp(state, "YOUR TURN") == 0) {
                k = rp_wait_key();
                if (k < '1' || k > '9')
                    continue;
                url("/move?k=");
                url(key);
                url("&c=");
                url_number(k - '0');
            } else if (strcmp(state, "WAITING") == 0 || strcmp(state, "THEIR TURN") == 0) {
                start = rp_clock();
                while ((unsigned int)(rp_clock() - start) < EVERY * RP_HZ)
                    ;
                ask_state();
            } else
                break;                  /* won, lost, a draw, or the other one has left */
            while (!(ok = play()) && !refused && rp_key() != RP_KEY_ESC)
                ask_state();            /* no answer: again, until ESC */
        }
        rp_text(16, 0, RP_KEY_NAME ": AGAIN, Q: END", 31);
        do
            k = rp_wait_key();
        while (k != RP_KEY_ENTER && k != 'Q');
    } while (k != 'Q');
    rp_exit();
    return 0;
}
