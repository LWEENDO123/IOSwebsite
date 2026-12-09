import { API_BASE, API_KEY, apiFetch, userSession } from "./api.js?v=20261204-1";

const loginForm = document.getElementById("landlordLoginForm");
const signupForm = document.getElementById("landlordSignupForm");
const message = document.getElementById("message");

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

async function saveLandlordSessionAndRegister(data, fallbackFirstName) {
  const resolvedUni = data.university || "ALL";
  for (const [k, v] of Object.entries({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    role: data.role || "landlord",
    user_id: data.user_id,
    university: resolvedUni,
    user_university: resolvedUni,
  })) {
    if (v) localStorage.setItem(k, v);
  }
  localStorage.setItem("first_name", data.first_name || fallbackFirstName || "Landlord");
  localStorage.setItem(
    "device_token",
    data.device_token || `web-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  localStorage.setItem("introSeen", "true");
  localStorage.setItem("onboardingCompleted", "true");

  try {
    await apiFetch("/device/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        university: resolvedUni,
        user_id: data.user_id,
        role: data.role || "landlord",
        device_token: localStorage.getItem("device_token"),
        platform: "web",
      }),
    });
  } catch (_) {
    /* Device registration fallback */
  }
}

const existing = userSession();
if (existing.accessToken && existing.userId && existing.role) {
  window.location.replace("/homepage.html");
}

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value.trim();
    if (!email || !password) {
      showMessage("Enter your email and password.");
      return;
    }

    const btn = document.getElementById("loginBtn");
    btn.disabled = true;
    btn.textContent = "Logging in…";
    showMessage("Signing in to Landlord Portal…", "success");

    try {
      const response = await fetch(`${API_BASE}/users/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "x-api-key": API_KEY,
        },
        body: new URLSearchParams({ username: email, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || "Invalid landlord email or password.");
      }

      await saveLandlordSessionAndRegister(data, email.split("@")[0]);
      window.location.assign("/homepage.html");
    } catch (err) {
      showMessage(err.message || "Could not sign in.");
    } finally {
      btn.disabled = false;
      btn.textContent = "Login as Landlord";
    }
  });
}

if (signupForm) {
  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const first_name = document.getElementById("first_name").value.trim();
    const last_name = document.getElementById("last_name").value.trim();
    const phone_number = document.getElementById("phone_number").value.trim();
    const boarding_house = document.getElementById("boarding_house").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    const btn = document.getElementById("signupBtn");
    btn.disabled = true;
    btn.textContent = "Creating account…";
    showMessage("Creating landlord account & checking matching properties…", "success");

    try {
      const response = await fetch(`${API_BASE}/users/landlord_signup`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": API_KEY,
        },
        body: JSON.stringify({
          first_name,
          last_name,
          phone_number,
          boarding_house: boarding_house || null,
          email,
          password,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : Array.isArray(data.detail) && data.detail[0]?.msg
              ? data.detail[0].msg
              : "Could not create landlord account."
        );
      }

      await saveLandlordSessionAndRegister(data, first_name);
      const linked = Array.isArray(data.linked_boardinghouses) ? data.linked_boardinghouses : [];
      if (linked.length) {
        sessionStorage.setItem("kleno_linked_houses", JSON.stringify(linked));
      } else {
        sessionStorage.removeItem("kleno_linked_houses");
      }
      window.location.assign("/homepage.html");
    } catch (err) {
      showMessage(err.message || "Sign up failed.");
    } finally {
      btn.disabled = false;
      btn.textContent = "Create Landlord Account";
    }
  });
}
