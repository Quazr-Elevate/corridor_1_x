"""CX-190 signup checks. Run with Python Playwright and Chromium against a
local production build on port 3000. All API traffic is intercepted.
"""

from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from trader_auth_help import check_help

ORIGIN = "http://localhost:3000"


def check(browser, width, height, reduced, market=False):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        has_touch=width < 900,
        service_workers="block",
        reduced_motion="reduce" if reduced else "no-preference",
    )
    attempts, errors, pending = [], [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    countries = [{"code": "IN", "name": "India"}, {"code": "AE", "name": "United Arab Emirates"}]
    if reduced:
        countries.pop()
    fail_once = width == 390

    def intercept(route):
        nonlocal fail_once
        req = route.request
        path = urlsplit(req.url).path
        if not req.url.startswith(ORIGIN + "/"):
            return route.abort()
        if path == "/api/v1/public/countries":
            if fail_once:
                fail_once = False
                return route.abort()
            return route.fulfill(json={"items": countries})
        if path.startswith("/api/v1/auth/signup/"):
            attempts.append(path.rsplit("/", 1)[1])
            pending.append(route)
            return
        if path.startswith("/api/"):
            return route.fulfill(status=503, json={"detail": "Test only"})
        if req.method != "GET":
            return route.abort()
        if path == "/dashboard/business" and attempts:
            pending.append(route)
            return
        route.continue_()

    page.route("**/*", intercept)
    selected = "%2Fproducts%2Ftest-lot"
    page.goto(ORIGIN + "/signup" + ("?next=" + selected if market else ""))
    expect(page.get_by_role("link", name="Market", exact=True)).to_have_attribute("href", "/products")

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    submit = page.locator("button[type=submit]")
    person = page.locator("[name=fullName]")
    company = page.locator("[name=organization]")
    country = page.get_by_role("combobox")
    email = page.locator("[name=email]")
    code = page.locator("#code")
    password = page.locator("[name=password]")
    confirm = page.locator("[name=confirmPassword]")
    terms = page.get_by_role("checkbox")
    sample = "maya@example.com"
    sent = {"email": sample, "expiresInSec": 600, "resendInSec": 60}

    def fits():
        expect(submit).to_be_in_viewport()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def request(action, run):
        with page.expect_request("**/auth/signup/" + action):
            run()
        expect(submit).to_be_disabled()
        page.locator("form").evaluate("f => f.requestSubmit()")
        assert len(pending) == 1
        return pending.pop()

    if width == 390:
        person.fill("Maya Patel")
        button("Try again").click()
        expect(person).to_have_value("Maya Patel")
    expect(submit).to_be_enabled()
    fits()
    check_help(page, "Registration help", escape=True)
    submit.click()
    expect(page.locator("form [role=alert]").first).to_be_visible()
    assert not attempts
    person.fill("Maya Patel")
    person.press("Enter")
    expect(company).to_be_focused()
    company.fill("Meridian Exports")
    if not reduced:
        country.click()
        page.get_by_role("option", name="India").click()
    expect(country).to_contain_text("India")
    person.fill("Q")
    email.fill("single@example.com")
    submit.click()
    expect(person).to_be_focused()
    expect(page.get_by_text("Enter at least two characters.")).to_be_visible()
    assert not attempts
    person.fill("Maya Patel")
    email.fill("taken@example.com")
    request("code", submit.click).fulfill(status=409, json={"detail": "Already registered"})
    expect(page.get_by_role("link", name="Sign in instead")).to_have_attribute(
        "href", "/login?email=taken%40example.com"
    )
    email.fill("mistake@example.com")
    request("code", submit.click).fulfill(json={**sent, "email": "mistake@example.com"})
    expect(code).to_be_focused()
    code.fill("123")
    check_help(page, "Registration help")
    expect(code).to_have_value("123")
    button("Change email").click()
    expect(email).to_be_focused()
    expect(person).to_have_value("Maya Patel")
    expect(company).to_have_value("Meridian Exports")
    expect(country).to_contain_text("India")
    email.fill("Maya@example.com")
    send = request("code", submit.click)
    assert send.request.post_data_json == {"email": sample}
    send.fulfill(json={**sent, "resendInSec": 1, "expiresInSec": 1})
    expect(code).to_be_focused()
    fits()
    expect(page.get_by_text("Code expired", exact=True)).to_be_visible()
    expect(submit).to_be_disabled()
    request("code", button("Resend code").click).fulfill(json=sent)
    expect(page.get_by_text("New code sent.", exact=False)).to_be_visible()
    request("verify", lambda: code.fill("333333")).fulfill(
        status=400, json={"detail": "That code isn't right."}
    )
    expect(page.get_by_text("That code isn't right.")).to_be_visible()
    verify = request("verify", lambda: code.fill("012 345"))
    assert verify.request.post_data_json == {"email": sample, "code": "012345"}
    verify.fulfill(json={"email": sample, "verified": True})
    expect(password).to_be_focused()
    fits()
    button("Night Passage" if width < 900 else "Switch to Night Passage").click()
    password.fill("example-only")
    button("Show password").click()
    expect(password).to_have_attribute("type", "text")
    button("Hide password").click()
    password.press("Enter")
    expect(confirm).to_be_focused()
    confirm.fill("mismatch")
    submit.click()
    expect(page.get_by_text("Passwords don’t match.")).to_be_visible()
    expect(terms).not_to_be_checked()
    confirm.fill("example-only")
    terms.press("Space")
    check_help(page, "Registration help", escape=True)
    expect(terms).to_be_checked()
    expect(password).to_have_value("example-only")
    expect(confirm).to_have_value("example-only")
    complete = request("complete", submit.click)
    assert complete.request.post_data_json == {
        "fullName": "Maya Patel", "companyName": "Meridian Exports", "country": "IN",
        "email": sample, "password": "example-only", "acceptTerms": True, "consentVersion": "2026-12-27",
    }
    page.context.add_cookies([{"name": "cor1x_session", "value": "local-test", "url": ORIGIN}])
    with page.expect_request("**/dashboard/business?welcome=1*"):
        complete.fulfill(status=201, json={"userId": "local-test"})
    expect(page.get_by_text("Account created", exact=True)).to_be_visible()
    expect(page.get_by_text("Loading your business profile…")).to_be_visible()
    expect(page.get_by_role("link", name="Continue")).to_be_visible()
    pending.pop().continue_()
    destination = ORIGIN + "/dashboard/business?welcome=1"
    expect(page).to_have_url(destination + ("&next=" + selected if market else ""))
    expect(page.get_by_text("Account created", exact=True)).not_to_be_visible()
    assert not errors, errors
    assert attempts == ["code"] * 4 + ["verify"] * 2 + ["complete"]
    page.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for size in [(320, 568, True), (390, 844, False), (1280, 800, False)]:
            check(browser, *size)
            print("Passed", size)
        check(browser, 390, 844, True, market=True)
        browser.close()
