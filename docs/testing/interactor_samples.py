"""CX-233. Record what the browser tests' fixtures answer on each screen, so the
component interactor can open every page without a sign-in or a database.

Run a production build of the frontend, then:
    INTERACTOR_ORIGIN=http://localhost:3000 python docs/testing/interactor_samples.py
Writes frontend/public/interactor/samples.json and the photos beside it.
"""
import base64
import hashlib
import json
import os
import sys
import time
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

ORIGIN = os.environ.get("INTERACTOR_ORIGIN", "http://localhost:3000")
for name in ("ORIGIN", "PROFILE_TEST_ORIGIN", "LISTINGS_TEST_ORIGIN", "PASSPORT_TEST_ORIGIN", "SELLER_TEST_ORIGIN",
             "SETTINGS_TEST_ORIGIN", "WALLET_TEST_ORIGIN", "PUBLIC_TEST_ORIGIN"):
    os.environ[name] = ORIGIN

from playwright.sync_api import Browser, Page, sync_playwright  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "frontend/public/interactor"
DEALS = {"quotations": "Quotation", "negotiations": "Negotiation", "samples": "Samples", "term_sheets": "Term sheet",
         "seller_loi": "Letter of intent", "seller_contract": "Contract", "seller_production": "Production",
         "seller_shipping": "Shipping", "seller_payments": "Payments", "seller_disputes": "Disputes",
         "seller_review": "Trade review"}
TRADE = {"loi": "letter of intent", "terms": "term sheet", "contract": "sales contract", "shipping": "shipping files"}
ADMIN = {"": "Overview", "listings": "Listing reviews", "rfqs": "Request matching", "execution": "Execution",
         "finance": "Finance", "users": "Account directory", "users/4812": "Account details", "kyb-types": "Document types",
         "listing-templates": "Listing templates", "admins": "Staff accounts", "credits": "Credits",
         "trade-controls": "Trade controls"}
seen, screens, bodies, images = [], [], {}, {}


class Opened(Exception):
    pass


def first_page(check):
    """The page a test opens, before the test starts using it."""
    real, box = Page.goto, {}

    def goto(self, *args, **kwargs):
        real(self, *args, **kwargs)
        box["page"] = self
        raise Opened

    Page.goto = goto
    try:
        check()
    except Opened:
        pass
    finally:
        Page.goto = real
    return box["page"]


def page_of(parts):
    return next(x for x in parts if isinstance(x, Page))


def record(page, group, name, steps=None):
    seen.clear()
    page.set_viewport_size(dict(width=1440, height=900))
    page.reload(wait_until="load")
    if steps:
        steps()
    page.wait_for_timeout(1300)
    page.set_viewport_size(dict(width=390, height=844))
    page.wait_for_timeout(500)
    replies = {}
    for response in [r for r in seen if r.frame.page == page]:
        url = urlsplit(response.url)
        path = url.path + (f"?{url.query}" if url.query else "")
        try:
            body = response.body()
        except Exception:  # A cancelled request has no body, and the page asked again.
            continue
        if response.request.resource_type == "image":
            if not response.ok:
                continue
            kind = response.headers.get("content-type", "").split("/")[-1].split(";")[0].replace("jpeg", "jpg").replace("svg+xml", "svg")
            file = f"{hashlib.sha1(body).hexdigest()[:12]}.{kind}"
            (OUT / file).write_bytes(body)
            images[path] = f"/interactor/{file}"
            continue
        kind = response.headers.get("content-type", "application/json")
        text = body.decode("utf-8") if "json" in kind or kind.startswith("text/") else None
        row = [response.status, kind, text] if text is not None else [response.status, kind, base64.b64encode(body).decode(), 1]
        key = hashlib.sha1(json.dumps(row).encode()).hexdigest()[:8]
        bodies[key] = row
        replies[f"{response.request.method} {path}"] = key
    url = urlsplit(page.url)
    screens.append(dict(group=group, name=name, path=url.path + (f"?{url.query}" if url.query else "") + (f"#{url.fragment}" if url.fragment else ""),
                        replies=replies))
    print(f"{group} / {name}: {len(replies)} replies", flush=True)


def signed_in(browser, route):
    context = browser.new_context(reduced_motion="reduce", service_workers="block")
    context.add_cookies([dict(name="cor1x_session", value="isolated", url=ORIGIN)])
    context.route("**/*", route)
    return context.new_page()


def run(browser):
    import admin_portal, admin_workspace, business_profile, buyer_home, buyer_market, buyer_workspace
    import listing_editor, listings, passport, rfq_matches, seller_home, settings, wallet

    market = buyer_market.Market()
    market.guest = True

    def signed_out(route):
        if route.request.url.endswith("/public/countries"):
            return route.fulfill(json={"items": [dict(code="IN", name="India"), dict(code="AE", name="United Arab Emirates")]})
        if route.request.url.endswith("/admin/me"):
            return route.fulfill(status=401, json={"detail": "Sign in first."})
        return market.route(route)

    guest = signed_in(browser, signed_out)
    for name, path in (("Sign in", "/login"), ("Sign up", "/signup"), ("Forgot password", "/forgot-password"),
                       ("Staff sign in", "/admin/login")):
        guest.goto(ORIGIN + path)
        record(guest, "Sign in", name)
    for name, path in (("Public home", "/"), ("Market, signed out", "/products"),
                       ("Product, signed out", "/products/1"), ("Terms", "/terms"), ("Privacy", "/privacy"),
                       ("Page not found", "/not-a-page")):
        guest.goto(ORIGIN + path)
        record(guest, "Public", name)

    record(first_page(lambda: seller_home.check(browser, True)), "Seller", "Seller home")
    for name, module in (("Listings", listings), ("Request matches", rfq_matches), ("Wallet", wallet), ("Account and passport", passport)):
        page = page_of(module.setup(browser))
        module.visit(page)
        record(page, "Seller", name)
    for name, state in (("New listing", "new"), ("Edit listing", "draft")):
        parts = listing_editor.setup(browser)
        listing_editor.visit(page_of(parts), next(x for x in parts if isinstance(x, listing_editor.Editor)), state)
        record(page_of(parts), "Seller", name)
    record(first_page(lambda: business_profile.check(browser)), "Seller", "Business profile")
    for area in ("overview", "security", "banks", "preferences"):
        page = page_of(settings.setup(browser))
        settings.visit(page, area)
        record(page, "Seller", f"Settings, {area}")
    for module, name in DEALS.items():
        record(page_of(__import__(module).start(browser)), "Trade", name)

    page = signed_in(browser, buyer_home.Buyer().route)
    page.goto(ORIGIN + "/dashboard/buying")
    record(page, "Buyer", "Buyer home")
    market.guest = False
    page = signed_in(browser, market.route)
    page.goto(ORIGIN + "/products")
    record(page, "Buyer", "Market")
    page = signed_in(browser, buyer_workspace.Buyer().route)
    for name, path in [("Requests", ""), ("New request", "/new"), ("Draft request", "/d1"),
                       *((f"Trade, {TRADE.get(section, section)}", f"/t1#{section}") for section in buyer_workspace.SECTIONS)]:
        page.goto("about:blank")
        page.goto(ORIGIN + "/dashboard/requests" + path)
        record(page, "Buyer", name)

    page = page_of(admin_portal.setup(browser))
    for path, name in ADMIN.items():
        admin_portal.visit(page, path)
        # Staff give a reason before an account opens, so record that step too.
        record(page, "Control Tower", name, (lambda: admin_portal.visit(page, "users/4812")) if "/" in path else None)
        if not path:
            record(first_page(lambda: admin_workspace.setup(browser)), "Control Tower", "Business applications")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.iterdir():
        old.unlink()

    def watched(opens):
        def wrapper(self, **kwargs):
            opened = opens(self, **{**kwargs, "service_workers": "block"})
            opened.on("response", lambda r: seen.append(r) if r.url.startswith(ORIGIN + "/api/") else None)
            return opened
        return wrapper

    Browser.new_context, Browser.new_page = watched(Browser.new_context), watched(Browser.new_page)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox", "--no-proxy-server"])
        run(browser)
        browser.close()
    (OUT / "samples.json").write_text(json.dumps(
        dict(recordedAt=int(time.time() * 1000), screens=screens, bodies=bodies, images=images), separators=(",", ":"), ensure_ascii=False))
    print(len(screens), "screens")


sys.exit(main())
