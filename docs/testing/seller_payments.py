"""CX-209. Set LISTINGS_TEST_ORIGIN to a local Next build. All API calls are intercepted."""
from shutil import which
from playwright.sync_api import expect, sync_playwright
from listings import CHECK, ORIGIN, SIZES, click
from rfq_matches import ROOT, setup
from seller_shipping import BASE, Shipping

URL = ROOT + "/r8/trade/payments"
BOUNDS = CHECK.replace(".my-listings", ".term-home").replace(
    ".listing-body", ".pay-grid,.pay-schedule,.pay-list,.pay-detail,.pay-contract,.pay-facts,.pay-cue,.ts-bar,.q-sheet",
)
WINDOWS = SIZES + [(521, 320), (901, 521), (1920, 540), (1440, 525), (912, 600), (360, 550)]


class Payments(Shipping):
    def __init__(self):
        super().__init__()
        self.versions[0].update(quantity="100", priceMinor=100000, paymentTerms="advance_balance_docs")
        self.schedule = [
            dict(sequence=i, kind=k, currency="USD", amountMinor=value, status="paid" if i == 1 else "open",
                 dueAt=None, dueEvent=event, dueDays=0)
            for i, (k, value, event) in enumerate([
                ("advance", 2000000, "contract_effective"), ("balance", 7000000, "documents"),
                ("retention", 1000000, "acceptance")
            ], 1)
        ]
        self.accounts = [dict(currency="USD", status="verified", bankName="HDFC Bank", accountMasked="•••• 4820")]
        self.schedule_reads = 0

    def route(self, route):
        if route.request.url == ORIGIN + "/api/v1/me/bank-accounts":
            if self.accounts is None:
                return route.fulfill(status=503, json={})
            return route.fulfill(json={"items": self.accounts})
        if route.request.url == BASE + "milestones":
            self.schedule_reads += 1
            if self.schedule is None:
                return route.fulfill(status=503, json={})
            return route.fulfill(json={"items": self.schedule})
        return super().route(route)


def start(browser, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(browser, 1440, 900, motion)
    f = Payments()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL + "?from=home")
    p.locator(".pay-grid").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def flow(browser, theme):
    ctx, p, f, errors = start(browser, theme)
    count = 0

    def fits(stage):
        nonlocal count
        for w, h in WINDOWS:
            p.set_viewport_size(dict(width=w, height=h))
            issues = p.evaluate(BOUNDS)
            assert not issues, (theme, stage, w, h, issues)
            count += 1
        p.set_viewport_size(dict(width=390, height=844))

    def reload():
        with p.expect_response("**/CX-4821/milestones"):
            click(p, "Refresh payments")

    detail = p.locator(".pay-detail")
    expect(p.get_by_role("link", name="Back", exact=True)).to_have_attribute("href", "/dashboard")
    expect(detail).to_contain_text("70% of contract")
    expect(detail).to_contain_text("70,000.00")
    expect(detail.locator(".ts-main")).to_have_attribute("href", ROOT.split(ORIGIN)[1] + "/r8/trade/shipping?tab=files")
    fits("upcoming")
    click(p, "Terms")
    fits("terms")
    click(p, "Close")
    p.locator(".pay-list button").first.click()
    expect(detail).to_contain_text("Payment recorded")
    fits("recorded")
    click(p, "View record")
    fits("breakdown")
    click(p, "Close")
    p.locator(".pay-list button").last.click()
    expect(detail).to_contain_text("Retention terms")
    fits("retention")
    f.stage("DISPUTED")
    reload()
    expect(detail).to_contain_text("Payment on hold")
    fits("disputed")
    f.stage("CANCELLED")
    f.schedule[2]["status"] = "void"
    reload()
    expect(detail).to_contain_text("Trade cancelled")
    fits("void")
    f.stage("CONTRACTED")
    original = f.schedule
    f.schedule = []
    reload()
    expect(p.locator(".ts-blank")).to_contain_text("No payments scheduled")
    fits("empty")
    f.schedule = None
    reload()
    expect(p.locator(".ts-blank")).to_contain_text("Schedule unavailable")
    fits("unavailable")
    f.schedule = [dict(original[1], kind="open_account", amountMinor=10000000, dueDays=30, dueEvent="shipment")]
    f.versions[0].update(paymentTerms="open_account")
    click(p, "Try again")
    expect(detail).to_contain_text("30 days after shipment")
    fits("conditional")
    f.accounts[0].update(status="rejected")
    reload()
    expect(detail).to_contain_text("Bank details need review")
    expect(detail.locator(".ts-main")).to_have_attribute("href", "/dashboard/settings#bank-accounts")
    fits("rejected")
    f.accounts[0].update(currency="INR", status="verified")
    reload()
    expect(detail).to_contain_text("Bank account needed")
    expect(detail).not_to_contain_text("4820")
    fits("missing account")
    f.accounts = None
    reload()
    expect(detail).to_contain_text("Account unavailable")
    f.schedule[0].update(dueAt="2027-05-05T12:00:00Z", kind="da_payment", dueEvent="documents",
                         amountMinor=987654321000, currency="AED")
    reload()
    expect(detail).to_contain_text("2027")
    fits("dated")
    f.timeline["dealCode"] = "wrong"
    reload()
    expect(p.locator(".ts-blank")).to_contain_text("unavailable")
    reads = f.schedule_reads
    f.chat["side"] = "buyer"
    p.reload()
    expect(p.locator(".ts-blank")).to_contain_text("unavailable")
    f.chat["side"] = "seller"
    f.items[8]["opened"] = False
    balance = f.balance
    p.reload()
    expect(p.locator(".ts-blank")).to_contain_text("unavailable")
    assert f.schedule_reads == reads and f.balance == balance and not f.items[8]["opened"]
    assert not f.requests and not f.writes and not errors
    ctx.close()
    return count


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        print(sum(flow(b, theme) for theme in ("light", "dark")), "layouts passed")
        b.close()
