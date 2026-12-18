"""CX-197. Run against a local Next build with every API call intercepted."""

import os
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv("SETTINGS_TEST_ORIGIN", "http://127.0.0.1:3001")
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
PAGES = ["overview", "security", "banks", "preferences", "closure"]
DATE = "2026-12-18T09:42:00Z"
AGENTS = [
    "Chrome/129 Mac OS X",
    "iPhone Safari/604",
    "Edg/108 Windows",
    "Firefox/12 Linux",
    "Chrome/121 Android",
]


def bank(code, name, status, digits):
    return {
        "id": digits,
        "currency": code,
        "country": "AE" if code == "AED" else "IN",
        "bankName": name,
        "routingCode": "EBILAEAD" if code == "AED" else "HDFC0001234",
        "accountMasked": "•••• " + digits,
        "status": status,
        "createdAt": DATE,
        "rejectedReason": "The account holder name does not match." if status == "rejected" else None,
    }


class Fixture:
    def __init__(self):
        self.calls = []
        self.fail = None
        self.currency = "INR"
        self.status = "verified"
        self.position = "both"
        self.name = "Maya Patel"
        self.firm = "Kaveri Foods"
        self.fx = True
        self.devices = [
            {
                "id": str(i),
                "userAgent": ua,
                "ipPrefix": "192.0.2",
                "createdAt": DATE,
                "lastSeenAt": DATE,
                "expiresAt": "2027-01-01T09:42:00Z",
                "current": i == 0,
            }
            for i, ua in enumerate(AGENTS)
        ]
        self.recent = [
            {"event": key, "createdAt": DATE, "userAgent": AGENTS[i % 5], "ipPrefix": "192.0.2"}
            for i, key in enumerate(
                [
                    "login_succeeded",
                    "login_succeeded",
                    "login_failed",
                    "password_changed",
                    "session_signed_out",
                    "unlocked",
                    "session_replaced",
                    "locked",
                    "sessions_revoked",
                ]
            )
        ]
        self.banks = [
            bank("INR", "HDFC Bank", "verified", "4829"),
            bank("AED", "Emirates NBD", "pending", "6014"),
            bank("INR", "Axis Bank", "retired", "3020"),
        ]

    def route(self, r):
        req = r.request
        if not req.url.startswith(ORIGIN + "/"):
            return r.abort()
        url = urlsplit(req.url)
        if not url.path.startswith("/api/"):
            return r.continue_()
        path = url.path.removeprefix("/api/v1")
        verb = req.method
        if verb != "GET":
            self.calls.append((verb, path, req.post_data_json))
        if self.fail == (verb, path):
            return r.fulfill(status=503, json={"detail": "Offline"})
        if path == "/me" and verb == "GET":
            return r.fulfill(
                json={
                    "userId": "12345678",
                    "businessId": "company",
                    "userType": "seller",
                    "role": "owner",
                    "primary": {"fullName": self.name},
                    "business": {"legalName": self.firm, "tradePosition": self.position, "country": "IN"},
                    "email": "maya@kaveri.example",
                    "companyCode": "IN-00000111",
                    "businessName": self.firm,
                    "displayCurrency": self.currency,
                    "status": self.status,
                    "verification": {"status": self.status, "missing": [], "mandatoryTotal": 3},
                }
            )
        if path == "/wallet":
            return r.fulfill(json={"balance": 185, "prices": [], "freeRfqs": None})
        if path == "/public/fx/rates":
            return r.fulfill(
                json={"rates": {"USD": 1, "AED": 3.67, "INR": 83.5} if self.fx else {}, "asOf": "2026-12-18"}
            )
        if path == "/auth/security":
            return r.fulfill(
                json={
                    "devices": self.devices,
                    "device": self.devices[0],
                    "maxDevices": 5,
                    "recent": self.recent,
                    "idleTimeoutMinutes": 30,
                    "maxSessionDays": 14,
                }
            )
        if path == "/me/bank-accounts":
            if verb == "GET":
                return r.fulfill(json={"items": self.banks})
            data = req.post_data_json
            for item in self.banks:
                if item["currency"] == data["currency"] and item["status"] in ("verified", "pending"):
                    item["status"] = "retired"
            new = bank(data["currency"], data["bankName"], "pending", data["accountNumber"][-4:])
            self.banks.insert(0, new)
            return r.fulfill(status=201, json=new)
        if path == "/me" and verb == "PATCH":
            self.currency = req.post_data_json["displayCurrency"]
            return r.fulfill(json={"ok": True})
        if path == "/auth/change-password":
            self.devices = self.devices[:1]
            return r.fulfill(json={"ok": True})
        if path.startswith("/auth/sessions/") and verb == "DELETE":
            self.devices = [d for d in self.devices if d["id"] != path.split("/")[-1]]
            return r.fulfill(status=204)
        if path in ["/auth/logout", "/auth/logout-all"]:
            return r.fulfill(json={"ok": True})
        if path == "/me" and verb == "DELETE":
            return r.fulfill(status=204)
        return r.fulfill(status=404, json={"detail": "Not part of Settings"})


def setup(browser, w=1440, h=900, motion="reduce"):
    ctx = browser.new_context(
        viewport={"width": w, "height": h}, reduced_motion=motion, service_workers="block"
    )
    f = Fixture()
    ctx.add_cookies([{"name": "cor1x_session", "value": "isolated", "url": ORIGIN}])
    ctx.route("**/*", f.route)
    p = ctx.new_page()
    p.set_default_timeout(6500)
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))
    return ctx, p, f, errors


def visit(p, anchor="overview"):
    p.goto(ORIGIN + "/dashboard/settings#" + anchor)
    p.locator(".trader-settings").wait_for()
    p.evaluate("document.fonts.ready")
    p.wait_for_timeout(140)


def go(p, state):
    p.evaluate("key=>location.hash=key", state)
    p.locator("#view." + state).wait_for(state="attached")
    p.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")


def click(p, label):
    (p.locator("dialog[open]") if p.locator("dialog[open]").count() else p).get_by_role(
        "button", name=label, exact=True
    ).first.click()


CHECK = """()=>{
 const current=document.querySelector('dialog[open]')||document.querySelector('.trader-settings');
 const v=document.querySelector('#view').getBoundingClientRect(),bad=[];
 const sel='button,a,input,.labels,.tile,.rowHead,.sheet,.sheetBody,.sheetFoot,.settingForm,.tag,.fact,.devices,.pager,.logItems,.mini,.selector,.menuBlock,.deviceBlock,.logs,.bankGrid,.closeGrid,.themes,.values,.overviewGrid,.securityGrid,.preferencesGrid,.topline,#heading,.holdArea,.primary-nav,.accountData,.heroCopy,.sample,.bankLabel,.cap,.detailField';
 if(document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth||scrollY||scrollX)bad.push('page scroll');
 for(const el of [current,...current.querySelectorAll(sel)]){
  const r=el.getBoundingClientRect();
  if(!r.height||!r.width||getComputedStyle(el).visibility==='hidden')continue;
  const id=el.className||el.tagName;
  const dx=el.scrollWidth-el.clientWidth,dy=el.scrollHeight-el.clientHeight;
  if(r.left< -1||r.top< -1||r.right>innerWidth+1||r.bottom>innerHeight+1)bad.push([id,'outside']);
  if(!current.open&&el.closest('#view')&&(r.bottom>v.bottom+2||r.top<v.top-2))bad.push([id,'overlap']);
  if((dx>2||dy>2)&&!el.matches('.accountNote,.alerts,.mini,input,.portal,.trader-settings,.wordmark'))bad.push([id,dx,dy]);
  if(el.matches('button,a,input')&&!el.disabled){
    const target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    if(target&&!el.contains(target))bad.push([id,'covered',target.className]);
  }
 }
 return bad
}"""


def layouts(browser):
    ctx, p, _f, errors = setup(browser)
    visit(p)
    failures = []
    count = 0
    for dark in [False, True]:
        if dark:
            p.locator(".theme:visible").first.click()
            p.locator(".trader-settings[data-mode=dark]").wait_for()
        for w, h in SIZES:
            p.set_viewport_size({"width": w, "height": h})
            for key in PAGES:
                go(p, key)
                bad = p.evaluate(CHECK)
                count += 1
                if bad:
                    failures.append((w, h, key, bad))
                    print(failures[-1], flush=True)
    ctx.close()
    print("Layouts", count, "issues", len(failures), "errors", errors, flush=True)
    assert not errors and not failures


def journey(b, w, h, dark=False):
    ctx, p, f, errors = setup(b, w, h)
    if dark:
        p.add_init_script("localStorage.setItem('cor1x:trader-theme','dark')")
    visit(p)

    def check(stage):
        p.wait_for_timeout(75)
        bad = p.evaluate(CHECK)
        if bad:
            print(w, h, stage, bad, flush=True)
        assert not bad, stage

    def close():
        p.locator("dialog[open] [aria-label=Close]").click()

    def fill(label, value):
        p.get_by_label(label, exact=True).fill(value)

    def post(method, path):
        assert f.calls[-1][:2] == (method, path)

    click(p, "Review devices")
    click(p, "Next devices")
    p.locator(".device").first.click()
    check("device details")
    click(p, "Sign out")
    check("sign out")
    click(p, "Sign out")
    expect(p.locator(".deviceBlock em")).to_have_text("4 / 5")
    post("DELETE", "/auth/sessions/2")
    click(p, "Next sign-ins")
    check("event page")
    p.locator(".event").first.click()
    check("event")
    click(p, "Change password")
    check("password")
    fill("Current password", "test-current")
    fill("New password", "test-changed")
    fill("Confirm password", "mismatch")
    click(p, "Update password")
    expect(p.locator(".errorText")).to_contain_text("match")
    check("mismatch")
    assert len(f.calls) == 1
    fill("Confirm password", "test-changed")
    f.fail = ("POST", "/auth/change-password")
    click(p, "Update password")
    expect(p.locator(".errorText")).to_be_visible()
    f.fail = None
    click(p, "Update password")
    expect(p.locator(".deviceBlock em")).to_have_text("1 / 5")
    post("POST", "/auth/change-password")
    assert set(f.calls[-1][2]) == {"currentPassword", "newPassword"}
    go(p, "banks")
    p.locator("button.INR").click()
    check("bank detail")
    click(p, "Replace account")
    check("replace")
    fill("Bank name", "Example Bank")
    fill("IFSC", "NO")
    click(p, "Continue")
    expect(p.locator(".errorText")).to_contain_text("IFSC")
    check("invalid routing")
    fill("IFSC", "HDFC0001234")
    click(p, "Continue")
    fill("Account number", "00123456789")
    fill("Account holder", "Kaveri Foods")
    check("bank inputs")
    click(p, "Review account")
    check("bank review")
    expect(p.locator("dialog")).not_to_contain_text("00123456789")
    expect(p.locator("dialog")).to_contain_text("4829")
    f.fail = ("POST", "/me/bank-accounts")
    click(p, "Replace account")
    expect(p.locator(".errorText")).to_be_visible()
    check("bank failure")
    f.fail = None
    click(p, "Replace account")
    expect(p.locator("button.INR")).to_contain_text("6789")
    post("POST", "/me/bank-accounts")
    assert f.calls[-1][2] == {
        "currency": "INR",
        "country": "IN",
        "bankName": "Example Bank",
        "routingCode": "HDFC0001234",
        "accountNumber": "00123456789",
        "holderName": "Kaveri Foods",
    }
    click(p, "History")
    click(p, "Next account")
    expect(p.locator("dialog")).to_contain_text("Replaced")
    check("history")
    close()
    p.locator("button.USD").click()
    click(p, "UAE")
    fill("Bank name", "Example UAE")
    fill("SWIFT / BIC", "EBILAEAD")
    click(p, "Continue")
    fill("Account number or IBAN", "AE0012345689")
    fill("Account holder", "Kaveri Foods")
    click(p, "Review account")
    click(p, "Add account")
    expect(p.locator("button.USD")).to_contain_text("5689")
    check("three accounts")
    go(p, "overview")
    check("overview after linking")
    go(p, "preferences")
    p.locator(".choice[aria-pressed=false]").click()
    expect(p.locator(".trader-settings")).to_have_attribute("data-mode", "light" if dark else "dark")
    f.fail = ("PATCH", "/me")
    p.locator(".selector button").nth(1).click()
    expect(p.locator(".selector button").first).to_have_attribute("aria-pressed", "true")
    post("PATCH", "/me")
    f.fail = None
    p.locator(".selector button").nth(1).click()
    expect(p.locator(".sample strong")).to_contain_text("3,670")
    expect(p.locator(".selector button").nth(1)).to_be_enabled()
    assert f.calls[-1][2] == {"displayCurrency": "AED"}
    go(p, "closure")
    hold = p.locator(".hold")

    def press(t):
        hold.hover()
        p.mouse.down()
        p.wait_for_timeout(t)
        p.mouse.up()

    before = len(f.calls)
    press(350)
    hold.focus()
    p.keyboard.down("Space")
    p.keyboard.press("Escape")
    p.wait_for_timeout(1270)
    p.keyboard.up("Space")
    assert len(f.calls) == before
    f.fail = ("DELETE", "/me")
    press(1350)
    post("DELETE", "/me")
    expect(p.locator(".errorText")).to_be_visible()
    check("closure failed")
    click(p, "Keep account")
    expect(p.locator(".overviewGrid")).to_be_visible()
    assert not errors, errors
    ctx.close()
    print("Settings actions passed", w, h, flush=True)


def buyer_preferences(b):
    ctx, p, f, errors = setup(b)
    f.position = "buyer"
    f.fx = False
    visit(p, "currency")
    expect(p.get_by_role("navigation", name="Buyer navigation")).to_be_visible()
    expect(p.locator(".sample")).to_contain_text("Rate unavailable")
    expect(p.locator(".sample strong")).to_have_text("—")
    p.locator(".nightChoice").click()
    expect(p.locator(".trader-settings")).to_have_attribute("data-mode", "dark")
    p.reload()
    expect(p.locator(".trader-settings")).to_have_attribute("data-mode", "dark")
    assert not f.calls, f.calls
    p.locator(".selector button").nth(2).click()
    expect(p.locator(".sample strong")).to_have_text("$1,000")
    assert f.calls == [("PATCH", "/me", {"displayCurrency": "USD"})]
    assert not errors, errors
    ctx.close()
    print("Buyer navigation, missing rates and saved appearance passed", flush=True)


def other_states(b):
    ctx, p, f, errors = setup(b, 320, 568)
    f.status = "pending"
    f.banks = []
    visit(p, "bank-accounts")
    p.locator(".newBank").first.click()
    expect(p.locator("dialog")).to_contain_text("Verify your business")
    expect(p.get_by_role("link", name="View business profile")).to_have_attribute(
        "href", "/dashboard/business"
    )
    click(p, "Close")
    assert not f.calls
    f.status = "verified"
    f.banks = [bank("INR", "Test bank", "rejected", "1122")]
    p.reload()
    p.locator(".INR").click()
    expect(p.locator("dialog")).to_contain_text("does not match")
    click(p, "Correct details")
    click(p, "Close")
    f.fail = ("GET", "/me/bank-accounts")
    p.reload()
    expect(p.get_by_text("Try again")).to_be_visible()
    f.fail = None
    click(p, "Try again")
    expect(p.locator(".INR")).to_contain_text("Rejected")
    go(p, "security")
    p.evaluate("location.hash='password'")
    p.locator("#changePassword").wait_for()
    click(p, "Close")
    p.locator(".exitBar button").click()
    click(p, "Sign out")
    p.wait_for_url("**/login")
    assert f.calls[-1][:2] == ("POST", "/auth/logout-all")
    assert not errors, errors
    ctx.close()
    for anchor in ("session", "delete-account"):
        ctx, p, f, errors = setup(b)
        visit(p, anchor)
        if anchor == "session":
            p.locator(".device").first.click()
            click(p, "Sign out")
            click(p, "Sign out")
            p.wait_for_url("**/login")
            assert f.calls[-1][:2] == ("POST", "/auth/logout")
        else:
            p.locator(".hold").focus()
            p.keyboard.down("Enter")
            p.wait_for_url(ORIGIN + "/")
            p.keyboard.up("Enter")
            assert f.calls == [("DELETE", "/me", None)]
        assert not errors, errors
        ctx.close()
    print("Gating, rejection, retry, deep links, logout scopes and closure passed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox"])
        buyer_preferences(b)
        layouts(b)
        for i, (w, h) in enumerate([(390, 844), (1440, 900), (320, 568), (568, 320), (1024, 600)]):
            journey(b, w, h, bool(i % 2))
        other_states(b)
        b.close()
