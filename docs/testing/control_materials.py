"""Check the CSS on real controls. Use the local build and isolated dashboard fixtures."""
from shutil import which

from playwright.sync_api import expect, sync_playwright

import wallet
from buyer_workspace import Buyer, ORIGIN


def check_control(track, mode, thumb=False):
    selected = track.locator('[aria-pressed="true"]')
    expect(selected).to_have_count(1)
    colors = selected.evaluate("""(button, thumb) => {
        const track = button.parentElement;
        const face = thumb ? getComputedStyle(track, '::before') : getComputedStyle(button);
        const ink = getComputedStyle(button).color;
        return [face.backgroundColor, ink, face.boxShadow, getComputedStyle(track).boxShadow];
    }""", thumb)
    # Catch a page-local override changing the thumb without changing its text.
    expected = {
        "light": ["rgb(255, 254, 252)", "rgb(25, 29, 24)"],
        "dark": ["rgb(230, 239, 190)", "rgb(16, 23, 14)"],
    }
    assert colors[:2] == expected[mode], colors
    assert "inset" in colors[3] and "px" in colors[2] and colors[2] != colors[3], colors


def requests(browser):
    ctx = browser.new_context(service_workers="block", reduced_motion="reduce")
    ctx.add_cookies([dict(name="cor1x_session", value="isolated", url=ORIGIN)])
    fixture = Buyer()
    ctx.route("**/*", fixture.route)
    p = ctx.new_page()
    p.goto(ORIGIN + "/dashboard/requests")
    track = p.locator(".bs-directory .bs-tabs")
    expect(track).to_be_visible()
    for mode in ("light", "dark"):
        if mode == "dark":
            p.locator(".tools button").last.click()
        expect(p.locator(".buyer-suite")).to_have_attribute("data-mode", mode)
        for width, height in [(1366, 768), (733, 844), (390, 844), (320, 568)]:
            p.set_viewport_size(dict(width=width, height=height))
            for name in ("All", "Drafts", "Open", "Trades"):
                tab = track.get_by_role("button", name=name, exact=True)
                tab.click()
                expect(tab).to_have_attribute("aria-pressed", "true")
                check_control(track, mode)
    assert not fixture.calls
    ctx.close()


def wallet_switch(browser):
    ctx, p, _, errors = wallet.setup(browser, 390, 844)
    wallet.visit(p)
    page = p.locator(".credit-wallet")
    for mode in ("light", "dark"):
        if mode == "dark":
            p.locator("button.theme:visible").first.click()
        expect(page).to_have_attribute("data-mode", mode)
        background = page.evaluate("e => getComputedStyle(e).backgroundImage")
        assert "stock-grain.svg" in background and "gradient" not in background
        switch = p.locator("#mobileSwitch .switch")
        for button in (switch.get_by_role("button").last, switch.get_by_role("button").first):
            button.click()
            expect(button).to_have_attribute("aria-pressed", "true")
            check_control(switch, mode, thumb=True)
    p.emulate_media(contrast="more")
    expect(page).to_have_css("background-image", "none")
    assert not errors, errors
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"))
        requests(browser)
        wallet_switch(browser)
        browser.close()
        print("Requests tabs, Wallet switch and high-contrast background passed")
