"""
TPR-15 / TPR-84 — Pengujian pengelolaan rencana jasa berulang.

Acuan: docs/test-cases/TPR-15-recurring-service-plan.md (TPR-145, versi UI).
33 item pytest / 32 Case ID: TC-RECUR-15 memiliki variasi create dan edit.
Login, create, edit, cancel, persistence, dan assertion bisnis melalui UI nyata.
Tidak ada fetch stub, mock Customer, atau bypass login.

Reuse helper TPR-4 (login/WebDriver/env) dan TPR-13 (Api/native React input).
API hanya membaca fixture/ketersediaan/ID cleanup, serta membatalkan plan baru
yang dibuat test ini saat teardown. Tidak mengubah provider, jasa, paket,
booking existing, pembayaran, atau plan yang sudah ada. Booking pending baru
dibatalkan saat cleanup jika tes linked-booking gagal sebelum konfirmasi.
Cancelled plan tetap di histori:
hard delete memang tidak disediakan. Gunakan akun khusus; jalankan berurutan.

Config existing selenium-tests/.env:
  LOKA_BASE_URL, LOKA_API_URL, E2E_WAIT_SECONDS, HEADLESS,
  E2E_CUSTOMER_A_EMAIL/PASSWORD; Customer B untuk TC-RECUR-32.
  Opsional E2E_CUSTOMER_EMPTY_EMAIL/PASSWORD khusus empty state.
Jasa publik/provider terverifikasi, slot tersedia dan migration TPR-82 diperlukan.
TC-RECUR-02 memilih akun tanpa plan: EMPTY (jika diisi), lalu A/B yang kosong.
Tes empty state tidak menyimpan plan sehingga akun tersebut tetap kosong.
TC-RECUR-26/27 memerlukan booking accepted existing; tidak dibuat secara paksa.
TC-RECUR-29/30 memerlukan migration recurring_plan_bookings serta Provider A/B
yang memiliki jasa publik dan slot tersedia. Booking dibuat/dikonfirmasi via UI;
booking terkonfirmasi hasil tes tetap disimpan, tidak dibatalkan saat cleanup.

Jalankan dari selenium-tests:
  .\\.venv\\Scripts\\python.exe -m pytest test_tpr15_recurring_service_plan.py --collect-only -q
  .\\.venv\\Scripts\\python.exe -m pytest test_tpr15_recurring_service_plan.py -v
  .\\.venv\\Scripts\\python.exe -m pytest test_tpr15_recurring_service_plan.py -v -k TC-RECUR-20

pytest SKIPPED dengan alasan BLOCKED berarti prasyarat tidak tersedia, bukan
PASS. Collection/syntax check bukan eksekusi Selenium.
TC-RECUR-26/27 hanya pemeriksaan collateral booking existing.
"""

import datetime as dt
import os
import random
from urllib.parse import urlparse

import pytest
import requests
from selenium.common.exceptions import (
    NoSuchElementException,
    StaleElementReferenceException,
    WebDriverException,
)
from selenium.webdriver.common.by import By
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait

from test_tpr4_saved_searches import BASE_URL, WAIT, env_account, login_ui, make_driver
from test_tpr13_booking import API_URL, Api, set_react_value


PAGE = "/customer/recurring-plans"
FORM = "section[aria-labelledby='plan-form-title']"
LABELS = {
    "weekly": "Setiap minggu",
    "fortnightly": "Setiap dua minggu",
    "monthly": "Setiap bulan",
}
SAVE_NOTICE = "Rencana berulang berhasil disimpan."
CANCEL_NOTICE = "Rencana dibatalkan. Booking yang sudah ada tetap tersimpan."


def tc(number):
    case_id = f"TC-RECUR-{number:02d}"
    return pytest.mark.parametrize("case_id", [case_id], ids=[case_id])


def norm(text):
    return " ".join(text.replace("\xa0", " ").split())


@pytest.fixture(scope="module")
def running_app():
    """Only missing infrastructure is skipped; feature errors must fail."""
    for url in (BASE_URL + "/login", API_URL + "/health"):
        try:
            result = requests.get(url, timeout=5)
        except requests.RequestException:
            pytest.skip("BLOCKED: frontend/backend belum dapat dihubungi. Jalankan aplikasi sesuai README.")
        if result.status_code >= 500:
            pytest.skip("BLOCKED: frontend/backend belum siap (health/login gagal).")
        assert result.ok, "URL aplikasi/health tidak sesuai konfigurasi lingkungan test."


@pytest.fixture
def account_a(running_app):
    return env_account("E2E_CUSTOMER_A")


@pytest.fixture
def driver(running_app):
    try:
        browser = make_driver()
    except WebDriverException:
        pytest.skip("BLOCKED: Chrome/WebDriver tidak dapat disiapkan; periksa instalasi Chrome/Selenium.")
    try:
        yield browser
    finally:
        browser.quit()


def click(driver, text, root=None):
    """Native click on an exact, visible button/link; never bypass disabled UI."""
    def target(_driver):
        parent = root if root is not None else _driver
        try:
            return next(
                (item for item in parent.find_elements(By.CSS_SELECTOR, "button, a")
                 if norm(item.text) == text and item.is_displayed() and item.is_enabled()),
                False,
            )
        except StaleElementReferenceException:
            return False

    element = WebDriverWait(driver, WAIT).until(target, f"Tombol/link '{text}' belum siap.")
    driver.execute_script(
        "arguments[0].scrollIntoView({block:'center',behavior:'instant'});", element
    )
    element.click()
    return element


class PlanUI:
    def __init__(self, driver, account):
        self.driver = driver
        self.account = account
        # React may replace a loading node between locating it and reading text.
        # Poll again using fresh locators rather than failing the test mid-render.
        self.wait = WebDriverWait(
            driver, WAIT, ignored_exceptions=(StaleElementReferenceException,),
        )
        self.api = Api(*account)
        # Only this test's newly created IDs/signatures can be cleaned up.
        self.before_ids = {item["id"] for item in self.read("/recurring-plans")["plans"]}
        self.created_ids = set()
        self.attempts = set()
        self.used_dates = set()
        self._services = None
        login_ui(driver, *account)
        self.open()

    def read(self, path):
        result = self.api.session.get(API_URL + path, timeout=30)
        payload = result.json()
        code = payload.get("error", {}).get("code")
        if result.status_code == 503 and code in {
            "PLAN_SCHEMA_UNAVAILABLE", "PLAN_SERVICE_UNAVAILABLE",
        }:
            pytest.skip("BLOCKED: schema/database recurring plan TPR-82 belum siap.")
        assert result.ok and payload.get("success"), f"Pembacaan fixture gagal: {path} ({result.status_code}, {code})"
        return payload["data"]

    def navigate(self, href):
        locator = (By.CSS_SELECTOR, f"a[href='{href}']")
        self.wait.until(EC.presence_of_element_located(locator))
        link = self.driver.find_element(*locator)
        if not link.is_displayed():
            opener = self.driver.find_element(By.CSS_SELECTOR, "button[aria-label='Buka menu']")
            if opener.get_attribute("aria-expanded") != "true":
                opener.click()
            self.wait.until(EC.visibility_of_element_located(locator))
        self.driver.find_element(*locator).click()

    def open(self):
        self.navigate(PAGE)
        self.ready()

    def ready(self):
        self.wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "plan-section")))
        self.wait.until(lambda d: any(
            button.is_enabled() and norm(button.text) == "Tambah Rencana Berulang"
            for button in d.find_elements(By.CSS_SELECTOR, ".plan-section button")
        ), "Halaman plan gagal siap; periksa pesan error yang tampil.")

    def refresh(self):
        self.driver.refresh()
        self.ready()

    def begin(self):
        click(self.driver, "Tambah Rencana Berulang")
        self.wait.until(EC.visibility_of_element_located((By.ID, "plan-service")))

    def set_input(self, field_id, value):
        element = self.driver.find_element(By.ID, field_id)
        set_react_value(self.driver, element, value)
        self.wait.until(lambda d: d.find_element(By.ID, field_id).get_attribute("value") == value)

    def choose_service(self, service):
        Select(self.driver.find_element(By.ID, "plan-service")).select_by_value(service["id"])
        self.wait.until(lambda d: not any(
            "Memuat paket" in item.text
            for item in d.find_elements(By.CSS_SELECTOR, FORM + " [role='status']")
        ))
        assert not any(
            "Paket gagal dimuat" in item.text
            for item in self.driver.find_elements(By.CSS_SELECTOR, FORM + " [role='alert']")
        ), "UI gagal memuat paket jasa."
        self.wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR, FORM + " button[type='submit']")))

    def services(self, packages=False):
        if self._services is None:
            self._services = [
                item for item in self.read("/services")["services"] if item.get("isActive")
            ]
        result = []
        for service in self._services:
            items = [
                item for item in self.read(f"/services/{service['id']}/packages")["packages"]
                if item.get("isActive") and item["serviceId"] == service["id"]
            ]
            if not packages or items:
                result.append((service, items))
        if not result:
            pytest.skip("BLOCKED: jasa publik aktif/paket yang diperlukan belum tersedia.")
        return result

    def schedule(self, service, after=None, exclude_dates=(), different_time=None, required=True):
        """Read existing slots, never fabricate provider availability."""
        today = max(dt.date.today(), dt.datetime.now(dt.timezone.utc).date())
        start = max(today + dt.timedelta(days=random.randint(14, 120)),
                    after + dt.timedelta(days=1) if after else today)
        used = self.used_dates | set(exclude_dates)
        used.update(item["startDate"] for item in self.read("/recurring-plans")["plans"])
        # Bounded window; do not scan/generate an unlimited recurring schedule.
        end = start + dt.timedelta(days=30)
        response = self.api.session.get(
            API_URL + f"/providers/{service['providerId']}/availability",
            params={"from": start.isoformat(), "to": end.isoformat()}, timeout=30,
        )
        if response.status_code == 404:
            if not required:
                return None
            pytest.skip("BLOCKED: profil/jadwal publik penyedia jasa belum tersedia.")
        assert response.ok, "Pembacaan jadwal fixture gagal; bukan dianggap slot kosong."
        days = response.json()["data"]["availability"]["days"]
        for day in days:
            available = [slot for slot in day["slots"] if slot["status"] == "available"]
            choices = [slot for slot in available if slot["startTime"] != different_time]
            if day["date"] not in used and day["isOpen"] and not day["isDayOff"] and choices:
                self.used_dates.add(day["date"])
                return {
                    "date": day["date"], "time": choices[0]["startTime"],
                    "available_times": {slot["startTime"] for slot in available},
                }
        if required:
            pytest.skip("BLOCKED: tidak ada tanggal/slot tersedia pada jendela data uji.")
        return None

    def fixture_data(self, packages=False):
        for service, items in self.services(packages):
            schedule = self.schedule(service, required=False)
            if schedule:
                return service, items, schedule
        pytest.skip("BLOCKED: tidak ada jasa publik dengan slot tersedia pada jendela data uji.")

    def fill(self, service, schedule, frequency="weekly", package_id=None, end_date=""):
        self.choose_service(service)
        Select(self.driver.find_element(By.ID, "plan-frequency")).select_by_value(frequency)
        if package_id:
            Select(self.driver.find_element(By.ID, "plan-package")).select_by_value(package_id)
        self.set_input("plan-start", schedule["date"])
        self.set_input("plan-time", schedule["time"])
        self.set_input("plan-end", end_date)
        self.wait.until(lambda d: any(
            "Slot tersedia pada tanggal mulai:" in item.text
            for item in d.find_elements(By.CSS_SELECTOR, FORM + " [role='status']")
        ), "Jadwal valid fixture tidak ditampilkan sebagai tersedia di form.")

    def submit(self):
        # Register intended signature before click, including failed UI attempts.
        if self.driver.find_elements(By.ID, "plan-service"):
            signature = tuple(self.driver.find_element(By.ID, field).get_attribute("value")
                              for field in ("plan-service", "plan-start", "plan-time"))
            self.attempts.add(signature)
        click(self.driver, "Simpan Rencana", self.driver.find_element(By.CSS_SELECTOR, FORM))

    def saved(self):
        self.wait.until(EC.invisibility_of_element_located((By.ID, "plan-frequency")))
        self.wait.until(lambda d: any(
            SAVE_NOTICE in item.text for item in d.find_elements(By.CSS_SELECTOR, ".toast--success")
        ), "Toast berhasil simpan belum tampil.")

    def create(self, frequency="weekly", with_end=False, service=None, schedule=None, package_id=None):
        if service is None:
            service, _, schedule = self.fixture_data()
        schedule = schedule or self.schedule(service)
        end_date = (dt.date.fromisoformat(schedule["date"]) + dt.timedelta(days=60)).isoformat() if with_end else ""
        self.begin()
        self.fill(service, schedule, frequency, package_id, end_date)
        self.submit()
        self.saved()
        candidates = [
            item for item in self.read("/recurring-plans")["plans"]
            if item["id"] not in self.before_ids
            and (item["serviceId"], item["startDate"], item["workTime"]) ==
                (service["id"], schedule["date"], schedule["time"])
            and item["id"] not in self.created_ids
        ]
        assert len(candidates) == 1, "Plan baru harus dapat diidentifikasi tepat untuk cleanup."
        actual = candidates[0]
        self.created_ids.add(actual["id"])
        # Expected UI values come from user choices, not the response under test.
        # This catches a backend/UI that silently stores weekly for monthly input.
        plan = {
            **actual, "serviceName": service["name"], "frequency": frequency,
            "startDate": schedule["date"], "workTime": schedule["time"],
            "endDate": end_date or None, "status": "active",
            "providerName": service.get("businessName") or service.get("providerName") or "Penyedia jasa",
            "packageName": None,
        }
        if package_id:
            packages = self.read(f"/services/{service['id']}/packages")["packages"]
            plan["packageName"] = next(item["name"] for item in packages if item["id"] == package_id)
        self.card(plan)
        return plan

    def date_text(self, value):
        return self.driver.execute_script(
            "return new Date(arguments[0]+'T00:00:00').toLocaleDateString('id-ID',"
            "{weekday:'long',day:'numeric',month:'long',year:'numeric'});", value,
        )

    def matches(self, plan):
        date_label = norm(self.date_text(plan["startDate"]))
        result = []
        for card in self.driver.find_elements(By.CSS_SELECTOR, ".plan-list article"):
            try:
                if (norm(card.find_element(By.TAG_NAME, "h2").text) == norm(plan["serviceName"])
                        and f"{LABELS[plan['frequency']]} · {plan['workTime']}" in card.text
                        and date_label in norm(card.text)):
                    result.append(card)
            except (StaleElementReferenceException, NoSuchElementException):
                continue
        return result

    def card(self, plan):
        cards = self.wait.until(lambda _d: self.matches(plan), "Kartu rencana yang sesuai belum tampil.")
        assert len(cards) == 1, "Locator rencana ambigu; gunakan data/tanggal uji yang berbeda."
        return cards[0]

    def action(self, plan, text):
        return click(self.driver, text, self.card(plan))

    def details(self, plan):
        self.action(plan, "Lihat detail")
        dialog = self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
        self.wait.until(lambda _d: len(dialog.find_elements(By.CSS_SELECTOR, "dl div")) >= 8)
        return {
            norm(row.find_element(By.TAG_NAME, "dt").text):
                norm(row.find_element(By.TAG_NAME, "dd").text)
            for row in dialog.find_elements(By.CSS_SELECTOR, "dl div")
        }

    def close_dialog(self):
        click(self.driver, "Kembali", self.driver.find_element(By.CSS_SELECTOR, "dialog[open]"))
        self.wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))

    def assert_details(self, plan):
        values = self.details(plan)
        assert values["Jasa"] == norm(plan["serviceName"])
        assert values["Penyedia"] == norm(plan["providerName"])
        assert values["Paket"] == norm(plan.get("packageName") or "Tanpa paket")
        assert values["Frekuensi"] == LABELS[plan["frequency"]]
        assert values["Tanggal mulai"] == norm(self.date_text(plan["startDate"]))
        assert values["Waktu layanan"] == plan["workTime"]
        assert values["Tanggal akhir"] == (
            norm(self.date_text(plan["endDate"])) if plan.get("endDate") else "Tidak ditentukan"
        )
        assert values["Status rencana"] == ("Dibatalkan" if plan["status"] == "cancelled" else "Aktif")
        self.close_dialog()
        return values

    def edit(self, plan):
        self.action(plan, "Edit rencana")
        self.wait.until(EC.visibility_of_element_located((By.ID, "plan-frequency")))

    def cancel(self, plan):
        self.action(plan, "Batalkan rencana")
        dialog = self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
        assert plan["serviceName"] in dialog.text
        assert "Booking yang sudah dikonfirmasi tidak otomatis dibatalkan." in dialog.text
        click(self.driver, "Konfirmasi Pembatalan", dialog)
        self.wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
        self.wait.until(lambda d: any(
            CANCEL_NOTICE in item.text for item in d.find_elements(By.CSS_SELECTOR, ".toast--success")
        ))
        plan["status"] = "cancelled"
        self.wait.until(lambda _d: self.card(plan).find_element(By.CLASS_NAME, "plan-badge").text == "Dibatalkan")

    def history_booking(self, href=None):
        self.navigate("/customer/dashboard#bookings")
        self.wait.until(EC.visibility_of_element_located((By.ID, "bookings")))
        self.wait.until(lambda d: not any(
            "Memuat pesanan" in item.text
            for item in d.find_elements(By.CSS_SELECTOR, "#bookings [role='status']")
        ))
        assert not self.driver.find_elements(By.CSS_SELECTOR, "#bookings [role='alert']"), "Riwayat booking gagal dimuat."
        if href is None:
            accepted = self.driver.find_elements(By.CSS_SELECTOR, ".customer-booking-status--accepted")
            if not accepted:
                pytest.skip("BLOCKED TC-RECUR-26/27: Customer A belum punya booking terkonfirmasi existing.")
            row = accepted[0].find_element(By.XPATH, "./ancestor::article")
            link = row.find_element(By.CSS_SELECTOR, "a.customer-booking-row__link")
            href = link.get_attribute("href")
        else:
            link = self.wait.until(EC.element_to_be_clickable((
                By.CSS_SELECTOR, f"a.customer-booking-row__link[href='{urlparse(href).path}']",
            )), "Booking dengan identitas yang sama hilang dari Pesanan Saya.")
        self.driver.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'});", link)
        link.click()
        card = self.wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "booking-detail-card")))
        assert self.driver.current_url.split("?")[0].rstrip("/") == href.rstrip("/")
        assert card.find_element(By.CLASS_NAME, "booking-status").text == "Diterima Penyedia"
        snapshot = {
            "href": href,
            "identity": norm(card.find_element(By.CSS_SELECTOR, ".booking-detail-card__header .booking-eyebrow").text),
            "service": norm(card.find_element(By.TAG_NAME, "h2").text),
            "status": norm(card.find_element(By.CLASS_NAME, "booking-status").text),
            "details": {
                norm(row.find_element(By.TAG_NAME, "dt").text):
                    norm(row.find_element(By.TAG_NAME, "dd").text)
                for row in card.find_elements(By.CSS_SELECTOR, "dl div")
            },
        }
        return snapshot

    def logout(self):
        click(self.driver, "Keluar")
        self.wait.until(lambda d: urlparse(d.current_url).path == "/login")

    def cleanup(self):
        """Only fresh IDs with this test's exact attempted signature; never bookings."""
        if not self.attempts and not self.created_ids:
            return
        errors = []
        try:
            # Browser logout may revoke a refresh session; authenticate cleanup
            # independently, without touching credentials/configuration on disk.
            cleanup_api = Api(*self.account)
            try:
                plans = cleanup_api.call("GET", "/recurring-plans")["plans"]
                for plan in plans:
                    signature = (plan["serviceId"], plan["startDate"], plan["workTime"])
                    owned_new = plan["id"] in self.created_ids or (
                        plan["id"] not in self.before_ids and signature in self.attempts
                    )
                    if owned_new and plan["status"] == "active":
                        try:
                            cleanup_api.call("POST", f"/recurring-plans/{plan['id']}/cancel")
                        except (AssertionError, requests.RequestException) as error:
                            errors.append(f"plan {plan['id']}: {type(error).__name__}")
            finally:
                cleanup_api.session.close()
        except (AssertionError, requests.RequestException) as error:
            errors.append(type(error).__name__)
        if errors:
            pytest.fail("Cleanup plan baru gagal; periksa data uji: " + "; ".join(errors))


def managed_ui(driver, account):
    page = PlanUI(driver, account)
    try:
        yield page
    finally:
        try:
            page.cleanup()
        finally:
            page.api.session.close()


@pytest.fixture
def ui(account_a, driver):
    yield from managed_ui(driver, account_a)


@pytest.fixture
def empty_ui(driver):
    """Select a real empty Customer, without deleting or hiding any history."""
    for prefix in ("E2E_CUSTOMER_EMPTY", "E2E_CUSTOMER_A", "E2E_CUSTOMER_B"):
        email = os.getenv(f"{prefix}_EMAIL")
        password = os.getenv(f"{prefix}_PASSWORD")
        if not email or not password:
            continue
        api = Api(email, password)
        try:
            empty = not api.call("GET", "/recurring-plans")["plans"]
        finally:
            api.session.close()
        if empty:
            yield from managed_ui(driver, (email, password))
            return
    pytest.skip(
        "BLOCKED TC-RECUR-02: semua akun tersedia memiliki histori plan. "
        "Isi E2E_CUSTOMER_EMPTY_EMAIL/PASSWORD dengan Customer khusus yang belum "
        "pernah membuat plan. Histori existing tidak dihapus."
    )


@tc(1)
def test_open_recurring_plans(ui, case_id):
    assert ui.driver.find_element(By.TAG_NAME, "h1").text == "Rencana Jasa Berulang"
    assert ui.driver.find_element(By.CSS_SELECTOR, f"a[href='{PAGE}']").get_attribute("aria-current") == "page"
    assert ui.driver.find_element(By.CSS_SELECTOR, ".plan-section .plan-primary").is_enabled()


@tc(2)
def test_empty_state_first_plan_button(empty_ui, case_id):
    ui = empty_ui
    assert not ui.read("/recurring-plans")["plans"], "Akun empty-state dipakai bersamaan dan tidak lagi kosong."
    assert "Belum ada rencana jasa berulang." in ui.driver.find_element(By.CLASS_NAME, "plan-section").text
    click(ui.driver, "Buat Rencana Pertama")
    ui.wait.until(EC.visibility_of_element_located((By.ID, "plan-service")))
    click(ui.driver, "Batal")
    ui.ready()


@tc(3)
def test_create_form_can_be_cancelled(ui, case_id):
    before = len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article"))
    ui.begin()
    for field_id in ("plan-service", "plan-frequency", "plan-start", "plan-time", "plan-end"):
        assert ui.driver.find_element(By.ID, field_id).is_displayed()
    click(ui.driver, "Batal")
    ui.ready()
    assert len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article")) == before


@tc(4)
def test_choose_service(ui, case_id):
    service, _ = ui.services()[0]
    ui.begin()
    ui.choose_service(service)
    option = Select(ui.driver.find_element(By.ID, "plan-service")).first_selected_option
    assert service["name"] in option.text
    assert " — " in option.text


@tc(5)
def test_choose_package_and_display_price(ui, case_id):
    service, items = ui.services(packages=True)[0]
    ui.begin()
    ui.choose_service(service)
    selected = Select(ui.driver.find_element(By.ID, "plan-package"))
    selected.select_by_value(items[0]["id"])
    assert items[0]["name"] in selected.first_selected_option.text
    assert "Rp" in selected.first_selected_option.text


@tc(6)
def test_package_resets_when_service_changes(ui, case_id):
    services = ui.services(packages=True)
    if len(services) < 2:
        pytest.skip("BLOCKED TC-RECUR-06: perlu dua jasa berbeda dengan paket aktif.")
    ui.begin()
    first, first_packages = services[0]
    second, second_packages = services[1]
    ui.choose_service(first)
    Select(ui.driver.find_element(By.ID, "plan-package")).select_by_value(first_packages[0]["id"])
    ui.choose_service(second)
    package = Select(ui.driver.find_element(By.ID, "plan-package"))
    assert package.first_selected_option.get_attribute("value") == ""
    assert first_packages[0]["id"] not in [item.get_attribute("value") for item in package.options]
    package.select_by_value(second_packages[0]["id"])
    assert second_packages[0]["name"] in package.first_selected_option.text


@pytest.mark.alur_utama
@pytest.mark.parametrize("case_id,frequency,with_end", [
    ("TC-RECUR-07", "weekly", False),
    ("TC-RECUR-08", "weekly", False),
    ("TC-RECUR-09", "fortnightly", False),
    ("TC-RECUR-10", "monthly", False),
    ("TC-RECUR-12", "weekly", True),
    ("TC-RECUR-16", "weekly", False),
    ("TC-RECUR-17", "weekly", False),
], ids=["TC-RECUR-07", "TC-RECUR-08", "TC-RECUR-09", "TC-RECUR-10",
        "TC-RECUR-12", "TC-RECUR-16", "TC-RECUR-17"])
def test_create_and_reopen_plan(ui, case_id, frequency, with_end):
    plan = ui.create(frequency, with_end)
    ui.assert_details(plan)
    ui.refresh()
    ui.assert_details(plan)
    assert not ui.driver.find_elements(By.CSS_SELECTOR, "dialog[open]")


@tc(11)
def test_required_fields_show_feedback(ui, case_id):
    service, _, schedule = ui.fixture_data()
    before = len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article"))
    for field_id in ("plan-service", "plan-start", "plan-time"):
        ui.begin()
        ui.fill(service, schedule)
        if field_id == "plan-service":
            Select(ui.driver.find_element(By.ID, field_id)).select_by_value("")
        else:
            ui.set_input(field_id, "")
        ui.submit()
        element = ui.driver.find_element(By.ID, field_id)
        assert ui.driver.execute_script("return arguments[0].validity.valueMissing;", element)
        assert element.get_property("validationMessage").strip()
        assert ui.driver.find_element(By.CSS_SELECTOR, FORM).is_displayed()
        click(ui.driver, "Batal")
        ui.ready()
        assert len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article")) == before
    # The corrected form can actually be submitted, not only closed.
    ui.create(service=service, schedule=schedule)


@tc(13)
def test_end_date_before_start_is_rejected(ui, case_id):
    service, _, schedule = ui.fixture_data()
    before = len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article"))
    ui.begin()
    ui.fill(service, schedule)
    ui.set_input("plan-end", (dt.date.fromisoformat(schedule["date"]) - dt.timedelta(days=1)).isoformat())
    ui.submit()
    assert ui.driver.execute_script("return document.getElementById('plan-end').validity.rangeUnderflow;")
    assert ui.driver.find_element(By.ID, "plan-end").get_property("validationMessage").strip()
    assert ui.driver.find_element(By.CSS_SELECTOR, FORM).is_displayed()
    click(ui.driver, "Batal")
    ui.ready()
    assert len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article")) == before


@tc(14)
def test_past_start_date_is_rejected(ui, case_id):
    service, _, schedule = ui.fixture_data()
    before = len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article"))
    ui.begin()
    ui.fill(service, schedule)
    yesterday = min(dt.date.today(), dt.datetime.now(dt.timezone.utc).date()) - dt.timedelta(days=1)
    ui.set_input("plan-start", yesterday.isoformat())
    ui.submit()
    assert ui.driver.execute_script("return document.getElementById('plan-start').validity.rangeUnderflow;")
    assert ui.driver.find_element(By.ID, "plan-start").get_property("validationMessage").strip()
    assert ui.driver.find_element(By.CSS_SELECTOR, FORM).is_displayed()
    click(ui.driver, "Batal")
    ui.ready()
    assert len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article")) == before


@pytest.mark.parametrize("case_id,phase", [("TC-RECUR-15", "create"), ("TC-RECUR-15", "edit")],
                         ids=["TC-RECUR-15-create", "TC-RECUR-15-edit"])
def test_unavailable_time_rejected_without_changing_plan(ui, case_id, phase):
    """TC-RECUR-15 input validation, also applied independently to the edit flow."""
    service, _, schedule = ui.fixture_data()
    plan = ui.create(service=service, schedule=schedule) if phase == "edit" else None
    before = ui.assert_details(plan) if plan else None
    before_cards = len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article"))
    if plan:
        ui.edit(plan)
    else:
        ui.begin()
        ui.fill(service, schedule)
    unavailable = next(
        f"{hour:02d}:{minute:02d}"
        for hour in range(24) for minute in range(60)
        if f"{hour:02d}:{minute:02d}" not in schedule["available_times"]
    )
    ui.set_input("plan-time", unavailable)
    ui.submit()
    error = ui.wait.until(EC.visibility_of_element_located((By.ID, "plan-error-workTime")))
    assert error.text.strip()
    assert ui.driver.find_element(By.ID, "plan-time").get_attribute("aria-invalid") == "true"
    ui.set_input("plan-time", schedule["time"])
    ui.wait.until(EC.invisibility_of_element_located((By.ID, "plan-error-workTime")))
    click(ui.driver, "Batal")
    ui.ready()
    ui.refresh()
    assert len(ui.driver.find_elements(By.CSS_SELECTOR, ".plan-list article")) == before_cards
    if plan:
        assert ui.assert_details(plan) == before
    else:
        expected = {"serviceName": service["name"], "frequency": "weekly",
                    "startDate": schedule["date"], "workTime": unavailable}
        assert not ui.matches(expected)


@tc(18)
def test_edit_form_prefilled_and_service_locked(ui, case_id):
    plan = ui.create(with_end=True)
    ui.edit(plan)
    for field_id, value in [
        ("plan-frequency", plan["frequency"]), ("plan-start", plan["startDate"]),
        ("plan-time", plan["workTime"]), ("plan-end", plan["endDate"]),
    ]:
        assert ui.driver.find_element(By.ID, field_id).get_attribute("value") == value
    assert not ui.driver.find_elements(By.ID, "plan-service")
    assert not ui.driver.find_elements(By.ID, "plan-package")
    assert plan["serviceName"] in ui.driver.find_element(By.CSS_SELECTOR, FORM).text
    assert "Booking yang sudah dikonfirmasi tidak otomatis berubah." in ui.driver.find_element(By.CSS_SELECTOR, FORM).text


@pytest.mark.alur_utama
@tc(19)
def test_edit_frequency_preserves_schedule(ui, case_id):
    plan = ui.create()
    ui.edit(plan)
    Select(ui.driver.find_element(By.ID, "plan-frequency")).select_by_value("monthly")
    ui.submit()
    ui.saved()
    plan["frequency"] = "monthly"
    ui.refresh()
    ui.assert_details(plan)


@pytest.mark.alur_utama
@tc(20)
def test_edit_upcoming_date_and_time(ui, case_id):
    service, _, schedule = ui.fixture_data()
    plan = ui.create(service=service, schedule=schedule)
    replacement = ui.schedule(service, after=dt.date.fromisoformat(plan["startDate"]),
                              different_time=plan["workTime"])
    ui.edit(plan)
    ui.set_input("plan-start", replacement["date"])
    ui.set_input("plan-time", replacement["time"])
    ui.submit()
    ui.saved()
    plan.update(startDate=replacement["date"], workTime=replacement["time"])
    ui.refresh()
    ui.assert_details(plan)


@tc(21)
def test_cancel_edit_keeps_original_values(ui, case_id):
    plan = ui.create()
    before = ui.assert_details(plan)
    ui.edit(plan)
    Select(ui.driver.find_element(By.ID, "plan-frequency")).select_by_value("monthly")
    ui.set_input("plan-time", "00:01")
    click(ui.driver, "Batal")
    ui.ready()
    assert ui.assert_details(plan) == before
    ui.edit(plan)
    assert ui.driver.find_element(By.ID, "plan-frequency").get_attribute("value") == plan["frequency"]
    assert ui.driver.find_element(By.ID, "plan-time").get_attribute("value") == plan["workTime"]


@pytest.mark.parametrize("case_id", ["TC-RECUR-22", "TC-RECUR-23"], ids=["TC-RECUR-22", "TC-RECUR-23"])
def test_cancel_dialog_and_return(ui, case_id):
    plan = ui.create()
    before = ui.assert_details(plan)
    ui.action(plan, "Batalkan rencana")
    dialog = ui.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
    assert dialog.find_element(By.TAG_NAME, "h2").text == "Batalkan Rencana Berulang?"
    assert plan["serviceName"] in dialog.text and plan["providerName"] in dialog.text
    assert "Booking yang sudah dikonfirmasi tidak otomatis dibatalkan." in dialog.text
    assert any(item.text == "Konfirmasi Pembatalan" for item in dialog.find_elements(By.TAG_NAME, "button"))
    ui.close_dialog()
    assert ui.assert_details(plan) == before


@pytest.mark.alur_utama
@pytest.mark.parametrize("case_id", ["TC-RECUR-24", "TC-RECUR-25"], ids=["TC-RECUR-24", "TC-RECUR-25"])
def test_confirm_cancel_persists_and_locks_actions(ui, case_id):
    plan = ui.create()
    ui.cancel(plan)
    ui.refresh()
    card = ui.card(plan)
    assert not [button for button in card.find_elements(By.TAG_NAME, "button")
                if button.text in {"Edit rencana", "Batalkan rencana"}]
    ui.assert_details(plan)


@pytest.mark.parametrize("case_id,operation", [
    ("TC-RECUR-26", "edit"), ("TC-RECUR-27", "cancel"),
], ids=["TC-RECUR-26", "TC-RECUR-27"])
def test_existing_confirmed_booking_stays_visible(ui, case_id, operation):
    """Collateral history only; this is NOT proof of linked recurring bookings."""
    before = ui.history_booking()
    ui.open()
    plan = ui.create()
    if operation == "edit":
        service = next(item for item, _ in ui.services() if item["id"] == plan["serviceId"])
        replacement = ui.schedule(service, after=dt.date.fromisoformat(plan["startDate"]),
                                  different_time=plan["workTime"])
        ui.edit(plan)
        ui.set_input("plan-start", replacement["date"])
        ui.set_input("plan-time", replacement["time"])
        ui.submit()
        ui.saved()
        plan.update(startDate=replacement["date"], workTime=replacement["time"])
        ui.assert_details(plan)
    else:
        ui.cancel(plan)
    assert ui.history_booking(before["href"]) == before


@tc(28)
def test_mobile_menu_form_and_keyboard_dialog(ui, case_id):
    plan = ui.create()
    ui.driver.set_window_size(390, 844)
    ui.driver.get(BASE_URL + "/customer/dashboard")
    ui.open()
    assert ui.driver.execute_script("return document.documentElement.scrollWidth <= innerWidth;")
    ui.begin()
    service = next(item for item, _ in ui.services() if item["id"] == plan["serviceId"])
    schedule = ui.schedule(service)
    ui.fill(service, schedule)
    for field_id in ("plan-service", "plan-start", "plan-time"):
        assert ui.driver.find_element(By.ID, field_id).is_displayed()
    assert ui.driver.execute_script("return document.documentElement.scrollWidth <= innerWidth;")
    click(ui.driver, "Batal")
    ui.ready()
    ui.assert_details(plan)
    ui.driver.set_window_size(1366, 900)
    trigger = ui.action(plan, "Batalkan rencana")
    dialog = ui.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
    assert ui.driver.execute_script("return arguments[0].matches(':modal');", dialog)
    ui.wait.until(lambda d: d.execute_script(
        "return arguments[0].contains(document.activeElement);", dialog
    ), "Fokus awal belum masuk ke dialog.")
    for _ in range(3):
        ActionChains(ui.driver).send_keys(Keys.TAB).perform()
        active = ui.driver.switch_to.active_element
        # Chrome's native <dialog> can report BODY at the tab-cycle boundary.
        # That is not a focusable background control. The next real Tab must
        # return to the modal; never force focus with JS to make this pass.
        if active.tag_name.lower() == "body":
            ActionChains(ui.driver).send_keys(Keys.TAB).perform()
        ui.wait.until(lambda d: d.execute_script(
            "return arguments[0].contains(document.activeElement);", dialog
        ), "Tab memindahkan fokus ke kontrol halaman di luar dialog.")
    ActionChains(ui.driver).send_keys(Keys.ESCAPE).perform()
    ui.wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR, "dialog[open]")))
    ui.wait.until(lambda d: d.switch_to.active_element == trigger,
                  "Setelah Escape, fokus tidak kembali ke tombol pembuka dialog.")
    assert ui.card(plan).find_element(By.CLASS_NAME, "plan-badge").text == "Aktif"


@pytest.mark.parametrize("case_id", ["TC-RECUR-29", "TC-RECUR-30"], ids=["TC-RECUR-29", "TC-RECUR-30"])
def test_linked_confirmed_booking_retention(ui, case_id):
    """Create an actual linked booking, accept as its provider, verify retention."""
    response = ui.api.session.get(API_URL + "/bookings/mine", timeout=30)
    if response.status_code == 503 and response.json().get("error", {}).get("code") == "BOOKING_SCHEMA_UNAVAILABLE":
        pytest.skip("BLOCKED: jalankan supabase/migrations/20261212000000_recurring_plan_bookings.sql terlebih dahulu.")
    assert response.ok, "Prasyarat booking gagal dimuat."
    provider_account = service = schedule = None
    for prefix in ("E2E_PROVIDER_A", "E2E_PROVIDER_B"):
        credentials = (os.getenv(f"{prefix}_EMAIL"), os.getenv(f"{prefix}_PASSWORD"))
        if not all(credentials):
            continue
        provider_api = Api(*credentials)
        try:
            provider_id = provider_api.me()["id"]
        finally:
            provider_api.session.close()
        for item, _ in ui.services():
            if item["providerId"] == provider_id:
                selected = ui.schedule(item, required=False)
                if selected:
                    provider_account, service, schedule = credentials, item, selected
                    break
        if service:
            break
    if not service:
        pytest.skip("BLOCKED: isi Provider A/B yang memiliki jasa publik aktif dan slot tersedia untuk mengonfirmasi booking via UI.")

    provider_driver = make_driver()
    booking_id = None
    plan = None
    try:
        # Login through the actual provider form, not API-cookie injection.
        provider_driver.get(BASE_URL + "/login")
        provider_wait = WebDriverWait(provider_driver, WAIT, ignored_exceptions=(StaleElementReferenceException,))
        provider_wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "input[type='email']"))).send_keys(provider_account[0])
        provider_driver.find_element(By.CSS_SELECTOR, "input[type='password']").send_keys(provider_account[1])
        provider_driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
        provider_wait.until(EC.url_contains("/provider"))

        plan = ui.create(service=service, schedule=schedule)
        ui.action(plan, "Buat booking dari rencana")
        marker = (By.CSS_SELECTOR, f"[data-recurring-plan-id='{plan['id']}']")
        ui.wait.until(EC.visibility_of_element_located(marker))
        ui.wait.until(lambda d: d.find_element(By.ID, "booking-date").get_attribute("value") == plan["startDate"])
        def matching_slot(d):
            return next((button for button in d.find_elements(By.CSS_SELECTOR, ".booking-slot")
                         if button.is_enabled() and
                         norm(button.text).replace(".", ":").startswith(plan["workTime"])), False)
        slot_button = ui.wait.until(matching_slot)
        ui.driver.execute_script(
            "arguments[0].scrollIntoView({block:'center',behavior:'instant'});", slot_button,
        )
        slot_button.click()
        click(ui.driver, "Konfirmasi Booking")
        ui.wait.until(lambda d: "/customer/booking/" in d.current_url and "/new" not in d.current_url)
        booking_id = urlparse(ui.driver.current_url).path.rstrip("/").split("/")[-1]
        href = BASE_URL + "/customer/booking/" + booking_id
        ui.wait.until(EC.visibility_of_element_located(marker))

        provider_driver.get(BASE_URL + "/provider/dashboard/bookings")
        def booking_row(d):
            return next((row for row in d.find_elements(By.CSS_SELECTOR, "article.provider-booking")
                         if "Booking #" + booking_id[:8] in row.text), False)
        row = provider_wait.until(booking_row)
        click(provider_driver, "Terima", row)
        provider_wait.until(lambda d: booking_row(d) and "Diterima" in
                            booking_row(d).find_element(By.CLASS_NAME, "provider-booking__status").text)

        ui.driver.get(BASE_URL + "/customer/dashboard")
        before = ui.history_booking(href)
        assert ui.driver.find_element(*marker).is_displayed()
        ui.open()
        if case_id == "TC-RECUR-29":
            replacement = ui.schedule(service, after=dt.date.fromisoformat(plan["startDate"]),
                                      different_time=plan["workTime"])
            ui.edit(plan)
            ui.set_input("plan-start", replacement["date"])
            ui.set_input("plan-time", replacement["time"])
            ui.submit()
            ui.saved()
            plan.update(startDate=replacement["date"], workTime=replacement["time"])
        else:
            ui.cancel(plan)
        ui.assert_details(plan)
        ui.action(plan, "Lihat detail")
        linked = ui.wait.until(EC.element_to_be_clickable((
            By.CSS_SELECTOR, f".plan-linked-bookings a[href='/customer/booking/{booking_id}']",
        )))
        assert "Diterima Penyedia" in linked.find_element(By.XPATH, "..").text
        ui.close_dialog()
        assert ui.history_booking(href) == before
        assert ui.driver.find_element(*marker).is_displayed()
    finally:
        provider_driver.quit()
        # Cancel only this test's unconfirmed booking on partial failure.
        # Accepted bookings are retained as the feature promises.
        if plan:
            # Also recover a fresh ID if navigation failed after the insert.
            for booking in ui.read("/bookings/mine")["bookings"]:
                if (booking.get("recurringPlanId") == plan["id"]
                        and booking["status"] == "pending_provider_confirmation"):
                    ui.api.call("POST", f"/bookings/{booking['id']}/cancel")


@tc(31)
def test_logged_out_customer_redirects_to_login(ui, case_id):
    ui.logout()
    ui.driver.get(BASE_URL + PAGE)
    ui.wait.until(lambda d: urlparse(d.current_url).path == "/login")
    assert not ui.driver.find_elements(By.CLASS_NAME, "plan-section")
    login_ui(ui.driver, *ui.account)
    ui.open()
    assert ui.driver.find_element(By.TAG_NAME, "h1").text == "Rencana Jasa Berulang"


@tc(32)
def test_plan_list_isolated_between_customers(ui, case_id):
    account_b = env_account("E2E_CUSTOMER_B")
    api_b = Api(*account_b)
    try:
        assert api_b.me()["id"] != ui.api.me()["id"], "Akun Customer A dan B harus berbeda."
        other_dates = {item["startDate"] for item in api_b.call("GET", "/recurring-plans")["plans"]}
    finally:
        api_b.session.close()
    service, _ = ui.services()[0]
    schedule = ui.schedule(service, exclude_dates=other_dates)
    plan = ui.create(service=service, schedule=schedule)
    ui.assert_details(plan)
    ui.logout()
    login_ui(ui.driver, *account_b)
    ui.open()
    assert not ui.matches(plan), "Rencana A terlihat pada daftar Customer B."
    ui.logout()
    login_ui(ui.driver, *ui.account)
    ui.open()
    ui.assert_details(plan)
