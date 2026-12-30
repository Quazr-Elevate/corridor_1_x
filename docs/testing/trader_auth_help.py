"""Shared browser checks for trader sign-in, registration and recovery help."""

from playwright.sync_api import expect


def check_help(page, title, *, escape=False):
    trigger = page.get_by_role("button", name=title, exact=True)
    close = page.get_by_role("button", name="Close", exact=True)
    drawer = page.viewport_size["width"] >= 900

    expect(page.locator("main h1")).to_have_css(
        "font-family", '"Nunito Sans", sans-serif'
    )
    expect(page.locator("form input:visible").first).to_have_css("font-size", "16px")
    expect(page.locator("button[type=submit]")).to_have_css("font-size", "16px")
    trigger.click()
    expect(close).to_be_focused()
    if title == "Sign-in help":
        expect(page.get_by_text("oldest active session", exact=False)).to_be_visible()
    heading = page.get_by_role("heading", name=title, exact=True)
    expect(heading).to_have_css("font-size", "28px" if drawer else "22px")
    expect(page.locator("section h3").first).to_have_css("font-size", "18px")
    expect(page.locator("section p").first).to_have_css("font-size", "15px")
    expect(page.locator("section p").first).to_have_css("font-family", '"DM Sans", sans-serif')
    if drawer:
        expect(page.get_by_role("dialog")).to_have_count(0)
        expect(trigger).to_have_attribute("aria-expanded", "true")
        expect(page.locator("main [inert] form")).to_have_count(1)
        page.wait_for_function("""() => {
            const panel = document.querySelector('#auth-drawer').getBoundingClientRect();
            const harbour = document.querySelector('aside').getBoundingClientRect();
            return Math.abs(panel.left) < 0.5 && Math.abs(panel.right - harbour.left) < 0.5;
        }""", timeout=3000)
    else:
        expect(page.get_by_role("dialog", name=title)).to_be_visible()
    if escape:
        page.keyboard.press("Escape")
    else:
        close.click()
    expect(trigger).to_be_focused()
    expect(heading).to_be_hidden()
