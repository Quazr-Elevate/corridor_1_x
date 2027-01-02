"""CX-233. Open every page in the component interactor, then edit, undo and copy.

Build and start the frontend with COMPONENT_INTERACTOR=1, then set ORIGIN to it.
The market paints once on the server with real public lots, so their photos
may load before the sample data replaces them.
PART=1/4 runs a quarter of the pages. SCREENSHOTS saves one picture of each.
"""
import json
import os
import re
from shutil import which

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv("ORIGIN", "http://localhost:3000")
SHOTS = os.getenv("SCREENSHOTS")
part, parts = map(int, os.getenv("PART", "1/1").split("/"))


def open_tool(browser):
    page = browser.new_page(viewport=dict(width=1600, height=900), reduced_motion="reduce", service_workers="block")
    errors, calls = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: calls.append(r.url) if "/api/" in r.url and "/api/v1/uploads/" not in r.url else None)
    page.goto(ORIGIN + "/interactor")
    page.get_by_label("Page", exact=True).and_(page.locator("select")).wait_for()
    frame = page.frame_locator("iframe")
    frame.get_by_role("heading", name="Welcome back").wait_for()
    return page, frame, errors, calls


def every_page(browser):
    page, _, errors, calls = open_tool(browser)
    picker = page.locator("select[aria-label=Page]")
    names = picker.locator("option").evaluate_all("o => o.map(x => [x.value, x.parentElement.label + ', ' + x.textContent])")
    bad = []
    for value, name in names[part - 1::parts]:
        errors.clear(), calls.clear()
        picker.select_option(value)
        inner = page.query_selector("iframe").content_frame()
        inner.wait_for_load_state("load")
        for device in ("Web", "Mobile"):
            page.get_by_role("button", name=device, exact=True).click()
            page.wait_for_timeout(1000 if device == "Web" else 350)
            inner = page.query_selector("iframe").content_frame()
            words = len(inner.locator("body").inner_text().strip())
            if words < 40 or re.search(r"couldn.t load|something went wrong|Application error", inner.locator("body").inner_text(), re.I):
                bad.append((name, device, "empty or failed", inner.url))
            if SHOTS:
                page.screenshot(path=f"{SHOTS}/{re.sub('[^a-zA-Z]+', '-', name)}-{device}.png")
        if picker.input_value() != value:
            bad.append((name, "moved to", inner.url))
        bad += [(name, e[:160]) for e in errors[:2]] + [(name, "reached the server", c) for c in calls[:2]]
    for row in bad:
        print("PROBLEM", *row)
    print(len(names[part - 1::parts]), "pages opened")
    assert not bad


def editing(browser):
    page, frame, errors, _ = open_tool(browser)
    over = page.locator("[data-inspecting]")
    submit = frame.get_by_role("button", name="Sign in")
    css = lambda prop: submit.evaluate(f"e => getComputedStyle(e).getPropertyValue('{prop}')")
    controls = page.get_by_role("region", name="Controls")
    changes = page.get_by_role("region", name="Changes")

    def pick(target):
        scale = over.bounding_box()["width"] / page.locator("iframe").evaluate("e => e.clientWidth")
        box = target.evaluate("e => { const r = e.getBoundingClientRect(); return [r.left + 9, r.top + r.height / 2] }")
        over.click(position=dict(x=box[0] * scale, y=box[1] * scale))

    shell = page.locator("main").bounding_box()["width"]
    assert abs(page.locator("aside").bounding_box()["width"] / shell - .2) < .01
    assert abs(controls.bounding_box()["height"] / 900 - .7) < .01

    # Grid lines are rows from the top of the page to the bottom, across its full width.
    page.get_by_label("Grid lines").check()
    rows = page.locator("[class*=rowGuide]")
    expect(rows).to_have_count(14)
    first, last, area = rows.first.bounding_box(), rows.last.bounding_box(), over.bounding_box()
    assert abs(first["width"] - area["width"]) < 1 and area["y"] + area["height"] - last["y"] - last["height"] < first["height"] * 1.5
    controls.get_by_role("button", name="Increase Row height").click()
    assert rows.first.bounding_box()["height"] > first["height"]
    page.get_by_label("Grid lines").uncheck()

    pick(submit)
    expect(controls.get_by_role("heading", name="Button “Sign in”")).to_be_visible()
    size = float(css("font-size")[:-2])
    controls.get_by_role("button", name="Increase Size", exact=True).click()
    controls.get_by_role("button", name="Increase Size", exact=True).click()
    page.wait_for_timeout(100)
    assert abs(float(css("font-size")[:-2]) - size - 2) < .02, css("font-size")
    expect(changes.locator("li")).to_have_count(1)

    controls.get_by_label("Change all four together").first.check()
    top = controls.get_by_label("Top", exact=True).first
    top.fill("20")
    top.press("Enter")
    page.wait_for_timeout(100)
    assert [css(f"padding-{s}") for s in ("top", "right", "bottom", "left")] == ["20px"] * 4
    expect(changes.locator("li")).to_have_count(5)
    page.keyboard.press("Control+z")
    expect(changes.locator("li")).to_have_count(1)
    page.keyboard.press("Control+Shift+z")
    expect(changes.locator("li")).to_have_count(5)

    colour = controls.get_by_role("region").or_(controls).locator("input[aria-label=Colour]").nth(1)
    colour.fill("var(--color-lime)")
    page.wait_for_timeout(500)
    assert css("background-color") == "rgb(196, 216, 46)", css("background-color")

    # A colour belongs to the theme it was made in, a size to both.
    page.get_by_role("button", name="Dark", exact=True).click()
    frame.get_by_role("heading", name="Welcome back").wait_for()
    page.wait_for_timeout(900)
    assert css("background-color") != "rgb(196, 216, 46)" and css("padding-top") == "20px"
    page.get_by_role("button", name="Light", exact=True).click()
    frame.get_by_role("heading", name="Welcome back").wait_for()
    page.wait_for_timeout(900)
    assert css("background-color") == "rgb(196, 216, 46)"
    # Mobile has its own sizes.
    page.get_by_role("button", name="Mobile", exact=True).click()
    page.wait_for_timeout(700)
    assert css("padding-top") != "20px"
    page.get_by_role("button", name="Web", exact=True).click()

    page.get_by_role("tab", name="Shared values").click()
    controls.get_by_role("button", name="Increase radius-control").click()
    page.wait_for_timeout(300)
    assert css("border-top-left-radius") == "9px", css("border-top-left-radius")

    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    page.get_by_role("button", name="Copy changes").click()
    expect(page.get_by_role("button", name="Copied")).to_be_visible()
    text = page.evaluate("navigator.clipboard.readText()")
    for piece in ("Sign in, Sign in (/login) · laptop · both themes", "padding-top", "→ 20px", "--radius-control: 8px → 9px", "var(--color-lime)", "light theme"):
        assert piece in text, (piece, text)
    print(text)

    # The list survives a reload, and the page keeps working in Use page mode.
    page.reload()
    frame.get_by_role("heading", name="Welcome back").wait_for()
    page.wait_for_timeout(700)
    assert css("padding-top") == "20px"
    page.get_by_role("button", name="Use page").click()
    frame.get_by_role("link", name="Register your company").click()
    frame.get_by_role("heading", name="Register your company").wait_for()
    expect(page.locator("select[aria-label=Page] option:checked")).to_have_text("Sign up")
    page.get_by_role("button", name="Clear").click()
    expect(changes.locator("li")).to_have_text("Nothing changed yet.")
    assert json.loads(page.evaluate("localStorage.getItem('cor1x:interactor')")) == []
    assert not errors, errors
    print("Editing checks passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"), args=["--no-sandbox", "--no-proxy-server"])
    if part == 1:
        editing(browser)
    every_page(browser)
    browser.close()
