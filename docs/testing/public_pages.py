"""Public route regression against a local production build. No private API calls.

Set PUBLIC_TEST_ORIGIN and optionally PUBLIC_SHOTS. PUBLIC_FAULT_PATH can point
to an isolated test-only route throwing until it sees a recover=1 cookie.
"""
import os
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.environ.get("PUBLIC_TEST_ORIGIN", "http://127.0.0.1:3461")
assert urlsplit(ORIGIN).hostname in {"localhost", "127.0.0.1"}
OUT = os.getenv("PUBLIC_SHOTS")
FAULT = os.getenv("PUBLIC_FAULT_PATH")
SIZES = [(1366, 768), (390, 844), (320, 568), (1024, 600), (844, 390),
         (768, 1024), (550, 320), (720, 640), (912, 620), (320, 480), (900, 550)]


def run(browser, dark):
    ctx = browser.new_context(service_workers="block", reduced_motion="reduce" if dark else "no-preference")
    ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(ORIGIN + "/") else r.abort())
    page = ctx.new_page()
    page.set_default_timeout(10000)
    errors = []
    theme = "night" if dark else "day"
    page.on("pageerror", lambda error: errors.append(str(error)))

    def visit(path):
        page.goto(ORIGIN + path, wait_until="domcontentloaded")
        page.get_by_role("heading", level=1).first.wait_for()
        page.evaluate("document.fonts.ready")
        expect(page.get_by_role("button", name="Night Passage" if dark else "Daybreak")).to_have_attribute("aria-pressed", "true")

    def check(label):
        for w, h in SIZES:
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(90)
            issues = page.evaluate("""() => {
                const bad = [];
                if (document.documentElement.scrollHeight > innerHeight + 1 ||
                    document.documentElement.scrollWidth > innerWidth + 1) bad.push("page overflow");
                const guide = document.querySelector('section>button[aria-haspopup="dialog"]');
                if (guide) {
                    const r = guide.getBoundingClientRect();
                    for (const a of document.querySelectorAll("section a")) {
                        const t = a.getBoundingClientRect();
                        if (r.top < t.bottom && r.bottom > t.top && r.left < t.right && r.right > t.left)
                            bad.push("overlapping actions");
                    }
                }
                const within = document.querySelector('dialog[open]') || document.body;
                for (const el of within.querySelectorAll('a,button,select,h1,article')) {
                    const r = el.getBoundingClientRect();
                    if (!r.height || !r.width || el.closest('article a')) continue;
                    const x = r.x + r.width/2, y = r.y + r.height/2;
                    if (r.left < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1 ||
                        r.top < -1 || !el.contains(document.elementFromPoint(x,y))) {
                        bad.push(el.innerText.slice(0,25) || el.tagName);
                    }
                }
                return bad
            }""")
            if issues:
                print(theme, w, label, issues)
                errors.append((w, label, issues))
            if OUT and (issues or w in [390, 1366, 320]):
                page.screenshot(path=str(Path(OUT) / f"{theme}-{w}-{label}.jpg"), quality=87, animations="disabled")
        page.set_viewport_size(dict(width=390, height=844))
        print(theme, label, "checked")

    page.goto(ORIGIN)
    page.wait_for_timeout(500)
    page.get_by_role("button", name="Night Passage" if dark else "Daybreak").click()
    visit("/")
    check("home")
    for name in ("Rice", "Pulses", "Sugar", "Wheat", "Spices"):
        expect(page.get_by_role("link", name=name)).to_have_attribute("href", "/products?category=" + name)
    page.get_by_role("button", name="Mundra", exact=False).click()
    expect(page.get_by_role("dialog")).to_be_visible()
    page.keyboard.press("Escape")
    visit("/#how")
    expect(page.get_by_role("dialog")).to_be_visible()
    page.get_by_label("Close guide").click()
    for name, total in (("privacy", 9), ("terms", 11)):
        visit("/" + name)
        check(name)
        for i in range(1, total):
            page.get_by_role("button", name="Next").click()
            expect(page.locator("article h2:visible")).to_contain_text(str(i) + ".")
            if i == 1:
                check(name + "-clause")
            page.locator("article").evaluate("a=>a.scrollTop=a.scrollHeight")
        assert page.get_by_role("button", name="Next").is_disabled()
        page.get_by_role("button", name="Previous").click()
        page.get_by_role("combobox").select_option("1")
        expect(page).to_have_url(ORIGIN + "/" + name + "#section-1")
        page.reload()
        expect(page.locator("article h2:visible")).to_contain_text("1.")
        page.emulate_media(media="print")
        assert page.locator("article h2:visible").count() == total
        page.emulate_media(media="screen")
    visit("/unknown-public-path")
    check("404")
    page.get_by_role("link", name="Back home").click()
    expect(page).to_have_url(ORIGIN + "/")
    if FAULT:
        visit(FAULT)
        check("error")
        expect(page.locator("main")).not_to_contain_text("TEST_ONLY_PRIVATE_FAULT")
        ctx.add_cookies([dict(name="recover", value="1", url=ORIGIN)])
        page.get_by_role("button", name="Try again").click()
        expect(page.get_by_role("heading", name="Successfully retried")).to_be_visible()
    ctx.close()
    return errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        problems = run(browser, False) + run(browser, True)
        browser.close()
        assert not problems, problems
