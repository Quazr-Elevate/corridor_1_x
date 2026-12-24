"""CX-196. Run against a local Next build. Intercept all API and checkout traffic."""
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from shutil import which
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv("WALLET_TEST_ORIGIN", "http://127.0.0.1:3225")
OUT = os.getenv("WALLET_SCREENSHOTS")
SIZES = [(1440, 900), (1366, 768), (1280, 720), (1280, 620), (1024, 768),
         (1024, 600), (912, 684), (900, 600), (768, 1024), (430, 932), (390, 844),
         (375, 667), (360, 740), (360, 640), (320, 568), (932, 430), (844, 390),
         (740, 360), (667, 375), (568, 320)]


def plan(code, name, credits, price, top=False):
    return dict(code=code, name=name, credits=credits, priceMinor=price, currency="INR",
                kind="top_up" if top else "plan", periodDays=None if top else 30, isPlaceholder=True)


class Backend:
    def __init__(self):
        self.verified = True
        self.available = True
        self.failing = None
        self.posts = []
        self.order_price = None
        self.purchase = None
        self.balance = 185
        self.position = "both"
        self.plans = [plan("starter","Starter",50,99900),plan("growth","Growth",200,349900),
                      plan("topup-25","25 credits",25,59900,True)]
        self.lines = []
        self.plan = dict(code="growth",name="Growth",expiresAt="2026-12-30T12:00:00Z",state="active")
        self.plan_credits = 125
        actions = [("TOP_UP",25),("SAMPLE_FEE",-5),("OFFER_UNLOCK",-2),("RFQ_VIEW",-1)]
        for i in range(112):
            kind,amount = actions[i%4]
            self.add_line(kind,amount,str(i))

    def add_line(self, kind, amount, ref):
        self.lines.insert(0,dict(id="ref-"+ref,entryType=kind,amount=amount,balanceAfter=self.balance,
                          free=False,referenceType="purchase" if amount>0 else "request",
                          referenceId=ref,createdAt="2026-12-18T06:11:00Z",note=None))

    def settle(self):
        order=self.purchase
        self.balance+=order["credits"]
        is_plan=order["planCode"]=="growth"
        if is_plan:
            self.plan_credits+=order["credits"]
        self.add_line("PLAN_PURCHASE" if is_plan else "TOP_UP",order["credits"],order["id"])

    def route(self, r):
        req=r.request
        if req.url=="https://checkout.razorpay.com/v1/checkout.js":
            return r.fulfill(content_type="application/javascript",body="""
                window.Razorpay=class {constructor(o){this.o=o}open(){
                   window.order=this.o;window.blocked=!!document.querySelector('dialog[open]');
                }};""")
        if not req.url.startswith(ORIGIN+"/"):
            return r.abort()
        url=urlsplit(req.url)
        if not url.path.startswith("/api/"):
            return r.continue_()
        path=url.path.removeprefix("/api/v1")
        if path==self.failing:
            return r.fulfill(status=503,json={"detail":"Unavailable"})
        if path=="/wallet/purchases" and req.method=="POST":
            form=req.post_data_json
            self.posts.append((form,req.headers.get("idempotency-key")))
            item=next(p for p in self.plans if p["code"]==form["planCode"])
            self.purchase=dict(id="demo-"+self.posts[-1][1],planCode=item["code"],credits=item["credits"],
                               provider="razorpay",providerOrderId="test-123",checkoutKey="test-only",
                               currency=item["currency"],amountMinor=self.order_price or item["priceMinor"],status="created")
            return r.fulfill(status=201,json=self.purchase)
        if req.method!="GET":
            return r.abort()
        if path=="/me":
            status="verified" if self.verified else "pending"
            return r.fulfill(json=dict(userId="user",businessId="business",userType="seller",role="owner",
                primary=dict(fullName="Maya Patel"),business=dict(legalName="Kaveri Foods",tradePosition=self.position,country="IN"),
                email="maya@kaveri.example",companyCode="IN-00000111",businessName="Kaveri Foods",
                status=status,verification=dict(status=status,missing=[],mandatoryTotal=3)))
        if path=="/matched-rfqs":
            now = datetime.now(UTC)
            row = dict(id="rice-1", productName="Basmati rice", category="Rice", opened=False,
                       openCost=1, quantity="50", unit="MT", deliveryCountry="AE", deliveryTo=None,
                       matchedAt=now.isoformat(), expiresAt=(now + timedelta(hours=2)).isoformat())
            return r.fulfill(json=dict(total=1, items=[row]))
        if path=="/wallet":
            prices=dict(RFQ_POST=5,RFQ_VIEW=1,OFFER_UNLOCK=2,AI_QUERY=1,LISTING_BOOST=10,SAMPLE_FEE=5)
            return r.fulfill(json=dict(balance=self.balance,planCredits=self.plan_credits,plan=self.plan,
                freeRfqs=dict(allowance=10,used=6,remaining=4) if self.verified else None,
                prices=[dict(action=k,credits=v,isPlaceholder=True) for k,v in prices.items()],
                checkoutAvailable=self.available and self.verified))
        if path=="/wallet/plans":
            return r.fulfill(json=dict(items=self.plans,total=len(self.plans)))
        if path=="/wallet/ledger":
            query=parse_qs(url.query)
            offset,limit=(int(query[k][0]) for k in ["offset","limit"])
            return r.fulfill(json=dict(total=len(self.lines),items=self.lines[offset:offset+limit]))
        return r.fulfill(json={"items":[],"total":0})


def setup(browser,w=1440,h=900,motion="reduce"):
    ctx=browser.new_context(viewport=dict(width=w,height=h),reduced_motion=motion,service_workers="block")
    api=Backend()
    ctx.add_cookies([dict(name="cor1x_session",value="isolated",url=ORIGIN)])
    ctx.route("**/*",api.route)
    p=ctx.new_page()
    p.set_default_timeout(3700)
    errors=[]
    p.on("pageerror",lambda err:errors.append(str(err)))
    return ctx,p,api,errors


def visit(p):
    p.goto(ORIGIN+"/dashboard/wallet")
    p.locator(".credit-wallet").wait_for()
    p.evaluate("document.fonts.ready")


def click(p,text):
    p.get_by_role("button",name=text,exact=True).first.click()


def snap(p,name):
    if OUT:
        p.screenshot(path=Path(OUT)/(name+".png"))


def layouts(b):
    ctx,p,api,errors=setup(b)
    visit(p)
    p.locator("#rows button").first.wait_for()
    failures=[]
    count=0
    def check(name):
        nonlocal count
        count+=1
        problems=p.evaluate("""async () => {
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            const root = document.querySelector('dialog[open]') || document;
            const bad=[];
            const bounds=e=>e.getBoundingClientRect();
            const visible=e=>e&&e.clientWidth&&e.clientHeight;
            const selectors="html,body,.credit-wallet,#surface,.topline,.primary-nav,.primary-nav>a,#heading,#activity,#costs,.sectionHead,.cost,.entry,.front,.legend,.ctas,.miniPlan,.planNote,#sheet,.sheetContent,.summary,.summaryTop,.pair,.pkg,.main,button";
            for (const e of [root===document?null:root,...root.querySelectorAll(selectors)]) {
                if(!visible(e))continue;
                const r=bounds(e);
                const dx=e.scrollWidth-e.clientWidth,dy=e.scrollHeight-e.clientHeight;
                if(r.top < -1||r.left < -1||r.bottom>innerHeight+1||r.right>innerWidth+1)
                    bad.push([e.id||e.className,'offscreen']);
                if(!e.matches('.credit-wallet,.topline,.alerts,.available button') && (dx>2||dy>2))
                    bad.push([e.id||e.className||e.tagName,dx,dy]);
            }
            if(root===document){
              const get=s=>document.querySelector(s);
              for(const [a,b] of [['.legend','.miniPlan'],['.miniPlan','.ctas'],['#activity','.primary-nav'],['#mobileSwitch','#costs .sectionHead']]){
                const first=get(a),second=get(b);
                if(visible(first)&&visible(second)&&bounds(first).top<bounds(second).top&&bounds(first).bottom>bounds(second).top+1)
                  bad.push([a,'overlaps',b]);
              }
              const home=get('.primary-nav a');
              if(!parseFloat(getComputedStyle(home).fontSize)&&!home.querySelector('svg').getBoundingClientRect().width)
                bad.push(['Empty navigation']);
            }
            return bad;
        }""")
        if problems:
            failures.append((mode,w,h,name,problems[:4]))
            if mode=="light":
                print(failures[-1],flush=True)
        if w in (390,1440,320,568) or (problems and mode=="light"):
            snap(p,f"{name}-{mode}-{w}")
    def tap(selector):
        p.locator(selector).first.evaluate("b=>b.click()")
    def close():
        tap('#modal [aria-label="Close"]')
        p.locator("dialog[open]").wait_for(state="hidden")
    for mode in ["light","dark"]:
        if mode=="dark":
            p.locator('.theme:visible').first.click()
            expect(p.locator('.credit-wallet')).to_have_attribute('data-mode','dark')
        for w,h in SIZES:
            p.set_viewport_size(dict(width=w,height=h))
            p.wait_for_timeout(50)
            check("home")
            if w<=900 or h<=550:
                tap('#mobileSwitch button:last-child')
                check("costs")
                tap('#costs .textBtn')
                check("rates")
                close()
                tap('#mobileSwitch button')
            else:
                tap('#costs .textBtn')
                check("rates")
                close()
            tap("#rows button")
            check("detail")
            close()
            tap("#breakdown")
            check("balance")
            close()
            tap(".ctas button")
            check("add")
            tap(".switch[aria-label='Purchase type'] button:last-child")
            check("plans")
            tap("#cart button")
            check("review")
            close()
    print("Layout checks",count,"issues",len(failures),"errors",errors,flush=True)
    ctx.close()
    assert not errors and not failures and not api.posts,failures[:3]


def purchase_flow(b,w,h,mode,plan_purchase=False):
    ctx,p,api,errors=setup(b,w,h,"no-preference")
    if mode=="dark":
        p.add_init_script("localStorage.setItem('cor1x:trader-theme','dark')")
    visit(p)
    def fits():
        assert p.evaluate("""() => { const d=document.querySelector('dialog');
        return d.scrollHeight<=d.clientHeight+1 && d.scrollWidth<=d.clientWidth+1 &&
               document.documentElement.scrollHeight<=innerHeight }"""), (w,p.locator('#sheet').inner_text())
    def purchase():
        p.evaluate("window.order=null")
        click(p,"Manage plan" if plan_purchase else "Add credits")
        p.locator('#cart button').click()
        p.locator('.end button').evaluate("el=>{el.click();el.click()}")
        p.wait_for_function("window.order!==null")
        assert not p.evaluate("window.blocked")
        assert p.evaluate("window.order.order_id")=="test-123"
        assert p.evaluate("window.order.amount")==api.purchase["amountMinor"]
    purchase()
    p.evaluate("window.order.modal.ondismiss()")
    expect(p.locator(".amount strong")).to_have_text("185")
    purchase()
    assert len(api.posts)==2 and api.posts[0]==api.posts[1] and len(api.posts[0][1])>=8,api.posts
    assert api.posts[0][0]=={"planCode":"growth" if plan_purchase else "topup-25"}
    api.add_line("TOP_UP",25,"different-order")
    p.evaluate("window.order.handler()")
    expect(p.locator('#modal')).to_have_attribute('data-step','confirming')
    p.wait_for_timeout(650)
    fits()
    assert p.locator('.success').count()==0
    expect(p.locator(".amount strong")).to_have_text("185")
    api.settle()
    expect(p.locator('.success')).to_be_visible()
    p.wait_for_timeout(1080)
    fits()
    expect(p.locator(".amount strong")).to_have_text(str(api.balance))
    snap(p,f"paid-{mode}-{w}")
    click(p,"View wallet")
    p.locator('dialog').wait_for(state="detached")
    expect(p.locator("#rows .entry").first).to_contain_text("Plan purchase" if plan_purchase else "Credit top-up")
    expect(p.locator(".topline .balance")).to_contain_text(str(api.balance))
    click(p,"Hide balance")
    assert str(api.balance) not in p.locator(".amount").inner_text()
    click(p,"Show balance")
    purchase()
    assert api.posts[-1][1]!=api.posts[0][1]
    p.evaluate("window.order.modal.ondismiss()")
    assert not errors,errors
    print("Payment, dismissal, double-click, idempotency, unrelated posting, confirmation and mask passed",w,mode)
    ctx.close()


def low_balance(b):
    ctx,p,api,errors=setup(b,390,844)
    api.balance=api.plan_credits=0
    p.goto(ORIGIN+"/dashboard/requests/matched")
    p.locator(".rfq-row").filter(has_text="Basmati rice").click()
    wallet = p.get_by_role("link", name="View wallet")
    expect(wallet).to_have_attribute("href", "/dashboard/wallet?match=rice-1")
    wallet.click()
    click(p,"Add credits")
    p.locator("#cart button").click()
    p.locator(".end button").click()
    p.wait_for_function("!!window.order")
    api.settle()
    p.evaluate("window.order.handler()")
    p.get_by_role("link",name="Return to RFQ").click()
    p.wait_for_url(ORIGIN + "/dashboard/requests/matched#match-rice-1")
    preview = p.get_by_role("dialog")
    expect(preview).to_contain_text("Basmati rice")
    expect(preview.get_by_role("button", name="Open for 1 credit")).to_be_enabled()
    assert preview.evaluate("d => d.contains(document.activeElement)")
    assert len(api.posts)==1 and not errors,errors
    print("Low balance return to the original RFQ passed")
    ctx.close()


def states(b):
    ctx,p,api,errors=setup(b,390,844)
    api.available=False
    visit(p)
    click(p,"Add credits")
    expect(p.locator("dialog")).to_contain_text("aren’t available")
    click(p,"Plans")
    expect(p.locator("#choices .pkg")).to_have_count(2)
    expect(p.locator("#cart")).not_to_contain_text("Continue")
    click(p,"Close")
    api.verified=False
    api.plan=None
    api.balance=api.plan_credits=0
    visit(p)
    click(p,"Manage plan")
    expect(p.locator('dialog a')).to_have_attribute("href","/dashboard/business")
    expect(p.locator("#choices")).to_contain_text("Starter")
    click(p,"Top-up")
    expect(p.locator("#choices")).to_contain_text("25 credits")
    assert not api.posts
    api.verified=True
    api.available=True
    api.position="buyer"
    api.failing="/wallet/plans"
    visit(p)
    click(p,"Credit costs")
    expect(p.locator("#costs")).to_contain_text("4 free")
    click(p,"Add credits")
    expect(p.locator("#modal")).to_contain_text("Couldn’t load plans")
    click(p,"Close")
    click(p,"Activity")
    click(p,"Filter activity")
    click(p,"Credits added")
    expect(p.locator("#rows .entry").first).to_contain_text("Credit top-up")
    click(p,"Next page")
    expect(p.locator(".pageText")).to_contain_text("2 /")
    api.failing="/wallet"
    visit(p)
    expect(p.locator(".rowNotice")).to_contain_text("Couldn’t load")
    api.failing=None
    click(p,"Try again")
    expect(p.locator(".amount strong")).to_have_text("0")
    api.order_price=11111
    click(p,"Add credits")
    p.locator("#cart button").click()
    p.locator(".end button").click()
    expect(p.locator("dialog")).to_contain_text("offer changed")
    assert not p.evaluate("!!window.order")
    api.order_price=None
    api.lines=[]
    visit(p)
    expect(p.locator("#rows")).to_contain_text("No activity yet")
    click(p,"Add credits")
    p.locator("#cart button").click()
    p.locator(".end button").click()
    p.wait_for_function("!!window.order")
    p.evaluate("window.order.handler()")
    expect(p.locator("#modal")).to_have_attribute("data-step","confirming")
    visit(p)
    expect(p.locator("#modal")).to_have_attribute("data-step","confirming")
    api.settle()
    expect(p.locator(".success")).to_be_visible()
    expect(p.locator(".amount strong")).to_have_text("25")
    assert not errors,errors
    print("Disabled, verification, empty, buyer, filters, price change, recovery and reload passed")
    ctx.close()


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=which("chromium"),args=["--no-sandbox"])
        states(browser)
        low_balance(browser)
        for width,height,mode in [(1440,900,"light"),(390,844,"dark"),(320,568,"light"),(568,320,"dark")]:
            purchase_flow(browser,width,height,mode,mode=="dark")
        layouts(browser)
        browser.close()
