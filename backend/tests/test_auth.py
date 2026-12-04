"""Auth tests: registration, login, logout, unauthorised access, password reset, student data isolation."""
import os
import tempfile
import time
import uuid

os.environ.setdefault("TRACEBACK_DATA_DIR", tempfile.mkdtemp(prefix="tb-test-"))
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import auth, db, main  # noqa: E402

HEADERS = {"X-Requested-With": "TraceBack"}
PASSWORD = "Fractions42"


def fresh():
    return TestClient(main.app, headers=HEADERS)


def email():
    return f"student-{uuid.uuid4().hex[:8]}@example.com"


def register(c, mail=None, name="Asha Rao", password=PASSWORD, confirm=None, remember=True):
    return c.post("/api/auth/register", json={"full_name": name, "email": mail or email(), "password": password,
                                              "confirm_password": confirm if confirm is not None else password,
                                              "remember": remember})


def analyse_sample(c, sample="01_transposition"):
    job = c.post("/api/analyze", data={"sample_id": sample}).json()
    for _ in range(100):
        j = c.get(f"/api/jobs/{job['job_id']}").json()
        if j["state"] != "running":
            break
        time.sleep(0.05)
    assert j["state"] == "done", j
    return job["job_id"], j["session_id"]


# ------------------------------------------------------------------ registration

def test_register_creates_account_and_logs_in():
    c, mail = fresh(), email()
    r = register(c, mail.upper(), name="  Asha   Rao ")
    assert r.status_code == 201
    user = r.json()["user"]
    assert user["email"] == mail and user["full_name"] == "Asha Rao"
    assert user["onboarded"] is False and user["language"] == "en"
    assert "password" not in str(r.json()).lower()
    assert c.get("/api/auth/me").json()["user"]["id"] == user["id"]


def test_password_is_hashed_never_plain_text():
    c, mail = fresh(), email()
    register(c, mail)
    with db.connect() as con:
        stored = con.execute("SELECT password_hash FROM users WHERE email=?", (mail,)).fetchone()[0]
        tokens = [r[0] for r in con.execute("SELECT token_hash FROM auth_sessions").fetchall()]
    assert stored.startswith("$argon2id$") and PASSWORD not in stored
    assert c.cookies.get(auth.COOKIE) not in tokens           # only the token's hash is stored


def test_duplicate_email_is_rejected_case_insensitively():
    mail = email()
    assert register(fresh(), mail).status_code == 201
    r = register(fresh(), mail.upper())
    assert r.status_code == 409 and "already exists" in r.json()["detail"]


@pytest.mark.parametrize("kwargs, msg", [
    ({"mail": "not-an-email"}, "valid email"),
    ({"name": "A"}, "full name"),
    ({"password": "short1", "confirm": "short1"}, "at least 8"),
    ({"password": "onlyletters", "confirm": "onlyletters"}, "letter and one number"),
    ({"confirm": "Different99"}, "do not match"),
])
def test_registration_validation(kwargs, msg):
    r = register(fresh(), **kwargs)
    assert r.status_code == 422
    assert msg in r.json()["detail"]


def test_missing_field_gives_clear_message():
    r = fresh().post("/api/auth/register", json={"email": email()})
    assert r.status_code == 422 and r.json()["detail"].startswith("Please fill in")


# ------------------------------------------------------------------ login / logout

def test_login_success_and_wrong_password():
    mail = email()
    register(fresh(), mail)
    c = fresh()
    bad = c.post("/api/auth/login", json={"email": mail, "password": "Wrong12345"})
    assert bad.status_code == 401 and bad.json()["detail"] == "Incorrect email or password."
    unknown = c.post("/api/auth/login", json={"email": email(), "password": PASSWORD})
    assert unknown.status_code == 401 and unknown.json()["detail"] == "Incorrect email or password."
    ok = c.post("/api/auth/login", json={"email": mail.upper(), "password": PASSWORD})
    assert ok.status_code == 200 and ok.json()["user"]["email"] == mail
    assert c.get("/api/me/progress").status_code == 200


def test_remember_me_sets_persistent_cookie_only_when_asked():
    mail = email()
    register(fresh(), mail)
    short = fresh().post("/api/auth/login", json={"email": mail, "password": PASSWORD, "remember": False})
    long = fresh().post("/api/auth/login", json={"email": mail, "password": PASSWORD, "remember": True})
    assert "max-age" not in short.headers["set-cookie"].lower()
    assert "max-age=2592000" in long.headers["set-cookie"].lower()
    for r in (short, long):
        assert "httponly" in r.headers["set-cookie"].lower() and "samesite=lax" in r.headers["set-cookie"].lower()


def test_logout_revokes_the_session_server_side():
    c = fresh()
    register(c)
    token = c.cookies.get(auth.COOKIE)
    assert c.post("/api/auth/logout").status_code == 200
    assert c.get("/api/auth/me").status_code == 401
    replay = fresh()
    replay.cookies.set(auth.COOKIE, token)                    # a stolen copy of the old cookie
    assert replay.get("/api/auth/me").status_code == 401


def test_login_is_throttled_after_repeated_failures():
    mail = email()
    register(fresh(), mail)
    c = fresh()
    for _ in range(auth.MAX_FAILS):
        assert c.post("/api/auth/login", json={"email": mail, "password": "Nope12345"}).status_code == 401
    r = c.post("/api/auth/login", json={"email": mail, "password": PASSWORD})
    assert r.status_code == 429


def test_state_changing_requests_need_csrf_header():
    c = TestClient(main.app)                                   # no X-Requested-With
    r = c.post("/api/auth/register", json={"full_name": "Asha Rao", "email": email(),
                                           "password": PASSWORD, "confirm_password": PASSWORD})
    assert r.status_code == 403


# ------------------------------------------------------------------ unauthorised access

@pytest.mark.parametrize("method, path", [
    ("get", "/api/auth/me"), ("get", "/api/me"), ("get", "/api/me/progress"),
    ("patch", "/api/me"), ("post", "/api/analyze"), ("post", "/api/questions/rn-hcf-1/attempt"),
    ("get", "/api/curriculum"), ("get", "/api/curriculum/real-numbers"),
])
def test_protected_endpoints_require_login(method, path):
    c = fresh()
    kwargs = {"json": {"lines": ["HCF = 2"]}} if "attempt" in path else {"json": {}} if method == "patch" else {}
    if path == "/api/analyze":
        kwargs = {"data": {"sample_id": "01_transposition"}}
    assert getattr(c, method)(path, **kwargs).status_code == 401


def test_session_endpoints_require_login():
    owner = fresh()
    register(owner)
    job_id, sid = analyse_sample(owner)
    anon = fresh()
    for r in (anon.get(f"/api/sessions/{sid}"), anon.get(f"/api/sessions/{sid}/image"),
              anon.get(f"/api/sessions/{sid}/annotated"), anon.get(f"/api/jobs/{job_id}"),
              anon.post(f"/api/sessions/{sid}/answer", json={"answer": "2x = 10"})):
        assert r.status_code == 401


# ------------------------------------------------------------------ student data isolation

def test_two_students_have_completely_separate_data():
    a, b = fresh(), fresh()
    register(a, name="Student One")
    register(b, name="Student Two")
    job_id, sid = analyse_sample(a)
    a.post(f"/api/sessions/{sid}/answer", json={"answer": "2x = 15 - 5"})

    pa, pb = a.get("/api/me/progress").json(), b.get("/api/me/progress").json()
    assert pa["questions_attempted"] == 1 and pa["mistakes_corrected"] == 1
    assert pb["questions_attempted"] == 0 and pb["mistakes_found"] == 0 and pb["recent"] == []

    # B cannot read, modify, or even confirm the existence of A's session or job
    for r in (b.get(f"/api/sessions/{sid}"), b.get(f"/api/sessions/{sid}/image"),
              b.get(f"/api/sessions/{sid}/annotated"), b.get(f"/api/jobs/{job_id}"),
              b.post(f"/api/sessions/{sid}/answer", json={"answer": "x = 5"}),
              b.post(f"/api/sessions/{sid}/action", json={"action": "reveal"}),
              b.post(f"/api/sessions/{sid}/ask", json={"question": "why?"}),
              b.post(f"/api/sessions/{sid}/clarify", json={"steps": ["2x = 10"]}),
              b.post(f"/api/sessions/{sid}/language", json={"language": "hi"})):
        assert r.status_code == 404
    assert a.get(f"/api/sessions/{sid}").json()["language"] == "en"   # B's attempt changed nothing


def test_new_account_starts_with_genuinely_empty_progress():
    c = fresh()
    register(c)
    p = c.get("/api/me/progress").json()
    assert (p["questions_attempted"], p["mistakes_found"], p["mistakes_corrected"], p["concepts_mastered"],
            p["xp"], p["streak"]) == (0, 0, 0, 0, 0, 0)
    assert p["recent"] == [] and p["profile"] == [] and p["recommended"] is None
    assert not any(b["earned"] for b in p["badges"])


def test_demo_sandbox_is_isolated_from_accounts_and_other_evaluators():
    ev1, ev2, student = fresh(), fresh(), fresh()
    register(student)
    job = ev1.post("/api/demo/a/start", data={"language": "en"}).json()
    for _ in range(100):
        j = ev1.get(f"/api/jobs/{job['job_id']}").json()
        if j["state"] != "running":
            break
        time.sleep(0.05)
    sid = j["session_id"]
    assert ev1.get(f"/api/sessions/{sid}").status_code == 200
    assert ev2.get(f"/api/sessions/{sid}").status_code == 404
    assert student.get(f"/api/sessions/{sid}").status_code == 404
    assert student.get("/api/me/progress").json()["questions_attempted"] == 0


# ------------------------------------------------------------------ profile & password reset

def test_profile_language_and_onboarding():
    c = fresh()
    register(c)
    u = c.patch("/api/me", json={"language": "kn", "onboarded": True}).json()["user"]
    assert u["language"] == "kn" and u["onboarded"] is True
    assert c.patch("/api/me", json={"language": "fr"}).status_code == 422


def test_forgot_and_reset_password(monkeypatch):
    sent = {}
    monkeypatch.setattr(auth, "deliver_reset", lambda e, n, link: sent.update(email=e, link=link))
    mail = email()
    owner = fresh()
    register(owner, mail)

    unknown = fresh().post("/api/auth/forgot-password", json={"email": email()})
    known = fresh().post("/api/auth/forgot-password", json={"email": mail})
    assert unknown.json() == known.json()                     # no account enumeration
    token = sent["link"].split("token=")[1]

    bad = fresh().post("/api/auth/reset-password", json={"token": "x" * 40, "password": "NewPass123",
                                                         "confirm_password": "NewPass123"})
    assert bad.status_code == 400
    ok = fresh().post("/api/auth/reset-password", json={"token": token, "password": "NewPass123",
                                                        "confirm_password": "NewPass123"})
    assert ok.status_code == 200
    assert owner.get("/api/auth/me").status_code == 401       # existing logins were revoked
    again = fresh().post("/api/auth/reset-password", json={"token": token, "password": "Other1234",
                                                           "confirm_password": "Other1234"})
    assert again.status_code == 400                           # single use
    assert fresh().post("/api/auth/login", json={"email": mail, "password": PASSWORD}).status_code == 401
    assert fresh().post("/api/auth/login", json={"email": mail, "password": "NewPass123"}).status_code == 200


def test_migrations_are_recorded():
    with db.connect() as con:
        versions = [r[0] for r in con.execute("SELECT version FROM schema_migrations ORDER BY version").fetchall()]
    assert versions == [1, 2, 3, 4, 5, 6, 7]



def test_forgot_password_is_honest_when_email_is_not_configured(monkeypatch):
    monkeypatch.delenv("SMTP_HOST", raising=False)
    r = fresh().post("/api/auth/forgot-password", json={"email": "nobody-here@example.com"}).json()
    assert r["delivery"] == "server_log" and "no email will arrive" in r["message"]
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    r = fresh().post("/api/auth/forgot-password", json={"email": "nobody-here@example.com"}).json()
    assert r["delivery"] == "email"        # unknown address: same answer, nothing sent, no account leak
