const RAILWAY_API = "https://klenoboardinghouse-production.up.railway.app";
const params = new URLSearchParams(window.location.search);
const queryApi = params.get("api");
const savedApi = localStorage.getItem("kleno_api_base_url");

function localServerForHost(host) {
  const isLoopback = host === "localhost" || host === "127.0.0.1";
  const isPrivateIpv4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  const isTunnelHost = /\.(lhr\.life|localhost\.run|trycloudflare\.com|ngrok-free\.app|ngrok\.io|serveo\.net|serveousercontent\.com|loca\.lt|pinggy\.link|pinggy\.io|tunnl\.gg)$/i.test(host);
  if (!isLoopback && !isPrivateIpv4 && !isTunnelHost) return "";
  if (window.location.protocol === "https:") return `${window.location.origin}/_api`;
  return `http://${host}:8000`;
}

if (queryApi) localStorage.setItem("kleno_api_base_url", queryApi);
export const API_BASE = (queryApi || savedApi || localServerForHost(window.location.hostname) || RAILWAY_API).replace(/\/$/, "");
export const API_KEY = "d17809df9e6c4e33801af1c5ee9d11da";

export function userSession() {
  return {
    accessToken: localStorage.getItem("access_token") || "",
    refreshToken: localStorage.getItem("refresh_token") || "",
    userId: localStorage.getItem("user_id") || "",
    university: localStorage.getItem("user_university") || localStorage.getItem("university") || "",
    role: localStorage.getItem("role") || "",
  };
}

export function clearSession() {
  for (const key of ["access_token", "refresh_token", "user_id", "user_university", "university", "role", "device_token", "kleno_sub_snapshot"]) {
    localStorage.removeItem(key);
  }
}

export async function refreshSession() {
  const refreshToken = localStorage.getItem("refresh_token");
  if (!refreshToken) return false;
  const response = await fetch(`${API_BASE}/users/auth/refresh`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "x-api-key": API_KEY,
    },
    body: new URLSearchParams({ refresh_token: refreshToken }),
  });
  if (!response.ok) {
    clearSession();
    return false;
  }
  const data = await response.json();
  localStorage.setItem("access_token", data.access_token);
  if (data.refresh_token) localStorage.setItem("refresh_token", data.refresh_token);
  return true;
}

export async function apiFetch(path, options = {}, retry = true) {
  const headers = new Headers(options.headers || {});
  headers.set("x-api-key", API_KEY);
  const token = localStorage.getItem("access_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (localStorage.getItem("device_token")) headers.set("x-device-token", localStorage.getItem("device_token"));

  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (response.status === 401 && retry && await refreshSession()) {
    return apiFetch(path, options, false);
  }
  if (response.status === 401) {
    clearSession();
    if (!window.location.pathname.endsWith("login.html")) window.location.href = "/login.html";
  }
  return response;
}

export function mediaUrl(raw) {
  if (!raw) return "";
  const value = typeof raw === "object" ? (raw.url || raw.image || raw.src || "") : String(raw);
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/media/")) return `${API_BASE}${value}`;
  return `${API_BASE}/media/${value.replace(/^\/+/, "")}`;
}

export function resolveRouteUrl(rawUrl) {
  if (!rawUrl) return "";
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  return `${API_BASE}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

export function getCachedPosition(maxAgeMs = 600000) {
  try {
    let raw = null;
    try {
      raw = localStorage.getItem("kleno_last_gps");
    } catch (_) {
      /* Ignore localStorage read errors */
    }
    if (!raw) {
      try {
        raw = sessionStorage.getItem("kleno_last_gps");
      } catch (_) {
        /* Ignore sessionStorage read errors */
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.latitude === "number" &&
      typeof parsed?.longitude === "number" &&
      typeof parsed?.ts === "number" &&
      Date.now() - parsed.ts <= maxAgeMs
    ) {
      return { latitude: parsed.latitude, longitude: parsed.longitude };
    }
  } catch (_) {
    /* Ignore storage parse errors */
  }
  return null;
}

export function requestCurrentPosition(timeoutMs = 10000) {
  if (!navigator.geolocation) {
    return Promise.reject(new Error("Geolocation is not supported by this browser."));
  }
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const payload = JSON.stringify({
          latitude: coords.latitude,
          longitude: coords.longitude,
          ts: Date.now(),
        });
        try {
          localStorage.setItem("kleno_last_gps", payload);
        } catch (_) {
          /* Ignore localStorage write errors */
        }
        try {
          sessionStorage.setItem("kleno_last_gps", payload);
        } catch (_) {
          /* Ignore sessionStorage write errors */
        }
        resolve({ latitude: coords.latitude, longitude: coords.longitude });
      },
      (err) => {
        if (!window.isSecureContext && err && err.code === 1) {
          reject(new Error("Location access requires HTTPS (open over https:// or localhost)."));
        } else if (err && err.code === 1) {
          reject(new Error("Location permission denied."));
        } else if (err && err.code === 2) {
          reject(new Error("Location unavailable. Enable GPS/location services and try again."));
        } else if (err && err.code === 3) {
          reject(new Error("Location request timed out. Try again."));
        } else {
          reject(new Error((err && err.message) || "Could not get your current location."));
        }
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 }
    )
  );
}

export async function prewarmGpsCache() {
  if (getCachedPosition(600000)) return;
  try {
    if (navigator.permissions?.query) {
      const perm = await navigator.permissions.query({ name: "geolocation" });
      if (perm?.state === "granted") {
        await requestCurrentPosition(8000);
      }
    }
  } catch (_) {
    /* Ignore silent prewarm errors */
  }
}

export function openExternalLink(url) {
  if (!url) return;
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win || win.closed || typeof win.closed === "undefined") {
    window.location.assign(url);
  }
}

function parseAndroidMajorVersion(ua) {
  const match = ua.match(/Android\s+(\d+)/i);
  return match ? Number(match[1]) : null;
}

function isInAppWebView(ua) {
  return /;\s*wv\)|FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|Twitter|MicroMessenger/i.test(ua);
}

export function isLegacyYangoBrowser() {
  const ua = navigator.userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const androidMajor = isAndroid ? parseAndroidMajorVersion(ua) : null;
  return (isAndroid && androidMajor !== null && androidMajor < 10) || isInAppWebView(ua);
}

export function showYangoLiteFallbackBar(liteUrl) {
  if (!liteUrl) return;
  document.getElementById("yangoFallbackBar")?.remove();

  const bar = document.createElement("div");
  bar.id = "yangoFallbackBar";
  bar.className = "yango-fallback-bar";
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "Yango Lite fallback");
  bar.innerHTML = `
    <span class="yango-fallback-text">Yango didn't open?</span>
    <a class="yango-fallback-btn" href="${escapeHtml(liteUrl)}">Open Yango Lite</a>
    <button type="button" class="yango-fallback-close" aria-label="Dismiss">✕</button>
  `;
  document.body.appendChild(bar);

  const autoRemoveTimer = window.setTimeout(() => bar.remove(), 25000);
  bar.querySelector(".yango-fallback-close")?.addEventListener("click", () => {
    window.clearTimeout(autoRemoveTimer);
    bar.remove();
  });
}

export function openYangoDirections(data, pendingWindow = null) {
  if (!data) return;
  const appLink = data.app_link || data.browser_link || "";
  const liteLink = data.lite_link || "";
  const deepLink = data.deep_link || "";
  const ua = navigator.userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const androidMajor = isAndroid ? parseAndroidMajorVersion(ua) : null;
  const inAppWebView = isInAppWebView(ua);

  // Older Android (< 10) or social/system in-app WebViews: open Yango Lite directly.
  if ((isAndroid && androidMajor !== null && androidMajor < 10) || inAppWebView) {
    openExternalLink(liteLink || appLink || deepLink, pendingWindow);
    return;
  }

  if (!appLink) {
    openExternalLink(liteLink || deepLink, pendingWindow);
    return;
  }

  // Newer Android / iOS / Desktop: open https://yango.com/adj/yango?... first and listen for handover.
  openExternalLink(appLink, pendingWindow);

  if (!liteLink || liteLink === appLink) return;

  let handedOff = false;
  let completed = false;
  let fallbackTimer = null;

  function cleanup() {
    if (fallbackTimer) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", onHandOff);
    window.removeEventListener("blur", onHandOff);
  }

  function onHandOff() {
    handedOff = true;
    if (fallbackTimer) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function onVisibilityChange() {
    if (document.hidden) {
      onHandOff();
    } else if (handedOff && !completed) {
      completed = true;
      cleanup();
      showYangoLiteFallbackBar(liteLink);
    }
  }

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", onHandOff);
  window.addEventListener("blur", onHandOff);

  fallbackTimer = window.setTimeout(() => {
    if (completed) return;
    if (!handedOff && !document.hidden) {
      completed = true;
      cleanup();
      openExternalLink(liteLink, pendingWindow);
      showYangoLiteFallbackBar(liteLink);
    }
  }, 1800);
}
