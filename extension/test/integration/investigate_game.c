/* The game of the Investigator's test (investigate.js, freeze.js), for the Atari XL, the C64 and the Apple II: player 0 moves over player 1 again
 * and again. Every time they touch (the chip's collision register; the Apple II has none, there it is a byte the game
 * keeps at a known address) a life is lost. The test finds the lives and the collision
 * check without this source. */
#include <conio.h>
#include <peekpoke.h>

#ifdef __C64__
#define CLOCK   0xA2                            /* the KERNAL counts 60 times a second */
#define TOUCH() (PEEK(0xD01E) & 1)              /* SPSPCL, cleared by reading */
#define MOVE(x) POKE(0xD000, x)

static void players(void)
{
    unsigned char i;
    for (i = 0; i < 63; ++i) POKE(0x0340 + i, i % 3 ? 0 : 0xFF);        /* a bar */
    POKE(0x07F8, 13); POKE(0x07F9, 13);
    POKE(0xD027, 2); POKE(0xD028, 5);
    POKE(0xD002, 120); POKE(0xD003, 140); POKE(0xD001, 140);
    POKE(0xD010, 0); POKE(0xD015, 3);
}
#elif defined(__APPLE2__)
#define PLACE   0x0300                          /* page 3 is free for a program */
#define TOUCH() (PEEK(PLACE) == 120)
#define MOVE(x) POKE(PLACE, x)
#define players()

static void frame(void)
{
    while (PEEK(0xC019) & 0x80) ;               /* RDVBLBAR: bit 7 is 0 while the beam is below the picture */
    while (!(PEEK(0xC019) & 0x80)) ;
}
#else
#define CLOCK   20
#define TOUCH() (PEEK(0xD00C) & 2)              /* P0PL: player 0 touches player 1 */
#define MOVE(x) do { POKE(0xD000, x); POKE(0xD01E, 0); } while (0)      /* HPOSP0, HITCLR */

static void players(void)
{
    POKE(0xD00D, 0xFF); POKE(0xD00E, 0xFF);     /* GRAFP0, GRAFP1: two bars, no DMA */
    POKE(704, 0x46); POKE(705, 0xC8);           /* their colours */
    POKE(0xD001, 120);                          /* HPOSP1 */
}
#endif

static unsigned char energy = 99;

#ifdef CLOCK
static void frame(void)
{
    unsigned char t = PEEK(CLOCK);
    while (PEEK(CLOCK) == t) ;
}
#endif

int main(void)
{
    unsigned char x = 48, touched = 0;

    clrscr();
    players();
    for (;;) {
        gotoxy(2, 2);
        cprintf("ENERGY %u ", energy);
        MOVE(x);
        frame(); frame();
        if (TOUCH()) {
            if (!touched) { touched = 1; if (energy) --energy; }
        } else touched = 0;
        x += 4;
        if (x > 200) x = 48;
        if (energy == 0) { gotoxy(2, 4); cprintf("GAME OVER"); }
    }
}
