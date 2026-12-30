"""CX-213. Run local Next with API_PROXY_TARGET=http://127.0.0.1:3389.
Use LISTINGS_TEST_ORIGIN for Next. Isolate all SSR and browser reads and draft writes.
"""
import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from shutil import which
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from listings import Fixture, ORIGIN, SIZES


def lot(i):
    name, category = [
        ("1121 Basmati rice", "Rice"), ("Red lentils", "Pulses"), ("Milling wheat", "Wheat"),
        ("Black pepper", "Spices"), ("White sugar", "Sugar"), ("Pusa Basmati rice", "Rice"),
        ("Sona Masoori", "Rice"), ("Long grain rice " * 10, "Rice"),
    ][i % 8]
    return dict(id=str(i), name=name, category=category, variety=None, grade="Premium", originCountry="India",
                originState="Haryana" if i % 2 == 0 else "Punjab", packaging="25 kg bags", quantity="30" if i == 6 else "250",
                unit="kg" if i == 4 else "MT", moq="10", capacityPerMonth="400", capacityUnit="MT", incoterms=["FOB"],
                priceVisible=True, priceMin="825" if i != 2 else None, priceMax="9999.50" if i == 1 else None,
                currency="INR" if i == 1 else "USD", priceValidUntil="2027-02-01", photo=None,
                seller=dict(companyCode="IN-00000111" if i == 3 else f"IN-{10000000+i}", verified=True))


class Market(Fixture):
    guest = offline = False

    def catalogue(self, url):
        path = url.path.removeprefix("/v1")
        query = {k: values[0] for k, values in parse_qs(url.query).items()}
        if path == "/public/catalog/facets":
            return 200, dict(categories=[dict(value=x, count=1) for x in ["Rice", "Pulses", "Sugar", "Spices", "Wheat"]],
                             originStates=[dict(value="Haryana", count=12)], priceMin=None, priceMax=None)
        if self.offline:
            return 503, {}
        rows = [lot(i) for i in range(31)]
        if self.guest or self.status != "verified":
            for row in rows:
                row.update(priceVisible=False, priceMin=None, priceMax=None, priceValidUntil=None, currency=None)
        if path == "/public/products":
            rows = [r for r in rows if query.get("q", "").lower() in r["name"].lower()
                    and query.get("category", r["category"]) == r["category"]
                    and float(query.get("orderQuantity", 50)) >= float(r["moq"])]
            offset = int(query.get("offset", 0))
            return 200, dict(total=len(rows), items=rows[offset:offset + int(query.get("limit", 24))])
        item = next((x for x in rows if x["id"] == path.split("/")[-1]), None)
        if item is None:
            return 404, {}
        return 200, dict(**item, description="Long description. " * 40, photos=[],
                         specs=[dict(name="Moisture", value="12", operator="MAX", unit="%", testMethod=None)],
                         certificates=[dict(id=str(j), name=f"Certificate {j}", url=f"/public/document/{j}") for j in range(3)])

    def route(self, route):
        req = route.request
        url = urlsplit(req.url)
        if req.url.startswith(ORIGIN + "/api/v1/"):
            path = url.path.removeprefix("/api/v1")
            if path.startswith(("/public/products", "/public/catalog/")):
                code, data = self.catalogue(url._replace(path=path))
                return route.fulfill(status=code, json=data)
            if self.guest and path == "/me":
                return route.fulfill(status=401, json={})
            if path == "/rfqs" and req.method == "POST":
                self.calls.append((req.method, path, req.post_data_json))
                return route.fulfill(json={"id": "fixture-draft"})
        return super().route(route)


def run():
    market = Market()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            code, data = market.catalogue(urlsplit(self.path))
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(data).encode())

    server = ThreadingHTTPServer(("127.0.0.1", 3389), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox", "--no-proxy-server"])
        p = browser.new_page(reduced_motion="reduce", service_workers="block")
        p.context.add_cookies([dict(name="cor1x_session", value="isolated", url=ORIGIN)])
        p.route("**/*", market.route)
        p.set_default_timeout(30000)
        p.set_default_navigation_timeout(90000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        shots = os.getenv("MARKET_SHOTS")

        def click(selector):
            p.locator(selector).first.click()

        def check(name):
            p.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))")
            bad = p.evaluate("""() => [...document.querySelectorAll(
              'html,body,.stage,.catalog,.lots,.lot,.lower,.facts,.inspect,.purchase,.cmp,.matrix,.finder,dialog[open],.sheet,.hero'
            )].filter(e=>e.clientWidth && e.clientHeight && (e.scrollWidth>e.clientWidth+2||e.scrollHeight>e.clientHeight+2))
            .map(e=>[e.className,e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])""")
            if bad:
                print("OVERFLOW", w, h, name, bad)
            if shots and w in (1440, 390, 320, 568, 1024):
                p.screenshot(path=f"{shots}/{w}-{theme}-{name}.jpg", quality=85)
            return len(bad)

        p.goto(ORIGIN + "/products")
        p.locator(".lot").first.wait_for()
        p.evaluate("document.fonts.ready")
        expect(p.locator(".profile")).to_be_visible()
        failures = 0
        sizes = [(1440, 900), (390, 844), (320, 568), (568, 320), (1024, 600), (320, 480),
                 (768, 1024), (1280, 720), (844, 390), (912, 684), (932, 430), (375, 667), (1024, 500)]
        if os.getenv("MARKET_FULL_SWEEP"):
            sizes = SIZES
        for theme in ["light", "dark"]:
            if theme == "dark":
                click(".topline .theme")
            for w, h in sizes:
                p.set_viewport_size(dict(width=w, height=h))
                failures += check("browse")
                click(".lot")
                failures += check("detail")
                for tab, name in [(2, "specifications"), (3, "documents")]:
                    click(f".spec button:nth-child({tab})")
                    records = p.locator(".records")
                    expect(records).to_be_visible()
                    failures += check(name)
                    assert records.evaluate("""e => {
                        e.scrollTop = e.scrollHeight;
                        return e.clientHeight >= 44 && e.scrollWidth <= e.clientWidth + 1 &&
                            e.lastElementChild.getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom + 1;
                    }"""), (name, w, h)
                click(".spec button:first-child")
                click(".purchase .actions button")
                failures += check("compare")
                click(".cmp .round:last-child")
                click(".filters")
                failures += check("filters")
                click(".sheet .round")
        print(len(sizes) * 12, "layout checks,", failures, "overflows")
        p.set_viewport_size(dict(width=390, height=844))
        click(".filters")
        expect(p.locator(".sheet")).to_contain_text("5 commodities · 1 origin state")
        p.get_by_role("combobox", name="Category").click()
        expect(p.get_by_role("option", name="Rice · 1")).to_be_visible()
        p.get_by_role("option", name="Wheat · 1").click()
        expect(p.locator("dialog[open]")).to_have_count(1)
        p.get_by_role("combobox", name="Category").click()
        p.get_by_role("option", name="All categories").click()
        p.get_by_label("Order quantity").fill("50")
        click(".sheet .primary")
        p.locator(".finder input").fill("Sona")
        click(".lot:has-text('Sona')")
        expect(p.locator(".lower .warning")).to_contain_text("30 MT")
        click(".spec button:nth-child(2)")
        expect(p.locator(".facts")).to_contain_text("max 12 %")
        expect(p.locator(".records")).to_contain_text("Long description. " * 39)
        expect(p.locator(".records dt").first).to_have_text("Moisture")
        click(".spec button:last-child")
        expect(p.locator(".facts a")).to_have_count(3)
        expect(p.locator(".facts a").first).to_have_attribute("href", "/api/v1/public/document/0")
        p.go_back()
        expect(p.locator(".finder input")).to_have_value("Sona")
        expect(p.locator(".catalog")).to_be_visible()
        p.goto(ORIGIN + "/products")
        # Exercise a non-default lot and change its partner. Closing the matrix
        # must not clear either selection or return to the first lot.
        p.locator(".lot").nth(1).click()
        click(".purchase .actions button")
        click(".pair button:last-child")
        p.locator(".sheet .option").nth(2).click()
        click(".cmp .round:last-child")
        expect(p.locator(".lot[aria-current]")).to_contain_text("Red lentils")
        click(".lot[aria-current]")
        click(".purchase .actions button")
        expect(p.locator(".pair button").last).to_contain_text("Milling wheat")
        p.keyboard.press("Escape")
        expect(p.locator(".hero .lot-name")).to_have_text("Red lentils")
        p.goto(ORIGIN + "/products")
        click(".lot")
        click(".purchase .actions button")
        click(".cmp .actions button:nth-child(2)")
        click(".sheet .primary")
        assert market.calls == [], market.calls
        click(".sheet .primary")
        p.wait_for_url("**/dashboard/requests/fixture-draft")
        assert market.calls == [("POST", "/rfqs", {"kind": "listing", "listingId": "5", "quantity": "10"})], market.calls
        p.goto(ORIGIN + "/products/3")
        expect(p.locator(".profile")).to_be_visible()
        expect(p.locator(".purchase .primary")).to_be_disabled()
        market.guest = True
        p.goto(ORIGIN + "/products/1")
        expect(p.locator(".purchase .price")).to_have_text("Verified only")
        expect(p.locator(".hero .meta")).to_contain_text("L-1")
        expect(p.get_by_role("link", name="Get verified")).to_have_attribute("href", "/signup?next=%2Fproducts%2F1")
        click(".spec button:last-child")
        expect(p.locator(".facts")).to_contain_text("Verify to open")
        assert not p.locator(".facts a").count()
        market.offline = True
        with p.expect_response(lambda r: r.url.startswith(ORIGIN + "/api/v1/public/products?") and r.status == 503):
            p.goto(ORIGIN + "/products")
        expect(p.locator(".catalog")).to_contain_text("Market unavailable")
        market.offline = False
        click(".catalog .primary")
        p.locator(".lot").first.wait_for()
        p.locator(".finder input").fill("No match")
        expect(p.locator(".catalog")).to_contain_text("No matching lots")
        click(".catalog .actions button")
        expect(p.locator(".finder input")).to_have_value("")
        click(".catalog .paging button:last-child")
        expect(p).to_have_url(re.compile("offset="))
        assert not errors, errors
        assert not failures, failures
        print("Market checks passed")
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    run()
