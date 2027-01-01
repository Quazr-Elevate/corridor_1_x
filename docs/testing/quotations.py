"""CX-201. Local production build, simulated quotations only. See rfq_matches.py."""

from shutil import which
from urllib.parse import urlsplit

from listings import CHECK
from playwright.sync_api import expect, sync_playwright
from rfq_matches import ORIGIN, ROOT, SIZES, Matches, click, setup, stamp

BOUNDS = CHECK.replace(".my-listings", ".quote-shell").replace(
    ".listing-body",
    ".quote-body,.editor,.content,.matrix,.quality-foot,.specList,.pageWrap,.quote-paper,.workspace,.actions,.request,.minisum,.readiness,.metal,.q-sheet",
)


class Quotes(Matches):
    def __init__(self):
        super().__init__()
        self.saved = None
        self.writes = []
        self.failure = 0
        self.specs = [
            {
                "parameterId": "p" + str(i),
                "name": name,
                "unit": "%",
                "operator": "MAX",
                "value": value,
            }
            for i, (name, value) in enumerate(
                [
                    ("Moisture", "12"),
                    ("Broken grains", "5"),
                    ("Foreign matter", "1"),
                    ("Chalky grains", "3"),
                ]
            )
        ]
        self.items[8].update(
            productName="Basmati rice",
            category="Rice",
            quantity="120",
            expiresAt=stamp(345),
            deliveryTo="2027-04-12",
        )

    def route(self, r):
        req = r.request
        if not req.url.startswith(ORIGIN + "/api/v1/"):
            return super().route(r)
        path = urlsplit(req.url).path.removeprefix("/api/v1")
        if path == "/matched-rfqs/r8/open":
            self.calls.append(path)
            return r.fulfill(
                json=dict(
                    self.items[8],
                    grade="Grade A",
                    variety="1121 Steam",
                    incoterms=["FOB", "CIF"],
                    destinationPort="Jebel Ali",
                    certificates=[],
                    specs=self.specs,
                    packaging="25 kg bags",
                    buyerCode="BX-3194",
                    paymentTerms="lc_sight",
                    dealCode="CX-4821",
                )
            )
        if path == "/public/catalog/template":
            return r.fulfill(
                json={
                    "specParameters": [
                        {
                            "id": s["parameterId"],
                            "isRequired": i != 3,
                            "valueType": "number",
                            "testMethod": "ISO 712",
                        }
                        for i, s in enumerate(self.specs)
                    ]
                }
            )
        if path == "/matched-rfqs/r8/quote":
            if req.method == "PUT":
                body = req.post_data_json
                self.writes.append(body)
                if self.failure:
                    return r.fulfill(
                        status=self.failure, json={"detail": "Quote unavailable"}
                    )
                self.saved = {
                    **body,
                    "rfqId": "r8",
                    "priceMinor": body["priceMinor"],
                    "id": "q8",
                    "updatedAt": stamp(0),
                    "editable": True,
                    "validUntil": body["validUntil"] or stamp(10080)[:10],
                    "specs": [
                        {**s, "name": self.specs[i]["name"], "meets": i != 0}
                        for i, s in enumerate(body["specs"])
                    ],
                }
            return (
                r.fulfill(json=self.saved)
                if self.saved
                else r.fulfill(status=404, json={"detail": "No quotation"})
            )
        return super().route(r)


def start(b, w=1440, h=900, motion="reduce", theme="light"):
    ctx, p, _, errors = setup(b, w, h, motion)
    f = Quotes()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(ROOT + "/r8")
    p.locator(".editor").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def price(p):
    click(p, "USD")
    p.fill("#unit-price", "875.25")
    p.fill("#qty", "90")
    click(p, "Choose Incoterm")
    click(p, "FOB")
    p.fill("#days", "18")


def quality(p):
    click(p, "Check quality")
    for name, answer in zip(
        ["Moisture", "Broken grains", "Foreign matter"], ["13", "4", "0.7"]
    ):
        p.get_by_label(name, exact=True).fill(answer)


def terms(p):
    click(p, "Payment terms")
    p.fill("#port", "Mundra")
    p.fill("#valid", stamp(14400)[:10])
    p.locator(".payments").click()
    click(p, "Letter of credit at sight")
    click(p, "Done")
    p.fill("#quote-notes", "Packed in sealed 25 kg bags.")


def review(p):
    click(p, "Review quote")
    p.locator(".quote-paper").wait_for()


def check(p, label, failures):
    p.evaluate(
        "()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))"
    )
    issues = p.evaluate(BOUNDS)
    if p.evaluate(
        """()=>Array.from(document.querySelectorAll('.minisum h2,.docTotal h2,.sum h2')).some(el=>el.scrollWidth>el.clientWidth+1)"""
    ):
        issues.append("Total clipped")
    if issues:
        failures.append((label, p.viewport_size, issues[:3]))


def layouts(b):
    failures = []
    for theme in ["light", "dark"]:
        ctx, p, f, errors = start(b, theme=theme)
        for name, step in [
            ("Pricing", price),
            ("Quality", quality),
            ("Terms", terms),
            ("Review", review),
        ]:
            p.set_viewport_size({"width": 1440, "height": 900})
            step(p)
            for w, h in SIZES:
                p.set_viewport_size({"width": w, "height": h})
                check(p, theme + " " + name, failures)
        assert not f.writes and not errors, errors
        ctx.close()
    assert not failures, failures[:8]
    print(8 * len(SIZES), "responsive quotation checks passed")


def many_limits(b):
    ctx, p, f, errors = start(b, 320, 480)
    f.specs.extend(
        [
            {**s, "name": f"Protein test {i}", "parameterId": f"extra{i}"}
            for i, s in enumerate(f.specs * 5)
        ]
    )
    p.reload()
    click(p, "Quality")
    expect(p.locator(".specList input").nth(2)).to_be_visible()
    p.get_by_label("Moisture", exact=True).fill("12")
    inputs = p.locator(".specList input")
    assert inputs.count() > 6
    inputs.last.fill("11")
    expect(inputs.last).to_be_in_viewport()
    p.get_by_label("Moisture", exact=True).scroll_into_view_if_needed()
    expect(inputs.last).to_have_value("11")
    expect(p.get_by_label("Moisture", exact=True)).to_have_value("12")
    assert not errors and not f.writes
    ctx.close()


def hold(p):
    p.locator(".submit").focus()
    p.keyboard.down("Space")
    p.wait_for_timeout(1450)
    p.keyboard.up("Space")


def journey(b, w, h, theme):
    ctx, p, f, errors = start(b, w, h, "no-preference", theme)
    problems = []

    def bounds(label):
        p.wait_for_timeout(480)
        check(p, label, problems)

    click(p, "Check quality")
    expect(p.locator("dialog [role=alert]")).to_contain_text("positive unit price")
    click(p, "OK")
    price(p)
    p.fill("#qty", "121")
    click(p, "Check quality")
    expect(p.locator("dialog [role=alert]")).to_contain_text("at most")
    click(p, "OK")
    p.fill("#qty", "90")
    quality(p)
    expect(p.locator(".quality-foot")).to_contain_text("1 flagged")
    click(p, "Payment terms")
    p.locator(".payments").click()
    bounds("Payment choices")
    click(p, "Done")
    click(p, "Pricing")
    quality(p)
    terms(p)
    review(p)
    bounds("Review")
    expect(p.locator(".quote-paper")).to_contain_text("78,772.50")
    expect(p.locator(".quote-paper")).to_contain_text("1 of 3 flagged")
    click(p, "Details")
    bounds("Quote readout")
    expect(p.locator(".readout")).to_contain_text("Foreign matter")
    last = p.locator(".readout p").last
    last.scroll_into_view_if_needed()
    expect(last).to_be_in_viewport()
    click(p, "Close")
    p.locator(".submit").click()
    assert not f.writes
    f.failure = 503
    hold(p)
    expect(p.locator("dialog [role=alert]")).to_be_visible()
    click(p, "OK")
    f.failure = 0
    hold(p)
    expect(p.locator("dialog")).to_contain_text("Quotation received")
    bounds("Success")
    assert len(f.writes) == 2 and f.writes[0] == f.writes[1]
    assert f.writes[0] == {
        "priceMinor": 87525,
        "currency": "USD",
        "quantity": "90",
        "unit": "MT",
        "incoterm": "FOB",
        "leadTimeDays": 18,
        "portOfLoading": "Mundra",
        "validUntil": stamp(14400)[:10],
        "paymentTerms": ["lc_sight"],
        "notes": "Packed in sealed 25 kg bags.",
        "specs": [
            {"parameterId": "p" + str(i), "value": v}
            for i, v in enumerate(["13", "4", "0.7"])
        ],
    }
    click(p, "View quotation")
    bounds("Sent")
    click(p, "Revise quote")
    expect(p.locator("#qty")).to_have_value("90")
    p.fill("#qty", "80")
    click(p, "Cancel")
    click(p, "Discard changes")
    click(p, "Revise quote")
    expect(p.locator("#qty")).to_have_value("90")
    p.fill("#qty", "75")
    click(p, "Review")
    hold(p)
    click(p, "View quotation")
    assert f.writes[-1]["quantity"] == "75"
    click(p, "Revise quote")
    p.fill("#qty", "65")
    click(p, "Review")
    f.failure = 409
    f.saved["editable"] = False
    hold(p)
    click(p, "OK")
    expect(p.locator(".quote-paper")).to_contain_text("75 MT")
    expect(p.locator(".docActions")).to_contain_text("Desk review")
    assert not p.locator(".submit").count()
    p.reload()
    expect(p.locator(".docActions")).to_contain_text("Desk review")
    assert not errors and not problems, (errors, problems)
    ctx.close()
    print(theme, w, h, "quote, retry, revise, lock passed")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=which("chromium"), args=["--no-sandbox"]
        )
        layouts(browser)
        many_limits(browser)
        for size in [
            (1440, 900, "light"),
            (390, 844, "dark"),
            (568, 320, "light"),
            (320, 480, "dark"),
        ]:
            journey(browser, *size)
        browser.close()
