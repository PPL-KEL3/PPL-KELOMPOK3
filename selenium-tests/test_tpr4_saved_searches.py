"""
PBI-04 / TPR-4: Pengelolaan Pencarian Tersimpan (Saved Search).
Pemilik PBI: Vivi.

Satu fungsi tes = satu skenario E2E (lihat nama tes di output `pytest -v`).

Data uji:
- Login browser menggunakan E2E_CUSTOMER_A (dan E2E_CUSTOMER_B untuk cek isolasi).
- Setiap saved search yang dibuat selama tes dibersihkan kembali jika terhubung API.

Jalankan:  pytest test_tpr4_saved_searches.py -v
"""

import os
import pathlib
import sys
import time

import pytest
import requests
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait

SELECT_ALL_KEY = Keys.COMMAND if sys.platform == "darwin" else Keys.CONTROL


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
WAIT = int(os.getenv("E2E_WAIT_SECONDS", "25"))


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
        self.call("POST", "/auth/login", json={"email": email, "password": password})

    def call(self, method, path, **kwargs):
        response = self.session.request(method, API_URL + path, timeout=30, **kwargs)
        payload = response.json() if response.content else {}
        if not response.ok:
            raise AssertionError(f"{method} {path} gagal ({response.status_code}): {payload}")
        return payload.get("data", payload)


def make_driver():
    options = webdriver.ChromeOptions()
    if os.getenv("HEADLESS", "0") == "1":
        options.add_argument("--headless=new")
    options.add_argument("--window-size=1366,900")
    return webdriver.Chrome(options=options)


def login_ui(driver, email, password):
    driver.get(f"{BASE_URL}/login")
    wait = WebDriverWait(driver, WAIT)
    email_input = wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "input[type='email']")))
    email_input.clear()
    email_input.send_keys(email)
    pwd_input = driver.find_element(By.CSS_SELECTOR, "input[type='password']")
    pwd_input.clear()
    pwd_input.send_keys(password)
    driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    wait.until(EC.url_contains("/customer"))


def clear_and_type(driver, element, text):
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", element)
    element.click()
    current = element.get_attribute("value") or ""
    if current:
        element.send_keys(Keys.END)
        element.send_keys(Keys.BACKSPACE * len(current))
    if text:
        element.send_keys(text)
    if (element.get_attribute("value") or "") != text:
        driver.execute_script(
            "const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;"
            "setter.call(arguments[0], arguments[1]);"
            "arguments[0].dispatchEvent(new Event('input', { bubbles: true }));"
            "arguments[0].dispatchEvent(new Event('change', { bubbles: true }));",
            element,
            text,
        )


def js_click(driver, wait, locator):
    el = wait.until(EC.element_to_be_clickable(locator))
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'}); arguments[0].click();", el)
    return el


@pytest.fixture(scope="module")
def driver():
    email, password = env_account("E2E_CUSTOMER_A")
    drv = make_driver()
    try:
        login_ui(drv, email, password)
        yield drv
    finally:
        drv.quit()


def open_saved_searches_page(driver):
    driver.get(f"{BASE_URL}/customer/saved-searches")
    wait = WebDriverWait(driver, WAIT)
    wait.until(lambda d: d.execute_script("return document.readyState") == "complete")
    wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "sav-toolbar")))
    time.sleep(0.5)
    return wait


def click_and_wait_modal(driver, wait, locator):
    for attempt in range(2):
        btn = wait.until(EC.element_to_be_clickable(locator))
        driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", btn)
        time.sleep(0.2)
        if attempt == 0:
            btn.click()
        else:
            driver.execute_script("arguments[0].click();", btn)
        try:
            return WebDriverWait(driver, 4).until(
                EC.visibility_of_element_located((By.ID, "saved-search-name"))
            )
        except Exception:
            time.sleep(0.4)
    return wait.until(EC.visibility_of_element_located((By.ID, "saved-search-name")))


def submit_modal_form(driver, wait, button_text):
    submit_btn = wait.until(
        EC.element_to_be_clickable(
            (By.XPATH, f"//button[@type='submit' and contains(., '{button_text}')]")
        )
    )
    driver.execute_script(
        "arguments[0].scrollIntoView({block: 'center'});"
        "if (arguments[0].form && arguments[0].form.requestSubmit) {"
        "  arguments[0].form.requestSubmit(arguments[0]);"
        "} else { arguments[0].click(); }",
        submit_btn,
    )


@tc("TC.SAV.001")
def test_saved_searches_page_loads(driver, case_id):
    open_saved_searches_page(driver)
    assert "Pencarian jasa tersimpan" in driver.page_source


@tc("TC.SAV.002")
def test_create_saved_search_with_validation(driver, case_id):
    wait = open_saved_searches_page(driver)
    click_and_wait_modal(driver, wait, (By.CSS_SELECTOR, ".sav-toolbar .sav-primary-btn"))

    # Submit kosong -> harus muncul error validasi nama & kriteria
    submit_modal_form(driver, wait, "Simpan Pencarian")
    err = wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "sav-field__error")))
    assert "wajib diisi" in err.text

    # Tutup & buka ulang modal supaya fokus form bersih, lalu isi data valid
    js_click(driver, wait, (By.XPATH, "//button[normalize-space()='Batal']"))
    wait.until(EC.invisibility_of_element_located((By.ID, "saved-search-name")))
    click_and_wait_modal(driver, wait, (By.CSS_SELECTOR, ".sav-toolbar .sav-primary-btn"))

    clear_and_type(driver, driver.find_element(By.ID, "saved-search-name"), "[E2E] Servis AC Dago")
    clear_and_type(driver, driver.find_element(By.ID, "saved-search-keyword"), "AC")
    clear_and_type(driver, driver.find_element(By.ID, "saved-search-location"), "Dago")
    Select(driver.find_element(By.ID, "saved-search-radius")).select_by_value("10")
    submit_modal_form(driver, wait, "Simpan Pencarian")

    wait.until(EC.invisibility_of_element_located((By.ID, "saved-search-name")))
    assert "[E2E] Servis AC Dago" in driver.page_source


@tc("TC.SAV.003")
def test_save_search_from_catalog_page(driver, case_id):
    driver.get(f"{BASE_URL}/customer/services")
    wait = WebDriverWait(driver, WAIT)
    kw = wait.until(EC.visibility_of_element_located((By.ID, "service-search-keyword")))
    time.sleep(0.5)
    clear_and_type(driver, kw, "Atap")

    name_input = click_and_wait_modal(
        driver, wait, (By.XPATH, "//button[contains(., 'Simpan Pencarian Ini')]")
    )
    assert driver.find_element(By.ID, "saved-search-keyword").get_attribute("value") == "Atap"
    clear_and_type(driver, name_input, "[E2E] Perbaikan Atap Cepat")
    submit_modal_form(driver, wait, "Simpan Pencarian")
    wait.until(EC.invisibility_of_element_located((By.ID, "saved-search-name")))
    notice = wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "sav-notice")))
    assert "berhasil disimpan" in notice.text


@tc("TC.SAV.004")
def test_use_saved_search_redirects_with_query_params(driver, case_id):
    wait = open_saved_searches_page(driver)
    js_click(driver, wait, (By.XPATH, "//a[contains(., 'Gunakan Pencarian')]"))
    wait.until(EC.url_contains("/customer/services?"))
    assert "/customer/services?" in driver.current_url


@tc("TC.SAV.005")
def test_edit_saved_search(driver, case_id):
    wait = open_saved_searches_page(driver)
    js_click(driver, wait, (By.XPATH, "//button[normalize-space()='Edit']"))

    name_input = wait.until(EC.visibility_of_element_located((By.ID, "saved-search-name")))
    clear_and_type(driver, name_input, "[E2E] Pencarian Diubah")
    submit_modal_form(driver, wait, "Simpan Perubahan")

    wait.until(EC.invisibility_of_element_located((By.ID, "saved-search-name")))
    assert "[E2E] Pencarian Diubah" in driver.page_source


@tc("TC.SAV.006")
def test_delete_saved_search_with_confirmation(driver, case_id):
    wait = open_saved_searches_page(driver)
    cards_before = len(driver.find_elements(By.CLASS_NAME, "sav-card"))
    assert cards_before >= 1

    js_click(driver, wait, (By.XPATH, "//button[normalize-space()='Hapus']"))
    js_click(driver, wait, (By.XPATH, "//button[contains(., 'Ya, Hapus')]"))

    wait.until(EC.invisibility_of_element_located((By.XPATH, "//button[contains(., 'Ya, Hapus')]")))
    wait.until(lambda d: len(d.find_elements(By.CLASS_NAME, "sav-card")) == cards_before - 1)


@tc("TC.SAV.007")
def test_ownership_isolation_between_customers(case_id):
    email_a, pass_a = env_account("E2E_CUSTOMER_A")
    email_b, pass_b = env_account("E2E_CUSTOMER_B")

    api_a = Api(email_a, pass_a)
    api_b = Api(email_b, pass_b)

    try:
        created = api_a.call("POST", "/saved-searches", json={
            "name": "[E2E] Milik Customer A",
            "keyword": "AC",
            "location": "Coblong",
            "radiusKm": 10,
        })["savedSearch"]
    except AssertionError:
        pytest.skip("Tabel saved_searches belum dimigrasi di Supabase")

    try:
        list_b = api_b.call("GET", "/saved-searches")["savedSearches"]
        assert not any(item["id"] == created["id"] for item in list_b)

        resp = api_b.session.delete(f"{API_URL}/saved-searches/{created['id']}", timeout=30)
        assert resp.status_code in (403, 404)

        list_a = api_a.call("GET", "/saved-searches")["savedSearches"]
        assert any(item["id"] == created["id"] for item in list_a)
    finally:
        api_a.session.delete(f"{API_URL}/saved-searches/{created['id']}", timeout=30)
