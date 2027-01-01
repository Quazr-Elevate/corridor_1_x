"""CX-208. Run with LISTINGS_TEST_ORIGIN pointing at a local Next build. Intercept all API calls."""
from datetime import UTC, datetime, timedelta
from shutil import which

from playwright.sync_api import expect, sync_playwright

from listings import CHECK, SIZES, click
from rfq_matches import ROOT, setup, stamp
from seller_production import BASE, Production

URL = ROOT + "/r8/trade/shipping"
BOUNDS = CHECK.replace(".my-listings", ".term-home").replace(
    ".listing-body",
    ".sh-grid,.sh-reader,.sh-actions,.sh-facts,.sh-side,.sh-tracking,.sh-files,.sh-history,.sh-steps,"
    ".sh-folder,.sh-folder article,.sh-center,.sh-cue,.sh-all,.ts-bar,.q-sheet,.sh-text,.sh-lot",
)
STAGES = ["CONTRACTED", "ADVANCE_PAID", "IN_PRODUCTION", "INSPECTED", "SHIPPED", "ARRIVED", "DELIVERED",
          "ACCEPTED", "SETTLED", "CLOSED"]
TEXT = "COMMERCIAL INVOICE CX-4821-INV-P\n\n" + "Goods: Basmati rice, packed in 50 kg bags.\n" * 12 + "Final line."


class Shipping(Production):
    def __init__(self):
        super().__init__()
        self.files = [
            dict(id=str(i), kind=k, number=num, createdAt=stamp(-40))
            for i, (k, num) in enumerate([("commercial_invoice", "CX-4821-INV-P"),
                                        ("packing_list", "CX-4821-PL-P"), ("bill_of_lading", "BL-MUN-04821")])
        ]
        self.reads = []
        self.error = None
        self.pdf = None
        self.stage("SHIPPED")

    def stage(self, status, late=False):
        self.chat.update(dealStatus=status)
        self.state.update(dealStatus=status)
        last = STAGES.index(status) if status in STAGES else (6 if status == "DISPUTED" else 2)
        self.count = 3 if last >= 4 else 0
        steps = [dict(status=s, label=s.replace("_", " ").title(),
                      state="current" if s == status else "done" if i <= last else "upcoming",
                      reachedAt=stamp(1440 * (i-9)) if i <= last else None) for i, s in enumerate(STAGES)]
        eta = (datetime.now(UTC).date() + timedelta(days=-2 if late else 4)).isoformat()
        self.timeline = dict(dealCode="CX-4821", status=status, steps=steps,
                             nextStep="Shipped. Payment follows your contract’s terms." if status == "SHIPPED"
                             else "Keep your ready date current. The inspection is booked 7 days ahead.",
                             vessel="MV Horizon" if last >= 3 else None, eta=eta if last >= 4 else None,
                             blNumber="BL-MUN-04821" if last >= 4 else None)

    def route(self, route):
        req = route.request
        if req.url.startswith(BASE):
            path = req.url[len(BASE):]
            if path == self.error:
                return route.fulfill(status=503, json={})
            if path == "milestones":
                return route.fulfill(json={"items": [
                    dict(sequence=i, kind=k, currency="USD", amountMinor=10000, status="open",
                         dueAt=None, dueEvent="acceptance", dueDays=0) for i,k in enumerate(["balance","retention"])
                ]})
            if path == "timeline":
                return route.fulfill(json=self.timeline)
            if path == "shipping-documents":
                return route.fulfill(json={"items": self.files[:self.count]})
            if path.startswith("shipping-documents/"):
                self.reads.append(path)
                if self.pdf and path.endswith("2/file"):
                    return route.fulfill(body=self.pdf, content_type="application/pdf")
                return route.fulfill(body=TEXT if path.endswith("0/file") else "PACKING LIST",
                                     content_type="application/octet-stream")
        return super().route(route)


def start(browser, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(browser, 1440, 900, motion)
    f = Shipping()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL)
    p.locator(".sh-grid").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def refresh(p):
    with p.expect_response("**/CX-4821/timeline"):
        click(p, "Refresh shipment")
    p.wait_for_timeout(120)


def flow(browser, theme):
    ctx, p, f, errors = start(browser, theme)
    count = 0

    def fits(label):
        nonlocal count
        for w, h in SIZES + [(521, 320), (901, 521), (1920, 540), (1440, 525), (912, 600), (360, 550)]:
            p.set_viewport_size(dict(width=w, height=h))
            if label == "document":
                p.wait_for_timeout(75)  # ResizeObserver repaginates the actual text.
            bad = p.evaluate(BOUNDS)
            assert not bad, (theme, label, w, h, bad)
            count += 1
        p.set_viewport_size(dict(width=390, height=844))

    expect(p.locator(".sh-facts")).to_contain_text("Mundra")
    expect(p.locator(".sh-status")).to_contain_text("In transit")
    fits("shipped")
    click(p, "View payments")
    expect(p.locator("dialog")).to_contain_text("Balance")
    click(p, "Next page")
    expect(p.locator("dialog")).to_contain_text("Retention")
    fits("payment schedule")
    click(p, "Close")
    click(p, "Vessel")
    expect(p.locator("video")).not_to_have_attribute("src")
    fits("vessel")
    click(p, "Map")
    click(p, "All 10")
    fits("history dialog")
    click(p, "Close")
    click(p, "History")
    fits("milestones")
    click(p, "Next page")
    expect(p.locator(".sh-all")).to_contain_text("Settled")
    click(p, "Files · 3")
    fits("files")
    f.files.extend(dict(f.files[1], id=str(i), number=f"PL-{i}") for i in range(3, 10))
    f.count = len(f.files)
    refresh(p)
    expect(p.locator(".sh-files button")).to_have_count(f.count)
    fits("extended file list")
    assert not f.reads
    p.locator(".sh-files button").first.click()
    p.locator(".sh-text").wait_for()
    fits("document")
    click(p, "Larger text")
    copy = p.locator(".sh-text>div:last-child")
    seen = copy.text_content()
    while p.locator("article").get_by_role("button", name="Next page", exact=True).is_enabled():
        click(p, "Next page")
        seen += copy.text_content()
    assert seen == TEXT
    click(p, "Next document")
    expect(p.locator(".sh-text")).to_contain_text("PACKING LIST")
    with p.expect_download() as result:
        p.get_by_role("link", name="Download").click()
    assert result.value.path().read_text() == "PACKING LIST"
    click(p, "Back to tracking")
    for status, label in [("IN_PRODUCTION", "In Production"), ("INSPECTED", "Inspected"),
                          ("ARRIVED", "Arrived"), ("DELIVERED", "Delivered"), ("ACCEPTED", "Accepted"),
                          ("SETTLED", "Settled"), ("CLOSED", "Closed"), ("DISPUTED", "Claim raised"),
                          ("CANCELLED", "Cancelled"), ("SHIPPED", "ETA passed")]:
        f.stage(status, late=True)
        refresh(p)
        expect(p.locator(".sh-status")).to_contain_text(label)
        fits(status)
        if status == "INSPECTED":
            f.count = 2
            refresh(p)
            expect(p.locator(".sh-grid")).not_to_contain_text("B/L number")
            fits("issued before departure")
    expect(p.locator(".sh-map .vessel")).to_have_count(0)
    click(p, "Check status")
    expect(p.locator("dialog")).to_contain_text("unconfirmed")
    click(p, "Shipment details")
    fits("details")
    click(p, "Close")
    assert not errors and not f.requests and not f.writes
    ctx.close()
    return count


def boundaries(browser):
    ctx, p, f, errors = start(browser, "dark", "no-preference")
    click(p, "Vessel")
    expect(p.locator("video")).to_have_attribute("src", "/media/seller/voyage-dark.mp4")
    p.wait_for_function("document.querySelector('video').currentTime > 0.15")
    click(p, "Pause")
    expect(p.locator("video")).to_have_js_property("paused", True)
    paused = p.locator("video").evaluate("el=>el.currentTime")
    click(p, "Play")
    p.wait_for_function("t=>document.querySelector('video').currentTime > t + 0.1", arg=paused)
    f.pdf = p.pdf()
    p.locator(".sh-files button").last.click()
    expect(p.locator("article canvas")).to_have_attribute("height", "1800")
    f.error = "shipping-documents/0/file"
    click(p, "Next document")
    expect(p.locator("article")).to_contain_text("Couldn’t open")
    f.error = None
    click(p, "Try again")
    expect(p.locator(".sh-text")).to_contain_text("COMMERCIAL INVOICE")
    f.error = "shipping-documents"
    refresh(p)
    expect(p.locator(".sh-side")).to_contain_text("Couldn’t load files")
    expect(p.locator(".sh-reader")).to_have_count(0)
    f.error = None
    f.timeline["dealCode"] = "another-deal"
    refresh(p)
    expect(p.locator(".ts-blank")).to_contain_text("unavailable")
    f.stage("SHIPPED")
    refresh(p)
    expect(p.locator(".sh-grid")).to_have_count(1)
    f.chat.update(side="buyer")
    click(p, "Refresh shipment")
    expect(p.locator(".ts-blank")).to_contain_text("unavailable")
    f.chat.update(side="seller")
    refresh(p)
    expect(p.locator(".sh-grid")).to_have_count(1)
    f.items[8]["opened"] = False
    balance = f.balance
    click(p, "Refresh shipment")
    expect(p.locator(".ts-blank")).to_contain_text("unavailable")
    assert f.balance == balance and not f.items[8]["opened"]
    assert not f.requests and not f.writes and not errors
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        print(sum(flow(browser, theme) for theme in ("light", "dark")), "layouts passed")
        boundaries(browser)
        browser.close()
