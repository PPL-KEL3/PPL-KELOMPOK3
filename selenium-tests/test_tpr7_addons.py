"""
PBI-07 / TPR-7: Layanan Tambahan / Add-on (sheet Excel "Service Offering").

Satu fungsi/parameter tes = satu Case ID di Excel (`TC.ADD.001.001` s.d. `TC.ADD.010.003`, 37 TC).
Nama tes di output pytest berbentuk `test_xxx[TC.ADD.004.003]`, jadi hasil `pytest -v`
bisa langsung dipindah ke kolom Status di Excel.

Data uji:
- Semua add-on uji dibuat di dalam satu jasa khusus bernama "[E2E] Jasa Add-on" milik akun
  penyedia uji (E2E_PROVIDER_A). Sebelum tiap tes, semua add-on di jasa itu di-soft-delete
  supaya tiap tes mulai dari kondisi bersih.
- Setelah semua tes selesai, add-on dibersihkan dan jasa "[E2E] Jasa Add-on" dinonaktifkan
  (jasa tidak bisa dihapus permanen karena tabel add-on memakai ON DELETE RESTRICT).

Jalankan:   pytest test_tpr7_addons.py -v
Satu kasus: pytest test_tpr7_addons.py -v -k "TC.ADD.004.003"
"""

import os
import pathlib

import pytest
import requests
from selenium import webdriver
from selenium.common.exceptions import ElementClickInterceptedException
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait


# ---------------------------------------------------------------------------
# Konfigurasi
# ---------------------------------------------------------------------------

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
WAIT = int(os.getenv("E2E_WAIT_SECONDS", "30"))
SERVICE_NAME = "[E2E] Jasa Add-on"


def env_account(prefix):
    email = os.getenv(f"{prefix}_EMAIL")
    password = os.getenv(f"{prefix}_PASSWORD")
    if not email or not password:
        pytest.skip(
            f"Akun {prefix}_EMAIL / {prefix}_PASSWORD belum diisi di selenium-tests/.env"
        )
    return email, password


def tc(case_id):
    """Menamai tes persis dengan Case ID di Excel."""
    return pytest.mark.parametrize("case_id", [case_id], ids=[case_id])


# ---------------------------------------------------------------------------
# Helper API (menyiapkan dan membersihkan data, bukan bagian yang diuji)
# ---------------------------------------------------------------------------

class Api:
    def __init__(self, email, password):
        self.email = email
        self.password = password
        self.session = requests.Session()
        self.relogin()

    def relogin(self):
        self.session.cookies.clear()
        self.call(
            "POST",
            "/auth/login",
            json={"email": self.email, "password": self.password},
        )

    def call(self, method, path, **kwargs):
        last_error = None
        relogged = False
        for attempt in range(3):
            try:
                response = self.session.request(
                    method, API_URL + path, timeout=60, **kwargs
                )
            except requests.exceptions.RequestException as err:
                last_error = err
                if attempt < 2:
                    continue
                raise
            payload = response.json() if response.content else {}
            if response.status_code == 401 and path != "/auth/login" and not relogged:
                relogged = True
                self.relogin()
                continue
            if response.status_code == 502 and attempt < 2:
                continue
            if not response.ok:
                raise AssertionError(
                    f"{method} {path} gagal ({response.status_code}): {payload}"
                )
            return payload.get("data", payload)
        raise last_error  # pragma: no cover

    def services(self):
        return self.call("GET", "/services/mine")["services"]

    def addons(self, service_id):
        return self.call("GET", f"/add-ons/mine?serviceId={service_id}")["addOns"]

    def add_addon(self, service_id, name, price, description="", active=True):
        return self.call(
            "POST",
            "/add-ons",
            json={
                "serviceId": service_id,
                "name": name,
                "description": description,
                "price": price,
                "isActive": active,
            },
        )["addOn"]

    def delete_addon(self, addon_id):
        self.call("DELETE", f"/add-ons/{addon_id}")

    def clear_addons(self, service_id):
        for item in self.addons(service_id):
            self.delete_addon(item["id"])


def ensure_e2e_service(api):
    existing_services = api.services()
    for service in existing_services:
        if service["name"] == SERVICE_NAME:
            if not service.get("isActive", True):
                api.call("PATCH", f"/services/{service['id']}", json={"isActive": True})
            return service["id"]

    category_id = next(
        (s.get("categoryId") for s in existing_services if s.get("categoryId")),
        None,
    )
    if not category_id:
        categories = api.call("GET", "/categories")["categories"]
        if not categories:
            pytest.skip("Belum ada kategori jasa di database")
        category_id = categories[0]["id"]

    created = api.call(
        "POST",
        "/services",
        json={
            "categoryId": category_id,
            "name": SERVICE_NAME,
            "description": "Jasa khusus pengujian otomatis Selenium TPR-7. Aman diabaikan.",
            "price": 100000,
            "isActive": True,
        },
    )
    return created["service"]["id"]


# ---------------------------------------------------------------------------
# Fixture
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def api_a():
    return Api(*env_account("E2E_PROVIDER_A"))


@pytest.fixture(scope="module")
def service_id(api_a):
    sid = ensure_e2e_service(api_a)
    yield sid
    try:
        api_a.clear_addons(sid)
        api_a.call("PATCH", f"/services/{sid}", json={"isActive": False})
    except AssertionError as error:
        print(f"Peringatan pembersihan data TPR-7: {error}")


@pytest.fixture(autouse=True)
def clean_addons(api_a, service_id):
    api_a.clear_addons(service_id)
    yield


@pytest.fixture
def driver():
    options = webdriver.ChromeOptions()
    options.add_argument("--window-size=1366,900")
    if os.getenv("HEADLESS") == "1":
        options.add_argument("--headless=new")
    browser = webdriver.Chrome(options=options)
    yield browser
    browser.quit()


# ---------------------------------------------------------------------------
# Helper UI
# ---------------------------------------------------------------------------

def login(driver, api):
    """Masuk memakai sesi segar dari API (cookie httpOnly loka_at / loka_rt)."""
    api.call("GET", "/auth/me")
    driver.get(BASE_URL + "/login")
    for cookie in api.session.cookies:
        driver.add_cookie({"name": cookie.name, "value": cookie.value, "path": "/"})


def wait(driver):
    return WebDriverWait(driver, WAIT)


def tid(driver, name):
    return wait(driver).until(
        EC.visibility_of_element_located((By.CSS_SELECTOR, f"[data-testid='{name}']"))
    )


def all_tid(driver, name):
    return driver.find_elements(By.CSS_SELECTOR, f"[data-testid='{name}']")


def wait_gone(driver, name):
    wait(driver).until(
        EC.invisibility_of_element_located((By.CSS_SELECTOR, f"[data-testid='{name}']"))
    )


def toast(driver, text):
    wait(driver).until(
        EC.text_to_be_present_in_element((By.CSS_SELECTOR, ".toast-stack"), text)
    )


def click_el(driver, element):
    driver.execute_script(
        "arguments[0].scrollIntoView({block: 'center', behavior: 'instant'});",
        element,
    )
    try:
        element.click()
    except ElementClickInterceptedException:
        assert element.is_displayed() and element.is_enabled()
        driver.execute_script("arguments[0].click();", element)


def open_addons(driver, service_id):
    driver.get(f"{BASE_URL}/provider/dashboard/add-ons?serviceId={service_id}")
    wait(driver).until(lambda d: all_tid(d, "ao-row") or all_tid(d, "ao-state"))


def row_by_name(driver, name):
    for row in all_tid(driver, "ao-row"):
        if row.find_element(By.CSS_SELECTOR, "[data-testid='ao-name']").text == name:
            return row
    raise AssertionError(f'Baris add-on "{name}" tidak ditemukan')


def row_names(driver):
    return [
        row.find_element(By.CSS_SELECTOR, "[data-testid='ao-name']").text
        for row in all_tid(driver, "ao-row")
    ]


def type_into(element, text):
    element.send_keys(Keys.CONTROL, "a")
    element.send_keys(Keys.DELETE)
    if text:
        element.send_keys(text)


def open_add_modal(driver):
    click_el(driver, tid(driver, "ao-add"))
    tid(driver, "ao-form-modal")


def fill_form(driver, name=None, price=None, description=None, active=None):
    if name is not None:
        type_into(driver.find_element(By.ID, "addon-name-input"), name)
    if price is not None:
        type_into(driver.find_element(By.ID, "addon-price-input"), price)
    if description is not None:
        type_into(driver.find_element(By.ID, "addon-description-input"), description)
    if active is not None:
        checkbox = driver.find_element(By.CSS_SELECTOR, "[data-testid='ao-form-active']")
        if checkbox.is_selected() != active:
            click_el(driver, checkbox)


def submit(driver):
    click_el(driver, tid(driver, "ao-form-submit"))


def assert_field_error(driver, message):
    wait(driver).until(
        EC.text_to_be_present_in_element(
            (By.CSS_SELECTOR, "[data-testid='ao-form-modal']"), message
        )
    )
    errors = [e.text for e in all_tid(driver, "ao-field-error")]
    assert any(
        message in text for text in errors
    ), f"Pesan '{message}' tidak muncul. Ditemukan: {errors}"
    assert all_tid(driver, "ao-form-modal"), "Modal seharusnya tetap terbuka"


def add_and_expect_saved(
    driver, service_id, name, price, description="", expected_price=None
):
    open_addons(driver, service_id)
    open_add_modal(driver)
    fill_form(driver, name=name, price=price, description=description)
    submit(driver)
    wait_gone(driver, "ao-form-modal")
    toast(driver, f'Layanan tambahan "{name}" ditambahkan.')
    saved = row_by_name(driver, name)
    if expected_price:
        assert (
            saved.find_element(By.CSS_SELECTOR, "[data-testid='ao-price']").text
            == expected_price
        )
    return saved


# ---------------------------------------------------------------------------
# TS.ADD.001 Akses & tampilan
# ---------------------------------------------------------------------------

@tc("TC.ADD.001.001")
def test_akses_halaman_dari_sidebar(case_id, driver, api_a, service_id):
    login(driver, api_a)
    driver.get(BASE_URL + "/provider/dashboard")
    nav_links = wait(driver).until(
        lambda d: d.find_elements(By.CSS_SELECTOR, ".prov-nav__item")
    )
    labels = [el.text.strip() for el in nav_links]
    assert labels.index("Layanan Tambahan") == labels.index("Paket & Harga") + 1

    menu = wait(driver).until(
        EC.element_to_be_clickable(
            (By.CSS_SELECTOR, "a[href='/provider/dashboard/add-ons']")
        )
    )
    menu.click()
    wait(driver).until(EC.url_contains("/provider/dashboard/add-ons"))
    wait(driver).until(
        EC.text_to_be_present_in_element(
            (By.TAG_NAME, "body"), "Layanan Tambahan (Add-on)"
        )
    )
    active = driver.find_element(
        By.CSS_SELECTOR, "a[href='/provider/dashboard/add-ons']"
    )
    assert active.get_attribute("aria-current") == "page"


@tc("TC.ADD.001.002")
def test_penyedia_belum_punya_jasa(case_id, driver):
    api_empty = Api(*env_account("E2E_PROVIDER_EMPTY"))
    if api_empty.services():
        pytest.skip("Akun E2E_PROVIDER_EMPTY harus tidak punya jasa")
    login(driver, api_empty)
    driver.get(BASE_URL + "/provider/dashboard/add-ons")
    assert tid(driver, "ao-state-title").text == "Kamu belum punya jasa."
    assert driver.find_element(
        By.XPATH, "//a[normalize-space()='Buat Jasa']"
    ).is_displayed()
    assert not tid(driver, "ao-add").is_enabled()


@tc("TC.ADD.001.003")
def test_jasa_belum_punya_addon(case_id, driver, api_a, service_id):
    login(driver, api_a)
    driver.get(BASE_URL + "/provider/dashboard/add-ons")
    select = wait(driver).until(
        EC.visibility_of_element_located((By.ID, "ao-service-select"))
    )
    Select(select).select_by_value(service_id)
    wait(driver).until(
        EC.text_to_be_present_in_element(
            (By.CSS_SELECTOR, "[data-testid='ao-state-title']"),
            "Belum ada layanan tambahan untuk jasa ini.",
        )
    )
    assert tid(driver, "ao-empty-add").is_displayed()


# ---------------------------------------------------------------------------
# TS.ADD.002 Tambah layanan tambahan
# ---------------------------------------------------------------------------

@pytest.mark.alur_utama
@tc("TC.ADD.002.001")
def test_tambah_addon_aktif_valid(case_id, driver, api_a, service_id):
    login(driver, api_a)
    open_addons(driver, service_id)
    open_add_modal(driver)
    fill_form(
        driver,
        name="Lapisan Anti Jamur",
        price="45000",
        description="Aplikasi cairan anti lumut sebelum pelapisan.",
        active=True,
    )
    submit(driver)
    wait_gone(driver, "ao-form-modal")
    toast(driver, 'Layanan tambahan "Lapisan Anti Jamur" ditambahkan.')
    saved = row_by_name(driver, "Lapisan Anti Jamur")
    assert saved.find_element(By.CSS_SELECTOR, "[data-testid='ao-status']").text == "Aktif"
    assert (
        saved.find_element(By.CSS_SELECTOR, "[data-testid='ao-price']").text
        == "+Rp 45.000"
    )


@tc("TC.ADD.002.002")
def test_tambah_addon_nonaktif_tanpa_deskripsi(case_id, driver, api_a, service_id):
    login(driver, api_a)
    open_addons(driver, service_id)
    open_add_modal(driver)
    fill_form(
        driver,
        name="Uji Siram Bertekanan",
        price="150000",
        description="",
        active=False,
    )
    submit(driver)
    wait_gone(driver, "ao-form-modal")
    saved = row_by_name(driver, "Uji Siram Bertekanan")
    assert (
        saved.find_element(By.CSS_SELECTOR, "[data-testid='ao-status']").text
        == "Nonaktif"
    )
    assert (
        saved.find_element(By.CSS_SELECTOR, "[data-testid='ao-price']").text
        == "+Rp 150.000"
    )


@tc("TC.ADD.002.003")
def test_daftar_urut_biaya_termurah(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Pipa PVC", 120000)
    api_a.add_addon(service_id, "Anti Jamur", 45000)
    login(driver, api_a)
    open_addons(driver, service_id)
    prices = [
        row.find_element(By.CSS_SELECTOR, "[data-testid='ao-price']").text
        for row in all_tid(driver, "ao-row")
    ]
    assert prices == ["+Rp 45.000", "+Rp 120.000"]


# ---------------------------------------------------------------------------
# TS.ADD.003 Validasi nama add-on (BVA dua nilai + duplikat)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "case_id,name,message",
    [
        ("TC.ADD.003.001", "   ", "Nama layanan tambahan wajib diisi (minimal 3 karakter)."),
        ("TC.ADD.003.002", "ab", "Nama layanan tambahan wajib diisi (minimal 3 karakter)."),
        ("TC.ADD.003.005", "A" * 101, "Nama layanan tambahan maksimal 100 karakter."),
    ],
    ids=["TC.ADD.003.001", "TC.ADD.003.002", "TC.ADD.003.005"],
)
def test_nama_ditolak(case_id, name, message, driver, api_a, service_id):
    login(driver, api_a)
    open_addons(driver, service_id)
    open_add_modal(driver)
    fill_form(driver, name=name, price="45000")
    submit(driver)
    assert_field_error(driver, message)


@pytest.mark.parametrize(
    "case_id,name",
    [
        ("TC.ADD.003.003", "Abc"),
        ("TC.ADD.003.004", "A" * 100),
    ],
    ids=["TC.ADD.003.003", "TC.ADD.003.004"],
)
def test_nama_batas_diterima(case_id, name, driver, api_a, service_id):
    login(driver, api_a)
    saved = add_and_expect_saved(driver, service_id, name, "45000")
    assert (
        len(saved.find_element(By.CSS_SELECTOR, "[data-testid='ao-name']").text)
        == len(name)
    )


@tc("TC.ADD.003.006")
def test_nama_duplikat_ditolak(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Pembersihan Talang", 75000)
    login(driver, api_a)
    open_addons(driver, service_id)
    open_add_modal(driver)
    fill_form(driver, name="pembersihan talang", price="75000")
    submit(driver)
    assert_field_error(driver, "Nama layanan tambahan sudah dipakai di jasa ini.")


# ---------------------------------------------------------------------------
# TS.ADD.004 Validasi harga tambahan (BVA tiga nilai + Rp 0)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "case_id,name,price,message",
    [
        ("TC.ADD.004.001", "Ekstra A", "", "Harga layanan tambahan wajib diisi."),
        (
            "TC.ADD.004.003",
            "Ekstra Gratis",
            "0",
            "Harga layanan tambahan minimal Rp 1.000 (tidak boleh Rp 0).",
        ),
        (
            "TC.ADD.004.004",
            "Ekstra Bawah",
            "999",
            "Harga layanan tambahan minimal Rp 1.000 (tidak boleh Rp 0).",
        ),
        (
            "TC.ADD.004.009",
            "Ekstra Lebih",
            "100000001",
            "Harga maksimal Rp 100.000.000 dan harus bilangan bulat Rupiah.",
        ),
    ],
    ids=["TC.ADD.004.001", "TC.ADD.004.003", "TC.ADD.004.004", "TC.ADD.004.009"],
)
def test_harga_ditolak(case_id, name, price, message, driver, api_a, service_id):
    login(driver, api_a)
    open_addons(driver, service_id)
    open_add_modal(driver)
    fill_form(driver, name=name, price=price)
    submit(driver)
    assert_field_error(driver, message)


@tc("TC.ADD.004.002")
def test_harga_hanya_menerima_angka(case_id, driver, api_a, service_id):
    login(driver, api_a)
    open_addons(driver, service_id)
    open_add_modal(driver)
    field = driver.find_element(By.ID, "addon-price-input")
    field.send_keys("1500,5")
    assert field.get_attribute("value") == "15.005"


@pytest.mark.parametrize(
    "case_id,name,price,shown",
    [
        ("TC.ADD.004.005", "Ekstra Min", "1000", "+Rp 1.000"),
        ("TC.ADD.004.006", "Ekstra Min Plus", "1001", "+Rp 1.001"),
        ("TC.ADD.004.007", "Ekstra Maks Min1", "99999999", "+Rp 99.999.999"),
        ("TC.ADD.004.008", "Ekstra Maks", "100000000", "+Rp 100.000.000"),
    ],
    ids=["TC.ADD.004.005", "TC.ADD.004.006", "TC.ADD.004.007", "TC.ADD.004.008"],
)
def test_harga_batas_diterima(case_id, name, price, shown, driver, api_a, service_id):
    login(driver, api_a)
    add_and_expect_saved(driver, service_id, name, price, expected_price=shown)


# ---------------------------------------------------------------------------
# TS.ADD.005 Validasi deskripsi (BVA dua nilai)
# ---------------------------------------------------------------------------

@tc("TC.ADD.005.001")
def test_deskripsi_500_diterima(case_id, driver, api_a, service_id):
    login(driver, api_a)
    saved = add_and_expect_saved(
        driver, service_id, "Ekstra Deskripsi", "50000", description="D" * 500
    )
    assert (
        len(saved.find_element(By.CSS_SELECTOR, "[data-testid='ao-desc']").text) == 500
    )


@tc("TC.ADD.005.002")
def test_deskripsi_501_ditolak(case_id, driver, api_a, service_id):
    login(driver, api_a)
    open_addons(driver, service_id)
    open_add_modal(driver)
    fill_form(driver, name="Ekstra Panjang", price="50000", description="D" * 501)
    submit(driver)
    assert_field_error(driver, "Deskripsi layanan tambahan maksimal 500 karakter.")


# ---------------------------------------------------------------------------
# TS.ADD.006 Edit add-on & konfirmasi buang perubahan
# ---------------------------------------------------------------------------

@pytest.mark.alur_utama
@tc("TC.ADD.006.001")
def test_edit_addon_berhasil(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Pembersihan Talang", 75000, "Angkat daun kering.")
    login(driver, api_a)
    open_addons(driver, service_id)
    click_el(
        driver,
        row_by_name(driver, "Pembersihan Talang").find_element(
            By.CSS_SELECTOR, "[data-testid='ao-edit']"
        ),
    )
    tid(driver, "ao-form-modal")
    assert (
        driver.find_element(By.ID, "addon-service-input").get_attribute("disabled")
        is not None
    )
    fill_form(driver, name="Pembersihan Talang Plus", price="85000")
    submit(driver)
    wait_gone(driver, "ao-form-modal")
    toast(driver, "Perubahan layanan tambahan disimpan.")
    updated = row_by_name(driver, "Pembersihan Talang Plus")
    assert (
        updated.find_element(By.CSS_SELECTOR, "[data-testid='ao-price']").text
        == "+Rp 85.000"
    )


@tc("TC.ADD.006.002")
def test_tutup_edit_tanpa_perubahan(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Pembersihan Talang", 75000)
    login(driver, api_a)
    open_addons(driver, service_id)
    click_el(
        driver,
        row_by_name(driver, "Pembersihan Talang").find_element(
            By.CSS_SELECTOR, "[data-testid='ao-edit']"
        ),
    )
    tid(driver, "ao-form-modal")
    click_el(driver, tid(driver, "ao-form-cancel"))
    wait_gone(driver, "ao-form-modal")
    assert not all_tid(driver, "ao-discard-dialog")


@tc("TC.ADD.006.003")
def test_konfirmasi_buang_perubahan(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Pembersihan Talang", 75000)
    login(driver, api_a)
    open_addons(driver, service_id)
    click_el(
        driver,
        row_by_name(driver, "Pembersihan Talang").find_element(
            By.CSS_SELECTOR, "[data-testid='ao-edit']"
        ),
    )
    tid(driver, "ao-form-modal")
    fill_form(driver, price="95000")
    click_el(driver, tid(driver, "ao-form-cancel"))
    tid(driver, "ao-discard-dialog")

    click_el(driver, tid(driver, "ao-discard-keep"))
    wait_gone(driver, "ao-discard-dialog")
    assert tid(driver, "ao-form-modal").is_displayed()

    click_el(driver, tid(driver, "ao-form-cancel"))
    tid(driver, "ao-discard-dialog")
    click_el(driver, tid(driver, "ao-discard-confirm"))
    wait_gone(driver, "ao-form-modal")
    assert (
        row_by_name(driver, "Pembersihan Talang")
        .find_element(By.CSS_SELECTOR, "[data-testid='ao-price']")
        .text
        == "+Rp 75.000"
    )


# ---------------------------------------------------------------------------
# TS.ADD.007 Nonaktifkan & aktifkan lagi
# ---------------------------------------------------------------------------

@tc("TC.ADD.007.001")
def test_nonaktifkan_addon(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Lapisan Anti Jamur", 45000, active=True)
    login(driver, api_a)
    open_addons(driver, service_id)
    click_el(
        driver,
        row_by_name(driver, "Lapisan Anti Jamur").find_element(
            By.CSS_SELECTOR, "[data-testid='ao-toggle']"
        ),
    )
    toast(driver, 'Layanan tambahan "Lapisan Anti Jamur" dinonaktifkan.')
    row = row_by_name(driver, "Lapisan Anti Jamur")
    assert row.find_element(By.CSS_SELECTOR, "[data-testid='ao-status']").text == "Nonaktif"
    assert row.find_element(By.CSS_SELECTOR, "[data-testid='ao-toggle']").text == "Aktifkan"


@tc("TC.ADD.007.002")
def test_aktifkan_lagi_addon(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Lapisan Anti Jamur", 45000, active=False)
    login(driver, api_a)
    open_addons(driver, service_id)
    click_el(
        driver,
        row_by_name(driver, "Lapisan Anti Jamur").find_element(
            By.CSS_SELECTOR, "[data-testid='ao-toggle']"
        ),
    )
    toast(driver, 'Layanan tambahan "Lapisan Anti Jamur" diaktifkan lagi.')
    assert (
        row_by_name(driver, "Lapisan Anti Jamur")
        .find_element(By.CSS_SELECTOR, "[data-testid='ao-status']")
        .text
        == "Aktif"
    )


# ---------------------------------------------------------------------------
# TS.ADD.008 Hapus layanan tambahan (soft delete & reuse nama)
# ---------------------------------------------------------------------------

@tc("TC.ADD.008.001")
def test_batal_hapus_addon(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Uji Siram", 150000)
    login(driver, api_a)
    open_addons(driver, service_id)
    click_el(
        driver,
        row_by_name(driver, "Uji Siram").find_element(
            By.CSS_SELECTOR, "[data-testid='ao-delete']"
        ),
    )
    tid(driver, "ao-delete-dialog")
    target = tid(driver, "ao-delete-target").text
    assert "Uji Siram" in target and "+Rp 150.000" in target
    click_el(driver, tid(driver, "ao-delete-cancel"))
    wait_gone(driver, "ao-delete-dialog")
    assert "Uji Siram" in row_names(driver)


@pytest.mark.alur_utama
@tc("TC.ADD.008.002")
def test_hapus_addon_dengan_konfirmasi(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Uji Siram", 150000)
    login(driver, api_a)
    open_addons(driver, service_id)
    click_el(
        driver,
        row_by_name(driver, "Uji Siram").find_element(
            By.CSS_SELECTOR, "[data-testid='ao-delete']"
        ),
    )
    tid(driver, "ao-delete-dialog")
    click_el(driver, tid(driver, "ao-delete-confirm"))
    wait_gone(driver, "ao-delete-dialog")
    toast(driver, 'Layanan tambahan "Uji Siram" dihapus.')
    tid(driver, "ao-state")


@tc("TC.ADD.008.003")
def test_nama_terhapus_bisa_dipakai_lagi(case_id, driver, api_a, service_id):
    created = api_a.add_addon(service_id, "Uji Siram", 150000)
    api_a.delete_addon(created["id"])
    login(driver, api_a)
    add_and_expect_saved(
        driver, service_id, "Uji Siram", "160000", expected_price="+Rp 160.000"
    )


# ---------------------------------------------------------------------------
# TS.ADD.009 Filter status, pencarian & tampilan responsif mobile
# ---------------------------------------------------------------------------

@tc("TC.ADD.009.001")
def test_filter_status_semua_aktif_nonaktif(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Disinfektan", 35000, active=True)
    api_a.add_addon(service_id, "Pipa PVC", 120000, active=True)
    api_a.add_addon(service_id, "Uji Siram", 150000, active=False)
    login(driver, api_a)
    open_addons(driver, service_id)

    counts = [int(el.text) for el in all_tid(driver, "ao-filter-count")]
    assert counts == [3, 2, 1]

    click_el(driver, tid(driver, "ao-filter-active"))
    assert row_names(driver) == ["Disinfektan", "Pipa PVC"]

    click_el(driver, tid(driver, "ao-filter-inactive"))
    assert row_names(driver) == ["Uji Siram"]


@tc("TC.ADD.009.002")
def test_pencarian_nama_clear_dan_reset(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Disinfektan", 35000, active=True)
    api_a.add_addon(service_id, "Pipa PVC", 120000, active=True)
    api_a.add_addon(service_id, "Uji Siram", 150000, active=False)
    login(driver, api_a)
    open_addons(driver, service_id)

    search = tid(driver, "ao-search")
    type_into(search, "pipa")
    assert row_names(driver) == ["Pipa PVC"]

    click_el(driver, tid(driver, "ao-search-clear"))
    assert len(row_names(driver)) == 3

    type_into(search, "tidakada999")
    assert tid(driver, "ao-state-title").text == "Tidak ada layanan tambahan cocok."
    click_el(driver, tid(driver, "ao-reset-filter"))
    assert len(row_names(driver)) == 3


@tc("TC.ADD.009.003")
def test_tampilan_mobile_kartu_tanpa_overflow(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Disinfektan", 35000, active=True)
    api_a.add_addon(service_id, "Uji Siram", 150000, active=False)
    login(driver, api_a)
    driver.execute_cdp_cmd(
        "Emulation.setDeviceMetricsOverride",
        {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True},
    )
    driver.get(f"{BASE_URL}/provider/dashboard/add-ons?serviceId={service_id}")
    wait(driver).until(
        lambda d: len([c for c in all_tid(d, "ao-card") if c.is_displayed()]) == 2
    )
    overflow = driver.execute_script(
        "return document.documentElement.scrollWidth > window.innerWidth"
    )
    assert overflow is False


# ---------------------------------------------------------------------------
# TS.ADD.010 Pratinjau publik tanpa login
# ---------------------------------------------------------------------------

@pytest.mark.alur_utama
@tc("TC.ADD.010.001")
def test_publik_hanya_addon_aktif(case_id, driver, api_a, service_id):
    api_a.add_addon(service_id, "Pipa PVC", 120000, active=True)
    api_a.add_addon(service_id, "Anti Jamur", 45000, active=True)
    api_a.add_addon(service_id, "Uji Siram", 150000, active=False)

    driver.get(f"{BASE_URL}/preview/services/{service_id}/add-ons")
    tid(driver, "aopub-list")
    names = [e.text for e in all_tid(driver, "aopub-name")]
    prices = [e.text for e in all_tid(driver, "aopub-price")]
    assert names == ["Anti Jamur", "Pipa PVC"]
    assert prices == ["+Rp 45.000", "+Rp 120.000"]
    cta = tid(driver, "aopub-login-cta")
    assert "/login" in (cta.get_attribute("href") or "")


@tc("TC.ADD.010.002")
def test_publik_jasa_tanpa_addon_aktif(case_id, driver, service_id):
    driver.get(f"{BASE_URL}/preview/services/{service_id}/add-ons")
    assert tid(driver, "aopub-state-title").text == "Belum ada layanan tambahan aktif."


@tc("TC.ADD.010.003")
def test_publik_jasa_tidak_ditemukan(case_id, driver):
    driver.get(
        f"{BASE_URL}/preview/services/99999999-9999-4999-8999-999999999999/add-ons"
    )
    assert tid(driver, "aopub-state-title").text == "Jasa tidak ditemukan."
