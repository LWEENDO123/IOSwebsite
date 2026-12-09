import { apiFetch, isLegacyYangoBrowser, requestCurrentPosition, userSession } from "./api.js?v=20261204-1";

const params = new URLSearchParams(window.location.search);
const session = userSession();

const mode = (params.get("mode") || "home").trim();
const entityId = params.get("id") || "";
const university = params.get("university") || session.university || "";
const studentId = params.get("student_id") || session.userId || "";
const region = params.get("region") || "";
const listingName = params.get("name") || "";

const headerLabel = document.getElementById("redirectHeaderLabel");
const titleEl = document.getElementById("redirectTitle");
const statusEl = document.getElementById("redirectStatus");
const countdownBadge = document.getElementById("countdownBadge");
const spinnerEl = document.getElementById("redirectSpinner");
const stepGps = document.getElementById("stepGps");
const stepRoute = document.getElementById("stepRoute");
const stepLaunch = document.getElementById("stepLaunch");
const actionsEl = document.getElementById("redirectActions");
const openAppBtn = document.getElementById("openAppBtn");
const openLiteBtn = document.getElementById("openLiteBtn");
const generatedLinkPreview = document.getElementById("generatedLinkPreview");
const errorBox = document.getElementById("redirectError");
const errorText = document.getElementById("redirectErrorText");
const retryBtn = document.getElementById("retryRedirectBtn");
const backBtn = document.getElementById("backToKlenoBtn");

if (listingName && headerLabel) {
  headerLabel.textContent = `Ride to ${listingName}`;
}

function setStepState(el, state) {
  if (!el) return;
  el.classList.remove("active", "done");
  if (state) el.classList.add(state);
}

let elapsedTimer = null;

function stopTimers() {
  if (elapsedTimer) {
    window.clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
}

backBtn?.addEventListener("click", () => {
  stopTimers();
  if (window.history.length > 1) {
    window.history.back();
  } else {
    window.close();
    window.setTimeout(() => window.location.assign("/homepage.html"), 150);
  }
});

async function runRedirectFlow() {
  stopTimers();

  let stageLabel = "Getting your GPS location…";
  let elapsed = 0;

  if (spinnerEl) spinnerEl.classList.remove("paused");
  if (countdownBadge) countdownBadge.hidden = true;
  if (actionsEl) actionsEl.hidden = true;
  if (generatedLinkPreview) {
    generatedLinkPreview.hidden = true;
    generatedLinkPreview.href = "#";
    generatedLinkPreview.textContent = "";
  }
  if (errorBox) errorBox.hidden = true;

  titleEl.textContent = "Preparing Yango Route…";
  statusEl.textContent = `${stageLabel} (0s)`;
  setStepState(stepGps, "active");
  setStepState(stepRoute, "");
  setStepState(stepLaunch, "");

  elapsedTimer = window.setInterval(() => {
    elapsed += 1;
    statusEl.textContent = `${stageLabel} (${elapsed}s)`;
  }, 1000);

  try {
    if (!entityId || !university || !studentId) {
      throw new Error("Missing listing or user session details. Return to KLENO and try again.");
    }

    const position = await requestCurrentPosition(12000);
    setStepState(stepGps, "done");
    setStepState(stepRoute, "active");

    stageLabel = "Generating Yango route…";
    statusEl.textContent = `${stageLabel} (${elapsed}s)`;

    const query = new URLSearchParams({
      student_id: studentId,
      current_lat: String(position.latitude),
      current_lon: String(position.longitude),
    });

    let endpoint;
    if (mode === "home") {
      query.set("university", university);
      if (region) query.set("region", region);
      endpoint = `/home/yango/${encodeURIComponent(entityId)}?${query}`;
    } else {
      endpoint = `/${encodeURIComponent(mode)}/${encodeURIComponent(university)}/${encodeURIComponent(entityId)}/directions/yango?${query}`;
    }

    const response = await apiFetch(endpoint);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.detail || "Could not load Yango directions.");
    }

    const appLink = data.link || data.app_link || data.browser_link || "";
    const liteLink = data.lite_link || "";
    const deepLink = data.deep_link || "";

    if (!appLink && !liteLink && !deepLink) {
      throw new Error("No Yango route link was returned.");
    }

    stopTimers();
    if (spinnerEl) spinnerEl.classList.add("paused");
    setStepState(stepRoute, "done");
    setStepState(stepLaunch, "done");

    if (isLegacyYangoBrowser() && liteLink) {
      titleEl.textContent = "Opening Yango Lite…";
      statusEl.textContent = "Opening Yango Lite in your browser.";
      if (openAppBtn) openAppBtn.hidden = true;
      if (openLiteBtn) {
        openLiteBtn.href = liteLink;
        openLiteBtn.removeAttribute("target");
        openLiteBtn.removeAttribute("rel");
        openLiteBtn.hidden = false;
      }
      if (actionsEl) actionsEl.hidden = false;
      window.location.assign(liteLink);
      return;
    }

    titleEl.textContent = "Yango Route Ready";
    statusEl.textContent = "Tap Open in Yango App, or use Yango Lite in your browser.";

    if (openAppBtn) {
      openAppBtn.href = appLink || liteLink || deepLink;
      openAppBtn.removeAttribute("target");
      openAppBtn.removeAttribute("rel");
      openAppBtn.hidden = !(appLink || liteLink || deepLink);
    }

    if (openLiteBtn) {
      openLiteBtn.href = liteLink || "#";
      openLiteBtn.removeAttribute("target");
      openLiteBtn.removeAttribute("rel");
      openLiteBtn.hidden = !liteLink;
    }

    if (generatedLinkPreview && appLink) {
      generatedLinkPreview.href = appLink;
      generatedLinkPreview.removeAttribute("target");
      generatedLinkPreview.removeAttribute("rel");
      generatedLinkPreview.textContent = appLink;
      generatedLinkPreview.hidden = false;
    }

    if (actionsEl) actionsEl.hidden = false;
  } catch (error) {
    stopTimers();
    if (spinnerEl) spinnerEl.classList.add("paused");
    titleEl.textContent = "Could Not Prepare Route";
    statusEl.textContent = "Please check location permissions and try again.";
    if (errorBox && errorText) {
      errorText.textContent = error.message || "Could not open Yango directions.";
      errorBox.hidden = false;
    }
  }
}

retryBtn?.addEventListener("click", runRedirectFlow);
runRedirectFlow();
