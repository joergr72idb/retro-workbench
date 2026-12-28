# The machine layer: draft 1

**What is in use (2026-12-28):** the kits' `make new` gives every new project a part of this draft,
the file [../template/core/retro_platform.h](../template/core/retro_platform.h), with a tested
`platform.c` for all nine machines: `rp_init`, `rp_exit`, `rp_clear`, `rp_print`, `rp_key`,
`rp_wait_key` (since 2026-12-22) and `rp_text`, `rp_clock` + `RP_HZ`, `rp_stick`, `rp_fire`, `rp_colour`,
`rp_shape`, `rp_tone` (since 2026-12-28). Where that file and the draft differ, that file counts.
[test/layer.c](test/layer.c) and [test/show.c](test/show.c) (colours, own characters, sound) check the
calls; their text is the same on every machine. The draft's `rp_define_char` became `rp_shape`, its
`rp_beep` became `rp_tone`. Still only in the draft: attributes (inverse), the wire text calls, `rp_putc`,
`rp_cursor`.

[`retro_platform.h`](retro_platform.h) is the interface between a project's portable C core
(`core/`) and each machine's layer (`platforms/<machine>/platform.c`). It is decision 4 in
[CONCEPT.md](../CONCEPT.md): drafted by Claude on 2026-12-17, for review. Written before any
program used it.

## Where it comes from

Two programs already run one C core on many machines. The draft keeps what both have and gives it
one name (`rp_`):

| retro_platform.h | Retro Game Battle (`rgb_platform.h`) | Quest of the Four (`quest_platform.h`) |
|---|---|---|
| `rp_init` | `plat_init` | `plat_init` |
| `rp_clock`, `RP_HZ` | - | `plat_clock`, `PLAT_HZ` |
| `rp_clear`, `rp_print`, `rp_putc` | `plat_clear`, `plat_print`, `plat_putc` | `plat_clear`, `plat_print` |
| `rp_cursor` | `plat_cursor` | - |
| `rp_text` | - | `plat_text` |
| `rp_char` + attributes | - | `plat_cell` (game-specific: tiles and figures) |
| `rp_key`, `rp_wait_key` | `plat_getkey` (waits), `plat_input` | `plat_key`, `plat_wait_key` |
| `rp_stick`, `rp_fire` | inside `plat_input` | `plat_stick`, `plat_fire` |
| `RP_ID`, `RP_TITLE`, `RP_PETSCII`, `RP_POLL_GAP` | `PLAT_ID`, `PLAT_TITLE`, `PLAT_PETSCII` | `PLAT_ID`, `PLAT_TITLE`, `PLAT_PETSCII`, `PLAT_POLL_GAP` |
| network: fujinet-lib's six calls | the same | the same |

New in the draft (neither program has it yet): `rp_exit`, `rp_define_char`, `rp_beep`, `rp_wire_out`/
`rp_wire_in` (both programs convert inside the core today), `RP_COLS`/`RP_ROWS`, `RP_HAS_COLOUR`,
`RP_HAS_SOUND`, `RP_MACHINE`, `RP_KEY_NAME`.

Game-specific parts stay in the games: Quest's map cells, tiles and figures (`plat_cell`,
`PLAT_TILE`), RGB's controls text. A game builds them on `rp_char` and `rp_define_char`.

## Questions for the review

1. **Screen size.** The ZX Spectrum has 32 columns, the PC 80, the rest 40. Should the core adapt to
   `RP_COLS`, or should every platform offer at least 40x24 (the ZX with a narrow font, as Quest's
   ZX client may already do)?
2. **Attributes.** Inverse is the only one every machine shows. Is a colour index 0-7 enough, or do
   we need foreground and background?
3. **`rp_define_char`.** The Apple II has no redefinable characters, the PC (text mode) and the QL
   neither, easily. Keep it with "returns 0", or leave it to the games?
4. **Network.** fujinet-lib's calls stay outside the header (they are a library API of their own).
   Fine, or wrap them as `rp_net_*` so a machine without fujinet-lib does not have to imitate its
   devicespec strings?
5. **Keys.** Cursor keys and the stick share codes 1-4, as in both programs. Should a project be
   able to tell them apart?
6. **Assembler projects** (decision 2) do not use this header. Do they need anything from it, e.g.
   the same `RP_HZ` clock idea as a convention?

Once it is agreed: move Retro Game Battle's four clients onto it first (smallest), then Quest of the
Four's eight, and make it the template for new projects.
