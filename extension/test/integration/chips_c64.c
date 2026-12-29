/* The program of the C64's Chips test (chips_c64.js), a project's core/main.c: set_chips() writes known values into registers,
 * most of them cannot be read; then slide() changes the pitch of voice 3 again and again. */
#include "retro_platform.h"

#define B(a, v) (*(volatile unsigned char *)(a) = (unsigned char)(v))
#define R(a) (*(volatile unsigned char *)(a))

static const unsigned char voices[14] = {
    0x34, 0x12, 0x00, 0x04, 0x20, 0x5A, 0x79,           /* voice 1: sawtooth */
    0xCE, 0x22, 0xAB, 0x0C, 0x46, 0x90, 0xF3            /* voice 2: pulse, ring */
};

void set_chips(void)
{
    unsigned char i;
    for (i = 0; i < 14; ++i) B(0xD400 + i, voices[i]);
    B(0xD412, 0x80);                        /* voice 3: noise, key up */
    B(0xD415, 0x05); B(0xD416, 0x64);       /* the filter */
    B(0xD417, 0xA2); B(0xD418, 0x90);       /* voice 2 through a low-pass, voice 3 off, volume 0 */
    B(0xD006, 0x2C); B(0xD007, 0x78); B(0xD010, 0x08);  /* sprite 3 at 300, 120 */
    B(0xD02A, 7); B(0xD01D, 0x08); B(0xD015, 0x08);
    B(0xDD06, 0x34); B(0xDD07, 0x12);       /* CIA 2, timer B: stands still */
    B(0xD011, R(0xD011) & 0x7F);            /* its ninth bit: the KERNAL leaves it on */
    B(0xD012, 0x64);                        /* the raster interrupt's line, the interrupt stays off */
}

void slide(unsigned int v)
{
    B(0xD40E, v);
    B(0xD40F, v >> 8);
}

int main(void)
{
    unsigned int v = 0x1000, start;
    rp_init();
    rp_text(2, 2, "CHIPS READY", 11);
    set_chips();
    for (;;) {
        start = rp_clock();
        while ((unsigned int)(rp_clock() - start) < 10) ;
        slide(v);
        v += 0x101;
    }
}
