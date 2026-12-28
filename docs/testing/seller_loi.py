"""CX-205. Use LISTINGS_TEST_ORIGIN with a local production build. All API calls are intercepted."""
from shutil import which
from urllib.parse import urlsplit

from listings import CHECK
from playwright.sync_api import expect, sync_playwright
from rfq_matches import ORIGIN, ROOT, SIZES, click, setup, stamp
from term_sheets import Terms, version

URL = ROOT + "/r8/trade/loi"
BOUNDS = CHECK.replace(".my-listings", ".loi-home").replace(
    ".listing-body",
    ".loi-grid,.loi-page,.loi-title,.loi-area,.loi-controls,.loi-sign,.loi-commercial,.loi-dock,.loi-record,.loi-form,.loi-summary,.loi-receipt,.ts-bar,.q-sheet"
).replace("button,a,input", "button,a,input:not([type=checkbox])")

BODY = """LETTER OF INTENT TO SELL
Reference CX-4821-LOI-S · Template LOI_SELL v1

Between
  Corridor One X, Mundra, India ("the Buyer"), and
  Kaveri Foods, Kandla, India ("the Seller").

1. Goods
   Basmati rice, packed in 50 kg bags.
   Quality: 1121 Steam Grade A.
   Quantity: 90 MT.

2. Price and payment
   USD 850.00 per MT, FOB Mundra; total USD 76,500.00.
   Payment: LC at sight.

3. Delivery
   From Mundra. Delivery window: 19–23 Jun 2027.

4. Next step
   The Buyer and the Seller intend to sign a purchase contract on these terms
   within five business days of both signing this letter. If the contract is
   not signed in that time, this letter lapses.

5. This letter is based on version 3 of the agreed term
   sheet (reference 333333333333). A later agreed version voids it.

6. Notes
   Keep dry in transit.

Signed for the Seller by a person authorised to bind it, and for the Buyer by
its authorised signatory, in the Corridor One X platform.
"""


class Letters(Terms):
    def __init__(self):
        super().__init__()
        self.versions = [version(3, "agreed")]
        self.doc = dict(id="letter-1", kind="loi", status="issued", valueMinor=7650000, currency="USD",
                        body=BODY, contentSha256="a"*64, issuedAt=stamp(-60), expiresAt=stamp(6000),
                        voidReason=None, youSignedAt=None, corridorSignedAt=None, effectiveAt=None)
        self.old = dict(self.doc, id="old", status="void", issuedAt=stamp(-240), voidReason="New terms agreed.")
        self.docs = [dict(self.doc, kind="contract", id="contract", body="CONTRACT ONLY"), self.doc, self.old]

    def route(self, route):
        req = route.request
        if not req.url.startswith(ORIGIN + "/api/v1/deals/CX-4821/documents"):
            return super().route(route)
        if req.method == "GET":
            return route.fulfill(json={"items": self.docs})
        self.writes.append((urlsplit(req.url).path, req.post_data_json))
        if self.failure:
            return route.fulfill(status=self.failure, json={"detail": "Letter changed"})
        self.doc.update(status="party_signed", youSignedAt=stamp(0))
        if self.lost:
            return route.abort()
        return route.fulfill(json=self.doc)


def start(browser, w=1440, h=900, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(browser, w, h, motion)
    f = Letters()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL)
    p.locator(".loi-tabs").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def read_all(p):
    pages = []
    for _ in range(80):
        pages.append(p.locator(".loi-copy[aria-live]").text_content())
        if not p.get_by_role("button", name="Next page").is_enabled():
            return "".join(pages)
        click(p, "Next page")
    raise AssertionError("Letter did not end")


def oversized_text(browser, width, height, theme):
    """Text-only zoom changes the rendered copy without resizing the page box."""
    ctx, p, fixture, errors = start(browser, width, height, theme)
    try:
        copy = p.locator(".loi-copy[aria-live]")
        pager = p.locator(".loi-controls b")
        expect(copy).not_to_be_empty()
        original_count = int(pager.inner_text().split()[-1])
        copy.evaluate("""e => e.style.fontSize = 2 * parseFloat(getComputedStyle(e).fontSize) + 'px'""")
        p.wait_for_function("""n => Number(document.querySelector('.loi-controls b')
            .innerText.split(' ').pop()) > n""", arg=original_count)
        chunks = []
        for _ in range(120):
            assert copy.evaluate("""e => {
                const box = e.getBoundingClientRect()
                const area = e.parentElement.getBoundingClientRect()
                return box.bottom <= area.bottom + 1 && e.scrollWidth <= e.clientWidth + 1
            }"""), (width, theme, pager.inner_text())
            chunks.append(copy.text_content())
            if not p.get_by_role("button", name="Next page").is_enabled():
                break
            click(p, "Next page")
        assert "".join(chunks) == BODY[len("LETTER OF INTENT TO SELL"):]
        assert not errors and not fixture.writes
        print(width, theme, "double-size text", original_count, "to", len(chunks), "pages, all clauses preserved")
    finally:
        ctx.close()


def ceremony(p):
    if p.get_by_role("button", name="Sign letter").count():
        click(p, "Sign letter")
    p.get_by_placeholder("e.g. Director").fill(" Director ")
    expect(p.get_by_role("button", name="Review & sign")).to_be_disabled()
    p.get_by_text("I’m authorised", exact=False).click()
    click(p, "Review & sign")
    p.locator(".ts-hold").wait_for()


def hold(p):
    p.locator(".ts-hold").focus()
    p.keyboard.down("Space")
    p.wait_for_timeout(1220)
    p.keyboard.up("Space")



def refresh(p):
    with p.expect_response("**/CX-4821/documents"):
        click(p, "Refresh letter")
    p.wait_for_timeout(100)


def layouts(browser, theme):
    ctx, p, f, errors = start(browser, theme=theme)
    count = 0

    def sweep(name):
        nonlocal count
        for w, h in SIZES:
            p.set_viewport_size(dict(width=w, height=h))
            p.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
            bad = p.evaluate(BOUNDS)
            assert not bad, (theme, name, w, h, bad)
            count += 1

    sweep("review")
    click(p, "History")
    sweep("history")
    click(p, "Close")
    click(p, "Larger text")
    sweep("larger")
    p.set_viewport_size(dict(width=390, height=844))
    p.wait_for_timeout(150)
    click(p, "Basmati rice")
    sweep("summary")
    click(p, "Close")
    p.set_viewport_size(dict(width=390, height=844))
    p.wait_for_timeout(150)
    assert read_all(p) == BODY[len("LETTER OF INTENT TO SELL"):]
    click(p, "Sign letter")
    sweep("authority")
    p.get_by_placeholder("e.g. Director").fill("Director")
    p.get_by_text("I’m authorised", exact=False).click()
    click(p, "Review & sign")
    sweep("confirmation")
    click(p, "Close")
    f.doc.update(status="party_signed", youSignedAt=stamp(-15))
    refresh(p)
    sweep("waiting")
    f.doc.update(status="signed", corridorSignedAt=stamp(0))
    refresh(p)
    sweep("signed")
    click(p, "View record")
    sweep("record")
    click(p, "Close")
    f.docs = [f.old]
    refresh(p)
    sweep("void")
    click(p, "Why void?")
    expect(p.locator("dialog")).to_contain_text("New terms agreed.")
    click(p, "Close")
    f.docs = []
    refresh(p)
    expect(p.get_by_text("Awaiting your letter")).to_be_visible()
    sweep("empty")
    assert not errors and not f.writes, errors
    ctx.close()
    print(theme, count, "layout checks passed", flush=True)


def journey(browser, w, h, theme, outcome):
    ctx, p, f, errors = start(browser, w, h, theme, "no-preference")
    assert "CONTRACT ONLY" not in p.locator("body").inner_text()
    if outcome == "success":
        click(p, "History")
        p.get_by_text("Earlier letter").click()
        click(p, "Latest letter")
        click(p, "Obligations")
        click(p, "Continue")
        expect(p.get_by_role("button", name="Payment")).to_have_attribute("aria-pressed", "true")
        click(p, "Goods")
    assert read_all(p) == BODY[len("LETTER OF INTENT TO SELL"):]
    ceremony(p)
    p.locator(".ts-hold").click()
    p.wait_for_timeout(1100)
    assert not f.writes
    if outcome == "stale":
        f.doc.update(contentSha256="b"*64, body=BODY+"Reissued.")
    elif outcome == "suspended":
        f.chat["suspended"] = True
    elif outcome == "lost":
        f.lost = True
    elif outcome == "conflict":
        f.failure = 409
    hold(p)
    if outcome in ("stale", "suspended"):
        expect(p.locator("dialog")).to_contain_text("No signature was sent")
        assert not f.writes
    else:
        assert f.writes == [("/api/v1/deals/CX-4821/documents/letter-1/sign",
                             dict(contentSha256="a"*64, signerRole="Director", authorityConfirmed=True))]
        expect(p.locator("dialog")).to_contain_text("You signed" if outcome == "success" else "Check signature status")
        click(p, "Done")
        if outcome != "conflict":
            expect(p.get_by_role("button", name="View record")).to_be_visible()
            assert f.doc["status"] == "party_signed"
    assert not errors, errors
    ctx.close()


def restrictions(browser):
    ctx, p, f, errors = start(browser)
    f.doc.update(expiresAt=stamp(-1), body="Unfamiliar template\n"+"X"*1500+"\nFinal line")
    refresh(p)
    expect(p.get_by_text("Expired", exact=True).first).to_be_attached()
    assert read_all(p) == f.doc["body"]
    expect(p.locator(".loi-fact")).to_have_count(0)
    expect(p.get_by_placeholder("e.g. Director")).to_have_count(0)
    f.chat["side"] = "buyer"
    refresh(p)
    expect(p.get_by_text("This trade is unavailable.")).to_be_visible()
    assert not errors and not f.writes, errors
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        for mode in ["light", "dark"]:
            layouts(browser, mode)
            for w, h in [(390, 844), (1366, 768)]:
                oversized_text(browser, w, h, mode)
        for index, result in enumerate(["success", "success", "lost", "stale", "suspended", "conflict"]):
            journey(browser, *((390, 844, "dark") if index % 2 else (1440, 900, "light")), result)
        restrictions(browser)
        browser.close()
        print("Seller LOI journeys passed")
