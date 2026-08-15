"""Drive the real page in headless Chromium and write screenshots.

Node is not installed on this box, but Playwright is a Python package, so the
browser side gets tested the same way DigSite tests its own: load the real page,
drive the real JavaScript, screenshot it, and report every console error.

  .venv/bin/python tests/shot.py                       the default walk
  .venv/bin/python tests/shot.py www.ohio.edu --steps 9
  .venv/bin/python tests/shot.py cloudflare.com --dnssec --mode iterative
"""

import argparse
import os
import sys

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots")
BASE = os.environ.get("DNSDANCE_URL", "http://127.0.0.1:5004")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("qname", nargs="?", default="www.ohio.edu")
    ap.add_argument("--type", default="A")
    ap.add_argument("--mode", default="iterative")
    ap.add_argument("--steps", type=int, default=10)
    ap.add_argument("--dnssec", action="store_true")
    ap.add_argument("--dark", action="store_true")
    ap.add_argument("--every", action="store_true",
                    help="write a shot after every step, not just the last")
    args = ap.parse_args()

    os.makedirs(SHOTS, exist_ok=True)
    errors = []

    url = "%s/?q=%s&t=%s&m=%s" % (BASE, args.qname, args.type, args.mode)
    if args.dnssec:
        url += "&d=1"

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1600, "height": 950})
        page.on("console", lambda m: errors.append("console %s: %s"
                                                   % (m.type, m.text))
                if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))

        page.goto(url, wait_until="networkidle")
        if args.dark:
            page.evaluate("document.documentElement.setAttribute("
                          "'data-theme','dark')")
        page.wait_for_timeout(900)

        taken = 0
        for i in range(args.steps):
            btn = page.query_selector('[data-act="next"]')
            if not btn or btn.is_disabled():
                break
            btn.click()
            page.wait_for_timeout(700)
            taken += 1
            if args.every:
                page.screenshot(path=os.path.join(
                    SHOTS, "step-%02d.png" % taken))

        page.screenshot(path=os.path.join(SHOTS, "final.png"), full_page=False)

        counter = page.inner_text("#dd-counter")
        note = page.inner_text("#dd-note")
        arrows = page.eval_on_selector_all(".dd-step", "n => n.length")
        nodes = page.eval_on_selector_all(".dd-node", "n => n.length")
        learned = page.eval_on_selector_all(".dd-learn-row", "n => n.length")
        browser.close()

    print("url      %s" % url)
    print("steps    %d taken" % taken)
    print("counter  %s" % counter)
    print("note     %s" % note.strip()[:200])
    print("drawn    %d arrows, %d nodes, %d learned rows"
          % (arrows, nodes, learned))
    print("shots    %s" % SHOTS)
    if errors:
        print("\nCONSOLE ERRORS (%d):" % len(errors))
        for e in errors:
            print("  " + e)
        return 1
    print("no console errors")
    return 0


if __name__ == "__main__":
    sys.exit(main())
