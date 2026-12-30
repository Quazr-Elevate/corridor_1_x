"""CX-217 · Exercise the admin pages against a local production build with synthetic data."""

from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import os
from shutil import which
from datetime import date, timedelta, datetime, timezone
from playwright.sync_api import sync_playwright, expect
from admin_workspace import STAFF, NAMES, fixture, button

ORIGIN = os.getenv("ORIGIN", "http://127.0.0.1:3177")
OUT = os.getenv("SCREENSHOTS")
ROLES = ["super_admin", "reviewer", "trade_desk", "desk_manager", "finance", "finance_manager", "logistics"]
ALL = STAFF + [
    "trade.configure",
    "credits.manage",
    "security.view",
    "security.acknowledge",
    "catalog.manage",
    "finance.view",
    "bank_accounts.verify",
    "statements.work",
    "alerts.acknowledge",
    "users.edit",
    "samples.handle",
    "templates.approve",
    "deals.settle",
    "calendar.manage",
    "accounts.security",
]
STAFF_NAMES = ["Aria Mehta", "Ravi Nair", "Dev Shah", "Anika Rao", "Sara Ali", "Hani Omar", "Alan Roy"]
ROUTES = [
    "",
    "verify",
    "listings",
    "rfqs",
    "execution",
    "finance",
    "users",
    "users/4812",
    "kyb-types",
    "listing-templates",
    "admins",
    "credits",
    "trade-controls",
]
products = [
    "Basmati rice 1121",
    "Green cardamom",
    "Black pepper",
    "Turmeric fingers",
    "Kabuli chickpeas",
    "Red lentils",
    "Cumin seeds",
    "Yellow millet",
    "Coriander seeds",
    "Cashews W320",
]


def batch(rows):
    rows = list(rows)
    return {"items": rows, "total": len(rows)}


def setup(browser):
    page = browser.new_page(viewport={"width": 1366, "height": 820}, service_workers="block")
    page.set_default_timeout(18000)
    calls, errors = [], []
    state = dict(role="super_admin", permissions=ALL)
    people = [fixture(i, n) for i, n in enumerate(NAMES)]
    now = datetime.now(timezone.utc).isoformat()
    staff = [
        dict(
            id=str(i),
            email="staff" + str(i) + "@example.test",
            role=role,
            fullName=STAFF_NAMES[i],
            status="active",
            createdBy="Staff",
            lastLoginAt=now,
            lockState="support" if i == 1 else "none",
            mustChangePassword=i == 1,
        )
        for i, role in enumerate(ROLES)
    ]
    accounts = [
        dict(
            userId=str(4812 + 3 * i),
            businessName=NAMES[i % len(NAMES)],
            status=["pending_verification", "verified", "draft", "rejected"][i % 4],
            email=f"owner{i}@example.test",
            emailVerified=True,
            createdAt=now,
            fullName="Example owner",
            companyCode="IN-10498211" if i == 1 else None,
            lastReview=None,
        )
        for i in range(29)
    ]
    listings = [
        dict(
            id=f"l{i}",
            seller=dict(legalName=NAMES[i], verified=True, companyCode=f"IN-1034821{i}"),
            name=n,
            category=["Rice", "Spices", "Pulses"][i % 3],
            status="under_review",
            reviewKind="new",
            waitingSince=now,
        )
        for i, n in enumerate(products)
    ]
    price = [
        dict(action=t, credits=i + 1, isPlaceholder=True)
        for i, t in enumerate(["RFQ_POST", "OFFER_UNLOCK", "RFQ_VIEW", "LISTING_BOOST", "AI_QUERY", "SAMPLE_FEE"])
    ]
    cfg = dict(
        totalUsers=326,
        totalBusinesses=303,
        draftBusinesses=58,
        pendingVerificationBusinesses=8,
        verifiedBusinesses=212,
        rejectedBusinesses=25,
        totalProducts=146,
        recentSignups24H=16,
        stuckSignups=4,
        pendingDocs=6,
        totalListings=146,
        listingsToReview=10,
        totalDeskRequests=21,
        deskRequestsWaiting=10,
    )
    routes = {
        "dashboard/stats": cfg,
        "dashboard/stuck": batch([]),
        "docs/pending": batch([]),
        "dashboard/timeline": [
            dict(date=str(date.today() - timedelta(days=29 - i)), count=[7, 12, 9, 13, 5, 11, 16][(i - 2) % 7])
            for i in range(30)
        ],
        "verify/queue": batch(people),
        "listings": batch(listings),
        "admins": batch(staff),
        "rfqs": batch(
            dict(
                id=f"r{i}",
                productName=n,
                buyerCode=f"AE-1034821{i}",
                dealCode=f"DL-8124861{i}",
                category="Rice",
                unit="MT",
                quantity="25",
                deliveryCountry="UAE",
                status=["submitted", "held", "submitted"][i % 3],
                submittedAt=now,
                proposed=i % 5 + 1,
                confirmed=0,
            )
            for i, n in enumerate(products)
        ),
        "escrow-releases": batch([]),
        "statement-lines/unmatched": batch([]),
        "counters/pending": batch([]),
        "samples": batch([]),
        "statement-maps": batch([]),
        "rfqs/r0/quotes": batch([]),
        "finance/overview": dict(
            unmatchedLines=6,
            payoutsToApprove=4,
            payoutsToRecord=2,
            documentReleases=2,
            escrowReleases=3,
            openAlerts=4,
            payoutsDue=[],
            toSettle=[],
        ),
        "kyb/countries": batch(
            [
                dict(
                    code="IN",
                    name="India",
                    flag="🇮🇳",
                    active=True,
                    defaultCurrency="INR",
                    requiredDocuments=2,
                    documents=3,
                    businesses=87,
                )
            ]
        ),
        "kyb/document-types": batch(
            dict(
                id=str(i),
                country="IN",
                code=str(i),
                inputKind="value",
                name=n,
                needsValue=True,
                needsFile=False,
                active=True,
                isMandatory=i < 2,
                sortOrder=i,
            )
            for i, n in enumerate(["Tax registration", "Trade licence", "Bank letter"])
        ),
        "listing-templates/spec-parameters": batch(
            dict(
                id=str(i),
                name=n,
                category="Rice",
                active=True,
                isRequired=i < 2,
                code=n.upper().replace(" ", "_"),
                valueType="number",
                defaultOperator="MAX",
                unit="%",
            )
            for i, n in enumerate(["Moisture", "Broken grains", "Foreign matter"])
        ),
        "listing-templates/certificate-types": batch(
            [dict(id="cert", code="ORIGIN", category="Rice", name="Origin", active=True, isRequired=False)]
        ),
        "listing-templates/category-requirements/Rice": {"certificateTypeIds": ["cert"]},
        "credits/prices": batch(price),
        "credits/plans": batch(
            [
                dict(
                    code="basic",
                    name="Starter",
                    kind="plan",
                    credits=25,
                    priceMinor=2500,
                    periodDays=30,
                    currency="USD",
                    active=True,
                    isPlaceholder=True,
                )
            ]
        ),
        "trade-settings": batch(
            dict(key=n, value=str(i + 2), isPlaceholder=True)
            for i, n in enumerate(["margin_floor_pct", "fx_buffer_pct", "match_threshold"])
        ),
        "held-countries": batch([]),
        "kyb/countries/IN/rules": batch([]),
        "kyb/countries/IN/links": dict(quotaDocumentTypeId=None, groupDocumentTypeId=None),
        "retention-runs": batch([]),
        "security-alerts": batch([]),
        "obligations": batch([]),
    }

    def handle(route):
        r = route.request
        if not r.url.startswith(ORIGIN + "/"):
            return route.abort()
        u = urlsplit(r.url)
        if not u.path.startswith("/api/"):
            return route.continue_()
        key = u.path.removeprefix("/api/v1/admin/")
        calls.append((r.method, key, r.post_data))
        args = {k: v[0] for k, v in parse_qs(u.query).items()}
        if key == "verify/queue" and state.get("empty"):
            return route.fulfill(json=batch([]))
        if key == "rfqs/r0":
            rfq = dict(routes["rfqs"]["items"][0], specs=[], incoterms=["FOB"], paymentTerms=None,
                       certificates=[], expiresAt=None, deliveryFrom=None, deliveryTo=None)
            return route.fulfill(json=dict(rfq=rfq, kind="open", matches=[], status="submitted", leakFlags=[],
                                           targetPriceMin=None, targetPriceMax=None))
        if key == "counters/pending" and sum(k == key for _, k, _ in calls) == 1:
            return route.fulfill(status=503, json={"detail": "Retry later."})
        if key == "deals/DL-00000001/timeline":
            return route.fulfill(status=404, json={"detail": "Deal not found."})
        if key == "deals/DL-00000002/timeline":
            if sum(k == key for _, k, _ in calls) == 1:
                return route.fulfill(status=503, json={"detail": "Retry later."})
            return route.fulfill(json=dict(dealCode="DL-00000002", status="CANCELLED", nextStep="Cancelled.",
                                           vessel=None, eta=None, blNumbers={}, steps=[]))
        if key == "deals/DL-00000002/production":
            return route.fulfill(status=409, json={"detail": "This deal has no purchase contract in effect."})
        if key == "deals/DL-00000002/acceptance":
            return route.fulfill(json={"status": "CANCELLED"})
        if key == "deals/DL-00000002/inspections":
            return route.fulfill(status=403, json={"detail": "Forbidden"})
        if key == "me":
            return route.fulfill(json={**staff[0], **state})
        if key == "users":
            rows = [
                x
                for x in accounts
                if args.get("status", x["status"]) == x["status"] and args.get("q", "").lower() in str(x).lower()
            ]
            off, limit = int(args.get("offset", 0)), int(args.get("limit", 50))
            return route.fulfill(json=dict(items=rows[off : off + limit], total=len(rows)))
        if key.startswith("users/") and key.endswith("/open"):
            assert len(r.post_data_json["reason"]) >= 5
            return route.fulfill(
                json=dict(
                    people[0],
                    role="trader",
                    updatedAt=now,
                    productCount=0,
                    reviewHistory=[],
                    sameNameAs=[],
                    relatedTo=[],
                    businessProfile={"legalName": NAMES[0]},
                    profile={},
                    missingMandatoryFields=[],
                    mandatoryTotal=5,
                    mandatoryApproved=5,
                    unopenedDocIds=[],
                    verificationRejectedItems=[],
                    emailVerified=True,
                    verificationSubmittedAt=now,
                )
            )
        if key.startswith("listings/l"):
            row = listings[int(key.split("listings/l")[1])]
            return route.fulfill(
                json=dict(
                    listing=dict(
                        row,
                        incoterms=["FOB"],
                        unit="MT",
                        quantity="8",
                        leadTimeDays=10,
                        photos=[],
                        specs=[],
                        certificates=[],
                        originCountry="India",
                        description="Export grade, packed in 25 kg bags.",
                    ),
                    seller=row["seller"],
                    changes=[],
                    leakFlags=[],
                    reviewKind="new",
                )
            )
        if key == "credits/prices/RFQ_POST" and r.method == "PUT":
            price[0].update(credits=r.post_data_json["credits"], isPlaceholder=False)
            return route.fulfill(json=price[0])
        if key in routes and r.method == "GET":
            return route.fulfill(json=routes[key])
        errors.append(key)
        return route.fulfill(status=404, json={"detail": "Unrecognised simulated request."})

    page.route("**/*", handle)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    return page, calls, errors, state


def visit(page, key):
    page.goto(ORIGIN + "/admin" + ("/" + key if key else ""), wait_until="domcontentloaded", timeout=60000)
    expect(page.locator(".ct-avatar")).to_be_visible(timeout=30000)
    if key.startswith("users/"):
        page.locator(".ct-reason textarea").wait_for()
        assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1"), "Account loading overflow"
        page.get_by_text("KYB review of this business", exact=True).click()
        button(page, "Continue").click()
        expect(page.locator(".op-account")).to_be_visible()
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(600)


def sizecheck(page, name):
    page.wait_for_timeout(420)
    issues = page.evaluate("""() => {
      const a=[]
      for(const e of document.querySelectorAll("html,.ct-main,.op-work,.op-body,.op-floor,.op-head,.op-switch,.op-dashboard,.ct-sheet,.op-records,.op-line,.op-options,.op-dir-top,.op-dir-columns")){
        if(!e.clientWidth)continue
        const x=e.scrollWidth-e.clientWidth,y=e.scrollHeight-e.clientHeight
        if(x>2||y>2)a.push([e.className,x,y])
      }
      return a
    }""")
    if OUT and page.viewport_size["width"] in (1366, 390):
        page.screenshot(path=str(Path(OUT) / (name + ".png")))
    return issues


def audit(page, errors):
    fails = []
    for k in ROUTES:
        visit(page, k)
        for w, h in [(1366, 820), (390, 844), (320, 568), (1024, 640)]:
            page.set_viewport_size(dict(width=w, height=h))
            for night in (False, True):
                if (page.locator(".ct-shell").get_attribute("data-surface") == "tower") != night:
                    button(page, "Night Passage" if night else "Daybreak").click()
                name = (k.split("/")[0] if "/" not in k else "account") or "home"
                name += str(w) + ("night" if night else "day")
                issues = sizecheck(page, name)
                if issues:
                    fails.append((name, issues))
                    print(name, issues, flush=True)
        print(k or "home", "complete", errors, flush=True)
    assert not fails and not errors, (fails, errors)


def actions(page, calls, errors, state):
    visit(page, "users")
    first = page.locator(".op-line").first
    expect(first).to_contain_text(NAMES[0])
    button(page, "Next page").click()
    expect(first).not_to_contain_text(NAMES[0])
    page.get_by_role("searchbox").fill("owner17@")
    expect(page.locator(".op-floor")).to_contain_text("1–1 of 1")
    expect(first).to_contain_text("owner17@")
    button(page, "Clear filters").click()
    expect(first).to_contain_text(NAMES[0])
    print("Account search and paging passed", flush=True)

    visit(page, "rfqs")
    expect(page.locator(".op-request")).to_contain_text(products[0])
    button(page, "Filters").click()
    page.get_by_role("searchbox").fill("cashews")
    button(page, "Show 1 result").click()
    expect(page.locator(".op-request")).to_contain_text(products[-1])
    button(page, "Counters").click()
    button(page, "Try again").click()
    expect(page.get_by_text("Nothing to display in counters.")).to_be_visible()
    visit(page, "listings")
    expect(page.locator(".op-read h2")).to_have_text(products[0])
    button(page, "Filters").click()
    page.get_by_role("searchbox").fill("cashews")
    button(page, "Show 1 result").click()
    expect(page.locator(".op-read h2")).to_have_text(products[-1])
    button(page, "Documents").click()
    expect(page.get_by_text("None uploaded.")).to_be_visible()
    button(page, "Decision").click()
    expect(page.get_by_text("Approve and publish")).to_be_visible()
    print("Review tools, filters, preview and retry passed", flush=True)

    visit(page, "execution")
    field = page.get_by_placeholder("DL-12345678")
    field.fill("DL-00000001")
    button(page, "Open deal").click()
    expect(page.locator(".op-slot").get_by_role("alert")).to_contain_text("buyer selects an offer")
    button(page, "Change deal code").click()
    expect(field).to_have_value("DL-00000001")
    field.fill("DL-00000002")
    button(page, "Open deal").click()
    button(page, "Try again").click()
    expect(page.get_by_text("Cancelled.", exact=True)).to_be_visible()
    button(page, "Production").click()
    expect(page.get_by_text("Production unavailable")).to_be_visible()
    expect(page.locator(".op-slot")).to_contain_text("effective purchase contract")
    expect(button(page, "Try again")).to_have_count(0)
    button(page, "Inspection").click()
    expect(page.locator(".op-slot").get_by_role("alert")).to_contain_text("staff role")
    button(page, "Delivery").click()
    expect(page.get_by_text("This deal was cancelled before delivery.")).to_be_visible()
    print("Execution eligibility, transient retry, contract, role and cancellation passed", flush=True)

    visit(page, "finance")
    page.locator(".op-finance-cell").filter(has_text="Payments to match").click()
    expect(page.locator(".op-picker")).to_contain_text("Unmatched lines")
    visit(page, "admins")
    page.locator(".op-line").filter(has_text=STAFF_NAMES[1]).click()
    page.get_by_role("combobox").click()
    page.get_by_role("option", name="Finance", exact=True).click()
    button(page, "Change role").click()
    expect(button(page, "Confirm")).to_be_visible()
    button(page, "Cancel").click()
    assert not any(m == "PATCH" for m, k, _ in calls)
    print("Finance shortcuts and cancelled staff changes passed", flush=True)

    visit(page, "credits")
    first.click()
    price = page.locator('input[name="credits"]')
    expect(price).to_have_value("")
    price.fill("7")
    button(page, "Save changes").click()
    expect(first).to_contain_text("7 credits")
    assert sum(m == "PUT" and k == "credits/prices/RFQ_POST" for m, k, _ in calls) == 1
    button(page, "Plans & top-ups").click()
    expect(first).to_contain_text("Starter")
    visit(page, "kyb-types")
    page.locator(".op-line").filter(has_text="Tax registration").click()
    expect(button(page, "Make optional")).to_be_visible()
    button(page, "Close").click()
    for name in ("Checks", "Links"):
        button(page, name).click()
        expect(page.locator(".op-slot")).not_to_contain_text("Loading…")
    visit(page, "listing-templates")
    expect(page.locator(".op-body")).not_to_contain_text("undefined")
    button(page, "Add specification").click()
    expect(page.get_by_placeholder("e.g. Admixture")).to_be_visible()
    button(page, "Close").click()
    page.locator(".op-line").filter(has_text="Moisture").click()
    expect(button(page, "Retire")).to_be_visible()
    button(page, "Close").click()
    button(page, "Requirements").click()
    expect(page.locator(".op-slot")).to_contain_text("Origin")
    print("Credit price, plans and catalogue checks passed", flush=True)

    state.update(
        role="trade_desk", permissions=["rfqs.triage", "dashboard.view", "execution.view", "samples.handle"]
    )
    page.set_viewport_size(dict(width=390, height=844))
    visit(page, "trade-controls")
    expect(page.get_by_text("Read only")).to_be_visible()
    expect(page.locator("button.op-line")).to_have_count(0)
    start = len(calls)
    visit(page, "credits")
    expect(page.locator(".ct-message")).to_contain_text("unavailable")
    state.update(role="logistics", permissions=["releases.view", "dashboard.view", "execution.view"])
    visit(page, "finance")
    expect(button(page, "Escrow")).to_be_visible()
    expect(button(page, "Documents")).to_be_visible()
    expect(page.locator(".op-links").get_by_text("Overview")).to_have_count(0)
    assert not any(k.startswith(("credits/", "finance/")) for m, k, _ in calls[start:])
    assert not errors, errors
    print("Read-only trade desk, blocked route and logistics passed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as engine:
        b = engine.chromium.launch(executable_path=which("chromium"))
        page, calls, errors, state = setup(b)
        audit(page, errors)
        page.set_viewport_size(dict(width=1366, height=820))
        actions(page, calls, errors, state)
        b.close()
