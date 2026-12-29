/* Test of the network calls (template/core/rp_net.h): the core of a project whose main.c is this file, with
 * platform/test/net_server.py running on this computer. Its screen has to be the same on every machine:
 *     NET TEST / TEXT 27 / Hello, Retro! / LINE 2: 100% / MISSING -3 / CUT 5 HELLO / NO SERVER -2 /
 *     ECHO 0123456789 / LONG 600 / DONE
 */
#include "retro_platform.h"
#include "rp_net.h"

#if defined(__MINT__) || defined(__mint__)
#define HOST "10.0.2.2"                 /* Hatari behind the ST kit's SLIP bridge: the PC */
#else
#define HOST "127.0.0.1"
#endif

static char answer[700];

static void number(int n)
{
    char d[7];
    unsigned char i = 6;
    unsigned int u = n < 0 ? -n : n;

    d[6] = 0;
    do {
        d[--i] = '0' + u % 10;
        u /= 10;
    } while (u);
    if (n < 0)
        d[--i] = '-';
    rp_print(" ");
    rp_print(d + i);
    rp_print("\n");
}

int main(void)
{
    int r, n = 0;
    unsigned int start;

    rp_init();
    rp_clear();
    rp_print("NET TEST\n");
    r = rp_net_get(HOST ":6570", "/TEXT", answer, sizeof answer);
    rp_print("TEXT");
    number(r);
    if (r > 0)
        rp_print(answer);
    r = rp_net_get(HOST ":6570", "/NOTHING", answer, sizeof answer);
    rp_print("MISSING");
    number(r);
    r = rp_net_get(HOST ":6570", "/CUT", answer, 6);
    rp_print("CUT");
    number(r);
    rp_print(answer);
    r = rp_net_get(HOST ":6572", "/", answer, sizeof answer);
    rp_print("\nNO SERVER");
    number(r);

    rp_print("ECHO ");
    if (rp_net_open(HOST ":6571") == 0 && rp_net_send("0123456789", 10) == 0) {
        start = rp_clock();
        while (n < 10 && (unsigned int)(rp_clock() - start) < 5 * RP_HZ) {
            r = rp_net_read(answer + n, 10 - n);
            if (r < 0)
                break;
            n += r;
        }
    }
    rp_net_close();
    answer[n] = 0;
    rp_print(answer);
    r = rp_net_get(HOST ":6570", "/LONG", answer, sizeof answer);
    for (n = 0; n < r && answer[n] == 'A' + n % 26; ++n)
        ;
    rp_print(n == r ? "\nLONG" : "\nLONG WRONG AT");
    number(n);
    rp_print("DONE\n");
    rp_wait_key();
    rp_exit();
    return 0;
}
