"""CX-200. Set LISTINGS_TEST_ORIGIN to a local Next build. All APIs are isolated."""

import re
from datetime import UTC, datetime, timedelta
from shutil import which
from urllib.parse import parse_qs, urlsplit

from listings import CHECK, ORIGIN, SIZES, Fixture, click
from playwright.sync_api import expect, sync_playwright

ROOT = ORIGIN + "/dashboard/requests/matched"
BOUNDS = CHECK.replace(".my-listings", ".rfq").replace(
    ".listing-body",
    ".rfq-work,.rfq-body,.rfq-tools,.rfq-rows,.rfq-preview,.rfq-actions,.rfq-facts,.rfq-heading,.rfq-footer,.rfq-content",
)


def stamp(minutes):
    return (datetime.now(UTC) + timedelta(minutes=minutes)).isoformat()


class Matches(Fixture):
    def __init__(self):
        super().__init__()
        self.cost = 2
        self.balance = 185
        self.status_code = 200
        self.items = []
        for i, (name, category, qty, minutes) in enumerate(
            [
                ("Basmati rice", "Rice", 120, 134),
                ("Yellow split peas", "Pulses", 80, 345),
                ("Black pepper", "Spices", 25, 650),
                ("Milling wheat", "Wheat", 350, 1090),
                ("White sugar", "Sugar", 200, 1680),
                ("Jasmine rice", "Rice", 60, 3030),
                ("Turmeric", "Spices", 40, 3600),
                ("Chana dal", "Pulses", 100, 3950),
                ("Cane sugar", "Sugar", 55, 4200),
                ("Bread wheat", "Wheat", 100, 4400),
                ("Cardamom", "Spices", 12, 5600),
            ]
        ):
            self.items.append(
                {
                    "id": f"r{i}",
                    "productName": name,
                    "category": category,
                    "quantity": str(qty),
                    "unit": "MT",
                    "deliveryCountry": "IN" if i % 2 else "AE",
                    "deliveryTo": f"2027-02-{8 + i * 2:02}",
                    "expiresAt": stamp(minutes),
                    "opened": i >= 8,
                    "openCost": 0 if i >= 8 else 2,
                    "matchedAt": stamp(-i - 1),
                }
            )

    def route(self, r):
        url = urlsplit(r.request.url)
        path = url.path.removeprefix("/api/v1")
        params = parse_qs(url.query)
        if not r.request.url.startswith(ORIGIN + "/api/v1/"):
            return super().route(r)
        if path == "/wallet":
            return r.fulfill(json={"balance": self.balance, "prices": []})
        if path == "/matched-rfqs":
            if self.fail:
                return r.fulfill(status=503, json={"detail": "Offline"})
            offset = int(params["offset"][0])
            # Short pages exercise loading beyond the first response.
            rows = [
                dict(row, openCost=0 if row["opened"] else self.cost)
                for row in self.items
            ]
            return r.fulfill(
                json={"items": rows[offset : offset + 6], "total": len(rows)}
            )
        if path == "/me/seller-home/items":
            sent = params["group"] == ["sent"]
            return r.fulfill(
                json={
                    "items": [
                        {
                            "id": "r10" if sent else "old",
                            "product": "Cardamom" if sent else "Chickpeas",
                            "quantity": "10 MT",
                            "state": "sent" if sent else "missed",
                            "deadline": stamp(-3500),
                        }
                    ],
                    "total": 1,
                }
            )
        if path.endswith("/open"):
            self.calls.append(path)
            if self.status_code != 200:
                return r.fulfill(status=self.status_code, json={"detail": "Failed"})
            row = next(row for row in self.items if row["id"] == path.split("/")[2])
            if not row["opened"]:
                self.balance -= self.cost
            row.update(opened=True, openCost=0)
            return r.fulfill(
                json={
                    **row,
                    "specs": [],
                    "incoterms": ["FOB"],
                    "grade": "Premium",
                    "packaging": "25 kg bags",
                    "certificates": [],
                    "destinationPort": "Jebel Ali",
                }
            )
        return super().route(r)


def setup(browser, width=1440, height=900, motion="reduce"):
    ctx = browser.new_context(
        viewport={"width": width, "height": height},
        reduced_motion=motion,
        service_workers="block",
    )
    f = Matches()
    ctx.add_cookies([{"name": "cor1x_session", "value": "isolated", "url": ORIGIN}])
    ctx.route("**/*", f.route)
    p = ctx.new_page()
    p.set_default_timeout(5000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, p, f, errors


def visit(p, suffix=""):
    p.goto(ROOT + suffix)
    p.locator(".rfq-row,.rfq-list [role=alert]").first.wait_for()
    p.evaluate("document.fonts.ready")


def status_tab(p, label):
    # Small screens shorten Ready to quote and hide counts for inactive tabs.
    name = r"Ready(?: to quote)?" if label == "Ready to quote" else re.escape(label)
    return p.locator(".rfq-tabs").get_by_role("button", name=re.compile(rf"^{name}(?:\s*\d+)?$"))


def layouts(browser):
    ctx, p, f, errors = setup(browser)
    visit(p)
    problems = []
    count = 0

    def check(stage):
        nonlocal count
        p.evaluate(
            "()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))"
        )
        bad = p.evaluate(BOUNDS)
        if bad:
            problems.append((width, height, stage, bad))
        count += 1

    for theme in ("light", "dark"):
        if theme == "dark":
            p.locator(".theme:visible").first.click()
        for width, height in SIZES:
            p.set_viewport_size({"width": width, "height": height})
            check("inbox")
            p.locator(".rfq-row").first.evaluate("b=>b.click()")
            check("preview")
            p.locator(".rfq-actions .primary:visible").first.evaluate("b=>b.click()")
            check("confirm")
            p.keyboard.press("Escape")
            p.locator(".rfq-chip.sort").evaluate("b=>b.click()")
            check("sort")
            p.keyboard.press("Escape")
            status_tab(p, "Missed").evaluate("b=>b.click()")
            check("missed")
            status_tab(p, "New").evaluate("b=>b.click()")
    ctx.close()
    assert not f.calls and not errors, (f.calls, errors)
    print(count, "layout checks", len(problems), "failures", flush=True)
    assert not problems, problems[:15]


def hold(p):
    button = p.get_by_role("button", name="Hold to open")
    button.focus()
    p.keyboard.down("Space")
    p.wait_for_timeout(1450)
    p.keyboard.up("Space")


def journey(browser, w, h):
    ctx, p, f, errors = setup(browser, w, h, "no-preference")
    visit(p)
    click(p, "Next page")
    click(p, "Previous page")
    p.get_by_role("button", name=re.compile(r", filter and sort matches$")).click()
    click(p, "Largest quantity")
    expect(p.locator(".rfq-row").first).to_contain_text("Milling wheat")
    click(p, "Search RFQ matches")
    p.locator("dialog input").fill("pepper")
    click(p, "Search")
    expect(p.locator(".rfq-row")).to_have_count(1)
    status_tab(p, "Ready to quote").click()
    expect(p.locator(".rfq-row")).to_have_count(2)
    status_tab(p, "Quoted").click()
    expect(p.locator(".rfq-row")).to_have_count(1)
    status_tab(p, "Missed").click()
    expect(p.locator(".rfq-row")).to_contain_text("Closed")
    status_tab(p, "New").click()
    p.locator(".rfq-row").first.click()
    click(p, "Open for 2 credits")
    p.keyboard.press("Escape")
    assert not f.calls
    visit(p, "/r7")
    p.wait_for_url(ROOT + "#match-r7")
    expect(p.locator(".rfq-hero h2").first).to_have_text("Chana dal")
    assert not f.calls
    click(p, "Open for 2 credits")
    hold(p)
    expect(p.get_by_role("link", name="Prepare quote")).to_be_visible()
    expect(p.locator(".balance")).to_contain_text("183")
    assert f.calls == ["/matched-rfqs/r7/open"]
    p.get_by_role("link", name="Prepare quote").click()
    p.wait_for_url(ROOT + "/r7")
    expect(p.get_by_text("Chana dal", exact=True).first).to_be_visible()
    assert f.balance == 183 and not errors, errors
    ctx.close()


def verification_pause(browser, width, height):
    ctx, p, fixture, errors = setup(browser, width, height, "reduce")
    for status in ("pending_verification", "rejected"):
        fixture.status = status
        visit(p)
        p.locator(".rfq-row").first.click()
        expect(p.get_by_role("link", name="Verify business")).to_have_attribute("href", "/dashboard/business")
        expect(p.get_by_role("button", name="Open for 2 credits")).to_have_count(0)
        p.keyboard.press("Escape")
        status_tab(p, "Ready to quote").click()
        p.locator(".rfq-row").first.click()
        expect(p.get_by_role("link", name="View request")).to_be_visible()
    assert not fixture.calls and not errors, errors
    ctx.close()


def failures(browser):
    ctx, p, f, errors = setup(browser)
    f.balance = 1
    f.fail = True
    visit(p)
    f.fail = False
    click(p, "Try again")
    expect(p.get_by_role("link", name="View wallet")).to_have_attribute(
        "href", "/dashboard/wallet?match=r0"
    )
    f.balance = 185
    visit(p)
    click(p, "Open for 2 credits")
    f.cost = 4
    hold(p)
    expect(p.locator(".stale")).to_contain_text("price changed")
    assert not f.calls
    click(p, "Open for 4 credits")
    f.status_code = 402
    hold(p)
    expect(p.locator(".stale")).to_contain_text("Insufficient")
    assert len(f.calls) == 1 and not errors, errors
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        for size in [(1440, 900), (390, 844)]:
            verification_pause(b, *size)
            journey(b, *size)
        failures(b)
        print("RFQ journeys passed", flush=True)
        layouts(b)
        b.close()
