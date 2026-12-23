from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BLUE = "#0091FF"
WHITE = "#FFFFFF"


def app_icon(size):
    scale = 2 if size >= 1024 else 4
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


if __name__ == "__main__":
    icon = app_icon(1024)
    out = ROOT / "应用图标.png"
    icon.save(out)
    print(f"Generated {out} ({out.stat().st_size} bytes, {icon.size[0]}x{icon.size[1]})")