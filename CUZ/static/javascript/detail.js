import { apiFetch, escapeHtml, getCachedPosition, isLegacyYangoBrowser, mediaUrl, openExternalLink, requestCurrentPosition, resolveRouteUrl, userSession } from "./api.js?v=20261225-3";

const CAMPUS_NAMES = {
  UNZAM: "UNZA Main Campus",
  UNZA: "UNZA Main Campus",
  UNZM: "UNZA Main Campus",
  CUZM: "Cavendish Main Campus",
  CUZ: "Cavendish Main Campus",
  CUZMED: "Cavendish Medical Campus",
  UNILUSM: "UNILUS Main Campus",
  UNILUS: "UNILUS Main Campus",
  CHRESO: "Chreso University",
};

function resolveDetailCommute(data, uniCode) {
  if (!data || typeof data !== "object") return null;
  if (typeof data.walk_minutes === "number" || typeof data.distance_m === "number") {
    return {
      walk_minutes: data.walk_minutes,
      distance_m: data.distance_m,
      campus: data.campus || CAMPUS_NAMES[String(uniCode || "").toUpperCase()] || "University Main Campus",
    };
  }
  const commute = data.commute;
  if (!commute || typeof commute !== "object") return null;
  const upper = String(uniCode || "").toUpperCase();
  const candidates = upper === "UNZA" || upper === "UNZM"
    ? ["UNZAM", "UNZA"]
    : upper === "CUZ" || upper === "CUZM"
      ? ["CUZM", "CUZ"]
      : upper === "UNILUS" || upper === "UNILUSM"
        ? ["UNILUSM", "UNILUS"]
        : [upper];
  for (const key of candidates) {
    if (key && commute[key] && typeof commute[key] === "object") return commute[key];
  }
  const entries = Object.entries(commute).filter(([k, v]) => !k.startsWith("_") && v && typeof v === "object");
  if (!entries.length) return null;
  entries.sort((a, b) => (a[1].walk_minutes ?? 1e6) - (b[1].walk_minutes ?? 1e6));
  return entries[0][1];
}

function renderCommuteCard(data) {
  const card = document.getElementById("commuteCard");
  const primaryEl = document.getElementById("commutePrimary");
  const secondaryEl = document.getElementById("commuteSecondary");
  if (!card || !primaryEl || !secondaryEl) return;

  const commute = resolveDetailCommute(data, university);
  if (!commute || typeof commute.walk_minutes !== "number") {
    card.hidden = true;
    return;
  }

  const campusName = commute.campus || CAMPUS_NAMES[String(university || "").toUpperCase()] || "University Main Campus";
  primaryEl.textContent = `${commute.walk_minutes} min walk to ${campusName}`;

  if (typeof commute.distance_m === "number" && commute.distance_m > 0) {
    const dist =
      commute.distance_m < 1000
        ? `${Math.round(commute.distance_m / 50) * 50 || Math.round(commute.distance_m)}m`
        : `${(commute.distance_m / 1000).toFixed(1)} km`;
    secondaryEl.textContent = `${dist} from university main gate`;
  } else {
    secondaryEl.textContent = "";
  }

  card.hidden = false;
}

const session = userSession();
const params = new URLSearchParams(window.location.search);
const isDemo = params.get("demo") === "1";
const houseId = params.get("id");
const university = params.get("university") || session.university;
const studentId = params.get("student_id") || session.userId;

const DEMO_COORDS = {
  lat: -15.3976,
  lon: 28.3228,
  busLat: -15.3988,
  busLon: 28.3215,
};

const DEMO_BOARDING_HOUSE = {
  id: "demo-kleno-house",
  name: "KLENO Demo Boarding House",
  location: "Great East Road Area, Lusaka (Sample Demo Location)",
  walk_minutes: 10,
  distance_m: 800,
  campus: "Sample Campus Gate",
  rating: 4.9,
  reviews_count: 18,
  space_description:
    "Interactive demonstration listing (not in our database). Tap Google Maps, Yango Ride, Call Landlord, or Bus Stop to test how KLENO directs you straight to verified houses.",
  conditions:
    "Demo Mode: No real booking or payment happens here. Real KLENO listings unlock verified landlord numbers and exact gate directions.",
  singleroom: "available",
  price_1: "1,800",
  image_1: "/static/assets/images/demo_room_single.jpg?v=20261204-1",
  sharedroom_2: "available",
  price_2: "1,200",
  image_2: "/static/assets/images/demo_room_shared.jpg?v=20261204-1",
  sharedroom_3: "unavailable",
  price_3: "950",
  image_3: "/static/assets/images/demo_room_shared.jpg?v=20261204-1",
  sharedroom_4: "not supported",
  price_4: "0",
  amenities: ["Free Wi-Fi", "24/7 Security", "Backup Water Tank", "Solar Backup", "Shared Kitchen"],
  images: [
    "/static/assets/images/demo_house_exterior.jpg?v=20261204-1",
    "/static/assets/images/demo_room_single.jpg?v=20261204-1",
    "/static/assets/images/demo_room_shared.jpg?v=20261204-1",
  ],
};

function buildDemoGoogleUrl(destLat, destLon, origin = null) {
  if (origin && typeof origin.latitude === "number" && typeof origin.longitude === "number") {
    return `https://www.google.com/maps/dir/?api=1&origin=${origin.latitude},${origin.longitude}&destination=${destLat},${destLon}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLon}`;
}

function buildDemoYangoUrls(destLat, destLon, origin = null) {
  const hasOrigin = origin && typeof origin.latitude === "number" && typeof origin.longitude === "number";
  const appLink = hasOrigin
    ? `https://yango.com/adj/yango?start-lon=${origin.longitude}&start-lat=${origin.latitude}&end-lon=${destLon}&end-lat=${destLat}`
    : `https://yango.com/adj/yango?end-lon=${destLon}&end-lat=${destLat}`;
  const liteLink = hasOrigin
    ? `https://yango.com/en_int/order/?gfrom=${origin.latitude},${origin.longitude}&gto=${destLat},${destLon}&tariff=econom&lang=en`
    : `https://yango.com/en_int/order/?gto=${destLat},${destLon}&tariff=econom&lang=en`;
  return { appLink, liteLink };
}

const images = [];
let imageIndex = 0;
let house = null;
let isPinned = false;
let preloadedYango = null;
let yangoPrewarmPromise = null;
let pageLoaded = false;
let yangoPrewarmDone = false;

function toast(message) {
  const element = document.getElementById("toast");
  if (!element) return;
  element.textContent = message;
  element.classList.add("show");
  window.setTimeout(() => element.classList.remove("show"), 2800);
}

function addImage(value) {
  if (!value) return;
  const raw = typeof value === "object" ? (value.url || value.image || value.src) : value;
  const text = String(raw || "").trim();
  const url = text.startsWith("/static/") ? text : mediaUrl(text);
  if (url && !images.includes(url)) images.push(url);
}

function renderGallery() {
  const gallery = document.getElementById("gallery");
  const counter = document.getElementById("galleryCounter");
  const dots = document.getElementById("galleryDots");
  gallery.querySelector("img")?.remove();
  gallery.querySelector(".house-placeholder")?.remove();

  if (!images.length) {
    const placeholder = document.createElement("div");
    placeholder.className = "house-placeholder";
    placeholder.textContent = "⌂";
    gallery.prepend(placeholder);
    counter.hidden = true;
    if (dots) dots.hidden = true;
    return;
  }

  const image = document.createElement("img");
  image.src = images[imageIndex];
  image.alt = `${house?.name || "Boarding house"} photo ${imageIndex + 1}`;
  image.decoding = "async";
  image.onerror = () => {
    images.splice(imageIndex, 1);
    imageIndex = Math.max(0, imageIndex - 1);
    renderGallery();
  };
  gallery.prepend(image);

  counter.hidden = images.length <= 1;
  counter.textContent = `${imageIndex + 1} / ${images.length}`;
  if (dots) {
    dots.hidden = images.length <= 1;
    dots.innerHTML = images
      .slice(0, 8)
      .map((_, idx) => `<span class="gallery-dot ${idx === imageIndex ? "active" : ""}"></span>`)
      .join("");
  }
}

function statusClass(rawStatus) {
  const s = String(rawStatus || "not supported").trim().toLowerCase();
  if (s === "available") return "available";
  if (s === "unavailable") return "unavailable";
  return "unsupported";
}

function renderRooms(data) {
  const definitions = [
    ["Single Room", "singleroom", "price_1", "image_1"],
    ["2 Shared Room", "sharedroom_2", "price_2", "image_2"],
    ["3 Shared Room", "sharedroom_3", "price_3", "image_3"],
    ["4 Shared Room", "sharedroom_4", "price_4", "image_4"],
    ["5 Shared Room", "sharedroom_5", "price_5", "image_5"],
    ["6 Shared Room", "sharedroom_6", "price_6", "image_6"],
    ["12 Shared Room", "sharedroom_12", "price_12", "image_12"],
    ["Apartment", "apartment", "price_apartment", "image_apartment"],
  ];

  // Show the 4 core rooms (matching BoardingDetailPage.dart) plus any populated extra rooms
  const rooms = definitions.filter(([label, status, price, image], idx) => {
    if (idx < 4) return true;
    return Boolean(data[status] || data[price] || data[image]);
  });

  const grid = document.getElementById("roomGrid");
  grid.innerHTML = rooms
    .map(([label, statusKey, priceKey, imageKey]) => {
      const rawStatus = data[statusKey] || "not supported";
      const cls = statusClass(rawStatus);
      const rawPrice = String(data[priceKey] ?? "").trim();
      const priceText = rawPrice ? `ZMW ${rawPrice} / month` : "ZMW 0 / month";
      const rawRoomImg = String(data[imageKey] || "").trim();
      const roomImg = rawRoomImg.startsWith("/static/") ? rawRoomImg : mediaUrl(rawRoomImg);

      return `
        <article class="flutter-room-card">
          ${roomImg ? `<img src="${escapeHtml(roomImg)}" alt="${escapeHtml(label)}" loading="lazy" decoding="async" onerror="this.remove()">` : ""}
          <div class="room-status-banner ${cls}">${escapeHtml(String(rawStatus).toUpperCase())}</div>
          <div class="room-bottom-pill">
            <strong>${escapeHtml(label)}</strong>
            <span>${escapeHtml(priceText)}</span>
          </div>
        </article>
      `;
    })
    .join("");
}

function mapAmenityToIcon(amenity) {
  const key = String(amenity || "").trim().toLowerCase();
  if (key.includes("kitchen")) return "/static/assets/icons/kitchen.png";
  if (key.includes("fridge") || key.includes("refrigerator")) return "/static/assets/icons/fridge.png";
  if (key.includes("wifi") || key.includes("wi-fi") || key.includes("internet")) return "/static/assets/icons/wi-fi.png";
  if (key.includes("security")) return "/static/assets/icons/security-agent.png";
  if (key.includes("park")) return "/static/assets/icons/car-parking.png";
  if (key.includes("gym") || key.includes("dumbbell")) return "/static/assets/icons/dumbbell.png";
  if (key.includes("stove") || key.includes("gas")) return "/static/assets/icons/gas-stove.png";
  if (key.includes("geyser") || key.includes("hot water")) return "/static/assets/icons/geyser.png";
  if (key.includes("maid") || key.includes("clean")) return "/static/assets/icons/Maid.png";
  if (key.includes("solar")) return "/static/assets/icons/solar-energy.png";
  if (key.includes("tank") || key.includes("water")) return "/static/assets/icons/tank.png";
  if (key.includes("restuarant") || key.includes("restaurant") || key.includes("food")) return "/static/assets/icons/restuarant.png";
  if (key.includes("police") || key.includes("guard")) return "/static/assets/icons/policeman.png";
  return "/static/assets/icons/settings.png";
}

function renderAmenities(amenities) {
  const container = document.getElementById("amenities");
  const list = Array.isArray(amenities) ? amenities.filter(Boolean) : [];
  if (!list.length) {
    container.innerHTML = `<p style="color:#64748B;margin:0;font-size:13.5px;">No amenities listed.</p>`;
    return;
  }

  container.innerHTML = list
    .map((item) => {
      const iconPath = mapAmenityToIcon(item);
      return `
        <div class="amenity-chip">
          <img src="${iconPath}" alt="${escapeHtml(item)}" width="22" height="22" loading="lazy" decoding="async">
          <span>${escapeHtml(item)}</span>
        </div>
      `;
    })
    .join("");
}

async function renderDetail(data) {
  house = data;
  const houseName = data.name || "Boarding House";
  document.title = `${houseName} | KLENO`;
  document.getElementById("houseName").textContent = houseName.toUpperCase();
  document.getElementById("houseLocation").textContent = data.location
    ? `📍 ${data.location}`
    : "📍 Location not provided";

  const campusBadge = document.getElementById("campusBadge");
  if (campusBadge) campusBadge.hidden = false;
  const ratingEl = document.getElementById("detailRating");
  const ratingVal = data.rating || data.average_rating;
  const reviewCount = data.reviews_count || data.review_count;
  if (ratingEl && ratingVal) {
    ratingEl.innerHTML = `★ <strong>${escapeHtml(String(ratingVal))}</strong>${reviewCount ? ` (${escapeHtml(String(reviewCount))} reviews)` : ""} &bull;`;
    ratingEl.hidden = false;
  }
  const verifiedBadge = document.getElementById("verifiedBadge");
  if (verifiedBadge) verifiedBadge.hidden = false;
  renderCommuteCard(data);

  const desc = data.space_description || data.description || "";
  if (desc) {
    document.getElementById("descriptionCard").hidden = false;
    document.getElementById("houseDescription").textContent = desc;
  }

  const cond = data.conditions || "";
  if (cond) {
    document.getElementById("conditionsCard").hidden = false;
    document.getElementById("conditions").textContent = cond;
  }

  addImage(data.cover_image);
  for (const key of [
    "gallery",
    "images",
    "image_1",
    "image_2",
    "image_3",
    "image_4",
    "image_5",
    "image_6",
    "image_12",
    "image_apartment",
  ]) {
    const value = data[key];
    if (Array.isArray(value)) value.forEach(addImage);
    else addImage(value);
  }

  renderGallery();
  renderRooms(data);
  renderAmenities(data.amenities);
  if (!isDemo && detectRegionFromLocation(data?.location)) {
    await prewarmYangoLink(true).catch(() => {});
  }
  pageLoaded = true;
  syncYangoButtonState();
}

function detectRegionFromLocation(locationStr) {
  const lower = String(locationStr || "").toLowerCase();
  if (lower.includes("chongwe") || lower.includes("lusaka")) {
    return String(locationStr).split(",").pop().replace(/region/gi, "").trim();
  }
  return "";
}

function syncYangoButtonState() {
  const yangoEl = document.getElementById("yangoDirections");
  if (!yangoEl) return;

  if (isDemo && pageLoaded) {
    yangoEl.href = "#";
    yangoEl.target = "_blank";
    yangoEl.removeAttribute("rel");
    yangoEl.dataset.ready = "1";
    yangoEl.classList.remove("is-loading");
    yangoEl.removeAttribute("aria-disabled");
    yangoEl.title = "Try Yango Ride Demo";
    return;
  }

  if (pageLoaded && preloadedYango?.targetUrl) {
    yangoEl.href = preloadedYango.targetUrl;
    yangoEl.target = "_blank";
    yangoEl.removeAttribute("rel");
    yangoEl.dataset.ready = "1";
    yangoEl.classList.remove("is-loading");
    yangoEl.removeAttribute("aria-disabled");
    yangoEl.title = "Yango Directions";
  } else if (pageLoaded && yangoPrewarmDone) {
    yangoEl.href = "#";
    yangoEl.target = "_blank";
    yangoEl.removeAttribute("rel");
    yangoEl.dataset.ready = "0";
    yangoEl.classList.remove("is-loading");
    yangoEl.removeAttribute("aria-disabled");
    yangoEl.title = "Tap to enable location for Yango";
  } else {
    yangoEl.href = "#";
    yangoEl.target = "_blank";
    yangoEl.removeAttribute("rel");
    yangoEl.dataset.ready = "0";
    yangoEl.classList.add("is-loading");
    yangoEl.setAttribute("aria-disabled", "true");
    yangoEl.title = "Preparing Yango route…";
  }
}

async function fetchYangoRouteForCoords(coords) {
  if (!coords || typeof coords.latitude !== "number" || typeof coords.longitude !== "number") return;
  const query = new URLSearchParams({
    university,
    student_id: studentId,
    current_lat: String(coords.latitude),
    current_lon: String(coords.longitude),
    secure: "true",
  });
  const region = detectRegionFromLocation(house?.location);
  if (region) query.set("region", region);

  const response = await apiFetch(`/home/yango/${encodeURIComponent(houseId)}?${query}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return;

  const appLink = resolveRouteUrl(data.link || data.app_link || data.browser_link || "");
  const liteLink = resolveRouteUrl(data.lite_link || "");
  const targetUrl = isLegacyYangoBrowser() ? (liteLink || appLink) : (appLink || liteLink);
  if (!targetUrl) return;

  preloadedYango = { appLink, liteLink, targetUrl };
  syncYangoButtonState();
}

function prewarmYangoLink(force = false) {
  if (!houseId || !university || !studentId) {
    yangoPrewarmDone = true;
    syncYangoButtonState();
    return Promise.resolve();
  }
  if (yangoPrewarmPromise && !force) return yangoPrewarmPromise;

  yangoPrewarmDone = false;
  syncYangoButtonState();

  const run = (async () => {
    try {
      const cached = getCachedPosition(600000);
      if (cached) {
        await fetchYangoRouteForCoords(cached).catch(() => {});
      }

      if (navigator.permissions?.query) {
        const perm = await navigator.permissions.query({ name: "geolocation" });
        if (perm?.state === "granted") {
          const freshPos = await requestCurrentPosition(8000);
          await fetchYangoRouteForCoords(freshPos);
        }
      }
    } catch (_) {
      /* Keep cached or prompt on tap if silent geolocation prewarm fails */
    } finally {
      yangoPrewarmDone = true;
      syncYangoButtonState();
    }
  })();

  yangoPrewarmPromise = run;
  return run;
}

async function prepareYangoAfterLocationTap() {
  const yangoEl = document.getElementById("yangoDirections");
  if (yangoEl?.dataset.loading === "1") return;
  if (yangoEl) {
    yangoEl.dataset.loading = "1";
    yangoEl.classList.add("is-loading");
    yangoEl.setAttribute("aria-disabled", "true");
    yangoEl.title = "Preparing Yango route…";
  }

  toast("Getting your location for Yango…");
  try {
    const position = getCachedPosition(600000) || (await requestCurrentPosition());
    await fetchYangoRouteForCoords(position);
    if (!preloadedYango?.targetUrl) {
      throw new Error("No Yango link was returned.");
    }
    toast("Yango route ready — tap the Yango icon to open.");
  } catch (error) {
    toast(error.message || "Could not prepare Yango directions.");
  } finally {
    if (yangoEl) delete yangoEl.dataset.loading;
    syncYangoButtonState();
  }
}

async function openDirections(provider) {
  if (provider === "yango") {
    prepareYangoAfterLocationTap();
    return;
  }

  const button = document.getElementById("googleDirections");
  button.disabled = true;
  toast("Getting Google Maps route…");
  try {
    const position = await requestCurrentPosition();

    const query = new URLSearchParams({
      university,
      student_id: studentId,
      current_lat: String(position.latitude),
      current_lon: String(position.longitude),
    });
    const region = detectRegionFromLocation(house?.location);
    if (region) query.set("region", region);

    const response = await apiFetch(`/home/google/${encodeURIComponent(houseId)}?${query}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Directions could not be loaded.");

    const link = data.link;
    if (!link) throw new Error("No Google Maps link was returned.");
    openExternalLink(link);
  } catch (error) {
    toast(error.message || "Could not open directions.");
  } finally {
    button.disabled = false;
  }
}

function formatWaitDuration(seconds) {
  const totalMins = Math.max(1, Math.ceil(Math.max(0, Number(seconds || 0)) / 60));
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}

function syncContactQuotaSnapshot(payload, targetHouseId, unlockedNow = false) {
  if (!payload || typeof payload !== "object") return;
  try {
    const raw = localStorage.getItem("kleno_sub_snapshot");
    const cur = raw ? JSON.parse(raw) : {};
    const next = { ...cur };
    if (typeof payload.is_premium === "boolean") next.premium = payload.is_premium;
    if (typeof payload.free_contacts_used === "number") next.free_contacts_used = payload.free_contacts_used;
    if (typeof payload.free_contacts_limit === "number") next.free_contacts_limit = payload.free_contacts_limit;
    if (typeof payload.free_contacts_remaining === "number") next.free_contacts_remaining = payload.free_contacts_remaining;
    if (typeof payload.free_cooldown_active === "boolean") next.free_cooldown_active = payload.free_cooldown_active;
    if (typeof payload.retry_after_seconds === "number") next.free_cooldown_seconds = payload.retry_after_seconds;
    if (Object.prototype.hasOwnProperty.call(payload, "next_free_unlock_at")) {
      next.next_free_unlock_at = payload.next_free_unlock_at || null;
    }
    if (typeof payload.premium_contacts_used === "number") next.premium_contacts_used = payload.premium_contacts_used;
    if (typeof payload.premium_contacts_limit === "number") next.premium_contacts_limit = payload.premium_contacts_limit;
    if (unlockedNow && targetHouseId) {
      const hid = String(targetHouseId);
      if (payload.is_premium) {
        const list = Array.isArray(next.premium_contact_houses) ? next.premium_contact_houses.map(String) : [];
        if (!list.includes(hid)) list.push(hid);
        next.premium_contact_houses = list;
        next.premium_contacts_remaining = Math.max(0, (next.premium_contacts_limit || 15) - (next.premium_contacts_used || list.length));
      } else {
        const list = Array.isArray(next.free_contact_houses) ? next.free_contact_houses.map(String) : [];
        if (!list.includes(hid)) list.push(hid);
        next.free_contact_houses = list;
      }
    }
    localStorage.setItem("kleno_sub_snapshot", JSON.stringify(next));
  } catch (_) {
    /* ignore storage sync failure */
  }
}

const PENDING_SCOUT_KEY = "kleno_pending_scout_call";

async function submitScoutAvailabilityReport(statusVal, buttonsContainer, statusMsgEl) {
  if (!houseId || isDemo) return;
  const buttons = buttonsContainer ? Array.from(buttonsContainer.querySelectorAll("[data-scout-status]")) : [];
  buttons.forEach((b) => { b.disabled = true; });
  try {
    const res = await apiFetch(`/home/boardinghouse/${encodeURIComponent(houseId)}/availability-report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        university,
        student_id: studentId,
        status: statusVal,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.detail || "Could not send availability report.");
    try { sessionStorage.removeItem(PENDING_SCOUT_KEY); } catch (_) {}
    buttons.forEach((b) => {
      b.classList.toggle("selected", b.dataset.scoutStatus === statusVal);
    });
    if (statusMsgEl) {
      statusMsgEl.textContent = body.message || "Thank you! Your update has been sent to KLENO admin.";
      statusMsgEl.classList.add("saved");
    }
    toast(body.message || "Availability feedback recorded.");
  } catch (err) {
    toast(err.message || "Could not save feedback.");
    buttons.forEach((b) => { b.disabled = false; });
  }
}

function openContactLandlordModal(phone, data) {
  document.getElementById("contactLandlordModal")?.remove();
  const cleanTel = String(phone).replace(/\s+/g, "");
  let subNote = "";
  if (data.is_premium === false && typeof data.free_contacts_used === "number") {
    const limit = data.free_contacts_limit || 3;
    const rem = typeof data.free_contacts_remaining === "number"
      ? data.free_contacts_remaining
      : Math.max(0, limit - data.free_contacts_used);
    if (data.already_unlocked) {
      subNote = `Already unlocked (${data.free_contacts_used}/${limit} used). Re-calling this house is free.`;
    } else if (rem > 0) {
      subNote = `Free trial unlock (${data.free_contacts_used}/${limit} used · ${rem} left). Next free call in 24h.`;
    } else {
      subNote = `Free trial unlock (${data.free_contacts_used}/${limit} used). Upgrade to K15 for more houses.`;
    }
  }

  const modal = document.createElement("div");
  modal.id = "contactLandlordModal";
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3>Contact Landlord</h3>
        <button type="button" class="icon-button" id="closeContactModal" aria-label="Close">✕</button>
      </div>
      <div class="contact-phone-box">
        <div class="contact-phone-label">Landlord Number</div>
        <div class="contact-phone-value">${escapeHtml(phone)}</div>
        ${subNote ? `<div class="contact-phone-sub">${escapeHtml(subNote)}</div>` : ""}
      </div>
      <div class="kleno-dialer-tip">
        Tell the landlord you got the number from <strong>KLENO</strong>.
      </div>
      <div style="display:grid;gap:10px;">
        <a class="primary-button"
           id="launchDialerBtn"
           style="display:grid;place-items:center;text-decoration:none;background:#10B981;border-color:#059669;"
           href="tel:${escapeHtml(cleanTel)}">Call ${escapeHtml(phone)}</a>
        ${
          data.is_premium === false
            ? `<button type="button" class="text-button" id="upgradeFromContactModal">Need more calls? Upgrade (ZMW 15)</button>`
            : ""
        }
      </div>
      <div class="scout-report-box" id="scoutReportBox">
        <div class="scout-report-title">After calling — did they have space?</div>
        <div class="scout-report-actions" id="scoutReportActions">
          <button type="button" class="scout-pill-btn avail" data-scout-status="available">✓ Available</button>
          <button type="button" class="scout-pill-btn full" data-scout-status="full">✕ It's Full</button>
          <button type="button" class="scout-pill-btn muted" data-scout-status="no_answer">◔ No Answer</button>
        </div>
        <div class="scout-report-status" id="scoutReportStatus">Your report alerts KLENO admin to verify with the landlord.</div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  modal.querySelector("#closeContactModal").addEventListener("click", () => modal.remove());
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.remove();
  });
  modal.querySelector("#upgradeFromContactModal")?.addEventListener("click", () => {
    modal.remove();
    window.location.assign("/payment_page.html");
  });
  modal.querySelector("#launchDialerBtn")?.addEventListener("click", () => {
    try {
      sessionStorage.setItem(PENDING_SCOUT_KEY, JSON.stringify({ houseId, phone, ts: Date.now() }));
    } catch (_) {}
  });

  const actionsEl = modal.querySelector("#scoutReportActions");
  const statusEl = modal.querySelector("#scoutReportStatus");
  modal.querySelectorAll("[data-scout-status]").forEach((btn) => {
    btn.addEventListener("click", () => submitScoutAvailabilityReport(btn.dataset.scoutStatus, actionsEl, statusEl));
  });
}

function openPostCallScoutFollowup(phone) {
  if (document.getElementById("contactLandlordModal") || document.getElementById("scoutFollowupModal")) return;
  const modal = document.createElement("div");
  modal.id = "scoutFollowupModal";
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3>Quick Call Check</h3>
        <button type="button" class="icon-button" id="closeScoutFollowup" aria-label="Close">✕</button>
      </div>
      <p style="margin:0 0 12px;font-size:14px;color:#374151;line-height:1.5;">
        How did your call to <strong>${escapeHtml(phone || "the landlord")}</strong> go? Let other students know if rooms are still available.
      </p>
      <div class="scout-report-actions" id="scoutFollowupActions">
        <button type="button" class="scout-pill-btn avail" data-scout-status="available">✓ Available</button>
        <button type="button" class="scout-pill-btn full" data-scout-status="full">✕ It's Full</button>
        <button type="button" class="scout-pill-btn muted" data-scout-status="no_answer">◔ No Answer</button>
      </div>
      <div class="scout-report-status" id="scoutFollowupStatus" style="margin-top:10px;">Reports go to KLENO admin to confirm with the landlord.</div>
      <div style="margin-top:12px;text-align:right;">
        <button type="button" class="text-button" id="skipScoutFollowup">Skip</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => {
    try { sessionStorage.removeItem(PENDING_SCOUT_KEY); } catch (_) {}
    modal.remove();
  };
  modal.querySelector("#closeScoutFollowup").addEventListener("click", close);
  modal.querySelector("#skipScoutFollowup").addEventListener("click", close);
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });

  const actionsEl = modal.querySelector("#scoutFollowupActions");
  const statusEl = modal.querySelector("#scoutFollowupStatus");
  modal.querySelectorAll("[data-scout-status]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await submitScoutAvailabilityReport(btn.dataset.scoutStatus, actionsEl, statusEl);
      window.setTimeout(close, 900);
    });
  });
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || isDemo) return;
  try {
    const raw = sessionStorage.getItem(PENDING_SCOUT_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.houseId !== houseId) return;
    if (Date.now() - Number(parsed.ts || 0) > 15 * 60 * 1000) {
      sessionStorage.removeItem(PENDING_SCOUT_KEY);
      return;
    }
    sessionStorage.removeItem(PENDING_SCOUT_KEY);
    if (document.getElementById("contactLandlordModal")) {
      document.getElementById("scoutReportBox")?.classList.add("pulse");
      return;
    }
    openPostCallScoutFollowup(parsed.phone || "");
  } catch (_) {}
});

async function callLandlord() {
  const button = document.getElementById("callLandlord");
  button.disabled = true;
  try {
    const query = new URLSearchParams({ university, student_id: studentId });
    const response = await apiFetch(`/home/boardinghouse/${encodeURIComponent(houseId)}/landlord-phone?${query}`);
    const data = await response.json().catch(() => ({}));

    if (response.status === 403 || data.upgrade_required) {
      syncContactQuotaSnapshot(data, houseId, false);
      const isCooldown = data.reason === "daily_cooldown" || data.reason === "device_daily_cooldown";
      const waitStr = formatWaitDuration(data.retry_after_seconds);
      const modalTitle = isCooldown ? "Daily Free Call Used" : "Unlock More Landlords";
      const fallbackMsg = isCooldown
        ? `Next free call unlocks in ${waitStr}. Upgrade to KLENO Premium (ZMW 15 first month) to unlock right now.`
        : "Free contact limit reached (3/3 used). Upgrade to KLENO Premium (ZMW 15 first month) to call more landlords and unlock Google Maps & Yango.";
      showLinksModal(
        modalTitle,
        data.message || data.detail || fallbackMsg,
        [{ label: isCooldown ? "Unlock Now — ZMW 15 →" : "Upgrade to Premium — ZMW 15 →", href: "/payment_page.html", external: false }],
        { label: "Try Live Yango & Maps Demo", onClick: () => window.location.assign("/detail.html?demo=1&guide=1") }
      );
      return;
    }

    if (!response.ok) {
      toast(data.message || data.detail || "Could not retrieve landlord contact.");
      return;
    }

    const phone = data.phone_number;
    if (phone) {
      syncContactQuotaSnapshot(data, houseId, true);
      openContactLandlordModal(phone, data);
    } else if (data.message) {
      toast(data.message);
    } else {
      toast("Landlord phone number is not available.");
    }
  } catch (error) {
    toast(error.message || "Could not retrieve landlord contact.");
  } finally {
    button.disabled = false;
  }
}

async function openBusStopDirections() {
  const button = document.getElementById("busDirections");
  button.disabled = true;
  try {
    const position = await requestCurrentPosition();

    const query = new URLSearchParams({
      university,
      student_id: studentId,
      current_lat: String(position.latitude),
      current_lon: String(position.longitude),
    });
    const response = await apiFetch(`/home/directions/busstop/${encodeURIComponent(houseId)}?${query}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Bus stop directions unavailable.");

    if (data.message) {
      toast(data.message);
      return;
    }

    if (data.instructions) {
      toast(data.instructions);
    }
    if (data.bus_stop_link) {
      openExternalLink(data.bus_stop_link);
    }
  } catch (error) {
    toast(error.message || "Bus stop directions unavailable.");
  } finally {
    button.disabled = false;
  }
}

function showLinksModal(title, text, links, extraAction = null) {
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="icon-button" id="closeContactModal" aria-label="Close">✕</button>
      </div>
      <p style="margin:0 0 16px;font-size:14px;color:#374151;line-height:1.5;">${escapeHtml(text)}</p>
      <div style="display:grid;gap:10px;">
        ${links
          .map(
            (item) => `
          <a class="primary-button"
             style="display:grid;place-items:center;text-decoration:none;${item.secondary ? "background:#FFFFFF;color:#1989B2;border:1px solid #66D4FF;box-shadow:none;" : ""}"
             href="${escapeHtml(item.href)}"
             ${item.external ? 'target="_blank" rel="noopener noreferrer"' : ""}>${escapeHtml(item.label)}</a>`
          )
          .join("")}
        ${extraAction ? `<button type="button" class="text-button" id="extraModalAction">${escapeHtml(extraAction.label)}</button>` : ""}
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector("#closeContactModal").addEventListener("click", () => modal.remove());
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.remove();
  });
  if (extraAction) {
    modal.querySelector("#extraModalAction").addEventListener("click", () => {
      modal.remove();
      extraAction.onClick();
    });
  }
}

function setSaveHeartVisual(pinned) {
  const btn = document.getElementById("saveHouseTop");
  if (!btn) return;
  btn.innerHTML = pinned
    ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>'
    : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
  btn.style.color = pinned ? "#E11D48" : "#0F172A";
}

function openDemoGoogleModal() {
  const origin = getCachedPosition(600000);
  const url = buildDemoGoogleUrl(DEMO_COORDS.lat, DEMO_COORDS.lon, origin);
  showLinksModal(
    "Google Maps Live Demo",
    "This is a demonstration boarding house (not a real listing in our database). Opening Google Maps will route you to a sample Lusaka location so you can see how KLENO guides you to real gates.",
    [{ label: "Open Google Maps Demo →", href: url, external: true }],
    { label: "Explore Real Listings", onClick: () => window.location.assign("/homepage.html") }
  );
}

function openDemoYangoModal() {
  const origin = getCachedPosition(600000);
  const { appLink, liteLink } = buildDemoYangoUrls(DEMO_COORDS.lat, DEMO_COORDS.lon, origin);
  showLinksModal(
    "Yango Ride Live Demo",
    "This is NOT a real boarding house — it is a live demo using a sample Lusaka destination so you can verify how KLENO pre-fills your Yango ride. Do not confirm the ride unless you actually want to travel there.",
    [
      { label: "Open Yango App Demo →", href: appLink, external: true },
      { label: "Open Yango Web (Lite) →", href: liteLink, external: true, secondary: true },
    ],
    { label: "Unlock Real Houses (K15 First Month)", onClick: () => window.location.assign("/payment_page.html") }
  );
}

function openDemoCallModal() {
  showLinksModal(
    "Call Landlord (Demo)",
    "Demo Mode: This is a sample listing, not a real landlord. On real KLENO boarding houses, tapping Call reveals the verified landlord's phone number directly with zero agents.",
    [{ label: "Browse Real Listings →", href: "/homepage.html", external: false }]
  );
}

function openDemoBusStopModal() {
  const origin = getCachedPosition(600000);
  const url = buildDemoGoogleUrl(DEMO_COORDS.busLat, DEMO_COORDS.busLon, origin);
  showLinksModal(
    "Nearest Bus Stop (Demo)",
    "Demo Route: Sample nearest bus stop along Great East Road (not a real listing). Tap below to preview how KLENO routes you to the closest public transport stop.",
    [{ label: "Open Sample Bus Stop in Maps →", href: url, external: true }],
    { label: "Explore Real Listings", onClick: () => window.location.assign("/homepage.html") }
  );
}

async function togglePin() {
  if (isDemo) {
    isPinned = !isPinned;
    setSaveHeartVisual(isPinned);
    toast("Demo Mode: On real listings, this saves the house to your Pinned list.");
    return;
  }

  const deviceToken =
    localStorage.getItem("device_token") || `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  localStorage.setItem("device_token", deviceToken);
  const method = isPinned ? "DELETE" : "POST";
  const query = new URLSearchParams({ student_id: studentId, device_token: deviceToken });
  const btn = document.getElementById("saveHouseTop");
  btn.disabled = true;
  try {
    const response = await apiFetch(
      `/pinned/${encodeURIComponent(university)}/${encodeURIComponent(houseId)}?${query}`,
      { method }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Could not update pinned house.");
    isPinned = !isPinned;
    setSaveHeartVisual(isPinned);
    toast(isPinned ? "Boarding house pinned." : "Removed from pinned houses.");
  } catch (error) {
    toast(error.message || "Could not update pinned house.");
  } finally {
    btn.disabled = false;
  }
}

/* =========================================================
   INTERACTIVE QUICK ACTIONS SPOTLIGHT GUIDE
========================================================= */
const GUIDE_STEPS = [
  {
    target: "google",
    pill: "1 OF 4 · GOOGLE MAPS",
    title: "Google Maps",
    copy: "Opens Google Maps pinned to the gate so you can follow turn-by-turn directions.",
  },
  {
    target: "yango",
    pill: "2 OF 4 · YANGO RIDE",
    title: "Yango Ride",
    copy: "Opens Yango with this boarding house already set as your drop-off destination.",
  },
  {
    target: "call",
    pill: "3 OF 4 · CALL LANDLORD",
    title: "Call Landlord",
    copy: "Shows the verified landlord's number directly so you book with zero agents.",
  },
  {
    target: "bus",
    pill: "4 OF 4 · BUS STOP",
    title: "Nearest Bus Stop",
    copy: "Shows the closest bus stop and walking route to reach the house by bus.",
  },
];

let guideStepIndex = 0;
let guideOpen = false;
let guidePositionRaf = 0;
let guidePositionTimer = 0;
let guideListenersBound = false;

function positionDetailGuideCard() {
  const card = document.getElementById("spotlightCard");
  const fabStack = document.getElementById("detailFabStack");
  if (!card || !guideOpen) return;

  const pad = 12;
  const gap = 14;
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const cardHeight = card.offsetHeight || 130;

  let top = Math.max(64, vh - cardHeight - 20);
  if (fabStack) {
    const fabRect = fabStack.getBoundingClientRect();
    top = Math.max(64, Math.min(fabRect.top - cardHeight - gap, vh - cardHeight - pad));
  }

  card.style.top = `${Math.round(top)}px`;
}

function scheduleDetailGuideReposition() {
  if (!guideOpen) return;
  if (guidePositionRaf) window.cancelAnimationFrame(guidePositionRaf);
  guidePositionRaf = window.requestAnimationFrame(() => {
    guidePositionRaf = 0;
    positionDetailGuideCard();
  });
}

function renderSpotlightStep() {
  const step = GUIDE_STEPS[guideStepIndex];
  const fabStack = document.getElementById("detailFabStack");
  const stepPill = document.getElementById("spotlightStepPill");
  const titleEl = document.getElementById("spotlightTitle");
  const copyEl = document.getElementById("spotlightCopy");
  const previewEl = document.getElementById("spotlightPreviewBadge");
  const dotsEl = document.getElementById("spotlightDots");
  const backBtn = document.getElementById("spotlightBackBtn");
  const nextBtn = document.getElementById("spotlightNextBtn");

  if (!step || !fabStack) return;

  if (guidePositionTimer) {
    window.clearTimeout(guidePositionTimer);
    guidePositionTimer = 0;
  }

  stepPill.textContent = step.pill;
  titleEl.textContent = step.title;
  copyEl.textContent = step.copy;

  if (isDemo) {
    previewEl.innerHTML = `<div class="demo-guide-hint">Tap the glowing button after the guide to test it live (sample location).</div>`;
    previewEl.hidden = false;
  } else {
    previewEl.innerHTML = "";
    previewEl.hidden = true;
  }

  dotsEl.innerHTML = GUIDE_STEPS.map(
    (_, idx) => `<span class="spotlight-dot ${idx === guideStepIndex ? "active" : ""}"></span>`
  ).join("");

  backBtn.hidden = guideStepIndex === 0;
  nextBtn.textContent = guideStepIndex === GUIDE_STEPS.length - 1 ? "Got it!" : "Next →";

  fabStack.dataset.guideTarget = step.target;
  fabStack.querySelectorAll(".fab-item").forEach((item) => {
    const key = item.dataset.guideFab;
    const isFocused = step.target === "all" || step.target === key;
    item.classList.toggle("guide-focused", isFocused);
    item.classList.toggle("guide-dimmed", !isFocused);
  });

  scheduleDetailGuideReposition();
  guidePositionTimer = window.setTimeout(positionDetailGuideCard, 120);
}

function openQuickActionsGuide(startIndex = 0) {
  const backdrop = document.getElementById("spotlightBackdrop");
  const card = document.getElementById("spotlightCard");
  const fabStack = document.getElementById("detailFabStack");
  if (!backdrop || !card || !fabStack) return;
  guideStepIndex = Math.max(0, Math.min(startIndex, GUIDE_STEPS.length - 1));
  guideOpen = true;
  document.body.classList.add("spotlight-active");
  fabStack.classList.add("guide-elevated");
  backdrop.hidden = false;
  backdrop.setAttribute("aria-hidden", "false");
  card.hidden = false;
  card.setAttribute("aria-hidden", "false");
  renderSpotlightStep();
}

function closeQuickActionsGuide() {
  const backdrop = document.getElementById("spotlightBackdrop");
  const card = document.getElementById("spotlightCard");
  const fabStack = document.getElementById("detailFabStack");
  if (!backdrop || !fabStack) return;
  guideOpen = false;
  if (guidePositionTimer) {
    window.clearTimeout(guidePositionTimer);
    guidePositionTimer = 0;
  }
  if (guidePositionRaf) {
    window.cancelAnimationFrame(guidePositionRaf);
    guidePositionRaf = 0;
  }
  if (!isDemo) {
    localStorage.setItem("detailQuickGuideSeen", "true");
  }
  document.body.classList.remove("spotlight-active");
  fabStack.classList.remove("guide-elevated");
  delete fabStack.dataset.guideTarget;
  fabStack.querySelectorAll(".fab-item").forEach((item) => {
    item.classList.remove("guide-focused", "guide-dimmed");
  });
  backdrop.hidden = true;
  backdrop.setAttribute("aria-hidden", "true");
  if (card) {
    card.hidden = true;
    card.setAttribute("aria-hidden", "true");
  }
}

function initQuickActionsGuide() {
  const backdrop = document.getElementById("spotlightBackdrop");
  const openBtn = document.getElementById("openQuickActionsGuide");
  const skipBtn = document.getElementById("spotlightSkipBtn");
  const backBtn = document.getElementById("spotlightBackBtn");
  const nextBtn = document.getElementById("spotlightNextBtn");

  openBtn?.addEventListener("click", () => openQuickActionsGuide(0));
  skipBtn?.addEventListener("click", closeQuickActionsGuide);

  backBtn?.addEventListener("click", () => {
    if (guideStepIndex > 0) {
      guideStepIndex -= 1;
      renderSpotlightStep();
    }
  });

  nextBtn?.addEventListener("click", () => {
    if (guideStepIndex < GUIDE_STEPS.length - 1) {
      guideStepIndex += 1;
      renderSpotlightStep();
    } else {
      closeQuickActionsGuide();
    }
  });

  backdrop?.addEventListener("click", closeQuickActionsGuide);

  if (!guideListenersBound) {
    guideListenersBound = true;
    document.addEventListener("keydown", (event) => {
      if (!guideOpen) return;
      if (event.key === "Escape") {
        closeQuickActionsGuide();
      } else if (event.key === "ArrowRight") {
        if (guideStepIndex < GUIDE_STEPS.length - 1) {
          guideStepIndex += 1;
          renderSpotlightStep();
        } else {
          closeQuickActionsGuide();
        }
      } else if (event.key === "ArrowLeft" && guideStepIndex > 0) {
        guideStepIndex -= 1;
        renderSpotlightStep();
      }
    });
    window.addEventListener("resize", scheduleDetailGuideReposition);
    window.addEventListener("scroll", scheduleDetailGuideReposition, { passive: true });
  }

  const forceGuide = params.get("guide") === "1";
  const alreadySeen = localStorage.getItem("detailQuickGuideSeen") === "true";
  if (isDemo || forceGuide || !alreadySeen) {
    window.setTimeout(() => openQuickActionsGuide(0), 420);
  }
}

async function shareHouse() {
  const title = house?.name ? `${house.name} | KLENO` : "KLENO Boarding House";
  const text = house?.location
    ? `Check out ${house.name || "this boarding house"} (${house.location}) on KLENO.`
    : "Check out this boarding house on KLENO.";
  const url = window.location.href;
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url });
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      toast("Listing link copied to clipboard.");
    } else {
      toast("Share this page URL from your browser.");
    }
  } catch (error) {
    if (error?.name !== "AbortError") {
      toast("Could not share listing right now.");
    }
  }
}

async function loadDetail() {
  document.getElementById("backButton").addEventListener("click", () => {
    if (history.length > 1) history.back();
    else window.location.assign("/homepage.html");
  });

  document.getElementById("googleDirections").addEventListener("click", () => {
    if (guideOpen) closeQuickActionsGuide();
    if (isDemo) {
      openDemoGoogleModal();
      return;
    }
    openDirections("google");
  });
  document.getElementById("yangoDirections").addEventListener("click", (event) => {
    if (guideOpen) closeQuickActionsGuide();
    if (isDemo) {
      event.preventDefault();
      openDemoYangoModal();
      return;
    }
    const yangoEl = event.currentTarget;
    if (pageLoaded && preloadedYango?.targetUrl && yangoEl?.dataset.ready === "1") {
      return;
    }
    event.preventDefault();
    if (!pageLoaded || !yangoPrewarmDone) {
      toast("Preparing Yango route, please wait…");
      return;
    }
    prepareYangoAfterLocationTap();
  });
  document.getElementById("callLandlord").addEventListener("click", () => {
    if (guideOpen) closeQuickActionsGuide();
    if (isDemo) {
      openDemoCallModal();
      return;
    }
    callLandlord();
  });
  document.getElementById("busDirections").addEventListener("click", () => {
    if (guideOpen) closeQuickActionsGuide();
    if (isDemo) {
      openDemoBusStopModal();
      return;
    }
    openBusStopDirections();
  });
  document.getElementById("saveHouseTop").addEventListener("click", togglePin);
  document.getElementById("shareHouseTop")?.addEventListener("click", shareHouse);
  initQuickActionsGuide();

  if (isDemo) {
    const demoBanner = document.getElementById("demoNoticeBanner");
    if (demoBanner) demoBanner.hidden = false;
    const topbarTitle = document.getElementById("detailTopbarTitle");
    if (topbarTitle) topbarTitle.textContent = "Live Demo · How KLENO Works";
    document.getElementById("demoReplayGuideBtn")?.addEventListener("click", () => openQuickActionsGuide(0));
    await renderDetail(DEMO_BOARDING_HOUSE);
    return;
  }

  if (!houseId || !university || !studentId) {
    document.getElementById("houseName").textContent = "LISTING NOT FOUND";
    document.getElementById("houseLocation").textContent = "Return to the listings and choose a boarding house.";
    return;
  }

  prewarmYangoLink().catch(() => {});

  try {
    const query = new URLSearchParams({ university, student_id: studentId });
    const response = await apiFetch(`/home/boardinghouse/${encodeURIComponent(houseId)}?${query}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || `Server returned ${response.status}.`);
    await renderDetail(data);
  } catch (error) {
    document.getElementById("houseName").textContent = "COULD NOT LOAD LISTING";
    document.getElementById("houseLocation").textContent = error.message || "Check your connection and try again.";
  }
}

document.getElementById("previousImage").addEventListener("click", () => {
  if (!images.length) return;
  imageIndex = (imageIndex - 1 + images.length) % images.length;
  renderGallery();
});

document.getElementById("nextImage").addEventListener("click", () => {
  if (!images.length) return;
  imageIndex = (imageIndex + 1) % images.length;
  renderGallery();
});

loadDetail();
