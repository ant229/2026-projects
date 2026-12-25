"""The search page in a real browser. Elements are found the way docs/architecture.md agrees."""

import copy
import json
import os
import re

import pytest
from axe_playwright_python.sync_playwright import Axe
from conftest import WEB_URL, read_json
from playwright.sync_api import Error as BrowserError
from playwright.sync_api import Page, Route, expect, sync_playwright

GOOD = "Fastest 200 breaststrokers in Virginia graduating in 2027"
OTHER = "Biggest time drops for the class of 2028"
ERRORS = {"invalid_question": 422, "rate_limited": 429, "internal": 500, "database_unavailable": 503}
SEARCH_CALL = "**/api/search"


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as playwright:
        try:
            # Set TOUCHPAD_QA_BROWSER to use a Chromium that is already installed.
            browser = playwright.chromium.launch(
                executable_path=os.environ.get("TOUCHPAD_QA_BROWSER"))
        except BrowserError as problem:
            pytest.fail(f"Can't start the test browser. See qa/README.md. ({problem.message[:200]})",
                        pytrace=False)
        yield browser
        browser.close()


@pytest.fixture(scope="session")
def page_is_running(browser, api_is_running):
    page = browser.new_page()
    try:
        reply = page.goto(WEB_URL)
    except BrowserError:
        pytest.fail(f"The search page is not running at {WEB_URL}. See qa/README.md.", pytrace=False)
    finally:
        page.close()
    if not reply.ok:
        pytest.fail(f"The search page at {WEB_URL} answered {reply.status}", pytrace=False)


@pytest.fixture
def page(browser, page_is_running):
    # Virginia's time zone, where a date read as UTC would show as the day before.
    context = browser.new_context(timezone_id="America/New_York", locale="en-US")
    page = context.new_page()
    crashes = []
    page.on("pageerror", lambda error: crashes.append(str(error)))
    page.goto(WEB_URL, wait_until="networkidle")
    yield page
    context.close()
    assert not crashes, f"The page's own code crashed: {crashes}"


def box(page: Page):
    return page.get_by_role("textbox", name="Ask about swim times")


def button(page: Page):
    return page.get_by_role("button", name="Search", exact=True)


def message(page: Page):
    # Next.js adds its own always-empty alert for screen readers.
    return page.locator('[role="alert"]:not(#__next-route-announcer__)').filter(has_text=re.compile(r"\S"))


def status(page: Page, text):
    return page.get_by_role("status").filter(has_text=text)


def rows(page: Page):
    return page.get_by_role("table").locator("tbody tr")


def search(page: Page, question: str) -> None:
    box(page).fill(question)
    box(page).press("Enter")


def reply_with(page: Page, body, status: int = 200) -> None:
    """Make the page's next searches get this reply instead of the real one."""
    page.route(SEARCH_CALL, lambda route: route.fulfill(status=status, json=body))


def test_good_search(page):
    box(page).fill(GOOD)
    button(page).click()
    expect(rows(page)).to_have_count(10)
    expected = read_json("contract/examples/search_answered.json")
    for row, result in zip(rows(page).all(), expected["results"], strict=True):
        for text in (str(result["rank"]), result["swimmer"]["name"], str(result["swimmer"]["grad_year"]),
                     result["team"]["name"], result["time_display"], result["meet"]["name"]):
            expect(row).to_contain_text(text)
    expect(status(page, re.compile(r"\b12\b"))).to_be_visible()
    expect(message(page)).to_have_count(0)
    expect(page.get_by_text(re.compile("sample data", re.I)).first).to_be_visible()


def test_headers_and_interpretation(page):
    interpretation = "Class of 2027, fastest first"
    reply_with(page, read_json("contract/examples/search_answered.json"))
    search(page, GOOD)
    expect(page.get_by_text(interpretation).first).to_be_visible()
    headers = " ".join(page.get_by_role("columnheader").all_text_contents()).lower()
    for word in ("swimmer", "team", "time", "drop", "meet", "date"):
        assert word in headers, f"No column header mentions {word!r}: {headers}"


def test_dates_are_not_a_day_early(page):
    search(page, "Who is the fastest 200 breaststroker in Virginia?")
    expect(rows(page)).to_have_count(1)
    row = rows(page).first.inner_text()
    assert re.search(r"\b12\b", row) and not re.search(r"\b11\b", row), f"Swum 12 December 2026: {row}"


@pytest.mark.parametrize("name", ["Gideon Wrenfield", "Lucian Harrowgate", "Jasper Coldwater"],
                         ids=["no graduation year", "no team", "no time drop"])
def test_missing_values_read_as_missing(page, name):
    search(page, f"What is {name}'s best time?")
    expect(rows(page)).to_have_count(1)
    expect(rows(page).first).to_contain_text(name)
    cells = rows(page).first.locator("td, th").all_inner_texts()
    wrong = [cell for cell in cells if re.search(r"null|undefined|NaN|Invalid|^[+-]?0(\.0+)?s?$", cell.strip())]
    assert not wrong, f"Missing values read as {wrong} in {cells}"


def test_no_results(page):
    search(page, "Anyone under 1:40?")
    expect(status(page, re.compile(r"\bno\b|\b0\b|nobody|none", re.I))).to_be_visible()
    expect(rows(page)).to_have_count(0)
    expect(message(page)).to_have_count(0)


def test_unsupported(page):
    question = "Fastest 100 freestylers in Virginia"
    with page.expect_response(SEARCH_CALL) as reply:
        search(page, question)
    body = reply.value.json()
    expect(message(page).filter(has_text=body["message"])).to_be_visible()
    expect(page.get_by_text(body["suggestions"][0]).first).to_be_visible()
    expect(rows(page)).to_have_count(0)
    expect(box(page)).to_have_value(question)


@pytest.mark.parametrize("name", ERRORS)
def test_error_then_recovery(page, name):
    body = read_json(f"contract/examples/error_{name}.json")
    reply_with(page, body, ERRORS[name])
    search(page, GOOD)
    expect(message(page).filter(has_text=body["error"]["message"])).to_be_visible()
    expect(rows(page)).to_have_count(0)
    expect(box(page)).to_have_value(GOOD)

    page.unroute(SEARCH_CALL)
    box(page).press("Enter")
    expect(rows(page)).to_have_count(10)
    expect(message(page)).to_have_count(0)


@pytest.mark.parametrize("failure", ["no connection", "not JSON"])
def test_broken_reply(page, failure):
    def fail(route: Route):
        if failure == "no connection":
            route.abort()
        else:
            route.fulfill(status=502, body="<html>Bad gateway</html>", content_type="text/html")

    page.route(SEARCH_CALL, fail)
    search(page, GOOD)
    expect(message(page)).to_be_visible()
    assert not re.search(r"JSON|fetch|TypeError|<html", message(page).first.inner_text())
    expect(box(page)).to_have_value(GOOD)


def test_loading_is_announced(page):
    waiting = []
    page.route(SEARCH_CALL, waiting.append)
    search(page, GOOD)
    expect(status(page, re.compile(r"search|load|look", re.I))).to_be_visible()
    waiting[0].continue_()
    expect(rows(page)).to_have_count(10)


def test_slow_first_answer_does_not_replace_the_second(page):
    waiting = []
    page.route(SEARCH_CALL, waiting.append)
    search(page, GOOD)
    page.wait_for_timeout(300)
    if not box(page).is_enabled():
        return  # the page makes people wait, so the mix-up can't happen
    search(page, OTHER)
    page.wait_for_timeout(300)
    if len(waiting) == 1:
        return
    for route, example in ((waiting[1], "search_biggest_drop"), (waiting[0], "search_answered")):
        try:
            route.fulfill(json=read_json(f"contract/examples/{example}.json"))
        except BrowserError:
            pass  # the page cancelled the first search, which is also right
        page.wait_for_timeout(300)
    expect(rows(page).first).to_contain_text("Nico Falkenrath")


def test_example_question_can_be_clicked(page):
    example = read_json("contract/examples/info.json")["example_questions"][0]
    page.get_by_role("button", name=example).first.click()
    expect(rows(page)).to_have_count(10)
    expect(box(page)).to_have_value(example)


def tab_to(page: Page, target) -> None:
    for _ in range(40):
        page.keyboard.press("Tab")
        if target.evaluate("element => element === document.activeElement"):
            return
    pytest.fail("Pressing Tab never reaches it")


def test_keyboard_only(page):
    tab_to(page, box(page))
    page.keyboard.type(GOOD)
    page.keyboard.press("Enter")
    expect(rows(page)).to_have_count(10)

    page.reload(wait_until="networkidle")
    tab_to(page, box(page))
    page.keyboard.type("Top 5 in the 200 breast")
    tab_to(page, button(page))
    page.keyboard.press("Enter")
    expect(rows(page)).to_have_count(5)

    page.reload(wait_until="networkidle")
    tab_to(page, page.get_by_role("button", name=OTHER).first)
    page.keyboard.press("Space")
    expect(rows(page)).to_have_count(8)


def test_phone_width_has_no_sideways_scrolling(page):
    page.set_viewport_size({"width": 375, "height": 812})
    search(page, GOOD)
    expect(rows(page)).to_have_count(10)
    width = page.evaluate("document.documentElement.scrollWidth")
    assert width <= 375, f"The page is {width} pixels wide on a 375 pixel phone"


def test_too_long_question(page):
    search(page, "a" * 301)
    if len(box(page).input_value()) > 300:
        expect(message(page)).to_be_visible()


def test_empty_question_shows_no_results(page):
    box(page).press("Enter")
    page.wait_for_timeout(500)
    expect(rows(page)).to_have_count(0)


def test_scripts_in_text_never_run(page):
    attack = "<img src=x onerror='window.hacked = true'>"
    body = copy.deepcopy(read_json("contract/examples/search_answered.json"))
    body["question"] = body["interpretation"] = attack
    body["results"][0]["swimmer"]["name"] = attack
    body["results"][0]["team"]["name"] = attack
    reply_with(page, body)
    search(page, "<script>window.hacked = true</script>")
    expect(rows(page)).to_have_count(10)
    page.wait_for_timeout(300)
    assert page.evaluate("window.hacked") is None


def test_browser_only_calls_the_pages_own_address(page):
    calls = []
    page.on("request", lambda request: calls.append(request.url))
    page.reload(wait_until="networkidle")
    search(page, GOOD)
    expect(rows(page)).to_have_count(10)
    outside = [url for url in calls if not url.startswith((WEB_URL, "data:", "blob:"))]
    assert not outside, f"The page also contacted: {outside}"


@pytest.mark.parametrize("question", [None, GOOD, "Fastest 100 freestylers in Virginia"],
                         ids=["start", "results", "unsupported"])
def test_accessibility_checker_finds_nothing_serious(page, question):
    if question:
        search(page, question)
        expect((rows(page) if question == GOOD else message(page)).first).to_be_visible()
        page.wait_for_timeout(500)  # let any fade-in finish before colours are measured
    found = Axe().run(page).response["violations"]
    serious = [f"{v['id']}: {v['help']} ({v['nodes'][0]['html'][:120]})"
               for v in found if v["impact"] in ("serious", "critical")]
    assert not serious, json.dumps(serious, indent=2)
