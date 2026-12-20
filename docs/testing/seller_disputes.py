"""CX-210. Run with LISTINGS_TEST_ORIGIN pointed at a local Next build. APIs are intercepted."""
from shutil import which
from playwright.sync_api import expect, sync_playwright

from listings import CHECK, click
from rfq_matches import ROOT, setup
from seller_payments import Payments, WINDOWS

URL = ROOT + "/r8/trade/disputes"
BOUNDS = CHECK.replace(".my-listings", ".term-home").replace(
    ".listing-body", ".dc-grid,.dc-center,.dc-overview,.dc-history,.dc-next,.dc-docs,.dc-impact,"
    ".dc-items,.dc-tabs,.sh-reader,.sh-folder article,.sh-text,.sh-files,.pay-facts,.ts-bar,.q-sheet",
)


def start(browser, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(browser, 1440, 900, motion)
    f = Payments()
    f.stage("DISPUTED")
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL + "?from=tools")
    p.locator(".dc-grid").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def flow(browser, theme):
    ctx, p, f, errors = start(browser, theme)
    p.set_default_timeout(5500)
    count = 0

    def fits(stage):
        nonlocal count
        for w, h in WINDOWS:
            p.set_viewport_size(dict(width=w, height=h))
            if stage.startswith("reader"):
                p.wait_for_timeout(80)  # Page count changes after the ResizeObserver callback.
            issues = p.evaluate(BOUNDS)
            assert not issues, (theme, stage, w, h, issues)
            count += 1
        p.set_viewport_size(dict(width=390, height=844))

    def refresh():
        with p.expect_response("**/CX-4821/timeline"):
            click(p, "Refresh trade")
        p.wait_for_timeout(100)

    total = p.locator(".dc-gauge")
    expect(p.get_by_role("link", name="Back", exact=True)).to_have_attribute("href", "/dashboard/requests/matched/r8/trade/tools")
    expect(p.locator(".dc-lead")).to_contain_text("Claim raised")
    expect(total).to_contain_text("80,000.00")
    fits("dispute")
    click(p, "Review paused payments")
    fits("partial")
    rows = p.locator(".dc-items button")
    expect(rows.first).to_contain_text("Paid")
    rows.first.click()
    expect(total).to_contain_text("20,000.00")
    fits("recorded")
    p.locator(".dc-note").click()
    expect(p.locator("dialog")).to_contain_text("Paid")
    fits("terms")
    click(p, "Close")
    rows.last.click()
    expect(total).to_contain_text("Retention")
    fits("retention")
    f.schedule[1]["status"] = "paid"
    refresh()
    rows.last.click()
    expect(total).to_contain_text("10,000.00")
    f.files.append(dict(f.files[-1], id="3", kind="insurance", number="INS-4"))
    f.count = 4
    click(p, "Documents")
    expect(p.locator(".sh-files button")).to_have_count(3)
    assert not f.reads
    fits("files")
    click(p, "Next page")
    expect(p.locator(".sh-files")).to_contain_text("Insurance certificate")
    fits("last file")
    click(p, "Previous page")
    click(p, "Review purchase contract")
    expect(p.locator("dialog")).to_contain_text("45 days")
    fits("purchase clause")
    click(p, "Close")
    p.locator(".sh-files button").first.click()
    p.locator(".sh-text").wait_for()
    fits("reader")
    click(p, "Larger text")
    fits("reader enlarged")
    click(p, "Next document")
    expect(p.locator(".sh-text")).to_contain_text("PACKING LIST")
    click(p, "Back")
    click(p, "Overview")
    f.stage("ACCEPTED")
    refresh()
    expect(p.locator(".dc-lead")).to_contain_text("Trade accepted")
    expect(p.locator(".dc-grid")).not_to_contain_text("On hold")
    fits("accepted")
    f.stage("DELIVERED")
    refresh()
    expect(p.locator(".dc-lead")).to_contain_text("No active dispute")
    fits("delivered")
    f.schedule = [dict(f.schedule[1], kind="da_payment", currency="AED", amountMinor=987654321000,
                       status="open", dueDays=30), dict(f.schedule[-1], currency="AED")]
    f.stage("DISPUTED")
    refresh()
    click(p, "Payments")
    expect(total).to_contain_text("AED")
    fits("all held")
    f.schedule = []
    refresh()
    expect(p.locator(".dc-impact")).to_contain_text("No payments scheduled")
    fits("empty")
    f.error = "shipping-documents"
    click(p, "Documents")
    p.get_by_text("Retry documents").wait_for()
    fits("files error")
    f.error = None
    f.count = 0
    click(p, "Retry documents")
    p.get_by_text("No shipping files issued.").wait_for()
    fits("empty files")
    f.error = "timeline"
    refresh()
    p.get_by_text("Status unavailable").wait_for()
    fits("unavailable")
    f.error = None
    click(p, "Try again")
    p.locator(".dc-grid").wait_for()
    f.timeline["dealCode"] = "wrong"
    refresh()
    p.get_by_text("This trade is unavailable").wait_for()
    reads = f.schedule_reads
    f.chat["side"] = "buyer"
    p.reload()
    p.get_by_text("This trade is unavailable").wait_for()
    f.chat["side"] = "seller"
    f.items[8]["opened"] = False
    balance = f.balance
    p.reload()
    p.get_by_text("This trade is unavailable").wait_for()
    assert f.schedule_reads == reads and f.balance == balance and not f.items[8]["opened"]
    assert not f.requests and not f.writes and not errors
    ctx.close()
    return count


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        print(sum(flow(browser, theme) for theme in ("light", "dark")), "layouts passed")
        browser.close()
