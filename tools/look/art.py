"""Turns the pictures made by art.ts into PNG and ICO files (needs Playwright and Pillow)."""
from playwright.sync_api import sync_playwright
from PIL import Image
with sync_playwright() as p:
    b = p.chromium.launch()
    for html, out, w, h in [("share", "public/share.png", 1200, 630), ("icon", "public/icon-512.png", 512, 512), ("icon", "public/icon-192.png", 192, 192), ("icon", "public/apple-touch-icon.png", 180, 180)]:
        pg = b.new_page(viewport={"width": w, "height": h})
        pg.goto(f"file:///tmp/art/{html}.html"); pg.wait_for_timeout(400); pg.screenshot(path=out); pg.close()
    b.close()
Image.open("public/icon-512.png").convert("RGBA").save("public/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
