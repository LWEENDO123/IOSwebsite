import { API_BASE, API_KEY, apiFetch, userSession } from "./api.js?v=20261204-1";

const loginForm = document.getElementById("loginForm");
const signupForm = document.getElementById("signupForm");
const message = document.getElementById("message");

const UNI_LABELS = {
  UNZAM: "University of Zambia student sign-up",
  CUZM: "Cavendish Main Campus student sign-up",
  CUZMED: "Cavendish Medical Campus student sign-up",
  CUZ: "Cavendish Main Campus student sign-up",
  UNILUSM: "UNILUS Main Campus student sign-up",
  UNILUS: "UNILUS Main Campus student sign-up",
  CHRESO: "Chreso University student sign-up",
};

async function hydrateCampusSelect() {
  const select = document.getElementById("university");
  if (!select) return;
  try {
    const res = await fetch(`${API_BASE}/campuses/`, { headers: { "x-api-key": API_KEY } });
    if (!res.ok) return;
    const body = await res.json().catch(() => ({}));
    const items = Array.isArray(body.data) ? body.data : [];
    const existingValues = new Set([...select.options].map((o) => o.value));
    const adminOption = [...select.options].find((o) => o.value === "ALL") || null;
    for (const c of items) {
      const code = String(c.code || "").trim().toUpperCase();
      if (!code || existingValues.has(code)) continue;
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = `${code} (${c.name || code})`;
      if (adminOption) {
        select.insertBefore(opt, adminOption);
      } else {
        select.appendChild(opt);
      }
      UNI_LABELS[code] = `${c.name || code} student sign-up`;
    }
    const saved = String(new URLSearchParams(window.location.search).get("university") || localStorage.getItem("selected_university") || "").trim().toUpperCase();
    if (saved && [...select.options].some((o) => o.value === saved)) {
      select.value = saved;
      const sub = document.getElementById("signupUniSubtitle");
      if (sub) sub.textContent = UNI_LABELS[saved] || `${saved} student sign-up`;
    }
  } catch (_) {
    /* Keep static options */
  }
}

hydrateCampusSelect();

const EYE_OPEN_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
const EYE_CLOSED_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;

document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = document.getElementById(btn.dataset.togglePassword);
    if (!target) return;
    const isHidden = target.type === "password";
    target.type = isHidden ? "text" : "password";
    btn.innerHTML = isHidden ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
    btn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
  });
});

function showMessage(text, type = "error") {
  if (!message) return;
  message.textContent = text;
  message.className = `form-message ${type === "success" ? "success" : ""}`;
}

const forgotBtn = document.getElementById("forgotPasswordBtn");
if (forgotBtn) {
  forgotBtn.addEventListener("click", () => {
    showMessage("Contact KLENO Student Support to reset your password.", "success");
  });
}

if (loginForm) {
  const session = userSession();
  if (session.accessToken && session.userId && session.role) {
    window.location.replace("/homepage.html");
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get("signup") === "success") {
    showMessage("Account created successfully. You can now login.", "success");
  }

  const savedUni = localStorage.getItem("selected_university");
  const uniSelect = document.getElementById("university");
  if (savedUni && uniSelect && [...uniSelect.options].some((o) => o.value === savedUni)) {
    uniSelect.value = savedUni;
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const emailEl = document.getElementById("email");
    const passwordEl = document.getElementById("password");
    const email = emailEl.value.trim();
    const password = passwordEl.value.trim();
    const university = uniSelect.value;
    const isAdmin = email.toLowerCase().startsWith("admin");

    if (!email) {
      showMessage("Enter your email");
      emailEl.focus();
      return;
    }
    if (!password) {
      showMessage("Enter your password");
      passwordEl.focus();
      return;
    }
    if (!isAdmin && (!university || university === "ALL")) {
      showMessage("Please select your university");
      uniSelect.focus();
      return;
    }

    const button = document.getElementById("loginBtn");
    button.disabled = true;
    button.textContent = "Logging in…";
    showMessage("Connecting securely…", "success");

    try {
      const endpoint = isAdmin
        ? "/users/admin_login"
        : `/users/login?university=${encodeURIComponent(university)}`;

      const response = await fetch(`${API_BASE}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "x-api-key": API_KEY,
        },
        body: new URLSearchParams({ username: email, password }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || "Login failed. Check your details and try again.");
      }

      const resolvedUni =
        data.role === "admin"
          ? "ALL"
          : data.role === "landlord"
            ? data.university || "ALL"
            : data.university || university;
      for (const [key, value] of Object.entries({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        role: data.role,
        user_id: data.user_id,
        university: resolvedUni,
        user_university: resolvedUni,
      })) {
        if (value) localStorage.setItem(key, value);
      }

      localStorage.setItem("first_name", data.first_name || email.split("@")[0]);
      localStorage.setItem(
        "device_token",
        data.device_token || `web-${Date.now()}-${Math.random().toString(36).slice(2)}`
      );
      localStorage.setItem("introSeen", "true");
      localStorage.setItem("onboardingCompleted", "true");

      if (!["student", "admin", "landlord", "student_union"].includes(data.role)) {
        showMessage(`Unknown role: ${data.role}`);
        return;
      }

      showMessage("Signed in. Opening KLENO…", "success");
      try {
        await apiFetch("/device/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            university: resolvedUni,
            user_id: data.user_id,
            role: data.role,
            device_token: localStorage.getItem("device_token"),
            platform: "web",
          }),
        });
      } catch (_) {
        /* Device registration is optional for browsing. */
      }

      window.location.assign("/homepage.html");
    } catch (error) {
      showMessage(error.message || "Connection error. Check your internet and try again.");
    } finally {
      button.disabled = false;
      button.textContent = "Login";
    }
  });
}

if (signupForm) {
  const params = new URLSearchParams(window.location.search);
  const rawPreselected = String(params.get("university") || localStorage.getItem("selected_university") || "").trim().toUpperCase();
  const preselectedUni =
    rawPreselected === "CUZ"
      ? "CUZM"
      : rawPreselected === "UNILUS"
        ? "UNILUSM"
        : rawPreselected === "UNZA" || rawPreselected === "UNZM"
          ? "UNZAM"
          : rawPreselected;
  const uniSelect = document.getElementById("university");
  const subtitle = document.getElementById("signupUniSubtitle");
  const termsCheck = document.getElementById("termsCheck");

  const updateSubtitle = (uni) => {
    if (!subtitle) return;
    subtitle.textContent = UNI_LABELS[uni] || (uni ? `${uni} student sign-up` : "Student sign-up");
  };

  if (preselectedUni && uniSelect && [...uniSelect.options].some((o) => o.value === preselectedUni)) {
    uniSelect.value = preselectedUni;
    updateSubtitle(preselectedUni);
  }
  uniSelect?.addEventListener("change", () => updateSubtitle(uniSelect.value));

  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(signupForm).entries());
    for (const key of Object.keys(body)) body[key] = String(body[key]).trim();

    if (!/^[A-Za-z ]{2,15}$/.test(body.first_name)) {
      return showMessage("First Name must be 2–15 letters only.");
    }
    if (!/^[A-Za-z ]{2,15}$/.test(body.last_name)) {
      return showMessage("Last Name must be 2–15 letters only.");
    }
    if (!/^[^@]+@[^@]+\.[^@]+$/.test(body.email)) {
      return showMessage("Enter a valid email address.");
    }
    if (body.password.length < 8 || body.password.length > 64) {
      return showMessage("Password must be 8–64 characters.");
    }
    if (!/^[0-9]{7,15}$/.test(body.phone_number)) {
      return showMessage("Phone Number must be 7–15 digits only.");
    }
    if (!body.university) {
      return showMessage("Please choose your university.");
    }
    if (termsCheck && !termsCheck.checked) {
      return showMessage("Please agree to the Terms of Service and Privacy Policy.");
    }

    const button = document.getElementById("signupBtn");
    button.disabled = true;
    button.textContent = "Creating account…";
    showMessage("Submitting your details…", "success");

    try {
      const response = await fetch(`${API_BASE}/users/student_signup`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": API_KEY,
        },
        body: JSON.stringify(body),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail;
        throw new Error(detail || "Signup failed. Check your information and try again.");
      }

      const resolvedUni = data.university || body.university;
      let deviceToken = `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      localStorage.setItem("introSeen", "true");
      localStorage.setItem("onboardingCompleted", "true");
      localStorage.setItem("selected_university", resolvedUni);
      localStorage.setItem("postSignupMissionPending", "true");

      for (const [key, value] of Object.entries({
        access_token: data.access_token,
        role: data.role || "student",
        user_id: data.user_id,
        university: resolvedUni,
        user_university: resolvedUni,
        first_name: body.first_name || body.email.split("@")[0],
        device_token: deviceToken,
      })) {
        if (value) localStorage.setItem(key, value);
      }

      // Silently exchange credentials for full login payload (including 7-day refresh_token)
      try {
        const loginRes = await fetch(`${API_BASE}/users/login?university=${encodeURIComponent(resolvedUni)}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "x-api-key": API_KEY,
          },
          body: new URLSearchParams({ username: body.email, password: body.password }),
        });
        const loginData = await loginRes.json().catch(() => ({}));
        if (loginRes.ok && loginData.access_token) {
          if (loginData.device_token) deviceToken = loginData.device_token;
          for (const [key, value] of Object.entries({
            access_token: loginData.access_token,
            refresh_token: loginData.refresh_token,
            role: loginData.role || data.role || "student",
            user_id: loginData.user_id || data.user_id,
            university: loginData.university || resolvedUni,
            user_university: loginData.university || resolvedUni,
            first_name: loginData.first_name || body.first_name || body.email.split("@")[0],
            device_token: deviceToken,
          })) {
            if (value) localStorage.setItem(key, value);
          }
        }
      } catch (_) {
        /* Fallback to signup access_token if silent login fails. */
      }

      const finalUserId = localStorage.getItem("user_id") || data.user_id;
      const finalRole = localStorage.getItem("role") || data.role || "student";
      const finalUni = localStorage.getItem("university") || resolvedUni;

      if (localStorage.getItem("access_token") && finalUserId) {
        try {
          await apiFetch("/device/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              university: finalUni,
              user_id: finalUserId,
              role: finalRole,
              device_token: deviceToken,
              platform: "web",
            }),
          });
        } catch (_) {
          /* Device registration is optional for browsing. */
        }
      }

      showMessage("Account created! Welcome to KLENO…", "success");
      window.setTimeout(() => window.location.assign("/mission.html"), 700);
    } catch (error) {
      showMessage(error.message || "Connection error. Check your internet and try again.");
    } finally {
      button.disabled = false;
      button.textContent = "Sign Up ✓";
    }
  });
}
