from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
WORKSPACE = Path(r"C:/Users/Administrator/Documents/轻鸿蒙开发")
FONT_PATH = WORKSPACE / "apple-watchos-design/assets/fonts/SourceHanSansSC/SourceHanSansSC-Regular.otf"
BLUE = "#0091FF"
WHITE = "#FFFFFF"
GREY = "#8C8C8C"
CARD = "#141416"
BORDER = "#2C2C2E"


def font(size):
    return ImageFont.truetype(str(FONT_PATH), size)


def app_icon(size):
    scale = 4
    side = size * scale
    image = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.ellipse((2 * scale, 2 * scale, side - 2 * scale - 1, side - 2 * scale - 1), fill=BLUE)

    def box(x0, y0, x1, y1):
        return (int(x0 * side), int(y0 * side), int(x1 * side), int(y1 * side))

    stroke = max(4, int(side * 0.052))
    draw.rounded_rectangle(box(0.255, 0.235, 0.745, 0.765), radius=int(side * 0.06), outline=WHITE, width=stroke)
    draw.rounded_rectangle(box(0.335, 0.330, 0.560, 0.470), radius=int(side * 0.022), fill=WHITE)
    line_w = max(3, int(side * 0.040))
    for y in (0.335, 0.395, 0.455):
        draw.rounded_rectangle(box(0.600, y, 0.670, y + 0.040), radius=line_w // 2, fill=WHITE)
    for y in (0.545, 0.615, 0.685):
        draw.rounded_rectangle(box(0.335, y, 0.670, y + 0.040), radius=line_w // 2, fill=(255, 255, 255, 235))
    return image.resize((size, size), Image.Resampling.LANCZOS)


def save_icon(name, size):
    image = app_icon(size)
    image.save(ROOT / "AppScope/res/media" / name)
    if name == "app_icon.png":
        image.save(ROOT / "entry/src/main/resources/base/media/icon.png")
    if size == 92:
        image.save(ROOT / "entry/src/main/resources/base/media/icon_small.png")


save_icon("app_icon.png", 92)
save_icon("app_icon_80.png", 80)
save_icon("icon_small.png", 92)


def line_icon(name, kind):
    image = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if kind == "back":
        draw.line([(49, 20), (31, 40), (49, 60)], fill=WHITE, width=6, joint="curve")
    elif kind == "refresh":
        draw.arc((18, 18, 62, 62), start=-48, end=238, fill=WHITE, width=6)
        draw.polygon([(60, 29), (58, 15), (46, 24)], fill=WHITE)
    elif kind == "grid":
        for gy in (14, 33, 52):
            for gx in (14, 33, 52):
                draw.rounded_rectangle((gx, gy, gx + 14, gy + 14), radius=4, fill=WHITE)
    elif kind == "info":
        draw.ellipse((16, 16, 64, 64), outline=WHITE, width=6)
        draw.ellipse((36, 26, 44, 34), fill=WHITE)
        draw.rounded_rectangle((36, 38, 44, 56), radius=4, fill=WHITE)
    image.save(ROOT / "entry/src/main/js/MainAbility/common" / name)


line_icon("ic_back.png", "back")
line_icon("ic_refresh.png", "refresh")
line_icon("ic_grid.png", "grid")
line_icon("ic_info.png", "info")

text = lambda draw, xy, value, size, fill=WHITE, anchor="la": draw.text(xy, value, font=font(size), fill=fill, anchor=anchor)
icon_board = Image.new("RGB", (360, 184), "#000000")
icon_draw = ImageDraw.Draw(icon_board)
text(icon_draw, (24, 16), "圆形预裁切应用图标", 26)
icon_board.paste(app_icon(92), (24, 58), app_icon(92))
icon_board.paste(app_icon(80), (174, 73), app_icon(80))
icon_board.paste(app_icon(52), (284, 87), app_icon(52))
text(icon_draw, (24, 156), "轻鸿新闻 · 蓝底报纸", 22, GREY, anchor="la")
(ROOT / "frames").mkdir(exist_ok=True)
icon_board.save(ROOT / "frames" / "app-icon-preview.png")
print("Generated news icons and frames/app-icon-preview.png")