/* The game of the Investigator's test (investigate.js), for the Atari XL only: player 0 moves over player 1 again and again.
 * Every time they touch (GTIA's collision register P0PL) a life is lost. The test finds the lives and the collision check
 * without this source. */
#include <atari.h>
#include <conio.h>
#include <peekpoke.h>

static unsigned char energy = 99;

static void frame(void)
{
    unsigned char t = PEEK(20);
    while (PEEK(20) == t) ;
}

int main(void)
{
    unsigned char x = 48, touched = 0;

    clrscr();
    POKE(0xD00D, 0xFF); POKE(0xD00E, 0xFF);     /* GRAFP0, GRAFP1: two bars, no DMA */
    POKE(704, 0x46); POKE(705, 0xC8);           /* their colours */
    POKE(0xD001, 120);                          /* HPOSP1 */
    for (;;) {
        gotoxy(2, 2);
        cprintf("ENERGY %u ", energy);
        POKE(0xD000, x);                        /* HPOSP0 */
        POKE(0xD01E, 0);                        /* HITCLR */
        frame(); frame();
        if (PEEK(0xD00C) & 2) {                 /* P0PL: player 0 touches player 1 */
            if (!touched) { touched = 1; if (energy) --energy; }
        } else touched = 0;
        x += 4;
        if (x > 200) x = 48;
        if (energy == 0) { gotoxy(2, 4); cprintf("GAME OVER"); }
    }
}
