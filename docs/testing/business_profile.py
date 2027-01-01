"""CX-194. Browser journeys against a local production build, with isolated API responses."""
import os
from pathlib import Path
from shutil import which
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv("PROFILE_TEST_ORIGIN", "http://127.0.0.1:3194")
OUT = os.getenv("PROFILE_SCREENSHOTS")


def kind(code, name, mode="value", mandatory=True):
    return dict(id=code, code=code, name=name, inputKind=mode, isMandatory=mandatory,
                needsValue=mode in ("value", "value_and_file"), needsFile=mode in ("file", "value_and_file"))


TYPES = {
    "IN": [kind("gst", "GSTIN"), kind("pan", "PAN"), kind("iec", "Import Export Code", "value_or_file", False)],
    "AE": [kind("licence", "Trade licence", "file"), kind("test", "Test certificate", "value_and_file"),
           kind("extra", "Other registration", "value_or_file", False)],
}
COUNTRIES = [{"code": "IN", "flag": "🇮🇳", "name": "India"}, {"code": "AE", "flag": "🇦🇪", "name": "United Arab Emirates"}]


class Business:
    def reset(self, status):
        self.status = status
        self.calls = []
        self.fail = False
        self.business = dict(tradePosition="both", legalName="Kaveri Foods", state="Gujarat", country="IN",
                             addressLine="" if status == "draft" else "14 Riverfront Road, Ahmedabad 380009")
        self.branding = {} if status == "draft" else {"bannerUrl": ORIGIN + "/media/gen/wheat-1280.webp", "logoUrl": "/logo.svg"}
        self.docs = {}
        if status != "draft":
            for key in ("gst", "pan"):
                self.docs[key] = dict(id=key, documentTypeId=key, certType="GSTIN" if key == "gst" else "PAN",
                                      valueMasked="•••• 000A", hasValue=True, status="approved", uploadedAt="2026-06-01")
        if status == "rejected":
            self.docs["gst"].update(status="rejected", rejectionReason="Your GSTIN starts with 27. For a Gujarat address, it must start with 24.")

    def me(self):
        missing = ["addressLine"] if not self.business["addressLine"] else []
        mandatory = [t for t in TYPES[self.business["country"]] if t["isMandatory"]]
        for t in mandatory:
            if self.docs.get(t["id"], {}).get("status", "rejected") == "rejected":
                missing.append("kyb:" + t["code"])
        return dict(userId="trader", businessId="business", email="seller@example.test", userType="seller", displayCurrency="USD",
                    primary={"fullName": "Maya Patel"}, companyCode="IN-00482913" if self.status == "verified" else None,
                    business=self.business, branding=self.branding, status=self.status,
                    verification=dict(status=self.status, missing=missing, missingLabels=[], mandatoryTotal=3+len(mandatory),
                                      verifiedAt="2026-06-12", rejectedItems=["kyb:gst"] if self.status == "rejected" else [],
                                      rejectedReason="Please correct the GSTIN for your Gujarat address."))

    def intercept(self, route):
        r = route.request
        if not r.url.startswith(ORIGIN + "/"):
            return route.abort()
        url = urlsplit(r.url)
        if not url.path.startswith("/api/"):
            return route.continue_()
        path = url.path.removeprefix("/api/v1")
        if r.method != "GET":
            self.calls.append((r.method, path, r.post_data_buffer or b""))
        if path == "/me":
            return route.fulfill(json=self.me())
        if path == "/wallet":
            return route.fulfill(json=dict(balance=18, prices=[]))
        if path == "/kyb/countries":
            return route.fulfill(json=dict(items=COUNTRIES))
        if path == "/kyb/document-types":
            if self.fail:
                return route.fulfill(status=503, json=dict(detail="Unavailable"))
            return route.fulfill(json=dict(items=TYPES[parse_qs(url.query)["country"][0]]))
        if path == "/logo.svg":
            return route.fulfill(content_type="image/svg+xml", body=(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 88 88"><path fill="#266041" '
                'd="M30 50Q12 49 10 33Q28 36 30 50M30 34Q14 33 13 18Q28 21 30 34'
                'M34 50Q52 49 54 33Q36 36 34 50M34 34Q50 33 51 18Q36 21 34 34"/>'
                '<path fill="#d4891a" d="M32 28Q23 19 32 8Q41 19 32 28"/></svg>'))
        if path == "/me/business-profile":
            self.business.update(r.post_data_json)
            if self.status == "verified":
                self.status = "pending_verification"
            return route.fulfill(json=self.me())
        if path == "/me/verification-docs" and r.method == "GET":
            return route.fulfill(json=dict(items=list(self.docs.values())))
        if path.endswith("/reveal"):
            return route.fulfill(json={"value": "TEST-NUMBER"})
        if path.startswith("/me/verification-docs"):
            data = r.post_data_buffer
            key = path.split("/")[-1] if r.method == "PATCH" else next(
                x["code"] for x in TYPES[self.business["country"]] if b'\r\n\r\n'+x["code"].encode()+b"\r\n" in data)
            self.docs[key] = dict(id=key, documentTypeId=key, certType=key.upper(), status="pending",
                                  hasFile=b'name="file"' in data, hasValue=b'name="value"' in data, valueMasked="•••• 000A")
            return route.fulfill(json=self.docs[key])
        if path == "/me/submit-verification":
            assert not self.me()["verification"]["missing"]
            self.status = "pending_verification"
            return route.fulfill(json=self.me()["verification"])
        if path == "/me/business/banner":
            return route.fulfill(json={"url": "/test.jpg"})
        if r.method != "GET":
            return route.abort()
        return route.fulfill(json={"items": [], "total": 0})


def check(browser):
    account = Business()
    ctx = browser.new_context(service_workers="block", reduced_motion="reduce")
    ctx.add_cookies([{"name": "cor1x_session", "value": "isolated", "url": ORIGIN}])
    ctx.route("**/*", account.intercept)
    page = ctx.new_page()
    page.set_default_timeout(4800)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))

    def native_prompt(dialog):
        if dialog.type != "beforeunload":
            errors.append("Unexpected browser prompt: " + dialog.type)
        dialog.accept()

    page.on("dialog", native_prompt)
    root = page.locator(".seller-home.bp")

    def visit(status, width=1440, height=900, suffix=""):
        account.reset(status)
        page.set_viewport_size(dict(width=width, height=height))
        page.goto(ORIGIN + "/dashboard/business" + suffix)
        expect(root).to_be_visible()
        expect(root.locator(".checklist").first).to_be_attached()
        page.evaluate("document.fonts.ready")

    def capture(state, mode, width, height):
        page.set_viewport_size(dict(width=width, height=height))
        page.wait_for_timeout(120)
        if OUT:
            page.screenshot(path=Path(OUT)/f"{state}-{mode}-{width}.png")
        return page.evaluate("""() => {
          const result = [];
          for (const el of document.querySelectorAll('html,.bp,.detail,.bp-body,.sheetContent,.formFields,.progress,.profileMenu,.actions,.facts,.docList')) {
            if (el.clientWidth && (el.scrollWidth>el.clientWidth+2 || el.scrollHeight>el.clientHeight+2))
              result.push([el.className,el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
          }
          return result;
        }""")

    failures = []
    for state in ["draft", "verified", "rejected"]:
        visit(state)
        for mode in ["light", "dark"]:
            if root.get_attribute("data-mode") != mode:
                root.locator(".theme:visible").click()
            expect(root).to_have_attribute("data-mode", mode)
            for size in [(1660,947), (1440,900), (1280,720), (1024,768), (390,844), (375,667), (320,568), (844,390)]:
                issues = capture(state, mode, *size)
                if mode == "light":
                    assert root.locator(".bp-identity .photo").evaluate("""photo => {
                        const fade = getComputedStyle(photo, '::after');
                        return fade.content === 'none' && fade.backdropFilter === 'none';
                    }"""), (state, size, "Daybreak banner obscured")
                if size[0] > 900:
                    expect(root.locator(f".progress .{'day' if mode == 'light' else 'night'}-progress")).to_be_visible()
                    expect(root.locator(".progress .bp-dial > svg:visible")).to_have_count(1)
                if issues:
                    failures.append((state, mode, size, issues))
        assert not account.calls
    print("Layout issues", failures)
    print("Page errors", errors)

    def click(selector):
        page.locator(selector).first.click()

    def dialog():
        return page.locator("dialog[open]").last

    def hold(button):
        button.focus()
        page.keyboard.down("Space")
        page.wait_for_timeout(1390)
        page.keyboard.up("Space")

    def submit():
        click(".docView .mainAction")
        hold(dialog().get_by_role("button", name="Send for review", exact=False))
        expect(page.locator(".badge")).to_have_text("In review")
        assert account.calls[-1][:2] == ("POST", "/me/submit-verification")

    def shot(name):
        if OUT:
            page.screenshot(path=Path(OUT)/(name+".png"))

    def add_file():
        dialog().locator("input[type=file]").set_input_files(dict(name="example.pdf", mimeType="application/pdf", buffer=b"%PDF-fixture"))

    visit("draft", 390, 844, "?welcome=1")
    click(".mobileProgress")
    expect(dialog().locator(".checklist button")).to_have_count(5)
    panel = dialog().bounding_box()
    assert panel and 0 <= 844 - panel["y"] - panel["height"] <= 20
    page.keyboard.press("Escape")
    expect(root.locator(".mobileProgress")).to_be_focused()
    page.locator("#address-line").fill("79 Field Lane")
    click("#companyForm .quiet")
    expect(dialog()).to_contain_text("Discard unsaved changes?")
    dialog().get_by_role("button", name="Keep editing").click()
    expect(page.locator("#address-line")).to_have_value("79 Field Lane")
    click("#companyForm .quiet")
    hold(dialog().get_by_role("button", name="Discard", exact=False))
    expect(page).to_have_url(ORIGIN + "/dashboard")
    visit("draft", 390, 844, "?welcome=1")
    page.locator("#address-line").fill("79 Field Lane")
    click("#country")
    shot("options")
    page.get_by_role("option", name="United Arab Emirates").click()
    click(".section-btn[data-go=documents]")
    expect(root.locator(".docList")).to_contain_text("Trade licence")
    assert not account.calls
    click(".section-btn[data-go=company]")
    page.locator("#address-line").fill("10 Palm Street, Dubai")
    page.locator("#state").fill("Dubai")
    page.route("**/me/business-profile", lambda route: route.fulfill(
        status=422, json={"detail": "Please check the address and retry."}), times=1)
    click("#companyForm .mainAction")
    expect(page.locator("#companyForm [role=alert]")).to_contain_text("Please check the address")
    expect(dialog()).not_to_be_visible()
    expect(page.locator("#address-line")).to_have_value("10 Palm Street, Dubai")
    click("#companyForm .mainAction")
    expect(root.locator(".docView .mainAction")).to_be_visible()
    assert account.calls[-1][:2] == ("PUT", "/me/business-profile")
    assert account.business["country"] == "AE"
    click(".docView .mainAction")
    expect(dialog().locator("input[name=value]")).to_have_count(0)
    click("dialog[open] .mainAction")
    expect(dialog().get_by_role("alert")).to_contain_text("Upload a copy")
    shot("licence")
    add_file()
    click("dialog[open] .mainAction")
    expect(root.locator(".docView .mainAction")).to_contain_text("Test certificate")
    assert account.docs["licence"]["hasFile"] and not account.docs["licence"]["hasValue"]
    assert b'name="documentTypeId"' in account.calls[-1][2]
    click(".docView .mainAction")
    expect(dialog().locator("input[name=value]")).to_have_attribute("required", "")
    dialog().locator("input[name=value]").fill("A-123")
    click("dialog[open] .mainAction")
    expect(dialog().get_by_role("alert")).to_contain_text("Upload a copy")
    add_file()
    click("dialog[open] .mainAction")
    expect(root.locator(".docView .mainAction")).to_contain_text("Submit")
    assert account.docs["test"]["hasValue"] and account.docs["test"]["hasFile"]
    root.locator(".docLine").filter(has_text="Other registration").click()
    expect(dialog().locator("input[name=value]")).not_to_have_attribute("required", "")
    dialog().locator("input[name=value]").fill("ABC-42")
    click("dialog[open] .mainAction")
    expect(page.locator("dialog[open]")).to_have_count(0)
    assert account.docs["extra"]["hasValue"] and not account.docs["extra"]["hasFile"]
    shot("docs")
    submit()
    print("Country preview, file, combined, either and submit passed")

    visit("verified")
    click(".summary .contrast")
    click(".docLine")
    expect(dialog()).to_contain_text("••••")
    assert not account.calls
    dialog().get_by_label("Show number").click()
    expect(dialog()).to_contain_text("TEST-NUMBER")
    click("dialog[open] .head .circle")
    click(".docLine")
    expect(dialog()).not_to_contain_text("TEST-NUMBER")
    dialog().locator("input[name=value]").fill("ABCD")
    click("dialog .mainAction")
    expect(dialog()).to_contain_text("Send back for review?")
    shot("warning")
    dialog().get_by_text("Cancel").click()
    assert len(account.calls) == 1
    click("dialog[open] .head .circle")
    click(".section-btn[data-go=branding]")
    click('[aria-label="Spices"]')
    shot("branding")
    with page.expect_response("**/me/business/banner"):
        click(".brandView .mainAction")
    expect(root.locator(".brandView .mainAction")).to_have_text("Save branding")
    expect(root.locator(".brandView .mainAction")).to_be_disabled()
    expect(root.locator(".badge")).to_have_text("Verified")
    assert account.calls[-1][:2] == ("POST", "/me/business/banner")
    click(".section-btn[data-go=company]")
    click(".summary .smallPill")
    page.locator("#legal-name").fill("Kaveri Produce")
    click("#companyForm .mainAction")
    expect(dialog()).to_contain_text("Send back for review?")
    hold(dialog().get_by_role("button", name="Confirm change", exact=False))
    expect(root.locator(".badge")).to_have_text("In review")
    print("Reveal, re-mask, branded banner and confirmed re-review passed")

    visit("rejected", 390, 844)
    page.locator("#correct-number").fill("TEST-REPLACEMENT")
    click("#correction .mainAction")
    expect(root.locator(".docView .mainAction")).to_have_text("Resubmit for review")
    assert account.calls[-1][:2] == ("PATCH", "/me/verification-docs/gst")
    assert account.docs["pan"]["status"] == "approved"
    submit()
    print("Rejected correction and resubmission passed")

    # A rejected optional number must not hide the action that unblocks review.
    visit("pending_verification", 390, 844)
    del account.docs["pan"]
    account.docs["extra_number"] = dict(
        id="extra_number", documentTypeId="extra_number", certType="EXTRA", status="rejected",
        valueMasked="•••• 0001", hasValue=True, uploadedAt="2026-06-01"
    )
    TYPES["IN"].append(kind("extra_number", "Optional number", mandatory=False))
    try:
        page.reload()
        click(".section-btn[data-go=documents]")
        expect(root.locator(".docView .mainAction")).to_contain_text("Add PAN")
        click(".docView .mainAction")
        expect(dialog()).to_contain_text("PAN")
    finally:
        TYPES["IN"].pop()
    print("Missing PAN takes priority over optional correction")

    visit("draft", suffix="#kyb:unused")
    account.fail = True
    page.reload()
    expect(root.locator(".progress")).to_contain_text("Try again")
    account.fail = False
    click(".progress .bp-problem button")
    expect(root.locator(".progress .checklist")).to_contain_text("GSTIN")
    visit("draft", suffix="#kyb-pan")
    expect(dialog()).to_contain_text("PAN")
    panel = dialog().bounding_box()
    assert panel and 0 < 1440 - panel["x"] - panel["width"] <= 32
    assert not account.calls
    print("Loading errors, retry and deep links passed")

    # A late catalog response must never overwrite the selected country.
    visit("draft")
    delayed = []
    page.route("**/kyb/document-types?country=AE", lambda route: delayed.append(route))
    click("#country")
    with page.expect_request("**/kyb/document-types?country=AE"):
        page.get_by_role("option", name="United Arab Emirates").click()
    click("#country")
    page.get_by_role("option", name="India").click()
    expect(root.locator(".progress .checklist")).to_contain_text("GSTIN")
    delayed[0].fulfill(json=dict(items=TYPES["AE"]))
    click(".section-btn[data-go=documents]")
    expect(root.locator(".docList")).to_contain_text("GSTIN")
    expect(root.locator(".docList")).not_to_contain_text("Trade licence")
    assert not account.calls

    page.evaluate("sessionStorage.setItem('cor1x.lens','buying')")
    visit("verified", 390, 844)
    expect(root.get_by_role("navigation", name="Buyer navigation")).to_be_visible()
    expect(root.locator(".portal a")).to_have_attribute("target", "_blank")
    expect(root.locator(".portal a")).to_have_attribute("href", "/dashboard")
    expect(root.locator(".primary-nav a").first).to_have_attribute("href", "/dashboard/buying")
    click(".topline .profile")
    expect(dialog()).to_contain_text("Account and passport")
    page.keyboard.press("Escape")
    assert not account.calls
    print("Late country response and buyer tab passed")
    assert not errors, errors
    ctx.close()
    assert not failures, failures




if __name__ == "__main__":
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        check(br)
        br.close()
