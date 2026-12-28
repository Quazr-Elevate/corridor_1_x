"""CX-207. Run with LISTINGS_TEST_ORIGIN pointing to a local Next build. APIs are intercepted."""
import re
from shutil import which

from playwright.sync_api import expect, sync_playwright

from listings import CHECK, ORIGIN, SIZES, click
from rfq_matches import ROOT, setup
from seller_contract import Contracts
from seller_loi import hold

URL = ROOT + "/r8/trade/production"
BASE = ORIGIN + "/api/v1/deals/CX-4821/"
BOUNDS = CHECK.replace(".my-listings", ".term-home").replace(
    ".listing-body",
    ".pr-grid,.pr-actions,.pr-lot-info,.pr-side,.pr-content,.pr-rail,.pr-journey,.pr-history,"
    ".pr-meter,.pr-week,.pr-note,.pr-work,.pr-copy,.pr-facts,.ts-bar,.q-sheet,.pr-calendar,.pr-days",
)


class Production(Contracts):
    def __init__(self):
        super().__init__()
        self.chat.update(dealStatus="IN_PRODUCTION", suspended=False)
        self.doc.update(status="effective")
        self.state = dict(dealCode="CX-4821", dealStatus="IN_PRODUCTION", latestShipment="2027-03-15",
                          risk=None, updates=[
            dict(note="Milling complete for the first lot.", readyDate="2027-03-10", held=i == 2,
                 createdAt=f"2027-03-01T0{5-i}:20:00Z") for i in range(4)
        ])
        self.requests = []

    def route(self, route):
        r = route.request
        if r.url == BASE + "production":
            return route.fulfill(json=self.state)
        if r.url == BASE + "production-updates":
            body = r.post_data_json
            self.requests.append(body)
            date = body["readyDate"]
            self.state["updates"].insert(0, dict(**body, held=False, createdAt="2027-03-02T09:00:00Z"))
            self.state["risk"] = None if date <= self.state["latestShipment"] else dict(
                readyDate=date, latestShipment=self.state["latestShipment"], flaggedAt="2027-03-02T09:00:00Z",
                noticeDueAt="2027-03-09T09:00:00Z", noticeFiledAt=None, noticeMissedAt=None, noticeReason=None)
            return route.fulfill(json=self.state, status=201)
        if r.url == BASE + "force-majeure-notice":
            body = r.post_data_json
            self.requests.append(body)
            self.state["risk"].update(noticeReason=body["reason"], noticeFiledAt="2027-03-10T10:00:00Z")
            return route.fulfill(json=self.state)
        return super().route(route)


def start(browser, w=1440, h=900, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(browser, w, h, motion)
    f = Production()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL)
    p.locator(".pr-grid").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def refresh(p):
    with p.expect_response("**/CX-4821/production"):
        click(p, "Refresh production")
    p.wait_for_timeout(130)


def flow(browser, theme):
    ctx, p, f, errors = start(browser, theme=theme)
    count = 0

    def fits(label):
        nonlocal count
        for w, h in SIZES + [(521, 320), (901, 521), (1920, 540), (1440, 525), (912, 600), (360, 550)]:
            p.set_viewport_size(dict(width=w, height=h))
            bad = p.evaluate(BOUNDS)
            assert not bad, (theme, label, w, h, bad)
            count += 1
        p.set_viewport_size(dict(width=390, height=844))

    fits("workspace")
    click(p, "Journey")
    p.get_by_role("button", name=re.compile(r"^(?:4\s*)?Inspection$")).click()
    click(p, "Close")
    click(p, "History")
    click(p, "Next page")
    click(p, "Previous page")
    p.get_by_text("In review", exact=True).first.click()
    expect(p.locator("dialog")).to_contain_text("Held for review")
    click(p, "Close")
    click(p, "Update")
    click(p, "Choose ready date")
    fits("calendar")
    click(p, "Next month")
    click(p, "Show shipment month")
    click(p, "20 Mar 2027")
    p.get_by_label("Production note").fill(" Drying delayed at the mill. ")
    click(p, "Review update")
    fits("review")
    assert not f.requests
    click(p, "Send update")
    p.locator(".pr-summary").wait_for()
    assert f.requests == [{"readyDate": "2027-03-20", "note": "Drying delayed at the mill."}]
    fits("risk")
    click(p, "Revise date")
    fits("revise")
    click(p, "Back")
    f.state["risk"].update(noticeMissedAt="2027-03-09T10:05:00Z")
    refresh(p)
    click(p, "File late notice")
    fits("notice")
    p.get_by_label("What caused the delay?").fill("Flood damage delayed the harvest. " * 8)
    click(p, "Review notice")
    fits("confirm")
    click(p, "Next page")
    p.locator(".ts-hold").click()
    assert len(f.requests) == 1
    hold(p)
    expect(p.locator(".pr-summary")).to_contain_text("missed deadline remains")
    assert f.requests[1] == {"reason": ("Flood damage delayed the harvest. " * 8).strip()}
    fits("received")
    click(p, "View notice")
    click(p, "Close")
    click(p, "Revise date")
    click(p, "Choose ready date")
    click(p, "15 Mar 2027, shipment deadline")
    p.get_by_label("Production note").fill("Packing complete")
    click(p, "Review update")
    expect(p.locator(".pr-review")).to_contain_text("clear the open risk")
    click(p, "Send update")
    p.locator(".pr-edit").wait_for()
    f.state.update(dealStatus="INSPECTED")
    refresh(p)
    expect(p.locator(".pr-summary")).to_contain_text("Inspection passed")
    fits("inspection")
    f.state.update(dealStatus="CONTRACTED", updates=[])
    refresh(p)
    fits("clearance")
    click(p, "Plan ready date")
    fits("first date")
    expect(p.get_by_role("button", name="Review update")).to_be_disabled()
    assert not errors, errors
    ctx.close()
    return count


def boundaries(browser):
    ctx, p, f, errors = start(browser, 390, 844, "dark", "no-preference")
    p.get_by_label("Production note").fill("Still packing")
    click(p, "Review update")
    f.state.update(dealStatus="INSPECTED")
    click(p, "Send update")
    expect(p.locator(".pr-summary")).to_contain_text("Inspection passed")
    assert not f.requests
    f.state.update(dealStatus="IN_PRODUCTION")
    f.chat.update(suspended=True)
    refresh(p)
    expect(p.locator(".pr-summary")).to_contain_text("Updates paused")
    f.chat.update(side="buyer")
    refresh(p)
    expect(p.locator(".ts-blank")).to_contain_text("unavailable")
    assert not f.requests and not errors
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        print(sum(flow(browser, theme) for theme in ("light", "dark")), "layouts passed")
        boundaries(browser)
        browser.close()
