/* Test of the machine layer's colours, own characters, sound and letter keys: the core of a project whose
 * main.c is this file. The text is the same on every machine (shot.txt); the picture and the recorded sound
 * are for eyes and ears.
 *   1. six lines, each in its colour, and next to them two own characters (a chip and a ball)
 *   2. a scale from C3 to C6 in 4 steps, then noise: half a second each, 1/5 second of silence between
 *   3. waits for the key A, says A OK (letters must be what 'A' is in C), ends with RETURN
 */
#include "retro_platform.h"

static void play(unsigned char note, unsigned int counts)
{
    unsigned int start = rp_clock(), heard = start - 1, now;

    for (;;) {
        now = rp_clock();
        if (now == heard)
            continue;
        heard = now;
        if ((unsigned int)(now - start) >= counts)
            break;
        rp_tone(note);
    }
}

int main(void)
{
    static const char *const names[6] = { "WHITE", "RED", "GREEN", "YELLOW", "CYAN", "MAGENTA" };
    static const unsigned char chip[8] = { 0x3C, 0xFF, 0x3C, 0xFF, 0x3C, 0xFF, 0x3C, 0x00 };
    static const unsigned char ball[8] = { 0x3C, 0x7E, 0xFF, 0xFF, 0xFF, 0xFF, 0x7E, 0x3C };
    static const unsigned char notes[5] = { 48, 60, 72, 84, RP_NOISE };
    unsigned char i, k;

    rp_init();
    rp_colour(RP_GREEN);
    rp_shape('#', chip);
    rp_colour(RP_RED);
    rp_shape('*', ball);
    rp_clear();
    for (i = 0; i < 6; ++i) {
        rp_colour(i);
        rp_text(i + 1, 2, names[i], 8);
        rp_text(i + 1, 12, "#*#", 3);
    }
    rp_colour(RP_WHITE);
    rp_print("\n\n\n\n\n\n\n\nSOUND\n");
    for (i = 0; i < 5; ++i) {
        play(notes[i], RP_HZ / 2);
        play(0, RP_HZ / 5);
    }
    rp_tone(0);
    rp_print("PRESS A\n");
    for (;;) {
        k = rp_key();
        if (k == 'A')
            rp_print("A OK\n");
        if (k == RP_KEY_ENTER)
            break;
        rp_clock();
    }
    rp_print("END\n");
    rp_exit();
    return 0;
}
