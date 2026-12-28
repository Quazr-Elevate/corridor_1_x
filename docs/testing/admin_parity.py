"""CX-217 / CX-218. Local comparisons use intercepted staff APIs only."""
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from admin_portal import ORIGIN, OUT, button, setup, sizecheck, visit


def switch(page, group, tool):
    controls = page.get_by_role("group", name=group, exact=True)
    direct = button(controls, tool)
    if direct.is_visible():
        direct.click()
    else:
        controls.locator(".op-picker").click()
        button(page.locator(".op-options"), tool).click()
    expect(controls.locator(".op-picker")).to_contain_text(tool)


def check(browser, w, h, night):
    page, calls, errors, state = setup(browser)
    page.set_default_timeout(6000)
    page.set_viewport_size(dict(width=w, height=h))
    mode = "night" if night else "day"

    def snap(name):
        page.wait_for_timeout(330)
        if OUT:
            page.screenshot(path=str(Path(OUT) / f"{name}{w}{mode}.png"))

    visit(page, "")
    if (page.locator(".ct-shell").get_attribute("data-surface") == "tower") != night:
        button(page, "Night Passage" if night else "Daybreak").click()
    expect(page.locator(".ct-nav[aria-label^='Reviews']:visible em")).to_have_text("8")
    page.locator(".op-totals-trigger").click()
    sheet = page.get_by_role("dialog")
    expect(sheet.locator("dd")).to_have_text(["326", "146", "21", "4", "8", "6"])
    expect(sheet).to_contain_text("14 reviews pending")
    expect(sheet).to_contain_text("3 overdue")
    snap("totals")
    button(page, "Close").click()
    state["empty"] = True
    visit(page, "verify")
    expect(page.locator(".ct-nav[aria-label^='Reviews']:visible em")).to_have_count(0)
    for name, url in [
        ("Document requirements", "/admin/kyb-types"),
        ("Verified accounts", "/admin/users?status=verified"),
    ]:
        link = page.get_by_role("link", name=name, exact=True)
        expect(link).to_be_in_viewport()
        expect(link).to_have_attribute("href", url)
    snap("empty")
    visit(page, "users")
    row = page.locator(".op-line").filter(has_text="Dune Foods")
    for text in ("USR-4815", "IN-10498211", "Email confirmed", "Joined", "Not reviewed"):
        expect(row.get_by_text(text, exact=False)).to_be_visible()
    assert not sizecheck(page, f"directory{w}{mode}")
    visit(page, "admins")
    staff = page.locator(".op-line").filter(has_text="Ravi Nair")
    for display in (staff, sheet):
        if display is sheet:
            staff.click()
        for label in ("Unlock required", "Temporary password"):
            expect(display.get_by_text(label, exact=True)).to_be_visible()
    expect(button(sheet, "Unlock")).to_be_visible()
    snap("staff")
    visit(page, "kyb-types")
    country = page.get_by_role("combobox")
    expect(country).to_contain_text("India · 3 active")
    assert country.locator("span").first.evaluate("e => e.scrollWidth <= e.clientWidth")
    country.click()
    expect(page.get_by_role("option", name="India · 3 active")).to_be_visible()
    page.keyboard.press("Escape")
    visit(page, "rfqs")
    button(page, "Filters").click()
    page.get_by_role("searchbox").fill("basmati")
    button(page, "Show 1 result").click()
    page.locator(".op-line").filter(has_text="Basmati").click()
    switch(page, "Request tools", "Matches")
    reason = page.locator(".op-read textarea")
    reason.fill("Check the requested port")
    switch(page, "Trade tools", "Samples")
    expect(reason).to_be_hidden()
    switch(page, "Trade tools", "RFQ matching")
    expect(reason).to_have_value("Check the requested port")
    expect(page.locator(".op-floor")).to_contain_text("1–1 of 1")
    assert sum(k == "rfqs/r0" for _, k, _ in calls) == 1
    visit(page, "finance")
    assert not any(k == "statement-maps" for _, k, _ in calls)
    switch(page, "Finance tools", "Import statement")
    button(page, "Add a bank format").click()
    name = page.locator(".op-slot input").first
    name.fill("Example format")
    switch(page, "Finance tools", "Unmatched lines")
    switch(page, "Finance tools", "Import statement")
    expect(name).to_have_value("Example format")
    assert not errors, errors
    assert all(method == "GET" for method, _, _ in calls)
    print(w, mode, "seven page regressions passed", flush=True)
    page.close()


if __name__ == "__main__":
    assert urlsplit(ORIGIN).hostname in ("localhost", "127.0.0.1")
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=which("chromium"))
        for width, height in [(390, 844), (1366, 820)]:
            for dark in (False, True):
                check(browser, width, height, dark)
        browser.close()
