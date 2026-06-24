import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

BASE = Path(r"c:\Users\17518\.trae-cn\worktrees\DayTrack\feat-redesign-special-breakthrough-ui-7X6WWG")
HTML = BASE / ".superpowers" / "brainstorm" / "daytrack-20260624071515" / "content" / "breakthrough-redesign-v4.html"
OUT = BASE / ".superpowers" / "brainstorm" / "daytrack-20260624071515" / "state" / "redesign-preview-v4.png"
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")

async def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(
            headless=True,
            executable_path=str(EDGE),
        )
        context = await browser.new_context(viewport={"width": 1280, "height": 800})
        page = await context.new_page()
        await page.goto(HTML.as_uri())
        await page.wait_for_load_state("networkidle")
        await asyncio.sleep(1)
        await page.screenshot(path=str(OUT), full_page=True)
        await browser.close()
    print(f"Saved: {OUT}")
    from PIL import Image
    with Image.open(OUT) as im:
        print(f"Dimensions: {im.width}x{im.height}")

if __name__ == "__main__":
    asyncio.run(main())
