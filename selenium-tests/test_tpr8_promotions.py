"""TPR-56: bagian UI dari 36 kasus TPR-142 (sheet Service Offering).

Jalankan dari selenium-tests: pytest test_tpr8_promotions.py -v
Untuk fixture tulis, set E2E_PROMOTIONS_WRITE=1 dan pakai akun uji khusus.
E2E_PROVIDER_A harus terverifikasi untuk kasus publik; isi juga
E2E_PROVIDER_EMPTY dan E2E_CUSTOMER_A. HEADLESS=1 untuk run tanpa rekaman.
Kasus API/DB dan bagian API/DB dari kasus gabungan diuji terpisah.
"""

import json
import os
import pathlib
import sys
from datetime import datetime, timedelta, timezone
from time import sleep
from urllib.parse import parse_qs, urlencode, urlsplit
from uuid import uuid4

import pytest
import requests
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait


env_file = pathlib.Path(__file__).with_name(".env")
if env_file.exists():
    for line in env_file.read_text(encoding="utf-8-sig").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())

BASE_URL = os.getenv("LOKA_BASE_URL", "http://localhost:3000").rstrip("/")
API_URL = os.getenv("LOKA_API_URL", "http://localhost:4000").rstrip("/") + "/api"
WAIT = int(os.getenv("E2E_WAIT_SECONDS", "30"))
SELECT_ALL = Keys.COMMAND if sys.platform == "darwin" else Keys.CONTROL
PROMO_PATH = "/provider/dashboard/promotions"
WIB = timezone(timedelta(hours=7))


def date(offset=0):
    return (datetime.now(WIB).date() + timedelta(days=offset)).isoformat()


def tc(scenario, number):
    case_id = f"TC.PRM.{scenario:03}.{number:03}"
    return pytest.mark.parametrize("case_id", [case_id], ids=[case_id])


class ApiTransportError(AssertionError):
    pass


class Api:
    def __init__(self, session, prefix):
        self.session = session
        self.prefix = prefix
        self.fixture_category_id = None
        # Keep login cookies, but don't reuse a socket after Chrome has been driving a test.
        self.session.headers["Connection"] = "close"

    def login(self):
        __tracebackhide__ = True
        if any(cookie.name == "loka_at" for cookie in self.session.cookies):
            return
        email = os.getenv(f"{self.prefix}_EMAIL")
        password = os.getenv(f"{self.prefix}_PASSWORD")
        if not email or not password:
            pytest.skip(f"Isi akun uji {self.prefix}_EMAIL / {self.prefix}_PASSWORD")
        self.session.cookies.clear()
        credentials = {"email": email, "password": password}
        try:
            self.call("POST", "/auth/login", json=credentials)
        except AssertionError as error:
            if str(error) != "POST /auth/login: HTTP 502 AUTH_SERVICE_ERROR":
                raise
            print(f"{self.prefix}: login sempat gagal (502 AUTH_SERVICE_ERROR); coba sekali lagi.")
            sleep(2)
            self.call("POST", "/auth/login", json=credentials)

    def call(self, method, path, **kwargs):
        __tracebackhide__ = True
        try:
            response = self.session.request(method, API_URL + path, timeout=30, **kwargs)
        except requests.RequestException as error:
            raise ApiTransportError(f"{method} {path}: {error}") from None
        payload = response.json()
        if not response.ok:
            error = payload.get("error", {})
            raise AssertionError(f"{method} {path}: HTTP {response.status_code} {error.get('code', '')}")
        return payload["data"]

    def create(self, service, **changes):
        data = {"serviceId": service["id"], "name": "[E2E] Promo Hemat",
                "discountType": "percentage", "discountValue": 20,
                "startDate": date(), "endDate": date(2), **changes}
        return self.call("POST", "/promotions", json=data)["promotion"]

    def list(self, service):
        return self.call("GET", "/promotions/mine", params={"serviceId": service["id"]})["promotions"]

    def status(self, item, active):
        return self.call("PATCH", f"/promotions/{item['id']}", json={"isActive": active})["promotion"]


@pytest.fixture(scope="module")
def provider_api():
    with requests.Session() as session:
        yield Api(session, "E2E_PROVIDER_A")


@pytest.fixture(scope="module")
def customer_api():
    with requests.Session() as session:
        yield Api(session, "E2E_CUSTOMER_A")


@pytest.fixture
def provider(provider_api):
    # Keep the login in per-case setup so a transient failure is not cached for the suite.
    provider_api.login()
    return provider_api


@pytest.fixture
def customer(customer_api):
    customer_api.login()
    return customer_api


@pytest.fixture
def services(provider):
    if os.getenv("E2E_PROMOTIONS_WRITE") != "1":
        pytest.skip("Set E2E_PROMOTIONS_WRITE=1 untuk membuat fixture pada backend yang dipilih")
    created = []
    # The provider fixture lives across the suite; only cache a successful lookup.
    if provider.fixture_category_id is None:
        categories = provider.call("GET", "/categories")["categories"]
        if not categories:
            pytest.skip("Belum ada kategori untuk jasa uji")
        provider.fixture_category_id = categories[0]["id"]
    suffix = uuid4().hex[:10]

    def make_service(label, price=100_000, active=True):
        payload = {
            "categoryId": provider.fixture_category_id, "name": f"[E2E] TPR-8 {label} {suffix}",
            "description": "Fixture Selenium untuk pengujian promosi.",
            "price": price, "isActive": active,
        }
        try:
            service = provider.call("POST", "/services", json=payload)["service"]
        except AssertionError as error:
            if not isinstance(error, ApiTransportError) and str(error) != "POST /services: HTTP 502 SERVICE_LISTING_ERROR":
                raise
            # An interrupted POST may have committed. Verify the unique fixture without sending another POST.
            try:
                matches = [
                    item for item in provider.call("GET", "/services/mine")["services"]
                    if item["name"] == payload["name"]
                ]
            except AssertionError as lookup_error:
                raise AssertionError(f"{error}; verifikasi jasa uji gagal: {lookup_error}") from None
            created.extend(matches)
            if len(matches) != 1 or any(matches[0].get(field) != payload[field] for field in payload):
                raise AssertionError(f"{error}; jasa uji belum terverifikasi ({len(matches)} hasil)") from None
            return matches[0]
        created.append(service)
        return service

    try:
        yield make_service
    finally:
        # Remove only promos on services created by this test. FK retains services with history.
        failures = []
        for service in created:
            path = f"/services/{service['id']}"
            try:
                provider.call("PATCH", path, json={"isActive": False})
                for item in provider.list(service):
                    if item["status"] == "active":
                        provider.status(item, False)
                    provider.call("DELETE", f"/promotions/{item['id']}")
                response = provider.session.delete(API_URL + path, timeout=30)
                if not response.ok and response.json()["error"]["code"] != "SERVICE_HAS_PROMOTIONS":
                    failures.append(f"DELETE {path}: HTTP {response.status_code}")
            except (AssertionError, requests.RequestException) as error:
                failures.append(str(error))
        assert not failures, f"Pembersihan fixture gagal: {failures}"


@pytest.fixture
def service(services):
    return services("Jasa")


@pytest.fixture
def driver():
    options = webdriver.ChromeOptions()
    options.add_argument("--window-size=1366,900")
    if os.getenv("HEADLESS") == "1":
        options.add_argument("--headless=new")
    options.set_capability("goog:loggingPrefs", {"performance": "ALL"})
    browser = webdriver.Chrome(options=options)
    try:
        yield browser
    finally:
        browser.quit()


def wait(driver):
    return WebDriverWait(driver, WAIT)


def selector(testid):
    return By.CSS_SELECTOR, f"[data-testid='{testid}']"


def shown(driver, testid):
    return wait(driver).until(EC.visibility_of_element_located(selector(testid)), testid)


def click(driver, testid):
    wait(driver).until(EC.element_to_be_clickable(selector(testid)), testid).click()


def click_label(driver, testid):
    label = By.CSS_SELECTOR, f"label:has([data-testid='{testid}'])"
    wait(driver).until(EC.element_to_be_clickable(label), testid).click()


def gone(driver, testid):
    wait(driver).until(EC.invisibility_of_element_located(selector(testid)), testid)


def type_in(element, text):
    element.send_keys(SELECT_ALL, "a")
    element.send_keys(Keys.BACKSPACE)
    if text:
        element.send_keys(text)


def login(driver, api):
    driver.get(f"{BASE_URL}/login")
    driver.delete_all_cookies()
    for cookie in api.session.cookies:
        if cookie.name in {"loka_at", "loka_rt"}:
            driver.add_cookie({"name": cookie.name, "value": cookie.value, "path": "/", "httpOnly": True})


def open_dashboard(driver, provider, service):
    login(driver, provider)
    driver.get(f"{BASE_URL}{PROMO_PATH}?serviceId={service['id']}")
    shown(driver, "prm-service-select")
    gone(driver, "prm-loading")


def create_form(driver):
    target = wait(driver).until(lambda browser: next(
        (element for testid in ("prm-empty-create", "prm-create", "prm-create-mobile")
         for element in browser.find_elements(*selector(testid)) if element.is_displayed() and element.is_enabled()),
        False,
    ))
    target.click()


def set_date(driver, field, value):
    # Set an ISO date independent of the machine's localized native date picker.
    driver.execute_script("""
        const [input, value] = arguments;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    """, shown(driver, f"prm-form-{field}"), value)


def description_field(driver):
    toggle = driver.find_element(*selector("prm-form-description-toggle"))
    if toggle.is_displayed() and toggle.get_attribute("aria-expanded") == "false":
        toggle.click()
    return shown(driver, "prm-form-description")


def fill_create(driver, *, name="[E2E] Promo hemat", value=20, kind="percentage", desc=None,
                start=None, end=None, active=True):
    type_in(shown(driver, "prm-form-name"), name)
    if desc is not None:
        type_in(description_field(driver), desc)
    click_label(driver, f"prm-form-discount-{kind}")
    type_in(shown(driver, "prm-form-discountValue"), str(value))
    set_date(driver, "startDate", start or date())
    set_date(driver, "endDate", end or date(2))
    toggle = driver.find_element(*selector("prm-form-isActive"))
    if toggle.is_selected() != active:
        click_label(driver, "prm-form-isActive")


def status(driver, item, label):
    row = selector(f"prm-row-{item['id']}")
    wait(driver).until(lambda browser: any(
        badge.text == label
        for element in browser.find_elements(*row)
        for badge in element.find_elements(By.CSS_SELECTOR, ".prm-status")
    ))


def preview(driver, service):
    driver.get(f"{BASE_URL}/preview/services/{service['id']}/promotions")
    shown(driver, "prm-public-preview")


def catalog(driver, service):
    driver.get(BASE_URL + "/customer/services?" + urlencode({"q": service["name"]}))
    wait(driver).until(EC.visibility_of_element_located((By.ID, "service-search-keyword")))


def service_card(driver, service):
    link = f"/customer/booking/new?serviceId={service['id']}"
    return wait(driver).until(EC.visibility_of_element_located(
        (By.CSS_SELECTOR, f"article:has(a[href='{link}'])")
    ))


def require_public(provider, service):
    if provider.call("GET", "/auth/me")["user"]["providerVerificationStatus"] != "verified":
        pytest.skip("Jasa fixture belum publik; diperlukan E2E_PROVIDER_A terverifikasi")
    requests.get(f"{API_URL}/services/{service['id']}/promotions", timeout=30).raise_for_status()


@tc(1, 1)
def test_buat_promo_aktif(driver, provider, service, services, case_id):
    second = services("Jasa Kedua", 200_000)
    open_dashboard(driver, provider, service)
    create_form(driver)
    Select(shown(driver, "prm-form-serviceId")).select_by_value(second["id"])
    fill_create(driver, desc="Promo untuk jasa kedua")
    assert "160.000" in shown(driver, "prm-form-estimate").text
    click(driver, "prm-form-submit")
    gone(driver, "prm-form-dialog")
    wait(driver).until(EC.url_contains(second["id"]))
    assert provider.list(service) == []
    status(driver, provider.list(second)[0], "Aktif")


@tc(1, 2)
def test_buat_promo_nonaktif(driver, provider, service, case_id):
    open_dashboard(driver, provider, service)
    create_form(driver)
    fill_create(driver, kind="fixed", value=25_000, active=False)
    assert "75.000" in shown(driver, "prm-form-estimate").text
    click(driver, "prm-form-submit")
    gone(driver, "prm-form-dialog")
    item, = provider.list(service)
    assert item["description"] is None
    status(driver, item, "Nonaktif")


@tc(2, 3)
def test_batas_teks_valid(driver, provider, service, case_id):
    open_dashboard(driver, provider, service)
    for name, desc in [("  ABC  ", None), ("A" * 100, "D" * 500)]:
        create_form(driver)
        fill_create(driver, name=name, desc=desc, active=False)
        click(driver, "prm-form-submit")
        gone(driver, "prm-form-dialog")
    assert {item["name"]: item["description"] for item in provider.list(service)} == {
        "ABC": None, "A" * 100: "D" * 500,
    }


@tc(2, 4)
def test_batas_teks_invalid(driver, provider, service, case_id):
    open_dashboard(driver, provider, service)
    create_form(driver)
    fill_create(driver, name="A" * 101, desc="D" * 501)
    click(driver, "prm-form-submit")
    assert "500" in shown(driver, "prm-error-description").text
    assert "3–100" in shown(driver, "prm-error-name").text
    type_in(description_field(driver), "")
    for name, message in (("AB", "3–100"), ("   ", "Masukkan nama promosi")):
        type_in(shown(driver, "prm-form-name"), name)
        click(driver, "prm-form-submit")
        assert message in shown(driver, "prm-error-name").text
    assert provider.list(service) == []


@pytest.mark.parametrize("case_id,kind,values,estimates", [
    ("TC.PRM.002.006", "percentage", [1, 2, 89, 90], ["99.000", "98.000", "11.000", "10.000"]),
    ("TC.PRM.002.007", "percentage", [0, 91], None),
    ("TC.PRM.002.008", "fixed", [1_000, 1_001, 98_999, 99_000], ["99.000", "98.999", "1.001", "1.000"]),
    ("TC.PRM.002.009", "fixed", [999, 99_001], None),
], ids=["TC.PRM.002.006", "TC.PRM.002.007", "TC.PRM.002.008", "TC.PRM.002.009"])
def test_batas_diskon(driver, provider, service, case_id, kind, values, estimates):
    open_dashboard(driver, provider, service)
    if estimates is None:
        expected = "1% dan 90%" if kind == "percentage" else "99.000"
        create_form(driver)
        fill_create(driver, kind=kind)
        for value in values:
            type_in(shown(driver, "prm-form-discountValue"), str(value))
            click(driver, "prm-form-submit")
            assert expected in shown(driver, "prm-error-discountValue").text
        assert provider.list(service) == []
        return
    for value, estimate in zip(values, estimates, strict=True):
        create_form(driver)
        fill_create(driver, kind=kind, value=value, active=False)
        assert estimate in shown(driver, "prm-form-estimate").text
        click(driver, "prm-form-submit")
        gone(driver, "prm-form-dialog")
    assert {item["discountValue"] for item in provider.list(service)} == set(values)


@pytest.mark.parametrize("case_id,start_day,end_day,field,expected", [
    ("TC.PRM.003.013", 2, 1, "endDate", "sebelum tanggal mulai"),
    ("TC.PRM.003.014", -1, 1, "startDate", "hari ini (WIB)"),
], ids=["TC.PRM.003.013", "TC.PRM.003.014"])
def test_periode_invalid(driver, provider, service, case_id, start_day, end_day, field, expected):
    if start_day == -1:
        driver.execute_cdp_cmd("Emulation.setTimezoneOverride", {"timezoneId": "America/Los_Angeles"})
    open_dashboard(driver, provider, service)
    create_form(driver)
    fill_create(driver, start=date(start_day), end=date(end_day))
    click(driver, "prm-form-submit")
    assert expected in shown(driver, f"prm-error-{field}").text
    assert provider.list(service) == []


@tc(3, 15)
def test_periode_inklusif(driver, provider, service, case_id):
    open_dashboard(driver, provider, service)
    for last_day in (0, 363, 364):
        create_form(driver)
        fill_create(driver, end=date(last_day), active=False)
        click(driver, "prm-form-submit")
        gone(driver, "prm-form-dialog")
    assert {item["endDate"] for item in provider.list(service)} == {date(0), date(363), date(364)}


@tc(3, 16)
def test_periode_melebihi_batas(driver, provider, service, case_id):
    open_dashboard(driver, provider, service)
    create_form(driver)
    fill_create(driver, end=date(365))
    click(driver, "prm-form-submit")
    assert "365 hari kalender" in shown(driver, "prm-error-endDate").text
    assert provider.list(service) == []


@tc(4, 17)
def test_edit(driver, provider, service, case_id):
    item = provider.create(service, description="Deskripsi lama")
    open_dashboard(driver, provider, service)
    click(driver, f"prm-edit-{item['id']}")
    assert shown(driver, "prm-form-service-readonly").text == service["name"]
    assert shown(driver, "prm-form-name").get_property("value") == item["name"]
    assert shown(driver, "prm-form-discountValue").get_property("value") == "20"
    assert description_field(driver).get_property("value") == "Deskripsi lama"
    type_in(shown(driver, "prm-form-name"), "[E2E] Nama baru")
    click_label(driver, "prm-form-discount-fixed")
    type_in(shown(driver, "prm-form-discountValue"), "20000")
    click(driver, "prm-form-submit")
    gone(driver, "prm-form-dialog")
    driver.refresh()
    row = shown(driver, f"prm-row-{item['id']}")
    assert "[E2E] Nama baru" in row.text
    assert "20.000" in row.find_element(By.CSS_SELECTOR, ".prm-table__discount strong").text


@tc(4, 18)
def test_perpanjang(driver, provider, service, case_id):
    item = provider.create(service, endDate=date())
    open_dashboard(driver, provider, service)
    click(driver, f"prm-edit-{item['id']}")
    set_date(driver, "endDate", date(2))
    click(driver, "prm-form-submit")
    gone(driver, "prm-form-dialog")
    updated, = provider.list(service)
    assert updated["startDate"] == item["startDate"]
    assert updated["endDate"] == date(2)
    status(driver, item, "Aktif")


@tc(4, 19)
def test_jadwal_ulang(driver, provider, service, case_id):
    item = provider.create(service)
    open_dashboard(driver, provider, service)
    click(driver, f"prm-edit-{item['id']}")
    set_date(driver, "startDate", date(1))
    set_date(driver, "endDate", date(3))
    click(driver, "prm-form-submit")
    gone(driver, "prm-form-dialog")
    status(driver, item, "Terjadwal")


@tc(4, 20)
def test_buang_perubahan(driver, provider, service, case_id):
    item = provider.create(service)
    open_dashboard(driver, provider, service)
    click(driver, f"prm-edit-{item['id']}")
    click(driver, "prm-form-cancel")
    gone(driver, "prm-form-dialog")
    click(driver, f"prm-edit-{item['id']}")
    type_in(shown(driver, "prm-form-name"), "Belum disimpan")
    driver.switch_to.active_element.send_keys(Keys.ESCAPE)
    click(driver, "prm-discard-keep")
    assert shown(driver, "prm-form-name").get_property("value") == "Belum disimpan"
    click(driver, "prm-form-cancel")
    click(driver, "prm-discard-confirm")
    gone(driver, "prm-form-dialog")
    assert provider.list(service)[0]["name"] == item["name"]


@tc(4, 21)
def test_edit_periode_invalid(driver, provider, service, case_id):
    item = provider.create(service)
    open_dashboard(driver, provider, service)
    click(driver, f"prm-edit-{item['id']}")
    shown(driver, "prm-form-service-readonly")
    set_date(driver, "endDate", date(365))
    click(driver, "prm-form-submit")
    assert "365 hari kalender" in shown(driver, "prm-error-endDate").text
    unchanged, = provider.list(service)
    assert unchanged["endDate"] == item["endDate"]


def fail_fetch(driver, method, path, *, on_load=False):
    body = """
        const original = window.fetch;
        let hits = 0;
        const intercepted = async (resource, options) => {
            const url = new URL(resource instanceof Request ? resource.url : resource, location.href);
            const method = options?.method ?? (resource instanceof Request ? resource.method : 'GET');
            if (method.toUpperCase() === METHOD && url.pathname === PATH) {
                hits++;
                if (!ON_LOAD) window.fetch = original;
                await new Promise(resolve => setTimeout(resolve, 700));
                return new Response(JSON.stringify({ success: false, error: { code: 'REQUEST_FAILED', message: 'Uji gagal' } }),
                    { status: 503, headers: { 'Content-Type': 'application/json' } });
            }
            return original.call(window, resource, options);
        };
        window.fetch = intercepted;
        if (ON_LOAD) {
            window.releaseTpr56FetchFault = () => {
                if (window.fetch === intercepted) window.fetch = original;
                delete window.releaseTpr56FetchFault;
                return hits;
            };
        }
    """.replace("METHOD", json.dumps(method)).replace("PATH", json.dumps(path)).replace("ON_LOAD", json.dumps(on_load))
    if on_load:
        return driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": body})["identifier"]
    driver.execute_script(body)


@tc(4, 22)
def test_retry_simpan(driver, provider, service, case_id):
    item = provider.create(service)
    open_dashboard(driver, provider, service)
    click(driver, f"prm-edit-{item['id']}")
    type_in(shown(driver, "prm-form-name"), "[E2E] Simpan ulang")
    fail_fetch(driver, "PATCH", f"/api/promotions/{item['id']}")
    click(driver, "prm-form-submit")
    assert not shown(driver, "prm-form-submit").is_enabled()
    shown(driver, "prm-form-error")
    assert shown(driver, "prm-form-name").get_property("value") == "[E2E] Simpan ulang"
    click(driver, "prm-form-submit")
    gone(driver, "prm-form-dialog")
    assert provider.list(service)[0]["name"] == "[E2E] Simpan ulang"


@tc(5, 23)
def test_toggle(driver, provider, service, case_id):
    item = provider.create(service)
    open_dashboard(driver, provider, service)
    click(driver, f"prm-toggle-{item['id']}")
    status(driver, item, "Nonaktif")
    click(driver, f"prm-toggle-{item['id']}")
    status(driver, item, "Aktif")


@tc(5, 24)
def test_reaktivasi_invalid(driver, provider, service, services, case_id):
    inactive = provider.create(service, isActive=False)
    provider.create(service)
    open_dashboard(driver, provider, service)
    click(driver, f"prm-toggle-{inactive['id']}")
    wait(driver).until(EC.text_to_be_present_in_element((By.CSS_SELECTOR, ".toast-stack"), "Periode bertumpuk"))
    status(driver, inactive, "Nonaktif")
    second = services("Harga turun")
    bad_discount = provider.create(second, discountType="fixed", discountValue=90_000, isActive=False)
    provider.call("PATCH", f"/services/{second['id']}", json={"price": 90_999})
    open_dashboard(driver, provider, second)
    click(driver, f"prm-toggle-{bad_discount['id']}")
    wait(driver).until(EC.text_to_be_present_in_element((By.CSS_SELECTOR, ".toast-stack"), "nominal"))
    status(driver, bad_discount, "Nonaktif")


@tc(5, 25)
def test_toggle_periode_lampau(driver, provider, service, case_id):
    item = provider.create(service, endDate=date(), isActive=False)
    # Browser clock on the next WIB day; API/DB still run on their real clock.
    day_after = int(datetime.fromisoformat(date(1)).replace(tzinfo=WIB).timestamp() * 1000)
    driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": f"""
        const RealDate = Date;
        window.Date = class extends RealDate {{
            constructor(...args) {{ super(...(args.length ? args : [{day_after}])); }}
            static now() {{ return {day_after}; }}
        }};
    """})
    open_dashboard(driver, provider, service)
    shown(driver, f"prm-row-{item['id']}")
    status(driver, item, "Nonaktif")
    assert not driver.find_elements(*selector(f"prm-toggle-{item['id']}"))


@tc(5, 26)
def test_hapus_aktif_dikunci(driver, provider, service, case_id):
    item = provider.create(service, discountType="fixed", discountValue=90_000)
    open_dashboard(driver, provider, service)
    button = shown(driver, f"prm-delete-{item['id']}")
    assert not button.is_enabled()
    assert "masih aktif" in button.get_attribute("aria-label")
    provider.call("PATCH", f"/services/{service['id']}", json={"price": 90_999})
    driver.refresh()
    shown(driver, "prm-discount-invalid")
    assert not shown(driver, f"prm-delete-{item['id']}").is_enabled()
    click(driver, f"prm-toggle-{item['id']}")
    status(driver, item, "Nonaktif")


@tc(5, 27)
def test_batal_retry_hapus(driver, provider, service, case_id):
    item = provider.create(service, isActive=False)
    open_dashboard(driver, provider, service)
    click(driver, f"prm-delete-{item['id']}")
    click(driver, "prm-delete-cancel")
    shown(driver, f"prm-row-{item['id']}")
    click(driver, f"prm-delete-{item['id']}")
    fail_fetch(driver, "DELETE", f"/api/promotions/{item['id']}")
    click(driver, "prm-delete-confirm")
    shown(driver, "prm-delete-error")
    shown(driver, f"prm-row-{item['id']}")
    click(driver, "prm-delete-confirm")
    gone(driver, f"prm-row-{item['id']}")
    shown(driver, "prm-empty")


@tc(6, 29)
def test_overlap_buat_dan_edit(driver, provider, service, case_id):
    provider.create(service, name="[E2E] Jadwal X", startDate=date(2), endDate=date(4))
    other = provider.create(service, name="[E2E] Jadwal Y", startDate=date(6), endDate=date(8))
    open_dashboard(driver, provider, service)
    create_form(driver)
    fill_create(driver, end=date(2))
    click(driver, "prm-form-submit")
    assert "Jadwal X" in shown(driver, "prm-error-endDate").text
    click(driver, "prm-form-cancel")
    click(driver, "prm-discard-confirm")
    click(driver, f"prm-edit-{other['id']}")
    set_date(driver, "startDate", date(4))
    set_date(driver, "endDate", date(5))
    click(driver, "prm-form-submit")
    assert "Jadwal X" in shown(driver, "prm-error-endDate").text


@tc(6, 30)
def test_periode_bersebelahan(driver, provider, service, services, case_id):
    original = provider.create(service, startDate=date(2), endDate=date(4))
    other = services("Jasa lain")
    open_dashboard(driver, provider, service)
    create_form(driver)
    fill_create(driver, name=original["name"], start=date(5), end=date(6))
    click(driver, "prm-form-submit")
    gone(driver, "prm-form-dialog")
    create_form(driver)
    Select(shown(driver, "prm-form-serviceId")).select_by_value(other["id"])
    fill_create(driver, name=original["name"], start=date(2), end=date(4))
    click(driver, "prm-form-submit")
    gone(driver, "prm-form-dialog")
    assert len(provider.list(service)) == 2
    assert len(provider.list(other)) == 1


@tc(8, 40)
def test_badge_dan_preview_tanpa_login(driver, provider, customer, service, services, case_id):
    second = services("Nominal")
    items = [
        (service, provider.create(service), "20%", "80.000"),
        (second, provider.create(second, discountType="fixed", discountValue=25_000), "25.000", "75.000"),
    ]
    require_public(provider, service)
    login(driver, customer)
    for jasa, _, discount, _ in items:
        driver.get_log("performance")
        catalog(driver, jasa)
        badge = shown(driver, f"prm-search-badge-{jasa['id']}")
        assert discount in badge.text
        assert "100.000" in service_card(driver, jasa).text
        network = [json.loads(entry["message"])["message"] for entry in driver.get_log("performance")]
        assert not any(
            urlsplit(entry["params"]["request"]["url"]).path.endswith("/promotions")
            for entry in network if entry["method"] == "Network.requestWillBeSent"
        )
    driver.delete_all_cookies()
    for jasa, item, discount, estimate in items:
        preview(driver, jasa)
        shown(driver, f"prm-public-banner-{item['id']}")
        assert discount in shown(driver, "prm-public-discount").text
        assert "100.000" in shown(driver, "prm-public-base-price").text
        assert estimate in shown(driver, "prm-public-estimate").text
        assert "WIB" in shown(driver, "prm-public-period").text
        shown(driver, "prm-public-login")


@tc(8, 41)
def test_promo_tidak_layak(driver, provider, customer, service, case_id):
    require_public(provider, service)
    provider.create(service, startDate=date(4), endDate=date(5))
    provider.create(service, isActive=False)
    login(driver, customer)
    catalog(driver, service)
    service_card(driver, service)
    gone(driver, f"prm-search-badge-{service['id']}")
    driver.delete_all_cookies()
    preview(driver, service)
    shown(driver, "prm-public-empty")


@tc(8, 42)
def test_harga_berubah(driver, provider, customer, service, case_id):
    require_public(provider, service)
    item = provider.create(service, discountType="fixed", discountValue=90_000)
    login(driver, customer)
    catalog(driver, service)
    shown(driver, f"prm-search-badge-{service['id']}")
    provider.call("PATCH", f"/services/{service['id']}", json={"price": 90_999})
    catalog(driver, service)
    service_card(driver, service)
    gone(driver, f"prm-search-badge-{service['id']}")
    preview(driver, service)
    shown(driver, "prm-public-empty")
    open_dashboard(driver, provider, service)
    status(driver, item, "Aktif")
    shown(driver, "prm-discount-invalid")
    provider.call("PATCH", f"/services/{service['id']}", json={"price": 91_000})
    preview(driver, service)
    assert "1.000" in shown(driver, "prm-public-estimate").text
    login(driver, customer)
    catalog(driver, service)
    shown(driver, f"prm-search-badge-{service['id']}")


@tc(8, 43)
def test_jasa_tidak_publik(driver, provider, service, case_id):
    require_public(provider, service)
    item = provider.create(service)
    provider.call("PATCH", f"/services/{service['id']}", json={"isActive": False})
    preview(driver, service)
    shown(driver, "prm-public-not-found")
    preview(driver, {"id": str(uuid4())})
    shown(driver, "prm-public-not-found")
    provider.call("PATCH", f"/services/{service['id']}", json={"isActive": True})
    preview(driver, service)
    shown(driver, f"prm-public-banner-{item['id']}")


@tc(8, 44)
def test_regresi_saved_search(driver, provider, customer, service, case_id):
    require_public(provider, service)
    item = provider.create(service)
    name = "[E2E] Promo " + uuid4().hex[:10]
    login(driver, customer)
    try:
        catalog(driver, service)
        select = wait(driver).until(EC.element_to_be_clickable((By.ID, "service-search-category")))
        Select(select).select_by_value(service["categoryId"])
        shown(driver, f"prm-search-badge-{service['id']}")
        wait(driver).until(EC.element_to_be_clickable((By.XPATH, "//button[normalize-space()='Simpan Pencarian Ini']"))).click()
        wait(driver).until(EC.visibility_of_element_located((By.ID, "saved-search-name"))).send_keys(name)
        wait(driver).until(EC.element_to_be_clickable((By.CSS_SELECTOR, "[role='dialog'] button[type='submit']"))).click()
        wait(driver).until(EC.invisibility_of_element_located((By.ID, "saved-search-name")))

        use_search = By.XPATH, f"//*[normalize-space()='{name}']/ancestor::article//a[normalize-space()='Gunakan Pencarian']"
        for should_show_badge in (True, False):
            driver.get(f"{BASE_URL}/customer/saved-searches")
            wait(driver).until(EC.element_to_be_clickable(use_search)).click()
            wait(driver).until(EC.url_contains("/customer/services"))
            keyword = wait(driver).until(EC.visibility_of_element_located((By.ID, "service-search-keyword")))
            assert keyword.get_property("value") == service["name"]
            assert Select(driver.find_element(By.ID, "service-search-category")).first_selected_option.get_attribute("value") == service["categoryId"]
            service_card(driver, service)
            if should_show_badge:
                shown(driver, f"prm-search-badge-{service['id']}")
                provider.status(item, False)
            else:
                gone(driver, f"prm-search-badge-{service['id']}")
    finally:
        for search in customer.call("GET", "/saved-searches")["savedSearches"]:
            if search["name"] == name:
                customer.call("DELETE", f"/saved-searches/{search['id']}")


@pytest.fixture
def status_items(provider, service):
    return [
        provider.create(service, name="[E2E] Aktif"),
        provider.create(service, name="[E2E] Terjadwal jauh", startDate=date(7), endDate=date(8)),
        provider.create(service, name="[E2E] Hemat", startDate=date(4), endDate=date(5)),
        provider.create(service, name="[E2E] Nonaktif", description="kata hemat", isActive=False),
    ]


@tc(9, 45)
def test_urutan_status(driver, provider, service, status_items, case_id):
    open_dashboard(driver, provider, service)
    shown(driver, "prm-table")
    actual = [row.get_attribute("data-testid") for row in driver.find_elements(By.CSS_SELECTOR, "[data-testid^='prm-row-']")]
    assert actual == [f"prm-row-{status_items[index]['id']}" for index in [0, 2, 1, 3]]


@tc(9, 46)
def test_filter_pencarian(driver, provider, service, status_items, case_id):
    open_dashboard(driver, provider, service)
    for state, count in {"all": 4, "active": 1, "scheduled": 2, "expired": 0, "inactive": 1}.items():
        assert shown(driver, f"prm-count-{state}").text == str(count)
    click(driver, "prm-filter-scheduled")
    search = shown(driver, "prm-search")
    type_in(search, "  hEmAt  ")
    shown(driver, f"prm-row-{status_items[2]['id']}")
    gone(driver, f"prm-row-{status_items[1]['id']}")
    click(driver, "prm-filter-all")
    gone(driver, f"prm-row-{status_items[3]['id']}")
    type_in(search, "tidak ada")
    shown(driver, "prm-no-results")
    click(driver, "prm-reset-filters")
    assert shown(driver, "prm-result-count").text == "4 promosi"


def wait_for_service_promotion(driver, promo_id):
    row_id = f"prm-row-{promo_id}"
    unexpected_states = ("prm-services-error", "prm-list-error", "prm-no-services", "prm-empty")
    outcomes = By.CSS_SELECTOR, ", ".join(selector(testid)[1] for testid in (row_id, *unexpected_states))
    outcome = wait(driver).until(
        EC.visibility_of_element_located(outcomes),
        "Promo jasa kedua belum tampil dan tidak ada pesan gagal muat atau daftar kosong",
    )
    state = outcome.get_attribute("data-testid")
    assert state == row_id, f"Promo jasa kedua tidak tampil: {state}: {outcome.text}"


@tc(9, 47)
def test_pemilih_jasa_dan_reflow(driver, provider, service, services, case_id):
    second = services("Kedua", 200_000)
    item = provider.create(second)
    provider.create(service)
    open_dashboard(driver, provider, service)
    type_in(shown(driver, "prm-search"), "tidak ada")
    shown(driver, "prm-no-results")
    Select(shown(driver, "prm-service-select")).select_by_value(second["id"])
    wait(driver).until(lambda browser: parse_qs(urlsplit(browser.current_url).query).get("serviceId") == [second["id"]])
    wait_for_service_promotion(driver, item["id"])
    assert shown(driver, "prm-service-select").get_property("value") == second["id"]
    assert shown(driver, "prm-search").get_property("value") == ""
    assert "200.000" in shown(driver, "prm-base-price").text
    assert len(shown(driver, "prm-table").find_elements(By.CSS_SELECTOR, "thead th")) == 5
    driver.refresh()
    wait_for_service_promotion(driver, item["id"])
    assert Select(shown(driver, "prm-service-select")).first_selected_option.get_attribute("value") == second["id"]
    for width in (390, 320):
        driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", {"width": width, "height": 844, "deviceScaleFactor": 1, "mobile": True})
        Select(shown(driver, "prm-filter-mobile")).select_by_value("active")
        shown(driver, f"prm-row-{item['id']}")
        assert driver.execute_script("return document.documentElement.scrollWidth <= window.innerWidth")
    shown(driver, f"prm-edit-{item['id']}").send_keys(Keys.ENTER)
    shown(driver, "prm-form-dialog")


@tc(9, 48)
def test_state_kosong_dan_jasa_nonaktif(driver, provider, services, case_id):
    with requests.Session() as session:
        empty_provider = Api(session, "E2E_PROVIDER_EMPTY")
        empty_provider.login()
        login(driver, empty_provider)
        driver.get(BASE_URL + PROMO_PATH)
        shown(driver, "prm-create-service")
    service_item = services("Nonaktif", active=False)
    open_dashboard(driver, provider, service_item)
    shown(driver, "prm-empty-create")
    shown(driver, "prm-preview-unavailable")
    assert not shown(driver, "prm-preview").is_enabled()


@tc(9, 49)
def test_gagal_muat_dan_retry(driver, provider, service, case_id, record_property):
    promo = provider.create(service)
    login(driver, provider)
    for path, state in (("/api/services/mine", "services"), ("/api/promotions/mine", "list")):
        script = fail_fetch(driver, "GET", path, on_load=True)
        try:
            driver.get(f"{BASE_URL}{PROMO_PATH}?serviceId={service['id']}")
            shown(driver, f"prm-{state}-error")
        finally:
            # Dev rendering can request the same endpoint twice before the retry button is available.
            driver.execute_cdp_cmd("Page.removeScriptToEvaluateOnNewDocument", {"identifier": script})
            hits = driver.execute_script("return window.releaseTpr56FetchFault?.() ?? 0")
        record_property(f"{state}_simulated_failures", hits)
        assert hits > 0, f"Simulasi gagal tidak mengenai GET {path}"
        click(driver, f"prm-{state}-retry")
        gone(driver, f"prm-{state}-error")
        assert shown(driver, "prm-service-select").get_property("value") == service["id"]
        shown(driver, f"prm-row-{promo['id']}")


@tc(10, 50)
def test_sidebar(driver, provider, case_id):
    login(driver, provider)
    driver.get(f"{BASE_URL}/provider/dashboard")
    nav = shown(driver, "prm-nav")
    assert_promotions_menu_position(nav)
    nav.click()
    shown(driver, "prm-dashboard")
    assert shown(driver, "prm-nav").get_attribute("aria-current") == "page"
    driver.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", {
        "width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True,
    })
    driver.get(f"{BASE_URL}/provider/dashboard")
    wait(driver).until(EC.element_to_be_clickable((By.CSS_SELECTOR, "button[aria-controls='prov-drawer']"))).click()
    drawer_nav = By.CSS_SELECTOR, "#prov-drawer [data-testid='prm-nav']"
    nav = wait(driver).until(EC.element_to_be_clickable(drawer_nav))
    assert_promotions_menu_position(nav)
    nav.click()
    shown(driver, "prm-dashboard")
    assert driver.find_element(*drawer_nav).get_attribute("aria-current") == "page"


def assert_promotions_menu_position(nav):
    siblings = nav.find_element(By.XPATH, "..").find_elements(By.TAG_NAME, "a")
    labels = [element.text for element in siblings]
    position = labels.index("Promosi")
    assert labels[position - 1:position + 2] == ["Layanan Tambahan", "Promosi", "Portofolio"]
