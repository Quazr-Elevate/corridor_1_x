"""Regression checks for short trader forms and dual-role portal colors.

Run against a local production build with LISTINGS_TEST_ORIGIN set.
All API requests use fixtures.
"""

import re
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from listings import ORIGIN
from passport import Account
from settings import Fixture
from wallet import Backend


def luminance(rgb):
    def channel(n):
        c = int(n) / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return sum(channel(c) * weight for c, weight in zip(
        re.findall(r"\d+", rgb), (0.2126, 0.7152, 0.0722), strict=True
    ))


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def access(route):
    url = route.request.url
    if urlsplit(url).path == "/api/v1/public/countries":
        return route.fulfill(json={"items": [{"code": "IN", "name": "India"}]})
    if "/api/" in url:
        return route.abort()
    return route.continue_()


def check(browser):
    ctx = browser.new_context(service_workers="block", reduced_motion="reduce")
    ctx.add_init_script("sessionStorage.setItem('cor1x.lens','buying')")
    page = ctx.new_page()

    def intercept(route):
        if not route.request.url.startswith(ORIGIN + "/"):
            return route.abort()
        return fixture(route)

    ctx.route("**/*", intercept)
    sizes = [(844, 390), (1024, 600), (320, 568), (390, 844), (1366, 768)]
    for path, fixture in [
        ("/login", access),
        ("/signup", access),
        ("/dashboard/account", Account().route),
        ("/dashboard/wallet", Backend().route),
        ("/dashboard/settings", Fixture().route),
    ]:
        if path == "/dashboard/account":
            ctx.add_cookies([dict(name="cor1x_session", value="isolated", url=ORIGIN)])
        page.goto(ORIGIN + path)
        page.evaluate("document.fonts.ready")
        for theme in ("light", "dark"):
            page.evaluate("""mode => {
                localStorage.setItem('cor1x:trader-theme',mode);
                window.dispatchEvent(new Event('cor1x:trader-theme'));
            }""", theme)
            if fixture == access:
                expect(page.locator("[data-dark]").first).to_have_attribute("data-dark", str(theme == "dark").lower())
                expect(page.locator("button[type=submit]")).to_be_enabled()
                for w, h in sizes:
                    page.set_viewport_size(dict(width=w, height=h))
                    assert page.evaluate("""() => document.documentElement.scrollHeight <= innerHeight
                        && document.documentElement.scrollWidth <= innerWidth"""), (path, theme, w, h)
                    expect(page.locator("button[type=submit]")).to_be_in_viewport(ratio=1)
                continue
            switch = page.locator(".portal")
            expect(switch).to_have_attribute("data-buyer", "true")
            expect(page.locator(".seller-home")).to_have_attribute("data-mode", theme)
            expect(switch.locator("a")).to_have_attribute("target", "_blank")
            for w, h in [(1366, 768), (390, 844)]:
                page.set_viewport_size(dict(width=w, height=h))
                # Sample settled colors even when a busy renderer delays the first frame.
                switch.evaluate("""async el => {
                    await new Promise(resolve => requestAnimationFrame(resolve));
                    await Promise.allSettled(el.getAnimations({subtree:true}).map(a => a.finished));
                }""")
                pairs = switch.evaluate("""el => {
                    const css = selector => getComputedStyle(el.querySelector(selector));
                    return [[css('a').color, getComputedStyle(el).backgroundColor],
                            [css('[aria-current]').color, css('.thumb').backgroundColor]];
                }""")
                for pair in pairs:
                    assert contrast(*pair) >= 4.5, (path, theme, w, pair)
        print(path, "passed")
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        check(browser)
        browser.close()
