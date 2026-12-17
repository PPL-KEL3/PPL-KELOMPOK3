"""
PBI-12 / TPR-12: Pengelolaan Jadwal dan Ketersediaan. Pemilik PBI: Fattan.

Satu fungsi tes = satu Case ID di dokumen TPR-12 (lihat nama tes di output `pytest -v`).

Data uji:
- E2E_PROVIDER_A dipakai sebagai penyedia jadwal. Jam operasionalnya disetel ke
  default Senin-Jumat 08:00-17:00, Sabtu 08:00-12:00, Minggu tutup selama modul
  berjalan, lalu dikembalikan seperti semula.
- E2E_CUSTOMER_A dipakai untuk ketersediaan publik dan konflik booking.
- Booking konflik memakai jasa "[E2E] Jasa Jadwal" pada tanggal acak jauh di depan
  (pola yang sama dengan TPR-13) supaya tidak bentrok antar run. Booking yang sudah
  diterima tidak bisa dibatalkan customer, jadi tetap tersimpan dengan awalan [E2E].
- Time-off dan slot yang dibuat tes dibuka kembali setelah tes.

Jalankan:  pytest test_tpr12_schedule_availability.py -v
"""

import datetime as dt
import os
import pathlib
import random

import pytest
import requests
from selenium import webdriver
from selenium.common.exceptions import ElementClickInterceptedException
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait


def _load_env():
    env_file = pathlib.Path(__file__).with_name(".env")
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())


_load_env()

BASE_URL = os.getenv("LOKA_BASE_URL", "http://localhost:3000").rstrip("/")
API_URL = os.getenv("LOKA_API_URL", "http://localhost:4000").rstrip("/") + "/api"
WAIT = int(os.getenv("E2E_WAIT_SECONDS", "10"))
DASH = "–"
SERVICE_NAME = "[E2E] Jasa Jadwal"
DAY_LABELS = ("Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu")
MONTHS_ID = (
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
)
DEFAULT_HOURS = {
    **{
        day: {"isOpen": True, "open": "08:00", "close": "17:00"}
        for day in ("monday", "tuesday", "wednesday", "thursday", "friday")
    },
    "saturday": {"isOpen": True, "open": "08:00", "close": "12:00"},
    "sunday": {"isOpen": False},
}


def env_account(prefix):
    email = os.getenv(f"{prefix}_EMAIL")
    password = os.getenv(f"{prefix}_PASSWORD")
    if not email or not password:
        pytest.skip(f"Akun {prefix}_EMAIL / {prefix}_PASSWORD belum diisi di selenium-tests/.env")
    return email, password


def tc(case_id):
    return pytest.mark.parametrize("case_id", [case_id], ids=[case_id])


def norm(text):
    return " ".join(text.replace("\xa0", " ").split())


def slot_label(start):
    """Label slot yang ditampilkan API/UI memakai titik, mis. 16.00–17.00."""
    end = f"{int(start[:2]) + 1:02d}:{start[3:]}"
    return f"{start.replace(':', '.')}{DASH}{end.replace(':', '.')}"


def booking_time(start):
    """workTime pada POST /bookings memakai titik dua, mis. 16:00–17:00."""
    end = f"{int(start[:2]) + 1:02d}:{start[3:]}"
    return f"{start}{DASH}{end}"


def month_label(value):
    return f"{MONTHS_ID[value.month - 1]} {value.year}"


def date_label(value):
    return f"{DAY_LABELS[value.weekday()]}, {value.day} {MONTHS_ID[value.month - 1]} {value.year}"


def month_index(value):
    return value.year * 12 + value.month


def future_weekday(weekday, minimum_days=7):
    """weekday: 0=Senin ... 6=Minggu. Hasil selalu di masa depan dan dekat."""
    today = dt.date.today()
    base = today + dt.timedelta(days=minimum_days + random.randint(0, 14))
    return base + dt.timedelta(days=(weekday - base.weekday()) % 7)


def xpath_literal(text):
    if "'" not in text:
        return f"'{text}'"
    if '"' not in text:
        return f'"{text}"'
    return "concat(" + ", '\"', ".join(f"'{part}'" for part in text.split('"')) + ")"


# ---------------------------------------------------------------------------
# Helper API
# ---------------------------------------------------------------------------


class Api:
    def __init__(self, email=None, password=None):
        self.session = requests.Session()
        self.credentials = (email, password) if email and password else None
        if self.credentials:
            self.call("POST", "/auth/login", json={"email": email, "password": password})

    def request(self, method, path, expect=200, **kwargs):
        """Memanggil API, menyambung ulang bila koneksi/sesi bermasalah.

        Backend dijalankan dengan ts-node-dev --respawn. Saat server restart,
        koneksi keep-alive lama putus (Windows 10053/10054) dan sesi bisa hilang.
        Request diulang sekali setelah sesi disambung ulang, untuk semua method,
        karena request yang gagal di level koneksi belum diproses server.
        """
        response = None
        for attempt in range(2):
            try:
                response = self.session.request(method, API_URL + path, timeout=45, **kwargs)
            except (requests.ConnectionError, requests.Timeout) as error:
                if attempt == 1:
                    raise AssertionError(
                        f"{method} {path} gagal karena koneksi ke backend terputus: {error}. "
                        "Pastikan backend & frontend berjalan dan tidak sedang restart."
                    ) from error
                self.reconnect()
                continue

            if response.status_code != 401 or attempt == 1 or not self.credentials:
                break
            # Sesi hilang (mis. backend restart). Login ulang lalu ulangi sekali.
            self.reconnect()

        payload = response.json() if response.content else {}
        if response.status_code != expect:
            raise AssertionError(
                f"{method} {path} diharapkan {expect}, dapat {response.status_code}: {payload}"
            )
        return payload.get("data", payload) if response.ok else payload

    def login(self):
        if not self.credentials:
            return
        email, password = self.credentials
        self.request("POST", "/auth/login", json={"email": email, "password": password})

    def reconnect(self):
        self.session.close()
        self.session = requests.Session()
        self.login()

    def call(self, method, path, **kwargs):
        return self.request(method, path, **kwargs)

    def me(self):
        return self.call("GET", "/auth/me")["user"]

    def profile(self):
        return self.call("GET", "/providers/me").get("profile")

    def update_profile(self, payload):
        return self.call("PATCH", "/providers/me", json=payload)

    def availability(self, start, end):
        return self.call(
            "GET",
            f"/providers/me/availability?from={start.isoformat()}&to={end.isoformat()}",
        )["availability"]

    def update_schedule(self, operating_hours):
        return self.call(
            "PATCH",
            "/providers/me/availability/schedule",
            json={"operatingHours": operating_hours},
        )

    def create_time_off(self, start, end, reason=None, expect=201):
        return self.request(
            "POST",
            "/providers/me/availability/time-off",
            expect=expect,
            json={
                "startDate": start.isoformat(),
                "endDate": end.isoformat(),
                "reason": reason,
            },
        )

    def remove_time_off(self, day):
        return self.call("DELETE", f"/providers/me/availability/time-off/{day.isoformat()}")

    def update_slot(self, day, slot, is_available, expect=200):
        start, end = slot.split(DASH)
        return self.request(
            "PATCH",
            "/providers/me/availability/slots",
            expect=expect,
            json={
                "date": day.isoformat(),
                "startTime": start.replace(".", ":"),
                "endTime": end.replace(".", ":"),
                "isAvailable": is_available,
            },
        )

    def services(self):
        return self.call("GET", "/services/mine")["services"]

    def create_service(self, category_id, name):
        return self.call(
            "POST",
            "/services",
            expect=201,
            json={
                "categoryId": category_id,
                "name": name,
                "description": "Jasa pengujian otomatis jadwal penyedia.",
                "price": 100000,
                "isActive": True,
            },
        )["service"]

    def update_service(self, service_id, payload):
        return self.call("PATCH", f"/services/{service_id}", json=payload)["service"]

    def create_booking(self, service_id, day, start):
        return self.call(
            "POST",
            "/bookings",
            expect=201,
            json={
                "serviceId": service_id,
                "packageId": None,
                "workDate": day.isoformat(),
                "workTime": booking_time(start),
            },
        )["booking"]

    def accept_booking(self, booking_id):
        return self.call("POST", f"/bookings/{booking_id}/accept")["booking"]


def public_get(path, params=None):
    return requests.get(API_URL + path, params=params, timeout=30)


def find_service(provider, category_id):
    service = next((item for item in provider.services() if item["name"] == SERVICE_NAME), None)
    if service is None:
        service = provider.create_service(category_id, SERVICE_NAME)
    elif not service.get("isActive"):
        service = provider.update_service(service["id"], {"isActive": True})
    return service


# ---------------------------------------------------------------------------
# Fixture
# ---------------------------------------------------------------------------


@pytest.fixture(scope="module")
def provider():
    return Api(*env_account("E2E_PROVIDER_A"))


@pytest.fixture(scope="module")
def customer():
    return Api(*env_account("E2E_CUSTOMER_A"))


@pytest.fixture(scope="module", autouse=True)
def base_schedule(provider):
    profile = provider.profile()
    if not profile:
        pytest.skip("E2E_PROVIDER_A harus sudah punya profil penyedia")
    original = {
        "operatingHours": profile["operatingHours"],
        "isPublic": profile["isPublic"],
    }
    provider.update_profile({"operatingHours": DEFAULT_HOURS, "isPublic": True})
    yield
    provider.update_profile(original)


@pytest.fixture(scope="module")
def booking(provider, customer):
    profile = provider.profile()
    category_id = (profile.get("primaryCategory") or {}).get("id") or profile.get(
        "primaryCategoryId"
    )
    service = find_service(provider, category_id)

    created = None
    day = None
    for offset in range(0, 28, 7):
        day = future_weekday(0, 7 + offset)
        try:
            created = customer.create_booking(service["id"], day, "16:00")
            break
        except AssertionError:
            continue
    if created is None:
        pytest.skip("Tidak ada slot Senin yang bisa dipakai untuk booking konflik")

    provider.accept_booking(created["id"])
    yield {"service": service, "day": day, "booking": created}

    try:
        provider.update_service(service["id"], {"isActive": False})
    except AssertionError:
        pass


@pytest.fixture
def clean_time_off(provider):
    def day_off_dates():
        today = dt.date.today()
        availability = provider.availability(today, today + dt.timedelta(days=56))
        return {item["date"] for item in availability["days"] if item["isDayOff"]}

    before = day_off_dates()
    yield
    for value in day_off_dates() - before:
        try:
            provider.remove_time_off(dt.date.fromisoformat(value))
        except AssertionError:
            pass


@pytest.fixture
def driver():
    options = webdriver.ChromeOptions()
    options.add_argument("--window-size=1366,1100")
    if os.getenv("HEADLESS") == "1":
        options.add_argument("--headless=new")
    browser = webdriver.Chrome(options=options)
    yield browser
    browser.quit()


# ---------------------------------------------------------------------------
# Helper UI
# ---------------------------------------------------------------------------


def login(driver, api):
    driver.get(BASE_URL + "/login")
    driver.delete_all_cookies()
    for cookie in api.session.cookies:
        driver.add_cookie({"name": cookie.name, "value": cookie.value, "path": "/"})


def wait(driver):
    return WebDriverWait(driver, WAIT)


def css(driver, selector):
    return wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, selector)))


def body_text(driver):
    return norm(driver.find_element(By.TAG_NAME, "body").text)


def toast(driver, text):
    wait(driver).until(lambda d: text in norm(d.find_element(By.CSS_SELECTOR, ".toast-stack").text))


def type_into(element, text):
    element.send_keys(Keys.CONTROL, "a")
    element.send_keys(Keys.DELETE)
    if text:
        element.send_keys(text)


def set_react_value(driver, element, value):
    driver.execute_script(
        "const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;"
        "setter.call(arguments[0], arguments[1]);"
        "arguments[0].dispatchEvent(new Event('input', { bubbles: true }));",
        element,
        value,
    )


def accept_confirm(driver):
    alert = wait(driver).until(EC.alert_is_present())
    alert.accept()


def open_schedule(driver, api):
    login(driver, api)
    driver.get(BASE_URL + "/provider/dashboard/schedule")
    wait(driver).until(
        lambda d: d.find_elements(By.CSS_SELECTOR, ".sch-calendar")
        or d.find_elements(By.CSS_SELECTOR, ".sch-state--error")
    )
    if driver.find_elements(By.CSS_SELECTOR, ".sch-state--error"):
        raise AssertionError(f"Halaman jadwal gagal dimuat: {body_text(driver)}")


def go_to_month(driver, target):
    for _ in range(8):
        title = norm(css(driver, "#sch-calendar-title").text)
        current_month, current_year = title.split()
        current = dt.date(int(current_year), MONTHS_ID.index(current_month) + 1, 1)
        if month_index(current) == month_index(target):
            return
        arrow = "[aria-label='Bulan berikutnya']" if current < target else "[aria-label='Bulan sebelumnya']"
        driver.find_element(By.CSS_SELECTOR, arrow).click()
        wait(driver).until(
            lambda d: norm(css(d, "#sch-calendar-title").text) != title
        )
    raise AssertionError(f"Tidak berhasil membuka bulan {month_label(target)}")


def pick_day(driver, target):
    go_to_month(driver, target)
    label = date_label(target)
    literal = xpath_literal(label)
    driver.find_element(
        By.XPATH,
        "//button[contains(concat(' ', normalize-space(@class), ' '), ' sch-day-cell ')"
        f" and starts-with(@aria-label, {literal})]",
    ).click()
    wait(driver).until(lambda d: norm(css(d, "#sch-day-title").text) == label)


def day_row(driver, day):
    for row in driver.find_elements(By.CSS_SELECTOR, ".prf-hour-row"):
        if norm(row.find_element(By.CSS_SELECTOR, ".prf-hour-day").text) == day:
            return row
    raise AssertionError(f"Baris hari {day} tidak ditemukan")


def set_weekly_day(driver, day, open_time, close_time):
    row = day_row(driver, day)
    checkbox = row.find_element(By.CSS_SELECTOR, ".prf-hour-toggle input")
    if not checkbox.is_selected():
        checkbox.click()
    set_react_value(
        driver, row.find_element(By.CSS_SELECTOR, f"[aria-label='Jam buka hari {day}']"), open_time
    )
    set_react_value(
        driver, row.find_element(By.CSS_SELECTOR, f"[aria-label='Jam tutup hari {day}']"), close_time
    )


def save_weekly(driver):
    driver.find_element(
        By.XPATH,
        "//div[contains(@class,'sch-weekly')]//button[contains(normalize-space(.), 'Simpan Jadwal Mingguan')]",
    ).click()


def day_action(driver, label):
    driver.find_element(
        By.XPATH,
        f"//div[contains(@class,'sch-day-actions')]//button[contains(normalize-space(.), '{label}')]",
    ).click()


def modal_field(driver, label):
    literal = xpath_literal(label)
    return driver.find_element(
        By.XPATH,
        f"//div[contains(@class,'sch-modal')]//label[.//span[normalize-space()={literal}]]//input",
    )


def modal_button(driver, label):
    return driver.find_element(
        By.XPATH,
        f"//div[contains(@class,'sch-modal')]//button[normalize-space()='{label}']",
    )


def modal_text(driver):
    return norm(css(driver, ".sch-modal").text)


def expect_modal_text(driver, text):
    wait(driver).until(lambda d: text in modal_text(d))


def slot_element(driver, label):
    for button in driver.find_elements(By.CSS_SELECTOR, ".sch-slots button.sch-slot"):
        if norm(button.find_element(By.CSS_SELECTOR, ".sch-slot__time").text) == label:
            return button
    raise AssertionError(f'Slot "{label}" tidak ditemukan')


def click_slot(driver, label):
    button = slot_element(driver, label)
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", button)
    try:
        button.click()
    except ElementClickInterceptedException:
        driver.execute_script("arguments[0].click();", button)


# ---------------------------------------------------------------------------
# TS SCH-001 Kalender dan jadwal mingguan
# ---------------------------------------------------------------------------


@tc("TC-SCH-01")
def test_kalender_bulan_berjalan(case_id, driver, provider):
    today = dt.date.today()
    start = today.replace(day=1)
    end = (start.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)

    availability = provider.availability(start, end)
    assert availability["from"] == start.isoformat()
    assert availability["to"] == end.isoformat()
    assert len(availability["days"]) >= 28

    open_schedule(driver, provider)
    assert norm(css(driver, "#sch-calendar-title").text) == month_label(today)
    assert len(driver.find_elements(By.CSS_SELECTOR, ".sch-stat")) == 4
    assert driver.find_elements(By.CSS_SELECTOR, ".sch-day-cell")


@tc("TC-SCH-02")
def test_ubah_jam_mingguan(case_id, driver, provider):
    day = future_weekday(0)
    open_schedule(driver, provider)
    set_weekly_day(driver, "Senin", "08:00", "18:00")
    save_weekly(driver)
    toast(driver, "Jadwal mingguan berhasil diperbarui.")

    availability = provider.availability(day, day)
    monday = availability["days"][0]
    assert monday["isDayOff"] is False
    assert monday["open"] == "08:00"
    assert monday["close"] == "18:00"

    hours = availability["operatingHours"]
    hours["monday"] = {"isOpen": True, "open": "08:00", "close": "17:00"}
    provider.update_schedule(hours)


@tc("TC-SCH-03")
def test_perubahan_jam_konflik_booking(case_id, driver, provider, booking):
    day = booking["day"]
    open_schedule(driver, provider)
    set_weekly_day(driver, "Senin", "08:00", "15:00")
    save_weekly(driver)
    wait(driver).until(
        lambda d: d.find_elements(By.CSS_SELECTOR, ".sch-weekly .sch-alert--error")
    )
    assert "tidak dapat diubah karena" in norm(
        css(driver, ".sch-weekly .sch-alert--error").text
    )
    toast(driver, "tidak dapat diubah karena")

    monday = provider.availability(day, day)["days"][0]
    assert monday["close"] == "17:00"


# ---------------------------------------------------------------------------
# TS SCH-002 Waktu libur
# ---------------------------------------------------------------------------


@tc("TC-SCH-04")
def test_tandai_waktu_libur(case_id, driver, provider, clean_time_off):
    day = future_weekday(2)
    reason = "Acara keluarga pengujian otomatis"
    open_schedule(driver, provider)
    pick_day(driver, day)
    day_action(driver, "Tandai Libur")
    css(driver, ".sch-modal")
    set_react_value(driver, modal_field(driver, "Mulai tanggal"), day.isoformat())
    set_react_value(driver, modal_field(driver, "Selesai tanggal"), day.isoformat())
    type_into(modal_field(driver, "Alasan (opsional)"), reason)
    modal_button(driver, "Simpan Waktu Libur").click()
    toast(driver, "Waktu libur berhasil ditambahkan.")
    wait(driver).until(lambda d: "Penyedia libur pada tanggal ini" in body_text(d))
    assert reason in body_text(driver)

    availability = provider.availability(day, day)
    assert availability["days"][0]["isDayOff"] is True
    assert availability["days"][0]["dayOffReason"] == reason


@tc("TC-SCH-05")
def test_waktu_libur_konflik_booking(case_id, driver, provider, booking, clean_time_off):
    day = booking["day"]
    open_schedule(driver, provider)
    pick_day(driver, day)
    day_action(driver, "Tandai Libur")
    css(driver, ".sch-modal")
    set_react_value(driver, modal_field(driver, "Mulai tanggal"), day.isoformat())
    set_react_value(driver, modal_field(driver, "Selesai tanggal"), day.isoformat())
    modal_button(driver, "Simpan Waktu Libur").click()
    expect_modal_text(driver, "masih ada booking aktif")
    modal_button(driver, "Batal").click()

    payload = provider.create_time_off(day, day, expect=409)
    assert payload["error"]["code"] == "TIME_OFF_CONFLICT_WITH_BOOKINGS"


@tc("TC-SCH-06")
def test_buka_kembali_waktu_libur(case_id, driver, provider, clean_time_off):
    day = future_weekday(3)
    provider.create_time_off(day, day, "Keperluan pengujian buka libur")
    open_schedule(driver, provider)
    pick_day(driver, day)
    day_action(driver, "Buka Kembali Tanggal Ini")
    accept_confirm(driver)
    toast(driver, "Waktu libur berhasil dibuka kembali.")

    availability = provider.availability(day, day)
    assert availability["days"][0]["isDayOff"] is False


# ---------------------------------------------------------------------------
# TS SCH-003 Slot harian
# ---------------------------------------------------------------------------


@tc("TC-SCH-07")
def test_tutup_slot_tersedia(case_id, driver, provider):
    day = future_weekday(1)
    day_data = provider.availability(day, day)["days"][0]
    slot = next(item for item in day_data["slots"] if item["status"] == "available")

    open_schedule(driver, provider)
    pick_day(driver, day)
    click_slot(driver, slot["time"])
    accept_confirm(driver)
    toast(driver, "Slot berhasil ditutup.")

    updated = provider.availability(day, day)["days"][0]
    closed = next(item for item in updated["slots"] if item["time"] == slot["time"])
    assert closed["status"] == "closed"

    provider.update_slot(day, slot["time"], True)


@tc("TC-SCH-08")
def test_slot_booking_tidak_bisa_ditutup(case_id, driver, provider, booking):
    day = booking["day"]
    label = slot_label("16:00")
    open_schedule(driver, provider)
    pick_day(driver, day)
    booked = driver.find_element(By.CSS_SELECTOR, ".sch-slot--booked")
    assert label in norm(booked.text)
    assert "Booking aktif" in norm(booked.text)

    payload = provider.update_slot(day, label, False, expect=409)
    assert payload["error"]["code"] == "SLOT_PROTECTED_BY_BOOKING"


@tc("TC-SCH-09")
def test_tambah_slot_hari_tutup(case_id, driver, provider):
    day = future_weekday(6)
    start = f"{random.randint(9, 15):02d}:00"
    end = f"{int(start[:2]) + 1:02d}:{start[3:]}"
    label = slot_label(start)

    open_schedule(driver, provider)
    pick_day(driver, day)
    day_action(driver, "Tambah Slot")
    css(driver, ".sch-modal")
    set_react_value(driver, modal_field(driver, "Jam mulai"), start)
    set_react_value(driver, modal_field(driver, "Jam selesai"), end)
    modal_button(driver, "Buka Slot").click()
    toast(driver, "Slot berhasil dibuka kembali.")
    wait(driver).until(lambda d: "Slot tambahan" in body_text(d))

    day_data = provider.availability(day, day)["days"][0]
    slot = next(item for item in day_data["slots"] if item["time"] == label)
    assert slot["isCustom"] is True
    assert slot["status"] == "available"

    provider.update_slot(day, label, False)


# ---------------------------------------------------------------------------
# TS SCH-004 Ketersediaan publik dan booking
# ---------------------------------------------------------------------------


@tc("TC-SCH-10")
def test_ketersediaan_publik(case_id, driver, customer, provider, booking):
    day = booking["day"]
    provider_id = provider.me()["id"]
    response = public_get(
        f"/providers/{provider_id}/availability",
        params={"from": day.isoformat(), "to": day.isoformat()},
    )
    assert response.status_code == 200, response.text
    payload = response.json()["data"]["availability"]
    assert payload["days"][0]["date"] == day.isoformat()
    assert all(day_data.get("dayOffReason") is None for day_data in payload["days"])

    login(driver, customer)
    driver.get(f"{BASE_URL}/customer/booking/new?serviceId={booking['service']['id']}")
    css(driver, "#booking-date")
    set_react_value(driver, driver.find_element(By.ID, "booking-date"), day.isoformat())
    wait(driver).until(lambda d: d.find_elements(By.CSS_SELECTOR, ".booking-slot"))


@tc("TC-SCH-11")
def test_booking_slot_terisi_ditolak(case_id, customer, booking):
    payload = customer.request(
        "POST",
        "/bookings",
        expect=409,
        json={
            "serviceId": booking["service"]["id"],
            "packageId": None,
            "workDate": booking["day"].isoformat(),
            "workTime": booking_time("16:00"),
        },
    )
    assert payload["error"]["code"] == "BOOKING_SLOT_UNAVAILABLE"


@tc("TC-SCH-12")
def test_otorisasi_jadwal(case_id, driver, customer, provider):
    login(driver, customer)
    driver.get(BASE_URL + "/provider/dashboard/schedule")
    wait(driver).until(lambda d: "/provider/dashboard/schedule" not in d.current_url)
    assert "/customer" in driver.current_url

    payload = customer.request(
        "PATCH",
        "/providers/me/availability/schedule",
        expect=403,
        json={"operatingHours": DEFAULT_HOURS},
    )
    assert payload["error"]["code"] == "FORBIDDEN"

    anonymous = requests.patch(
        API_URL + "/providers/me/availability/schedule",
        json={"operatingHours": DEFAULT_HOURS},
        timeout=30,
    )
    assert anonymous.status_code == 401

    provider_id = provider.me()["id"]
    today = dt.date.today()
    response = public_get(
        f"/providers/{provider_id}/availability",
        params={"from": today.isoformat(), "to": today.isoformat()},
    )
    assert response.status_code == 200


@tc("TC-SCH-13")
def test_validasi_tanggal_dan_rentang(case_id, driver, provider, clean_time_off):
    today = dt.date.today()
    yesterday = today - dt.timedelta(days=1)

    past = provider.create_time_off(yesterday, yesterday, expect=400)
    assert past["error"]["code"] == "TIME_OFF_DATE_IN_PAST"

    too_long = provider.request(
        "GET",
        f"/providers/me/availability?from={today.isoformat()}&to={(today + dt.timedelta(days=90)).isoformat()}",
        expect=400,
    )
    assert too_long["error"]["code"] == "AVAILABILITY_RANGE_TOO_LONG"

    long_time_off = provider.create_time_off(
        today, today + dt.timedelta(days=32), expect=400
    )
    assert long_time_off["error"]["code"] == "TIME_OFF_RANGE_TOO_LONG"

    day = future_weekday(4)
    open_schedule(driver, provider)
    pick_day(driver, day)
    day_action(driver, "Tandai Libur")
    css(driver, ".sch-modal")
    set_react_value(driver, modal_field(driver, "Mulai tanggal"), yesterday.isoformat())
    set_react_value(driver, modal_field(driver, "Selesai tanggal"), yesterday.isoformat())
    modal_button(driver, "Simpan Waktu Libur").click()
    expect_modal_text(driver, "Waktu libur hanya dapat dimulai hari ini atau setelahnya.")

    set_react_value(driver, modal_field(driver, "Mulai tanggal"), today.isoformat())
    set_react_value(
        driver, modal_field(driver, "Selesai tanggal"), (today + dt.timedelta(days=32)).isoformat()
    )
    modal_button(driver, "Simpan Waktu Libur").click()
    expect_modal_text(driver, "Waktu libur maksimal 31 hari dalam sekali pengaturan.")
    modal_button(driver, "Batal").click()
