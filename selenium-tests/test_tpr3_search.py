"""
PBI-03 / TPR-3: Pencarian dan Filter Jasa Berdasarkan Lokasi.
Pemilik PBI: Vivi.

Satu fungsi tes = satu skenario E2E (lihat nama tes di output `pytest -v`).

Data uji:
- Login browser menggunakan E2E_CUSTOMER_A untuk mengakses /customer/services.
- Jika E2E_PROVIDER_A tersedia, modul menyiapkan layanan uji aktif sementara lalu
  membersihkannya kembali setelah selesai.

Jalankan:  pytest test_tpr3_search.py -v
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
WAIT = int(os.getenv("E2E_WAIT_SECONDS", "12"))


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


def clear_and_type(element, text):
    element.click()
    current = element.get_attribute("value") or ""
    if current:
        element.send_keys(Keys.END)
        element.send_keys(Keys.BACKSPACE * len(current))
    if text:
        element.send_keys(text)


@pytest.fixture(scope="module")
def seed_service():
    email = os.getenv("E2E_PROVIDER_A_EMAIL")
    password = os.getenv("E2E_PROVIDER_A_PASSWORD")
    if not email or not password:
        yield None
        return

    api = Api(email, password)
    categories = api.call("GET", "/categories")["categories"]
    if not categories:
        yield None
        return

    created = api.call("POST", "/services", json={
        "categoryId": categories[0]["id"],
        "name": "[E2E] Cuci AC Coblong Cepat",
        "description": "Pembersihan unit AC split indoor dan outdoor area Bandung.",
        "price": 90000,
        "isActive": True,
    })["service"]
    try:
        yield created
    finally:
        try:
            api.call("DELETE", f"/services/{created['id']}")
        except AssertionError:
            pass


@pytest.fixture(scope="module")
def driver(seed_service):
    email, password = env_account("E2E_CUSTOMER_A")
    drv = make_driver()
    try:
        login_ui(drv, email, password)
        yield drv
    finally:
        drv.quit()


def open_search_page(driver):
    driver.get(f"{BASE_URL}/customer/services")
    wait = WebDriverWait(driver, WAIT)
    wait.until(EC.visibility_of_element_located((By.ID, "service-search-keyword")))
    wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "svc-search-summary__count")))
    time.sleep(0.4)
    return wait


@tc("TC.SRC.001")
def test_search_page_renders_toolbar_and_services(driver, case_id):
    open_search_page(driver)
    assert driver.find_element(By.ID, "service-search-keyword").is_displayed()
    assert driver.find_element(By.ID, "service-search-category").is_displayed()
    assert driver.find_element(By.ID, "service-search-location").is_displayed()
    assert driver.find_element(By.ID, "service-search-radius").is_displayed()
    summary = driver.find_element(By.CLASS_NAME, "svc-search-summary__count").text
    assert "Menampilkan" in summary


@tc("TC.SRC.002")
def test_keyword_search_filters_and_updates_url(driver, case_id):
    wait = open_search_page(driver)
    keyword_input = driver.find_element(By.ID, "service-search-keyword")
    clear_and_type(keyword_input, "AC")
    wait.until(EC.url_contains("q=AC"))
    time.sleep(0.5)
    chips = [el.text for el in driver.find_elements(By.CLASS_NAME, "svc-search-chip")]
    assert any("AC" in c for c in chips)


@tc("TC.SRC.003")
def test_category_location_and_radius_filters(driver, case_id):
    wait = open_search_page(driver)
    cat_select = Select(driver.find_element(By.ID, "service-search-category"))
    if len(cat_select.options) > 1:
        cat_select.select_by_index(1)
        wait.until(EC.url_contains("categoryId="))

    loc_input = driver.find_element(By.ID, "service-search-location")
    clear_and_type(loc_input, "Coblong")
    wait.until(EC.url_contains("location=Coblong"))

    radius_select = Select(driver.find_element(By.ID, "service-search-radius"))
    radius_select.select_by_value("10")
    wait.until(EC.url_contains("radiusKm=10"))


@tc("TC.SRC.004")
def test_empty_state_shown_when_no_match(driver, case_id):
    wait = open_search_page(driver)
    keyword_input = driver.find_element(By.ID, "service-search-keyword")
    clear_and_type(keyword_input, "jasa-tidak-ada-xyz-999")
    empty_box = wait.until(EC.visibility_of_element_located((By.CLASS_NAME, "svc-search-empty")))
    assert "Tidak ada layanan jasa yang cocok" in empty_box.text


@tc("TC.SRC.005")
def test_modify_single_criterion_preserves_other_filters(driver, case_id):
    wait = open_search_page(driver)
    clear_and_type(driver.find_element(By.ID, "service-search-keyword"), "AC")
    clear_and_type(driver.find_element(By.ID, "service-search-location"), "Sukajadi")
    wait.until(EC.url_contains("location=Sukajadi"))

    clear_and_type(driver.find_element(By.ID, "service-search-keyword"), "Kulkas")
    wait.until(EC.url_contains("q=Kulkas"))
    assert "location=Sukajadi" in driver.current_url


@tc("TC.SRC.006")
def test_remove_single_chip_and_reset_all_filters(driver, case_id):
    wait = open_search_page(driver)
    clear_and_type(driver.find_element(By.ID, "service-search-keyword"), "AC")
    clear_and_type(driver.find_element(By.ID, "service-search-location"), "Coblong")
    wait.until(EC.url_contains("location=Coblong"))

    remove_btns = driver.find_elements(By.CLASS_NAME, "svc-search-chip__remove")
    assert len(remove_btns) >= 2
    remove_btns[0].click()
    time.sleep(0.4)
    assert "q=" not in driver.current_url
    assert "location=Coblong" in driver.current_url

    driver.find_element(By.CLASS_NAME, "svc-search-reset").click()
    wait.until(lambda d: "location=" not in d.current_url)
    assert driver.find_element(By.ID, "service-search-location").get_attribute("value") == ""
