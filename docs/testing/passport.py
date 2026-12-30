"""CX-195. Browser coverage for Passport using only local, isolated responses."""
import os
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.environ.get("PASSPORT_TEST_ORIGIN", "http://127.0.0.1:3217")
OUT = os.getenv("PASSPORT_SCREENSHOTS")
CODE = "IN-00482913"


class Account:
    def __init__(self):
        self.primary = dict(fullName="Maya Patel", position="Export manager", phone="+91 98765 43210")
        self.business = dict(legalName="Kaveri Foods", country="IN", state="Gujarat", addressLine="Private street",
                             industry="Agri commodities · rice / grains", operatingCountries=["IN", "AE"],
                             entityType="private_ltd", websiteUrl="kaveri.example", googleBusinessUrl="",
                             facebookUrl="", tradePosition="both", sellerType="Trader / Exporter",
                             exportStatus="Currently exporting", targetMarkets=["AE", "OM"],
                             targetBuyerTypes=["Importer", "Wholesaler"], companyIntroduction="A private introduction.")
        self.status = "verified"
        self.listing = "published"
        self.posts = []
        self.reads = []
        self.reject = False
        self.fail = False

    def route(self, route):
        req = route.request
        if not req.url.startswith(ORIGIN+"/"):
            return route.abort()
        path = urlsplit(req.url).path
        if not path.startswith("/api/"):
            return route.continue_()
        path = path.removeprefix("/api/v1")
        if req.method == "POST" and path in ("/onboarding/contact", "/onboarding/business", "/onboarding/company"):
            data = req.post_data_json
            self.posts.append((path, data))
            if self.reject:
                return route.fulfill(status=409, json={"detail": "Phone is already in use."})
            (self.primary if path.endswith("/contact") else self.business).update(data)
            return route.fulfill(json={"ok": True, "status": {}})
        if req.method != "GET":
            return route.abort()
        self.reads.append(path)
        if path == "/me":
            return route.fulfill(json=dict(userId="user", businessId="business", userType="seller", role="owner",
                primary=self.primary, business=self.business, email="maya@kaveri.example", companyCode=CODE,
                businessName="Kaveri Foods", branding=dict(logoUrl="/logo.svg"), status=self.status,
                verification=dict(status=self.status, verifiedAt="2026-06-12", missing=[], mandatoryTotal=3,
                                  rejectedReason="Private feedback")))
        if path == "/logo.svg":
            return route.fulfill(content_type="image/svg+xml", body=(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 88 88"><path fill="#266041" '
                'd="M30 50Q12 49 10 33Q28 36 30 50M30 34Q14 33 13 18Q28 21 30 34'
                'M34 50Q52 49 54 33Q36 36 34 50M34 34Q50 33 51 18Q36 21 34 34"/>'
                '<path fill="#d4891a" d="M32 28Q23 19 32 8Q41 19 32 28"/></svg>'))
        if path == "/wallet":
            return route.fulfill(json={"balance":18, "prices":[]})
        if path == "/products":
            return route.fulfill(json={"items":[{"id":"draft", "status":"draft", "name":"Do not display"},
                {"id":"wheat", "status":self.listing, "pendingRevision":{"name":"Private draft"}}]})
        if path == "/public/products/wheat":
            if self.fail:
                return route.fulfill(status=503, json={"detail":"Offline"})
            return route.fulfill(json=dict(id="wheat", name="Indian milling wheat", category="Wheat",
                originCountry="IN", moq="25", unit="MT", photo=None,
                seller=dict(companyCode=CODE, state="Gujarat", verified=True)))
        return route.fulfill(json={"items":[],"total":0})


def setup(browser, motion="reduce"):
    account = Account()
    ctx = browser.new_context(service_workers="block", reduced_motion=motion, viewport={"width":1440,"height":900})
    ctx.add_cookies([{"name":"cor1x_session","value":"isolated","url":ORIGIN}])
    ctx.route("**/*", account.route)
    page = ctx.new_page()
    errors = []
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.set_default_timeout(4500)
    return account,ctx,page,errors


def visit(p,suffix=""):
    p.goto(ORIGIN+"/dashboard/account"+suffix)
    expect(p.locator(".pp")).to_be_visible()
    p.evaluate("document.fonts.ready")


def capture(p,name):
    if OUT:
        p.screenshot(path=Path(OUT)/(name+".png"))


SIZES = [(1440,900), (1280,720), (1024,768), (1024,600), (912,684),
         (768,1024), (430,932), (390,844), (375,667), (360,640), (320,568),
         (844,390), (667,375), (568,320)]


def layouts(browser):
    a, ctx, p, errors = setup(browser)
    visit(p)
    issues = []
    count = 0

    def check(state):
        nonlocal count
        count += 1
        bad = p.evaluate("""() => {
          const result=[];
          const selector="html,.pp,.pp-body,.pp-view,.panel,.seg,.fields,.actions,.choices,.item,.rows,.notice,.foot,.heading,.steps,.deck,.supplier"
          for(const el of document.querySelectorAll(selector)){
            if(!el.clientWidth||!el.clientHeight)continue
            const dw=el.scrollWidth-el.clientWidth,dh=el.scrollHeight-el.clientHeight
            if(dw>2||dh>2) result.push([el.className,dw,dh])
          }
          const e=document.querySelector('.editor'),a=document.querySelector('.account')
          const dock=document.querySelector('.primary-nav').getBoundingClientRect()
          for (const link of document.querySelectorAll('.primary-nav > *')){
            if (link.clientWidth && parseFloat(getComputedStyle(link).fontSize)===0 && !link.querySelector('svg')?.clientWidth)
              result.push(['invisible navigation',link.textContent])
          }
          for(const n of [a,e]){
            if(!n||!n.clientHeight) continue
            const r=n.getBoundingClientRect()
            if(dock.top>innerHeight/2 && r.bottom>dock.top+1)result.push(['dock',r.bottom-dock.top])
          }
          return result
        }""")
        if bad:
            issues.append((mode,width,height,state,bad))
            if mode=="light":
                capture(p,f"issue-{width}-{state}")
        if state in ("self","buyer") and width in (1440,390,320,844,1280):
            capture(p,f"{state}-{mode}-{width}")

    def select(query):
        p.eval_on_selector(query,"e=>e.click()")
        p.wait_for_timeout(32)

    for mode in ("light","dark"):
        if p.locator(".pp").get_attribute("data-mode") != mode:
            p.locator(".theme:visible").click()
        for width,height in SIZES:
            p.set_viewport_size(dict(width=width,height=height))
            p.wait_for_timeout(80)
            check("self")
            select(".selector button:last-child")
            expect(p.locator(".supplier")).to_be_visible()
            expect(p.locator(".pp-view:not(.public-view)")).to_have_count(0)
            check("buyer")
            select(".selector button:first-child")
            expect(p.locator(".public-view")).to_have_count(0)
            for i in range(5):
                select(f".rows .item:nth-child({i+1})")
                check(str(i))
                if i==1:
                    select(".steps button:last-child")
                    check("web")
                select(".backEdit")
    print("Layout checks",count,"issues",len(issues),issues[:15])
    assert not errors and not a.posts, (errors,a.posts)
    ctx.close()
    return issues


def journeys(browser):
    a,ctx,p,errors=setup(browser,"no-preference")
    visit(p)
    expect(p.locator("input[readonly]")).to_have_value("maya@kaveri.example")
    expect(p.locator(".portal a")).to_have_attribute("target","_blank")

    def row(i):
        p.locator(".rows .item").nth(i).click()

    def save():
        p.locator("button[type=submit]").click()
        expect(p.locator("button[type=submit]")).to_have_count(0)

    p.locator("#position").fill("Sales manager")
    row(1)
    p.get_by_role("button", name="Keep editing").click()
    expect(p.locator("#position")).to_have_value("Sales manager")
    a.reject=True
    p.get_by_role("button",name="Profile menu").click()
    p.get_by_role("button",name="Sign out").click()
    p.get_by_role("button", name="Keep editing").click()
    p.keyboard.press("Escape")
    expect(p.locator("#position")).to_have_value("Sales manager")
    p.locator("button[type=submit]").click()
    expect(p.locator(".problem")).to_be_visible()
    expect(p.locator("#position")).to_have_value("Sales manager")
    a.reject=False
    save()
    assert a.posts[-1]==("/onboarding/contact",dict(fullName="Maya Patel",position="Sales manager",phone="+91 98765 43210"))
    row(1)
    p.locator("#industry").click()
    p.get_by_role("option", name="Other", exact=True).click()
    p.locator("#operating-countries button[aria-label^=Next]").click()
    p.locator("#operating-countries .choices button").first.click()
    p.locator(".steps button").last.click()
    p.locator("#website").fill("https://kaveri.example")
    save()
    path,company=a.posts[-1]
    assert path=="/onboarding/company" and company["legalName"]=="Kaveri Foods"
    assert company["industry"]=="Other" and company["operatingCountries"]==["IN","AE","BH"]
    assert company["websiteUrl"]=="https://kaveri.example" and not set(company)&{"country","state","addressLine"}
    print("Contact conflict, discard guard and company save passed")
    row(2)
    p.locator("#export-status").click()
    p.get_by_role("option", name="Currently exporting", exact=True).click()
    p.locator("#seller-type").click()
    p.get_by_role("option", name="Processor / Miller", exact=True).click()
    save()
    row(3)
    p.locator("#target-markets .choices button").first.click()
    save()
    # Buying hides the seller controls. The shared replacement endpoint must retain those values.
    row(2)
    p.locator(".chooseRole").get_by_text("Buying", exact=True).click()
    save()
    assert a.posts[-1][1]["tradePosition"]=="buyer"
    assert a.posts[-1][1]["sellerType"]=="Processor / Miller"
    assert a.posts[-1][1]["targetBuyerTypes"]==["Importer","Wholesaler"]
    p.locator(".chooseRole").get_by_text("Both", exact=True).click()
    save()
    p.set_viewport_size(dict(width=390,height=844))
    if p.locator(".backEdit").is_visible():
        p.locator(".backEdit").click()
    row(4)
    p.locator("#company-introduction").fill("Private business information.")
    save()
    path,trade=a.posts[-1]
    assert path=="/onboarding/business" and trade==dict(tradePosition="both",sellerType="Processor / Miller",
        exportStatus="Currently exporting",targetMarkets=["AE","OM","IN"],targetBuyerTypes=["Importer","Wholesaler"],
        companyIntroduction="Private business information."),trade
    row(0)
    p.locator("#full-name").fill("Temporary")
    p.locator(".actions .mild").click()
    expect(p.locator("#full-name")).to_have_value("Maya Patel")
    p.locator(".backEdit").click()
    print("Trade, target markets, introduction and mobile discard passed")
    writes=len(a.posts)
    p.locator(".selector button").last.click()
    expect(p.locator(".supplier")).to_have_text("Verified"+CODE+"Gujarat")
    p.wait_for_timeout(980)
    for word in ["Kaveri","Maya","98765","Private","maya@","Do not display"]:
        assert word not in p.locator(".pp").inner_text(),word
    expect(p.locator(".pp input")).to_have_count(0)
    assert "/public/products/wheat" in a.reads and "/public/products/draft" not in a.reads
    p.locator(".privacyBtn").click()
    expect(p.get_by_role("dialog")).to_be_visible()
    p.keyboard.press("Escape")
    p.locator(".credential .heading button").click()
    p.locator(".zoom .deck").click()
    p.wait_for_timeout(950)
    expect(p.locator(".zoom .front .card-id")).to_contain_text("Kaveri Foods")
    p.keyboard.press("Escape")
    p.locator(".deck").click()
    for _ in range(4):
        p.eval_on_selector(".deck","b=>b.click()")
        p.wait_for_timeout(95)
    p.wait_for_timeout(1100)
    expect(p.locator(".front .card-id")).to_have_count(0)
    expect(p.locator(".supplier")).to_be_visible()
    assert len(a.posts)==writes
    print("Public listing, masking, privacy dialog, zoom and repeated flip passed")
    a.fail=True
    visit(p,"?view=buyer")
    expect(p.get_by_text("Retry")).to_be_visible()
    a.fail=False
    p.get_by_text("Retry").click()
    expect(p.locator(".supplier")).to_be_visible()
    a.listing="paused"
    visit(p,"?view=buyer")
    expect(p.locator(".blocked")).to_contain_text("published listing")
    for state in ("draft","pending_verification","rejected"):
        a.status=state
        a.reads.clear()
        visit(p,"?view=buyer")
        expect(p.locator(".blocked")).to_contain_text("hidden until verification")
        assert CODE not in p.locator(".pp").inner_text() and "/products" not in a.reads
    visit(p,"?focus=phone")
    expect(p.locator("#phone")).to_be_visible()
    visit(p,"?tab=business")
    expect(p.locator("#trade-position")).to_be_visible()
    p.goto(ORIGIN+"/dashboard/account?tab=certifications")
    p.wait_for_url("**/dashboard/business#section-kyb")
    assert not errors and len(a.posts)==writes, errors
    print("Unpublished, unverified and deep-link journeys passed")
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which("chromium"),args=["--no-sandbox"])
        issues=layouts(b)
        journeys(b)
        b.close()
    assert not issues,issues
