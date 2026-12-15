"""CX-192. Run against a local production build. All staff API traffic is simulated."""
import os
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv("ORIGIN", "http://localhost:3000")
EMAIL = "staff@example.com"
TEMP = "Sample-temporary-01"
NEW = "Sample-replacement-02"


def check(browser, width, height, reduced):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        service_workers="block", has_touch=width < 900,
        reduced_motion="reduce" if reduced else "no-preference",
    )
    page.set_default_timeout(5500)
    calls, errors = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    setup = False
    status = 401

    def intercept(route):
        request = route.request
        path = urlsplit(request.url).path
        if not request.url.startswith(ORIGIN + "/"):
            return route.abort()
        if path.startswith("/api/v1/admin/"):
            endpoint = path.split("/")[-1]
            calls.append(endpoint)
            if endpoint == "me":
                if setup:
                    return route.fulfill(json={"mustChangePassword": True})
                return route.fulfill(status=401, json={"detail": "Not signed in"})
            if endpoint == "logout":
                return route.fulfill(json={"ok": True})
            if endpoint == "login":
                assert request.post_data_json == {"email": EMAIL, "password": TEMP}
                if status:
                    return route.fulfill(status=status, json={"detail": "Account locked"})
                return route.fulfill(json={"mustChangePassword": True})
            if endpoint == "change-password":
                assert request.post_data_json == {"currentPassword": TEMP, "newPassword": NEW}
                return route.fulfill(status=401, json={"detail": "Not signed in"})
        if path.startswith("/api/") or request.method != "GET":
            errors.append(path)
            return route.abort()
        route.continue_()

    page.route("**/*", intercept)
    button = lambda name: page.get_by_role("button", name=name, exact=True)
    field = lambda name: page.locator(f'[name="{name}"]')
    submit = page.locator("button[type=submit]")
    page.goto(ORIGIN + "/admin/login")
    expect(submit).to_be_enabled()
    page.evaluate("document.fonts.ready")

    def fits():
        expect(submit).to_be_in_viewport()
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight""")

    fits()
    button("Daybreak").click()
    expect(button("Daybreak")).to_have_attribute("aria-pressed", "true")
    button("Sign-in help").click()
    expect(page.get_by_role("dialog")).to_be_visible()
    button("Close").click()
    submit.click()
    expect(field("email")).to_be_focused()
    assert "login" not in calls
    field("email").fill(EMAIL.upper())
    field("password").fill(TEMP)
    button("Show password").click()
    expect(field("password")).to_have_attribute("type", "text")
    button("Hide password").click()
    for status, text in [(401, "incorrect"), (403, "network"), (423, "locked"), (429, "Too many")]:
        submit.click()
        expect(page.locator("form [role=alert]")).to_contain_text(text)
    status = 0
    submit.click()
    expect(field("new-password")).to_be_focused()
    expect(field("current-password")).to_have_value(TEMP)
    expect(field("current-password")).to_have_attribute("type", "password")
    fits()
    for invalid in ["short", TEMP, "x" * 73]:
        field("new-password").fill(invalid)
        submit.click()
        expect(field("new-password")).to_be_focused()
    field("new-password").fill(NEW)
    field("confirm-password").fill(TEMP)
    submit.click()
    expect(field("confirm-password")).to_be_focused()
    assert "change-password" not in calls
    field("confirm-password").fill(NEW)
    setup = True
    submit.click()
    expect(page.locator("form [role=alert]")).to_contain_text("temporary password")
    setup = False
    submit.click()
    expect(page.locator("form [role=alert]")).to_contain_text("expired")
    expect(field("password")).to_have_value("")
    setup = True
    page.reload()
    expect(field("current-password")).to_be_focused()
    expect(field("current-password")).to_have_value("")
    expect(button("Daybreak")).to_have_attribute("aria-pressed", "true")
    button("Use another account").click()
    expect(field("email")).to_have_value("")
    assert calls.count("logout") == 1 and not errors, errors
    page.close()
    print(f"{width}x{height} OK")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=which("chromium"))
        for size in [(320, 568, True), (390, 844, False), (1280, 720, True), (1440, 900, False)]:
            check(browser, *size)
        browser.close()
