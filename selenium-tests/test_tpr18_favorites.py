"""
PBI-18 / TPR-18: Favorit Saya (sheet Excel "Provider Offers & Trust"). Pemilik PBI: Rendy.

Satu fungsi tes = satu Case ID di Excel (lihat nama tes di output `pytest -v`).

Data uji:
- Akun customer (E2E_CUSTOMER_A / E2E_CUSTOMER_B) dan akun penyedia (E2E_PROVIDER_A).
- Jasa aktif "[E2E] Jasa Favorit" dan profil penyedia publik milik E2E_PROVIDER_A dipakai sebagai target.
- Daftar favorit customer dibersihkan lewat API sebelum/setelah tes agar setiap tes terisolasi.

Jalankan:  pytest test_tpr18_favorites.py -v
Satu kasus: pytest test_tpr18_favorites.py -v -k "TC.FAV.001.001"
"""

import os
import pathlib
import time

import pytest
import requests
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait


# ---------------------------------------------------------------------------
# Konfigurasi & Helper Lingkungan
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
WAIT = int(os.getenv("E2E_WAIT_SECONDS", "10"))
SERVICE_NAME = "[E2E] Jasa Favorit"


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


# ---------------------------------------------------------------------------
# Helper API
# ---------------------------------------------------------------------------

class Api:
    def __init__(self, email, password):
        self.session = requests.Session()
        last_err = None
        for attempt in range(4):
            try:
                self.call("POST", "/auth/login", json={"email": email, "password": password})
                last_err = None
                break
            except AssertionError as err:
                last_err = err
                if "502" in str(err) or "AUTH_SERVICE_ERROR" in str(err):
                    time.sleep(3 * (attempt + 1))
                    continue
                raise
        if last_err:
            raise last_err

    def call(self, method, path, **kwargs):
        response = self.session.request(method, API_URL + path, timeout=30, **kwargs)
        payload = response.json() if response.content else {}
        if not response.ok:
            raise AssertionError(f"{method} {path} gagal ({response.status_code}): {payload}")
        return payload.get("data", payload)

    def me(self):
        return self.call("GET", "/auth/me")["user"]

    def list_favorites(self, item_type=None):
        path = f"/favorites?itemType={item_type}" if item_type else "/favorites"
        return self.call("GET", path).get("favorites", [])

    def clear_favorites(self):
        favs = self.list_favorites()
        for f in favs:
            try:
                self.call("DELETE", f"/favorites/{f['id']}")
            except AssertionError as err:
                print(f"Peringatan pembersihan favorit: {err}")


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def provider():
    return Api(*env_account("E2E_PROVIDER_A"))


@pytest.fixture(scope="module")
def customer():
    return Api(*env_account("E2E_CUSTOMER_A"))


@pytest.fixture(scope="module")
def customer_b():
    return Api(*env_account("E2E_CUSTOMER_B"))


@pytest.fixture(scope="module")
def setup_target(provider):
    """Pastikan penyedia memiliki profil publik dan minimal 1 jasa aktif untuk difavoritkan."""
    profile_res = provider.call("GET", "/providers/me")
    profile = profile_res.get("profile")
    if not profile:
        pytest.skip("E2E_PROVIDER_A harus sudah memiliki profil penyedia.")

    # Pastikan profil berstatus publik
    if not profile.get("isPublic"):
        provider.call("PUT", "/providers/me", json={
            "businessName": profile["businessName"],
            "bio": profile.get("bio", ""),
            "whatsappNumber": profile.get("whatsappNumber", "081234567890"),
            "address": profile.get("address", "Bandung"),
            "serviceArea": profile.get("serviceArea", "Bandung Raya"),
            "operatingHours": profile.get("operatingHours", {}),
            "primaryCategoryId": (profile.get("primaryCategory") or {}).get("id") or profile.get("primaryCategoryId"),
            "isPublic": True,
        })

    # Cari atau buat jasa [E2E] Jasa Favorit
    services = provider.call("GET", "/services/mine").get("services", [])
    target_service = next((s for s in services if s["name"] == SERVICE_NAME), None)
    if not target_service:
        primary_cat_id = (profile.get("primaryCategory") or {}).get("id") or profile.get("primaryCategoryId")
        target_service = provider.call("POST", "/services", json={
            "categoryId": primary_cat_id,
            "name": SERVICE_NAME,
            "description": "Jasa khusus untuk pengujian otomatis PBI-18 Favorit.",
            "price": 100000,
            "isActive": True,
        })["service"]
    else:
        if not target_service.get("isActive"):
            provider.call("PATCH", f"/services/{target_service['id']}", json={"isActive": True})

    provider_user_id = provider.me()["id"]
    return {
        "provider_id": provider_user_id,
        "provider_name": profile["businessName"],
        "service_id": target_service["id"],
        "service_name": target_service["name"],
    }


@pytest.fixture(autouse=True)
def clean_customer_favorites(customer):
    """Bersihkan favorit customer sebelum dan setelah tiap tes agar kondisi selalu fresh."""
    customer.clear_favorites()
    yield
    customer.clear_favorites()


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
    driver.get(BASE_URL + "/login")
    for cookie in api.session.cookies:
        driver.add_cookie({"name": cookie.name, "value": cookie.value, "path": "/"})


def wait(driver):
    return WebDriverWait(driver, WAIT)


def css(driver, selector):
    return wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, selector)))


def type_into(element, text):
    element.send_keys(Keys.CONTROL, "a")
    element.send_keys(Keys.DELETE)
    if text:
        element.send_keys(text)


def open_favorites(driver, customer):
    login(driver, customer)
    driver.get(BASE_URL + "/customer/favorites")
    wait(driver).until(lambda d: "Layanan & Penyedia Jasa Favorit" in d.find_element(By.TAG_NAME, "body").text)
    # Tunggu indikator loading selesai dimuat
    wait(driver).until(lambda d: "Memuat daftar favorit Anda..." not in d.find_element(By.TAG_NAME, "body").text)


# ---------------------------------------------------------------------------
# TS.FAV.001: Akses & Tampilan Dasar
# ---------------------------------------------------------------------------

@tc("TC.FAV.001.001")
def test_akses_halaman_favorit_dari_sidebar(case_id, driver, customer):
    login(driver, customer)
    driver.get(BASE_URL + "/customer/dashboard")

    # Temukan menu "Favorit Saya" di sidebar customer
    fav_link = wait(driver).until(EC.element_to_be_clickable(
        (By.XPATH, "//nav[@aria-label='Menu customer']//a[contains(., 'Favorit Saya')]")
    ))
    fav_link.click()

    # Tunggu halaman terbuka di /customer/favorites
    wait(driver).until(EC.url_contains("/customer/favorites"))
    assert "Layanan & Penyedia Jasa Favorit" in driver.find_element(By.TAG_NAME, "body").text

    # Verifikasi menu "Favorit Saya" berstatus aktif
    active_item = driver.find_element(By.XPATH, "//nav[@aria-label='Menu customer']//a[contains(., 'Favorit Saya')]")
    assert "prov-nav__item--active" in (active_item.get_attribute("class") or "") or active_item.get_attribute("aria-current") == "page"


@tc("TC.FAV.001.002")
def test_tampilan_saat_belum_punya_favorit(case_id, driver, customer):
    # Pastikan daftar favorit kosong
    customer.clear_favorites()
    open_favorites(driver, customer)

    body = driver.find_element(By.TAG_NAME, "body").text
    assert "Belum Ada Jasa atau Penyedia Favorit" in body

    cta_button = driver.find_element(By.XPATH, "//a[contains(text(), 'Mulai Cari Layanan Jasa')]")
    assert cta_button.is_displayed()
    assert "/customer/services" in (cta_button.get_attribute("href") or "")


# ---------------------------------------------------------------------------
# TS.FAV.002: Penambahan Favorit
# ---------------------------------------------------------------------------

@tc("TC.FAV.002.001")
def test_tambah_jasa_ke_favorit_dari_cari_jasa(case_id, driver, customer, setup_target):
    login(driver, customer)
    driver.get(BASE_URL + "/customer/services")
    wait(driver).until(lambda d: "Memuat layanan jasa aktif..." not in d.find_element(By.TAG_NAME, "body").text)

    # Cari kartu jasa target
    service_card_xpath = f"//article[contains(@class, 'dash-card') and .//*[contains(text(), '{setup_target['service_name']}')]]"
    card = wait(driver).until(EC.visibility_of_element_located((By.XPATH, service_card_xpath)))

    # Klik tombol ikon hati pada kartu jasa
    fav_btn = card.find_element(By.CSS_SELECTOR, "button[title*='favorit'], button[aria-label*='favorit']")
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", fav_btn)
    time.sleep(0.3)
    driver.execute_script("arguments[0].click();", fav_btn)

    # Verifikasi ikon hati berubah status menjadi 'Hapus dari favorit'
    wait(driver).until(lambda d: "Hapus dari favorit" in card.find_element(
        By.CSS_SELECTOR, "button[title*='favorit'], button[aria-label*='favorit']"
    ).get_attribute("title"))

    # Verifikasi via API data sudah tersimpan di daftar favorit customer
    favs = customer.list_favorites("service")
    assert any((f.get("serviceId") == setup_target["service_id"] or (f.get("target") or {}).get("id") == setup_target["service_id"]) for f in favs)


@tc("TC.FAV.002.002")
def test_tambah_profil_penyedia_ke_favorit(case_id, driver, customer, setup_target):
    login(driver, customer)
    driver.get(f"{BASE_URL}/providers/{setup_target['provider_id']}")

    # Temukan tombol favorit pada profil penyedia
    fav_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.XPATH, "//button[contains(., 'Tambah ke Favorit')]")
    ))
    fav_btn.click()

    # Tombol berubah menjadi "Tersimpan di Favorit"
    wait(driver).until(EC.visibility_of_element_located(
        (By.XPATH, "//button[contains(., 'Tersimpan di Favorit')]")
    ))

    # Buka halaman favorit customer untuk memastikan penyedia muncul
    open_favorites(driver, customer)
    assert setup_target["provider_name"] in driver.find_element(By.TAG_NAME, "body").text


@tc("TC.FAV.002.003")
def test_mencegah_duplikasi_favorit(case_id, driver, customer, setup_target):
    # Tambahkan jasa ke favorit terlebih dahulu via API
    customer.call("POST", "/favorites", json={
        "itemType": "service",
        "serviceId": setup_target["service_id"],
    })

    login(driver, customer)
    driver.get(BASE_URL + "/customer/services")

    # Cari kartu jasa target: tombol harus sudah berstatus tersimpan (title='Hapus dari favorit')
    service_card_xpath = f"//article[contains(@class, 'dash-card') and .//*[contains(text(), '{setup_target['service_name']}')]]"
    card = wait(driver).until(EC.visibility_of_element_located((By.XPATH, service_card_xpath)))
    btn = card.find_element(By.CSS_SELECTOR, "button[title*='favorit'], button[aria-label*='favorit']")
    assert "Hapus dari favorit" in btn.get_attribute("title")

    # Validasi API mencegah penambahan ganda (conflict 409)
    res = customer.session.post(f"{API_URL}/favorites", json={
        "itemType": "service",
        "serviceId": setup_target["service_id"],
    })
    assert res.status_code == 409 or res.status_code == 400

    # Pastikan jumlah entri tetap 1
    favs = [f for f in customer.list_favorites("service") if (f.get("serviceId") == setup_target["service_id"] or (f.get("target") or {}).get("id") == setup_target["service_id"])]
    assert len(favs) == 1


# ---------------------------------------------------------------------------
# TS.FAV.003: Filter & Pencarian Favorit
# ---------------------------------------------------------------------------

@tc("TC.FAV.003.001")
def test_filter_daftar_favorit(case_id, driver, customer, setup_target):
    # Siapkan 1 favorit jasa dan 1 favorit penyedia
    customer.call("POST", "/favorites", json={"itemType": "service", "serviceId": setup_target["service_id"]})
    customer.call("POST", "/favorites", json={"itemType": "provider", "providerId": setup_target["provider_id"]})

    open_favorites(driver, customer)

    # Tunggu kartu favorit ter-render terlebih dahulu
    wait(driver).until(lambda d: len(d.find_elements(By.CSS_SELECTOR, ".favorite-card")) >= 2)

    # Filter "Jasa"
    btn_jasa = wait(driver).until(EC.element_to_be_clickable((By.XPATH, "//button[contains(text(), 'Jasa (')]")))
    btn_jasa.click()
    # Tunggu sampai semua kartu yang tampil adalah Layanan Jasa (tidak ada lagi Penyedia Jasa di DOM)
    wait(driver).until(lambda d: len(d.find_elements(By.CSS_SELECTOR, ".favorite-card")) >= 1 and all(
        "Layanan Jasa" in c.find_element(By.XPATH, ".//span[1]").text for c in d.find_elements(By.CSS_SELECTOR, ".favorite-card")
    ))
    cards_jasa = driver.find_elements(By.CSS_SELECTOR, ".favorite-card")
    assert len(cards_jasa) >= 1
    for c in cards_jasa:
        assert "Layanan Jasa" in c.find_element(By.XPATH, ".//span[1]").text

    # Filter "Penyedia"
    btn_penyedia = wait(driver).until(EC.element_to_be_clickable((By.XPATH, "//button[contains(text(), 'Penyedia (')]")))
    btn_penyedia.click()
    # Tunggu sampai semua kartu yang tampil adalah Penyedia Jasa (tidak ada lagi Layanan Jasa di DOM)
    wait(driver).until(lambda d: len(d.find_elements(By.CSS_SELECTOR, ".favorite-card")) >= 1 and all(
        "Penyedia Jasa" in c.find_element(By.XPATH, ".//span[1]").text for c in d.find_elements(By.CSS_SELECTOR, ".favorite-card")
    ))
    cards_penyedia = driver.find_elements(By.CSS_SELECTOR, ".favorite-card")
    assert len(cards_penyedia) >= 1
    for c in cards_penyedia:
        assert "Penyedia Jasa" in c.find_element(By.XPATH, ".//span[1]").text


@tc("TC.FAV.003.002")
def test_pencarian_item_favorit(case_id, driver, customer, setup_target):
    customer.call("POST", "/favorites", json={"itemType": "service", "serviceId": setup_target["service_id"]})
    customer.call("POST", "/favorites", json={"itemType": "provider", "providerId": setup_target["provider_id"]})

    open_favorites(driver, customer)

    search_input = wait(driver).until(EC.visibility_of_element_located(
        (By.CSS_SELECTOR, "input[placeholder*='Cari favorit']")
    ))

    # Cari dengan nama jasa target
    type_into(search_input, setup_target["service_name"])
    time.sleep(0.3)

    cards = driver.find_elements(By.CSS_SELECTOR, ".favorite-card")
    assert len(cards) == 1
    assert setup_target["service_name"] in cards[0].text
    assert setup_target["provider_name"] not in cards[0].text


# ---------------------------------------------------------------------------
# TS.FAV.004: Edit Catatan & Label Pribadi
# ---------------------------------------------------------------------------

@tc("TC.FAV.004.001")
def test_edit_label_dan_catatan_pribadi(case_id, driver, customer, setup_target):
    fav = customer.call("POST", "/favorites", json={
        "itemType": "service",
        "serviceId": setup_target["service_id"],
    })["favorite"]

    open_favorites(driver, customer)

    # Klik tombol pensil pada kartu favorit
    edit_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, ".favorite-card button[title*='Edit']")
    ))
    edit_btn.click()

    # Tunggu modal terbuka
    modal = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
    assert "Edit Catatan Pribadi" in modal.text

    # Isi Label dan Catatan
    label_input = driver.find_element(By.ID, "fav-label-input")
    notes_input = driver.find_element(By.ID, "fav-notes-input")
    type_into(label_input, "Langganan Bulanan")
    type_into(notes_input, "Panggil teknisi tiap awal bulan")

    # Klik Simpan Perubahan
    driver.find_element(By.XPATH, "//button[contains(text(), 'Simpan Perubahan')]").click()

    # Tunggu modal tertutup
    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))

    # Verifikasi kartu favorit menampilkan label badge dan catatan pribadi
    card = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".favorite-card")))
    assert "Langganan Bulanan" in card.text
    assert "Panggil teknisi tiap awal bulan" in card.text


@tc("TC.FAV.004.002")
def test_validasi_batas_maksimal_catatan(case_id, driver, customer, setup_target):
    customer.call("POST", "/favorites", json={
        "itemType": "service",
        "serviceId": setup_target["service_id"],
    })

    open_favorites(driver, customer)

    edit_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, ".favorite-card button[title*='Edit']")
    ))
    edit_btn.click()

    wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
    notes_input = driver.find_element(By.ID, "fav-notes-input")

    # Validasi atribut maxLength = 500
    assert notes_input.get_attribute("maxlength") == "500"

    # Input 501 karakter ke textarea
    long_notes = "A" * 501
    notes_input.clear()
    notes_input.send_keys(long_notes)

    # Panjang karakter di input tidak boleh melebihi 500
    current_val = notes_input.get_attribute("value")
    assert len(current_val) <= 500


# ---------------------------------------------------------------------------
# TS.FAV.005: Penghapusan Favorit
# ---------------------------------------------------------------------------

@tc("TC.FAV.005.001")
def test_hapus_item_dari_daftar_favorit(case_id, driver, customer, setup_target):
    customer.call("POST", "/favorites", json={
        "itemType": "service",
        "serviceId": setup_target["service_id"],
    })

    open_favorites(driver, customer)

    # Klik tombol tempat sampah
    del_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, ".favorite-card button[title*='Hapus']")
    ))
    del_btn.click()

    # Tunggu dialog konfirmasi
    dialog = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
    assert "Hapus dari Favorit" in dialog.text

    # Klik tombol "Ya, Hapus"
    driver.find_element(By.XPATH, "//button[contains(text(), 'Ya, Hapus')]").click()

    # Modal tertutup dan item terhapus dari daftar
    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
    wait(driver).until(lambda d: "Belum Ada Jasa atau Penyedia Favorit" in d.find_element(By.TAG_NAME, "body").text)

    # Pastikan data di backend sudah terhapus
    assert len(customer.list_favorites()) == 0


@tc("TC.FAV.005.002")
def test_batal_menghapus_item_favorit(case_id, driver, customer, setup_target):
    customer.call("POST", "/favorites", json={
        "itemType": "service",
        "serviceId": setup_target["service_id"],
    })

    open_favorites(driver, customer)

    # Klik tombol tempat sampah
    del_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, ".favorite-card button[title*='Hapus']")
    ))
    del_btn.click()

    # Tunggu dialog konfirmasi
    wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))

    # Klik tombol "Batal"
    driver.find_element(By.XPATH, "//button[contains(text(), 'Batal')]").click()

    # Dialog tertutup dan item tetap berada di daftar favorit
    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
    card = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".favorite-card")))
    assert card.is_displayed()
    assert len(customer.list_favorites()) == 1
