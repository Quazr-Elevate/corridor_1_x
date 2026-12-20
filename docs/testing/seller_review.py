"""CX-211. Run with LISTINGS_TEST_ORIGIN pointing at a local Next build. Intercept every API."""
from shutil import which
from playwright.sync_api import expect, sync_playwright

from listings import CHECK, ORIGIN, click
from rfq_matches import ROOT, setup, stamp
from seller_payments import Payments, WINDOWS
from seller_shipping import BASE

URL = ROOT + "/r8/trade/tools"
BOUNDS = CHECK.replace(".my-listings", ".term-home").replace(
    ".listing-body", ".rv-grid,.rv-center,.rv-flow,.rv-side,.rv-score,.rv-ticket,.rv-private,.rv-tabs,"
    ".rv-stars,.rv-copy,.rv-read,textarea,.rv-history,.rv-pagefoot,.ts-actions,.ts-bar,.q-sheet,.rv-links,.pay-facts",
)


class Review(Payments):
    def __init__(self):
        super().__init__()
        self.stage("CLOSED")
        self.rating = dict(dealCode="CX-4821", canRate=True, locksAt=stamp(24*60*24),
                           score=None, comment=None, updatedAt=None)
        self.reports = []
        self.writes = []
        self.reads = []
        self.down = None

    def route(self, route):
        r = route.request
        if "/api/v1/" in r.url:
            self.reads.append(r.url)
        if r.url == BASE + "rating":
            if self.down == "rating":
                return route.fulfill(status=503, json={})
            if r.method == "PUT":
                self.writes.append(r.post_data_json)
                if self.down == "save":
                    return route.fulfill(status=400, json={"detail": "Remove contact information."})
                self.rating.update(**r.post_data_json, updatedAt=stamp(0))
            return route.fulfill(json=self.rating)
        if r.url == ORIGIN + "/api/v1/me/approach-reports":
            if self.down == "reports":
                return route.fulfill(status=503, json={})
            other = dict(id="other", dealCode="CX-9999", status="open", description="another trade")
            return route.fulfill(json={"items": [other, *self.reports]})
        if r.url == BASE + "approach-reports":
            self.writes.append(r.post_data_json)
            row = dict(id="r1", dealCode="CX-4821", status="open", description=r.post_data_json["description"],
                       createdAt=stamp(0), decidedAt=None, credited=None)
            self.reports.insert(0, row)
            return route.fulfill(status=201, json=row)
        return super().route(route)


def start(browser, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(browser, 1440, 900, motion)
    f = Review()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.set_default_timeout(6000)
    p.goto(URL)
    p.locator(".rv-grid").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def flow(browser, theme):
    ctx, p, f, errors = start(browser, theme)
    count = 0

    def fits(stage):
        nonlocal count
        for w, h in WINDOWS:
            p.set_viewport_size(dict(width=w, height=h))
            p.wait_for_timeout(45)
            issues = p.evaluate(BOUNDS)
            assert not issues, (theme, stage, w, h, issues)
            count += 1
        p.set_viewport_size(dict(width=390, height=844))

    def refresh():
        with p.expect_response("**/CX-4821/rating"):
            click(p, "Refresh trade")
        p.wait_for_timeout(100)

    p.locator(".rv-coin").wait_for()
    fits("closed")
    click(p, "Trade tools")
    expect(p.locator(".rv-links a")).to_have_count(9)
    fits("tools")
    click(p, "Close")
    click(p, "Rate the buyer")
    expect(p.get_by_role("button", name="Save rating")).to_be_disabled()
    p.get_by_role("radio").nth(3).check()
    fits("selected")
    click(p, "Add comment")
    text = p.get_by_role("textbox")
    text.fill("The buyer approved the sample and confirmed delivery on time.")
    fits("feedback")
    f.down = "save"
    click(p, "Save rating")
    p.locator("dialog").wait_for()
    expect(p.locator("dialog")).to_contain_text("Remove contact")
    click(p, "Close")
    f.down = None
    click(p, "Save rating")
    expect(p.locator(".rv-saved")).to_contain_text("Rating saved")
    assert f.rating["score"] == 4
    fits("saved")
    click(p, "Edit my rating")
    p.get_by_role("radio").last.check()
    text.fill("Better than expected.")
    click(p, "Update rating")
    expect(p.locator(".rv-saved")).to_contain_text("Better than expected.")
    assert f.rating["score"] == 5
    f.rating.update(canRate=False, locksAt=stamp(-60))
    refresh()
    expect(p.locator(".rv-saved")).to_contain_text("Rating locked")
    expect(p.get_by_role("radio")).to_have_count(0)
    fits("locked")
    f.down = "reports"
    refresh()
    click(p, "Reports")
    expect(p.locator(".rv-flow")).to_contain_text("Reports unavailable")
    f.down = None
    click(p, "Retry")
    text.fill("Too short")
    expect(p.get_by_role("button", name="Review report")).to_be_disabled()
    message = "The buyer emailed our sales team asking to place the next order outside Corridor One X."
    text.fill(message)
    fits("report")
    click(p, "Review report")
    fits("review")
    click(p, "Edit")
    long = ("The other company emailed us asking for a direct trade. " * 40)[:2000].rstrip()
    text.fill(long)
    click(p, "Review report")
    p.wait_for_timeout(150)
    seen = p.locator(".rv-read").inner_text()
    while p.get_by_role("button", name="Next page").is_enabled():
        click(p, "Next page")
        seen += p.locator(".rv-read").inner_text()
    assert seen == long
    click(p, "Send report")
    expect(p.locator(".rv-flow")).to_contain_text("With the desk")
    assert f.writes[-1] == {"description": long}
    expect(p.get_by_role("button", name="New report")).to_have_count(0)
    fits("pending")
    f.reports[0].update(status="confirmed", credited=5)
    f.reports.append(dict(f.reports[0], id="2", status="rejected", credited=None))
    refresh()
    expect(p.locator(".rv-flow")).to_contain_text("+5 credits")
    fits("confirmed")
    click(p, "Report 1 / 2")
    expect(p.locator(".rv-flow")).to_contain_text("Not confirmed")
    fits("rejected")
    click(p, "New report")
    expect(text).to_have_value("")
    f.stage("SHIPPED")
    f.rating.update(canRate=False, locksAt=None, score=None, comment=None)
    refresh()
    click(p, "Overview")
    expect(p.locator(".rv-flow")).to_contain_text("Ratings open")
    expect(p.locator(".rv-coin")).to_have_count(0)
    fits("active")
    click(p, "Rating")
    expect(p.locator(".rv-flow")).to_contain_text("Rating unavailable")
    f.chat.update(side="buyer")
    n = f.reads.count(BASE + "rating")
    click(p, "Refresh trade")
    expect(p.locator(".ts-blank")).to_contain_text("Trade unavailable")
    assert f.reads.count(BASE + "rating") == n and len(f.writes) == 4
    assert not any("bank-accounts" in url for url in f.reads)
    assert not errors, errors
    ctx.close()
    return count


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        print(sum(flow(browser, theme) for theme in ("light", "dark")), "layouts passed")
        browser.close()
