/* The program of the inspector's test (inspect.js): variables that change and a function to
 * stop in. score is visible outside, lives is not (static), so both kinds of names are tried. */
#include "retro_platform.h"

unsigned int score = 0;
static unsigned char lives = 3;

#ifdef __GNUC__                 /* else GCC builds it into main: no call, no stop */
void tick(unsigned char step) __attribute__((noinline));
#endif

void tick(unsigned char step)
{
    score += step;
    if (score % 100 == 0)
        lives = (lives + 1) & 7;
}

int main(void)
{
    rp_init();
    rp_print("INSPECT ME\n");
    while (rp_key() != RP_KEY_ESC)
        tick(1);
    rp_exit();
    return lives;
}
