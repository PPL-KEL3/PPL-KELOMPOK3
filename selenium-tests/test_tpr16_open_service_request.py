"""
TPR-16 / TPR-88: 34 Case ID UI-only dari TPR-146.

Seluruh aksi dan assertion CASE melalui UI nyata; tanpa cookie injection,
fetch stub atau setter React. Pengecualian persiapan fixture linked yang opt-in:
booking baru dibuat melalui API aplikasi bersesi Customer dan relasi dua record
baru diisi melalui trusted Supabase REST (pola fixture TPR-21). Bukan alur produk.
Helper health-check existing hanya memeriksa kesiapan infrastruktur.
JavaScript terbatas pada scroll dan observasi DOM (termasuk indikator pending).

Reuse TPR-4: konfigurasi, akun, login, Chrome factory, select-all key.
Reuse TPR-84: infrastructure fixture, exact native click, normalisasi teks.
Setiap tes memakai browser sendiri dan marker unik. Cleanup hanya membatalkan
request baru yang teridentifikasi milik tes ini; histori cancelled tetap ada.
Tidak mengubah Provider, request existing atau booking existing. Fixture baru
yang berhasil linked beserta booking-nya dipertahankan, bukan di-unlink/dihapus.
Jalankan berurutan dengan akun uji khusus, bukan akun pribadi/shared concurrent.

Config selenium-tests/.env existing: LOKA_BASE_URL, LOKA_API_URL,
E2E_WAIT_SECONDS, HEADLESS, E2E_CUSTOMER_A_EMAIL/PASSWORD.
Customer B untuk 017.002; 011.002 mencoba EMPTY, B, lalu A via UI tanpa menghapus
histori. 013.003 memakai E2E_PROVIDER_A (atau B) untuk UI TPR-17. 016.*
mencari linked request existing di layar A. Bila tidak ada, persiapan opsional:
E2E_OSR_PREPARE_LINKED=1 + SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY existing.
Key hanya untuk persiapan server-side lokal, tidak diberikan kepada browser.
Tanpa izin opt-in/key/slot jasa uji yang sah, case tetap BLOCKED.

Dari selenium-tests:
  .\\.venv\\Scripts\\python.exe -m pytest test_tpr16_open_service_request.py --collect-only -q
  .\\.venv\\Scripts\\python.exe -m pytest test_tpr16_open_service_request.py -v
  .\\.venv\\Scripts\\python.exe -m pytest test_tpr16_open_service_request.py -v -k TC.OSR.014.005

Screenshot gagal disimpan ke %LOCALAPPDATA%/Temp/opencode/tpr88-artifacts
(override E2E_ARTIFACT_DIR). Tidak menyimpan HTML/cookie/password.
Collection/compile bukan hasil browser. pytest SKIPPED beralasan BLOCKED bukan PASS.
Issue tetap TPR-16 / Arsyanova Dewanto; Scenario ID diturunkan dari Case ID.
"""

import os
import datetime as dt
import pathlib
import random
import re
import tempfile
import uuid
from urllib.parse import urlparse

import pytest
import requests
from selenium.common.exceptions import StaleElementReferenceException, WebDriverException
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from test_tpr4_saved_searches import (
    BASE_URL, WAIT, SELECT_ALL_KEY, env_account, login_ui, make_driver,
)
from test_tpr15_recurring_service_plan import click, norm, running_app
from test_tpr13_booking import API_URL, Api


PAGE = "/customer/open-requests"
FORM = ".request-form"
FIELDS = ("requirements", "location", "budget")
REQUIRED = {
    "requirements": "Jelaskan kebutuhan jasa Anda.",
    "location": "Isi lokasi atau area pengerjaan.",
    "budget": "Isi anggaran dalam Rupiah.",
}
ISSUE = "TPR-16 / Arsyanova Dewanto"
CASE_AC = {}


def tc(group, *numbers):
    ids = [f"TC.OSR.{group:03d}.{number:03d}" for number in numbers]
    for case_id in ids:
        CASE_AC[case_id] = {
            11: "AC-01", 12: "AC-01", 13: "AC-02", 14: "AC-03",
            15: "AC-04", 16: "AC-05", 17: "Pendukung akses UI", 18: "AC-01",
        }[group]
        if case_id == "TC.OSR.018.002":
            CASE_AC[case_id] = "AC-04"
    return pytest.mark.parametrize("case_id", ids, ids=ids)


class _Reports:
    @pytest.hookimpl(hookwrapper=True)
    def pytest_runtest_makereport(self, item, call):
        outcome = yield
        setattr(item, "_osr_" + outcome.get_result().when, outcome.get_result())


@pytest.fixture(scope="module", autouse=True)
def reports(request):
    plugin = _Reports()
    request.config.pluginmanager.register(plugin, "tpr88-ui-reports")
    yield
    request.config.pluginmanager.unregister(plugin)


@pytest.fixture(autouse=True)
def case_metadata(request):
    case_id = getattr(request.node, "callspec", None)
    if case_id:
        case_id = case_id.params.get("case_id", "")
        request.node.user_properties.extend([
            ("case_id", case_id), ("scenario_id", f"TS.OSR.{case_id.split('.')[2]}"),
            ("acceptance_criteria", CASE_AC.get(case_id, "")), ("issue", ISSUE),
        ])


def capture_failure(request, driver):
    report = getattr(request.node, "_osr_call", None)
    if not report or not report.failed or getattr(request.node, "_osr_evidence_saved", False):
        return
    # Never capture credentials on an authentication form.
    if urlparse(driver.current_url).path in {"/login", "/register"}:
        return
    default = pathlib.Path(os.getenv("LOCALAPPDATA", tempfile.gettempdir())) / "Temp" / "opencode" / "tpr88-artifacts"
    directory = pathlib.Path(os.getenv("E2E_ARTIFACT_DIR", str(default)))
    directory.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[^a-zA-Z0-9_.-]", "_", request.node.name)
    path = directory / f"{name}-{uuid.uuid4().hex[:6]}.png"
    driver.save_screenshot(str(path))
    request.node._osr_evidence_saved = True
    request.node.user_properties.append(("screenshot", str(path)))
    print(f"UI failure screenshot: {path}")


@pytest.fixture
def browser(running_app, request):
    try:
        driver = make_driver()
    except WebDriverException:
        pytest.skip("BLOCKED: Chrome/WebDriver tidak dapat disiapkan.")
    request.node.user_properties.append(("browser", driver.capabilities.get("browserVersion", "")))
    try:
        yield driver
    finally:
        try:
            capture_failure(request, driver)
        finally:
            driver.quit()


class RequestUI:
    def __init__(self, driver, account, case_id):
        self.driver = driver
        self.account = account
        self.logged_account = None
        self.wait = WebDriverWait(driver, WAIT, ignored_exceptions=(StaleElementReferenceException,))
        self.stem = f"[TPR88-{case_id}-{uuid.uuid4().hex[:10]}]"
        self.owned = set()
        self.attempts = set()
        self.success_before = set()
        self.login(account)
        self.before = self.headings()

    def login(self, account):
        if self.logged_account:
            self.logout()
        login_ui(self.driver, *account)
        self.logged_account = account
        self.open()

    def logout(self):
        click(self.driver, "Keluar")
        self.wait.until(lambda d: urlparse(d.current_url).path == "/login")
        self.logged_account = None

    def navigate(self, href):
        locator = (By.CSS_SELECTOR, f"a[href='{href}']")
        link = self.wait.until(EC.presence_of_element_located(locator))
        if not link.is_displayed():
            opener = self.driver.find_element(By.CSS_SELECTOR, "button[aria-label='Buka menu']")
            if opener.get_attribute("aria-expanded") != "true":
                opener.click()
            self.wait.until(EC.visibility_of_element_located(locator))
        click(self.driver, norm(self.driver.find_element(*locator).text))
        self.wait.until(lambda d: urlparse(d.current_url).path == href.split("#")[0])

    def open(self):
        self.navigate(PAGE)
        self.ready()

    def ready(self):
        self.wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "request-section")))
        self.wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, ".request-section > [role='status']"))
        errors = self.driver.find_elements(By.CSS_SELECTOR, ".request-notice--error")
        if errors:
            if "Schema permintaan terbuka belum tersedia" in errors[0].text:
                pytest.skip("BLOCKED: migration open_service_requests belum diterapkan.")
            if "Layanan permintaan belum dikonfigurasi" in errors[0].text:
                pytest.skip("BLOCKED: konfigurasi layanan permintaan belum tersedia.")
            pytest.fail("Halaman permintaan gagal dimuat: " + norm(errors[0].text))

    def refresh(self):
        self.driver.refresh()
        self.ready()

    def snapshots(self):
        # Read rendered card text in one round-trip; no app state or backend access.
        records = self.driver.execute_script("""
            return Array.from(document.querySelectorAll('.request-card')).map(card => ({
              heading: card.querySelector('h2').innerText,
              status: card.querySelector('.request-badge').innerText,
              details: Object.fromEntries(Array.from(card.querySelectorAll('dl > div')).map(
                row => [row.querySelector('dt').innerText, row.querySelector('dd').innerText])),
              buttons: Array.from(card.querySelectorAll('button')).map(b => b.innerText)
            }));
        """)
        for record in records:
            record["heading"] = norm(record["heading"])
            record["status"] = norm(record["status"])
            record["details"] = {norm(k): norm(v) for k, v in record["details"].items()}
            record["buttons"] = [norm(value) for value in record["buttons"]]
        assert len({r["heading"] for r in records}) == len(records), "Nomor kartu pendek ambigu."
        return records

    def headings(self):
        return {record["heading"] for record in self.snapshots()}

    def card(self, heading):
        def find(d):
            return next((card for card in d.find_elements(By.CSS_SELECTOR, ".request-card")
                         if norm(card.find_element(By.TAG_NAME, "h2").text) == heading), False)
        return self.wait.until(find, f"Kartu {heading} tidak ditemukan.")

    def snapshot(self, heading):
        self.card(heading)
        return next(r for r in self.snapshots() if r["heading"] == heading)

    def draft(self, suffix="", budget="250000"):
        return {
            "requirements": f"{self.stem} Perbaiki keran dapur bocor.{suffix}",
            "location": "Coblong, Bandung",
            "budget": budget,
        }

    def begin(self):
        click(self.driver, "Buat Permintaan Terbuka")
        self.wait.until(EC.visibility_of_element_located((By.ID, "request-requirements")))

    def set_field(self, field, value):
        element = self.driver.find_element(By.ID, "request-" + field)
        self.driver.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'});", element)
        element.click()
        element.send_keys(SELECT_ALL_KEY, "a")
        element.send_keys(Keys.BACKSPACE)
        if value:
            element.send_keys(value)
        return element

    def fill(self, data):
        for field in FIELDS:
            self.set_field(field, data[field])

    def values(self):
        return {field: self.driver.find_element(By.ID, "request-" + field).get_attribute("value") for field in FIELDS}

    @staticmethod
    def money(budget):
        return "Rp" + f"{int(budget):,}".replace(",", ".")

    def signature(self, data):
        try:
            price = self.money(data["budget"])
        except (ValueError, TypeError):
            price = None
        return (norm(data["requirements"]), norm(data["location"]), price)

    @staticmethod
    def record_signature(record):
        return (record["details"]["Kebutuhan jasa"], record["details"]["Lokasi / Area"],
                "".join(record["details"]["Anggaran"].split()))

    def submit(self, double=False):
        # A successful fixture creation may still have its toast on screen.
        # Reject only a NEW success notification from this submit attempt.
        self.success_before = {e.id for e in self.driver.find_elements(By.CSS_SELECTOR, ".toast--success")}
        if self.driver.find_element(By.ID, "request-form-title").text == "Buat Permintaan Terbuka":
            self.attempts.add(self.signature(self.values()))
        if double:
            button = self.driver.find_element(By.CSS_SELECTOR, FORM + " button[type='submit']")
            self.driver.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'});", button)
            ActionChains(self.driver).double_click(button).perform()
        else:
            click(self.driver, "Simpan Permintaan", self.driver.find_element(By.CSS_SELECTOR, FORM))

    def saved(self, notice):
        self.wait.until(EC.invisibility_of_element_located((By.ID, "request-requirements")))
        self.wait.until(lambda d: any(notice in e.text for e in d.find_elements(By.CSS_SELECTOR, ".toast--success")),
                        "Pesan berhasil yang sesuai belum tampil.")
        self.ready()

    def create(self, data=None):
        data = data or self.draft()
        self.begin()
        self.fill(data)
        self.submit()
        self.saved("Permintaan berhasil disimpan.")
        matches = [r for r in self.snapshots() if self.record_signature(r) == self.signature(data)
                   and r["heading"] not in self.before]
        assert len(matches) == 1, "Hasil create harus satu kartu baru yang sesuai isian."
        heading = matches[0]["heading"]
        self.owned.add(heading)
        result = {**data, "heading": heading, "status": "Terbuka"}
        self.assert_card(result)
        return result

    def assert_card(self, expected):
        actual = self.snapshot(expected["heading"])
        assert actual["details"]["Kebutuhan jasa"] == norm(expected["requirements"])
        assert actual["details"]["Lokasi / Area"] == norm(expected["location"])
        assert "".join(actual["details"]["Anggaran"].split()) == self.money(expected["budget"])
        assert actual["status"] == expected["status"]
        return actual

    def edit(self, data):
        click(self.driver, "Ubah permintaan", self.card(data["heading"]))
        self.wait.until(EC.visibility_of_element_located((By.ID, "request-requirements")))
        assert self.driver.find_element(By.ID, "request-form-title").text == "Ubah Permintaan"

    def close_form(self):
        click(self.driver, "Batal", self.driver.find_element(By.CSS_SELECTOR, FORM))
        self.wait.until(EC.invisibility_of_element_located((By.ID, "request-requirements")))
        self.ready()

    def dialog(self, data):
        trigger = click(self.driver, "Batalkan permintaan", self.card(data["heading"]))
        dialog = self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
        assert norm(data["requirements"]) in norm(dialog.text)
        assert dialog.find_element(By.TAG_NAME, "h2").text == "Batalkan permintaan"
        assert "Permintaan akan dibatalkan dan tidak dapat diubah lagi." in dialog.text
        assert "Status terakhir: Terbuka" in dialog.text
        return dialog, trigger

    def cancel(self, data):
        dialog, _ = self.dialog(data)
        click(self.driver, "Konfirmasi Batalkan permintaan", dialog)
        self.wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
        self.wait.until(lambda d: any("Status permintaan diperbarui: Dibatalkan." in e.text
                                     for e in d.find_elements(By.CSS_SELECTOR, ".toast--success")))
        self.ready()
        data["status"] = "Dibatalkan"
        self.assert_card(data)

    def field_error(self, field, message):
        error = self.wait.until(EC.visibility_of_element_located((By.ID, "request-error-" + field)))
        assert message in error.text
        assert self.driver.find_element(By.ID, "request-" + field).get_attribute("aria-invalid") == "true"
        new_success = [e.text for e in self.driver.find_elements(By.CSS_SELECTOR, ".toast--success")
                       if e.id not in self.success_before]
        assert not new_success, f"Input gagal menampilkan notifikasi sukses baru: {new_success}"

    def no_new_cards(self, before):
        self.close_form()
        self.refresh()
        assert self.headings() == before, "Percobaan tidak valid/dibatalkan menghasilkan kartu baru."

    def cleanup(self):
        if not self.attempts and not self.owned:
            return
        if self.logged_account != self.account:
            self.login(self.account)
        self.driver.get(BASE_URL + PAGE)
        self.ready()
        for record in self.snapshots():
            if (record["heading"] not in self.before
                    and self.record_signature(record) in self.attempts):
                self.owned.add(record["heading"])
        for heading in sorted(self.owned):
            record = self.snapshot(heading)
            if record["status"] == "Terbuka":
                click(self.driver, "Batalkan permintaan", self.card(heading))
                dialog = self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
                click(self.driver, "Konfirmasi Batalkan permintaan", dialog)
                self.wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
                self.ready()
                self.wait.until(lambda d: self.snapshot(heading)["status"] == "Dibatalkan",
                                "Cleanup UI gagal membatalkan request tes.")


def managed_page(browser, account, request):
    page = RequestUI(browser, account, request.node.callspec.params["case_id"])
    try:
        yield page
    finally:
        capture_failure(request, browser)
        page.cleanup()


@pytest.fixture
def ui(browser, request):
    yield from managed_page(browser, env_account("E2E_CUSTOMER_A"), request)


@pytest.fixture
def empty_ui(browser, request):
    for prefix in ("E2E_CUSTOMER_EMPTY", "E2E_CUSTOMER_B", "E2E_CUSTOMER_A"):
        account = (os.getenv(prefix + "_EMAIL"), os.getenv(prefix + "_PASSWORD"))
        if not all(account):
            continue
        page = RequestUI(browser, account, request.node.callspec.params["case_id"])
        if not page.snapshots():
            yield page
            return
        page.logout()
    pytest.skip("BLOCKED TC.OSR.011.002: belum ada akun Customer tanpa histori permintaan; tidak menghapus data existing.")


@tc(11, 1)
def test_open_customer_requests(ui, case_id):
    assert ui.driver.find_element(By.TAG_NAME, "h1").text == "Permintaan Jasa Terbuka"
    assert ui.driver.find_element(By.CSS_SELECTOR, f"a[href='{PAGE}']").get_attribute("aria-current") == "page"


@tc(11, 2)
def test_empty_state_first_request(empty_ui, case_id):
    ui = empty_ui
    assert ui.driver.find_element(By.CSS_SELECTOR, ".request-empty h2").text == "Belum ada permintaan jasa terbuka."
    click(ui.driver, "Buat Permintaan Pertama")
    ui.wait.until(EC.visibility_of_element_located((By.ID, "request-requirements")))
    assert ui.driver.find_element(By.ID, "request-form-title").text == "Buat Permintaan Terbuka"
    for field in FIELDS:
        assert ui.driver.find_element(By.ID, "request-" + field).is_displayed()
    ui.close_form()


@tc(11, 3)
def test_create_form_labels_and_hints(ui, case_id):
    ui.begin()
    for field, label in zip(FIELDS, ("Kebutuhan jasa *", "Lokasi / Area pengerjaan *", "Anggaran (Rp) *")):
        assert norm(ui.driver.find_element(By.CSS_SELECTOR, f"label[for='request-{field}']").text) == label
        assert ui.driver.find_element(By.ID, "request-" + field).get_attribute("required")
        assert ui.driver.find_element(By.ID, "request-hint-" + field).is_displayed()
    assert ui.driver.find_element(By.CSS_SELECTOR, FORM + " button[type='submit']").text == "Simpan Permintaan"
    assert ui.driver.find_element(By.CSS_SELECTOR, FORM + " .booking-secondary").text == "Batal"
    ui.close_form()


@tc(11, 4)
def test_cancel_unsaved_create(ui, case_id):
    before = ui.headings()
    ui.begin()
    ui.fill(ui.draft())
    ui.no_new_cards(before)


@pytest.mark.alur_utama
@tc(12, 1, 11)
def test_create_valid_request_and_zero_budget(ui, case_id):
    expected = ui.create(ui.draft(budget="0" if case_id.endswith(".011") else "250000"))
    ui.refresh()
    ui.assert_card(expected)


@tc(12, 2, 3, 4, 5, 6, 7, 8, 9, 10)
def test_create_validation_keeps_list_unchanged(ui, case_id):
    number = int(case_id.rsplit(".", 1)[1])
    data = ui.draft()
    field, value, message = {
        2: ("requirements", "", REQUIRED["requirements"]),
        3: ("location", "", REQUIRED["location"]),
        4: ("budget", "", REQUIRED["budget"]),
        5: ("requirements", "  \n  ", REQUIRED["requirements"]),
        6: ("location", "   ", REQUIRED["location"]),
        7: ("budget", "-1", "Gunakan nominal Rupiah bulat"),
        8: ("budget", "250000.5", "Gunakan nominal Rupiah bulat"),
        9: ("requirements", (ui.stem + "x" * 3001)[:3001], "maksimal 3000 karakter"),
        10: ("location", (ui.stem + "x" * 256)[:256], "maksimal 255 karakter"),
    }[number]
    data[field] = value
    # A unique second field identifies only this attempted request if a product
    # bug were to accept a blank requirements field.
    if field == "requirements" and not value.strip():
        data["location"] = "Coblong " + ui.stem
    before = ui.headings()
    ui.begin()
    ui.fill(data)
    element = ui.driver.find_element(By.ID, "request-" + field)
    entered = element.get_attribute("value")
    if entered != value and number in (9, 10):
        limit = element.get_attribute("maxlength")
        assert limit and int(limit) >= 0 and len(entered) == int(limit) < len(value), "Perubahan input bukan pembatasan panjang yang terverifikasi."
    else:
        if number in (7, 8) and entered != value:
            assert ui.driver.execute_script("return arguments[0].validity.badInput;", element), "Browser mengubah makna nominal tanpa feedback."
            message = REQUIRED["budget"]
        ui.submit()
        ui.field_error(field, message)
    ui.no_new_cards(before)


@tc(13, 1, 2)
def test_card_information_and_reopen_persistence(ui, case_id):
    expected = ui.create()
    before = ui.assert_card(expected)
    if case_id.endswith(".002"):
        ui.refresh()
        ui.navigate("/customer/services")
        ui.open()
        assert ui.assert_card(expected) == before


@tc(13, 3)
def test_relevant_provider_visibility(ui, case_id, request):
    """Verify actual cross-role visibility, not just Customer persistence.

    TPR-17 currently exposes all open requests to Providers, without a
    category/location filter. Do not invent matching rules in the test.
    A separate browser keeps Customer ownership and cleanup intact.
    """
    provider = next((
        (os.getenv(prefix + "_EMAIL"), os.getenv(prefix + "_PASSWORD"))
        for prefix in ("E2E_PROVIDER_A", "E2E_PROVIDER_B")
        if os.getenv(prefix + "_EMAIL") and os.getenv(prefix + "_PASSWORD")
    ), None)
    if not provider:
        pytest.skip("BLOCKED AC-02: isi akun uji E2E_PROVIDER_A_EMAIL/PASSWORD atau E2E_PROVIDER_B_EMAIL/PASSWORD.")
    driver = make_driver()
    try:
        expected = ui.create()
        driver.get(BASE_URL + "/login")
        wait = WebDriverWait(driver, WAIT, ignored_exceptions=(StaleElementReferenceException,))
        email = wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "input[type='email']")))
        email.send_keys(provider[0])
        driver.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys(provider[1])
        click(driver, "Masuk")
        wait.until(lambda d: urlparse(d.current_url).path.startswith("/provider/"))
        route = "/provider/dashboard/open-requests"
        link = wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR, f"a[href='{route}']")))
        driver.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'});", link)
        link.click()
        wait.until(lambda d: urlparse(d.current_url).path == route)
        wait.until(EC.text_to_be_present_in_element((By.TAG_NAME, "h1"), "Permintaan Jasa Terbuka"))

        def matching_card(d):
            errors = d.find_elements(By.XPATH, "//p[normalize-space()='Gagal Memuat Permintaan Terbuka']")
            assert not errors, "UI Provider gagal memuat permintaan; periksa migration/layanan TPR-17."
            cards = [c for c in d.find_elements(By.CSS_SELECTOR, "article[data-testid^='open-request-card-']")
                     if any(norm(p.text) == norm(expected["requirements"])
                            for p in c.find_elements(By.TAG_NAME, "p"))]
            assert len(cards) <= 1, "Permintaan Customer tampil ganda pada Provider."
            return cards[0] if cards else False

        def assert_provider_card():
            card = wait.until(matching_card, "Permintaan Customer baru tidak terlihat pada UI Provider.")
            full_id = card.get_attribute("data-testid").removeprefix("open-request-card-")
            assert expected["heading"] == "Permintaan #" + full_id[:8]
            assert "Lokasi: " + expected["location"] in card.text
            assert ui.money(expected["budget"]) in "".join(card.find_element(By.TAG_NAME, "h3").text.split())
            assert any(norm(s.text) == "Terbuka" for s in card.find_elements(By.TAG_NAME, "span"))
            button = card.find_element(By.CSS_SELECTOR, f"button[data-testid='create-offer-btn-{full_id}']")
            assert button.is_displayed() and button.is_enabled()
            assert norm(button.text) == "Ajukan Penawaran"

        assert_provider_card()
        driver.refresh()
        assert_provider_card()
        ui.refresh()
        ui.assert_card(expected)
    except Exception:
        # The call report is not available yet inside the test; capture only a
        # non-authentication screen, never the typed Provider credentials.
        if urlparse(driver.current_url).path not in {"/login", "/register"}:
            directory = pathlib.Path(os.getenv("E2E_ARTIFACT_DIR", str(
                pathlib.Path(tempfile.gettempdir()) / "opencode" / "tpr88-artifacts")))
            directory.mkdir(parents=True, exist_ok=True)
            path = directory / f"{case_id}-provider-{uuid.uuid4().hex[:6]}.png"
            driver.save_screenshot(str(path))
            request.node.user_properties.append(("provider_screenshot", str(path)))
        raise
    finally:
        driver.quit()


@tc(14, 1, 2, 3, 4)
def test_edit_prefill_save_cancel_and_required_fields(ui, case_id):
    number = int(case_id.rsplit(".", 1)[1])
    expected = ui.create()
    before = ui.assert_card(expected)
    ui.edit(expected)
    assert ui.values() == {field: expected[field] for field in FIELDS}
    if number == 1:
        ui.close_form()
    elif number in (2, 3):
        changed = {**ui.draft(" diperbarui", "300000"), "location": "Dago, Bandung"}
        ui.fill(changed)
        if number == 2:
            ui.submit()
            ui.saved("Permintaan berhasil diperbarui.")
            expected.update(changed)
            ui.refresh()
            ui.assert_card(expected)
        else:
            ui.close_form()
            ui.edit(expected)
            assert ui.values() == {field: expected[field] for field in FIELDS}
            ui.close_form()
            assert ui.assert_card(expected) == before
    else:
        for index, field in enumerate(FIELDS):
            if index:
                ui.edit(expected)
            ui.set_field(field, "")
            ui.submit()
            ui.field_error(field, REQUIRED[field])
            ui.close_form()
            ui.refresh()
            assert ui.assert_card(expected) == before, f"Edit invalid mengubah data: {field}"


@pytest.mark.alur_utama
@tc(14, 5)
def test_stale_edit_in_two_real_tabs(ui, case_id):
    expected = ui.create()
    first = ui.driver.current_window_handle
    ui.edit(expected)
    stale = ui.draft(" draft tab pertama", "999000")
    ui.fill(stale)
    ui.driver.switch_to.new_window("tab")
    second = ui.driver.current_window_handle
    try:
        ui.driver.get(BASE_URL + "/customer/dashboard")
        ui.open()
        ui.edit(expected)
        ui.set_field("budget", "300000")
        ui.submit()
        ui.saved("Permintaan berhasil diperbarui.")
        expected["budget"] = "300000"
        ui.assert_card(expected)
        ui.driver.switch_to.window(first)
        ui.submit()
        ui.wait.until(lambda d: any("Versi permintaan berubah" in e.text
                                   for e in d.find_elements(By.CSS_SELECTOR, FORM + " [role='alert']")))
        ui.wait.until(lambda d: "Izin atau status permintaan berubah" in d.find_element(By.CLASS_NAME, "request-form-card").text)
        assert ui.values() == stale, "Draft lama hilang ketika konflik."
        assert not ui.driver.find_element(By.CSS_SELECTOR, FORM + " button[type='submit']").is_enabled()
        ui.close_form()
        ui.refresh()
        ui.assert_card(expected)
    finally:
        if second in ui.driver.window_handles:
            ui.driver.switch_to.window(second)
            ui.driver.close()
        ui.driver.switch_to.window(first)


@tc(15, 1, 2, 3, 4)
def test_cancellation_dialog_return_confirm_and_locked_actions(ui, case_id):
    number = int(case_id.rsplit(".", 1)[1])
    expected = ui.create()
    before = ui.assert_card(expected)
    if number in (1, 2):
        dialog, _ = ui.dialog(expected)
        assert any(b.text == "Konfirmasi Batalkan permintaan" for b in dialog.find_elements(By.TAG_NAME, "button"))
        click(ui.driver, "Kembali", dialog)
        ui.wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
        ui.refresh()
        assert ui.assert_card(expected) == before
    else:
        ui.cancel(expected)
        ui.refresh()
        actual = ui.assert_card(expected)
        if number == 4:
            assert "Ubah permintaan" not in actual["buttons"]
            assert "Batalkan permintaan" not in actual["buttons"]
            assert "sudah dibatalkan" in ui.card(expected["heading"]).text


def prepare_linked_fixture(ui):
    """Trusted setup only; assertions for 016.* remain browser/UI assertions.

    Never patch a booking or an existing request. The authoritative FK is set
    only on this invocation's newly UI-created request, for its newly created
    same-Customer booking. The DB trigger sets status=booked; no bypass/disable.
    """
    if os.getenv("E2E_OSR_PREPARE_LINKED") != "1":
        pytest.skip(
            "BLOCKED AC-05: belum ada linked request A di UI. Untuk menyiapkan "
            "fixture baru, opt-in E2E_OSR_PREPARE_LINKED=1 dengan trusted fixture key."
        )
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        pytest.skip("BLOCKED fixture AC-05: SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY belum diisi; jangan kirim key melalui chat/browser.")
    app = Api(*ui.account)
    trusted = requests.Session()
    trusted.headers.update({
        "apikey": key, "Authorization": f"Bearer {key}",
        "Content-Type": "application/json", "Prefer": "return=representation",
    })
    request_id = booking_id = None
    link_confirmed = False

    def trusted_read(params):
        response = trusted.get(url + "/rest/v1/open_service_requests", params=params, timeout=30)
        assert response.ok, f"Pembacaan fixture tepercaya gagal (HTTP {response.status_code}); detail rahasia tidak dicetak."
        return response.json()

    def release_unlinked_booking():
        # On partial setup failure, cancel only this invocation's own new
        # unconfirmed booking via its actual UI. Keep accepted or linked records.
        if not booking_id or link_confirmed:
            return
        if request_id:
            try:
                rows = trusted_read({"id": f"eq.{request_id}", "select": "booking_id", "limit": "1"})
            except Exception:
                # Unknown commit outcome: do not risk cancelling a linked booking.
                print("Fixture setup outcome belum dapat diverifikasi; booking baru dipertahankan untuk pemeriksaan manual.")
                return
            if rows and rows[0]["booking_id"] == booking_id:
                return
        ui.driver.get(BASE_URL + "/customer/booking/" + booking_id)
        detail = ui.wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "booking-detail-card")))
        if detail.find_element(By.CLASS_NAME, "booking-status").text == "Menunggu Konfirmasi Penyedia":
            click(ui.driver, "Batalkan Booking", detail)
            ui.wait.until(EC.alert_is_present()).accept()
            ui.wait.until(lambda d: d.find_element(By.CSS_SELECTOR, ".booking-detail-card .booking-status").text == "Dibatalkan")

    try:
        # Preflight before creating records. Match the existing TPR-21 trusted
        # REST pattern, but never include response bodies/keys in failure output.
        trusted_read({"select": "id", "limit": "0"})
        owner = app.me()["id"]
        services = [s for s in app.call("GET", "/services")["services"]
                    if s.get("isActive") and s["name"].startswith("[E2E]")]
        if not services:
            pytest.skip("BLOCKED fixture AC-05: belum ada jasa publik aktif berlabel [E2E]; tidak memakai jasa pengguna sembarang.")
        today = max(dt.date.today(), dt.datetime.now(dt.timezone.utc).date())
        start = today + dt.timedelta(days=random.randint(45, 120))
        end = start + dt.timedelta(days=30)
        choice = None
        for service in services:
            response = app.session.get(
                API_URL + f"/providers/{service['providerId']}/availability",
                params={"from": start.isoformat(), "to": end.isoformat()}, timeout=30,
            )
            if response.status_code == 404:
                continue
            assert response.ok, "Ketersediaan jasa fixture gagal dibaca, bukan dianggap slot kosong."
            for day in response.json()["data"]["availability"]["days"]:
                available = [slot for slot in day["slots"] if slot["status"] == "available"]
                if day["isOpen"] and not day["isDayOff"] and available:
                    choice = (service, day["date"], available[0]["time"])
                    break
            if choice:
                break
        if not choice:
            pytest.skip("BLOCKED fixture AC-05: tidak ada slot nyata tersedia pada jasa [E2E] dalam jendela tanggal uji.")
        service, date, time = choice
        existing_booking_ids = {b["id"] for b in app.call("GET", "/bookings/mine")["bookings"]}
        expected = ui.create(ui.draft(" Fixture linked-booking"))
        rows = trusted_read({
            "requirements": "eq." + expected["requirements"],
            "customer_id": f"eq.{owner}",
            "select": "id,customer_id,status,booking_id,version",
            "limit": "2",
        })
        assert len(rows) == 1, "Request baru fixture harus dapat diidentifikasi tepat."
        row = rows[0]
        request_id = row["id"]
        assert expected["heading"] == "Permintaan #" + request_id[:8]
        assert row["status"] == "open" and row["booking_id"] is None and row["version"] == 1
        booking = app.call("POST", "/bookings", json={
            "serviceId": service["id"], "packageId": None,
            "workDate": date, "workTime": time,
        })["booking"]
        booking_id = booking["id"]
        assert booking_id not in existing_booking_ids and booking["customerId"] == owner
        assert booking["status"] == "pending_provider_confirmation"
        response = trusted.patch(
            url + "/rest/v1/open_service_requests",
            params={
                "id": f"eq.{request_id}", "customer_id": f"eq.{owner}",
                "status": "eq.open", "booking_id": "is.null",
                "version": f"eq.{row['version']}",
                "select": "id,customer_id,status,booking_id,version",
            },
            json={"booking_id": booking_id}, timeout=30,
        )
        assert response.ok, f"Pengaitan fixture ditolak (HTTP {response.status_code}); tidak menonaktifkan guard."
        linked = response.json()
        assert len(linked) == 1 and linked[0]["id"] == request_id
        assert linked[0]["booking_id"] == booking_id and linked[0]["status"] == "booked"
        assert linked[0]["version"] == row["version"] + 1
        link_confirmed = True
        # Return to the ordinary authenticated UI for the actual test.
        ui.refresh()
        expected["status"] = "Terikat booking"
        ui.assert_card(expected)
        print(f"Fixture baru dipertahankan: request {request_id}, booking {booking_id}.")
    finally:
        try:
            release_unlinked_booking()
        finally:
            trusted.close()
            app.session.close()


@tc(16, 1, 2)
def test_existing_linked_request_ui_and_booking_navigation(ui, case_id):
    linked = [r for r in ui.snapshots() if r["status"] == "Terikat booking"]
    if not linked:
        prepare_linked_fixture(ui)
        linked = [r for r in ui.snapshots() if r["status"] == "Terikat booking"]
    assert linked, "Fixture linked tidak tampil pada UI Customer pemilik."
    before = linked[0]
    card = ui.card(before["heading"])
    assert "Ubah permintaan" not in before["buttons"] and "Batalkan permintaan" not in before["buttons"]
    assert "booking" in card.text.lower()
    link = card.find_element(By.LINK_TEXT, "Lihat booking terkait")
    href = link.get_attribute("href")
    path = urlparse(href).path
    assert re.fullmatch(r"/customer/booking/[0-9a-fA-F-]{36}", path)
    if case_id.endswith(".002"):
        click(ui.driver, "Lihat booking terkait", card)
        detail = ui.wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "booking-detail-card")))
        assert urlparse(ui.driver.current_url).path == path
        # The booking eyebrow is visually uppercased by CSS; UUID identity is
        # case-insensitive and the full route must still match exactly above.
        assert path.rsplit("/", 1)[1][:8].lower() in detail.find_element(By.CLASS_NAME, "booking-eyebrow").text.lower()
        booking_before = {
            "identity": detail.find_element(By.CLASS_NAME, "booking-eyebrow").text,
            "status": detail.find_element(By.CLASS_NAME, "booking-status").text,
            "service": detail.find_element(By.TAG_NAME, "h2").text,
            "details": {norm(r.find_element(By.TAG_NAME, "dt").text): norm(r.find_element(By.TAG_NAME, "dd").text)
                        for r in detail.find_elements(By.CSS_SELECTOR, "dl > div")},
        }
        assert booking_before["status"] and booking_before["service"]
        assert booking_before["details"]["Tanggal pengerjaan"] and booking_before["details"]["Waktu pengerjaan"]
        ui.driver.get(BASE_URL + "/customer/dashboard")
        ui.open()
    ui.refresh()
    assert ui.snapshot(before["heading"]) == before
    if case_id.endswith(".002"):
        click(ui.driver, "Lihat booking terkait", ui.card(before["heading"]))
        detail = ui.wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "booking-detail-card")))
        assert urlparse(ui.driver.current_url).path == path
        assert {
            "identity": detail.find_element(By.CLASS_NAME, "booking-eyebrow").text,
            "status": detail.find_element(By.CLASS_NAME, "booking-status").text,
            "service": detail.find_element(By.TAG_NAME, "h2").text,
            "details": {norm(r.find_element(By.TAG_NAME, "dt").text): norm(r.find_element(By.TAG_NAME, "dd").text)
                        for r in detail.find_elements(By.CSS_SELECTOR, "dl > div")},
        } == booking_before, "Booking terkait berubah setelah navigasi ulang."


@tc(17, 1)
def test_logged_out_route_then_customer_login(browser, case_id):
    browser.get(BASE_URL + PAGE)
    wait = WebDriverWait(browser, WAIT)
    wait.until(lambda d: urlparse(d.current_url).path == "/login")
    assert not browser.find_elements(By.CSS_SELECTOR, ".request-card")
    ui = RequestUI(browser, env_account("E2E_CUSTOMER_A"), case_id)
    assert ui.driver.find_element(By.TAG_NAME, "h1").text == "Permintaan Jasa Terbuka"


@tc(17, 2)
def test_customer_lists_follow_actual_ui_login(ui, case_id):
    second = env_account("E2E_CUSTOMER_B")
    assert second[0].strip().lower() != ui.account[0].strip().lower(), "Customer B harus berbeda dari A."
    expected = ui.create()
    before = ui.assert_card(expected)
    ui.login(second)
    assert not any(r["details"]["Kebutuhan jasa"] == norm(expected["requirements"]) for r in ui.snapshots())
    ui.login(ui.account)
    assert ui.assert_card(expected) == before


@tc(18, 1)
def test_mobile_navigation_and_form_layout(ui, case_id):
    ui.driver.set_window_size(390, 844)
    ui.driver.get(BASE_URL + "/customer/dashboard")
    ui.open()
    assert ui.driver.execute_script("return document.documentElement.scrollWidth <= innerWidth;")
    ui.begin()
    ui.fill(ui.draft())
    for field in FIELDS:
        element = ui.driver.find_element(By.ID, "request-" + field)
        assert element.is_displayed()
        assert ui.driver.execute_script(
            "const r=arguments[0].getBoundingClientRect(); return r.left>=0 && r.right<=innerWidth;", element)
    for label in ("Simpan Permintaan", "Batal"):
        assert any(b.is_displayed() and b.is_enabled() and b.text == label
                   for b in ui.driver.find_elements(By.CSS_SELECTOR, FORM + " button"))
    assert ui.driver.execute_script("return document.documentElement.scrollWidth <= innerWidth;")
    ui.close_form()
    expected = ui.create()
    ui.assert_card(expected)
    assert ui.driver.execute_script("return document.documentElement.scrollWidth <= innerWidth;")


@tc(18, 2)
def test_keyboard_dialog_escape_and_focus_return(ui, case_id):
    expected = ui.create()
    before = ui.assert_card(expected)
    dialog, trigger = ui.dialog(expected)
    assert ui.driver.execute_script("return arguments[0].matches(':modal');", dialog)
    ui.wait.until(lambda d: d.execute_script("return arguments[0].contains(document.activeElement);", dialog))
    for _ in range(3):
        ActionChains(ui.driver).send_keys(Keys.TAB).perform()
        # Chrome native dialogs may expose BODY at the cycle boundary.
        # A further genuine Tab must return inside, never a background control.
        if ui.driver.switch_to.active_element.tag_name.lower() == "body":
            ActionChains(ui.driver).send_keys(Keys.TAB).perform()
        assert ui.driver.execute_script("return arguments[0].contains(document.activeElement);", dialog)
    ActionChains(ui.driver).send_keys(Keys.ESCAPE).perform()
    ui.wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
    ui.wait.until(lambda d: d.switch_to.active_element == trigger)
    assert ui.assert_card(expected) == before


@tc(18, 3)
def test_repeated_submit_shows_pending_and_one_card(ui, case_id):
    expected = ui.draft()
    before = ui.headings()
    ui.begin()
    ui.fill(expected)
    # Observe only rendered UI, without network throttling or replacing fetch.
    ui.driver.execute_script("""
        window.__tpr88Pending = [];
        window.__tpr88Observer = new MutationObserver(() => {
          const b = document.querySelector('.request-form button[type=submit]');
          if (b) window.__tpr88Pending.push({disabled:b.disabled, text:b.innerText});
        });
        window.__tpr88Observer.observe(document.querySelector('.request-form'),
          {subtree:true, attributes:true, childList:true, characterData:true});
    """)
    try:
        ui.submit(double=True)
        ui.saved("Permintaan berhasil disimpan.")
        states = ui.driver.execute_script("return window.__tpr88Pending;")
        assert any(s["disabled"] and "Menyimpan" in s["text"] for s in states), "Indikator pending/disabled tidak teramati."
        ui.refresh()
        matches = [r for r in ui.snapshots() if ui.record_signature(r) == ui.signature(expected)]
        assert len(matches) == 1, "Klik ganda menghasilkan nol atau lebih dari satu kartu dengan marker tes."
        assert ui.headings() - before == {matches[0]["heading"]}
        ui.owned.add(matches[0]["heading"])
        ui.assert_card({**expected, "heading": matches[0]["heading"], "status": "Terbuka"})
    finally:
        ui.driver.execute_script("if(window.__tpr88Observer) window.__tpr88Observer.disconnect();")
