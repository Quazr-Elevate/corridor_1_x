"""CX-206. Run against LISTINGS_TEST_ORIGIN, a local Next production build.
Exercise the seller purchase contract route with all API traffic intercepted.
"""
from shutil import which

from playwright.sync_api import expect, sync_playwright
from rfq_matches import ROOT, SIZES, click, setup, stamp
from seller_loi import BOUNDS as LETTER_BOUNDS, Letters, hold, read_all

URL = ROOT + "/r8/trade/contract"
BOUNDS = LETTER_BOUNDS.replace(".loi-grid", ".pc-status,.pc-actions,.pc-progress,.pc-risks,.loi-grid")
BODY = """PURCHASE CONTRACT
Reference CX-4821-PC · Template purchase v1

Between
  Corridor One X, Mundra, India ("the Buyer"), and
  Kaveri Foods, Kandla, India ("the Seller").

1. Goods: Basmati rice, packed in 50 kg bags.
   Quality: 1121 Steam Grade A.
2. Quantity: 90 MT, 5 % more or less at the Buyer's option.
3. Price: USD 850.00 per MT, FOB Mundra. Contract value USD 76,500.00.
4. Payment: LC at sight.
5. Shipment: from Mundra, between 2027-06-19 and 2027-06-23.
6. Inspection: by SGS at Mundra; its certificate is final as to quality and quantity.
7. Late delivery: 2.5 % of the contract value, as liquidated damages.
8. Quality: where the goods fall short of the quality in clause 1, 1.2 % of the contract value, as liquidated damages.
9. Claims: the Buyer notifies any claim against the Seller within 45 days of discharge.
10. Force majeure: Notify within seven days.
11. Law and disputes: Indian law; disputes are settled by arbitration seated in Mumbai.
12. This contract follows the letter of intent CX-4821-LOI-S and term sheet version 3 (reference 333333333333).
13. Notes: Keep dry in transit.

Signed for the Seller by a person authorised to bind it, and for the Buyer by
its authorised signatory, in the Corridor One X platform.
"""


class Contracts(Letters):
    def __init__(self):
        super().__init__()
        self.chat.update(dealStatus="LOI_SIGNED", canWrite=False)
        letter = self.doc
        self.doc = dict(letter, kind="contract", id="purchase-1", body=BODY)
        self.old = dict(self.old, kind="contract", body=BODY, contentSha256="c"*64)
        self.docs = [letter, self.doc, self.old]


def start(browser, w=1440, h=900, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(browser, w, h, motion)
    f = Contracts()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL)
    p.locator(".loi-tabs").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def refresh(p):
    with p.expect_response("**/CX-4821/documents"):
        click(p, "Refresh contract")
    p.wait_for_timeout(120)


def authorise(p):
    click(p, "Sign contract")
    p.get_by_placeholder("e.g. Director").fill(" Director ")
    expect(p.get_by_role("button", name="Review & sign")).to_be_disabled()
    p.get_by_text("I’m authorised", exact=False).click()
    click(p, "Review & sign")
    p.locator(".ts-hold").wait_for()


def layouts(browser, theme):
    ctx, p, f, errors = start(browser, theme=theme)
    count = 0

    def sweep(name):
        nonlocal count
        for w, h in [*SIZES, (1440, 525), (1920, 540)]:
            p.set_viewport_size(dict(width=w, height=h))
            p.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
            bad = p.evaluate(BOUNDS)
            assert not bad, (theme, name, w, h, bad)
            count += 1
        p.set_viewport_size(dict(width=390, height=844))
        p.wait_for_timeout(100)

    sweep("review")
    for button in ["Review progress", "Commercial summary", "History"]:
        click(p, button)
        sweep(button)
        click(p, "Close")
    p.locator(".pc-alert").click()
    sweep("obligations")
    p.locator("dialog .pc-risks button").nth(2).click()
    expect(p.locator(".loi-copy[aria-live]")).to_contain_text("9. Claims")
    click(p, "Larger text")
    sweep("larger")
    click(p, "Goods")
    assert read_all(p) == BODY
    click(p, "Sign contract")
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
    f.doc.update(status="effective", effectiveAt=stamp(0))
    refresh(p)
    expect(p.get_by_text("Contract in effect")).to_be_visible()
    sweep("effective")
    click(p, "Read contract")
    sweep("signed copy")
    f.docs = [f.old]
    refresh(p)
    sweep("void")
    click(p, "Why void?")
    expect(p.locator("dialog")).to_contain_text("New terms agreed.")
    click(p, "Close")
    f.docs = []
    refresh(p)
    expect(p.get_by_text("Awaiting your contract")).to_be_visible()
    sweep("empty")
    assert not errors and not f.writes, errors
    ctx.close()
    print(theme, count, "layout checks passed", flush=True)


def journey(browser, w, h, theme, outcome):
    ctx, p, f, errors = start(browser, w, h, theme, "no-preference")
    if outcome == "success":
        click(p, "History")
        p.get_by_text("Earlier contract").click()
        click(p, "Latest contract")
        if w < 900:
            p.locator(".pc-alert").click()
        p.get_by_text("2.5%", exact=True).last.click()
        expect(p.locator(".loi-copy[aria-live]")).to_contain_text("7. Late delivery")
        click(p, "Continue")
        expect(p.get_by_role("button", name="Sign contract")).to_have_count(0)
        click(p, "Goods")
    assert read_all(p) == BODY
    authorise(p)
    p.locator(".ts-hold").click()
    p.wait_for_timeout(1100)
    assert not f.writes
    if outcome == "stale":
        f.doc.update(contentSha256="b"*64, body=BODY+"Reissued.")
    elif outcome == "suspended":
        f.chat["suspended"] = True
    elif outcome == "changed":
        f.chat["dealStatus"] = "CANCELLED"
    elif outcome == "lost":
        f.lost = True
    elif outcome == "conflict":
        f.failure = 409
    hold(p)
    if outcome in ("stale", "suspended", "changed"):
        expect(p.locator("dialog")).to_contain_text("No signature was sent")
        assert not f.writes
    else:
        # Signing rechecks authority and the document on the server first.
        expect(p.locator("dialog")).to_contain_text("You signed" if outcome == "success" else "Check signature status")
        assert f.writes == [("/api/v1/deals/CX-4821/documents/purchase-1/sign",
                             dict(contentSha256="a"*64, signerRole="Director", authorityConfirmed=True))]
        click(p, "Done")
        if outcome != "conflict":
            expect(p.get_by_text("Awaiting Corridor", exact=True)).to_be_visible()
            assert f.doc["status"] == "party_signed"
    assert not errors, errors
    ctx.close()


def restrictions(browser):
    ctx, p, f, errors = start(browser)
    f.doc.update(expiresAt=stamp(-1), body="Unfamiliar template\n"+"X"*1500+"\nFinal line")
    refresh(p)
    expect(p.get_by_text("Expired", exact=True).first).to_be_attached()
    assert read_all(p) == f.doc["body"]
    expect(p.locator(".loi-fact,.pc-risks")).to_have_count(0)
    expect(p.get_by_role("button", name="Sign contract")).to_have_count(0)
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
        for index, result in enumerate(["success", "success", "lost", "stale", "suspended", "conflict", "changed"]):
            journey(browser, *((390, 844, "dark") if index % 2 else (1440, 900, "light")), result)
        restrictions(browser)
        browser.close()
        print("Seller contract journeys passed")
