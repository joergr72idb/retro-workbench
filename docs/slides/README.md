# The talk: Retro Workbench

An English talk of about 30 minutes, made from [the handbook](../HANDBOOK.md): 17 slides with speaker notes. One small program
gives two results on two machines, and the slides follow it to the cause.

- [retro-workbench.pdf](retro-workbench.pdf): to read
- [retro-workbench.pptx](retro-workbench.pptx): to present and change, with the speaker notes

Everything in the deck comes from `build_slides.py`. Change it there, not in the .pptx, and build again:

```sh
python3 -m venv .venv && .venv/bin/pip install python-pptx Pillow
.venv/bin/python build_slides.py
soffice --headless --convert-to pdf retro-workbench.pptx
```

`assets/` has the two screens of the example and photos from Quest of the Four; the other pictures are the handbook's.
The notes mark two places for a live demo: New project with Verify, and the inspector.
