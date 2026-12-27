"""CX-202. Run with LISTINGS_TEST_ORIGIN pointing to a local production build.
Every API call, including chat and offer writes, stays inside this fixture.
"""

from shutil import which
from urllib.parse import urlsplit

from listings import CHECK
from playwright.sync_api import expect, sync_playwright
from quotations import Quotes
from rfq_matches import ORIGIN, ROOT, SIZES, click, setup, stamp

URL = ROOT + "/r8/trade"
BOUNDS = CHECK.replace(".my-listings", ".negotiation").replace(
    ".listing-body",
    ".ng,.desk,.market,.messages,.chat,.compare,.timeline,.events,.doc,.details,.metal,.actions,.pairs,.strip,.matrix,.product,.pagehead,.line,.titleline,.row,.pager,.chatbar,.q-sheet,.bubble span",
)


def counter(i, price, mine, status="relayed"):
    return {
        "id": "c" + str(i),
        "mine": mine,
        "status": status,
        "priceMinor": price * 100,
        "quantity": "90",
        "currency": "USD",
        "note": "Keep the same shipment window.",
        "decisionNote": None,
        "createdAt": stamp(i * 22 - 72),
    }


class Negotiations(Quotes):
    def __init__(self):
        super().__init__()
        self.saved = {
            "id": "q8",
            "rfqId": "r8",
            "priceMinor": 87500,
            "currency": "USD",
            "unit": "MT",
            "quantity": "90",
            "incoterm": "FOB",
            "portOfLoading": "Mundra",
            "leadTimeDays": 18,
            "paymentTerms": ["lc_sight"],
            "specs": [],
            "editable": False,
            "validUntil": stamp(14400)[:10],
            "updatedAt": stamp(-120),
            "notes": None,
        }
        self.chat = {
            "dealCode": "CX-4821",
            "dealStatus": "negotiating",
            "side": "seller",
            "canWrite": True,
            "counterpartyCode": "AE-00003194",
            "suspended": False,
            "messages": [
                {
                    "id": str(i),
                    "body": s,
                    "author": "you" if i % 2 else "counterparty",
                    "status": "delivered",
                    "createdAt": stamp(-70 + i * 9),
                    "senderCode": None,
                    "note": None,
                }
                for i, s in enumerate(
                    [
                        "Is 1121 Steam available?",
                        "Yes, we can supply 90 MT.",
                        "Please confirm the packaging.",
                        "We can ship in sealed 25 kg bags.",
                        "Can you keep the original loading date?",
                        "Yes, we can load at Mundra in 18 days.",
                        "We’ve revised our offer for the full 90 MT.",
                    ]
                )
            ],
        }
        self.rows = [
            counter(3, 850, False),
            counter(2, 865, True, "declined"),
            counter(1, 835, False, "declined"),
        ]
        self.offline = False

    def route(self, r):
        req = r.request
        if not req.url.startswith(ORIGIN + "/api/v1/deals/CX-4821/"):
            return super().route(r)
        path = urlsplit(req.url).path.split("CX-4821/")[-1]
        if req.method == "GET":
            if self.offline and path == "counters":
                return r.fulfill(status=503, json={"detail": "Unavailable"})
            if path == "chat":
                return r.fulfill(json=self.chat)
            if path == "counters":
                return r.fulfill(json={"items": self.rows})
            return super().route(r)
        body = req.post_data_json
        self.writes.append((path, body))
        if self.failure:
            return r.fulfill(status=self.failure, json={"detail": "Request refused"})
        if path == "chat":
            msg = {
                **self.chat["messages"][1],
                "body": body["body"],
                "status": "held",
                "createdAt": stamp(0),
                "id": "new",
            }
            self.chat["messages"].append(msg)
            return r.fulfill(json=msg, status=201)
        if path == "counters":
            row = {**counter(4, 860, True, "pending_desk"), **body}
            self.rows.insert(0, row)
            return r.fulfill(json=row, status=201)
        row = next(x for x in self.rows if path == f"counters/{x['id']}/answer")
        row["status"] = "accepted" if body["accept"] else "declined"
        return r.fulfill(json=row)


def start(b, w=1440, h=900, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(b, w, h, motion)
    f = Negotiations()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL)
    p.locator(".compare").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def fit(p, label):
    p.evaluate(
        "()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))"
    )
    issues = p.evaluate(BOUNDS)
    assert not issues, (label, p.viewport_size, issues[:5])


def layouts(b):
    total = 0
    for theme in ("light", "dark"):
        ctx, p, f, errors = start(b, theme=theme)
        for label in ("Offer", "History", "Messages", "Counter", "Review"):
            if label == "Messages":
                p.set_viewport_size({"width": 390, "height": 844})
                p.locator(".openChat").wait_for()
            if label == "Counter":
                click(p, "Close")
                click(p, "Offer")
            if label == "Review":
                p.locator("dialog input").last.fill("W" * 500)
            click(p, label)
            for w, h in SIZES:
                p.set_viewport_size({"width": w, "height": h})
                fit(p, theme + " " + label)
                total += 1
        assert not f.writes and not errors, errors
        ctx.close()
    print(total, "negotiation layouts passed")


def hold(p):
    button = p.locator("dialog .commit")
    button.focus()
    p.keyboard.down("Space")
    p.wait_for_timeout(1450)
    p.keyboard.up("Space")


def delayed_frame(b):
    """A full keyboard hold must work even when the renderer skips frames."""
    ctx, p, f, errors = start(b, 390, 844, "dark")
    click(p, "Accept")
    button = p.locator("dialog .commit")
    button.focus()
    p.clock.install()
    p.keyboard.down("Space")
    p.clock.fast_forward(200)
    p.keyboard.up("Space")
    p.clock.fast_forward(1400)
    assert not f.writes
    p.keyboard.down("Space")
    # The clock runs each pending timer and frame only once across the jump.
    p.clock.fast_forward(1250)
    p.keyboard.up("Space")
    expect(p.locator("dialog h2")).to_have_text("Offer accepted")
    assert f.writes == [("counters/c3/answer", {"accept": True})]
    assert not errors, errors
    ctx.close()


def journey(b, w, h, theme):
    ctx, p, f, errors = start(b, w, h, theme, "no-preference")
    mobile = w <= 900 or h <= 535
    p.locator(".pin").first.click()
    expect(p.locator(".metal .amount")).to_contain_text("875")
    expect(p.locator(".diff")).to_contain_text("2,250")
    if mobile:
        click(p, "Messages")
    for _ in f.chat["messages"]:
        if p.get_by_role("button", name="Older messages").is_disabled():
            break
        click(p, "Older messages")
    expect(p.locator(".messages")).to_contain_text("1121")
    for _ in f.chat["messages"]:
        if p.get_by_role("button", name="Newer messages").is_disabled():
            break
        click(p, "Newer messages")
    expect(p.locator(".messages")).to_contain_text("revised our offer")
    text = p.get_by_label("Message", exact=True)
    text.fill("  New terms  ")
    click(p, "Send message")
    expect(p.locator(".messages")).to_contain_text("Desk review")
    assert f.writes == [("chat", {"body": "New terms"})]
    expect(text).to_have_value("")
    f.failure = 400
    text.fill("Unsent")
    text.press("Control+Enter")
    expect(p.locator("dialog h2")).to_have_text("Message failed")
    click(p, "Done")
    expect(text).to_have_value("Unsent")
    text.fill("")
    f.failure = 0
    if mobile:
        click(p, "Close")
    click(p, "Counter")
    fields = p.locator("dialog input")
    fields.first.fill("0")
    expect(p.get_by_role("button", name="Review", exact=True)).to_be_disabled()
    fields.first.fill("860.25")
    fields.nth(1).fill("82.50")
    fields.last.fill("Original delivery window")
    click(p, "Close")
    click(p, "Resume")
    expect(fields.first).to_have_value("860.25")
    click(p, "Review")
    expect(p.locator("dialog")).to_contain_text("70,970.63")
    click(p, "Edit")
    click(p, "Review")
    p.locator("dialog .commit").click()
    assert len(f.writes) == 2
    hold(p)
    expect(p.locator("dialog h2")).to_have_text("Counter-offer sent")
    assert len(f.writes) == 3 and f.writes[-1] == (
        "counters",
        {"priceMinor": 86025, "quantity": "82.50", "note": "Original delivery window"},
    )
    click(p, "Done")
    expect(p.locator(".compare")).to_contain_text("Your move")
    click(p, "History")
    expect(p.locator(".events")).to_contain_text("With the desk")
    click(p, "Older offers")
    expect(p.locator(".doc")).to_contain_text("Your quotation")
    click(p, "Current offer")
    click(p, "Accept")
    hold(p)
    expect(p.locator("dialog h2")).to_have_text("Offer accepted")
    assert len(f.writes) == 4 and f.writes[-1] == (
        "counters/c3/answer",
        {"accept": True},
    )
    click(p, "Done")
    click(p, "Offer")
    click(p, "Trade menu")
    expect(p.get_by_role("link", name="Open trade tools")).to_have_attribute(
        "href", ROOT[len(ORIGIN) :] + "/r8/trade/tools"
    )
    assert not errors, errors
    ctx.close()
    print(w, h, theme, "journey passed")


def boundaries(b):
    ctx, p, f, errors = start(b, 320, 480, "dark")
    f.offline = True
    p.reload()
    expect(p.locator(".loading")).to_contain_text("Couldn’t refresh")
    f.offline = False
    click(p, "Try again")
    click(p, "Decline")
    f.failure = 409
    f.rows[0]["status"] = "superseded"
    click(p, "Confirm decline")
    expect(p.locator("dialog h2")).to_have_text("Check trade")
    click(p, "Done")
    expect(p.locator(".compare")).to_contain_text("Replaced")
    assert f.writes == [("counters/c3/answer", {"accept": False})]
    f.failure = 0
    f.rows[0].update(status="relayed", quantity=None)
    p.reload()
    expect(p.locator(".compare")).to_contain_text("Unspecified")
    expect(p.locator(".diff b")).to_have_text("—")
    click(p, "Decline")
    click(p, "Confirm decline")
    expect(p.locator("dialog h2")).to_have_text("Offer declined")
    click(p, "Done")
    f.rows = []
    f.chat["messages"][-1]["body"] = "M" * 2000
    p.reload()
    expect(p.locator(".pin")).to_have_count(1)
    click(p, "Messages")
    p.locator(".bubble").last.click()
    fit(p, "long message")
    click(p, "Next page")
    click(p, "Back to messages")
    click(p, "Close")
    click(p, "Counter")
    p.locator("dialog input").first.fill("1.234")
    expect(p.get_by_role("button", name="Review", exact=True)).to_be_disabled()
    click(p, "Discard")
    click(p, "Counter")
    click(p, "Review")
    f.rows = [counter(6, 855, False)]
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    expect(p.locator("dialog [role=alert]")).to_contain_text("Trade changed")
    expect(p.locator("dialog .commit")).to_be_disabled()
    click(p, "Close")
    for can, suspended in ((False, False), (True, True)):
        f.chat.update(canWrite=can, suspended=suspended)
        p.reload()
        expect(p.locator(".compare")).to_contain_text(
            "Suspended" if suspended else "Read only"
        )
        expect(p.locator(".compare button.commit")).to_have_count(0)
        click(p, "Messages")
        expect(p.locator(".sendbox")).to_have_count(0)
        if suspended:
            expect(p.locator(".frozen")).to_contain_text("Contact support")
        click(p, "Close")
    f.chat["side"] = "buyer"
    p.reload()
    expect(p.locator(".loading")).to_contain_text("unavailable")
    f.calls.clear()
    p.goto(ROOT + "/r7/trade")
    p.wait_for_url(ROOT + "#match-r7")
    assert not f.calls and len(f.writes) == 2 and not errors, (
        f.calls,
        f.writes,
        errors,
    )
    ctx.close()
    print(
        "Access, stale offers, read-only, lost responses, no quantity and long text passed"
    )


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=which("chromium"), args=["--no-sandbox"]
        )
        delayed_frame(browser)
        boundaries(browser)
        for width, height, mode in [
            (1440, 900, "light"),
            (390, 844, "dark"),
            (1280, 720, "dark"),
            (375, 667, "light"),
        ]:
            journey(browser, width, height, mode)
        layouts(browser)
        browser.close()
