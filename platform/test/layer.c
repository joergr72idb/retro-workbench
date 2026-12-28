/* Test of the machine layer (template/core/retro_platform.h): the core of a project whose main.c is
 * this file. Its screen is the same on every machine, so shot.txt can be compared.
 *   1. text at fixed places: the four corners, cut off at the right edge, rp_print goes on ("ABC")
 *   2. joystick: every change as a letter, U D L R, F = fire, a dot = let go, until RETURN
 *   3. clock: the time between that RETURN and the next one in tenths of a second
 */
#include "retro_platform.h"

static void number(unsigned int n)
{
    char d[6];
    unsigned char i = 5;

    d[5] = 0;
    do {
        d[--i] = '0' + n % 10;
        n /= 10;
    } while (n);
    rp_print(d + i);
}

int main(void)
{
    static char letter[2];
    unsigned char now, last = 0, k;
    unsigned int start;

    rp_init();
    rp_clear();
    rp_print("\n\nLAYER TEST\nA");
    rp_text(0, 0, "TOP LEFT", 12);
    rp_print("B");
    rp_text(RP_ROWS - 1, RP_COLS - 12, "BOTTOM RIGHT IS CUT OFF", 40);
    rp_text(0, RP_COLS - 9, "TOP RIGHT", 9);
    rp_text(RP_ROWS - 1, 0, "XXXXXXXXXXXXXX", 14);
    rp_text(RP_ROWS - 1, 0, "BOTTOM LEFT", 14);
    rp_text(RP_ROWS, 0, "NOWHERE", 7);
    rp_print("C\nSTICK ");
    for (;;) {
        rp_clock();
        k = rp_key();
        if (k == RP_KEY_ENTER)
            break;
        now = rp_fire() ? 5 : rp_stick();
        if (now != last) {
            letter[0] = ".UDLRF"[now];
            rp_print(letter);
            last = now;
        }
    }
    start = rp_clock();
    rp_print("\nTENTHS ");
    while (rp_key() != RP_KEY_ENTER)
        rp_clock();
    start = rp_clock() - start;
    number((unsigned int)(start * 10UL / RP_HZ));
    rp_print("\nEND\n");
    rp_exit();
    return 0;
}
