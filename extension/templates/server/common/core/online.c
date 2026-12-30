#include <string.h>
#include "retro_platform.h"
#include "rp_net.h"
#include "online.h"
#include "server.h"

static char path[220];                 /* a full chat line, every sign as %20 */
static unsigned char used;

static void put(char c)
{
    if (used < sizeof path - 1)
        path[used++] = c;
    path[used] = 0;
}

void url(const char *s)
{
    if (*s == '/')
        used = 0;
    while (*s)
        put(*s++);
}

void url_text(const char *s)
{
    static const char hex[] = "0123456789ABCDEF";
    unsigned char c;

    for (; (c = *s) != 0; ++s)
        if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))
            put(c);
        else if (c >= 0x20 && c <= 0x40) {      /* the same numbers in ASCII and PETSCII */
            put('%');
            put(hex[c >> 4]);
            put(hex[c & 15]);
        }
}

void url_number(unsigned int n)
{
    char d[6];
    unsigned char i = 5;

    d[5] = 0;
    do {
        d[--i] = '0' + n % 10;
        n /= 10;
    } while (n);
    url(d + i);
}

int url_get(char *answer, unsigned int size)
{
    return rp_net_get(SERVER, path, answer, size);
}

const char *url_error(int error)
{
    if (error == RP_NET_NO_DEVICE)
        return "NO NETWORK FOUND";
    if (error == RP_NET_REFUSED)
        return "THE SERVER SAYS NO";
    return "NO ANSWER: SERVER STARTED?";
}

void ask(unsigned char row, const char *question, char *text, unsigned char most)
{
    unsigned char k, n = 0, col = strlen(question);

    rp_text(row, 0, question, col);
    for (;;) {
        text[n] = '_';                          /* the cursor */
        text[n + 1] = 0;
        rp_text(row, col, text, most + 1);
        k = rp_wait_key();
        if (k == RP_KEY_ENTER && n)
            break;
        if (k == RP_KEY_DEL && n)
            --n;
        else if (n < most && ((k >= 'A' && k <= 'Z') || (k >= '0' && k <= '9')))
            text[n++] = k;
    }
    text[n] = 0;
    rp_text(row, col, text, most + 1);
}
