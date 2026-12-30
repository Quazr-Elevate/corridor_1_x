"""CX-199. Run on an isolated production build with LISTINGS_TEST_ORIGIN set.
Every API response, including multipart uploads, is supplied by this fixture.
"""

import re
from pathlib import Path
from shutil import which
from urllib.parse import parse_qs, urlsplit

from listings import CHECK, ORIGIN, SIZES, Fixture, click, product
from playwright.sync_api import expect, sync_playwright

ROOT = ORIGIN + "/dashboard/products/"
TEMPLATE = {
    "category": "Rice",
    "specParameters": [
        {
            "id": f"s{i}",
            "name": name,
            "isRequired": True,
            "valueType": "number",
            "defaultOperator": "MAX",
            "unit": "%",
        }
        for i, name in enumerate(
            ["Moisture", "Broken grains", "Foreign matter", "Grain length"]
        )
    ],
    "certificateTypes": [
        {"id": f"d{i}", "name": name, "isRequired": i == 0, "helpText": "Include the lot reference."}
        for i, name in enumerate(
            ["Certificate of analysis", "Quality test report", "Product certificate"]
        )
    ],
}
PHOTO = "/media/gen/warehouse-1024.webp"
CERT = {
    "id": "cert",
    "certificateTypeId": "d0",
    "filename": "Rice.pdf",
    "visibility": "internal",
    "url": "/file",
}


def lot(state):
    item = product(
        0, "1121 Basmati rice", "published" if state == "revision" else state
    )
    item.update(
        description="Long grain",
        variety="Pusa 1121",
        capacityPerMonth="600",
        capacityUnit="MT",
        photos=["/media/gen/rice-1024.webp", PHOTO],
        certificates=[CERT],
        packaging="Jute",
        specs=[
            {"parameterId": "s" + str(i), "operator": "MAX", "value": str(i + 1)}
            for i in range(4)
        ],
    )
    if state == "revision":
        item.update(
            pendingRevision={
                "priceMin": "1100",
                "priceMax": "1100",
                "grade": "Super premium",
            },
            hasPendingRevision=True,
        )
    if state == "rejected":
        item["rejectionReason"] = (
            "Replace the cover with a photograph showing the grade on the packaging."
        )
    return item


class Editor(Fixture):
    def route(self, route):
        req = route.request
        url = urlsplit(req.url)
        if not req.url.startswith(ORIGIN + "/"):
            return route.abort()
        path = url.path.removeprefix("/api/v1")
        if path in {PHOTO, "/media/gen/rice-1024.webp"}:
            return route.fulfill(
                path=Path(__file__).resolve().parents[2]
                / "frontend"
                / "public"
                / path.lstrip("/"),
                content_type="image/webp",
            )
        if path == "/public/catalog/template":
            if self.fail == "template":
                return route.fulfill(status=503, json={"detail": "Offline"})
            cat = parse_qs(url.query)["category"][0]
            return route.fulfill(
                json=TEMPLATE
                if cat == "Rice"
                else {"category": cat, "specParameters": [], "certificateTypes": []}
            )
        if path == "/kyb/countries":
            return route.fulfill(
                json={
                    "items": [
                        {"code": "IN", "name": "India"},
                        {"code": "AE", "name": "United Arab Emirates"},
                    ]
                }
            )
        if not url.path.startswith("/api/") or not path.startswith("/products"):
            return super().route(route)
        verb = req.method
        if verb == "GET":
            return route.fulfill(
                json=self.item if path != "/products" else {"items": [self.item]}
            )
        data = (
            req.post_data_json
            if "application/json" in req.headers.get("content-type", "")
            else None
        )
        self.calls.append((verb, path, data))
        if self.fail == verb:
            return route.fulfill(status=503, json={"detail": "Try later"})
        if path.endswith("/upload-photo"):
            return route.fulfill(json={"url": PHOTO})
        if path.endswith("/certificates"):
            self.item["certificates"] = [CERT]
            return route.fulfill(json=CERT)
        if path.endswith("/certificates/cert"):
            self.item["certificates"] = []
            return route.fulfill(status=204)
        if path == "/products":
            self.item = dict(lot("draft"), certificates=[], **data)
        elif verb == "PATCH":
            self.item.update(data)
        elif path.endswith("/revision"):
            self.item.update(pendingRevision=None, hasPendingRevision=False)
        else:
            self.item["status"] = (
                "under_review" if path.endswith("/submit") else "draft"
            )
        return route.fulfill(json=self.item)


def setup(b, w=1440, h=900, motion="reduce"):
    ctx = b.new_context(
        viewport={"width": w, "height": h},
        reduced_motion=motion,
        service_workers="block",
    )
    f = Editor()
    ctx.add_cookies([{"name": "cor1x_session", "value": "isolated", "url": ORIGIN}])
    ctx.route("**/*", f.route)
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(5000)
    return ctx, p, f, errors


def visit(p, f, state="draft"):
    f.item = lot(state if state != "new" else "draft")
    p.goto(ROOT + ("new" if state == "new" else f.item["id"]))
    p.locator("#entry").wait_for()
    p.evaluate("document.fonts.ready")
    p.wait_for_timeout(95)


LAYOUT = (
    CHECK.replace(".my-listings", ".editor-shell")
    .replace(
        "#rows,",
        "#rail,#entry,#work,#buyer,#formRows,.tabs,.titleLine,.editorField,.spec,.doc,.response,.summaryRow,.pager,#sheet,footer,",
    )
    .replace("el.className||el.tagName", "el.id||el.className||el.tagName")
)


def layouts(b):
    ctx, p, f, errors = setup(b)
    count = 0
    problems = []
    for mode in ["light", "dark"]:
        for state in ["draft", "revision", "rejected", "under_review"]:
            p.set_viewport_size({"width": 1440, "height": 900})
            visit(p, f, state)
            if p.locator(".editor-shell").get_attribute("data-mode") != mode:
                p.locator(".theme:visible").first.click()
            expect(p.locator(".editor-shell")).to_have_attribute("data-mode", mode)
            for step in range(5) if state == "draft" else [None]:
                if step is not None:
                    p.locator(".step").nth(step).click()
                for w, h in SIZES:
                    p.set_viewport_size({"width": w, "height": h})
                    p.evaluate(
                        "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))"
                    )
                    result = p.evaluate(LAYOUT)
                    count += 1
                    if result:
                        problems.append((mode, state, step, w, h, result))
    ctx.close()
    print(count, "layout checks", len(problems), "failures")
    assert not errors, errors
    assert not problems, problems[:20]


def hold(p):
    p.locator("dialog .bg-lime").click(delay=1450)
    expect(p.locator("dialog")).to_have_count(0)
    expect(p.locator(".editorBusy")).to_have_count(0)


def choose_step(p, name):
    # The accessible name includes the visible step label and any completion hint.
    label = {"Supply & pricing": "Supply", "Photos & files": "(Photos & files|Files)"}.get(name, name)
    p.get_by_role("button", name=re.compile(rf"^{label}\b")).and_(p.locator(".step")).click()


def journey(b, w, h, theme):
    ctx, p, f, errors = setup(
        b, w, h, "no-preference" if theme == "light" else "reduce"
    )
    visit(p, f, "new")
    if p.locator(".editor-shell").get_attribute("data-mode") != theme:
        p.locator(".theme:visible").first.click()
    click(p, "Save draft")
    expect(p.locator("#notice")).to_contain_text("product name")
    assert not f.calls
    p.locator('[name="name"]').fill("Basmati rice")
    click(p, "Save draft")
    expect(p).to_have_url(ROOT + f.item["id"] + "?part=0-0")
    expect(p.locator("[name=name]")).to_have_value("Basmati rice")
    assert f.calls[0][0:2] == ("POST", "/products")
    assert set(f.calls[0][2]).isdisjoint({"status", "businessId", "ownerId"})
    click(p, "Category, Rice")
    click(p, "Sugar")
    click(p, "Switch category")
    expect(p.get_by_role("button", name="Category, Sugar", exact=True)).to_contain_text(
        "Sugar"
    )
    choose_step(p, "Quality")
    expect(p.locator("#formRows")).to_contain_text("No additional")
    expect(p.locator("#saved")).to_contain_text("Draft saved")
    assert f.calls[-1][2] == {"category": "Sugar", "specs": []}

    visit(p, f, "draft")
    p.get_by_role("button", name=re.compile(r"^(?:Expand buyer preview|Buyer preview\b)")).click()
    expect(p.locator("dialog")).to_contain_text("1121 Basmati")
    click(p, "Close")
    choose_step(p, "Quality")
    click(p, "Test method for Moisture")
    p.locator("dialog input").fill("ISO 712")
    click(p, "Save method")
    choose_step(p, "Supply & pricing")
    click(p, "Pricing")
    click(p, "Price type, Fixed price")
    click(p, "Price range")
    p.locator("[name=priceMax]").fill("895")
    click(p, "Save draft")
    expect(p.locator("#saved")).to_contain_text("Draft saved")
    assert f.item["priceMin"] == 850 and f.item["priceMax"] == 895
    assert f.item["specs"][0]["testMethod"] == "ISO 712"
    choose_step(p, "Photos & files")
    click(p, "Photo 2")
    click(p, "Set as cover")
    expect(
        p.locator(".tile").first.locator("img:not([aria-hidden])")
    ).to_have_attribute("src", "/api/v1" + PHOTO)
    expect(p.locator("#buyer img:not([aria-hidden])").first).to_have_attribute(
        "src", "/api/v1" + PHOTO
    )
    click(p, "Add photo")
    with p.expect_file_chooser() as fc:
        click(p, "Choose photos")
    fc.value.set_files(
        {"name": "rice.jpg", "mimeType": "image/jpeg", "buffer": b"simulated upload"}
    )
    expect(p.locator(".tile")).to_have_count(3)
    if w <= 900:
        click(p, "Documents")
    expect(p.locator("#formRows .doc")).to_have_count(len(TEMPLATE["certificateTypes"]))
    click(p, "Manage Certificate of analysis")
    expect(p.locator("dialog")).to_contain_text("Include the lot reference.")
    with p.expect_file_chooser() as fc:
        click(p, "Replace file")
    fc.value.set_files(
        {"name": "Rice.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4"}
    )
    expect(p.locator("dialog")).to_have_count(0)
    choose_step(p, "Review")
    click(p, "Submit for review")
    hold(p)
    expect(p.locator("#celebrate")).to_contain_text("Sent for review")
    click(p, "View listing")
    expect(p.locator(".step").first).to_be_disabled()
    click(p, "Withdraw to edit")
    hold(p)
    expect(p.locator("[name=name]")).to_be_visible()
    assert f.item["status"] == "draft"
    assert any(c[1].endswith("/certificates") for c in f.calls)

    visit(p, f, "revision")
    expect(p.locator(".diff").last).to_contain_text("1,100")
    choose_step(p, "Product")
    p.locator("[name=grade]").fill("Premium export")
    click(p, "Review changes")
    click(p, "Save changes")
    hold(p)
    expect(p.locator("#celebrate")).to_contain_text("Changes saved")
    assert f.calls[-1][2] == {"grade": "Premium export"}

    visit(p, f, "published")
    choose_step(p, "Supply & pricing")
    click(p, "Pricing")
    p.locator("[name=priceMin]").fill("1020")
    click(p, "Review changes")
    expect(p.locator(".diff").last).to_contain_text("Immediate")
    p.locator(".diff").last.click()
    p.locator("[name=priceMin]").fill("1020.01")
    click(p, "Review changes")
    expect(p.locator(".diff").last).to_contain_text("Review")
    click(p, "Save changes")
    hold(p)
    assert f.calls[-1][2] == {
        "priceMin": 1020.01,
        "priceMax": 1020.01,
        "currency": "USD",
    }

    visit(p, f, "rejected")
    click(p, "Read feedback")
    expect(p.locator("dialog")).to_contain_text("cover")
    click(p, "Close")
    click(p, "Edit listing")
    expect(p.locator("[name=name]")).to_be_visible()
    f.status = "unverified"
    visit(p, f)
    previous = len(f.calls)
    choose_step(p, "Review")
    click(p, "Verification")
    expect(p.locator(".response")).to_contain_text("Verify your business")
    assert len(f.calls) == previous
    f.fail = "template"
    visit(p, f)
    choose_step(p, "Quality")
    expect(p.locator("#entry")).to_contain_text("unavailable")
    f.fail = None
    click(p, "Retry requirements")
    expect(p.locator(".spec")).to_have_count(4)
    f.fail = "PATCH"
    choose_step(p, "Product")
    p.locator("[name=name]").fill("Preserve after failure")
    click(p, "Save draft")
    expect(p.locator("dialog [role=alert]")).to_be_visible()
    click(p, "Close")
    expect(p.locator("[name=name]")).to_have_value("Preserve after failure")
    assert not errors, errors
    ctx.close()
    print("Passed", w, h, theme)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=which("chromium"), args=["--no-sandbox"]
        )
        layouts(browser)
        for width, height in [(390, 844), (1440, 900)]:
            for theme in ["light", "dark"]:
                journey(browser, width, height, theme)
        browser.close()
