import { API_BASE, API_KEY } from "./api.js?v=20261204-1";

const signupForm = document.getElementById("signupForm");
const signupBtn = document.getElementById("signupBtn");
const messageEl = document.getElementById("message");

signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const body = {
    first_name: document.getElementById("first_name").value.trim(),
    last_name: document.getElementById("last_name").value.trim(),
    email: document.getElementById("email").value.trim(),
    password: document.getElementById("password").value.trim(),
    phone_number: document.getElementById("phone_number").value.trim(),
    university: document.getElementById("university").value.trim(),
  };

  // Reset message
  messageEl.textContent = "";
  messageEl.className = "message";

  // Show loading state
  signupBtn.disabled = true;
  signupBtn.innerHTML = `<span class="spinner"></span> Signing Up...`;

  try {
    const res = await fetch(`${API_BASE}/users/student_signup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY
      },
      body: JSON.stringify(body)
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      messageEl.textContent = "Signup successful! Redirecting to login...";
      messageEl.classList.add("success");

      // Redirect to login.html after short delay
      setTimeout(() => {
        window.location.href = "login.html";
      }, 1500);
    } else {
      let errorMsg = "Signup failed.";
      if (data.detail) {
        errorMsg = data.detail;
      } else if (data.message) {
        errorMsg = data.message;
      }
      messageEl.textContent = errorMsg;
      messageEl.classList.add("error");
    }
  } catch (err) {
    messageEl.textContent = "Network error: " + err.message;
    messageEl.classList.add("error");
  } finally {
    // Reset button state
    signupBtn.disabled = false;
    signupBtn.textContent = "Sign Up";
  }
});
