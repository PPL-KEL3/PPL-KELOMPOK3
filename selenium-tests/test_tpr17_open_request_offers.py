"""
PBI-17 / TPR-17: Penawaran atas Permintaan Terbuka. Pemilik PBI: Rendy.

Satu fungsi tes = satu Case ID di Excel (lihat nama tes di output `pytest -v`).

Jalankan:  pytest test_tpr17_open_request_offers.py -v
"""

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


def env_account(prefix):
    email = os.getenv(f"{prefix}_EMAIL")
    password = os.getenv(f"{prefix}_PASSWORD")
    if not email or not password:
        pytest.skip(f"Akun {prefix}_EMAIL / {prefix}_PASSWORD belum diisi di selenium-tests/.env")
    return email, password


def tc(case_id):
    return pytest.mark.parametrize("case_id", [case_id], ids=[case_id])


class Api:
    def __init__(self, email, password):
        self.session = requests.Session()
        for attempt in range(4):
            try:
                self.call("POST", "/auth/login", json={"email": email, "password": password})
                return
            except AssertionError as err:
                if "502" in str(err) or "AUTH_SERVICE_ERROR" in str(err):
                    time.sleep(3 * (attempt + 1))
                    continue
                raise

    def call(self, method, path, **kwargs):
        res = self.session.request(method, API_URL + path, timeout=30, **kwargs)
        payload = res.json() if res.content else {}
        if not res.ok:
            raise AssertionError(f"{method} {path} gagal ({res.status_code}): {payload}")
        return payload.get("data", payload)


@pytest.fixture(scope="module")
def provider():
    return Api(*env_account("E2E_PROVIDER_A"))


@pytest.fixture(scope="module")
def customer():
    return Api(*env_account("E2E_CUSTOMER_A"))


@pytest.fixture
def driver():
    options = webdriver.ChromeOptions()
    options.add_argument("--window-size=1366,900")
    if os.getenv("HEADLESS") == "1":
        options.add_argument("--headless=new")
    browser = webdriver.Chrome(options=options)
    yield browser
    browser.quit()


def login(driver, api):
    driver.get(BASE_URL + "/login")
    for c in api.session.cookies:
        driver.add_cookie({"name": c.name, "value": c.value, "path": "/"})


def wait(driver):
    return WebDriverWait(driver, WAIT)


def type_into(el, text):
    el.send_keys(Keys.CONTROL, "a")
    el.send_keys(Keys.DELETE)
    if text:
        el.send_keys(text)


def create_open_request(customer):
    return customer.call("POST", "/open-requests", json={
        "requirements": "Butuh jasa perbaikan saluran air mampet segera.",
        "location": "Bandung",
        "budget": 300000,
    })["request"]


def cancel_open_request(customer, req):
    try:
        latest = customer.call("GET", f"/open-requests/{req['id']}")["request"]
        if latest["status"] == "open":
            customer.call("POST", f"/open-requests/{req['id']}/cancel", json={"version": latest["version"]})
    except Exception:
        pass


def open_provider_requests(driver, provider):
    login(driver, provider)
    driver.get(BASE_URL + "/provider/dashboard/open-requests")
    try:
        wait(driver).until(lambda d: "Permintaan Jasa Terbuka" in d.find_element(By.TAG_NAME, "body").text)
    except Exception:
        driver.refresh()
        wait(driver).until(lambda d: "Permintaan Jasa Terbuka" in d.find_element(By.TAG_NAME, "body").text)
    wait(driver).until(lambda d: "Memuat daftar permintaan terbuka..." not in d.find_element(By.TAG_NAME, "body").text)


@tc("TC.OFR.001.001")
def test_ajukan_penawaran_valid(case_id, driver, customer, provider):
    req = create_open_request(customer)
    try:
        open_provider_requests(driver, provider)
        btn = wait(driver).until(EC.element_to_be_clickable(
            (By.CSS_SELECTOR, f"[data-testid='create-offer-btn-{req['id']}']")
        ))
        driver.execute_script("arguments[0].click();", btn)

        price_el = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[data-testid='offer-price-input']")))
        type_into(price_el, "275000")
        msg_el = driver.find_element(By.CSS_SELECTOR, "[data-testid='offer-message-input']")
        type_into(msg_el, "Siap datang hari ini dengan peralatan lengkap.")
        driver.find_element(By.CSS_SELECTOR, "[data-testid='submit-offer-btn']").click()

        wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
        wait(driver).until(lambda d: "275.000" in d.find_element(By.TAG_NAME, "body").text)
    finally:
        cancel_open_request(customer, req)


@tc("TC.OFR.001.002")
def test_validasi_harga_dan_deskripsi_penawaran(case_id, driver, customer, provider):
    req = create_open_request(customer)
    try:
        open_provider_requests(driver, provider)
        btn = wait(driver).until(EC.element_to_be_clickable(
            (By.CSS_SELECTOR, f"[data-testid='create-offer-btn-{req['id']}']")
        ))
        driver.execute_script("arguments[0].click();", btn)

        modal = wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".modal-card")))
        type_into(driver.find_element(By.CSS_SELECTOR, "[data-testid='offer-price-input']"), "500")
        type_into(driver.find_element(By.CSS_SELECTOR, "[data-testid='offer-message-input']"), "Singkat")
        driver.find_element(By.CSS_SELECTOR, "[data-testid='submit-offer-btn']").click()

        time.sleep(0.3)
        assert "minimal" in modal.text.lower()
        assert modal.is_displayed()
    finally:
        cancel_open_request(customer, req)


@tc("TC.OFR.001.003")
def test_mencegah_duplikasi_penawaran_aktif(case_id, customer, provider):
    req = create_open_request(customer)
    try:
        provider.call("POST", f"/open-requests/{req['id']}/offers", json={
            "price": 275000,
            "message": "Penawaran pertama dari penyedia.",
        })
        res = provider.session.post(
            f"{API_URL}/open-requests/{req['id']}/offers",
            json={"price": 250000, "message": "Penawaran kedua seharusnya ditolak."},
            timeout=30,
        )
        assert res.status_code == 409
        assert res.json().get("error", {}).get("code") == "OFFER_ALREADY_EXISTS"
    finally:
        cancel_open_request(customer, req)


@tc("TC.OFR.002.001")
def test_pelanggan_melihat_penawaran_masuk(case_id, driver, customer, provider):
    req = create_open_request(customer)
    try:
        provider.call("POST", f"/open-requests/{req['id']}/offers", json={
            "price": 265000,
            "message": "Kami siap kerjakan hari ini dengan garansi.",
        })
        login(driver, customer)
        driver.get(BASE_URL + "/customer/open-requests")
        view_btn = wait(driver).until(EC.element_to_be_clickable(
            (By.CSS_SELECTOR, f"[data-testid='view-offers-btn-{req['id']}']")
        ))
        driver.execute_script("arguments[0].click();", view_btn)
        panel = wait(driver).until(EC.visibility_of_element_located(
            (By.CSS_SELECTOR, f"[data-testid='incoming-offers-panel-{req['id']}']")
        ))
        wait(driver).until(lambda d: "265.000" in panel.text)
    finally:
        cancel_open_request(customer, req)


@tc("TC.OFR.003.001")
def test_penyedia_mengubah_penawaran_pending(case_id, driver, customer, provider):
    req = create_open_request(customer)
    try:
        offer = provider.call("POST", f"/open-requests/{req['id']}/offers", json={
            "price": 280000,
            "message": "Penawaran awal sebelum diubah.",
        })["offer"]

        open_provider_requests(driver, provider)
        edit_btn = wait(driver).until(EC.element_to_be_clickable(
            (By.CSS_SELECTOR, f"[data-testid='edit-offer-btn-{offer['id']}']")
        ))
        driver.execute_script("arguments[0].click();", edit_btn)

        type_into(wait(driver).until(EC.visibility_of_element_located((By.CSS_SELECTOR, "[data-testid='offer-price-input']"))), "240000")
        type_into(driver.find_element(By.CSS_SELECTOR, "[data-testid='offer-message-input']"), "Penawaran revisi lebih hemat dan cepat.")
        driver.find_element(By.CSS_SELECTOR, "[data-testid='submit-offer-btn']").click()

        wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
        wait(driver).until(lambda d: "240.000" in d.find_element(By.TAG_NAME, "body").text)
    finally:
        cancel_open_request(customer, req)


@tc("TC.OFR.004.001")
def test_penyedia_menarik_penawaran_pending(case_id, driver, customer, provider):
    req = create_open_request(customer)
    try:
        offer = provider.call("POST", f"/open-requests/{req['id']}/offers", json={
            "price": 290000,
            "message": "Penawaran yang akan ditarik oleh penyedia.",
        })["offer"]

        open_provider_requests(driver, provider)
        w_btn = wait(driver).until(EC.element_to_be_clickable(
            (By.CSS_SELECTOR, f"[data-testid='withdraw-offer-btn-{offer['id']}']")
        ))
        driver.execute_script("arguments[0].click();", w_btn)

        confirm_btn = wait(driver).until(EC.element_to_be_clickable(
            (By.CSS_SELECTOR, "[data-testid='confirm-withdraw-offer-btn']")
        ))
        confirm_btn.click()

        wait(driver).until(EC.invisibility_of_element_located((By.CSS_SELECTOR, ".modal-backdrop")))
        wait(driver).until(EC.visibility_of_element_located(
            (By.CSS_SELECTOR, f"[data-testid='create-offer-btn-{req['id']}']")
        ))
    finally:
        cancel_open_request(customer, req)


@tc("TC.OFR.005.001")
def test_mencegah_perubahan_penawaran_sudah_dipilih(case_id, customer, provider):
    req = create_open_request(customer)
    try:
        offer = provider.call("POST", f"/open-requests/{req['id']}/offers", json={
            "price": 260000,
            "message": "Penawaran yang akan dipilih pelanggan.",
        })["offer"]

        customer.call("POST", f"/offers/{offer['id']}/accept")

        res_patch = provider.session.patch(
            f"{API_URL}/offers/{offer['id']}",
            json={"price": 999000},
            timeout=30,
        )
        assert res_patch.status_code == 409
        assert res_patch.json().get("error", {}).get("code") == "OFFER_ALREADY_ACCEPTED"

        res_withdraw = provider.session.post(f"{API_URL}/offers/{offer['id']}/withdraw", timeout=30)
        assert res_withdraw.status_code == 409
        assert res_withdraw.json().get("error", {}).get("code") == "OFFER_ALREADY_ACCEPTED"
    finally:
        cancel_open_request(customer, req)


def _get_provider_b_session():
    email_b = os.getenv("E2E_PROVIDER_B_EMAIL")
    pass_b = os.getenv("E2E_PROVIDER_B_PASSWORD")
    if email_b and pass_b:
        return Api(email_b, pass_b).session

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


@tc("TC.OFR.005.002")
def test_mencegah_penyedia_lain_mengelola_penawaran(case_id, customer, provider):
    sess_b = _get_provider_b_session()
    req = create_open_request(customer)
    try:
        offer = provider.call("POST", f"/open-requests/{req['id']}/offers", json={
            "price": 270000,
            "message": "Penawaran resmi Penyedia A.",
        })["offer"]

        res = sess_b.patch(
            f"{API_URL}/offers/{offer['id']}",
            json={"price": 200000},
            timeout=30,
        )
        assert res.status_code in (403, 404)
        assert res.json().get("error", {}).get("code") in ("OFFER_FORBIDDEN", "OFFER_NOT_FOUND")
    finally:
        cancel_open_request(customer, req)
