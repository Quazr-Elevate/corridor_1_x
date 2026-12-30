"""CX-218. Run against a local production build. No staff API traffic leaves the browser."""
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv("ORIGIN", "http://127.0.0.1:3166")
OUT = os.getenv("SCREENSHOTS")
STAFF = ["dashboard.view", "kyb.review", "kyb.sensitive_view", "users.view", "listings.review",
         "admins.manage", "catalog.view", "rfqs.triage", "execution.view", "releases.view"]
NAMES = ["Malabar Harvest", "Dune Foods", "Verdant Exports", "Saffron Valley", "Coastline Trading",
         "Orchard & Co.", "Deccan Grains", "Atlas Commodities", "Pearl Foods", "Greenline Agro",
         "A very long business name with many words for mobile and laptop review", "Cedar Foods"]


def fixture(i, name):
    instant = datetime.now(timezone.utc) - timedelta(minutes=[1626, 1522, 1466, 1399, 1333, 1279, 1136, 1010, 932, 778, 489, 180][i])
    update = i in (1, 4, 8, 11)
    return dict(userId=str(4812 + 3*i), businessId=f"test-{i}", businessName=name, fullName="Example owner",
                email="owner@example.test", createdAt=instant.isoformat(), submittedAt=instant.isoformat(),
                missingFields=["addressLine"] if i in (2, 5, 6) else [], country="UAE" if i in (1, 4, 5, 7, 8, 11) else "India",
                reviewKind="documents" if update else "submitted", status="verified" if update else "pending_verification",
                tradePosition=["seller", "buyer", "both"][i % 3],
                docs=[dict(id=f"sample-{i}-{j}", certType="Registration", status="approved" if update and j else "pending",
                           hasFile=False, hasValue=False) for j in range(i % 4 + 2)])


def setup(browser):
    page = browser.new_page(viewport={"width": 1366, "height": 820}, service_workers="block")
    page.set_default_timeout(15000)
    calls, errors = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    state = dict(permissions=STAFF, role="super_admin", fail=False)
    rows = [fixture(i, n) for i, n in enumerate(NAMES)]

    def intercept(route):
        r = route.request
        path = urlsplit(r.url).path
        if not r.url.startswith(ORIGIN + "/"):
            return route.abort()
        if path.startswith("/api/"):
            endpoint = path.removeprefix("/api/v1/admin/")
            calls.append(endpoint)
            if endpoint == "me":
                return route.fulfill(json=dict(id="staff", email="staff@example.test", fullName="Aria Mehta",
                                               permissions=state["permissions"], role=state["role"], mustChangePassword=False))
            if endpoint == "dashboard/stats":
                return route.fulfill(json={"pendingVerificationBusinesses": 8})
            if endpoint == "verify/queue":
                if state["fail"]:
                    return route.fulfill(status=503, json={"detail": "Test outage"})
                return route.fulfill(json={"items": rows, "total": len(rows)})
            if endpoint == "docs/sample-1-0/approve":
                assert r.method == "POST"
                return route.fulfill(json={"docId": "sample-1-0", "status": "approved"})
            if endpoint.startswith("users/") and endpoint.endswith("/open"):
                assert r.method == "POST" and len(r.post_data_json["reason"]) >= 5
                row = next(x for x in rows if x["userId"] == endpoint.split("/")[1])
                return route.fulfill(json=dict(row, sameNameAs=[], relatedTo=[], businessProfile={"legalName": row["businessName"]},
                                               profile={}, missingMandatoryFields=row["missingFields"],
                                               mandatoryTotal=5, mandatoryApproved=3, unopenedDocIds=[]))
            errors.append(path)
            return route.abort()
        route.continue_()

    page.route("**/*", intercept)
    page.add_init_script("localStorage.setItem('cor1x:staff-theme','light')")
    page.goto(ORIGIN + "/admin/verify", wait_until="domcontentloaded", timeout=60000)
    expect(page.locator(".ct-row").first).to_be_visible(timeout=30000)
    page.evaluate("document.fonts.ready")
    return page, calls, errors, state


def fit(page, label):
    page.wait_for_timeout(350)
    issues = page.evaluate("""() => {
      const bad = []
      for(const el of document.querySelectorAll('html,.ct-main,.ct-shell,.ct-queue,.ct-controls,.ct-heading,.ct-tabs,.ct-work,.ct-rail,.ct-dock,.ct-preview,.ct-rows,.ct-casebody,.ct-row,.ct-sheet,.ct-sheet > div:nth-child(2),.ct-list,.ct-header')){
        if(!el.clientWidth) continue
        if(el.scrollWidth > el.clientWidth+2 || el.scrollHeight>el.clientHeight+2)
          bad.push([el.className,el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight])
      }
      const r=document.querySelector(".ct-list footer").getBoundingClientRect()
      const dock=document.querySelector('.ct-dock').getBoundingClientRect()
      if(dock.height && r.bottom>dock.top)bad.push("Dock covers list")
      return bad
    }""")
    if OUT and (label.startswith(("1366","390","320","980")) or label == "compact"):
        page.screenshot(path=str(Path(OUT) / (label + ".png")))
    assert not issues, (label, issues)


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def layouts(page):
    for w,h in [(1366,820),(390,844),(320,568),(1280,720),(1024,640),(844,390),(1440,900),(360,640),(980,560)]:
        page.set_viewport_size({"width":w, "height":h})
        page.emulate_media(reduced_motion="reduce" if w in (320,1024) else "no-preference")
        page.wait_for_timeout(500)
        for night in [False,True]:
            theme = "Night Passage" if night else "Daybreak"
            prefix = str(w) + ("night" if night else "day")
            if page.locator(".ct-shell").get_attribute("data-surface") != ("tower" if night else "trader"):
                button(page, theme).click()
            page.locator(".ct-row").nth(0).click()
            expect(page.locator(".ct-preview h2")).to_have_text(NAMES[0])
            fit(page, prefix+"-case")
            if not night and w in (320,390,844,1366):
                button(page, "Open review").click()
                expect(page.get_by_text("Why do you need this?")).to_be_visible()
                fit(page, prefix+"-reason")
                button(page,"Cancel").click()
                expect(page.locator('[role="dialog"]')).to_have_count(0)
                if w < 980:
                    page.locator(".ct-row").first.click()
            button(page, "Next case").click()
            expect(page.locator(".ct-preview h2")).to_have_text(NAMES[1])
            if w < 980 or h < 536:
                button(page, "Close").click()
            else:
                page.keyboard.press("ArrowUp")
                expect(page.locator(".ct-preview h2")).to_have_text(NAMES[0])
            fit(page, prefix)
            if not night:
                button(page,"Filters").click()
                fit(page,prefix+"-filters")
                button(page,"Close").click()
        print(w,h,"OK",flush=True)


def actions(page,calls,errors,state):
    page.set_viewport_size({"width":1366,"height":820})
    page.wait_for_timeout(500)
    button(page,"Sort applications, Oldest first").click()
    button(page,"Newest first").click()
    expect(page.locator(".ct-row").first).to_contain_text(NAMES[-1])
    button(page,"Sort applications, Newest first").click()
    button(page,"Oldest first").click()
    button(page,"Filters").click()
    # An immediate keyboard selection must survive the sheet's initial focus.
    second = page.get_by_role("combobox").nth(1)
    second.focus()
    page.wait_for_timeout(100)
    expect(second).to_be_focused()
    country = page.get_by_role("combobox").first
    country.click()
    page.keyboard.press("Escape")
    expect(country).to_have_attribute("aria-expanded", "false")
    expect(page.get_by_role("dialog")).to_be_visible()
    country.click()
    page.get_by_role("option", name="UAE", exact=True).click()
    page.get_by_role("combobox").nth(3).click()
    page.get_by_role("option", name="Overdue", exact=True).click()
    button(page,"Show 1 result").click()
    expect(page.locator(".ct-preview h2")).to_have_text(NAMES[1])
    button(page,"Clear").click()
    button(page,"Next page").click()
    expect(button(page,"Previous page")).to_be_enabled()
    page.locator(".ct-row").first.click()
    button(page,"Previous case").click()
    expect(button(page,"Previous page")).to_be_disabled()
    button(page,"Search applications").click()
    page.get_by_role("searchbox").fill("absent")
    button(page,"Show 0 results").click()
    expect(page.locator(".ct-preview")).to_have_count(0)
    button(page,"Clear filters").click()
    button(page,"Toggle sidebar").click()
    page.wait_for_timeout(500)
    fit(page,"compact")
    page.locator(".ct-row").nth(1).click()
    button(page,"Open review").click()
    expect(page.get_by_text("Why do you need this?")).to_be_visible()
    button(page,"Cancel").click()
    assert not any(x.endswith("/open") for x in calls)
    button(page,"Open review").click()
    page.get_by_text("KYB review of this business", exact=True).click()
    button(page,"Continue").click()
    expect(page.locator(".ct-review h2").first).to_have_text(NAMES[1])
    assert "users/4815/open" in calls
    button(page,"Back to applications").click()
    expect(page.locator(".ct-preview h2")).to_have_text(NAMES[1])
    page.locator(".ct-row").first.click()
    button(page,"Open review").click()
    expect(page.get_by_text("Why do you need this?")).to_be_visible()
    button(page,"Cancel").click()
    button(page, "Business reviews, switch review queue").click()
    expect(page.get_by_role("link", name="Listing reviews")).to_have_attribute("href", "/admin/listings")
    button(page, "Close").click()
    # One document decision finishes this application. The next queue response
    # simulates a fresh pending update on the same account during this session.
    page.locator(".ct-row").nth(1).click()
    button(page, "Open review").click()
    button(page, "Approve document").click()
    expect(page.locator(".ct-row", has_text=NAMES[1])).to_have_count(0)
    button(page, "Business reviews, switch review queue").click()
    page.get_by_text("Decided this session", exact=False).first.click()
    expect(page.locator(".ct-preview")).to_contain_text("Approved")
    button(page, "Queue").click()
    button(page, "Business reviews, switch review queue").click()
    button(page, "Refresh queue").click()
    page.locator(".ct-row", has_text=NAMES[1]).click()
    button(page, "Open review").click()
    expect(button(page, "Approve document")).to_be_enabled()
    button(page, "Back to applications").click()
    page.set_viewport_size({"width": 320, "height": 568})
    button(page, "More").click()
    expect(page.get_by_role("link", name="Staff management")).to_have_attribute("href", "/admin/admins")
    fit(page, "mobile-more")
    button(page, "Close").click()
    page.set_viewport_size({"width": 1366, "height": 820})
    state["fail"]=True
    page.reload()
    expect(button(page,"Try again")).to_be_visible()
    state["fail"]=False
    button(page,"Try again").click()
    expect(page.locator(".ct-row").first).to_be_visible()
    calls.clear()
    state.update(permissions=["dashboard.view","rfqs.triage","execution.view"],role="trade_desk")
    page.reload()
    expect(page.get_by_text("Your role does not have access to business reviews.")).to_be_visible()
    assert "verify/queue" not in calls and not errors, (calls,errors)
    print("Filters, selection, access scopes, error recovery and permissions OK")


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=which("chromium"))
        page,calls,errors,state=setup(browser)
        layouts(page)
        actions(page,calls,errors,state)
        browser.close()
