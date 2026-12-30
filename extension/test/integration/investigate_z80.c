/* The game of the Investigator's test on the ZX Spectrum and the CPC (investigate.js, freeze.js), a project's core/main.c: a player runs
 * into a wall again and again, each time costs energy. These machines have no collision register, so the place is a byte at a
 * known address, as a game's own table would be. The test finds the energy without this source. */
#include "retro_platform.h"

#ifdef __SPECTRUM
#define PLACE (*(volatile unsigned char *)0xC800)
#else
#define PLACE (*(volatile unsigned char *)0x9F00)
#endif

static unsigned char energy = 99;
static char line[] = "ENERGY 00";

static void show(void)
{
    line[7] = (char)('0' + energy / 10);
    line[8] = (char)('0' + energy % 10);
    rp_text(2, 2, line, 12);
}

int main(void)
{
    unsigned char x = 48, touched = 0;
    unsigned int t;

    rp_init();
    rp_clear();
    for (;;) {
        show();
        PLACE = x;
        t = rp_clock();
        while ((unsigned int)(rp_clock() - t) < 2) ;
        if (PLACE == 120) {
            if (!touched) { touched = 1; if (energy) --energy; }
        } else touched = 0;
        x += 4;
        if (x > 200) x = 48;
        if (energy == 0) rp_text(4, 2, "GAME OVER", 9);
    }
    return 0;
}
