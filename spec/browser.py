"""Serve the exported page on loopback or use a running Vela server."""
import argparse
import shutil
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--url", help="Existing Vela server. Default serves only dist/Vela.html on loopback.")
parser.add_argument("--online", action="store_true", help="Also check Stellar RPC, read only")
args = parser.parse_args()
expect.set_options(timeout=12000)


def trial(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 830})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if not args.online:
        page.route("https://**/*", lambda route: route.abort())
    page.goto(args.url)
    page.evaluate("document.fonts.ready")

    def fit():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def action(name):
        return page.locator(f'[data-do="{name}"]').first

    def click(name):
        action(name).click()

    def nav(name):
        page.locator(f'header a[href="#{name}"]').last.click()
        expect(page.locator("header nav a.here, header .guide.here").first).to_have_attribute("href", "#" + name)

    def pay():
        click("review")
        expect(page.locator("dialog")).to_contain_text("VSTK")
        expect(action("delayed")).to_have_attribute("aria-pressed", "true")
        click("confirm")
        expect(page.locator(".recovery")).to_be_visible()

    def denied():
        expect(action("resume")).to_be_visible()
        expect(action("review")).to_have_count(0)
        expect(page.locator("dialog")).not_to_be_visible()

    fit()
    expect(page.locator("#result")).to_contain_text("+20")
    click("outage")
    click("story")
    click("preset")
    denied()
    for preset in ("cap", "preset"):
        nav("guide")
        click(preset)
        denied()
    click("resume")
    pay()
    click("outage")
    nav("trade")
    denied()
    nav("positions")
    click("withdraw-consent")
    expect(action("act-exercise")).to_be_disabled()
    expect(page.locator(".approval-box")).to_contain_text("All 120 VUSD remain locked")
    expect(page.locator(".entry.highlight")).to_contain_text("Consent withdrawn")
    expect(page.locator(".detail .stamp")).to_have_text("Consent withdrawn")
    expect(page.locator(".recovery")).to_contain_text("feed paused")
    nav("guide")
    click("preset")
    denied()
    nav("positions")
    expect(action("act-exercise")).to_be_disabled()
    fit()
    click("approve-consent")
    expect(action("act-exercise")).to_be_enabled()
    expect(page.locator(".entry.highlight")).to_contain_text("Ready to exercise")
    expect(page.locator(".approval-box")).to_contain_text("writer cannot receive")
    click("act-exercise")
    click("end-exercise")
    expect(page.locator(".net")).to_contain_text("120 − 4 = 116 VUSD")
    expect(page.locator(".net")).to_contain_text("+20 VUSD")
    expect(action("act-exercise")).to_have_count(0)
    consent_log = ["Issuer approved this trade.", "withdrew consent. Exercise rejected", "reapproved the trade"]
    expect(page.locator(".log strong")).to_contain_text(consent_log + ["Holder receives"])
    fit()
    click("claim")
    expect(page.locator(".completion")).to_contain_text("Writer received 1 VSTK")
    expect(page.locator(".log strong")).to_contain_text(
        consent_log + ["Holder receives", "Issuer restored receipt after expiry. Only the writer receives"]
    )
    expect(action("claim")).to_have_count(0)
    page.locator(".ctas a").click()
    expect(page.locator(".gates")).to_be_visible()
    assert page.url.endswith("#proof/consent")
    fit()
    if args.online and width == 1366:
        click("check-consent")
        expect(page.locator("#issuer-status")).to_contain_text("15 of 15", timeout=55000)
        expect(page.locator("#issuer-status")).to_contain_text("1 failed")
        expect(page.locator("#issuer-status")).to_contain_text("#12")
        print(page.locator("#issuer-status").inner_text())
        click("retry-claim")
        expect(page.locator("#retry-status")).to_contain_text("NoPendingDelivery (#10)", timeout=18000)
        print(page.locator("#retry-status").inner_text())
    elif width == 1366:
        click("check-consent")
        expect(page.locator("#issuer-status")).to_contain_text("unavailable")
        click("retry-claim")
        expect(page.locator("#retry-status")).to_contain_text("unavailable")
    for number, name in [(4, "comparison"), (2, "put"), (1, "call"), (3, "expiry"), (5, "issuer"), (6, "consent")]:
        click("proof-" + str(number))
        page.wait_for_url("**#proof/" + name)
        page.reload()
        expect(action("proof-" + str(number))).to_have_class("active")
        fit()
    nav("history")
    expect(page.locator(".weekly-bars button")).to_have_count(25)
    expect(page.locator(".split-result")).to_contain_text("+19.32")
    expect(page.locator(".risk-pair strong")).to_have_text(["3", "0"])
    expect(page.locator(".now-comparison")).to_contain_text("34.32 VUSD less")
    expect(page.locator(".outcomes strong")).to_have_text(["3,000.00", "2,995.53", "2,946.36", "2,965.68"])
    expect(page.locator("#sunday-result")).to_contain_text("0 of 25 Sunday sales")
    expect(page.locator("#sunday-result")).to_contain_text("112.75 VUSD")
    expect(page.locator("#consent-risk")).to_contain_text("11 of 25 sales")
    expect(page.locator("#writer-study")).to_contain_text("lost 0.77 VUSD")
    expect(page.locator("#sunday-result")).to_contain_text("2,933.45")
    click("week-3")
    expect(action("week-3")).to_have_attribute("aria-pressed", "true")
    selected_date = page.locator("#week-read b").first.inner_text()
    click("premium-5")
    expect(action("week-3")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#week-read b").first).to_have_text(selected_date)
    expect(page.locator(".now-comparison")).to_contain_text("59.32 VUSD less")
    expect(page.locator(".split-result")).to_contain_text("+5.68")
    expect(page.locator("#writer-study")).to_contain_text("gained 0.23 VUSD")
    click("premium-2")
    expect(page.locator(".now-comparison")).to_contain_text("15.68 VUSD more")
    expect(page.locator("#consent-risk")).to_contain_text("4 of 25 sales")
    click("premium-11")
    expect(page.locator(".risk-pair strong")).to_have_text(["3", "20"])
    if width == 1366:
        click("market-check")
        expect(page.locator("#market-status")).to_contain_text(
            "182 of 182" if args.online else "unavailable", timeout=25000
        )
        print(page.locator("#market-status").inner_text())
    page.locator(".method summary").click()
    expect(page.locator(".history-scroll tbody tr")).to_have_count(25)
    fit()
    nav("trade")
    pay()
    click("withdraw-consent")
    expect(action("act-exercise")).to_be_disabled()
    click("act-expire")
    click("end-expire")
    expect(page.locator(".completion")).to_contain_text("Collateral returned")
    expect(page.locator(".ctas a")).to_contain_text("separate exercised put")
    page.locator(".ctas a").click()
    expect(page.locator(".gates")).to_be_visible()
    # Writers fund the same reserved put as buyers by default. An unsold
    # position can still be cancelled while new purchases are paused.
    nav("write")
    click("review")
    expect(action("delayed")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("dialog")).to_contain_text("must buy 1 VSTK for 120 VUSD")
    expect(page.locator("dialog .lines")).to_contain_text("Premium if sold")
    expect(page.locator("dialog .note")).to_contain_text("lose 116 VUSD")
    expect(page.locator("#choice")).to_contain_text("even after expiry")
    click("confirm")
    expect(page.locator(".detail .stamp")).to_have_text("Open")
    expect(page.locator(".detail .caption")).to_contain_text("Reserved delivery")
    expect(page.locator(".detail .metrics")).to_contain_text("-120 VUSD")
    click("outage")
    expect(action("take")).to_be_disabled()
    click("act-cancel")
    click("end-cancel")
    expect(page.locator(".detail .stamp")).to_have_text("Cancelled")
    expect(page.locator(".detail .metrics strong")).to_have_text(["0 VUSD", "0 VSTK", "0 VUSD"])
    expect(page.locator(".log strong")).to_have_count(3)
    expect(page.locator(".log strong").last).to_contain_text("Return unsold collateral")
    expect(action("claim")).to_have_count(0)
    expect(action("take")).to_have_count(0)
    fit()
    nav("write")
    click("resume")
    for route in ("reserved", "direct", "call"):
        if route == "call":
            click("call")
        click("review")
        if route == "direct":
            click("instant")
            expect(page.locator("#choice")).to_contain_text("clawback")
        elif route == "call":
            expect(page.locator("dialog")).to_contain_text("must sell 1 VSTK for 120 VUSD")
            expect(page.locator("dialog .paths")).to_have_count(0)
        click("confirm")
        expect(page.locator(".detail .stamp")).to_have_text("Open")
        settlement = "Reserved delivery" if route == "reserved" else "Direct swap"
        expect(page.locator(".detail .caption")).to_contain_text(settlement)
        entries = page.locator(".entry")
        count = entries.count()
        click("take")
        expect(page.locator("dialog")).to_contain_text(settlement)
        expect(page.locator("dialog .paths")).to_have_count(0)
        click("confirm")
        expect(page.locator(".detail .stamp")).to_have_text("Ready to exercise")
        expect(page.locator(".detail .caption")).to_contain_text(settlement)
        expect(entries).to_have_count(count)
        expect(action("act-cancel")).to_have_count(0)
        if route == "reserved":
            click("withdraw-consent")
            expect(action("act-exercise")).to_be_disabled()
            click("act-expire")
            click("end-expire")
            expect(page.locator(".detail .stamp")).to_have_text("Expired")
            expect(page.locator(".log strong")).to_contain_text([consent_log[0], consent_log[1], "Advance to expiry"])
        else:
            expect(action("withdraw-consent")).to_have_count(0)
            expect(action("act-transfer")).to_have_count(1)
            click("act-exercise")
            click("end-exercise")
            expect(page.locator(".detail .stamp")).to_have_text("Exercised")
        fit()
        nav("write")
    assert not errors, errors
    page.close()
    print("Browser checks passed", width, args.url, flush=True)


class Replay(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/Vela.html":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(export)

    def log_message(self, fmt, *values):
        pass


if not args.url:
    export = Path("dist/Vela.html").read_bytes()
    server = ThreadingHTTPServer(("127.0.0.1",0), Replay)
    Thread(target=server.serve_forever, daemon=True).start()
    args.url = f"http://127.0.0.1:{server.server_port}/Vela.html"


with sync_playwright() as pw:
    chrome = pw.chromium.launch(executable_path=shutil.which("chromium"))
    for viewport in (1366, 390, 320, 820):
        trial(chrome, viewport)
    chrome.close()
