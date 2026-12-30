"""CX-214. Set LISTINGS_TEST_ORIGIN to a local production build. No external requests."""

import os
import re
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from listings import ORIGIN, Fixture
from playwright.sync_api import sync_playwright

AT = "2026-06-01T12:30:00Z"
END = "2099-03-01"
CODE = "CX-AE-0012"
DEAL = "/deals/" + CODE
SECTIONS = [
    "offers",
    "request",
    "messages",
    "counters",
    "samples",
    "terms",
    "loi",
    "contract",
    "journey",
    "shipping",
    "payments",
    "delivery",
    "claims",
    "rating",
    "report",
]
DRAFT = {
    "id": "d1",
    "category": "Rice",
    "productName": "1121 Steam Basmati",
    "quantity": "250",
    "unit": "MT",
    "paymentTerms": "lc_sight",
    "deliveryCountry": "AE",
    "destinationPort": "Jebel Ali",
    "deliveryFrom": "2099-02-04",
    "deliveryTo": END,
    "targetPriceMin": 80500,
    "targetPriceMax": 85000,
    "currency": "USD",
    "notes": "25 kg, double stitched bags",
    "incoterms": ["FOB", "CIF"],
    "certificates": [],
    "specs": [],
    "missing": [],
    "status": "draft",
    "tracking": "draft",
    "kind": "open",
    "dealCode": None,
    "grade": "Grade A",
    "buyerCode": "AE-1234",
    "buyerCountry": "AE",
}
ACTIVE = dict(DRAFT, id="t1", status="matched", tracking="quoted", dealCode=CODE)
OFFER = {
    "id": "o1",
    "sellerCode": "IN-008201",
    "sellerState": "Punjab",
    "incoterm": "CIF",
    "leadTimeDays": 14,
    "specsMet": 4,
    "specsTotal": 4,
    "validUntil": END,
    "status": "published",
    "unlocked": True,
    "unlockCost": 2,
    "priceMinor": 82400,
    "currency": "USD",
    "quantity": "250",
    "unit": "MT",
    "portOfLoading": "Mundra",
    "paymentTerms": ["lc_sight"],
}
TERMS = dict(
    ACTIVE,
    version=1,
    status="issued",
    product=ACTIVE["productName"],
    quality="Grade A",
    packaging="25 kg bags",
    incoterm="CIF",
    portOfLoading="Mundra",
    priceMinor=82400,
    contentSha256="a" * 64,
    youAccepted=False,
    otherAccepted=True,
    issuedAt=AT,
)
DOC = {
    "status": "issued",
    "body": (
        "Purchase of 250 MT of 1121 Steam Basmati.\n\nDelivery to Jebel Ali under CIF terms. "
        * 32
    ),
    "contentSha256": "b" * 64,
    "valueMinor": 20600000,
    "currency": "USD",
    "expiresAt": END,
    "issuedAt": AT,
}


def items(rows):
    return {"items": rows, "total": len(rows)}


class Buyer(Fixture):
    def __init__(self):
        super().__init__()
        self.draft = DRAFT.copy()
        self.chosen = True
        self.unlocked = True
        self.price = 2

    def route(self, r):
        req = r.request
        if not req.url.startswith(ORIGIN + "/api/v1/"):
            return super().route(r)
        path = urlsplit(req.url).path.removeprefix("/api/v1")
        if req.method != "GET":
            self.calls.append((req.method, path, req.post_data_json))
            if path == "/rfqs/d1":
                self.draft.update(req.post_data_json)
            if path == "/rfqs/d1/submit":
                self.draft.update(
                    status="submitted", tracking="awaiting", dealCode="CX-123"
                )
            if path == "/offers/o1/unlock":
                self.unlocked = True
            if path == DEAL + "/choose":
                self.chosen = True
            return r.fulfill(json=self.draft)
        if path == DEAL + "/chat" and not self.chosen:
            return r.fulfill(status=404, json={"detail": "Awaiting selection"})
        fixtures = {
            "/wallet": {
                "balance": 50,
                "freeRfqs": None,
                "prices": [
                    {"action": k, "credits": self.price}
                    for k in ("RFQ_POST", "OFFER_UNLOCK", "SAMPLE_FEE")
                ],
            },
            "/public/products/p1": {"moq": "20.00", "unit": "MT"},
            "/rfqs": items([self.draft, ACTIVE]),
            "/rfqs/d1": self.draft,
            "/rfqs/t1": ACTIVE,
            "/rfqs/d1/seller-preview": self.draft,
            "/rfqs/d1/offers": items([]),
            "/rfqs/t1/offers": items(
                [
                    dict(
                        OFFER,
                        unlocked=self.unlocked,
                        priceMinor=82400 if self.unlocked else None,
                    )
                ]
            ),
            "/public/catalog/template": {
                "specParameters": [
                    {
                        "id": str(j),
                        "name": n,
                        "defaultOperator": "MAX",
                        "valueType": "number",
                        "unit": "%",
                        "isRequired": True,
                    }
                    for j, n in enumerate(
                        ["Moisture", "Broken grains", "Foreign matter"]
                    )
                ],
                "certificateTypes": [{"id": "cert", "name": "Organic"}],
            },
            DEAL + "/chat": {
                "dealCode": CODE,
                "side": "buyer",
                "dealStatus": "NEGOTIATING",
                "canWrite": True,
                "suspended": False,
                "counterpartyCode": "IN-008201",
                "messages": [
                    {
                        "id": str(i),
                        "author": "counterparty" if i % 2 else "you",
                        "body": "Can you confirm the lead time for this quantity?"
                        if i % 2
                        else "Fourteen days works for us.",
                        "createdAt": AT,
                        "status": "delivered",
                    }
                    for i in range(9)
                ],
            },
            DEAL + "/counters": items(
                [
                    {
                        "id": "n1",
                        "mine": False,
                        "priceMinor": 81800,
                        "currency": "USD",
                        "quantity": "250",
                        "status": "relayed",
                        "note": "For the full quantity",
                        "createdAt": AT,
                    }
                ]
            ),
            DEAL + "/samples": items(
                [
                    {
                        "id": "s1",
                        "status": "forwarded",
                        "hops": [{"status": "forwarded", "at": AT}],
                        "forwardCourierRef": "TX2392",
                        "createdAt": AT,
                    }
                ]
            ),
            DEAL + "/term-sheets": items([TERMS]),
            DEAL + "/documents": items(
                [dict(DOC, id=k, kind=k) for k in ("loi", "contract")]
            ),
            DEAL + "/timeline": {
                "dealCode": CODE,
                "status": "SHIPPED",
                "steps": [
                    {
                        "status": "SHIPPED",
                        "state": "current",
                        "label": "At sea",
                        "reachedAt": AT,
                    }
                ],
                "nextStep": "Arrival at Jebel Ali",
                "vessel": "Ocean Star",
                "eta": END,
                "blNumber": "B1234",
            },
            DEAL + "/shipping-documents": items(
                [
                    {
                        "id": str(i),
                        "kind": "bill_of_lading",
                        "number": "BL001-" + str(i),
                        "createdAt": AT,
                    }
                    for i in range(15)
                ]
            ),
            DEAL + "/milestones": items(
                [
                    {
                        "sequence": i + 1,
                        "kind": "balance",
                        "amountMinor": 10300000,
                        "currency": "USD",
                        "dueEvent": "shipment",
                        "dueDays": 10,
                        "dueAt": END,
                        "status": "open",
                    }
                    for i in range(2)
                ]
            ),
            DEAL + "/acceptance": {
                "status": "DELIVERED",
                "arrivedAt": AT,
                "claimWindowEndsAt": END,
                "canAccept": True,
                "canClaim": True,
                "claimOpen": False,
                "currency": "USD",
            },
            DEAL + "/claim": {
                "status": "open",
                "amountMinor": 30000,
                "offerMinor": 25000,
                "canRespond": True,
                "reason": "Five damaged bags",
                "currency": "USD",
                "evidence": [],
            },
            DEAL + "/rating": {"canRate": True, "locksAt": END},
            "/me/approach-reports": items([]),
        }
        if path in fixtures:
            return r.fulfill(json=fixtures[path])
        return super().route(r)


CHECK = """() => {
 const bad=[], root=document.querySelector('dialog[open]')||document.querySelector('.buyer-suite');
 if(!root)return ['missing frame'];
 if(document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth||scrollY||scrollX)bad.push('scroll');
 for(const el of [root,...root.querySelectorAll('.bs-card,.bs-main,.bs-content,.bs-pane,.bs-review,.bs-lines,.bs-fields,.bs-inset,.bs-grid,footer,.sheet,button,input,a,fieldset')]){
   // Rows may be below the fold inside their dedicated reader. Verify
   // reachability instead of assuming the complete record fits on one page.
   const reader=el.closest('.bs-records,fieldset:has(.bs-quality)');
   if(reader && reader!==el && el.matches('button,a,input')) {
     el.scrollIntoView({block:'nearest'});
     const box=el.getBoundingClientRect(), area=reader.getBoundingClientRect();
     if(box.top<area.top-1||box.bottom>area.bottom+1)bad.push([el.className,'unreachable']);
   }
   const b=el.getBoundingClientRect();
   if(!b.height||!b.width||getComputedStyle(el).visibility==='hidden')continue;
   const scroll=reader===el && getComputedStyle(el).overflowY==='auto';
   const dy=el.scrollHeight-el.clientHeight, dx=el.scrollWidth-el.clientWidth;
   if(reader && el.matches('.bs-quality') && getComputedStyle(reader).overflowY==='auto'){
     if(dx>2||el.scrollHeight>reader.scrollHeight+2)bad.push(['quality fields clipped']);
     continue;
   }
   if(b.y< -1||b.bottom>innerHeight+1||b.x< -1||b.right>innerWidth+1||(!el.matches('input,a,button')&&((dy>2&&!scroll)||dx>2)))
     bad.push([el.className||el.tagName,dx,dy,Math.round(b.bottom),el.innerText.slice(0,20)]);
 }
 return bad
}"""


def run(browser):
    ctx = browser.new_context(
        viewport={"width": 1366, "height": 768},
        reduced_motion="reduce",
        service_workers="block",
    )
    ctx.add_cookies([{"name": "cor1x_session", "value": "isolated", "url": ORIGIN}])
    f = Buyer()
    ctx.route("**/*", f.route)
    p = ctx.new_page()
    p.set_default_timeout(25000)
    errors = []
    p.on("pageerror", lambda e: (errors.append(str(e)), print(str(e)[:240])))
    out = os.getenv("BUYER_SHOTS")

    def visit(path):
        p.goto(ORIGIN + "/dashboard/requests" + path, wait_until="domcontentloaded")
        p.wait_for_selector(".buyer-suite")
        p.evaluate("document.fonts.ready")
        p.wait_for_timeout(350)
        print(path, p.locator("body").inner_text()[:110].replace("\n", " "))

    checks = 0

    def check(name):
        nonlocal checks
        checks += 1
        p.wait_for_timeout(100)
        p.wait_for_selector(".bs-load", state="hidden")
        p.wait_for_timeout(80)
        bad = p.evaluate(CHECK)
        if bad:
            print(name, bad[:5])
            errors.append((name, bad))
        if out and (bad or p.viewport_size["width"] in (390, 1366, 375)):
            p.screenshot(path=str(Path(out) / (name + ".png")))

    def sweep(label):
        for w, h in [(1366, 768), (390, 844), (320, 568), (844, 390), (1024, 600)]:
            p.set_viewport_size({"width": w, "height": h})
            for mode in range(2):
                prefix = f"{label}-{w}-{mode}"
                if mode:
                    p.evaluate(
                        "document.querySelector('.tools button:last-child').click()"
                    )
                p.wait_for_selector(
                    '.buyer-suite[data-mode="' + ("dark" if mode else "light") + '"]'
                )
                if label == "trade":
                    for s in SECTIONS:
                        p.evaluate("s=>location.hash=s", s)
                        check(prefix + "-" + s)
                        assert p.locator(".bs-kicker b").inner_text().split("/")[
                            0
                        ].strip() == str(SECTIONS.index(s) + 1).zfill(2)
                        assert "Try again" not in p.locator(".bs-pane").inner_text()
                        if w == 1366 and s == "shipping":
                            assert p.locator(".bs-pane a.bs-item").count() > 1
                elif label == "draft":
                    for i in range(6):
                        p.evaluate(
                            "i=>document.querySelectorAll('.bs-steps button')[i].click()",
                            i,
                        )
                        check(prefix + "-" + str(i))
                        assert (
                            p.locator(".bs-content .bs-kicker b")
                            .inner_text()
                            .startswith(str(i + 1).zfill(2))
                        )
                else:
                    check(prefix)
                if mode:
                    p.evaluate(
                        "document.querySelector('.tools button:last-child').click()"
                    )
            print("checked", label, w)
        p.set_viewport_size({"width": 1366, "height": 768})

    def click(text):
        p.get_by_role("button", name=text, exact=True).first.click()

    def hold(text, short=False):
        b = p.locator(f'button[aria-label^="{text}"]')
        b.wait_for()
        assert b.is_enabled(), text
        b.focus()
        p.keyboard.down("Space")
        p.wait_for_timeout(100 if short else 1850)
        p.keyboard.up("Space")
        p.wait_for_timeout(250)

    def section(s):
        p.evaluate("s=>location.hash=s", s)
        p.wait_for_timeout(260)
        check("action-" + s)

    if not os.getenv("BUYER_ACTIONS_ONLY"):
        for label, path in [
            ("trade", "/t1#offers"),
            ("draft", "/d1"),
            ("create", "/new"),
            ("index", ""),
        ]:
            visit(path)
            sweep(label)
        assert not f.calls, f.calls
    p.set_viewport_size({"width": 375, "height": 667})
    f.draft.update(kind="listing", listingId="p1", quantity="19999", unit="kg")
    visit("/d1")
    p.get_by_role("button", name=re.compile(r".+, change section$", re.I)).click()
    click("Review")
    p.get_by_text("Minimum order · 20 MT", exact=True).wait_for()
    assert not p.locator(".bs-spend").count()
    click("Fix request")
    p.get_by_label("Quantity", exact=True).wait_for()
    p.get_by_text("Minimum order · 20 MT", exact=True).wait_for()
    check("minimum-order")
    assert not f.calls
    f.draft = DRAFT.copy()
    visit("/new")
    product = p.get_by_label("Product", exact=True)
    p.locator(".bs-crops").get_by_text("Wheat").click()
    assert "wheat" in product.get_attribute("placeholder").lower()
    product.fill("My variety")
    p.locator(".bs-crops").get_by_text("Rice").click()
    assert product.input_value() == "My variety"
    assert "Basmati" in product.get_attribute("placeholder")
    product.fill("1121 Steam Basmati")
    click("Create draft")
    p.wait_for_selector(".bs-steps [aria-current=step]:nth-child(2)", state="attached")
    p.locator(".bs-quality input").nth(2).wait_for()
    assert p.locator(".bs-quality input").count() == 3
    assert not p.locator(".bs-quality .q-pager").count()
    assert f.calls[-1][1:] == (
        "/rfqs",
        {"kind": "open", "category": "Rice", "productName": "1121 Steam Basmati"},
    )
    p.get_by_role("button", name=re.compile(r".+, change section$", re.I)).click()
    check("sections")
    click("Delivery")
    p.get_by_role("button", name=re.compile(r"^Delivery country, .+")).click()
    check("country")
    p.keyboard.press("Escape")
    p.get_by_label("Destination port").fill("Khalifa")
    click("Continue")
    click("Review RFQ")
    p.wait_for_selector(".bs-spend")
    assert f.calls[-1][2]["destinationPort"] == "Khalifa"
    hold("Submit RFQ", True)
    assert len(f.calls) == 2
    f.price = 3
    hold("Submit RFQ")
    assert len(f.calls) == 2
    p.get_by_text("3 credits", exact=False).first.wait_for()
    hold("Submit RFQ")
    p.get_by_text("Request submitted", exact=True).wait_for()
    sweep("submitted")
    p.set_viewport_size({"width": 375, "height": 667})
    assert f.calls[-1][1] == "/rfqs/d1/submit"
    f.chosen = False
    f.unlocked = False
    visit("/t1#offer-o1")
    check("locked")
    hold("Unlock offer")
    # A refreshed RFQ may have the same ID while an unlocked offer has expired.
    choose = p.get_by_role("button", name="Choose offer", exact=False)
    choose.wait_for()
    original = OFFER["status"]
    try:
        OFFER["status"] = "expired"
        with p.expect_response("**/rfqs/t1/offers"):
            click("Refresh trade")
        p.locator(".bs-price").get_by_text("expired", exact=True).wait_for()
        assert choose.count() == 0 and not f.chosen
    finally:
        OFFER["status"] = original
    click("Refresh trade")
    choose.wait_for()
    with p.expect_response("**/CX-AE-0012/choose"):
        hold("Choose offer")
    assert f.chosen and f.unlocked
    section("messages")
    p.get_by_label("Message", exact=True).fill("Confirmed, thank you.")
    with p.expect_response("**/CX-AE-0012/chat"):
        click("Refresh trade")
    p.locator('[aria-label="Refresh trade"]:enabled').wait_for()
    assert p.get_by_label("Message", exact=True).input_value() == "Confirmed, thank you."
    with p.expect_response(lambda res: res.url.endswith(DEAL + "/chat") and res.request.method == "POST"):
        click("Send")
    assert f.calls[-1][1:] == (DEAL + "/chat", {"body": "Confirmed, thank you."})
    field = p.get_by_label("Message", exact=True)
    field.fill("First line")
    field.press("Enter")
    field.press("A")
    assert field.input_value() == "First line\nA"
    with p.expect_response(lambda res: res.url.endswith(DEAL + "/chat") and res.request.method == "POST"):
        field.press("Meta+Enter")
    assert f.calls[-1][1:] == (DEAL + "/chat", {"body": "First line\nA"})
    section("counters")
    click("Propose")
    check("proposal")
    p.locator("dialog input").first.fill("802.55")
    with p.expect_response(lambda res: res.url.endswith(DEAL + "/counters") and res.request.method == "POST"):
        hold("Send proposal")
    assert f.calls[-1][2]["priceMinor"] == 80255
    section("terms")
    with p.expect_response(lambda res: res.url.endswith(DEAL + "/term-sheets/1/accept") and res.request.method == "POST"):
        hold("Accept version")
    assert f.calls[-1][2] == {"contentSha256": "a" * 64}
    p.set_viewport_size({"width": 1366, "height": 768})
    section("loi")
    for _ in range(15):
        if p.get_by_text("Review & sign", exact=True).count():
            break
        click("Continue")
    click("Review & sign")
    check("signature")
    p.get_by_label("Signing role").fill("Director")
    assert p.locator('button[aria-label^="Sign document"]').is_disabled()
    p.locator("dialog input[type=checkbox]").evaluate("e=>e.click()")
    with p.expect_response(lambda res: res.url.endswith(DEAL + "/documents/loi/sign") and res.request.method == "POST"):
        hold("Sign document")
    assert f.calls[-1][2] == {
        "contentSha256": "b" * 64,
        "signerRole": "Director",
        "authorityConfirmed": True,
    }
    section("delivery")
    click("Raise claim")
    check("claim-form")
    p.keyboard.press("Escape")
    section("claims")
    click("Evidence · 0")
    check("evidence")
    p.keyboard.press("Escape")
    response = p.goto(ORIGIN + "/dashboard/no-such-trader-screen")
    assert response.status == 404
    p.get_by_role("heading", name="Page not found").wait_for()
    for href in ("/", "/products", "/dashboard", "/terms", "/privacy"):
        p.locator(f'.bs-recovery a[href="{href}"]').first.wait_for()
    check("recovery")
    print("Layout checks", checks, "issues", len(errors))
    print("Verified writes:", [c[1] for c in f.calls])
    p.emulate_media(reduced_motion="no-preference")
    visit("/t1#journey")
    p.wait_for_selector(".bs-hero video[src]")
    p.emulate_media(reduced_motion="reduce")
    p.wait_for_function("document.querySelector('.bs-hero video').paused")
    ctx.close()
    assert not errors, str(errors[:3])


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=which("chromium"),
            args=["--no-sandbox", "--no-proxy-server", "--disable-gpu"],
        )
        run(browser)
        browser.close()
