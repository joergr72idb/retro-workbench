/* The game of the Investigator's test on the Atari ST, the Amiga, the QL and the PC (investigate.js, freeze.js), a project's
 * core/main.c: a player runs into a wall again and again, each time costs energy. The energy is a word, as such programs keep
 * it: the high byte first on the 68000, last on the PC. The test finds it without this source. */
#include "retro_platform.h"

static volatile short energy = 99, player = 48;
static char line[] = "ENERGY 00";

static void show(void)
{
    line[7] = (char)('0' + energy / 10);
    line[8] = (char)('0' + energy % 10);
    rp_text(2, 2, line, 12);
}

/* does the player touch the wall? */
static int touches(void)
{
    return player == 120;
}

int main(void)
{
    unsigned char touched = 0;
    unsigned int t;

    rp_init();
    rp_clear();
    for (;;) {
        show();
        t = rp_clock();
        while ((unsigned int)(rp_clock() - t) < 2) ;
        if (touches()) {
            if (!touched) { touched = 1; if (energy) --energy; }
        } else touched = 0;
        player += 4;
        if (player > 200) player = 48;
        if (energy == 0) rp_text(4, 2, "GAME OVER", 9);
    }
    return 0;
}
