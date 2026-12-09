# Cuts David's 10 x 10 sheet of portraits (assets/portraits-source.png) into a tidy 10 x 10 atlas of square
# tiles (assets/portraits.jpg) that the unit panels show with CSS background-position.
# Run: python3 tools/make-portraits.py
from PIL import Image
src = Image.open('assets/portraits-source.png').convert('RGB')
COLS = [0, 143, 277, 414, 549, 688, 822, 955, 1065, 1165, 1254]   # the white gutters in the sheet
ROWS = [0, 143, 284, 422, 561, 691, 818, 934, 1039, 1145, 1254]
T = 128
out = Image.new('RGB', (T * 10, T * 10))
for r in range(10):
    for c in range(10):
        x0, x1, y0, y1 = COLS[c] + 2, COLS[c + 1] - 1, ROWS[r] + 2, ROWS[r + 1] - 1
        s = min(x1 - x0, y1 - y0)                    # centre square crop (cells aren't all square)
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        tile = src.crop((cx - s // 2, cy - s // 2, cx - s // 2 + s, cy - s // 2 + s)).resize((T, T), Image.LANCZOS)
        out.paste(tile, (c * T, r * T))
out.save('assets/portraits.jpg', quality=75)
print('assets/portraits.jpg', out.size)
