"""Shared browser checks for trader sign-in, registration and recovery help."""

from playwright.sync_api import expect


def size(page, name):
    """A step of the shared type scale (frontend/app/type.css) at this width."""
    return page.evaluate(
        """n => {
            const probe = (document.querySelector('[data-dark]') ?? document.body).appendChild(document.createElement('i'));
            probe.style.fontSize = `var(--text-${n})`;
            const px = getComputedStyle(probe).fontSize;
            probe.remove();
            return px;
        }""", name
    )


def check_spacing(page):
    """Even room beside the form, and clear gaps around the theme switch on a laptop."""
    if page.viewport_size["width"] < 900:
        return
    # Polled, because registration steps slide into place.
    page.wait_for_function("""() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        const [form, photo] = [box('main form'), box('aside')];
        const [link, modes] = [box('header a'), box('header [role=group]')];
        return Math.abs(form.left - (photo.left - form.right)) < 2 && form.left >= 55
            && modes.left - link.right >= 21 && photo.left - modes.right >= 17;
    }""", timeout=3000)


def check_phone(page):
    """On a phone the forms share one height and sit just under the middle of it."""
    if page.viewport_size["width"] >= 900 or not page.locator("aside").is_visible():
        return
    page.wait_for_function("""() => {
        const form = document.querySelector('main [class*=content]').lastElementChild;
        const gap = document.querySelector('footer a').getBoundingClientRect().top - form.getBoundingClientRect().bottom;
        // Sign in, sign up and forgot password share one height, so nothing jumps between them.
        const sheet = Math.min(600, innerHeight - document.querySelector('footer').offsetHeight);
        const space = innerHeight > 610 ? 30 : 12;
        const top = document.querySelector('main [class*=identity]');
        // Spare height only: what the logo row has beyond its own content.
        const above = top.offsetHeight - parseFloat(getComputedStyle(top).paddingBottom)
            - Math.max(...[...top.children].map(e => e.offsetHeight));
        const below = gap - space;
        return below >= -2 && Math.abs(above - below * 1.5) < 4
            && Math.abs(document.querySelector('main').offsetHeight - sheet) < 2;
    }""", timeout=3000)


def check_help(page, title, *, escape=False):
    icon = page.locator("[role=group][aria-label=Appearance] svg:visible").first
    assert icon.evaluate("e => getComputedStyle(e).width") == "16px"
    trigger = page.get_by_role("button", name=title, exact=True)
    close = page.get_by_role("button", name="Close", exact=True)
    drawer = page.viewport_size["width"] >= 900

    expect(page.locator("main h1")).to_have_css(
        "font-family", '"Nunito Sans", sans-serif'
    )
    expect(page.locator("form input:visible").first).to_have_css("font-size", size(page, "field"))
    expect(page.locator("button[type=submit]")).to_have_css("font-size", size(page, "card"))
    check_spacing(page)
    check_phone(page)
    trigger.click()
    expect(close).to_be_focused()
    if title == "Sign-in help":
        expect(page.get_by_text("oldest active session", exact=False)).to_be_visible()
    heading = page.get_by_role("heading", name=title, exact=True)
    expect(heading).to_have_css("font-size", size(page, "title" if drawer else "section"))
    expect(page.locator("section h3").first).to_have_css("font-size", size(page, "section" if drawer else "card"))
    expect(page.locator("section p").first).to_have_css("font-size", size(page, "card"))
    expect(page.locator("section p").first).to_have_css("font-family", '"DM Sans", sans-serif')
    expect(page.get_by_role("dialog", name=title)).to_be_visible()
    # A full-height glass drawer over 30-40% of a laptop, flush left. A bottom sheet on a phone.
    page.wait_for_function("""drawer => {
        const panel = document.querySelector('dialog[open]').getBoundingClientRect();
        const share = panel.width / innerWidth;
        return drawer
            ? Math.abs(panel.left) < 0.5 && Math.abs(panel.top) < 0.5 && Math.abs(panel.height - innerHeight) < 0.5 && share >= 0.3 && share <= 0.4
            : Math.abs(panel.bottom - innerHeight) < 0.5;
    }""", arg=drawer, timeout=3000)
    assert "blur" in page.locator("dialog[open]").evaluate("e => getComputedStyle(e).backdropFilter")
    # One red cross, and a divider from edge to edge.
    assert close.inner_text() == "" and close.evaluate("""e => {
        const red = e.appendChild(document.createElement('i'));
        red.style.color = 'var(--color-red)';
        const same = getComputedStyle(red).color === getComputedStyle(e).color;
        red.remove();
        return same;
    }""")
    assert page.evaluate("""() => {
        const line = document.querySelector('dialog[open] section > div').getBoundingClientRect();
        return Math.abs(line.width - document.querySelector('dialog[open]').getBoundingClientRect().width) < 1;
    }""")
    expect(page.locator("dialog a")).to_have_count(0)
    answer, question = page.locator("dialog p").first, page.locator("dialog h3").first
    assert float(answer.evaluate("e => parseFloat(getComputedStyle(e).paddingLeft)")) >= 32
    assert question.evaluate("e => getComputedStyle(e).paddingLeft") == answer.evaluate("e => getComputedStyle(e).paddingLeft")
    if escape:
        page.keyboard.press("Escape")
    else:
        close.click()
    expect(trigger).to_be_focused()
    expect(heading).to_be_hidden()
