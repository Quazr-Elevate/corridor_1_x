"""CX-198. Run against a local Next build with every API call intercepted."""

import os
import re
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv("LISTINGS_TEST_ORIGIN", "http://127.0.0.1:3001")
SIZES = [
    (320, 480),
    (375, 550),
    (390, 540),
    (500, 510),
    (900, 550),
    (1024, 551),
    (1440, 900),
    (1366, 768),
    (1280, 720),
    (1024, 600),
    (912, 684),
    (768, 1024),
    (430, 932),
    (390, 844),
    (375, 667),
    (360, 640),
    (320, 568),
    (932, 430),
    (844, 390),
    (667, 375),
    (568, 320),
    (1920, 1080),
    (1536, 864),
    (1280, 800),
    (1280, 600),
    (1024, 768),
    (1024, 560),
    (960, 600),
    (820, 1180),
    (834, 660),
    (768, 568),
    (744, 1024),
    (720, 600),
    (640, 576),
    (600, 960),
    (412, 915),
    (393, 852),
    (393, 786),
    (390, 740),
    (375, 812),
    (360, 800),
    (360, 720),
    (344, 882),
    (320, 640),
    (320, 760),
    (740, 360),
    (812, 375),
    (1024, 500),
    (550, 320),
]


def product(i, name, status):
    return {
        "id": f"abcde{i}-id",
        "name": name,
        "status": status,
        "category": ["Rice", "Spices", "Wheat", "Sugar"][i % 4],
        "grade": "Premium",
        "unit": "MT",
        "quantity": "250.00",
        "moq": "25.00",
        "priceMin": "850.00",
        "priceMax": "850.00",
        "priceValidUntil": "2099-06-30",
        "currency": "USD",
        "photos": [],
        "originState": "Punjab",
        "originCountry": "IN",
        "portOfLoading": "Mundra",
        "packaging": "25 kg bags",
        "incoterms": ["FOB"],
        "leadTimeDays": 14,
        "missing": [],
        "specs": [],
        "pendingRevision": None,
        "hasPendingRevision": False,
    }


class Fixture:
    def __init__(self):
        self.calls = []
        self.status = "verified"
        self.fail = None
        self.items = [
            product(0, "Basmati rice", "published"),
            product(1, "Black pepper", "rejected"),
            product(2, "Milling wheat", "published"),
            product(3, "Raw sugar", "paused"),
            product(4, "Parboiled rice", "under_review"),
            product(5, "Turmeric powder", "draft"),
        ] + [product(i, "Sona Masoori", "published") for i in range(6, 16)]
        self.items[1]["rejectionReason"] = (
            "Include a photograph of the grade on the packaging."
        )
        self.items[2].update(
            hasPendingRevision=True,
            pendingRevision={"priceMin": "1100", "grade": "Sharbati Gold"},
            priceMax="1200",
        )
        self.items[6]["priceValidUntil"] = "2020-06-01"

    def route(self, r):
        req = r.request
        if not req.url.startswith(ORIGIN + "/"):
            return r.abort()
        url = urlsplit(req.url)
        if not url.path.startswith("/api/"):
            return r.continue_()
        path = url.path.removeprefix("/api/v1")
        verb = req.method
        data = req.post_data_json
        if verb != "GET":
            self.calls.append((verb, path, data))
        if self.fail == (verb, path):
            return r.fulfill(status=503, json={"detail": "Offline"})
        if verb == "GET" and path == "/products":
            return r.fulfill(json={"items": self.items})
        if path.startswith("/products/") and verb != "GET":
            item = next(x for x in self.items if x["id"] == path.split("/")[2])
            if verb == "PATCH":
                if data.get("priceMin") == 1100:
                    item.update(
                        hasPendingRevision=True,
                        pendingRevision={"priceMin": "1100.00", "priceMax": "1100.00"},
                    )
                    data = {k: v for k, v in data.items() if not k.startswith("price")}
                item.update({k: str(v) for k, v in data.items()})
            elif verb == "POST":
                item["status"] = {
                    "pause": "paused",
                    "resume": "published",
                    "withdraw": "draft",
                }[path.split("/")[-1]]
            elif path.endswith("/revision"):
                item.update(hasPendingRevision=False, pendingRevision=None)
            else:
                self.items.remove(item)
                return r.fulfill(status=204)
            return r.fulfill(json=item)
        if path == "/me" and verb == "GET":
            return r.fulfill(
                json={
                    "userId": "12345678",
                    "businessId": "company",
                    "userType": "seller",
                    "role": "owner",
                    "primary": {"fullName": "Maya Patel"},
                    "business": {
                        "legalName": "Kaveri Foods",
                        "tradePosition": "both",
                        "country": "IN",
                    },
                    "email": "maya@kaveri.example",
                    "companyCode": "IN-00000111",
                    "businessName": "Kaveri Foods",
                    "displayCurrency": "USD",
                    "status": self.status,
                    "verification": {
                        "status": self.status,
                        "missing": [],
                        "mandatoryTotal": 3,
                    },
                }
            )
        if path == "/wallet":
            return r.fulfill(json={"balance": 185, "prices": [], "freeRfqs": None})
        if path == "/public/fx/rates":
            return r.fulfill(
                json={
                    "rates": {"USD": 1, "AED": 3.67, "INR": 83.5},
                    "asOf": "2026-12-18",
                }
            )
        return r.fulfill(status=404, json={"detail": "Outside fixture"})


def setup(browser, w=1440, h=900, motion="reduce"):
    ctx = browser.new_context(
        viewport={"width": w, "height": h},
        reduced_motion=motion,
        service_workers="block",
    )
    f = Fixture()
    ctx.add_cookies([{"name": "cor1x_session", "value": "isolated", "url": ORIGIN}])
    ctx.route("**/*", f.route)
    p = ctx.new_page()
    p.set_default_timeout(6500)
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))
    return ctx, p, f, errors


def visit(p):
    p.goto(ORIGIN + "/dashboard/products")
    p.locator("#rows,.warehousePanel,[role=alert]").first.wait_for()
    p.evaluate("document.fonts.ready")


def click(p, label):
    (p.locator("dialog[open]") if p.locator("dialog[open]").count() else p).get_by_role(
        "button", name=label, exact=True
    ).first.click()


CHECK = """()=>{
 const current=document.querySelector('dialog[open]')||document.querySelector('.my-listings');
 const bad=[];
 const sel='button,a,input,.summary,.hero,.msg,.caption,.facts,.cost,.mini,.tag,.hint,.compare,.buttons,.interior,.feature,.topline,.primary-nav,.listing-body,#heading,#surface,#detail,.catalog,#tabs,#rows,#foot,.warehousePanel,.welcome,.verify,.two';
 if(document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth||scrollY||scrollX)bad.push('page scroll');
 for(const el of [current,...current.querySelectorAll(sel)]){
  // Check the hit target of each control, including rows below the fold.
  const list=el.closest('#entry:is(.state1,.state3) #formRows,.sh-files,.quote-body .specList');
  if(list && list!==el)el.scrollIntoView({block:'nearest'});
  const r=el.getBoundingClientRect();
  if(!r.height||!r.width||getComputedStyle(el).visibility==='hidden')continue;
  const id=el.className||el.tagName;
  const dx=el.scrollWidth-el.clientWidth,dy=el.scrollHeight-el.clientHeight;
  if(r.left< -1||r.top< -1||r.right>innerWidth+1||r.bottom>innerHeight+1)bad.push([id,'outside']);

  const scroll=list===el && getComputedStyle(el).overflowY==='auto';
  if((dx>2||(dy>2&&!scroll))&&!el.matches('.alerts,input,.portal,.wordmark'))bad.push([id,dx,dy]);
  if(el.matches('button,a,input')&&!el.disabled){
    const target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    if(target&&!el.contains(target))bad.push([id,'covered',target.className]);
  }
 }
 return bad
}"""


def layouts(b):
    ctx, p, f, errors = setup(b)
    failures = []
    count = 0
    products = f.items
    for theme in ["light", "dark"]:
        f.items = []
        visit(p)
        if p.locator(".my-listings").get_attribute("data-mode") != theme:
            p.locator("button.theme:visible").first.click()
        expect(p.locator(".my-listings")).to_have_attribute("data-mode", theme)
        for state in ["empty", "all", "attention", "details", "update", "revision"]:
            p.set_viewport_size({"width": 1440, "height": 900})
            p.wait_for_timeout(70)
            if state == "all":
                f.items = products
                visit(p)
            if state == "attention":
                p.locator("#tabs button").nth(4).click()
                expect(p.locator(".row").first).to_contain_text("Black pepper")
            if state == "details":
                p.locator("#tabs button").first.click()
                click(p, "Expand details")
            if state == "update":
                click(p, "Price & stock")
            if state == "revision":
                click(p, "Cancel")
                p.locator(".row").nth(2).click()
                click(p, "Compare changes")
            expect(p.locator(".my-listings")).to_have_attribute("data-mode", theme)
            for w, h in SIZES:
                p.set_viewport_size({"width": w, "height": h})
                p.evaluate(
                    "()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))))"
                )
                issues = p.evaluate(CHECK)
                if issues:
                    failures.append([theme, state, w, h, issues])
                count += 1
            print(theme, state, len(failures), flush=True)
        click(p, "Done")
    ctx.close()
    assert not errors, errors
    print(count, "layout checks", flush=True)
    assert not failures, failures[:35]


def journey(b, w, h):
    ctx, p, f, errors = setup(b, w, h, "no-preference")
    url = "/products/" + f.items[0]["id"]
    f.fail = ("GET", "/products")
    visit(p)
    f.fail = None
    click(p, "Try again")
    p.locator(".row").first.wait_for()
    expect(p.locator(".primary-nav a[aria-current]")).to_have_text("Listings")

    def pick():
        p.locator(".row").first.click()
        expect(p.locator(".feature")).to_be_visible()

    def close_check():
        expect(p.locator("dialog")).to_have_count(0)

    def hold(label):
        ctl = p.get_by_role("button", name=label)
        ctl.focus()
        p.keyboard.down("Enter")
        p.wait_for_timeout(1400)
        p.keyboard.up("Enter")
        close_check()

    click(p, "Next page")
    click(p, "Previous page")
    p.locator(".topline .search").click()
    p.locator('[name="term"]').fill("Basmati")
    click(p, "Search")
    expect(p.locator(".row")).to_have_count(1)
    click(p, "Clear filters")
    p.get_by_role("button", name=re.compile(r", filter and sort listings$")).click()
    p.get_by_role("combobox", name="Category").click()
    p.get_by_role("option", name="Wheat", exact=True).click()
    expect(p.locator("dialog[open]")).to_have_count(1)
    click(p, "Apply filters")
    expect(p.locator(".row").first).to_contain_text("Milling wheat")
    pick()
    click(p, "Compare changes")
    expect(p.locator(".compare")).to_contain_text("Sharbati Gold")
    click(p, "Discard edits")
    hold("Hold to discard")
    assert f.calls == [("DELETE", "/products/abcde2-id/revision", None)]
    click(p, "Clear filters")
    pick()
    click(p, "Price & stock")
    field = p.locator('[name="priceMin"]')
    field.fill("1020")
    expect(p.locator("#quick .cta")).to_have_text("Save changes")
    field.fill("1020.01")
    expect(p.locator("#quick .cta")).to_have_text("Send for review")
    field.fill("890")
    p.locator('[name="quantity"]').fill("10")
    expect(p.locator("#quick .cta")).to_be_disabled()
    p.locator('[name="quantity"]').fill("245.50")
    f.fail = ("PATCH", url)
    click(p, "Save changes")
    expect(p.locator("dialog [role=alert]")).to_be_visible()
    f.fail = None
    click(p, "Save changes")
    close_check()
    assert f.calls[-1] == (
        "PATCH",
        url,
        {"priceMin": 890, "priceMax": 890, "quantity": 245.5},
    ), f.calls
    expect(p.locator(".row").first).to_contain_text("890")
    pick()
    click(p, "Price & stock")
    field.fill("1100")
    click(p, "Send for review")
    close_check()
    assert f.calls[-1] == ("PATCH", url, {"priceMin": 1100, "priceMax": 1100})
    expect(p.locator(".row").first).to_contain_text("890")
    pick()
    click(p, "Compare changes")
    expect(p.locator(".compare")).to_contain_text("1,100")
    click(p, "Done")
    pick()
    click(p, "Pause")
    click(p, "Pause listing")
    close_check()
    assert f.calls[-1] == ("POST", url + "/pause", None)
    pick()
    click(p, "Listing actions")
    click(p, "Resume listing")
    click(p, "Resume listing")
    close_check()
    assert f.calls[-1] == ("POST", url + "/resume", None)
    f.items = f.items[4:5]
    visit(p)
    pick()
    click(p, "Withdraw")
    click(p, "Withdraw listing")
    close_check()
    assert f.calls[-1] == ("POST", "/products/abcde4-id/withdraw", None)
    pick()
    expect(p.locator("dialog .cta")).to_have_attribute(
        "href", "/dashboard/products/abcde4-id"
    )
    click(p, "Listing actions")
    click(p, "Delete listing")
    click(p, "Cancel")
    assert len(f.items) == 1
    pick()
    click(p, "Listing actions")
    click(p, "Delete listing")
    hold("Hold to delete")
    expect(p.locator(".warehousePanel .cta")).to_have_attribute(
        "href", "/dashboard/products/new"
    )
    assert not f.items and not errors, errors
    ctx.close()
    print("Journey passed", w, h, flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        for size in [(390, 844), (1440, 900), (568, 320), (320, 480)]:
            journey(b, *size)
        layouts(b)
        b.close()
