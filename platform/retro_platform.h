/* Retro Workbench - the machine layer: what each machine's platform.c provides to a shared core.
 *
 * DRAFT 1 (2026-12-17), for review. Drawn from the two programs that already run one C core on
 * many machines: Retro Game Battle (clients/common/rgb_platform.h, 4 machines) and Quest of the
 * Four (clients/common/quest_platform.h, 8 clients). Nothing uses this file yet.
 *
 * A project has
 *     core/                    portable C: the program itself, only calls listed here
 *     platforms/<machine>/     platform.c (these functions) + platform.h (the defines below)
 * and each machine's Makefile compiles core/ together with its platform.c, using that machine's
 * development kit (the kit's retrokit.json says which compiler and how to run it).
 *
 * ---- Rules for core/ (all eight compilers: cc65, SDCC, z88dk, Open Watcom, GCC m68k, C68) ----
 *   - C89 plus // comments is not safe everywhere: use only C89. Declare variables at block start.
 *   - Types: unsigned char (0-255) and unsigned int (0-65535) for values; never assume int is 16 or
 *     32 bits (16 on cc65/SDCC/z88dk/Watcom small, 32 on GCC m68k and C68). No float, no long
 *     arithmetic in loops (slow on 8 bits), no recursion, no malloc: static buffers.
 *   - No stdio (printf costs kilobytes on 8 bits): text goes through rp_print/rp_text.
 *   - Text in core/ is UPPER CASE ASCII literals. On the C64 the compiler stores literals as
 *     PETSCII: RP_PETSCII is defined there, and rp_* functions accept both.
 *   - Keep it small: the smallest machines leave about 20-30 KB for program and data.
 *
 * ---- platform.h defines ------------------------------------------------------------------------
 *   RP_MACHINE      the machine name from NAMING.md, e.g. "atari-xl", "c64", "zx-spectrum"
 *   RP_ID           short upper case id for protocols, e.g. "ATARI", "C64", "CPC", "APPLE2"
 *   RP_TITLE        one line describing the build, e.g. "ATARI XL/XE + FUJINET"
 *   RP_COLS         text columns of the screen (32 ZX Spectrum, 40 most, 80 PC)
 *   RP_ROWS         text rows (24 or 25)
 *   RP_HZ           how often rp_clock() counts per second (50, 60, 100, ...)
 *   RP_PETSCII      (C64 only) literals are PETSCII: rp_wire_out/rp_wire_in convert
 *   RP_POLL_GAP     (optional) clock counts between two network polls, for slow buses (Atari: 2)
 *   RP_HAS_COLOUR   (optional) rp_attr() colours work; without it only RP_ATTR_INVERSE is shown
 *   RP_HAS_SOUND    (optional) rp_beep() makes a sound; without it it does nothing
 *   RP_KEY_NAME     what the RETURN key is called on this keyboard, e.g. "RETURN", "ENTER"
 *   SERVER_HOST, SERVER_PORT, PLAYER_NAME   network defaults, set by the Makefile (strings)
 */
#ifndef RETRO_PLATFORM_H
#define RETRO_PLATFORM_H

#include "platform.h"

/* ---- start ------------------------------------------------------------------------------------ */

/* Set up screen, keyboard, joystick and the clock; look for the network device.
   Returns RP_OK, or RP_OK | RP_NO_NETWORK when the program can run but has no network. */
#define RP_OK          1
#define RP_NO_NETWORK  2
unsigned char rp_init(void);

/* Back to the machine's own state before the program ends (screen mode, character set, vectors). */
void rp_exit(void);

/* ---- time ------------------------------------------------------------------------------------- */

unsigned int rp_clock(void);        /* counts up RP_HZ times per second, wraps at 65535 */
                                    /* (Apple II: counted while polling - runs slow when busy) */

/* ---- text console: a scrolling screen of RP_COLS x RP_ROWS ---------------------------------- */

void rp_clear(void);                /* clear the screen, cursor top left */
void rp_print(const char *s);       /* at the cursor; '\n' starts a new line, scrolls at the bottom */
void rp_putc(char c);
void rp_cursor(unsigned char on);   /* show or hide the cursor */

/* ---- text grid: fixed positions, for game and status screens -------------------------------- */

void rp_text(unsigned char row, unsigned char col, const char *s, unsigned char width);
                                    /* s at row/col, then blanks up to width characters */
void rp_char(unsigned char row, unsigned char col, unsigned char c, unsigned char attr);
                                    /* one character with an attribute (below) */
#define RP_ATTR_NORMAL   0
#define RP_ATTR_INVERSE  0x80       /* every machine can show this */
#define RP_ATTR_COLOUR(n) ((n) & 0x07)  /* 0-7, machine palette; ignored without RP_HAS_COLOUR */

/* Optional, in platform.h: macros for the hot path, where a call per character is too slow
   (cc65: about 1 ms per call on the Atari). Quest of the Four uses PLAT_ROW/PLAT_TILE for this.
   Without them the core calls rp_char. */

/* User-defined characters: 8 bytes, top row first, bit 7 = left. Returns the code to use with
   rp_char, or 0 when the machine has no redefinable characters (Apple II: use ASCII instead). */
unsigned char rp_define_char(unsigned char slot, const unsigned char *bitmap);

/* ---- keyboard and joystick (no waiting unless the name says so) ------------------------------ */

#define RP_KEY_NONE    0
#define RP_KEY_UP      1            /* cursor keys, as the same codes as the stick */
#define RP_KEY_DOWN    2
#define RP_KEY_LEFT    3
#define RP_KEY_RIGHT   4
#define RP_KEY_ENTER   13
#define RP_KEY_DEL     8
#define RP_KEY_ESC     27
/* everything else: the character, upper case ASCII */

unsigned char rp_key(void);         /* the next key typed, or RP_KEY_NONE */
unsigned char rp_wait_key(void);    /* waits for a key; never returns a joystick move */

#define RP_STICK_CENTRE 0           /* 1-4 = up, down, left, right (as RP_KEY_UP..RIGHT) */
unsigned char rp_stick(void);       /* joystick 1 (or the machine's main one), no waiting */
unsigned char rp_fire(void);        /* 1 while fire (or space, on machines without a joystick) is held */

/* ---- sound ------------------------------------------------------------------------------------- */

void rp_beep(unsigned char kind);   /* 0 = short beep, 1 = alarm; nothing without RP_HAS_SOUND */

/* ---- network ----------------------------------------------------------------------------------- */
/* Not in this file: the core uses fujinet-lib's network calls directly -
       network_init, network_open, network_status, network_read_nb, network_write, network_close
   with fujinet-lib's devicespec strings ("N:TCP://host:port/"). They come from fujinet-lib (Atari
   XL, C64, Apple II, PC), from a fujinet-lib compatible layer (CPC + M4, ZX Spectrum + Spectranet),
   or from the platform itself (Atari ST: over its serial bridge; QL: its own network layer).
   A machine without a network leaves them out and rp_init returns RP_NO_NETWORK. */

/* Wire text: lines to and from the network are ASCII. With RP_PETSCII the platform converts. */
void rp_wire_out(char *line);       /* literal text -> ASCII, in place */
void rp_wire_in(char *line);        /* ASCII -> what rp_print shows, in place */

#endif
