"""CX-189 browser check. Run against a local production build on port 3000.

Requires Python Playwright and Chromium. Run python docs/testing/trader_login.py.
All sign-in and account requests are intercepted in a fresh browser context.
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
        service_workers="block",
        reduced_motion="reduce" if reduced else "no-preference",
    )
    errors, attempts, pending = [], [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def intercept(route):
        request = route.request
        path = urlsplit(request.url).path
        if not request.url.startswith(ORIGIN + "/"):
            return route.abort()
        if path == "/api/v1/auth/login":
            attempts.append(request.method)
            pending.append(route)
            return
        if path.startswith("/api/"):
            return route.fulfill(status=503, json={"detail": "Sample service unavailable"})
        if request.method != "GET":
            return route.abort()
        if path.startswith("/dashboard") and attempts:
            pending.append(route)
            return
        route.continue_()

    page.route("**/*", intercept)
    page.goto(ORIGIN + "/login?reset=1&next=%2Fdashboard%2Frequests%3Ftab%3Dmine")
    submit = page.get_by_role("button", name="Sign in", exact=True)
    email, password = page.locator("#email"), page.locator("#password")
    expect(page.get_by_text("Password reset.", exact=False)).to_be_visible()
    expect(submit).to_be_in_viewport()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    check_help(page, "Sign-in help", escape=True)
    if page.viewport_size["width"] >= 900:
        market = page.get_by_role("link", name="Browse the market").first
        market.hover()
        lime = {"light": "rgb(165, 189, 11)", "dark": "rgb(196, 216, 46)"}
        expect(market).to_have_css("color", lime["dark" if page.locator("[data-dark=true]").count() else "light"])
    submit.click()
    expect(email).to_be_focused()
    expect(page.locator("form [role=alert]")).to_have_count(2)
    assert not attempts

    email.fill("Trader@example.com")
    email.press("Enter")
    expect(password).to_be_focused()
    password.fill("example-only")
    page.get_by_role("button", name="Show password").click()
    expect(password).to_have_attribute("type", "text")
    # The eye is a bare icon: lime while the password shows, with no button face.
    eye = page.get_by_role("button", name="Hide password")
    lime = "rgb(201, 221, 62)" if page.locator("[data-dark=true]").count() else "rgb(165, 189, 11)"
    expect(eye).to_have_css("color", lime)
    expect(eye).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    expect(eye).to_have_css("box-shadow", "none")
    page.get_by_role("button", name="Hide password").click()
    page.get_by_role("button", name="Night Passage").click()
    check_help(page, "Sign-in help")
    expect(password).to_have_value("example-only")
    expect(email).to_have_value("Trader@example.com")
    assert not attempts

    for status, message in [
        (401, "don’t match"),
        (423, "Try again in 15 minutes"),
        (429, "Too many attempts"),
        (0, "Check your connection"),
    ]:
        password.fill("example-only")
        with page.expect_request("**/auth/login"):
            password.press("Enter")
        expect(submit.or_(page.get_by_text("Signing in…"))).to_be_disabled()
        route = pending.pop()
        if status:
            route.fulfill(status=status, json={"detail": "Try again in 15 minutes"})
        else:
            route.abort()
        expect(page.locator("form [role=alert]")).to_contain_text(message)
        if status == 401:
            expect(password).to_have_value("")

    password.fill("example-only")
    with page.expect_request("**/auth/login"):
        submit.click()
    page.locator("form").evaluate("form => form.requestSubmit()")
    assert attempts == ["POST"] * 5
    page.context.add_cookies([{"name": "cor1x_session", "value": "local-test", "url": ORIGIN}])
    with page.expect_request("**/dashboard/requests*"):
        pending.pop().fulfill(json={"userId": "local-test"})
    expect(page.get_by_text("You’re signed in")).to_be_visible()
    expect(page.get_by_text("Loading your workspace…")).to_be_visible()
    expect(page.get_by_role("link", name="Continue")).to_be_visible()
    pending.pop().continue_()
    expect(page).to_have_url(ORIGIN + "/dashboard/requests?tab=mine")
    expect(page.get_by_role("button", name="Try again")).to_be_visible()
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for size in [(320, 568, True), (390, 844, False), (1280, 800, False)]:
            check(browser, *size)
            print("Passed", size)
        browser.close()
