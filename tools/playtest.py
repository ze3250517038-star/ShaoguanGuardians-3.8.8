"""Headless playtest for the built Web game.

Run from the project root after building to build/cli-test3/web-mobile:
  python tools/playtest.py --url http://127.0.0.1:8787/ --out build/playtest
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8787/")
    ap.add_argument("--out", default="build/playtest")
    ap.add_argument("--seconds", type=float, default=3.0)
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    errors: list[str] = []
    logs: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            headless=True,
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--disable-gpu-sandbox",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )
        context = browser.new_context(viewport={"width": 720, "height": 1280}, device_scale_factor=1)
        page = context.new_page()
        page.on("console", lambda msg: logs.append(f"{msg.type}: {msg.text}"))
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(args.url, wait_until="networkidle", timeout=60000)
        page.wait_for_timeout(5000)
        info = page.evaluate(
            """() => ({
                title: document.title,
                canvas: Array.from(document.querySelectorAll('canvas')).map(c => ({w:c.width,h:c.height,cssW:c.clientWidth,cssH:c.clientHeight})),
                body: [document.body.clientWidth, document.body.clientHeight],
                ua: navigator.userAgent
            })"""
        )
        page.screenshot(path=str(out / "01-menu.png"))
        # 菜单主按钮固定在设计坐标 (0,-246)，即 720x1280 屏幕的 (360, 886)。
        page.mouse.click(360, 886)
        page.wait_for_timeout(int(args.seconds * 1000))
        page.screenshot(path=str(out / "02-battle.png"))
        # 真实键盘输入：向右上移动，并释放绝技。
        page.keyboard.down("KeyD")
        page.keyboard.down("KeyW")
        page.wait_for_timeout(900)
        page.keyboard.press("Space")
        page.wait_for_timeout(1200)
        page.screenshot(path=str(out / "03-skill.png"))
        page.keyboard.up("KeyW")
        page.keyboard.up("KeyD")
        page.wait_for_timeout(600)
        page.screenshot(path=str(out / "04-after.png"))
        context.close()
        browser.close()
    (out / "report.json").write_text(json.dumps({"info": info, "errors": errors, "logs": logs[-120:]}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"info": info, "errors": errors, "logCount": len(logs)}, ensure_ascii=False, indent=2))
    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
