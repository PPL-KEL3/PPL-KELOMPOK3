"""
PBI-11 / TPR-11: Pengelolaan Verifikasi Penyedia Jasa. Pemilik PBI: Fattan.

Satu fungsi tes = satu Case ID di dokumen TPR-11 (lihat nama tes di output `pytest -v`).

Data uji:
- Akun admin diambil dari E2E_ADMIN (wajib untuk tes antrean admin).
- Akun customer diambil dari E2E_CUSTOMER_A (tes otorisasi).
- Penyedia verifikasi dibuat otomatis lewat API pada tiap run:
  * penyedia dengan profil untuk submit/tarik/tolak (dibersihkan dengan withdraw),
  * penyedia baru untuk TC approve (sekali pakai, status verified tidak bisa dibalik),
  * penyedia tanpa profil untuk TC prasyarat profil.
  Kalau E2E_PROVIDER_VERIFY diisi di .env, akun itu dipakai untuk penyedia utama.
- Dokumen KTP dibuat dengan Pillow di folder sementara, tidak disimpan di repo.

Jalankan:  pytest test_tpr11_provider_verification.py -v
"""

import base64
import os
import pathlib
import random
import time
import uuid

import pytest
import requests
from selenium import webdriver
from selenium.common.exceptions import StaleElementReferenceException, TimeoutException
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
DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
DEFAULT_HOURS = {
    day: {"isOpen": True, "open": "08:00", "close": "17:00"} for day in DAYS
}
SUBMIT_TOAST = "Pengajuan verifikasi berhasil dikirim."
WITHDRAW_TOAST = "Pengajuan verifikasi ditarik."
APPROVE_TOAST = "Pengajuan verifikasi disetujui."
REJECT_TOAST = "Pengajuan verifikasi ditolak"
PNG_BASE64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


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


def unique_suffix():
    return f"{int(time.time() * 1000)}.{random.randint(1000, 9999)}"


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

    def verification(self):
        return self.call("GET", "/provider/verification")

    def upload_url(self, file_name, content_type, size):
        return self.call(
            "POST",
            "/provider/verification/upload-url",
            json={"fileName": file_name, "contentType": content_type, "size": size},
        )

    def submit(self, payload, expect=201):
        return self.request("POST", "/provider/verification", expect=expect, json=payload)

    def withdraw(self):
        return self.call("POST", "/provider/verification/withdraw")

    def admin_list(self, status="all", page_size=50):
        return self.call(
            "GET",
            f"/admin/provider-verifications?status={status}&pageSize={page_size}",
        )

    def admin_get(self, request_id):
        return self.call("GET", f"/admin/provider-verifications/{request_id}")

    def admin_approve(self, request_id):
        return self.call("POST", f"/admin/provider-verifications/{request_id}/approve")

    def admin_reject(self, request_id, reason, expect=200):
        return self.request(
            "POST",
            f"/admin/provider-verifications/{request_id}/reject",
            expect=expect,
            json={"reason": reason},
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
                "description": "Jasa pengujian otomatis verifikasi penyedia.",
                "price": 75000,
                "isActive": True,
            },
        )["service"]

    def delete_service(self, service_id):
        return self.call("DELETE", f"/services/{service_id}")


def register_provider(with_profile=False):
    suffix = unique_suffix()
    email = f"loka.e2e.tpr11.{suffix}@example.com"
    password = "E2eRahasia123!"
    api = Api()
    api.call(
        "POST",
        "/auth/register",
        expect=201,
        json={
            "fullName": f"E2E Verifikasi {suffix}",
            "email": email,
            "password": password,
            "role": "provider",
        },
    )
    # Simpan kredensial agar sesi bisa dipulihkan kalau backend restart.
    api.credentials = (email, password)
    if with_profile:
        create_provider_profile(api, suffix)
    return api


def create_provider_profile(api, suffix=None):
    suffix = suffix or unique_suffix()
    categories = api.call("GET", "/categories")["categories"]
    if not categories:
        pytest.skip("Belum ada kategori jasa untuk membuat profil penyedia uji")
    api.call(
        "PUT",
        "/providers/me",
        json={
            "businessName": f"[E2E] Toko Verifikasi {suffix}"[:80],
            "bio": "Profil penyedia untuk pengujian verifikasi otomatis.",
            "whatsappNumber": "081234567890",
            "address": "Jl. Pengujian Verifikasi No. 1, Bandung",
            "serviceArea": "Kota Bandung",
            "operatingHours": DEFAULT_HOURS,
            "primaryCategoryId": categories[0]["id"],
            "isPublic": False,
        },
    )


def ensure_clean(api):
    latest = api.verification().get("verification")
    if latest and latest["status"] == "pending":
        api.withdraw()


def submit_payload(provider, document_path, document_name="ktp.png", business_name=None):
    return {
        "businessName": business_name or f"[E2E] Verifikasi {unique_suffix()}"[:80],
        "legalName": "Budi Pengujian",
        "idNumber": "3273010101990001",
        "whatsappNumber": "081234567890",
        "address": "Jl. Pengujian Verifikasi No. 1, Bandung",
        "identityDocumentPath": document_path,
        "identityDocumentName": document_name,
        "businessDocumentPath": None,
        "businessDocumentName": None,
        "notes": "Pengajuan otomatis Selenium TPR-11.",
    }


def upload_document(api, file_path):
    upload = api.upload_url(file_path.name, "image/png", file_path.stat().st_size)
    response = api.session.put(
        upload["uploadUrl"], data=file_path.read_bytes(), headers={"Content-Type": "image/png"}, timeout=45
    )
    if not response.ok:
        raise AssertionError(f"Upload dokumen gagal ({response.status_code}): {response.text}")
    return upload["storagePath"], file_path.name


def submit_pending(api, file_path, business_name=None):
    ensure_clean(api)
    document_path, document_name = upload_document(api, file_path)
    payload = submit_payload(api, document_path, document_name, business_name)
    return api.submit(payload)["verification"]


# ---------------------------------------------------------------------------
# Fixture
# ---------------------------------------------------------------------------


@pytest.fixture(scope="module")
def admin():
    return Api(*env_account("E2E_ADMIN"))


@pytest.fixture(scope="module")
def customer():
    return Api(*env_account("E2E_CUSTOMER_A"))


@pytest.fixture(scope="module")
def verify_provider():
    email = os.getenv("E2E_PROVIDER_VERIFY_EMAIL")
    password = os.getenv("E2E_PROVIDER_VERIFY_PASSWORD")
    if email and password:
        api = Api(email, password)
        if api.me()["providerVerificationStatus"] == "verified":
            pytest.skip("E2E_PROVIDER_VERIFY sudah terverifikasi; pakai akun lain untuk tes verifikasi")
        if not api.profile():
            create_provider_profile(api)
    else:
        api = register_provider(with_profile=True)

    ensure_clean(api)
    yield api

    try:
        ensure_clean(api)
    except AssertionError:
        pass


@pytest.fixture(autouse=True)
def cleanup_pending(request):
    yield
    if "verify_provider" not in request.fixturenames:
        return
    api = request.getfixturevalue("verify_provider")
    try:
        ensure_clean(api)
    except AssertionError:
        pass


@pytest.fixture
def png_file(tmp_path):
    path = tmp_path / "ktp.png"
    path.write_bytes(base64.b64decode(PNG_BASE64))
    return path


@pytest.fixture
def txt_file(tmp_path):
    path = tmp_path / "dokumen.txt"
    path.write_text("bukan dokumen identitas", encoding="utf-8")
    return path


@pytest.fixture
def pending(verify_provider, png_file):
    verification = submit_pending(verify_provider, png_file)
    yield verification, verify_provider


@pytest.fixture
def driver():
    options = webdriver.ChromeOptions()
    options.add_argument("--window-size=1366,1000")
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


def accept_confirm(driver):
    alert = wait(driver).until(EC.alert_is_present())
    alert.accept()


def open_verification(driver, api):
    login(driver, api)
    driver.get(BASE_URL + "/provider/verification")
    wait(driver).until(
        lambda d: d.find_elements(By.CSS_SELECTOR, ".pv-status")
        or d.find_elements(By.CSS_SELECTOR, ".pv-state--error")
    )
    if driver.find_elements(By.CSS_SELECTOR, ".pv-state--error"):
        raise AssertionError(f"Halaman verifikasi gagal dimuat: {body_text(driver)}")


def open_admin_queue(driver, admin):
    login(driver, admin)
    driver.get(BASE_URL + "/admin/providers/verification")
    css(driver, ".av-workspace")
    wait(driver).until(
        lambda d: d.find_elements(By.CSS_SELECTOR, ".av-list__item")
        or "Tidak ada pengajuan" in body_text(d)
        or d.find_elements(By.CSS_SELECTOR, ".av-state--error")
    )
    if driver.find_elements(By.CSS_SELECTOR, ".av-state--error"):
        raise AssertionError(f"Antrean admin gagal dimuat: {body_text(driver)}")


def admin_list_texts(driver):
    try:
        return [norm(item.text) for item in driver.find_elements(By.CSS_SELECTOR, ".av-list__item")]
    except StaleElementReferenceException:
        return []


def admin_search(driver, term):
    """Mengetik di kolom cari lalu menunggu daftar selesai dimuat ulang dan hanya memuat hasil yang cocok.

    Pencarian punya debounce 350 ms lalu memuat ulang daftar, jadi daftar lama
    (yang belum terfilter) tidak boleh dianggap sebagai hasil pencarian.
    """
    type_into(css(driver, "#av-search-input"), term)
    wait(driver).until(
        lambda d: (
            not d.find_elements(By.CSS_SELECTOR, ".av-queue [role='status']")
            and (texts := admin_list_texts(d))
            and all(term in text for text in texts)
        )
    )


def select_admin_request(driver, business_name):
    def click_item(d):
        for item in d.find_elements(By.CSS_SELECTOR, ".av-list__item"):
            if business_name in norm(item.text):
                try:
                    d.execute_script("arguments[0].scrollIntoView({block: 'center'});", item)
                    item.click()
                except StaleElementReferenceException:
                    return False
                return True
        return False

    try:
        wait(driver).until(click_item)
    except TimeoutException:
        raise AssertionError(f'Pengajuan "{business_name}" tidak ditemukan di antrean admin')
    wait(driver).until(
        lambda d: norm(css(d, "#av-detail-title").text) == business_name
        and d.find_elements(By.CSS_SELECTOR, ".av-data-list")
    )


def admin_tab(driver, label):
    driver.find_element(
        By.XPATH, f"//button[@role='tab'][contains(normalize-space(.), '{label}')]"
    ).click()


def fill_verification_form(driver, png_file):
    css(driver, ".pv-form")
    type_into(driver.find_element(By.ID, "pv-nama-usaha"), "[E2E] Toko Verifikasi Selenium")
    type_into(driver.find_element(By.ID, "pv-nama-sesuai-identitas"), "Budi Pengujian")
    type_into(driver.find_element(By.ID, "pv-nik"), "3273010101990001")
    type_into(driver.find_element(By.ID, "pv-nomor-whatsapp"), "081234567890")
    type_into(
        driver.find_element(By.ID, "pv-alamat-lengkap"),
        "Jl. Pengujian Verifikasi No. 1, Bandung",
    )
    driver.find_element(By.CSS_SELECTOR, "#pv-identity-document").send_keys(str(png_file))
    wait(driver).until(lambda d: "ktp.png" in norm(css(d, ".pv-documents").text))


# ---------------------------------------------------------------------------
# TS VER-001 Status dan pengajuan
# ---------------------------------------------------------------------------


@tc("TC-VER-01")
def test_penyedia_baru_belum_mengajukan(case_id, driver):
    api = register_provider(with_profile=True)
    data = api.verification()
    assert data["verification"] is None
    assert data["history"] == []
    assert data["profileStatus"] is None

    open_verification(driver, api)
    assert "Belum mengajukan verifikasi" in norm(css(driver, ".pv-status h2").text)
    css(driver, ".pv-form")


@tc("TC-VER-02")
def test_upload_url_dokumen_valid(case_id, driver, verify_provider, png_file):
    ensure_clean(verify_provider)
    upload = verify_provider.upload_url(
        png_file.name, "image/png", png_file.stat().st_size
    )
    provider_id = verify_provider.me()["id"]
    assert upload["storagePath"].startswith(provider_id + "/")
    assert upload["storagePath"].endswith(".png")

    open_verification(driver, verify_provider)
    driver.find_element(By.CSS_SELECTOR, "#pv-identity-document").send_keys(str(png_file))
    wait(driver).until(lambda d: "ktp.png" in norm(css(d, ".pv-documents").text))


@tc("TC-VER-03")
def test_tipe_file_tidak_diizinkan(case_id, driver, verify_provider, txt_file):
    open_verification(driver, verify_provider)
    driver.find_element(By.CSS_SELECTOR, "#pv-identity-document").send_keys(str(txt_file))
    wait(driver).until(
        lambda d: "Format dokumen harus JPG, PNG, atau PDF."
        in [norm(e.text) for e in d.find_elements(By.CSS_SELECTOR, ".pv-document__error")]
    )

    payload = verify_provider.request(
        "POST",
        "/provider/verification/upload-url",
        expect=400,
        json={"fileName": "dokumen.exe", "contentType": "application/x-msdownload", "size": 2048},
    )
    assert payload["error"]["code"] == "INVALID_FILE_TYPE"


@tc("TC-VER-04")
def test_pengajuan_lengkap(case_id, driver, verify_provider, png_file):
    ensure_clean(verify_provider)
    open_verification(driver, verify_provider)
    fill_verification_form(driver, png_file)
    driver.find_element(By.CSS_SELECTOR, ".pv-form__footer button[type='submit']").click()
    toast(driver, SUBMIT_TOAST)
    wait(driver).until(lambda d: "Pengajuan sedang ditinjau admin" in body_text(d))

    data = verify_provider.verification()
    assert data["verification"]["status"] == "pending"
    assert data["profileStatus"] == "pending"


@tc("TC-VER-05")
def test_pengajuan_tanpa_profil(case_id, driver):
    api = register_provider(with_profile=False)
    assert api.profile() is None

    open_verification(driver, api)
    assert "Lengkapi profil penyedia terlebih dahulu" in body_text(driver)
    submit = driver.find_element(By.CSS_SELECTOR, ".pv-form__footer button[type='submit']")
    assert submit.get_attribute("disabled") is not None

    payload = api.request(
        "POST",
        "/provider/verification",
        expect=409,
        json=submit_payload(api, f"{api.me()['id']}/{uuid.uuid4()}.png"),
    )
    assert payload["error"]["code"] == "VERIFICATION_PROFILE_REQUIRED"


@tc("TC-VER-06")
def test_pengajuan_kedua_saat_pending(case_id, driver, verify_provider, png_file):
    verification = submit_pending(verify_provider, png_file)
    open_verification(driver, verify_provider)
    assert "Pengajuan sedang ditinjau admin" in body_text(driver)
    assert not driver.find_elements(By.CSS_SELECTOR, ".pv-form")

    payload = verify_provider.request(
        "POST",
        "/provider/verification",
        expect=409,
        json=submit_payload(
            verify_provider,
            verification["identityDocumentPath"],
            verification["identityDocumentName"],
        ),
    )
    assert payload["error"]["code"] == "VERIFICATION_ALREADY_PENDING"


@tc("TC-VER-07")
def test_dokumen_belum_diunggah(case_id, verify_provider, png_file):
    ensure_clean(verify_provider)
    upload = verify_provider.upload_url(png_file.name, "image/png", png_file.stat().st_size)
    payload = verify_provider.request(
        "POST",
        "/provider/verification",
        expect=400,
        json=submit_payload(verify_provider, upload["storagePath"], png_file.name),
    )
    assert payload["error"]["code"] == "VERIFICATION_DOCUMENT_MISSING"


@tc("TC-VER-08")
def test_dokumen_milik_penyedia_lain(case_id, verify_provider):
    ensure_clean(verify_provider)
    other_path = f"{uuid.uuid4()}/{uuid.uuid4()}.png"
    payload = verify_provider.request(
        "POST",
        "/provider/verification",
        expect=400,
        json=submit_payload(verify_provider, other_path),
    )
    assert payload["error"]["code"] == "INVALID_DOCUMENT_PATH"


# ---------------------------------------------------------------------------
# TS VER-002 Tarik pengajuan
# ---------------------------------------------------------------------------


@tc("TC-VER-09")
def test_tarik_pengajuan_pending(case_id, driver, verify_provider, png_file):
    submit_pending(verify_provider, png_file)
    open_verification(driver, verify_provider)
    driver.find_element(By.CSS_SELECTOR, ".pv-status__actions .pv-btn--danger").click()
    accept_confirm(driver)
    toast(driver, WITHDRAW_TOAST)
    wait(driver).until(lambda d: "Pengajuan terakhir ditarik" in body_text(d))

    data = verify_provider.verification()
    assert data["verification"]["status"] == "withdrawn"
    assert data["profileStatus"] is None


@tc("TC-VER-10")
def test_tarik_tanpa_pengajuan(case_id, driver):
    api = register_provider(with_profile=True)
    open_verification(driver, api)
    assert not driver.find_elements(By.CSS_SELECTOR, ".pv-btn--danger")

    payload = api.request("POST", "/provider/verification/withdraw", expect=404)
    assert payload["error"]["code"] == "VERIFICATION_NOT_FOUND"


# ---------------------------------------------------------------------------
# TS VER-003 Antrean admin
# ---------------------------------------------------------------------------


@tc("TC-VER-11")
def test_admin_melihat_antrean(case_id, driver, admin, pending):
    verification, _provider = pending
    open_admin_queue(driver, admin)
    admin_search(driver, verification["businessName"])
    select_admin_request(driver, verification["businessName"])
    assert verification["businessName"] in body_text(driver)
    assert verification["providerEmail"] in body_text(driver)

    result = admin.admin_list(status="pending")
    assert result["pagination"]["total"] >= 1
    assert result["counts"]["pending"] >= 1
    assert any(item["id"] == verification["id"] for item in result["requests"])


@tc("TC-VER-12")
def test_admin_melihat_detail_dokumen(case_id, driver, admin, pending):
    verification, _provider = pending
    open_admin_queue(driver, admin)
    admin_search(driver, verification["businessName"])
    select_admin_request(driver, verification["businessName"])
    text = body_text(driver)
    assert verification["providerFullName"] in text
    assert verification["idNumber"] in text
    assert verification["address"] in text

    link = css(driver, ".av-document")
    href = link.get_attribute("href") or ""
    assert "/storage/v1/object/sign/" in href
    assert ".png" in href or "token=" in href

    detail = admin.admin_get(verification["id"])["verification"]
    assert detail["id"] == verification["id"]
    assert detail["identityDocumentUrl"]


# ---------------------------------------------------------------------------
# TS VER-004 Keputusan admin
# ---------------------------------------------------------------------------


@tc("TC-VER-13")
def test_admin_setujui_pengajuan(case_id, driver, admin, png_file):
    provider = register_provider(with_profile=True)
    verification = submit_pending(provider, png_file)
    open_admin_queue(driver, admin)
    admin_search(driver, verification["businessName"])
    select_admin_request(driver, verification["businessName"])
    driver.find_element(By.CSS_SELECTOR, ".av-review__actions .av-btn--primary").click()
    accept_confirm(driver)
    toast(driver, APPROVE_TOAST)
    assert admin.admin_get(verification["id"])["verification"]["status"] == "approved"

    assert provider.me()["providerVerificationStatus"] == "verified"
    assert admin.admin_get(verification["id"])["verification"]["reviewedBy"]


@tc("TC-VER-14")
def test_tolak_alasan_kurang_dari_10(case_id, driver, admin, pending):
    verification, _provider = pending
    open_admin_queue(driver, admin)
    admin_search(driver, verification["businessName"])
    select_admin_request(driver, verification["businessName"])
    textarea = css(driver, ".av-reason textarea")
    type_into(textarea, "salah")
    reject = driver.find_element(By.CSS_SELECTOR, ".av-review__actions .av-btn--danger")
    assert reject.get_attribute("disabled") is not None

    payload = admin.admin_reject(verification["id"], "salah", expect=400)
    assert payload["error"]["code"] == "VALIDATION_ERROR"


@tc("TC-VER-15")
def test_tolak_alasan_valid(case_id, driver, admin, pending):
    verification, provider = pending
    reason = "Dokumen KTP tidak terbaca jelas, mohon unggah ulang."
    open_admin_queue(driver, admin)
    admin_search(driver, verification["businessName"])
    select_admin_request(driver, verification["businessName"])
    type_into(css(driver, ".av-reason textarea"), reason)
    driver.find_element(By.CSS_SELECTOR, ".av-review__actions .av-btn--danger").click()
    toast(driver, REJECT_TOAST)

    data = provider.verification()
    assert data["verification"]["status"] == "rejected"
    assert data["verification"]["rejectionReason"] == reason
    assert data["profileStatus"] == "rejected"

    open_verification(driver, provider)
    assert "Pengajuan perlu diperbaiki" in body_text(driver)
    assert reason in body_text(driver)


@tc("TC-VER-16")
def test_pengajuan_final_tidak_diproses_ulang(case_id, driver, admin, png_file):
    provider = register_provider(with_profile=True)
    verification = submit_pending(provider, png_file)
    admin.admin_approve(verification["id"])

    payload = admin.request(
        "POST",
        f"/admin/provider-verifications/{verification['id']}/approve",
        expect=409,
    )
    assert payload["error"]["code"] == "VERIFICATION_ALREADY_REVIEWED"

    open_admin_queue(driver, admin)
    admin_tab(driver, "Disetujui")
    wait(driver).until(lambda d: norm(css(d, "#av-queue-title").text) == "Disetujui")
    admin_search(driver, verification["businessName"])
    select_admin_request(driver, verification["businessName"])
    assert not driver.find_elements(By.CSS_SELECTOR, ".av-review")


# ---------------------------------------------------------------------------
# TS VER-005 Otorisasi
# ---------------------------------------------------------------------------


@tc("TC-VER-17")
def test_customer_tidak_bisa_buka_antrean_admin(case_id, driver, customer, verify_provider):
    login(driver, customer)
    driver.get(BASE_URL + "/admin/providers/verification")
    wait(driver).until(lambda d: "/admin/providers/verification" not in d.current_url)
    assert "/customer" in driver.current_url

    payload = customer.request("GET", "/admin/provider-verifications", expect=403)
    assert payload["error"]["code"] == "FORBIDDEN"
    payload = verify_provider.request("GET", "/admin/provider-verifications", expect=403)
    assert payload["error"]["code"] == "FORBIDDEN"


@tc("TC-VER-18")
def test_admin_dan_customer_tidak_bisa_endpoint_provider(case_id, admin, customer):
    for api in (admin, customer):
        payload = api.request("GET", "/provider/verification", expect=403)
        assert payload["error"]["code"] == "FORBIDDEN"


# ---------------------------------------------------------------------------
# TS VER-006 Visibilitas layanan
# ---------------------------------------------------------------------------


@tc("TC-SVC-02")
def test_layanan_penyedia_pending_tidak_publik(case_id, driver, verify_provider, png_file):
    submit_pending(verify_provider, png_file)
    name = f"[E2E] Jasa Verifikasi {unique_suffix()}"
    categories = verify_provider.call("GET", "/categories")["categories"]
    service = verify_provider.create_service(categories[0]["id"], name)
    try:
        mine = verify_provider.services()
        assert any(item["id"] == service["id"] for item in mine)

        public = requests.get(API_URL + "/services", params={"q": name}, timeout=30).json()["data"]
        assert all(item["id"] != service["id"] for item in public["services"])

        driver.get(f"{BASE_URL}/providers/{verify_provider.me()['id']}")
        wait(driver).until(lambda d: "Profil belum tersedia" in body_text(d))
    finally:
        verify_provider.delete_service(service["id"])
