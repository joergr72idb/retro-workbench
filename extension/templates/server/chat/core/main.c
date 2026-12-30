/* A chat over a server (server/chat.py): the same C on every machine of this project.
 * The rules for the C in this folder are in retro_platform.h.
 */
#include <string.h>
#include "retro_platform.h"
#include "rp_net.h"
#include "online.h"

#define WIDTH   31
#define TOP     2                       /* the first row of the talk */
#define LINES   16
#define INPUT   (TOP + LINES + 1)
#define MOST    58                      /* characters in a message, two rows of the screen */
#define EVERY   3                       /* seconds between two questions */

static char name[10];
static char talk[LINES][WIDTH + 1];
static char typed[MOST + 2];
static char after[6] = "0";             /* the number of the last message we have */
static char answer[420];                /* the number and at most 12 lines */

static void add_line(const char *s)
{
    unsigned char i;

    for (i = 0; i < LINES - 1; ++i)
        strcpy(talk[i], talk[i + 1]);
    for (i = 0; i < WIDTH && s[i]; ++i)
        talk[LINES - 1][i] = s[i];
    talk[LINES - 1][i] = 0;
}

/* asks for news; says TYPED too when there is something in it. 1 = done, 0 = no answer */
static unsigned char news(unsigned char say)
{
    char *s, *end;
    unsigned char i, changed = 0;
    const char *problem = "";
    int r;

    url(say ? "/say?after=" : "/new?after=");
    url(after);
    if (say) {
        url("&n=");
        url_text(name);
        url("&t=");
        url_text(typed);
    }
    r = url_get(answer, sizeof answer);
    if (r < 0)
        problem = url_error(r);
    rp_text(1, 0, problem, WIDTH);
    if (r < 0)
        return 0;
    for (s = answer, i = 0; *s; s = end, ++i) {
        for (end = s; *end && *end != '\n'; ++end)
            ;
        if (*end)
            *end++ = 0;
        if (i == 0) {
            if (strlen(s) < sizeof after)
                strcpy(after, s);
        } else {
            add_line(s);
            changed = 1;
        }
    }
    if (changed)
        for (i = 0; i < LINES; ++i)
            rp_text(TOP + i, 0, talk[i], WIDTH);
    return 1;
}

static void show_typed(unsigned char n)
{
    typed[n] = '_';
    typed[n + 1] = 0;
    rp_text(INPUT, 0, typed, 30);
    rp_text(INPUT + 1, 0, n < 30 ? typed + n + 1 : typed + 30, 30);
    typed[n] = 0;
}

int main(void)
{
    unsigned char k, n = 0;
    unsigned int start;

    rp_init();
    rp_clear();
    rp_text(0, 0, "CHAT ON " RP_TITLE, WIDTH);
    ask(TOP, "YOUR NAME: ", name, 8);
    rp_text(TOP, 0, "", WIDTH);
    rp_text(INPUT + 3, 0, RP_KEY_NAME ": SEND, Q AND " RP_KEY_NAME ": END", WIDTH);
    news(0);
    show_typed(0);
    start = rp_clock();
    for (;;) {
        k = rp_key();
        if (k == RP_KEY_NONE) {
            /* news only while nothing is being typed: the machine waits for the answer meanwhile */
            if (n == 0 && (unsigned int)(rp_clock() - start) >= EVERY * RP_HZ) {
                news(0);
                start = rp_clock();
            }
            continue;
        }
        if (k == RP_KEY_ENTER && n) {
            if (n == 1 && typed[0] == 'Q')
                break;
            if (news(1))                /* else it stays, to try again */
                n = 0;
            start = rp_clock();
        } else if (k == RP_KEY_DEL && n)
            --n;
        else if (n < MOST && ((k >= 'A' && k <= 'Z') || (k >= 0x20 && k <= 0x40)))
            typed[n++] = k;
        show_typed(n);
    }
    rp_exit();
    return 0;
}
