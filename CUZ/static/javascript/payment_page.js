// /static/javascript/payment_page.js
import { authorizedGet, authorizedPost } from "./tokenManager.js";
import { API_BASE, API_KEY } from "./api.js?v=20261204-1";

/*
  Payment page script
  - Handles 2-step Choose Your Plan -> Premium Checkout flow
  - Fetches authoritative K15 (first month) / K30 (renewal) quote via GET /payments/subscription/{university}/{student_id}
  - Loads stored phone via GET /payments/{student_id}/phone?university={university}
  - Supports Airtel Money (097/077), MTN MoMo (096/076), and Zamtel Kwacha (095/075)
  - Posts to POST /payments/collect/mobile-money and self-reconciles pending payments via GET /payments/status/{reference}
*/

const baseUrl = API_BASE;
const studentId = localStorage.getItem("user_id") || "";
const university = localStorage.getItem("user_university") || localStorage.getItem("university") || "";

const plansView = document.getElementById("plansView");
const checkoutView = document.getElementById("checkoutView");
const choosePremiumBtn = document.getElementById("choosePremiumBtn");
const checkoutBackBtn = document.getElementById("checkoutBackBtn");
const backHomeLink = document.getElementById("backHomeLink");
const pageTopTitle = document.getElementById("pageTopTitle");

const plansPromoBanner = document.getElementById("plansPromoBanner");
const activeSubBanner = document.getElementById("activeSubBanner");
const premiumOfferTag = document.getElementById("premiumOfferTag");
const premiumPriceAmount = document.getElementById("premiumPriceAmount");
const premiumPricePeriod = document.getElementById("premiumPricePeriod");
const premiumStrikePrice = document.getElementById("premiumStrikePrice");
const premiumSubnote = document.getElementById("premiumSubnote");
const premiumSavePill = document.getElementById("premiumSavePill");
const checkoutPromoChip = document.getElementById("checkoutPromoChip");
const checkoutPlanLine = document.getElementById("checkoutPlanLine");

const phoneInput = document.getElementById("phoneInput");
const operatorSelect = document.getElementById("operatorSelect");
const payBtn = document.getElementById("payBtn");
const checkStatusBtn = document.getElementById("checkStatusBtn");
const statusMessage = document.getElementById("statusMessage");
const storedPhoneContainer = document.getElementById("storedPhoneContainer");
const debugEl = document.getElementById("debug");

let storedPhoneNumber = null;
let useStoredNumber = true;
let activeQuote = {
  amount: 15,
  tier: "intro",
  intro_price_used: false,
  premium: false,
  premium_expires_at: null,
  days_remaining: 0,
};
let activePendingReference = null;
let autoPollTimer = null;

function showPlansStep() {
  if (plansView) plansView.hidden = false;
  if (checkoutView) checkoutView.hidden = true;
  if (checkoutBackBtn) checkoutBackBtn.hidden = true;
  if (backHomeLink) backHomeLink.hidden = false;
  if (pageTopTitle) pageTopTitle.textContent = "Choose Your Plan";
}

function showCheckoutStep() {
  if (plansView) plansView.hidden = true;
  if (checkoutView) checkoutView.hidden = false;
  if (checkoutBackBtn) checkoutBackBtn.hidden = false;
  if (backHomeLink) backHomeLink.hidden = true;
  if (pageTopTitle) pageTopTitle.textContent = "Premium Access";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

choosePremiumBtn?.addEventListener("click", showCheckoutStep);
checkoutBackBtn?.addEventListener("click", showPlansStep);

// Normalize phone to +260 format
function normalizePhone(phone) {
  if (!phone) return phone;
  const digits = String(phone).replace(/\D/g, "");
  if (digits.startsWith("260") && digits.length === 12) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 10) return `+260${digits.substring(1)}`;
  if (digits.length === 9) return `+260${digits}`;
  const s = String(phone).trim();
  if (s.startsWith("+")) return s;
  if (s.startsWith("260")) return `+${s}`;
  if (s.startsWith("0")) return `+260${s.substring(1)}`;
  return `+260${s}`;
}

// Detect Zambian mobile money operator (Airtel, MTN, Zamtel)
function detectOperator(msisdn) {
  if (!msisdn) return null;
  const digits = String(msisdn).replace(/\D/g, "");
  let local = "";
  if (digits.startsWith("260") && digits.length === 12) {
    local = digits.substring(3);
  } else if (digits.startsWith("0") && digits.length === 10) {
    local = digits.substring(1);
  } else if (digits.length === 9) {
    local = digits;
  } else {
    return null;
  }

  const prefix = `0${local.substring(0, 2)}`;
  const prefixMap = {
    "097": "airtel",
    "077": "airtel",
    "096": "mtn",
    "076": "mtn",
    "095": "zamtel",
    "075": "zamtel",
  };
  return prefixMap[prefix] || null;
}

function formatExpiryDate(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function payButtonIdleText() {
  const amt = Number(activeQuote?.amount ?? 15);
  const isRenewal = activeQuote?.tier === "renewal" || activeQuote?.intro_price_used;
  if (activeQuote?.premium) {
    return `🔒 Extend 30 Days — ZMW ${amt}`;
  }
  return isRenewal ? `🔒 Pay ZMW ${amt} • Monthly Renewal` : `🔒 Pay ZMW ${amt} • First Month`;
}

function applyQuoteToUI(quote) {
  activeQuote = { ...activeQuote, ...(quote || {}) };
  const amt = Number(activeQuote.amount ?? 15);
  const isRenewal = activeQuote.tier === "renewal" || Boolean(activeQuote.intro_price_used);

  if (premiumPriceAmount) premiumPriceAmount.textContent = `ZMW ${amt}`;
  if (premiumPricePeriod) premiumPricePeriod.textContent = isRenewal ? "/ month" : "/ first month";
  if (premiumStrikePrice) premiumStrikePrice.style.display = isRenewal ? "none" : "";
  if (premiumOfferTag) premiumOfferTag.textContent = isRenewal ? "Standard Monthly Plan" : "Special 50% cut";
  if (premiumSavePill) {
    premiumSavePill.textContent = isRenewal ? "30 DAYS FULL ACCESS" : "SAVE 50% NOW • Early bird trial";
  }
  if (premiumSubnote) {
    premiumSubnote.textContent = isRenewal
      ? "ZMW 30 for 30 days of Maps, Yango & Pinned access"
      : "50% off for first month, then ZMW 30/mo";
  }
  if (plansPromoBanner) {
    plansPromoBanner.textContent = isRenewal
      ? "MONTHLY ACCESS — ZMW 30 FOR 30 DAYS"
      : "SPECIAL INTRODUCTORY OFFER — 50% OFF FIRST MONTH";
  }

  if (choosePremiumBtn) {
    choosePremiumBtn.textContent = activeQuote.premium
      ? `Extend 30 Days — ZMW ${amt} →`
      : `Get Premium — ZMW ${amt} →`;
  }

  if (checkoutPromoChip) {
    checkoutPromoChip.textContent = isRenewal ? "STANDARD MONTHLY SUBSCRIPTION" : "50% OFF SPECIAL INTRODUCTORY OFFER";
  }
  if (checkoutPlanLine) {
    checkoutPlanLine.innerHTML = isRenewal
      ? `<strong>Premium Plan</strong> — <strong>ZMW ${amt}</strong> for 30 days of full access`
      : `<strong>Premium Plan</strong> — <strong>ZMW ${amt}</strong> for your first month (then ZMW 30/mo)`;
  }

  if (activeSubBanner) {
    if (activeQuote.premium) {
      const expText = formatExpiryDate(activeQuote.premium_expires_at);
      const daysText = activeQuote.days_remaining ? ` (${activeQuote.days_remaining} days remaining)` : "";
      activeSubBanner.style.display = "block";
      activeSubBanner.className = "message success";
      activeSubBanner.textContent = expText
        ? `✅ Your Premium is active until ${expText}${daysText}. Renewing now adds 30 more days.`
        : "✅ Your Premium subscription is currently active.";
    } else {
      activeSubBanner.style.display = "none";
      activeSubBanner.textContent = "";
    }
  }

  if (payBtn && !payBtn.disabled) {
    payBtn.textContent = payButtonIdleText();
  }
}

function setLoading(loading) {
  if (!payBtn) return;
  payBtn.disabled = loading;
  payBtn.textContent = loading ? "Processing…" : payButtonIdleText();
  if (loading) showMessage("", "info");
}

function showMessage(text, type = "info") {
  if (!statusMessage) return;
  statusMessage.className = "message";
  if (type === "success") statusMessage.classList.add("success");
  if (type === "error") statusMessage.classList.add("error");
  statusMessage.textContent = text;
}

function showDebug(title, status, body) {
  if (!debugEl) return;
  debugEl.style.display = "block";
  debugEl.textContent = `${title}\nStatus: ${status}\n\n${typeof body === "string" ? body : JSON.stringify(body, null, 2)}`;
}

function extractErrorDetail(body, fallback) {
  if (!body) return fallback;
  if (typeof body === "string") return body;
  if (typeof body.detail === "string") return body.detail;
  if (body.detail && typeof body.detail === "object") {
    return body.detail.message || body.detail.error || JSON.stringify(body.detail);
  }
  return body.message || fallback;
}

function setPendingReference(reference) {
  activePendingReference = reference || null;
  if (checkStatusBtn) {
    checkStatusBtn.hidden = !activePendingReference;
  }
}

function stopAutoPoll() {
  if (autoPollTimer) {
    clearTimeout(autoPollTimer);
    autoPollTimer = null;
  }
}

async function fetchJsonWithFallback(url, options = {}) {
  let res;
  try {
    res = options.method === "POST"
      ? await authorizedPost(url, options.body)
      : await authorizedGet(url);
  } catch (err) {
    console.warn("authorized request failed, falling back to fetch:", err);
    const token = localStorage.getItem("access_token") || "";
    res = await fetch(url, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY,
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  }
  const statusCode = res.status ?? res.statusCode ?? 0;
  let body;
  try { body = await res.json(); } catch (e) { body = await res.text().catch(() => String(e)); }
  return { statusCode, body };
}

async function loadSubscriptionQuote() {
  if (!studentId || !university) return;
  try {
    const url = `${baseUrl}/payments/subscription/${encodeURIComponent(university)}/${encodeURIComponent(studentId)}`;
    const { statusCode, body } = await fetchJsonWithFallback(url, { method: "GET" });
    if (statusCode === 200 && body && typeof body === "object") {
      applyQuoteToUI(body);
      if (body.pending_payment && body.pending_payment.reference) {
        setPendingReference(body.pending_payment.reference);
      }
    }
  } catch (err) {
    console.warn("Could not load subscription quote:", err);
  }
}

async function loadStoredPhone() {
  if (!studentId || !university) return;
  try {
    const url = `${baseUrl}/payments/${encodeURIComponent(studentId)}/phone?university=${encodeURIComponent(university)}`;
    const res = await authorizedGet(url);
    if (!res.ok) {
      storedPhoneNumber = null;
      renderStoredPhone();
      return;
    }
    const data = await res.json();
    storedPhoneNumber = data.phone_number || null;
    renderStoredPhone();
  } catch (err) {
    console.error("Error loading stored phone:", err);
    storedPhoneNumber = null;
    renderStoredPhone();
  }
}

function syncCustomFieldsState() {
  const customDisabled = useStoredNumber && Boolean(storedPhoneNumber);
  if (phoneInput) phoneInput.disabled = customDisabled;
  if (operatorSelect) operatorSelect.disabled = customDisabled;
}

function renderStoredPhone() {
  if (!storedPhoneContainer) return;
  storedPhoneContainer.innerHTML = "";
  if (storedPhoneNumber) {
    const detected = detectOperator(storedPhoneNumber) || "auto";

    const storedCard = document.createElement("label");
    storedCard.className = "phone-choice-card active";
    storedCard.innerHTML = `
      <span class="phone-choice-left">
        <input type="radio" name="phoneChoice" id="useStored" checked>
        <span>Use current number: <strong>${storedPhoneNumber}</strong></span>
      </span>
      <span class="operator-pill-airtel">${detected}</span>
    `;

    const otherCard = document.createElement("label");
    otherCard.className = "phone-choice-card";
    otherCard.style.marginTop = "8px";
    otherCard.innerHTML = `
      <span class="phone-choice-left">
        <input type="radio" name="phoneChoice" id="useOther">
        <span>Use another number</span>
      </span>
    `;

    const radioUse = storedCard.querySelector("#useStored");
    const radioOther = otherCard.querySelector("#useOther");

    radioUse.addEventListener("change", () => {
      useStoredNumber = true;
      storedCard.classList.add("active");
      otherCard.classList.remove("active");
      if (phoneInput) phoneInput.value = "";
      syncCustomFieldsState();
    });

    radioOther.addEventListener("change", () => {
      useStoredNumber = false;
      otherCard.classList.add("active");
      storedCard.classList.remove("active");
      syncCustomFieldsState();
      phoneInput?.focus();
    });

    storedPhoneContainer.appendChild(storedCard);
    storedPhoneContainer.appendChild(otherCard);

    useStoredNumber = true;
    syncCustomFieldsState();
  } else {
    const note = document.createElement("div");
    note.style.color = "#64748B";
    note.style.fontSize = "13px";
    note.style.marginBottom = "4px";
    note.textContent = "Enter your Airtel, MTN, or Zamtel mobile money number below.";
    storedPhoneContainer.appendChild(note);
    useStoredNumber = false;
    syncCustomFieldsState();
  }
}

async function checkPaymentStatus(reference, { autoContinue = false, attempt = 0 } = {}) {
  if (!reference) return;
  try {
    const url = `${baseUrl}/payments/status/${encodeURIComponent(reference)}`;
    const { statusCode, body } = await fetchJsonWithFallback(url, { method: "GET" });
    if (statusCode === 200 && body && typeof body === "object") {
      if (body.unlocked || body.payment_status === "SUCCESS") {
        stopAutoPoll();
        setPendingReference(null);
        const exp = formatExpiryDate(body.data?.premium_expires_at);
        showMessage(
          exp
            ? `✅ Payment confirmed! Your KLENO Premium access is active until ${exp}.`
            : "✅ Payment confirmed! Your KLENO Premium access is now active.",
          "success"
        );
        await loadSubscriptionQuote();
        return;
      }
      if (body.payment_status === "FAILED") {
        stopAutoPoll();
        setPendingReference(null);
        showMessage(`❌ ${body.message || "Payment failed or was declined."}`, "error");
        return;
      }
      showMessage(
        "⏳ Waiting for Mobile Money PIN approval on your phone…",
        "info"
      );
      if (autoContinue && attempt < 22) {
        autoPollTimer = setTimeout(
          () => checkPaymentStatus(reference, { autoContinue: true, attempt: attempt + 1 }),
          4000
        );
      }
    } else {
      showMessage(`❌ ${extractErrorDetail(body, "Could not check payment status.")}`, "error");
    }
  } catch (err) {
    console.warn("Status check error:", err);
  }
}

async function pay() {
  stopAutoPoll();
  setLoading(true);
  if (debugEl) { debugEl.style.display = "none"; debugEl.textContent = ""; }

  try {
    const chosen = useStoredNumber && storedPhoneNumber ? storedPhoneNumber : (phoneInput.value || "").trim();
    if (!chosen) {
      showMessage("Please provide a mobile money number.", "error");
      setLoading(false);
      return;
    }

    const normalized = normalizePhone(chosen);
    const operatorSelected = operatorSelect ? operatorSelect.value : "auto";
    const operator = operatorSelected === "auto" ? detectOperator(normalized) : operatorSelected;

    if (!operator) {
      showMessage("Could not detect network from that number. Please select Airtel, MTN, or Zamtel.", "error");
      setLoading(false);
      return;
    }

    if (!studentId) {
      showMessage("❌ Missing user session. Please login and try again.", "error");
      setLoading(false);
      return;
    }

    const payload = {
      student_id: studentId,
      university: university || "",
      operator: operator,
      bearer: "merchant",
      phone: normalized,
      country: "zm",
    };

    const endpoint = `${baseUrl}/payments/collect/mobile-money`;
    const { statusCode, body } = await fetchJsonWithFallback(endpoint, { method: "POST", body: payload });

    if (statusCode === 200 && body && typeof body === "object") {
      const ref = body.data?.reference;
      if (body.unlocked || body.payment_status === "SUCCESS") {
        setPendingReference(null);
        const exp = formatExpiryDate(body.data?.premium_expires_at);
        showMessage(
          exp
            ? `✅ Payment successful! Your KLENO Premium access is active until ${exp}.`
            : "✅ Payment successful! Your KLENO Premium access is now active.",
          "success"
        );
        await loadSubscriptionQuote();
      } else if (body.payment_status === "PENDING") {
        setPendingReference(ref);
        showMessage(
          "📲 Payment prompt sent to your phone. Enter your Mobile Money PIN — your access unlocks automatically once approved.",
          "info"
        );
        if (ref) {
          autoPollTimer = setTimeout(
            () => checkPaymentStatus(ref, { autoContinue: true, attempt: 1 }),
            4000
          );
        }
      } else {
        setPendingReference(null);
        showMessage(`❌ ${body.message || "Payment failed."}`, "error");
      }
      showDebug("Payment Response", statusCode, body);
    } else if (statusCode === 422) {
      showMessage("❌ Payment failed: invalid request data. Please confirm your phone number and try again.", "error");
      showDebug("Payment Failed (422) Validation details", statusCode, body);
    } else if (statusCode >= 400 && statusCode < 500) {
      showMessage(`❌ ${extractErrorDetail(body, `Payment failed (status ${statusCode}).`)}`, "error");
      showDebug("Payment Client Error", statusCode, body);
    } else if (statusCode >= 500) {
      showMessage("❌ Payment provider error. Please try again later.", "error");
      showDebug("Payment Error", statusCode, body);
    } else {
      showMessage(`❌ Payment failed (status ${statusCode}).`, "error");
      showDebug("Payment Response", statusCode, body);
    }
  } catch (err) {
    console.error("Payment exception:", err);
    showMessage(`❌ Internal error: ${err}`, "error");
    if (debugEl) showDebug("Exception", "exception", String(err));
  } finally {
    setLoading(false);
  }
}

if (payBtn) {
  payBtn.addEventListener("click", (e) => {
    e.preventDefault();
    pay();
  });
}

if (checkStatusBtn) {
  checkStatusBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    if (!activePendingReference) return;
    checkStatusBtn.disabled = true;
    try {
      await checkPaymentStatus(activePendingReference, { autoContinue: false });
    } finally {
      checkStatusBtn.disabled = false;
    }
  });
}

(async function init() {
  showPlansStep();
  if (operatorSelect) operatorSelect.value = "auto";
  await Promise.all([loadSubscriptionQuote(), loadStoredPhone()]);
  renderStoredPhone();
})();
