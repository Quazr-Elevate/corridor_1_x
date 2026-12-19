"""CX-204. Use LISTINGS_TEST_ORIGIN with a local Next production build.
Simulate every API response, including both term sheet decisions.
"""
from shutil import which
from urllib.parse import urlsplit

from listings import CHECK
from negotiations import Negotiations
from playwright.sync_api import expect, sync_playwright
from rfq_matches import ORIGIN, ROOT, SIZES, click, setup, stamp

URL = ROOT + "/r8/trade/terms"
BOUNDS = CHECK.replace(".my-listings", ".term-home").replace(
    ".listing-body",
    ".ts-bar,.ts-grid,.terms,.ts-summary,.ts-left,.ts-review,.ts-decision,.ts-pair,.ts-change,.ts-actions,.ts-fields,.q-sheet,.ts-progress,.ts-footer,.ts-tabs,.ts-line,.ts-changes,.ts-goods,.ts-text,.ts-timeline",
)


def version(n, status):
    return dict(
        version=n, status=status, product="Basmati rice", quality="1121 Steam · Grade A",
        packaging="25 kg bags" if n < 3 else "50 kg bags", quantity="90.000", unit="MT",
        incoterm="FOB", portOfLoading="Mundra", destinationPort="Jebel Ali",
        deliveryFrom="2027-06-12" if n < 3 else "2027-06-19",
        deliveryTo="2027-06-16" if n < 3 else "2027-06-23",
        priceMinor=85000, currency="USD", paymentTerms="lc_sight", notes="Keep dry in transit.",
        contentSha256=str(n)*64, youAccepted=status=="agreed", otherAccepted=True,
        declineNote=None, issuedAt=stamp(-500+n), agreedAt=stamp(-120) if status=="agreed" else None,
    )


class Terms(Negotiations):
    def __init__(self):
        super().__init__()
        self.versions=[version(3,"issued"),version(2,"agreed"),version(1,"declined")]
        self.lost=False

    def route(self,r):
        req=r.request
        if not req.url.startswith(ORIGIN+"/api/v1/deals/CX-4821/term-sheets"):
            return super().route(r)
        if req.method=="GET":
            if self.offline:
                return r.fulfill(status=503,json={"detail":"Unavailable"})
            return r.fulfill(json={"items":self.versions})
        path=urlsplit(req.url).path
        body=req.post_data_json
        self.writes.append((path,body))
        if self.failure:
            return r.fulfill(status=self.failure,json={"detail":"Review the terms again."})
        row=self.versions[0]
        if path.endswith("/decline"):
            row.update(status="declined",declineNote=body["reason"])
        else:
            row["youAccepted"]=True
            if row["otherAccepted"]:
                row.update(status="agreed",agreedAt=stamp(0))
                for item in self.versions[1:]:
                    if item["status"]=="agreed":
                        item["status"]="superseded"
        return r.abort() if self.lost else r.fulfill(json=row)


def start(b,w=1440,h=900,theme="light",motion="reduce"):
    ctx,p,_,errors=setup(b,w,h,motion)
    f=Terms()
    ctx.route("**/*",f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL)
    p.locator(".ts-review").wait_for(timeout=8000)
    p.evaluate("document.fonts.ready")
    return ctx,p,f,errors


def layouts(b):
    count=0
    for theme in ["light","dark"]:
        ctx,p,f,errors=start(b,theme=theme)
        def sweep(name):
            nonlocal count
            for w,h in SIZES:
                p.set_viewport_size(dict(width=w,height=h))
                bad=p.evaluate(BOUNDS)
                assert not bad,(name,w,h,bad)
                count+=1
        sweep("comparison")
        for name in ["Commercial","Product","Shipping"]:
            p.locator(".ts-tabs").get_by_text(name,exact=True).click()
            sweep(name)
        for name in ["History","Decline","Review v3"]:
            click(p,name)
            sweep(name)
            click(p,"Close")
        assert not errors and not f.writes,errors
        ctx.close()
    print(count,"term sheet layouts passed")


def submit(p):
    click(p,"Review v3")
    btn=p.locator("dialog .ts-hold")
    btn.focus()
    p.keyboard.down("Space")
    p.wait_for_timeout(1220)
    p.keyboard.up("Space")


def refresh(p):
    with p.expect_response("**/deals/CX-4821/term-sheets"):
        click(p,"Refresh terms")
    p.wait_for_timeout(120)


def journey(b,w,h,theme):
    ctx,p,f,errors=start(b,w,h,theme,"no-preference")
    p.set_default_timeout(4000)
    expect(p.locator(".ts-pair").first).to_contain_text("25 kg bags")
    expect(p.locator(".ts-pair").last).to_contain_text("19–23 Jun 2027")
    click(p,"History")
    p.locator(".ts-timeline button").nth(1).click()
    expect(p.get_by_text("Review v3",exact=True)).to_have_count(0)
    click(p,"Latest · v3")
    click(p,"Review v3")
    p.locator(".ts-hold").click()
    p.wait_for_timeout(1150)
    assert not f.writes
    click(p,"Close")
    submit(p)
    expect(p.locator("dialog")).to_contain_text("Version 3 agreed")
    click(p,"Done")
    assert f.writes==[("/api/v1/deals/CX-4821/term-sheets/3/accept",{"contentSha256":"3"*64})]
    click(p,"History")
    expect(p.locator(".ts-timeline")).to_contain_text("Replaced")
    click(p,"Close")
    p.get_by_role("link",name="Back to negotiation").click()
    click(p,"Trade menu")
    p.locator("dialog[open] .q-sheet").evaluate("el=>Promise.all(el.getAnimations().map(a=>a.finished))")
    assert not p.evaluate("()=>document.querySelector('dialog').scrollHeight>document.querySelector('dialog').clientHeight")
    p.get_by_role("link",name="Review term sheet").click()
    p.wait_for_url(URL)
    expect(p.locator(".ts-tag[data-ready]")).to_contain_text("Agreed")
    assert not errors,errors
    ctx.close()
    print("Reviewed and accepted",w,theme)


def boundaries(b):
    ctx,p,f,errors=start(b,390,844,"dark")
    p.set_default_timeout(4000)
    f.versions[0]["otherAccepted"]=False
    submit(p)
    expect(p.locator("dialog")).to_contain_text("trade changed")
    assert not f.writes
    click(p,"Done")
    f.failure=409
    submit(p)
    expect(p.locator("dialog")).to_contain_text("version changed")
    click(p,"Done")
    f.failure=0
    f.lost=True
    submit(p)
    expect(p.locator("dialog")).to_contain_text("confirm the decision")
    click(p,"Done")
    expect(p.locator(".ts-tag[data-ready]")).to_contain_text("Waiting for buyer")
    assert len(f.writes)==2
    f.lost=False
    f.versions=[version(3,"issued"),version(2,"agreed"),version(1,"declined")]
    f.chat["suspended"]=True
    refresh(p)
    expect(p.locator(".ts-tag[data-ready]")).to_contain_text("Read only")
    expect(p.locator(".ts-actions")).not_to_contain_text("Review v3")
    f.chat["suspended"]=False
    f.chat["side"]="buyer"
    refresh(p)
    expect(p.locator(".ts-blank")).to_contain_text("unavailable")
    f.chat["side"]="seller"
    f.versions=[]
    refresh(p)
    expect(p.locator(".ts-blank")).to_contain_text("Awaiting term sheet")
    f.offline=True
    refresh(p)
    expect(p.locator(".ts-blank")).to_contain_text("Couldn’t load")
    f.offline=False
    f.versions=[version(1,"issued")]
    refresh(p)
    expect(p.locator(".ts-fields")).to_contain_text("Your price")
    f.versions=[version(4,"issued"),version(3,"declined"),version(2,"agreed"),version(1,"superseded")]
    f.versions[0].update(notes="A"*500,priceMinor=98000,quality="High grade")
    refresh(p)
    expect(p.locator(".ts-review")).to_contain_text("Version 2 → 4")
    click(p,"Next page")
    p.locator(".ts-tabs").get_by_text("Product",exact=True).click()
    p.locator(".ts-fields button").last.click()
    click(p,"Next page")
    expect(p.locator(".ts-text")).to_have_text("A"*80)
    click(p,"Close")
    click(p,"Decline")
    p.locator("textarea").fill("Too short")
    btn=p.get_by_role("button",name="Send reason & decline")
    expect(btn).to_be_disabled()
    reason="Please keep the original delivery window."
    p.locator("textarea").fill(reason)
    btn.click()
    expect(p.locator("dialog")).to_contain_text("Version 4 declined")
    click(p,"Done")
    click(p,"Reason")
    expect(p.locator("dialog")).to_contain_text(reason)
    assert len(f.writes)==3 and f.writes[-1]==("/api/v1/deals/CX-4821/term-sheets/4/decline",{"reason":reason})
    assert not errors,errors
    ctx.close()
    print("Permissions, stale and lost responses, decline and history passed")


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=which("chromium"),args=["--no-sandbox"])
        layouts(browser)
        for size in [(390,844),(1440,900)]:
            for theme in ["light","dark"]:
                journey(browser,*size,theme)
        boundaries(browser)
        browser.close()
