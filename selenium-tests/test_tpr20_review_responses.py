"""
PBI-20 / TPR-20: Tanggapan Terhadap Ulasan (sheet Excel "Provider Offers & Trust"). Pemilik PBI: Rendy.

Satu fungsi tes = satu Case ID di Excel (lihat nama tes di output `pytest -v`).

Data uji:
- Akun customer (E2E_CUSTOMER_A) dan akun penyedia (E2E_PROVIDER_A).
- Opsional: E2E_PROVIDER_B untuk menguji otorisasi lintas penyedia (jika ada di .env).
- Jasa aktif "[E2E] Jasa Ulasan" milik E2E_PROVIDER_A.
- Ulasan dan tanggapannya dibersihkan lewat API sebelum/setelah tiap pengujian.

Jalankan:  pytest test_tpr20_review_responses.py -v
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
WAIT = max(int(os.getenv("E2E_WAIT_SECONDS", "20")), 25)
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


_BASE_WEEK = random.randint(600, 1200)
_week_counter = [0]


def future_day(weekday=0):
    _week_counter[0] += 1
    today = dt.date.today()
    start = today + dt.timedelta(weeks=_BASE_WEEK + (_week_counter[0] * 3))
    return start + dt.timedelta(days=(weekday - start.weekday()) % 7)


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

    def clear_my_reviews(self):
        try:
            reviews = self.call("GET", "/reviews/mine").get("reviews", [])
        except Exception:
            return
        for r in reviews:
            try:
                self.call("DELETE", f"/reviews/{r['id']}")
            except Exception:
                pass


@pytest.fixture(scope="module")
def provider():
    return Api(*env_account("E2E_PROVIDER_A"))


@pytest.fixture(scope="module")
def customer():
    return Api(*env_account("E2E_CUSTOMER_A"))


@pytest.fixture(scope="module")
def setup_target(provider):
    profile = provider.call("GET", "/providers/me").get("profile")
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
            "description": "Jasa khusus untuk pengujian otomatis PBI-20 Tanggapan Ulasan.",
            "price": 100000,
            "isActive": True,
        })["service"]
    elif not target_service.get("isActive"):
        provider.call("PATCH", f"/services/{target_service['id']}", json={"isActive": True})

    return {
        "provider_id": provider.me()["id"],
        "service_id": target_service["id"],
    }


@pytest.fixture(autouse=True)
def clean_reviews(customer):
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


def call_with_retry(api, method, path, max_retries=4, delay=1.5, **kwargs):
    last_err = None
    for attempt in range(max_retries):
        try:
            return api.call(method, path, **kwargs)
        except Exception as err:
            last_err = err
            err_str = str(err)
            if any(k in err_str for k in ("502", "503", "504", "fetch failed", "Read timed out", "AVAILABILITY_SERVICE_ERROR", "AUTH_SERVICE_ERROR")):
                time.sleep(delay * (attempt + 1))
                continue
            raise
    raise last_err


def make_review(customer, provider, service_id, comment="Pelayanan sangat cepat, rapi, dan memuaskan."):
    day = future_day(0)
    slots = ("09.00–10.00", "10.00–11.00", "11.00–12.00", "13.00–14.00", "14.00–15.00")
    booking = None
    for attempt in range(20):
        work_time = slots[attempt % len(slots)]
        try:
            booking = call_with_retry(customer, "POST", "/bookings", json={
                "serviceId": service_id,
                "workDate": day.isoformat(),
                "workTime": work_time,
            })["booking"]
            break
        except AssertionError as e:
            if "BOOKING_SLOT_UNAVAILABLE" in str(e):
                if (attempt + 1) % len(slots) == 0:
                    day += dt.timedelta(days=7)
                continue
            raise
    assert booking is not None, "Gagal membuat booking untuk data uji review"
    call_with_retry(provider, "POST", f"/bookings/{booking['id']}/accept")
    time.sleep(1.0)
    return call_with_retry(customer, "POST", "/reviews", json={
        "bookingId": booking["id"],
        "rating": 5,
        "comment": comment,
    })["review"]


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


def open_provider_reviews(driver, provider):
    login(driver, provider)
    driver.get(BASE_URL + "/provider/dashboard/reviews")
    try:
        wait(driver).until(lambda d: "Ulasan Pelanggan" in d.find_element(By.TAG_NAME, "body").text)
    except Exception:
        driver.refresh()
        wait(driver).until(lambda d: "Ulasan Pelanggan" in d.find_element(By.TAG_NAME, "body").text)
    wait(driver).until(lambda d: "Memuat ulasan pelanggan..." not in d.find_element(By.TAG_NAME, "body").text)


@tc("TC.RES.001.001")
def test_akses_halaman_ulasan_penyedia_dari_sidebar(case_id, driver, provider):
    login(driver, provider)
    driver.get(BASE_URL + "/provider/dashboard")
    xpath = "//nav[@aria-label='Menu penyedia jasa']//a[contains(., 'Ulasan Pelanggan')]"
    try:
        nav_link = wait(driver).until(EC.presence_of_element_located((By.XPATH, xpath)))
    except Exception:
        driver.refresh()
        nav_link = wait(driver).until(EC.presence_of_element_located((By.XPATH, xpath)))
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", nav_link)
    driver.execute_script("arguments[0].click();", nav_link)
    wait(driver).until(EC.url_contains("/provider/dashboard/reviews"))
    wait(driver).until(lambda d: "Ulasan Pelanggan" in d.find_element(By.TAG_NAME, "body").text)


@tc("TC.RES.002.001")
def test_buat_tanggapan_valid_pada_ulasan_sendiri(case_id, driver, customer, provider, setup_target):
    rev = make_review(customer, provider, setup_target["service_id"])
    response_text = "Terima kasih atas ulasan positifnya!"

    open_provider_reviews(driver, provider)
    btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, f"[data-testid='respond-review-btn-{rev['id']}']")
    ))
    driver.execute_script("arguments[0].click();", btn)

    textarea = wait(driver).until(EC.visibility_of_element_located(
        (By.CSS_SELECTOR, "[data-testid='review-response-textarea']")
    ))
    type_into(textarea, response_text)
    driver.find_element(By.CSS_SELECTOR, "[data-testid='submit-review-response-btn']").click()

    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
    wait(driver).until(lambda d: response_text in d.find_element(By.TAG_NAME, "body").text)


@tc("TC.RES.002.002")
def test_validasi_tanggapan_kurang_dari_5_karakter(case_id, driver, customer, provider, setup_target):
    rev = make_review(customer, provider, setup_target["service_id"])

    open_provider_reviews(driver, provider)
    btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, f"[data-testid='respond-review-btn-{rev['id']}']")
    ))
    driver.execute_script("arguments[0].click();", btn)

    modal = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
    textarea = driver.find_element(By.CSS_SELECTOR, "[data-testid='review-response-textarea']")
    type_into(textarea, "Ok")
    driver.find_element(By.CSS_SELECTOR, "[data-testid='submit-review-response-btn']").click()

    time.sleep(0.3)
    assert "Tanggapan ulasan minimal 5 karakter." in modal.text
    assert modal.is_displayed()


@tc("TC.RES.002.003")
def test_mencegah_duplikasi_tanggapan_pada_ulasan_sama(case_id, customer, provider, setup_target):
    rev = make_review(customer, provider, setup_target["service_id"])
    provider.call("POST", f"/reviews/{rev['id']}/response", json={"comment": "Tanggapan pertama penyedia."})

    res = provider.session.post(
        f"{API_URL}/reviews/{rev['id']}/response",
        json={"comment": "Tanggapan kedua seharusnya ditolak."},
        timeout=30,
    )
    assert res.status_code == 409
    assert res.json().get("error", {}).get("code") == "REVIEW_RESPONSE_ALREADY_EXISTS"


@tc("TC.RES.003.001")
def test_tanggapan_tampil_di_profil_publik_dan_customer_reviews(case_id, driver, customer, provider, setup_target):
    rev = make_review(customer, provider, setup_target["service_id"])
    response_text = "Terima kasih atas kepercayaannya, senang dapat membantu Anda!"
    provider.call("POST", f"/reviews/{rev['id']}/response", json={"comment": response_text})

    # Tampil di profil publik penyedia
    driver.get(f"{BASE_URL}/providers/{setup_target['provider_id']}")
    wait(driver).until(lambda d: response_text in d.find_element(By.TAG_NAME, "body").text)

    # Tampil di halaman Ulasan Saya milik customer
    login(driver, customer)
    driver.get(f"{BASE_URL}/customer/reviews")
    wait(driver).until(lambda d: "Memuat ulasan Anda..." not in d.find_element(By.TAG_NAME, "body").text)
    wait(driver).until(lambda d: response_text in d.find_element(By.TAG_NAME, "body").text)


@tc("TC.RES.004.001")
def test_ubah_tanggapan_ulasan_milik_sendiri(case_id, driver, customer, provider, setup_target):
    rev = make_review(customer, provider, setup_target["service_id"])
    provider.call("POST", f"/reviews/{rev['id']}/response", json={"comment": "Tanggapan awal penyedia."})

    edited_text = "Terima kasih kembali, kami siap melayani lagi."
    open_provider_reviews(driver, provider)

    edit_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, f"[data-testid='edit-response-btn-{rev['id']}']")
    ))
    driver.execute_script("arguments[0].click();", edit_btn)

    textarea = wait(driver).until(EC.visibility_of_element_located(
        (By.CSS_SELECTOR, "[data-testid='review-response-textarea']")
    ))
    type_into(textarea, edited_text)
    driver.find_element(By.CSS_SELECTOR, "[data-testid='submit-review-response-btn']").click()

    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
    wait(driver).until(lambda d: edited_text in d.find_element(By.TAG_NAME, "body").text)
    assert "(Diedit)" in driver.find_element(By.CSS_SELECTOR, f"[data-testid='review-response-{rev['id']}']").text


@tc("TC.RES.004.002")
def test_hapus_tanggapan_ulasan_milik_sendiri(case_id, driver, customer, provider, setup_target):
    rev = make_review(customer, provider, setup_target["service_id"])
    initial_text = "Tanggapan yang akan dihapus oleh penyedia."
    provider.call("POST", f"/reviews/{rev['id']}/response", json={"comment": initial_text})

    open_provider_reviews(driver, provider)
    del_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, f"[data-testid='delete-response-btn-{rev['id']}']")
    ))
    driver.execute_script("arguments[0].click();", del_btn)

    confirm_btn = wait(driver).until(EC.element_to_be_clickable(
        (By.CSS_SELECTOR, "[data-testid='confirm-delete-response-btn']")
    ))
    confirm_btn.click()

    wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
    wait(driver).until(EC.visibility_of_element_located(
        (By.CSS_SELECTOR, f"[data-testid='respond-review-btn-{rev['id']}']")
    ))
    assert initial_text not in driver.find_element(By.TAG_NAME, "body").text


def _get_provider_b_session():
    email_b = os.getenv("E2E_PROVIDER_B_EMAIL")
    pass_b = os.getenv("E2E_PROVIDER_B_PASSWORD")
    if email_b and pass_b:
        return Api(email_b, pass_b).session

    # Jika E2E_PROVIDER_B tidak diisi, buat akun provider sementara untuk uji isolasi lintas penyedia
    sess = requests.Session()
    tmp_email = f"e2e.provb.{int(time.time())}.{random.randint(100,999)}@loka.test"
    reg = sess.post(
        f"{API_URL}/auth/register",
        json={
            "fullName": "Penyedia Uji B",
            "email": tmp_email,
            "password": "Password123!",
            "role": "provider",
        },
        timeout=30,
    )
    if reg.ok and len(sess.cookies) > 0:
        return sess
    pytest.skip("E2E_PROVIDER_B_EMAIL / E2E_PROVIDER_B_PASSWORD belum diisi di selenium-tests/.env")


@tc("TC.RES.005.001")
def test_mencegah_penyedia_lain_mengelola_tanggapan(case_id, customer, provider, setup_target):
    sess_b = _get_provider_b_session()
    rev = make_review(customer, provider, setup_target["service_id"])

    res_post = sess_b.post(
        f"{API_URL}/reviews/{rev['id']}/response",
        json={"comment": "Penyedia B mencoba menanggapi ulasan A."},
        timeout=30,
    )
    assert res_post.status_code == 403
    assert res_post.json().get("error", {}).get("code") == "REVIEW_RESPONSE_FORBIDDEN"

    call_with_retry(provider, "POST", f"/reviews/{rev['id']}/response", json={"comment": "Tanggapan resmi Penyedia A."})

    res_patch = sess_b.patch(
        f"{API_URL}/reviews/{rev['id']}/response",
        json={"comment": "Penyedia B mencoba mengubah tanggapan A."},
        timeout=30,
    )
    assert res_patch.status_code == 403
    assert res_patch.json().get("error", {}).get("code") == "REVIEW_RESPONSE_FORBIDDEN"

    res_del = sess_b.delete(f"{API_URL}/reviews/{rev['id']}/response", timeout=30)
    assert res_del.status_code == 403
    assert res_del.json().get("error", {}).get("code") == "REVIEW_RESPONSE_FORBIDDEN"


@tc("TC.RES.005.002")
def test_mencegah_customer_menanggapi_ulasan(case_id, customer, provider, setup_target):
    rev = make_review(customer, provider, setup_target["service_id"])
    res = customer.session.post(
        f"{API_URL}/reviews/{rev['id']}/response",
        json={"comment": "Customer mencoba mengirim tanggapan."},
        timeout=30,
    )
    assert res.status_code == 403
    assert res.json().get("error", {}).get("code") == "FORBIDDEN"
