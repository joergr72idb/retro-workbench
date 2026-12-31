#!/usr/bin/env python3
"""The talk about the Retro Workbench as code (python-pptx): retro-workbench.pptx beside this file.

    python3 -m venv .venv && .venv/bin/pip install python-pptx Pillow
    .venv/bin/python build_slides.py
    soffice --headless --convert-to pdf retro-workbench.pptx

It follows ../HANDBOOK.md; its numbers and pictures come from there and from real runs. Speaker notes are on every slide.
Fonts: Courier New and Arial (Liberation Mono and Sans on Linux have the same widths).
"""
from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Inches, Pt

HERE = Path(__file__).resolve().parent
ASSETS, IMAGES, EXAMPLES = HERE / "assets", HERE.parent / "images", HERE.parent.parent / "examples"
CODE_BG = RGBColor(0x0A, 0x0C, 0x12)
CODE_LINE = RGBColor(0x27, 0x2C, 0x42)
BG = RGBColor(0x12, 0x14, 0x1C)
PANEL = RGBColor(0x1E, 0x22, 0x33)
PANEL2 = RGBColor(0x27, 0x2C, 0x42)
TEXT = RGBColor(0xED, 0xED, 0xED)
MUTED = RGBColor(0xA3, 0xAB, 0xBD)
AMBER = CODE_AMBER = RGBColor(0xF2, 0xA3, 0x3A)
GREEN = CODE_GREEN = RGBColor(0x5B, 0xD3, 0x8E)
CODE_MUTED = MUTED
RED = RGBColor(0xF2, 0x7A, 0x6A)
HEAD, BODY = "Courier New", "Arial"
W = 13.333

prs = Presentation()
prs.slide_width, prs.slide_height = Inches(W), Inches(7.5)
prs.core_properties.title = "Retro Workbench: one program, nine machines"
prs.core_properties.author = "joergr72idb"
LAYOUT = prs.slide_layouts[5]          # Title Only: every slide has a real title (outline view, screen readers)
page = 0


def text(slide, x, y, w, h, runs, size=18, color=TEXT, font=BODY, bold=False,
         align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, name=None, spacing=None):
    """runs: a string, or a list of paragraphs; a paragraph is a string or a list of
    (text, {options}) runs."""
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if name:
        box.name = name
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    paras = runs if isinstance(runs, list) else [runs]
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        if spacing:
            p.space_after = Pt(spacing)
        parts = para if isinstance(para, list) else [(para, {})]
        for t, opt in parts:
            r = p.add_run()
            r.text = t
            f = r.font
            f.size = Pt(opt.get("size", size))
            f.bold = opt.get("bold", bold)
            f.italic = opt.get("italic", False)
            f.name = opt.get("font", font)
            f.color.rgb = opt.get("color", color)
    return box


def bullets(slide, x, y, w, h, items, size=18, color=TEXT, gap=10, bullet_color=AMBER):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(gap)
        pPr = p._p.get_or_add_pPr()
        pPr.set("marL", str(Emu(Inches(0.32))))
        pPr.set("indent", str(-Emu(Inches(0.32))))
        buClr = pPr.makeelement(qn("a:buClr"), {})
        clr = buClr.makeelement(qn("a:srgbClr"), {"val": str(bullet_color)})
        buClr.append(clr)
        pPr.append(buClr)
        buFont = pPr.makeelement(qn("a:buFont"), {"typeface": "Arial"})
        pPr.append(buFont)
        buChar = pPr.makeelement(qn("a:buChar"), {"char": "▸"})
        pPr.append(buChar)
        parts = item if isinstance(item, list) else [(item, {})]
        for t, opt in parts:
            r = p.add_run()
            r.text = t
            r.font.size = Pt(opt.get("size", size))
            r.font.bold = opt.get("bold", False)
            r.font.name = opt.get("font", BODY)
            r.font.color.rgb = opt.get("color", color)
    return box


def rect(slide, x, y, w, h, fill=PANEL, line=None, radius=0.08, shape=MSO_SHAPE.ROUNDED_RECTANGLE,
         name=None):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if name:
        s.name = name
    s.shadow.inherit = False
    if fill is None:
        s.fill.background()
    else:
        s.fill.solid()
        s.fill.fore_color.rgb = fill
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line
        s.line.width = Pt(1.5)
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = radius
    s.text_frame.text = ""
    return s


def chip(slide, x, y, label, fill=AMBER, color=BG, w=None, size=16):
    w = w or (0.25 + 0.135 * len(label) * size / 16)
    s = rect(slide, x, y, w, 0.42, fill=fill, radius=0.5)
    tf = s.text_frame
    tf.margin_left = tf.margin_right = Inches(0.08)
    tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = label
    r.font.size = Pt(size)
    r.font.bold = True
    r.font.name = HEAD
    r.font.color.rgb = color
    return w


def screen(slide, path, x, y, w, h, caption=None, pad=0.12, crop=None):
    """An image inside a rounded 'monitor' frame, fitted (contain) into x,y,w,h; crop: (left, top, width, height) in its pixels."""
    fullw, fullh = Image.open(path).size
    cx, cy, iw, ih = crop or (0, 0, fullw, fullh)
    cap_h = 0.4 if caption else 0
    aw, ah = w - 2 * pad, h - 2 * pad - cap_h
    scale = min(aw / iw, ah / ih)
    pw, ph = iw * scale, ih * scale
    fw, fh = pw + 2 * pad, ph + 2 * pad
    fx, fy = x + (w - fw) / 2, y + (h - cap_h - fh) / 2
    rect(slide, fx, fy, fw, fh, fill=PANEL2, line=AMBER, radius=0.05)
    pic = slide.shapes.add_picture(str(path), Inches(fx + pad), Inches(fy + pad), Inches(pw), Inches(ph))
    pic.name = Path(path).stem
    pic.crop_left, pic.crop_top = cx / fullw, cy / fullh
    pic.crop_right, pic.crop_bottom = 1 - (cx + iw) / fullw, 1 - (cy + ih) / fullh
    if caption:
        text(slide, x, fy + fh + 0.1, w, 0.35, caption, size=14, color=MUTED,
             align=PP_ALIGN.CENTER)
    return fx, fy, fw, fh


def code(slide, x, y, w, h, lines, size=15):
    rect(slide, x, y, w, h, fill=CODE_BG, line=CODE_LINE, radius=0.04)
    paras = []
    for ln in lines:
        if ln.startswith("$ "):
            paras.append([("$ ", {"color": CODE_AMBER}), (ln[2:], {"color": CODE_GREEN})])
        elif ln.startswith("# "):
            paras.append([(ln, {"color": CODE_MUTED})])
        else:
            paras.append([(ln, {"color": CODE_GREEN})])
    text(slide, x + 0.3, y + 0.25, w - 0.6, h - 0.5, paras, size=size, font=HEAD, spacing=4)


def arrow(slide, x1, y1, x2, y2, color=AMBER):
    c = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.rgb = color
    c.line.width = Pt(2.25)
    ln = c.line._get_or_add_ln()
    tail = ln.makeelement(qn("a:tailEnd"), {"type": "triangle", "w": "med", "len": "med"})
    ln.append(tail)
    return c


def flow_box(slide, x, y, w, h, title, sub=None, fill=PANEL, title_color=AMBER):
    rect(slide, x, y, w, h, fill=fill, radius=0.1)
    paras = [[(title, {"bold": True, "color": title_color, "font": HEAD, "size": 17})]]
    if sub:
        paras.append([(sub, {"size": 14, "color": MUTED})])
    text(slide, x + 0.15, y, w - 0.3, h, paras, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE,
         spacing=2)


def new_slide(title, notes, hide_footer=False):
    global page
    page += 1
    s = prs.slides.add_slide(LAYOUT)
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = BG
    t = s.shapes.title
    t.left, t.top, t.width, t.height = Inches(0.6), Inches(0.4), Inches(W - 1.2), Inches(0.8)
    tf = t.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.LEFT
    r = p.add_run()
    r.text = title
    r.font.size, r.font.bold, r.font.name, r.font.color.rgb = Pt(32), True, HEAD, TEXT
    if not hide_footer:
        text(s, 0.6, 7.0, 6, 0.3, "Retro Workbench", size=10, color=MUTED)
        text(s, W - 1.6, 7.0, 1.0, 0.3, str(page), size=10, color=MUTED, align=PP_ALIGN.RIGHT)
    s.notes_slide.notes_text_frame.text = notes
    return s


def table(s, x, y, w, widths, rows, size=14, rh=0.46, paint=None):
    t = s.shapes.add_table(len(rows), len(widths), Inches(x), Inches(y), Inches(w), Inches(rh * len(rows))).table
    t._tbl.tblPr.find(qn("a:tableStyleId")).text = "{2D5ABB26-0587-4C30-8999-92F81FD0307C}"      # no style, no grid
    for i, cw in enumerate(widths):
        t.columns[i].width = Inches(cw)
    for r, row in enumerate(rows):
        t.rows[r].height = Inches(rh)
        for c, v in enumerate(row):
            cell = t.cell(r, c)
            cell.fill.solid()
            cell.fill.fore_color.rgb = PANEL2 if r == 0 else (PANEL if r % 2 else BG)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_top = cell.margin_bottom = 0
            cell.margin_left = cell.margin_right = Inches(0.1)
            p = cell.text_frame.paragraphs[0]
            run = p.add_run()
            run.text = v
            run.font.size, run.font.name = Pt(size), HEAD if r == 0 else BODY
            run.font.bold = r == 0 or c == 0
            run.font.color.rgb = (paint(r, c, v) if paint else None) or (AMBER if r == 0 else TEXT)
            if paint and c:
                p.alignment = PP_ALIGN.CENTER


def alt(s, texts):
    """Alternative texts for the slide's pictures, in their order."""
    pics = [x for x in s.shapes if x.shape_type == 13]
    assert len(pics) == len(texts), (page, len(pics))
    for x, t in zip(pics, texts):
        x._element.nvPicPr.cNvPr.set("descr", t)


B = {"bold": True}
MONO = {"font": HEAD, "color": GREEN}

# ---------------------------------------------------------------- title
s = new_slide("Retro Workbench", (
    "Welcome. This talk is about writing software for computers from the 1980s and 90s with today's tools. One C program, up "
    "to nine machines, and a workbench that tells me when one of them breaks. The picture is Quest of the Four, a network "
    "game, running on all nine machines at once."), hide_footer=True)
t = s.shapes.title
t.left, t.top, t.width, t.height = Inches(0.7), Inches(1.5), Inches(5.0), Inches(1.7)
t.text_frame.paragraphs[0].runs[0].font.size = Pt(48)
t.text_frame.paragraphs[0].runs[0].font.color.rgb = AMBER
text(s, 0.7, 3.4, 4.9, 1.0, ["One program,", "nine machines"], size=26, font=HEAD, bold=True)
text(s, 0.7, 4.6, 4.7, 1.0, "Software for old computers, with VS Code, emulators and automatic tests", size=18, color=MUTED)
text(s, 0.7, 6.3, 5, 0.4, "github.com/joergr72idb", size=16, font=HEAD, color=GREEN)
screen(s, EXAMPLES / "vscode-quest-of-the-four.png", 5.9, 1.2, 6.9, 5.0, "Quest of the Four: nine machines, built and checked in VS Code")
alt(s, ["VS Code with the Retro Workbench: the screens of nine machines side by side"])

# ---------------------------------------------------------------- the riddle
s = new_slide("Same C program, two results", (
    "Start with a riddle. A tiny game: every level is worth more points than the last. 2500, 5000, 7500, 10000, 12500. That "
    "makes 37500. The Atari ST agrees. The C64 says minus 28036. Same source, not one line different. Ask the audience who "
    "knows why. The answer comes in a few slides, and we'll find it with the workbench."))
screen(s, ASSETS / "score-atari-st.png", 0.6, 1.4, 5.8, 4.4, crop=(76, 50, 304, 228))
screen(s, ASSETS / "score-c64.png", 6.95, 1.4, 5.8, 4.4, crop=(16, 20, 176, 132))
text(s, 0.6, 5.85, 5.8, 0.4, "Atari ST", size=16, color=MUTED, align=PP_ALIGN.CENTER)
text(s, 6.95, 5.85, 5.8, 0.4, "Commodore 64", size=16, color=MUTED, align=PP_ALIGN.CENTER)
text(s, 0.6, 6.25, 5.8, 0.6, "37500", size=30, font=HEAD, bold=True, color=GREEN, align=PP_ALIGN.CENTER)
text(s, 6.95, 6.25, 5.8, 0.6, "-28036", size=30, font=HEAD, bold=True, color=RED, align=PP_ALIGN.CENTER)
alt(s, ["Atari ST screen, last score 37500", "C64 screen, last score -28036"])

# ---------------------------------------------------------------- what it is
s = new_slide("A thin layer over nine kits", (
    "The workbench is an extension for VS Code and quite thin. The work is done by nine development kits, one per machine: "
    "compiler, emulator, network emulation, headless screenshots. Every kit has the same commands and also works alone in a "
    "terminal. The workbench finds the kits next to the project and drives them. Most of what you see is other people's "
    "work: cc65, VICE, Hatari, FujiNet and many more."))
flow_box(s, 0.6, 1.55, 12.13, 1.0, "Retro Workbench", "an extension for VS Code: one button for all machines")
for i, (a, b) in enumerate([("make", "builds"), ("make run", "opens the emulator"), ("make shot", "runs without a window"), ("make mcp", "opens it for debugging")]):
    x = 0.6 + i * 3.11
    arrow(s, x + 1.4, 2.6, x + 1.4, 3.1)
    flow_box(s, x, 3.15, 2.8, 0.95, a, b, fill=PANEL2, title_color=GREEN)
text(s, 0.6, 4.55, 12.1, 0.4, "Nine kits, each with compiler, emulator and network", size=18, font=HEAD, bold=True, color=AMBER)
for i, m in enumerate(["Atari XL", "C64", "Apple II", "CPC", "Spectrum", "Atari ST", "Amiga", "QL", "PC"]):
    chip(s, 0.6 + i * 1.36, 5.15, m, fill=PANEL2, color=TEXT, w=1.25, size=12)
text(s, 0.6, 6.0, 12.1, 0.5, "Every kit also works on its own, in a terminal.", size=18, color=MUTED)

# ---------------------------------------------------------------- the machines
s = new_slide("Nine machines, one pattern", (
    "Four processor families, six compilers, nine emulators, four ways onto the network. For the user they all behave the same. Don't read "
    "the table out: pick the machine the audience knows best."))
table(s, 0.6, 1.45, 12.13, [3.0, 1.7, 2.7, 2.53, 2.2], [
    ["Machine", "CPU", "Compiler", "Emulator", "Network"],
    ["Atari XL/XE", "6502", "cc65", "atari800", "FujiNet"],
    ["Commodore 64", "6510", "cc65", "VICE", "FujiNet"],
    ["Apple II", "65C02", "cc65", "FujiNet Go", "FujiNet"],
    ["Schneider CPC", "Z80", "SDCC", "CPCSyntaxError", "M4 board"],
    ["ZX Spectrum", "Z80", "z88dk", "Fuse", "Spectranet"],
    ["Atari ST", "68000", "GCC", "Hatari", "STinG"],
    ["Commodore Amiga", "68000", "GCC", "FS-UAE", "FujiNet"],
    ["Sinclair QL", "68008", "C68", "sQLux", "FujiNet (emulator)"],
    ["IBM PC/AT", "80286", "Open Watcom", "86Box", "FujiNet"]], size=15, rh=0.53)

# ---------------------------------------------------------------- start
s = new_slide("From nothing to the first program", (
    "Four steps. The script gets a separate VS Code with the workbench in it, so nothing in your own VS Code changes. Get "
    "kits clones the kits you tick and offers to set them up: a kit builds its tools once, from a minute to about half an "
    "hour. New project writes a hello program. Verify runs it everywhere. LIVE DEMO, if there is time: New project with two "
    "machines, then Verify."))
steps = [("Install", "One script gets VS Code with the workbench"), ("Get kits", "Tick your machines; each kit is set up once"),
         ("New project", "One hello program for all of them"), ("Verify all", "Build, run and photograph every machine")]
for i, (a, b) in enumerate(steps):
    x = 0.6 + i * 3.11
    rect(s, x, 1.55, 2.8, 2.35, fill=PANEL)
    text(s, x + 0.25, 1.7, 2.3, 0.6, str(i + 1), size=32, font=HEAD, bold=True, color=AMBER)
    text(s, x + 0.25, 2.3, 2.3, 0.4, a, size=19, font=HEAD, bold=True)
    text(s, x + 0.25, 2.8, 2.35, 1.0, b, size=15, color=MUTED)
    if i < 3:
        arrow(s, x + 2.83, 2.7, x + 3.09, 2.7)
code(s, 0.6, 4.3, 12.13, 1.25, ["$ curl -O https://raw.githubusercontent.com/joergr72idb/retro-getting-started/main/get-workbench.sh", "$ sh get-workbench.sh"], size=13)
text(s, 0.6, 5.95, 12.1, 0.5, [[("Start with one or two kits: ", B), ("all nine take about 16 GB.", {"color": MUTED})]], size=18)

# ---------------------------------------------------------------- verify
s = new_slide("Verify all: every screen side by side", (
    "This is the button I use most. It builds the program for every machine, runs each one in a hidden emulator, takes a "
    "screenshot and reads the text from the screen. Left the machines, in the middle the one source file, right the results "
    "with size and free memory."))
screen(s, IMAGES / "workbench-verify-all.png", 0.6, 1.35, 12.13, 5.45, "One main.c, four machines, one click")
alt(s, ["VS Code: the list of machines, core/main.c, and the screens of Atari XL, C64, CPC and ZX Spectrum"])

# ---------------------------------------------------------------- core and platform
s = new_slide("One core, a thin layer per machine", (
    "How can one program run everywhere? The program in core knows no hardware. It only calls functions that begin with rp_. "
    "Each machine brings its own version of them, already written. The rules are few, and the second one is the hint for "
    "our riddle: an int is not the same size everywhere."))
code(s, 0.6, 1.5, 6.3, 3.3, ["# core/main.c: the same for all machines", "for (level = 1; level <= 5; level++) {", '    rp_print("PRESS A KEY\\n");', "    rp_wait_key();",
                             "    score += level * 2500;", '    rp_print("SCORE ");', "    print_number(score);", "}"], size=16)
rect(s, 0.6, 5.1, 6.3, 1.45, fill=PANEL)
text(s, 0.9, 5.25, 5.8, 1.2, [[("platforms/c64/  platforms/atari-st/", MONO)], [("text, colour, own characters, sound, keys, joystick and time, ready for each machine", {})]], size=16, spacing=5)
text(s, 7.4, 1.5, 5.3, 0.5, "Few rules keep it portable", size=20, font=HEAD, bold=True, color=AMBER)
bullets(s, 7.4, 2.2, 5.3, 4.2, [
    "Variables at the start of a block, no // comments",
    [("int has 16 bits ", {"bold": True, "color": AMBER}), ("on the 8-bit machines and the PC, 32 on the Atari ST, Amiga and QL", {})],
    "Text in capitals, at most 31 characters a line",
    "No printf: it costs kilobytes"], size=18, gap=16)

# ---------------------------------------------------------------- test
s = new_slide("Write down what must be on the screen", (
    "Nobody looks at nine screens after every change. So I write the expectation into the project file: press five keys, "
    "then 37500 and GAME OVER must be on the screen. The emulator presses the keys. The Atari ST passes, the C64 fails, and "
    "the card says what is missing."))
code(s, 0.6, 1.5, 5.0, 2.7, ['"tests": [{', '  "name": "adds up the score",', '  "keys": "type 11111",', '  "expect": ["SCORE 37500",', '             "GAME OVER"]', "}]"], size=16)
bullets(s, 0.6, 4.55, 5.0, 2.2, ["The emulator presses the keys", "The workbench reads the screen", "Every Verify runs the tests"], size=18, gap=12)
screen(s, IMAGES / "handbook-test.png", 5.95, 1.35, 6.8, 4.1, crop=(24, 118, 836, 450))
for x, a, b, c in [(5.95, "\u2713 Atari ST", "adds up the score", GREEN), (9.45, "\u2717 C64", "not there: SCORE 37500", RED)]:
    rect(s, x, 5.55, 3.3, 1.05, fill=PANEL)
    text(s, x + 0.2, 5.55, 3.0, 1.05, [[(a, {"bold": True, "color": c, "size": 20})], [(b, {})]], size=17, anchor=MSO_ANCHOR.MIDDLE, spacing=2)
alt(s, ["The cards of both machines: the Atari ST's test passed, the C64's failed, SCORE 37500 is not on the screen"])

# ---------------------------------------------------------------- inspector
s = new_slide("Stop at line 24 and look inside", (
    "The inspector talks to the running emulator. A breakpoint on the C line main.c:24, a watch on score, then one line "
    "further. The code view shows the machine code under each C line. We are at level five: score is hex "
    "927C, decimal 37500. So the memory is right! LIVE DEMO, if there is time: go through the five levels."))
screen(s, IMAGES / "handbook-inspector.png", 0.5, 1.3, 8.9, 5.5, crop=(20, 40, 1010, 610))
bullets(s, 9.7, 1.6, 3.1, 3.2, ["Breakpoint on a C line", "Next line, step, step out", "Watch variables by name", "Machine code under every C line"], size=17, gap=14)
rect(s, 9.7, 4.75, 3.05, 1.7, fill=PANEL2, line=AMBER)
text(s, 9.95, 4.95, 2.6, 1.4, [[("score", MONO)], [("$927C = 37500", {"bold": True, "font": HEAD})], [("The memory is right!", {"color": AMBER})]], size=17, spacing=5)
alt(s, ["The inspector on the C64 at level five: registers, code, the watched score 37500 and the screen"])

# ---------------------------------------------------------------- the answer
s = new_slide("The same 16 bits, read two ways", (
    "Here is the answer. The bits are the same. Read as an unsigned number they are 37500. Read as a signed 16-bit int the top bit "
    "means minus, and we get minus 28036. The difference is exactly 65536. On the Atari ST an int has 32 bits, so there is "
    "room. A classic, and trainees remember it after seeing it once."))
bits = "1001001001111100"
for i, b in enumerate(bits):
    x = 0.95 + i * 0.715
    rect(s, x, 1.65, 0.62, 0.8, fill=AMBER if i == 0 else PANEL2, radius=0.1)
    text(s, x, 1.65, 0.62, 0.8, b, size=26, font=HEAD, bold=True, color=BG if i == 0 else TEXT, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
text(s, 0.95, 2.6, 11.4, 0.4, "$927C: the first bit is the sign, if the type says so", size=17, color=MUTED)
for x, a, n, b, c in [(0.6, "unsigned int", "37500", "0 to 65535", GREEN), (6.85, "int", "-28036", "-32768 to 32767", RED)]:
    rect(s, x, 3.35, 5.88, 1.9, fill=PANEL)
    text(s, x + 0.3, 3.5, 5.3, 0.4, a, size=18, font=HEAD, color=MUTED)
    text(s, x + 0.3, 3.9, 5.3, 0.8, n, size=42, font=HEAD, bold=True, color=c)
    text(s, x + 0.3, 4.75, 5.3, 0.4, b, size=15, color=MUTED)
code(s, 0.6, 5.6, 7.6, 1.15, ["static unsigned int score;", "static void print_number(unsigned int n)"], size=16)
text(s, 8.5, 5.6, 4.2, 1.15, [[("The fix is the type.", {"bold": True, "color": AMBER})], [("Verify again: both pass.", {})]], size=20, anchor=MSO_ANCHOR.MIDDLE, spacing=4)

# ---------------------------------------------------------------- more checks
s = new_slide("What Verify also catches", (
    "The test is one check of several. Keep as good stores the screen, and every later run is compared with it, pixel by "
    "pixel and line by line. Compare looks at all machines against one of them. The memory check matters on small machines: "
    "above 90 percent it warns, above 100 percent the build fails. Compiler messages of all compilers land in one list."))
for i, (a, b) in enumerate([("Keep as good", "Has the picture changed since the last good one? Pixel by pixel, line by line"),
                            ("Compare", "Do all machines show the same text? In 32, 40 or 80 columns"),
                            ("Memory", "Does it still fit? A warning above 90 %, a failed build above 100 %"),
                            ("Problems", "Errors and warnings of every compiler in one list; a click opens the line")]):
    x, y = 0.6 + (i % 2) * 6.2, 1.55 + (i // 2) * 2.35
    rect(s, x, y, 5.93, 2.05, fill=PANEL)
    text(s, x + 0.35, y + 0.3, 5.2, 0.5, a, size=22, font=HEAD, bold=True, color=AMBER)
    text(s, x + 0.35, y + 0.9, 5.2, 1.0, b, size=18)
text(s, 0.6, 6.35, 12.1, 0.45, "What broke, and on which machine: one click instead of nine looks.", size=18, color=GREEN)

# ---------------------------------------------------------------- network
s = new_slide("On the network with one line", (
    "One include, and the program can fetch a text from a web server or open its own TCP connection. The emulators have the "
    "network hardware built in, so the same program runs on the real machine later. If you want a game: New project can come with a "
    "finished small server. High score list, chat, or a turn-based game for two."))
code(s, 0.6, 1.5, 12.13, 1.6, ['#include "rp_net.h"', 'if (rp_net_get("127.0.0.1:8090", "/HELLO.TXT", answer, sizeof answer) >= 0)', "    rp_print(answer);"], size=17)
for i, (a, b) in enumerate([("Your program", "the same C"), ("Network hardware", "FujiNet, M4, Spectranet, STinG"), ("Your server", "a small Python file")]):
    flow_box(s, 0.6 + i * 4.3, 3.65, 3.53, 1.05, a, b)
    if i < 2:
        arrow(s, 4.18 + i * 4.3, 4.17, 4.85 + i * 4.3, 4.17)
text(s, 0.6, 5.3, 12, 0.4, "New project brings a finished server, if you like", size=18, font=HEAD, bold=True)
for i, a in enumerate(["High score list", "Chat", "Turn-based game"]):
    chip(s, 0.6 + i * 4.3, 5.95, a, w=3.53, size=16)

# ---------------------------------------------------------------- real machines
s = new_slide("Onto the real machine", (
    "In the end it has to run on real hardware. Send to the real machine writes a disk image into a folder, where a FujiNet "
    "picks it up over the network, or sends the program straight to the CPC's M4 card. The photos are from 30 December 2026: "
    "the first match of Quest of the Four on four real machines, all built with these kits. The ThinkPad has a self-built serial FujiNet."))
for i, (f, c) in enumerate([("atari", "Atari 130XE"), ("c64", "Commodore 64"), ("cpc", "CPC 6128"), ("thinkpad", "ThinkPad 390E, DOS")]):
    screen(s, ASSETS / f"four-{f}.jpg", 0.5 + i * 3.1, 1.4, 3.0, 2.95, c)
flow_box(s, 0.6, 4.7, 3.53, 1.0, "Send", "one click in the workbench", fill=PANEL2)
flow_box(s, 4.9, 4.7, 3.53, 1.0, "Disk image or M4", ".atr  .d64  .st  ...")
flow_box(s, 9.2, 4.7, 3.53, 1.0, "Real machine", "loads it over the network")
arrow(s, 4.18, 5.2, 4.85, 5.2)
arrow(s, 8.48, 5.2, 9.15, 5.2)
text(s, 0.6, 6.1, 12.1, 0.5, [[("Test there early: ", {"bold": True, "color": AMBER}), ("an emulator is more patient than real hardware.", {})]], size=19)
alt(s, ["Quest of the Four on an Atari 130XE", "on a Commodore 64", "on a CPC 6128", "on an IBM ThinkPad 390E"])

# ---------------------------------------------------------------- investigator
s = new_slide("Looking into a program without source", (
    "Do you remember freezer cartridges? The Investigator does that job. Search for the lives you see, lose one, search on, until two "
    "places are left. Change one. Then ask who writes there: the machine stops at the instruction that takes the life. "
    "Disarm it. In the picture a DEC instruction became three NOPs. Everything happens in the emulator's memory, the file "
    "stays as it is. Great for teaching how a program works from the inside."))
for i, (a, b) in enumerate([("Find", "3 lives. Lose one. 2 lives. A few places are left."), ("Change", "Write 9. Does the screen follow?"),
                            ("Who writes?", "The machine stops at the instruction."), ("Disarm", "It does nothing any more.")]):
    y = 1.55 + i * 1.1
    chip(s, 0.6, y, a, w=1.95, size=15)
    text(s, 2.8, y, 3.5, 0.9, b, size=17)
screen(s, IMAGES / "handbook-investigator.png", 6.6, 1.4, 6.13, 3.6, "CE 59 11 (DEC $1159) became EA EA EA (three NOPs)")
rect(s, 0.6, 5.85, 12.13, 0.9, fill=PANEL)
text(s, 0.95, 5.85, 11.5, 0.9, [[("Freeze and Restore ", {"bold": True, "color": AMBER}), ("save the whole machine before you try something, on seven of the nine.", {})]], size=18, anchor=MSO_ANCHOR.MIDDLE)
alt(s, ["The Investigator: two places found, one changed, the instruction disarmed"])

# ---------------------------------------------------------------- AI
s = new_slide("The same tools for an AI assistant", (
    "Everything a person does here, an AI assistant can do too: build, look at the screen, press keys, set a breakpoint. "
    "That goes through MCP, an open protocol, and each kit has its own server for it. The tests decide whether it works, not the AI. To be open "
    "about it: most of the workbench itself was made that way, with Claude. It also made mistakes. New project was broken in three "
    "releases, until writing the handbook showed it."))
for i, (a, b) in enumerate([("Change", "the code"), ("Build", "for every machine"), ("Look", "screen, memory, registers"), ("Test", "expected text there?")]):
    x = 0.6 + i * 3.11
    flow_box(s, x, 1.6, 2.8, 1.15, a, b, fill=PANEL2 if i == 3 else PANEL)
    if i < 3:
        arrow(s, x + 2.83, 2.17, x + 3.09, 2.17)
for a in [(11.33, 2.8, 11.33, 3.2), (11.33, 3.2, 2.0, 3.2)]:
    c = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, *(Inches(v) for v in a))
    c.line.color.rgb, c.line.width = AMBER, Pt(2.25)
arrow(s, 2.0, 3.2, 2.0, 2.8)
text(s, 3.0, 3.28, 7.3, 0.4, "red: read the message, try again", size=16, color=AMBER, align=PP_ALIGN.CENTER)
rect(s, 0.6, 4.05, 5.93, 2.45, fill=PANEL)
text(s, 0.95, 4.25, 5.3, 0.5, "The person", size=20, font=HEAD, bold=True, color=AMBER)
bullets(s, 0.95, 4.85, 5.3, 1.6, ["sets the goal and the test", "tries it on real hardware", "decides what goes in"], size=17, gap=8)
rect(s, 6.8, 4.05, 5.93, 2.45, fill=PANEL)
text(s, 7.15, 4.25, 5.3, 0.5, "The assistant", size=20, font=HEAD, bold=True, color=GREEN)
bullets(s, 7.15, 4.85, 5.3, 1.6, ["works through MCP, like the inspector", "sees what its code really did", "can be wrong: the test decides"], size=17, gap=8, bullet_color=GREEN)

# ---------------------------------------------------------------- what works where
s = new_slide("What works where", (
    "Building, tests, the inspector with C lines and the network work on all nine. Here are the gaps, so nobody is "
    "disappointed. Usually the emulator sets the limit: we decided not to rebuild the emulators, so we take what each one "
    "offers. On real hardware the network is tested on the Atari XL, the C64, the CPC and a PC so far: a ThinkPad with a serial FujiNet."))
Y = "yes"
rows = [["", "XL", "C64", "Apple", "CPC", "ZX", "ST", "Amiga", "QL", "PC"],
        ["Verify, tests, inspector", Y, Y, Y, Y, Y, Y, Y, Y, Y],
        ["Investigator", Y, Y, Y, Y, Y, Y, Y, Y, Y],
        ["Freeze and Restore", Y, Y, Y, "-", Y, Y, Y, Y, "-"],
        ["Chips panel", Y, Y, Y, "-", Y, Y, Y, Y, Y],
        ["Change registers", Y, Y, Y, "-", "-", Y, Y, Y, Y],
        ["Stop on a read", Y, Y, Y, Y, Y, "-", "-", "-", Y],
        ["Network, real hardware", Y, Y, "?", Y, "?", "?", "?", "-", Y]]
table(s, 0.6, 1.5, 12.13, [3.31] + [0.98] * 9, rows, size=15, rh=0.55, paint=lambda r, c, v: {"yes": GREEN, "-": MUTED, "?": AMBER}.get(v))
text(s, 0.6, 6.15, 12.1, 0.4, [[("yes ", {"color": GREEN, "bold": True}), ("works   ", {}), ("- ", {"bold": True}), ("not possible or not there   ", {}), ("? ", {"color": AMBER, "bold": True}), ("not tried yet", {})]], size=15, color=MUTED)

# ---------------------------------------------------------------- end
s = new_slide("Try it", (
    "To sum up: one program, one click, and you know what broke and where. It is free and open. It runs on Linux and macOS; "
    "Windows through WSL2 is only partly tested, so reports are welcome. The handbook has everything I showed, step by step, "
    "with the score example. Thanks to everyone behind the compilers, the emulators and FujiNet: without them there would be "
    "nothing to drive. Questions?"))
for i, (a, b) in enumerate([("Start", "github.com/joergr72idb/retro-getting-started"), ("Workbench", "github.com/joergr72idb/retro-workbench"),
                            ("Handbook", "docs/HANDBOOK.md in the workbench's repository")]):
    y = 1.6 + i * 0.85
    chip(s, 0.6, y, a, w=2.0, size=16)
    text(s, 2.9, y, 9.8, 0.42, b, size=18, font=HEAD, color=GREEN, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 0.6, 4.35, 5.93, 1.75, fill=PANEL)
text(s, 0.95, 4.55, 5.3, 1.4, [[("Runs on", {"bold": True, "color": AMBER, "font": HEAD})], [("Linux and macOS (Apple Silicon)", {})], [("Windows with WSL2: partly tested", {"color": MUTED})]], size=18, spacing=5)
rect(s, 6.8, 4.35, 5.93, 1.75, fill=PANEL)
text(s, 7.15, 4.55, 5.3, 1.4, [[("Thank you", {"bold": True, "color": AMBER, "font": HEAD})], [("to everyone behind the compilers, the emulators, FujiNet, M4, Spectranet and STinG", {})]], size=18, spacing=5)
text(s, 0.6, 6.4, 12.1, 0.4, "Made with AI: built together with Claude; ideas, hardware tests and decisions by joergr72idb.", size=14, color=MUTED)

prs.save(HERE / "retro-workbench.pptx")
print(f"{page} slides")
