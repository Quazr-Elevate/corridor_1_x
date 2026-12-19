"""CX-203. Set LISTINGS_TEST_ORIGIN to a local production build.
The browser fixture intercepts the seller queue, trade APIs and every dispatch.
"""

from shutil import which
from urllib.parse import parse_qs, urlsplit

from listings import CHECK
from negotiations import Negotiations
from playwright.sync_api import expect, sync_playwright
from rfq_matches import ORIGIN, ROOT, SIZES, click, setup, stamp

URL = ROOT + "/r8/trade/samples"
BOUNDS = CHECK.replace(".my-listings", ".sample-home").replace(
    ".listing-body",
    ".samples,.sampleDesk,.panel,.pagehead,.pname,.options,.action,.row,.actions,.address,.dispatchIntro,.review,.form,.placeCard,.bottom,.track,.stop,.studio,.topPhoto,.requestQueue,.request,.queueRows,.route,.receipt,.q-sheet,.stub,.q-pager,.pair",
)


def sample(state="requested", id="s1"):
    steps = ["requested", "seller_dispatched", "at_hub", "reviewed"]
    step = steps.index(state) if state in steps else 2
    return {
        "id": id,
        "status": state,
        "hubAddress": "Bay 04, Sector 8, Kandla SEZ, Gandhidham, Gujarat 370230"
        if not step
        else None,
        "courierRef": "Blue Dart 7710 6428 319" if step else None,
        "forwardCourierRef": None,
        "verdict": "passed" if step == 3 else None,
        "reviewNote": "The sample matches our specifications." if step == 3 else None,
        "createdAt": stamp(-3500),
        "hops": [
            {"status": key, "at": stamp(-3500 + i * 900)}
            for i, key in enumerate(steps[: step + 1])
        ],
    }


class Samples(Negotiations):
    def __init__(self):
        super().__init__()
        self.samples = [
            sample(),
            dict(
                sample("reviewed", "s0"),
                verdict="failed",
                reviewNote="The grain size differed from the agreed grade.",
            ),
        ]
        self.lost = False

    def route(self, r):
        req = r.request
        u = urlsplit(req.url)
        if u.path.endswith("/seller-home/items") and "group=samples" in u.query:
            params = parse_qs(u.query)
            offset = int(params["offset"][0])
            limit = int(params["limit"][0])
            pending = [
                {
                    "id": "r" + str(8 + i),
                    "product": prod,
                    "dealCode": "CX-" + str(4821 + i),
                    "state": "negotiating",
                }
                for i, prod in enumerate(
                    [
                        "Basmati rice",
                        "Black pepper",
                        "Golden wheat",
                        "Red lentils",
                        "Raw sugar",
                    ]
                )
            ]
            if not self.samples or self.samples[0]["status"] != "requested":
                pending = pending[1:]
            return r.fulfill(
                json={"items": pending[offset : offset + limit], "total": len(pending)}
            )
        if not req.url.startswith(ORIGIN + "/api/v1/deals/CX-4821/samples"):
            return super().route(r)
        if req.method == "GET":
            if self.offline:
                return r.fulfill(status=503, json={"detail": "Unavailable"})
            return r.fulfill(json={"items": self.samples})
        self.writes.append((u.path, req.post_data_json))
        if self.failure:
            return r.fulfill(status=self.failure, json={"detail": "Request refused"})
        self.samples[0] = dict(
            sample("seller_dispatched"), courierRef=req.post_data_json["courierRef"]
        )
        if self.lost:
            return r.abort()
        return r.fulfill(json=self.samples[0])


def start(b, w=1440, h=900, theme="light", motion="reduce"):
    ctx, p, _, errors = setup(b, w, h, motion)
    f = Samples()
    ctx.route("**/*", f.route)
    ctx.add_init_script(f"localStorage.setItem('cor1x:trader-theme','{theme}')")
    p.goto(URL)
    p.locator(".action").wait_for()
    p.evaluate("document.fonts.ready")
    return ctx, p, f, errors


def hold(p):
    p.locator(".confirm .primary").focus()
    p.keyboard.down("Space")
    p.wait_for_timeout(1460)
    p.keyboard.up("Space")


def refresh(p):
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")


def enter(p):
    click(p, "Prepare dispatch")
    p.locator(".form input").fill("  DTDC   D1234567  ")
    click(p, "Review")


def journey(b, w, h, t):
    ctx, p, f, errors = start(b, w, h, t, "no-preference")
    expect(p.locator(".action")).to_contain_text("Kandla")
    mobile = w <= 900 or h <= 535
    if mobile:
        click(p, "Sample requests")
    click(p, "Next page")
    expect(p.locator(".request:visible").first).to_contain_text("Raw sugar")
    click(p, "Previous page")
    expect(p.locator(".request:visible").first).to_contain_text("Basmati")
    if mobile:
        click(p, "Close")
    click(p, "Full hub address")
    expect(p.locator("dialog")).to_contain_text("370230")
    click(p, "Close")
    click(p, "Prepare dispatch")
    field = p.locator(".form input")
    field.fill("a   b")
    expect(p.get_by_role("button", name="Review", exact=True)).to_be_disabled()
    field.fill("  DTDC   D1234567  ")
    click(p, "Review")
    click(p, "Edit")
    expect(field).to_have_value("  DTDC   D1234567  ")
    click(p, "Review")
    p.locator(".confirm .primary").click()
    assert not f.writes
    hold(p)
    expect(p.locator("dialog h2")).to_have_text("Dispatch recorded")
    click(p, "Done")
    expect(p.locator(".action")).to_contain_text("On the way")
    expect(p.locator(".action")).to_contain_text("DTDC D1234567")
    assert f.writes == [
        ("/api/v1/deals/CX-4821/samples/s1/dispatch", {"courierRef": "DTDC D1234567"})
    ], f.writes
    expect(p.locator(".sampleDesk .requestQueue .count")).to_have_text("4")
    expect(p.get_by_text("Kandla", exact=False)).to_have_count(0)
    for stage in ("at_hub", "split_sealed", "forwarded", "buyer_received", "reviewed"):
        f.samples[0] = dict(sample(stage), forwardCourierRef="private-leg")
        with p.expect_response("**/deals/CX-4821/samples"):
            refresh(p)
        expect(p.locator(".action")).to_contain_text(
            "Sample passed" if stage == "reviewed" else "At the hub"
        )
        assert "private-leg" not in p.locator(".samples").inner_text()
    if mobile:
        click(p, "Sample history")
    else:
        p.locator(".route .mini").click()
    click(p, "Older")
    expect(p.locator("dialog")).to_contain_text("Did not pass")
    click(p, "Details")
    expect(p.locator("dialog")).to_contain_text("grain size")
    click(p, "Back to history")
    click(p, "Close")
    assert not errors and len(f.writes) == 1, errors
    ctx.close()
    print(w, h, t, "dispatch, queue, privacy and history passed")


def boundaries(b):
    ctx, p, f, errors = start(b, 390, 844)
    f.offline = True
    refresh(p)
    expect(p.locator(".action")).to_contain_text("Refresh needed")
    f.offline = False
    click(p, "Retry")
    enter(p)
    f.chat["suspended"] = True
    refresh(p)
    expect(p.locator(".action")).to_contain_text("suspended")
    expect(p.locator(".confirm")).to_have_count(0)
    f.chat.update(suspended=False, canWrite=False)
    refresh(p)
    expect(p.locator(".action")).to_contain_text("Read only")
    f.chat.update(canWrite=True)
    f.samples[0]["hubAddress"] = (
        "Corridor One X sample desk — address to be confirmed by operations"
    )
    refresh(p)
    expect(p.locator(".action")).to_contain_text("address is unavailable")
    expect(p.get_by_role("button", name="Prepare dispatch")).to_have_count(0)
    f.samples[0]["hubAddress"] = None
    refresh(p)
    expect(p.locator(".action")).to_contain_text("address is unavailable")
    f.samples[0] = sample()
    refresh(p)
    enter(p)
    f.failure = 409
    f.samples[0] = sample("seller_dispatched")
    hold(p)
    expect(p.locator("dialog h2")).to_have_text("Check dispatch")
    click(p, "Done")
    expect(p.locator(".action")).to_contain_text("On the way")
    f.failure = 0
    f.samples[0] = sample()
    refresh(p)
    enter(p)
    f.lost = True
    hold(p)
    expect(p.locator("dialog h2")).to_have_text("Check dispatch")
    click(p, "Done")
    expect(p.locator(".action")).to_contain_text("On the way")
    assert len(f.writes) == 2
    f.chat["side"] = "buyer"
    refresh(p)
    expect(p.locator(".blank")).to_contain_text("unavailable")
    f.calls.clear()
    p.goto(ROOT + "/r7/trade/samples")
    p.wait_for_url(ROOT + "#match-r7")
    assert not f.calls and not errors, (f.calls, errors)
    ctx.close()
    print("Read-only, blocked, stale, lost response and unopened match checks passed")


def layouts(b):
    total = 0
    for theme in ("light", "dark"):
        ctx, p, f, errors = start(b, theme=theme)
        for label in [
            "Requested",
            "Requests",
            "Address",
            "Prepare",
            "Confirm",
            "Sent",
            "Hub",
            "Review",
            "History",
            "Empty",
        ]:
            p.set_viewport_size({"width": 390, "height": 844})
            if label == "Requests":
                click(p, "Sample requests")
            elif label == "Address":
                click(p, "Close")
                click(p, "Full hub address")
            elif label == "Prepare":
                click(p, "Close")
                click(p, "Prepare dispatch")
            elif label == "Confirm":
                p.locator(".form input").fill("W" * 100)
                click(p, "Review")
            elif label == "History":
                click(p, "Sample history")
            elif label in ("Sent", "Hub", "Review", "Empty"):
                if label == "Empty":
                    click(p, "Close")
                    f.samples.clear()
                else:
                    f.samples[0] = sample(
                        {
                            "Sent": "seller_dispatched",
                            "Hub": "at_hub",
                            "Review": "reviewed",
                        }[label]
                    )
                refresh(p)
                if label == "Empty":
                    p.locator(".blank").wait_for()
                else:
                    expect(p.locator(".action")).to_contain_text(
                        {
                            "Sent": "On the way",
                            "Hub": "At the hub",
                            "Review": "Sample passed",
                        }[label]
                    )
            for w, h in SIZES:
                p.set_viewport_size({"width": w, "height": h})
                p.evaluate(
                    "()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))"
                )
                issues = p.evaluate(BOUNDS)
                assert not issues, (theme, label, w, h, issues[:5])
                total += 1
        assert not errors and not f.writes, errors
        ctx.close()
    print(total, "sample layout checks passed")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=which("chromium"), args=["--no-sandbox"]
        )
        boundaries(browser)
        for size in [
            (1440, 900, "light"),
            (390, 844, "dark"),
            (1280, 720, "dark"),
            (320, 480, "light"),
        ]:
            journey(browser, *size)
        layouts(browser)
        browser.close()
