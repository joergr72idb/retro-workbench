/* Where the server is. The emulators reach it on this computer. For real machines start the server with
 * --lan: it prints the line to put here, for example #define SERVER "192.168.1.20:6580" */
#ifndef SERVER_H
#define SERVER_H

#if defined(__MINT__) || defined(__mint__)
#define SERVER "10.0.2.2:6580"          /* the computer, seen from the Atari ST's emulator */
#else
#define SERVER "127.0.0.1:6580"
#endif

#endif
