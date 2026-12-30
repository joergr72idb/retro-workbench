/* A game with a high score list on a server (server/highscore.py): the same C on every machine of this project.
 * The game itself is only an example: A and L in turn, as fast as you can. Put yours into play().
 * The rules for the C in this folder are in retro_platform.h.
 */
#include "retro_platform.h"
#include "rp_net.h"
#include "online.h"

#define SECONDS 5

static char name[5];
static char answer[400];                /* "PLACE 3" and ten lines of at most 31 characters */

static unsigned int play(void)
{
    static char stars[32];
    unsigned int points = 0, start;
    char next = 'A';
    unsigned char i;

    for (i = 0; i < 31; ++i)
        stars[i] = '*';
    rp_text(4, 0, "PRESS A, L, A, L, ... FAST!", 31);
    while (rp_wait_key() != next)
        ;
    start = rp_clock();
    do {
        ++points;
        rp_text(6, 0, stars + (points < 31 ? 31 - points : 0), 31);
        next = next == 'A' ? 'L' : 'A';
        while (rp_key() != next)
            if ((unsigned int)(rp_clock() - start) >= SECONDS * RP_HZ)
                return points;
    } while (points < 9999);
    return points;
}

int main(void)
{
    unsigned int points;
    int r;

    rp_init();
    rp_clear();
    rp_text(0, 0, "HIGH SCORES ON " RP_TITLE, 31);
    ask(2, "YOUR NAME: ", name, 3);
    do {
        points = play();
        rp_clear();
        rp_text(4, 0, "ASKING THE SERVER...", 31);
        url("/add?n=");
        url_text(name);
        url("&s=");
        url_number(points);
        url("&m=" RP_MACHINE);
        r = url_get(answer, sizeof answer);
        rp_clear();
        rp_print("TIME IS UP, ");
        rp_print(name);
        rp_print(".\n\n");
        rp_print(r < 0 ? url_error(r) : answer);
        rp_print("\n\n" RP_KEY_NAME ": AGAIN, Q: END\n");
        do
            r = rp_wait_key();
        while (r != RP_KEY_ENTER && r != 'Q');
        rp_clear();
    } while (r != 'Q');
    rp_exit();
    return 0;
}
