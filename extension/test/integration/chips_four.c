/* The program of the Chips tests on the Apple II, the PC, the QL and the ZX Spectrum (chips_four.js), a project's core/main.c:
 * set_chips() writes known values, slide() changes something again and again. */
#include "retro_platform.h"

static unsigned int v = 0;

#if defined(__APPLE2__)
#define SWITCH(a) (*(volatile unsigned char *)(a) = 0)
static unsigned char heard;
void set_chips(void)
{
    SWITCH(0xC00F);                             /* ALTCHAR on */
    SWITCH(0xC053);                             /* MIXED on, not seen in text */
    SWITCH(0xC057);                             /* HIRES on, not seen either */
}
void slide(void)
{
    if (v & 1) SWITCH(0xC053); else SWITCH(0xC052);
    heard = *(volatile unsigned char *)0xC030;  /* the speaker: a read is enough */
}
#elif defined(__WATCOMC__)
#include <conio.h>
#include <dos.h>
void set_chips(void)
{
    outp(0x43, 0xB6); outp(0x42, 0xA9); outp(0x42, 4);          /* 1 kHz, but nothing opens the way to the speaker: */
    outp(0x61, (inp(0x61) & ~3) | 1);
    outp(0x3D4, 10); outp(0x3D5, 3); outp(0x3D4, 11); outp(0x3D5, 5);   /* the cursor: lines 3 to 5 */
    outp(0x3FB, 0x9B); outp(0x3F8, 12); outp(0x3F9, 0); outp(0x3FB, 0x1B);  /* COM1: 9600 baud, 8 bits, even parity */
}
void slide(void)
{
    *(unsigned char far *)MK_FP(0x40, 0x66) = 0x20 | (v & 15);  /* the BIOS's copy of the colour port */
    outp(0x3D9, 0x20 | (v & 15));
}
#elif defined(QDOS)
void set_chips(void)
{
    *(volatile unsigned short *)0x2808CL = 25;                  /* the keys' repeat */
    *(volatile unsigned short *)0x28088L = 0xFF00;              /* caps lock */
}
void slide(void)
{
    *(volatile unsigned char *)0x28037L = 1 + (v & 63);         /* the network station */
}
#else                                           /* ZX Spectrum */
#include <stdlib.h>
void set_chips(void)
{
    *(volatile unsigned char *)23561 = 20;      /* REPDEL */
    *(volatile unsigned char *)23693 = 0x4E;    /* ATTR_P: yellow on blue, bright */
}
void slide(void)
{
    outp(254, 0x10 | (v & 7));
}
#endif

int main(void)
{
    unsigned int start;
    rp_init();
    rp_text(2, 2, "CHIPS READY", 11);
    set_chips();
    for (;;) {
        start = rp_clock();
        while ((unsigned int)(rp_clock() - start) < 5) ;
        ++v;
        slide();
    }
    return 0;
}
