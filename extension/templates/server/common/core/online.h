/* Questions to the server in server.h, and a line of input. A question is built piece by piece:
 *
 *     url("/ADD?N=");  url_text(name);  url("&S=");  url_number(score);
 *     if (url_get(answer, sizeof answer) < 0) ...
 */
#ifndef ONLINE_H
#define ONLINE_H

void url(const char *s);                /* as it is; a "/" at the start begins a new question */
void url_text(const char *s);           /* what somebody typed: blanks and signs are written as %20 */
void url_number(unsigned int n);
int url_get(char *answer, unsigned int size);   /* asks; as rp_net_get: the length or an error */
const char *url_error(int error);       /* the error in words */

void ask(unsigned char row, const char *question, char *text, unsigned char most);
                                        /* a line of input at row, at least one and at most most characters */
#endif
