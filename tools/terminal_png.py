"""Render real command output as a dark terminal-window PNG (for the reports/slides).
  python tools/terminal_png.py out.png "title" "$ command" < text
"""
import sys
from PIL import Image, ImageDraw, ImageFont

MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"


def render(lines, out, title="bash", cmd=None, width_chars=None, hl=()):
    f = ImageFont.truetype(MONO, 26)
    fb = ImageFont.truetype(MONO_B, 26)
    ft = ImageFont.truetype(MONO, 22)
    cw = f.getlength("M")
    lh = 36
    body = ([("$ " + cmd, "cmd")] if cmd else []) + [(l.rstrip("\n"), "out") for l in lines]
    wc = width_chars or max(60, max(len(t) for t, _ in body) + 2)
    W = int(cw * wc) + 60
    H = 70 + lh * len(body) + 40
    im = Image.new("RGB", (W, H), (30, 30, 36))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 50], fill=(48, 49, 58))
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        d.ellipse([22 + i * 34, 15, 42 + i * 34, 35], fill=c)
    d.text((W / 2, 25), title, font=ft, fill=(190, 192, 200), anchor="mm")
    y = 70
    for text, kind in body:
        if kind == "cmd":
            d.text((30, y), "$ ", font=fb, fill=(39, 201, 63))
            d.text((30 + cw * 2, y), text[2:], font=fb, fill=(235, 235, 240))
        else:
            col = (205, 214, 224)
            if any(h in text for h in hl):
                col = (255, 214, 102)
            d.text((30, y), text, font=f, fill=col)
        y += lh
    im.save(out)


if __name__ == "__main__":
    out, title = sys.argv[1], sys.argv[2]
    cmd = sys.argv[3] if len(sys.argv) > 3 else None
    hl = sys.argv[4].split("|") if len(sys.argv) > 4 else ()
    render(sys.stdin.readlines(), out, title, cmd, hl=hl)
