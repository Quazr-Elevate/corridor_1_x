"""CX-191. Run against the local production build with Playwright and Chromium.
Intercept all API calls. No email is sent and no account is changed.
"""

from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from trader_auth_help import check_help

ORIGIN = "http://localhost:3000"


def check(browser, width, height, reduced):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        has_touch=width < 900,
        reduced_motion="reduce" if reduced else "no-preference",
        service_workers="block",
    )
    pending, errors = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def intercept(route):
        req = route.request
        path = urlsplit(req.url).path
        if not req.url.startswith(ORIGIN + "/"):
            return route.abort()
        if path in ("/api/v1/auth/password/forgot", "/api/v1/auth/password/reset"):
            pending.append(route)
            return
        if path.startswith("/api/") or req.method != "GET":
            errors.append(path)
            return route.abort()
        route.continue_()

    page.route("**/*", intercept)
    page.clock.install()
    page.goto(ORIGIN + "/forgot-password")
    page.evaluate("document.fonts.ready")
    email = page.locator("#email")
    code = page.locator("#code")
    password = page.locator("[name=password]")
    confirm = page.locator("[name=confirmPassword]")
    submit = page.locator("button[type=submit]")
    sample = "arjun@example.com"
    sent = {"message": "If an account exists, we sent a code.", "expiresInSec": 600}

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def fits():
        expect(submit).to_be_in_viewport()
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight""")

    def request(action, trigger, body):
        with page.expect_request("**/auth/password/" + action):
            trigger.click()
        expect(submit).to_be_disabled()
        page.locator("form").evaluate("form => form.requestSubmit()")
        assert len(pending) == 1
        route = pending.pop()
        assert route.request.method == "POST" and route.request.post_data_json == body
        return route

    fits()
    check_help(page, "Recovery help")
    if width == 390:
        button("Night Passage").click()
    submit.click()
    expect(email).to_be_focused()
    email.fill("Arjun@EXAMPLE.com")
    request("forgot", submit, {"email": sample}).abort()
    expect(page.get_by_text("We couldn’t connect.", exact=False)).to_be_visible()
    request("forgot", submit, {"email": sample}).fulfill(json=sent)
    expect(code).to_be_focused()
    fits()
    button("Change email").click()
    expect(email).to_be_focused()
    expect(email).to_have_value(sample)
    request("forgot", submit, {"email": sample}).fulfill(json=sent)
    expect(code).to_be_focused()
    expect(page.get_by_text("Resend in ", exact=False)).to_be_disabled()
    page.clock.fast_forward(601_000)
    expect(page.get_by_text("Code expired", exact=True)).to_be_visible()
    expect(submit).to_be_disabled()
    request("forgot", button("Resend code"), {"email": sample}).fulfill(json=sent)
    expect(code).to_be_focused()
    expect(page.get_by_text("If another code arrives", exact=False)).to_be_visible()
    code.fill("012 345")
    expect(password).to_be_focused()
    assert not pending
    password.fill("Example-only-124")
    password.press("Enter")
    expect(confirm).to_be_focused()
    confirm.fill("Example-only-123")
    submit.click()
    expect(confirm).to_be_focused()
    expect(page.get_by_text("The passwords don’t match.")).to_be_visible()
    confirm.fill("Example-only-124")
    check_help(page, "Recovery help", escape=True)
    expect(code).to_have_value("012345")
    expect(password).to_have_value("Example-only-124")
    expect(confirm).to_have_value("Example-only-124")
    payload = {"email": sample, "code": "012345", "newPassword": "Example-only-124"}
    request("reset", submit, payload).fulfill(status=400, json={"detail": "That code is invalid."})
    expect(page.get_by_text("That code is invalid.")).to_be_visible()
    expect(code).to_be_focused()
    expect(password).to_have_value(payload["newPassword"])
    code.fill("998877")
    request("reset", submit, {**payload, "code": "998877"}).fulfill(json={"ok": True})
    status = page.get_by_text("Password reset", exact=True)
    expect(status).to_be_visible()
    expect(page).to_have_url(ORIGIN + "/login?reset=1")
    expect(status).to_be_hidden()
    expect(email).to_have_value(sample)
    expect(password).to_have_value("")
    if width == 390:
        expect(button("Night Passage")).to_have_attribute("aria-pressed", "true")
    assert not errors and not pending, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for size in ((320, 568, True), (390, 844, False), (1280, 800, False)):
            check(browser, *size)
            print("Passed", size)
        browser.close()
