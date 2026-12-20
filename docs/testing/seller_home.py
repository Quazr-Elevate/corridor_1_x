"""CX-193 against a local production build. All API calls use isolated fixtures."""
import os
from datetime import date, timedelta
from pathlib import Path
from shutil import which
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv("SELLER_TEST_ORIGIN", "http://localhost:3000")
OUT = os.getenv("SELLER_SCREENSHOTS")
ME = {
    "userId": "user", "businessId": "vendor", "role": "owner", "userType": "seller",
    "businessName": "Kaveri Foods", "email": "seller@example.test", "status": "verified",
    "verification": {"status": "verified", "missing": [], "mandatoryTotal": 5, "rejectedItems": []},
    "business": {"tradePosition": "both"}, "primary": {"fullName": "Maya Patel"},
    "branding": {"bannerUrl": ORIGIN + "/media/gen/wheat-1280.webp", "logoUrl": "/seller-logo.svg"},
    "displayCurrency": "USD", "showTour": False,
}


def overview(period="30d", empty=False):
    def item(name, state, **kwargs):
        return {"id": name.lower().replace(" ", "-"), "product": name, "state": state, **kwargs}

    ship = {"quantity": "50 t", "origin": "Mundra", "destination": "Jebel Ali", "dealCode": "CX-425",
            "vessel": "Sea freight", "shippedAt": "2026-06-12T04:00:00Z", "eta": "2026-06-18"}
    matches = [item(n, "new", deadline="2026-06-15T22:30:00Z") for n in ["Turmeric", "Chickpeas", "Cumin"]]
    quotes = [item(n, "opened", deadline="2026-06-15T07:20:00Z") for n in ["Basmati rice", "Ginger"]]
    ships = [item(n, "shipped", **ship) for n in ["Milling wheat", "Green tea", "Spices", "Sugar", "Rice", "Beans"]]
    rows = {
        "matches": matches, "quotes": quotes, "due": quotes + matches,
        "missed": [item(n, "missed", deadline="2026-06-14T18:00:00Z") for n in ["Green cardamom", "Coffee", "Sugar"]],
        "samples": [item("Turmeric", "requested")], "negotiations": [item("Cinnamon", "negotiating")],
        "fulfilment": [item("Milling wheat", "in_production")], "health": [item("Pepper", "paused"), item("Lentils", "draft")],
        "trades": ships, "shipments": ships, "sent": [],
    }
    dates = {"30d": [date(2026, 5, 17) + timedelta(days=5*i) for i in range(6)],
             "7d": [date(2026, 6, 9) + timedelta(days=i) for i in range(7)],
             "12m": [date(2025+i//12, 1+i%12, 1) for i in range(6, 18)]}[period]
    sales = [15400, 32750, 21900, 40100, 47400, 27100] * 2
    return {"period": period, "asOf": "2026-06-15T04:00:00Z",
            "dates": [d.isoformat() for d in dates],
            "sales": [] if empty else [{"currency": "USD", "amountsMinor": [v*100 for v in sales[:len(dates)]],
                                        "previousMinor": 16370000}],
            "payment": None if empty else {"amountMinor": 4825000, "currency": "USD", "dueAt": "2026-06-18T00:00:00Z",
                                            "dueEvent": "shipment", "dealCode": "CX-425", "rfqId": "milling-wheat"},
            "queues": {key: {"items": [] if empty else items, "total": 0 if empty else len(items)}
                       for key, items in rows.items()},
            "matched": 0 if empty else 32, "quoted": 0 if empty else 24, "negotiated": 0 if empty else 12,
            "contracted": 0 if empty else 8, "onTime": 0 if empty else 24}


def check(browser, reduced):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block",
                              reduced_motion="reduce" if reduced else "no-preference")
    ctx.add_cookies([{"name": "cor1x_session", "value": "isolated", "url": ORIGIN}])
    page = ctx.new_page()
    errors, writes = [], []
    mode = "normal"
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def intercept(route):
        request = route.request
        if not request.url.startswith(ORIGIN + "/"):
            return route.abort()
        url = urlsplit(request.url)
        if not url.path.startswith("/api/"):
            return route.continue_()
        if request.method != "GET":
            writes.append(url.path)
            return route.abort()
        path = url.path.removeprefix("/api/v1")
        if path == "/seller-logo.svg":
            return route.fulfill(content_type="image/svg+xml", body=(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
                '<path fill="#266041" d="M30 50Q12 49 10 33Q28 36 30 50M30 34Q14 33 13 18Q28 21 30 34'
                'M34 50Q52 49 54 33Q36 36 34 50M34 34Q50 33 51 18Q36 21 34 34"/>'
                '<path fill="#d4891a" d="M32 28Q23 19 32 8Q41 19 32 28"/></svg>'))
        if path == "/me":
            if mode == "rejected":
                return route.fulfill(json={**ME, "status": "rejected", "business": {"tradePosition": "seller"},
                    "verification": {**ME["verification"], "status": "rejected", "rejectedReason": "Replace the licence."}})
            return route.fulfill(json=ME)
        if path == "/wallet":
            return route.fulfill(json={"balance": 18, "prices": [{"action": "RFQ_VIEW", "credits": 3}]})
        if path.startswith("/me/seller-home"):
            if mode == "unavailable":
                return route.fulfill(status=404, json={"detail": "Not found"})
            args = {k: v[0] for k, v in parse_qs(url.query).items()}
            data = overview(args["period"], mode == "empty")
            if path.endswith("/items"):
                queue = data["queues"][args["group"]]
                offset = int(args["offset"])
                queue["items"] = queue["items"][offset:offset + int(args["limit"])]
                return route.fulfill(json=queue)
            for key, q in data["queues"].items():
                q["items"] = q["items"][:5 if key == "shipments" else 1]
            return route.fulfill(json=data)
        return route.fulfill(json={"items": [], "total": 0})

    ctx.route("**/*", intercept)
    page.set_default_timeout(4500)
    page.goto(ORIGIN + "/dashboard")
    home = page.locator(".seller-home")
    expect(home.locator(".task")).to_have_count(6)
    expect(home.locator(".metrics > a").last).to_have_attribute(
        "href", "/dashboard/requests/matched/milling-wheat/trade/payments?from=home"
    )

    def shot(name):
        if OUT and not reduced:
            page.screenshot(path=Path(OUT) / (name + ".png"))

    def frame(width, height, name):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(520 if OUT and not reduced else 45)
        shot(name)
        assert page.evaluate("document.documentElement.scrollHeight<=innerHeight && document.documentElement.scrollWidth<=innerWidth")
        for sel in [".primary-nav", ".task", ".business", ".insights", ".profile", ".portal", ".verification"]:
            assert page.locator(sel).evaluate_all("""nodes=>nodes.every(node=>{
              const r=node.getBoundingClientRect();
              return r.left>=-1 && r.top>=-1 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1 && r.height>0
            })"""), (sel, width, height)
        assert page.locator(".task").last.bounding_box()["height"] >= 24, (width, height)
        assert page.locator(".workspace").evaluate("n=>n.scrollHeight <= n.clientHeight + 2"), (width, height)
        page.mouse.move(0, 0)
        page.mouse.wheel(0, 900)
        assert page.evaluate("scrollY === 0")

    for dark in [False, True]:
        suffix = "dark" if dark else "light"
        if dark:
            page.locator(".theme:visible").click()
        expect(home).to_have_attribute("data-mode", suffix)
        for width, height, name in [(1440,900,"laptop"),(1280,720,"compact"),(1024,600,"small-laptop"),
                                    (768,1024,"tablet"),(844,390,"landscape"),(568,320,"horizontal"),
                                    (320,568,"small"),(375,667,"short"),(390,844,"mobile")]:
            frame(width, height, name + "-" + suffix)
        page.locator(".deck-switch button").last.click()
        frame(390,844,"mobile-performance-" + suffix)
        frame(320,568,"small-performance-" + suffix)
        page.get_by_role("combobox", name="Sales and RFQ period").click()
        page.get_by_role("option", name="7 days", exact=True).click()
        expect(page.locator(".bar")).to_have_count(7)
        page.locator(".responses .title-row button").click()
        expect(page.get_by_text("Quote pipeline", exact=True)).to_be_visible()
        page.locator(".responses .title-row button").click()
        page.locator(".missed").click()
        expect(page.get_by_text("Green cardamom", exact=True)).to_be_visible()
        page.keyboard.press("Escape")
        page.locator(".due").click()
        page.get_by_label("Next page").click()
        expect(page.get_by_text("Cumin", exact=True)).to_be_visible()
        page.locator("dialog .line").first.click()
        expect(page.get_by_text("Open for 3 credits")).to_be_visible()
        page.keyboard.press("Escape")
        page.get_by_role("combobox", name="Sales and RFQ period").click()
        page.get_by_role("option", name="30 days", exact=True).click()
        expect(page.locator(".bar")).to_have_count(6)
        page.locator(".deck-switch button").first.click()
    page.set_viewport_size({"width": 1366, "height": 768})
    page.locator(".ranges button").last.click()
    expect(page.locator(".bar")).to_have_count(12)
    page.get_by_label("Previous shipment").click()
    expect(page.locator(".cargo-info b")).to_have_text("Beans")
    page.get_by_label("Next shipment").click()
    expect(page.locator(".cargo-info b")).to_have_text("Milling wheat")
    for selector in [".profile", ".alerts", ".search"]:
        page.locator(selector).click()
        expect(page.locator("dialog")).to_be_visible()
        page.keyboard.press("Escape")
    with ctx.expect_page() as opened:
        page.locator(".portal a").click()
    buyer = opened.value
    buyer.wait_for_url(ORIGIN + "/dashboard/buying")
    assert page.url == ORIGIN + "/dashboard"
    expect(buyer.locator('a[aria-label="Corridor One X — home"]')).to_have_attribute("href", "/dashboard/buying")
    buyer.close()
    page.keyboard.press("Control+k")
    page.get_by_label("Search pages and actions").fill("Negotiations")
    page.locator("dialog .line").click()
    expect(page.locator("dialog h2")).to_have_text("Negotiations")
    page.keyboard.press("Escape")
    mode = "rejected"
    page.set_viewport_size({"width": 320, "height": 568})
    page.reload()
    expect(page.locator(".verification")).to_contain_text("Needs changes")
    expect(page.locator(".verification")).to_have_attribute("href", "/dashboard/business")
    expect(page.locator(".portal a")).to_have_count(0)
    page.locator(".alerts").click()
    expect(page.get_by_text("Replace the licence.")).to_be_visible()
    page.keyboard.press("Escape")
    page.set_viewport_size({"width": 1366, "height": 768})
    mode = "empty"
    page.reload()
    expect(page.get_by_text("No shipments in transit")).to_be_visible()
    expect(page.get_by_text("No sales this period")).to_be_visible()
    mode = "unavailable"
    page.reload()
    expect(page.get_by_text("Seller Home is awaiting a server update.")).to_be_visible()
    mode = "normal"
    page.get_by_text("Try again").click()
    expect(page.locator(".task")).to_have_count(6)
    assert not writes, writes
    assert not errors, errors
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        for reduce in [False, True]:
            check(browser, reduce)
        print("Seller Home checks passed with motion and reduced motion.")
        browser.close()
