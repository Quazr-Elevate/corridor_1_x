"""CX-212. Run against a local Next build with LISTINGS_TEST_ORIGIN set. No live API calls."""
import os
from shutil import which
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from listings import Fixture, ORIGIN, SIZES
from rfq_matches import stamp


class Buyer(Fixture):
    def __init__(self):
        super().__init__()
        self.mode = "normal"
        self.unexpected = []
        products = [("Basmati rice", "Rice"), ("Raw sugar", "Sugar"), ("Red lentils", "Pulses"),
                    ("Milling wheat", "Wheat"), ("Black pepper", "Spices"), ("Chickpeas", "Pulses"),
                    ("Long grain rice", "Rice"), ("Cane sugar", "Sugar"), ("Black cardamom", "Spices")]
        self.rows = [dict(id=str(i), dealCode=f"CX-{i}", category=category, productName=name, quantity="90",
                          unit="MT", destinationPort="Jebel Ali", tracking="quoted", status="matched",
                          expiresAt=stamp(240), incoterms=["CIF"]) for i, (name, category) in enumerate(products)]

    def route(self, route):
        req = route.request
        url = urlsplit(req.url)
        if not req.url.startswith(ORIGIN + "/api/"):
            return super().route(route)
        path = url.path.removeprefix("/api/v1")
        if req.method != "GET":
            self.unexpected.append(path)
            return route.abort()
        if path == "/me" and self.mode == "single":
            return route.fulfill(json=dict(userId="789", businessId="single", role="owner",
                                           businessName="Buyer", primary={"fullName": "Maya Patel"},
                                           business={"tradePosition": "buyer"}, userType="buyer", status="verified",
                                           verification=dict(status="verified", missing=[], mandatoryTotal=3)))
        if path == "/rfqs":
            if self.mode == "offline":
                return route.fulfill(status=503, json={})
            if self.mode == "empty":
                return route.fulfill(json=dict(total=0, items=[]))
            offset = int(parse_qs(url.query)["offset"][0])
            return route.fulfill(json=dict(total=len(self.rows), items=self.rows[offset:offset+5]))
        if path.endswith("/offers"):
            offers = [dict(id=str(i), sellerCode=f"IN-0000000{i}", status="published", unlocked=i != 2,
                           unlockCost=3 if i == 2 else 0, currency="USD" if i != 2 else None,
                           priceMinor=price, quantity="90.00", unit="MT", leadTimeDays=days, incoterm="CIF",
                           validUntil=stamp(-1 if i == 4 else 134 + i))
                      for i, (price, days) in enumerate([(82500, 14), (84200, 10), (None, 12), (85000, 16), (1, 2)])]
            return route.fulfill(json=dict(items=offers, total=len(offers)))
        if path.startswith("/deals/"):
            _, _, code, resource = path.split("/")
            i = int(code.split("-")[1])
            if resource == "timeline":
                if i == 0:
                    return route.fulfill(status=404, json={})
                if self.mode == "partial" and i == 3:
                    return route.fulfill(status=503, json={})
                stage = ["", "SHIPPED", "NEGOTIATING", "IN_PRODUCTION", "SHIPPED", "CLOSED",
                         "CLOSED", "ARRIVED", "SETTLED"][i]
                steps = [dict(status="CONTRACTED", reachedAt=stamp(-i*4400), state="done")]
                if stage == "NEGOTIATING":
                    steps = []
                steps.append(dict(status=stage, label=stage.replace("_", " ").capitalize(), state="current", reachedAt=stamp(-1440)))
                return route.fulfill(json=dict(status=stage, steps=steps, vessel="MV Horizon" if i == 1 else "MV Arcadia",
                                               eta=stamp(720), dealCode=code, nextStep="Review"))
            if resource == "counters":
                return route.fulfill(json=dict(items=[]))
            if resource == "samples":
                return route.fulfill(json=dict(items=[dict(status="buyer_received")]))
            if resource == "milestones":
                rows = [dict(sequence=1, amountMinor=1245000, currency="USD", status="open", dueAt=stamp(720)),
                        dict(sequence=2, amountMinor=98765400, currency="USD", status="paid", dueAt=stamp(-720))]
                return route.fulfill(json=dict(items=rows if i == 1 else []))
            if resource == "documents":
                return route.fulfill(json=dict(items=[
                    dict(kind="contract", status="effective", valueMinor=1000000*i, currency="USD" if i != 7 else "AED",
                         effectiveAt=stamp(-i*4400)),
                    dict(kind="loi", status="signed", valueMinor=98765400, currency="USD", effectiveAt=None)]))
        if path not in ("/wallet", "/me", "/public/fx/rates"):
            self.unexpected.append(path)
        return super().route(route)


BOUNDS = """() => {
 const issues = [];
 if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth)
   issues.push('page');
 for (const node of document.querySelectorAll('.buyer-home,.buyer-grid,.zone,.paper,.product,.choices,.rows,.foot,.graph,.route-foot,.entry,.metrics,.decision .buyer-heading,.voyage-link,.buyer-tabs,.primary-nav')) {
   if (!node.clientWidth || !node.clientHeight) continue;
   const b = node.getBoundingClientRect();
   if (b.top < -2 || b.bottom > innerHeight + 2 || b.left < -2 || b.right > innerWidth + 2 ||
      node.scrollHeight > node.clientHeight + 3 || node.scrollWidth > node.clientWidth + (node.matches('.entry')?9:3))
       issues.push([node.className,node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight]);
 }
 return issues;
}"""


def run():
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox", "--no-proxy-server"])
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce", service_workers="block")
        ctx.add_cookies([dict(name="cor1x_session", value="isolated", url=ORIGIN)])
        f = Buyer()
        ctx.route("**/*", f.route)
        p = ctx.new_page()
        p.set_default_timeout(10000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.goto(ORIGIN + "/dashboard/buying")
        expect(p.locator(".quote")).to_have_count(3)
        p.evaluate("document.fonts.ready")
        expect(p.locator(".foot b")).to_contain_text("74,250")
        expect(p.locator(".metrics strong").first).to_contain_text("270,000")
        expect(p.locator(".metrics strong").last).to_contain_text("12,450")
        expect(p.locator(".portal a")).to_have_attribute("target", "_blank")
        expect(p.locator(".pile")).to_contain_text("Review sample")
        p.locator(".quote").nth(1).click()
        expect(p.locator(".foot b")).to_contain_text("75,780")
        expect(p.locator(".foot a")).to_have_attribute("href", "/dashboard/requests/0#offer-1")
        p.locator(".quote").last.click()
        expect(p.locator(".foot b")).to_have_text("3 credits")
        p.get_by_label("Next offer page").click()
        expect(p.locator(".quote")).to_have_count(1)
        p.get_by_label("Previous offer page").click()
        p.locator(".money-chip").click()
        expect(p.locator(".metrics strong").first).to_contain_text("70,000")
        p.locator(".money-chip").click()
        p.locator(".graph .buyer-tabs button").last.click()
        p.locator(".bars button").nth(2).click()
        p.locator(".graph .buyer-tabs button").first.click()
        p.get_by_label("Next shipment").click()
        expect(p.locator(".film")).to_contain_text("Arcadia")
        p.get_by_label("Previous shipment").click()
        p.get_by_label("Next queue page").click()
        p.get_by_label("Previous queue page").click()
        p.locator(".primary-nav button").click()
        expect(p.locator("dialog[open]")).to_contain_text("Active trades")
        p.keyboard.press("Escape")
        issues = []
        checks = 0
        for theme in ["light", "dark"]:
            if theme == "dark":
                p.locator(".identity .theme").click()
            for w, h in SIZES:
                p.set_viewport_size(dict(width=w, height=h))
                p.wait_for_timeout(40)
                tabs = p.locator(".buyer-grid>.buyer-tabs button")
                for index in ([0, 2, 1] if tabs.first.is_visible() else [1]):
                    if tabs.first.is_visible():
                        tabs.nth(index).evaluate("el=>el.click()")
                        p.wait_for_timeout(24)
                    found = p.evaluate(BOUNDS)
                    if found:
                        issues.append((w, h, index, found))
                    checks += 1
                    if os.environ.get("BUYER_SHOTS") and (w, h) in [(390, 844), (1440, 900), (320, 480), (550, 320), (1024, 600)]:
                        p.screenshot(path=f"{os.environ['BUYER_SHOTS']}/{theme}-{w}-{index}.png")
            p.set_viewport_size(dict(width=1440, height=900))
        print(f"{checks} layout checks, {len(issues)} issues", issues[:20])
        p.emulate_media(reduced_motion="no-preference")
        p.wait_for_function("document.querySelector('video')?.currentTime>0")
        p.set_viewport_size({"width": 390, "height": 844})
        p.wait_for_function("document.querySelector('video')?.paused")
        p.locator(".buyer-grid>.buyer-tabs button").last.click()
        p.wait_for_function("!document.querySelector('video')?.paused")
        p.set_viewport_size({"width": 1440, "height": 900})
        p.emulate_media(reduced_motion="reduce")
        p.wait_for_function("document.querySelector('video')?.paused")
        for mode, selector in [("partial", ".stale"), ("empty", ".empty"), ("offline", "button.primary")]:
            f.mode = mode
            p.reload()
            p.wait_for_selector(selector)
        f.mode = "normal"
        p.locator(".empty button").click()
        p.wait_for_selector(".quote")
        f.mode = "single"
        p.add_init_script("""window.homeLabels = [];
            new MutationObserver(() => {
                for (const el of document.querySelectorAll('[role=status]'))
                    if (el.textContent.includes('Loading')) window.homeLabels.push(el.textContent);
            }).observe(document, {childList:true, subtree:true, characterData:true})""")
        p.goto(ORIGIN + "/dashboard")
        p.wait_for_selector(".quote")
        expect(p.locator(".seller-label")).to_contain_text("Buying")
        expect(p).to_have_title("Buyer Home — Corridor One X")
        labels = p.evaluate("window.homeLabels")
        assert "Loading Home…" in labels and not any("Seller Home" in s for s in labels), labels
        expect(p.locator(".portal a")).to_have_count(0)
        p.set_viewport_size({"width": 320, "height": 480})
        p.get_by_label("Next offer page").click()
        expect(p.locator(".quote")).to_have_count(1)
        assert not p.evaluate(BOUNDS)
        assert not f.unexpected and not errors, (f.unexpected, errors)
        assert not issues, issues[:3]
        br.close()


if __name__ == "__main__":
    run()
