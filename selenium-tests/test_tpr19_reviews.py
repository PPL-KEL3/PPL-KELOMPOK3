"""
PBI-19 / TPR-19: Ulasan Saya (sheet Excel "Provider Offers & Trust"). Pemilik PBI: Rendy.

Satu fungsi tes = satu Case ID di Excel (lihat nama tes di output `pytest -v`).

Data uji:
- Akun customer (E2E_CUSTOMER_A) dan akun penyedia (E2E_PROVIDER_A).
- Jasa aktif "[E2E] Jasa Ulasan" milik E2E_PROVIDER_A.
- Booking dibuat oleh customer dan disetujui penyedia (status "accepted") lewat API agar customer dapat mengulas.
- Ulasan dibersihkan lewat API sebelum/setelah tiap pengujian.

Jalankan:  pytest test_tpr19_reviews.py -v
Satu kasus: pytest test_tpr19_reviews.py -v -k "TC.REV.001.001"
"""

import datetime as dt
import os
import pathlib
import random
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
WAIT = int(os.getenv("E2E_WAIT_SECONDS", "20"))
SERVICE_NAME = "[E2E] Jasa Ulasan"
DEFAULT_HOURS = {
    **{day: {"isOpen": True, "open": "08:00", "close": "17:00"}
       for day in ("monday", "tuesday", "wednesday", "thursday", "friday")},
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


_BASE_WEEK = random.randint(100, 500)
_week_counter = [0]


def future_day(weekday=0):
    _week_counter[0] += 1
    today = dt.date.today()
    start = today + dt.timedelta(weeks=_BASE_WEEK + (_week_counter[0] * 3))
    return start + dt.timedelta(days=(weekday - start.weekday()) % 7)


# ---------------------------------------------------------------------------
# Helper API
# ---------------------------------------------------------------------------

class Api:
    def __init__(self, email, password):
        self.session = requests.Session()
        # Login dengan retry otomatis jika terkena rate limit (502 / AUTH_SERVICE_ERROR)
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

    def my_reviews(self):
        return self.call("GET", "/reviews/mine").get("reviews", [])

    def clear_my_reviews(self):
        try:
            reviews = self.my_reviews()
        except Exception as e:
            print(f"Gagal mengambil my_reviews saat cleanup: {e}")
            return
        for r in reviews:
            try:
                self.call("DELETE", f"/reviews/{r['id']}")
            except Exception as err:
                print(f"Peringatan pembersihan ulasan: {err}")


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
def setup_target(provider):
    """Pastikan penyedia memiliki profil publik dan jasa [E2E] Jasa Ulasan."""
    profile_res = provider.call("GET", "/providers/me")
    profile = profile_res.get("profile")
    if not profile:
        pytest.skip("E2E_PROVIDER_A harus sudah memiliki profil penyedia.")

    provider.call("PUT", "/providers/me", json={
        "businessName": profile["businessName"],
        "bio": profile.get("bio", ""),
        "whatsappNumber": profile.get("whatsappNumber", "081234567890"),
        "address": profile.get("address", "Bandung"),
        "serviceArea": profile.get("serviceArea", "Bandung Raya"),
        "operatingHours": DEFAULT_HOURS,
        "primaryCategoryId": (profile.get("primaryCategory") or {}).get("id") or profile.get("primaryCategoryId"),
        "isPublic": True,
    })

    services = provider.call("GET", "/services/mine").get("services", [])
    target_service = next((s for s in services if s["name"] == SERVICE_NAME), None)
    if not target_service:
        primary_cat_id = (profile.get("primaryCategory") or {}).get("id") or profile.get("primaryCategoryId")
        target_service = provider.call("POST", "/services", json={
            "categoryId": primary_cat_id,
            "name": SERVICE_NAME,
            "description": "Jasa khusus untuk pengujian otomatis PBI-19 Ulasan.",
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
def clean_customer_reviews(customer):
    """Bersihkan ulasan customer sebelum dan setelah tiap tes."""
    customer.clear_my_reviews()
    yield
    customer.clear_my_reviews()


@pytest.fixture
def driver():
    options = webdriver.ChromeOptions()
    options.add_argument("--window-size=1366,900")
    if os.getenv("HEADLESS") == "1":
        options.add_argument("--headless=new")
    browser = webdriver.Chrome(options=options)
    yield browser
    browser.quit()


def call_with_retry(api, method, path, max_retries=3, delay=1.5, **kwargs):
    last_err = None
    for attempt in range(max_retries):
        try:
            return api.call(method, path, **kwargs)
        except Exception as err:
            last_err = err
            err_str = str(err)
            if "fetch failed" in err_str or "Read timed out" in err_str or "502" in err_str:
                time.sleep(delay * (attempt + 1))
                continue
            raise
    raise last_err

def create_booking(customer, service_id, day, start="09.00"):
    current_day = day
    for attempt in range(5):
        try:
            return customer.call("POST", "/bookings", json={
                "serviceId": service_id,
                "workDate": current_day.isoformat(),
                "workTime": f"{start}–10.00",
            })["booking"]
        except AssertionError as e:
            if "BOOKING_SLOT_UNAVAILABLE" in str(e):
                current_day = current_day + dt.timedelta(days=7)
                continue
            raise
    raise AssertionError(f"Gagal mendapatkan slot booking untuk service {service_id}")


def make_accepted_booking(customer, provider, service_id):
    booking = create_booking(customer, service_id, future_day(0))
    res = provider.call("POST", f"/bookings/{booking['id']}/accept")
    accepted_booking = res.get("booking", booking)
    # Berikan jeda sejenak agar komitmen database stabil
    time.sleep(0.5)
    return accepted_booking


# ---------------------------------------------------------------------------
# Helper UI
# ---------------------------------------------------------------------------

def login(driver, api):
    driver.get(BASE_URL + "/login")
    for cookie in api.session.cookies:
        driver.add_cookie({"name": cookie.name, "value": cookie.value, "path": "/"})


def wait(driver):
    return WebDriverWait(driver, WAIT)


def type_into(element, text):
    element.send_keys(Keys.CONTROL, "a")
    element.send_keys(Keys.DELETE)
    if text:
        element.send_keys(text)


def open_reviews(driver, customer):
    login(driver, customer)
    driver.get(BASE_URL + "/customer/reviews")
    # Tunggu body dan navigasi termuat
    try:
        wait(driver).until(lambda d: "Riwayat Rating & Ulasan" in d.find_element(By.TAG_NAME, "body").text)
    except Exception:
        driver.refresh()
        wait(driver).until(lambda d: "Riwayat Rating & Ulasan" in d.find_element(By.TAG_NAME, "body").text)
    wait(driver).until(lambda d: "Memuat ulasan Anda..." not in d.find_element(By.TAG_NAME, "body").text)


# ---------------------------------------------------------------------------
# TS.REV.001: Akses & Tampilan Dasar
# ---------------------------------------------------------------------------

@tc("TC.REV.001.001")
def test_akses_halaman_ulasan_dari_sidebar(case_id, driver, customer):
    login(driver, customer)
    driver.get(BASE_URL + "/customer/dashboard")

    # Klik menu "Ulasan Saya" di sidebar customer
    rev_link = wait(driver).until(EC.element_to_be_clickable(
        (By.XPATH, "//nav[@aria-label='Menu customer']//a[contains(., 'Ulasan Saya')]")
    ))
    rev_link.click()

    # Tunggu halaman terbuka di /customer/reviews
    wait(driver).until(EC.url_contains("/customer/reviews"))
    wait(driver).until(lambda d: "Riwayat Rating & Ulasan" in d.find_element(By.TAG_NAME, "body").text)
    wait(driver).until(lambda d: "Memuat ulasan Anda..." not in d.find_element(By.TAG_NAME, "body").text)

    # Verifikasi menu "Ulasan Saya" berstatus aktif
    active_item = driver.find_element(By.XPATH, "//nav[@aria-label='Menu customer']//a[contains(., 'Ulasan Saya')]")
    assert "prov-nav__item--active" in (active_item.get_attribute("class") or "") or active_item.get_attribute("aria-current") == "page"


@tc("TC.REV.001.002")
def test_tampilan_saat_belum_punya_ulasan(case_id, driver, customer):
    customer.clear_my_reviews()
    open_reviews(driver, customer)

    wait(driver).until(lambda d: "Belum Ada Ulasan yang Diberikan" in d.find_element(By.TAG_NAME, "body").text)
    body = driver.find_element(By.TAG_NAME, "body").text
    assert "Belum Ada Ulasan yang Diberikan" in body

    cta_btn = driver.find_element(By.XPATH, "//a[contains(text(), 'Mulai Pesan Layanan Jasa')]")
    assert cta_btn.is_displayed()
    assert "/customer/services" in (cta_btn.get_attribute("href") or "")


# ---------------------------------------------------------------------------
# TS.REV.002: Akses Form Ulasan dari Detail Booking
# ---------------------------------------------------------------------------

@tc("TC.REV.002.001")
def test_tombol_ulasan_pada_booking_accepted(case_id, driver, customer, provider, setup_target):
    booking = make_accepted_booking(customer, provider, setup_target["service_id"])

    login(driver, customer)
    driver.get(f"{BASE_URL}/customer/booking/{booking['id']}")
    wait(driver).until(lambda d: "Memuat detail booking..." not in d.find_element(By.TAG_NAME, "body").text and "Memuat detail pesanan..." not in d.find_element(By.TAG_NAME, "body").text)

    # Verifikasi kartu ulasan tampil dengan tombol beri ulasan
    open_modal_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.XPATH, "//button[contains(., 'Beri Ulasan Sekarang')]")
    ))
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", open_modal_btn)
    assert open_modal_btn.is_displayed()
    assert "Bagikan Pengalaman Anda" in driver.find_element(By.TAG_NAME, "body").text or "RATING & ULASAN LAYANAN" in driver.find_element(By.TAG_NAME, "body").text.upper()


@tc("TC.REV.002.002")
def test_tombol_ulasan_tidak_muncul_pada_booking_pending(case_id, driver, customer, setup_target):
    booking = create_booking(customer, setup_target["service_id"], future_day(1))

    login(driver, customer)
    driver.get(f"{BASE_URL}/customer/booking/{booking['id']}")

    wait(driver).until(lambda d: "Menunggu Konfirmasi" in d.find_element(By.TAG_NAME, "body").text)

    # Tombol Beri Ulasan Sekarang TIDAK boleh muncul
    btns = driver.find_elements(By.XPATH, "//button[contains(., 'Beri Ulasan Sekarang')]")
    assert len(btns) == 0


# ---------------------------------------------------------------------------
# TS.REV.003: Pengiriman Ulasan & Validasi
# ---------------------------------------------------------------------------

@tc("TC.REV.003.001")
def test_beri_rating_5_dan_komentar_valid(case_id, driver, customer, provider, setup_target):
    booking = make_accepted_booking(customer, provider, setup_target["service_id"])

    login(driver, customer)
    driver.get(f"{BASE_URL}/customer/booking/{booking['id']}")
    wait(driver).until(lambda d: "Memuat detail booking..." not in d.find_element(By.TAG_NAME, "body").text and "Memuat detail pesanan..." not in d.find_element(By.TAG_NAME, "body").text)

    # Klik tombol "⭐ Beri Ulasan Sekarang"
    open_modal_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.XPATH, "//button[contains(., 'Beri Ulasan Sekarang')]")
    ))
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", open_modal_btn)
    time.sleep(0.3)
    driver.execute_script("arguments[0].click();", open_modal_btn)

    # Tunggu modal muncul
    wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))

    # Pilih 5 bintang
    star5 = driver.find_element(By.CSS_SELECTOR, "button[aria-label='5 Bintang']")
    star5.click()

    # Isi ulasan valid
    comment_input = driver.find_element(By.ID, "review-comment")
    type_into(comment_input, "Pengerjaan sangat rapi, bersih, dan tepat waktu.")

    # Klik "Kirim Ulasan"
    driver.find_element(By.XPATH, "//button[contains(text(), 'Kirim Ulasan')]").click()

    # Tunggu modal tertutup
    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))

    # Detail booking sekarang menampilkan link kelola ulasan
    link_kelola = wait(driver).until(EC.visibility_of_element_located(
        (By.XPATH, "//a[contains(., 'Kelola Ulasan Saya')]")
    ))
    assert link_kelola.is_displayed()

    # Verifikasi ulasan tersimpan di API
    reviews = customer.my_reviews()
    assert any(r["bookingId"] == booking["id"] and r["rating"] == 5 for r in reviews)


@tc("TC.REV.003.002")
def test_validasi_komentar_kurang_dari_10_karakter(case_id, driver, customer, provider, setup_target):
    booking = make_accepted_booking(customer, provider, setup_target["service_id"])

    login(driver, customer)
    driver.get(f"{BASE_URL}/customer/booking/{booking['id']}")
    wait(driver).until(lambda d: "Memuat detail booking..." not in d.find_element(By.TAG_NAME, "body").text and "Memuat detail pesanan..." not in d.find_element(By.TAG_NAME, "body").text)

    open_modal_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.XPATH, "//button[contains(., 'Beri Ulasan Sekarang')]")
    ))
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", open_modal_btn)
    time.sleep(0.3)
    driver.execute_script("arguments[0].click();", open_modal_btn)

    modal = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))

    # Pilih 4 bintang
    driver.find_element(By.CSS_SELECTOR, "button[aria-label='4 Bintang']").click()

    # Masukkan komentar hanya "Bagus" (< 10 karakter)
    comment_input = driver.find_element(By.ID, "review-comment")
    type_into(comment_input, "Bagus")

    # Klik "Kirim Ulasan"
    driver.find_element(By.XPATH, "//button[contains(text(), 'Kirim Ulasan')]").click()

    # Modal tidak tertutup dan pesan validasi muncul
    time.sleep(0.3)
    assert "Komentar ulasan minimal 10 karakter" in modal.text
    assert modal.is_displayed()


@tc("TC.REV.003.003")
def test_mencegah_ulasan_ganda_pada_booking_sama(case_id, driver, customer, provider, setup_target):
    booking = make_accepted_booking(customer, provider, setup_target["service_id"])

    # Buat ulasan pertama via API
    call_with_retry(customer, "POST", "/reviews", json={
        "bookingId": booking["id"],
        "rating": 5,
        "comment": "Layanan luar biasa dan sangat profesional.",
    })

    login(driver, customer)
    driver.get(f"{BASE_URL}/customer/booking/{booking['id']}")

    # Tombol Beri Ulasan Sekarang sudah berganti menjadi link "Kelola Ulasan Saya →"
    btns = driver.find_elements(By.XPATH, "//button[contains(., 'Beri Ulasan Sekarang')]")
    assert len(btns) == 0

    link_kelola = wait(driver).until(EC.visibility_of_element_located(
        (By.XPATH, "//a[contains(., 'Kelola Ulasan Saya')]")
    ))
    assert link_kelola.is_displayed()

    # Verifikasi API menolak pengiriman review kedua untuk booking yang sama
    res = customer.session.post(f"{API_URL}/reviews", json={
        "bookingId": booking["id"],
        "rating": 4,
        "comment": "Ulasan kedua seharusnya ditolak.",
    })
    assert res.status_code == 409 or res.status_code == 400


# ---------------------------------------------------------------------------
# TS.REV.004: Pengubahan Ulasan & Batas Kuota (3x)
# ---------------------------------------------------------------------------

@tc("TC.REV.004.001")
def test_edit_ulasan_yang_sudah_dibuat(case_id, driver, customer, provider, setup_target):
    booking = make_accepted_booking(customer, provider, setup_target["service_id"])
    call_with_retry(customer, "POST", "/reviews", json={
        "bookingId": booking["id"],
        "rating": 5,
        "comment": "Pengerjaan awal sangat baik dan rapi.",
    })

    open_reviews(driver, customer)

    # Klik tombol pensil pada kartu ulasan
    edit_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, "article button[title*='Ubah ulasan']")
    ))
    edit_btn.click()

    # Modal ubah ulasan terbuka
    modal = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
    assert "Ubah Ulasan & Rating" in modal.text

    # Ubah komentar ulasan
    comment_input = driver.find_element(By.ID, "edit-review-comment")
    type_into(comment_input, "Pengerjaan sangat rapi dan hasil memuaskan, sangat direkomendasikan.")

    # Klik Simpan Perubahan
    driver.find_element(By.XPATH, "//button[contains(text(), 'Simpan Perubahan')]").click()

    # Tunggu modal tertutup
    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))

    # Kartu menampilkan badge (Diedit)
    card = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, "article")))
    assert "(Diedit)" in card.text


@tc("TC.REV.004.002")
def test_batas_maksimal_edit_ulasan_3x(case_id, driver, customer, provider, setup_target):
    booking = make_accepted_booking(customer, provider, setup_target["service_id"])
    rev = call_with_retry(customer, "POST", "/reviews", json={
        "bookingId": booking["id"],
        "rating": 5,
        "comment": "Ulasan awal versi pertama.",
    })["review"]

    # Lakukan 3 kali perubahan via API sehingga batas tercapai
    call_with_retry(customer, "PATCH", f"/reviews/{rev['id']}", json={"rating": 4, "comment": "Ulasan revisi ke-1."})
    call_with_retry(customer, "PATCH", f"/reviews/{rev['id']}", json={"rating": 5, "comment": "Ulasan revisi ke-2."})
    call_with_retry(customer, "PATCH", f"/reviews/{rev['id']}", json={"rating": 4, "comment": "Ulasan revisi ke-3 maksimal."})

    login(driver, customer)
    driver.get(BASE_URL + "/customer/reviews")
    wait(driver).until(lambda d: "Memuat ulasan Anda..." not in d.find_element(By.TAG_NAME, "body").text)

    edit_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, "article button[title*='Ubah ulasan']")
    ))
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", edit_btn)
    time.sleep(0.3)
    driver.execute_script("arguments[0].click();", edit_btn)

    # Modal menampilkan info batas maksimal tercapai
    modal = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
    assert "3 dari 3 kali" in modal.text or "Kuota Habis" in modal.text

    # Tombol simpan dinonaktifkan
    submit_btn = driver.find_element(By.XPATH, "//button[contains(text(), 'Simpan Perubahan')]")
    assert submit_btn.get_attribute("disabled") is not None


# ---------------------------------------------------------------------------
# TS.REV.005: Penarikan Ulasan & Tampilan Profil Publik
# ---------------------------------------------------------------------------

@tc("TC.REV.005.001")
def test_tarik_hapus_ulasan(case_id, driver, customer, provider, setup_target):
    # Pastikan ulasan bersih dulu
    customer.clear_my_reviews()
    booking = make_accepted_booking(customer, provider, setup_target["service_id"])
    call_with_retry(customer, "POST", "/reviews", json={
        "bookingId": booking["id"],
        "rating": 5,
        "comment": "Ulasan yang akan ditarik kembali oleh customer.",
    })

    open_reviews(driver, customer)

    # Klik tombol tempat sampah untuk menarik ulasan
    del_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, "article button[title*='Tarik ulasan']")
    ))
    del_btn.click()

    # Dialog konfirmasi terbuka
    dialog = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
    assert "Tarik Ulasan" in dialog.text

    # Klik "Ya, Tarik Ulasan"
    driver.find_element(By.XPATH, "//button[contains(text(), 'Ya, Tarik Ulasan')]").click()

    # Modal tertutup dan ulasan terhapus
    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
    wait(driver).until(lambda d: "Belum Ada Ulasan yang Diberikan" in d.find_element(By.TAG_NAME, "body").text)

    # Pastikan riwayat ulasan customer kosong
    assert len(customer.my_reviews()) == 0


@tc("TC.REV.005.002")
def test_tampilan_ulasan_di_profil_publik_penyedia(case_id, driver, customer, provider, setup_target):
    booking = make_accepted_booking(customer, provider, setup_target["service_id"])
    comment_text = "Layanan terbaik dan teknisi sangat berpengalaman! Sangat recommended."
    call_with_retry(customer, "POST", "/reviews", json={
        "bookingId": booking["id"],
        "rating": 5,
        "comment": comment_text,
    })

    # Buka profil publik penyedia
    driver.get(f"{BASE_URL}/providers/{setup_target['provider_id']}")

    # Verifikasi bagian penilaian dan ulasan
    heading = wait(driver).until(EC.visibility_of_element_located((By.ID, "provider-reviews-heading")))
    assert "Penilaian dan Ulasan" in heading.text

    # Ulasan customer tampil secara publik di profil
    body = driver.find_element(By.TAG_NAME, "body").text
    assert comment_text in body
