/* The program of the Atari ST's Chips test (chips_st.js), a project's core/main.c: set_chips() writes known values into registers, slide()
 * changes a colour and the pitch of voice C again and again. Both run in supervisor mode, as the chips need it. */
#include <mint/osbind.h>
#include "retro_platform.h"

#define B(a) (*(volatile unsigned char *)(a))
#define W(a) (*(volatile unsigned short *)(a))

static unsigned int v = 0x100;

static void psg(unsigned char reg, unsigned char value)
{
    B(0xFFFF8800L) = reg;
    B(0xFFFF8802L) = value;
}

static long set_chips(void)
{
    psg(0, 0x1C); psg(1, 0x01);                 /* voice A: 440 Hz */
    psg(2, 0xCD); psg(3, 0x0A);
    psg(6, 0x15);
    psg(7, 0xC0 | 0x28);                        /* tone on all, noise on B; the ports stay outputs */
    psg(8, 0); psg(9, 0x10); psg(10, 1);
    psg(11, 0x34); psg(12, 0x12); psg(13, 0x0E);
    W(0xFFFF824AL) = 0x0123;                    /* colour 5 */
    B(0xFFFFFA1BL) = 0;                         /* timer B: runs, its interrupt stays off */
    B(0xFFFFFA21L) = 200;
    B(0xFFFFFA1BL) = 7;
    B(0xFFFFFA1FL) = 0x42;                      /* timer A: only a start value */
    return 0;
}

static long slide(void)
{
    W(0xFFFF8252L) = v & 0x777;                 /* colour 9 */
    psg(4, v);
    psg(5, v >> 8);
    return 0;
}

int main(void)
{
    unsigned int start;
    rp_init();
    rp_text(2, 2, "CHIPS READY", 11);
    Supexec(set_chips);
    for (;;) {
        start = rp_clock();
        while ((unsigned int)(rp_clock() - start) < 10) ;
        Supexec(slide);
        v += 0x101;
        if (v > 0xEFF) v = 0x100;
    }
}
