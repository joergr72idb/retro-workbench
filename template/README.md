# The start of a new project

`core/` is what every kit's `make new` puts into a new project's `core/` folder (in VS Code:
**Retro Workbench: New project**, which calls the kits' `make new` and writes the project file):

- `main.c` - says hello with the machine's name and counts keys until RETURN (or ENTER);
- `retro_platform.h` - the calls the program may use: the start subset of the machine layer
  draft ([platform/](../platform/README.md)) with the same `rp_` names, and the rules for C that
  builds on every kit's compiler.
- `rp_net.h`, `rp_net.c`, `rp_net.mk` - the network, for a program that includes `rp_net.h`; without it nothing is
  added. Test: `platform/test/net.c` as `core/main.c`, with `platform/test/net_server.py` running.

`update-core.sh` is run by `make new` in a project that exists already: a `retro_platform.h` that an older kit
wrote and nobody changed becomes the new one. **When `retro_platform.h` changes, add the released
version's `cksum` there first** (the unit test reminds you).

This folder is the master copy. The kits carry their own copy in `template/core/`, so that each one
works without the workbench. After a change here:

```sh
tools/sync-template.sh      # copies core/ into every kit with make new, shows which changed
extension/tools/test.sh     # fails while a kit's copy differs
```

Then build and shoot the template in every kit you changed before committing them. Each kit's
machine layer and project Makefile are in the kit (`template/platforms/<machine>/`); the kits'
README sections "A new project: `make new`" describe them.
