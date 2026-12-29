/* The program of the Amiga's Chips test (chips_amiga.js), a project's core/main.c: set_chips() writes known values into
 * registers that cannot be read (not static: GCC would put it into main) and that the system leaves alone; then glow() changes COLOR31 again and again. */
#include "retro_platform.h"

#define W(a, v) (*(volatile unsigned short *)(a) = (unsigned short)(v))
#define L(a, v) (*(volatile unsigned long *)(a) = (unsigned long)(v))
#define B(a, v) (*(volatile unsigned char *)(a) = (unsigned char)(v))

void set_chips(void)
{
    int i;
    for (i = 0; i < 7; i++) W(0xDFF1B0 + 2 * i, 0x111 * (i + 1));    /* COLOR24 to COLOR30 */
    L(0xDFF0D0, 0x012340);                  /* AUD3LC, LEN, PER, VOL: its DMA stays off */
    W(0xDFF0D4, 16); W(0xDFF0D6, 428); W(0xDFF0D8, 33);
    L(0xDFF0F0, 0x02468A); L(0xDFF0F4, 0x013578);       /* BPL5PT, BPL6PT: the screen has fewer planes */
    W(0xDFF098, 0x1041);                    /* CLXCON */
    W(0xDFF07E, 0x1234);                    /* DSKSYNC */
    W(0xDFF032, 0x0170);                    /* SERPER: 9600 baud */
    L(0xDFF04C, 0x03456C); W(0xDFF062, 0xFFFE);         /* BLTBPT, BLTBMOD */
    W(0xDFF09E, 0x8010);                    /* ADKCON: sets one bit, the others stay */
    B(0xBFD600, 0x34); B(0xBFD700, 0x12);               /* CIA B's timer B */
}

void glow(unsigned int v)
{
    W(0xDFF1BE, v & 0xFFF);                 /* COLOR31 */
}

int main(void)
{
    unsigned int v = 1;
    rp_init();
    rp_text(2, 2, "CHIPS READY", 11);
    set_chips();
    for (;;) {
        unsigned int t = rp_clock();
        while ((unsigned int)(rp_clock() - t) < 10) ;
        glow(v++);
    }
}
