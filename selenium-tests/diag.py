import requests
import test_tpr1_categories as t
from selenium import webdriver

a = t.Api(*t.env_account("E2E_ADMIN"))
cookies = {c.name: c.value for c in a.session.cookies}

r = requests.get(t.BASE_URL + "/api/auth/me", cookies=cookies, timeout=60)
print("lewat Next :3000 ->", r.status_code, r.text[:100])
r = requests.get(t.API_URL + "/auth/me", cookies=cookies, timeout=60)
print("langsung   :4000 ->", r.status_code, r.text[:100])

d = webdriver.Chrome()
t.login(d, a)
print("cookie chrome:", [{k: (len(v) if k == "value" else v) for k, v in c.items()} for c in d.get_cookies()])
print("document.cookie ada loka_at:", "loka_at" in d.execute_script("return document.cookie"))
d.quit()