import { apiFetch, escapeHtml, getCachedPosition, isLegacyYangoBrowser, mediaUrl, openExternalLink, prewarmGpsCache, requestCurrentPosition, resolveRouteUrl, userSession, clearSession } from "./api.js?v=20261225-3";
import { renderRolePortal } from "./portal.js?v=20261225-3";

const session = userSession();
const root = document.getElementById("app");
if (!session.accessToken || !session.userId) {
  window.location.replace("/login.html");
}

const VALID_TABS = [
  "home",
  "available",
  "pinned",
  "notifications",
  "events",
  "store",
  "proxy",
  "yearbook",
];

const TAB_TITLES = {
  home: "KLENO Boarding",
  available: "Available Houses",
  pinned: "Pinned Listings",
  notifications: "Notifications",
  events: "Events",
  event_detail: "University Events",
  store: "Store",
  proxy: "Proxy Location",
  yearbook: "Yearbook",
};

const KALINGALINGA_CLUSTER = ["UNZAM", "CHRESO", "UNILUSM", "CUZMED"];

const STORE_CLUSTERS = {
  UNZAM: KALINGALINGA_CLUSTER,
  UNZA: KALINGALINGA_CLUSTER,
  UNZM: KALINGALINGA_CLUSTER,
  CHRESO: KALINGALINGA_CLUSTER,
  UNILUSM: KALINGALINGA_CLUSTER,
  UNILUS: KALINGALINGA_CLUSTER,
  CUZMED: KALINGALINGA_CLUSTER,
  CUZM: ["CUZM"],
  CUZ: ["CUZM"],
};

const campuses = [
  ["UNZAM", "UNZA Main Campus"],
  ["CUZM", "Cavendish Main Campus"],
  ["CUZMED", "Cavendish Medical Campus"],
  ["UNILUSM", "UNILUS Main Campus"],
  ["CHRESO", "Chreso University"],
];

const UNIVERSITY_CRESTS = {
  UNZAM: "/static/assets/images/UNZA.png",
  UNZA: "/static/assets/images/UNZA.png",
  UNZM: "/static/assets/images/UNZA.png",
  CUZM: "/static/assets/images/CUZ.jpg",
  CUZMED: "/static/assets/images/CUZ.jpg",
  CUZ: "/static/assets/images/CUZ.jpg",
  UNILUSM: "/static/assets/images/UNILUS.jpg",
  UNILUS: "/static/assets/images/UNILUS.jpg",
  CHRESO: "/static/assets/images/CHRESO.png",
};

const CAMPUS_META = {
  UNZAM: { short: "UNZAM", sub: "Main Campus", full: "UNZA Main Campus" },
  UNZA: { short: "UNZAM", sub: "Main Campus", full: "UNZA Main Campus" },
  UNZM: { short: "UNZAM", sub: "Main Campus", full: "UNZA Main Campus" },
  CUZM: { short: "CUZM", sub: "Main Campus", full: "Cavendish Main Campus" },
  CUZ: { short: "CUZM", sub: "Main Campus", full: "Cavendish Main Campus" },
  CUZMED: { short: "CUZMED", sub: "Medical Campus", full: "Cavendish Medical Campus" },
  UNILUSM: { short: "UNILUSM", sub: "Main Campus", full: "UNILUS Main Campus" },
  UNILUS: { short: "UNILUSM", sub: "Main Campus", full: "UNILUS Main Campus" },
  CHRESO: { short: "CHRESO", sub: "Lusaka", full: "Chreso University" },
};

function normalizeCampusCode(code) {
  const key = String(code || "").trim().toUpperCase();
  if (key === "CUZ") return "CUZM";
  if (key === "UNILUS") return "UNILUSM";
  if (key === "UNZA" || key === "UNZM") return "UNZAM";
  return key;
}

const FILTER_CHIPS = [
  { key: "all", label: "All" },
  { key: "near_campus", label: "Near Campus", accent: true },
  { key: "new", label: "New" },
  { key: "single", label: "Single Room" },
  { key: "shared_2", label: "2 Shared" },
  { key: "shared_3", label: "3 Shared" },
  { key: "shared_4", label: "4 Shared" },
  { key: "shared", label: "Shared Rooms" },
  { key: "female", label: "Female Only" },
  { key: "male", label: "Male Only" },
  { key: "mixed", label: "Mixed" },
];

const ROOM_SLUG_LABELS = {
  single: "Single Room",
  shared_2: "2 Shared Room",
  shared_3: "3 Shared Room",
  shared_4: "4 Shared Room",
  shared_5: "5 Shared Room",
  shared_6: "6 Shared Room",
  shared_12: "12 Shared Room",
  apartment: "Apartment",
};

function registerDynamicCampusList(rows) {
  if (!Array.isArray(rows) || !rows.length) return false;
  let changed = false;
  const clusterGroups = {};
  for (const row of rows) {
    const code = normalizeCampusCode(row.code);
    if (!code) continue;
    const clusterKey = String(row.cluster || code).trim().toLowerCase();
    clusterGroups[clusterKey] = clusterGroups[clusterKey] || [];
    if (!clusterGroups[clusterKey].includes(code)) clusterGroups[clusterKey].push(code);

    const existingIdx = campuses.findIndex(([c]) => c === code);
    const fullName = row.name || code;
    if (existingIdx === -1) {
      campuses.push([code, fullName]);
      changed = true;
    } else if (campuses[existingIdx][1] !== fullName) {
      campuses[existingIdx][1] = fullName;
      changed = true;
    }
    CAMPUS_META[code] = {
      short: row.short || code,
      sub: row.sub || row.city || "Campus",
      full: fullName,
    };
    UNIVERSITY_CRESTS[code] = row.crest || UNIVERSITY_CRESTS[code] || "/static/assets/images/UNZA.png";
  }
  for (const members of Object.values(clusterGroups)) {
    if (members.length > 1) {
      for (const code of members) STORE_CLUSTERS[code] = members;
    } else if (members.length === 1 && !STORE_CLUSTERS[members[0]]) {
      STORE_CLUSTERS[members[0]] = members;
    }
  }
  return changed;
}

async function loadDynamicCampuses() {
  try {
    const res = await apiFetch("/campuses/");
    if (!res.ok) return;
    const body = await res.json().catch(() => ({}));
    if (registerDynamicCampusList(body.data) && !document.body.classList.contains("campus-drawer-open") && !document.body.classList.contains("drawer-open")) {
      renderStudentShell();
      if (["home", "available", "pinned"].includes(state.tab)) {
        renderListingsView();
        renderListingCards();
      }
    }
  } catch (_) {
    /* Built-in campuses stay active offline */
  }
}

function universityMeta(code) {
  const key = normalizeCampusCode(code);
  return CAMPUS_META[key] || { short: key || "KLENO", sub: "Campus", full: key || "Campus" };
}

function universityCrest(code) {
  return UNIVERSITY_CRESTS[normalizeCampusCode(code)] || "/static/assets/images/UNZA.png";
}

function resolveHouseCommute(house, uniCode) {
  if (!house || typeof house !== "object") return null;
  if (typeof house.walk_minutes === "number" || typeof house.distance_m === "number") {
    return {
      walk_minutes: house.walk_minutes,
      distance_m: house.distance_m,
      campus: house.campus || universityMeta(uniCode).full,
    };
  }
  const commute = house.commute;
  if (!commute || typeof commute !== "object") return null;
  const normalized = normalizeCampusCode(uniCode);
  const candidates = [normalized];
  if (normalized === "CUZM") candidates.push("CUZ");
  if (normalized === "UNILUSM") candidates.push("UNILUS");
  if (normalized === "UNZAM") candidates.push("UNZA");
  for (const key of candidates) {
    if (key && commute[key] && typeof commute[key] === "object") {
      return commute[key];
    }
  }
  const entries = Object.entries(commute).filter(([k, v]) => !k.startsWith("_") && v && typeof v === "object");
  if (!entries.length) return null;
  entries.sort((a, b) => (a[1].walk_minutes ?? 1e6) - (b[1].walk_minutes ?? 1e6));
  return entries[0][1];
}

function formatDistanceLabel(meters) {
  if (typeof meters !== "number" || !Number.isFinite(meters) || meters <= 0) return "";
  if (meters < 1000) return `${Math.round(meters / 50) * 50 || Math.round(meters)}m from campus gate`;
  return `${(meters / 1000).toFixed(1)} km from campus`;
}

function navIcon(name) {
  const icons = {
    home: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"></path><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"></path><path d="M9 21v-6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6"></path></svg>',
    available: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"></rect><path d="m9 12 2 2 4-4"></path></svg>',
    pinned: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>',
    notifications: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>',
    events: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>',
    store: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>',
    proxy: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"></path></svg>',
    yearbook: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>',
    support: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    premium: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>',
    starGold: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.4l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.3l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z"></path></svg>',
    chevronRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg>',
    logout: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>',
    menu: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>',
    search: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>',
    sliders: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line></svg>',
    pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>',
    user: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>',
    heartOutline: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>',
    heartFilled: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>',
    walk: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4" r="2"></circle><path d="m10 22 2-7 3 2v5"></path><path d="m7 13 3-4 4 2 3 1"></path><path d="m10 15-3 5"></path></svg>',
    users: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>',
    wifi: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg>',
    shieldCheck: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="m9 12 2 2 4-4"></path></svg>',
    compass: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>',
    help: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    demo: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"></polygon></svg>',
  };
  return icons[name] || "";
}

const drawerItems = [
  ["home", "home", "Home"],
  ["available", "available", "Available"],
  ["pinned", "pinned", "Pinned Listings"],
  ["notifications", "notifications", "Notifications"],
  ["events", "events", "Events"],
  ["store", "store", "Store"],
  ["proxy", "proxy", "Proxy Location"],
  ["yearbook", "yearbook", "Yearbook"],
];

const bottomNavItems = [
  ["home", "home", "Home"],
  ["available", "available", "Available"],
  ["pinned", "pinned", "Pinned"],
  ["events", "events", "Events"],
];

const requestedTab = new URLSearchParams(window.location.search).get("tab");
const lastSavedTab = localStorage.getItem("last_student_page");
const initialTab = VALID_TABS.includes(requestedTab)
  ? requestedTab
  : VALID_TABS.includes(lastSavedTab)
    ? lastSavedTab
    : "home";

const state = {
  tab: initialTab,
  eventView: "categories", // "categories" | "university"
  page: 1,
  limit: 10,
  loading: false,
  requestId: 0,
  hasMore: true,
  filter: "all",
  quickFilter: "none",
  university: normalizeCampusCode(session.university || "UNZAM"),
  query: "",
  houses: [],
  notifications: [],
  notificationSortDesc: true,
  notificationFilter: "all",
  unreadNotifCount: 0,
  proxyScanning: false,
  proxyShowListings: false,
  proxyHouses: [],
  yearbookCards: [],
  subscription: loadSavedSubscription(),
  subscriptionLoaded: false,
  subscriptionLoadedAt: 0,
};

const SUB_SNAPSHOT_KEY = "kleno_sub_snapshot";

function normalizeSubscriptionSnapshot(raw) {
  const data = raw && typeof raw === "object" ? raw : {};
  const premium = Boolean(data.premium);
  const freeLimit = Number.isFinite(Number(data.free_contacts_limit)) ? Number(data.free_contacts_limit) : 3;
  const freeUsed = Number.isFinite(Number(data.free_contacts_used)) ? Number(data.free_contacts_used) : 0;
  const freeRemaining = Number.isFinite(Number(data.free_contacts_remaining))
    ? Math.max(0, Number(data.free_contacts_remaining))
    : Math.max(0, freeLimit - freeUsed);
  const nextFreeUnlockAt = data.next_free_unlock_at || null;
  let cooldownSeconds = Number.isFinite(Number(data.free_cooldown_seconds))
    ? Math.max(0, Number(data.free_cooldown_seconds))
    : 0;
  let cooldownActive = Boolean(data.free_cooldown_active);
  if (nextFreeUnlockAt) {
    const targetMs = Date.parse(nextFreeUnlockAt);
    if (Number.isFinite(targetMs)) {
      const diffSec = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      cooldownSeconds = diffSec;
      cooldownActive = diffSec > 0 && freeRemaining > 0 && !premium;
    }
  }
  const premiumLimit = Number.isFinite(Number(data.premium_contacts_limit)) ? Number(data.premium_contacts_limit) : 15;
  const premiumUsed = Number.isFinite(Number(data.premium_contacts_used)) ? Number(data.premium_contacts_used) : 0;
  const premiumRemaining = Number.isFinite(Number(data.premium_contacts_remaining))
    ? Math.max(0, Number(data.premium_contacts_remaining))
    : Math.max(0, premiumLimit - premiumUsed);
  const amount = Number.isFinite(Number(data.amount)) ? Number(data.amount) : (data.intro_price_used ? 30 : 15);
  const daysRemaining = Number.isFinite(Number(data.days_remaining)) ? Math.max(0, Number(data.days_remaining)) : 0;

  return {
    premium,
    days_remaining: daysRemaining,
    intro_price_used: Boolean(data.intro_price_used),
    amount,
    free_contacts_used: freeUsed,
    free_contacts_limit: freeLimit,
    free_contacts_remaining: freeRemaining,
    free_contact_houses: Array.isArray(data.free_contact_houses) ? data.free_contact_houses.map(String) : [],
    free_cooldown_active: cooldownActive,
    free_cooldown_seconds: cooldownSeconds,
    next_free_unlock_at: nextFreeUnlockAt,
    premium_contacts_used: premiumUsed,
    premium_contacts_limit: premiumLimit,
    premium_contacts_remaining: premiumRemaining,
    premium_contact_houses: Array.isArray(data.premium_contact_houses) ? data.premium_contact_houses.map(String) : [],
  };
}

function getLiveFreeCooldownSeconds(sub) {
  const s = sub || state.subscription || normalizeSubscriptionSnapshot({});
  if (s.premium || s.free_contacts_remaining <= 0) return 0;
  if (s.next_free_unlock_at) {
    const ms = Date.parse(s.next_free_unlock_at);
    if (Number.isFinite(ms)) return Math.max(0, Math.ceil((ms - Date.now()) / 1000));
  }
  return s.free_cooldown_active ? Math.max(0, Number(s.free_cooldown_seconds || 0)) : 0;
}

function formatShortWait(seconds) {
  const mins = Math.max(1, Math.ceil(Math.max(0, Number(seconds || 0)) / 60));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours > 0 && rem > 0) return `${hours}h ${rem}m`;
  if (hours > 0) return `${hours}h`;
  return `${rem}m`;
}

function loadSavedSubscription() {
  try {
    const raw = localStorage.getItem("kleno_sub_snapshot");
    if (raw) return normalizeSubscriptionSnapshot(JSON.parse(raw));
  } catch (_) {
    /* ignore malformed cache */
  }
  return normalizeSubscriptionSnapshot({});
}

function saveSubscriptionSnapshot(sub) {
  try {
    localStorage.setItem(SUB_SNAPSHOT_KEY, JSON.stringify(sub));
  } catch (_) {
    /* ignore storage write errors */
  }
}

function renderDrawerPlanCardHtml(sub) {
  const s = sub || state.subscription || normalizeSubscriptionSnapshot({});
  if (s.premium) {
    const expiryLabel = s.days_remaining > 0 ? `${s.days_remaining}d left` : "Active";
    return `
      <div class="drawer-plan-top">
        <span class="drawer-plan-eyebrow">Current Plan</span>
        <span class="drawer-plan-pill premium">${navIcon("starGold")}<span>Premium · ${escapeHtml(expiryLabel)}</span></span>
      </div>
      <div class="drawer-plan-detail">
        <strong>${s.premium_contacts_remaining}/${s.premium_contacts_limit} landlord calls left</strong> · Maps &amp; Yango unlocked
      </div>
    `;
  }

  const hasFreeCall = s.free_contacts_remaining > 0;
  const waitSec = getLiveFreeCooldownSeconds(s);
  return `
    <div class="drawer-plan-top">
      <span class="drawer-plan-eyebrow">Current Plan</span>
      <span class="drawer-plan-pill ${hasFreeCall ? "free" : "exhausted"}">Free Plan</span>
    </div>
    <div class="drawer-plan-detail">
      ${
        hasFreeCall
          ? (waitSec > 0
              ? `<strong>${s.free_contacts_remaining}/${s.free_contacts_limit} free calls left</strong> · Next free call in ${escapeHtml(formatShortWait(waitSec))}`
              : `<strong>${s.free_contacts_remaining}/${s.free_contacts_limit} free calls left</strong> · 1 per day · Maps locked`)
          : `<strong>Free calls used (${s.free_contacts_used}/${s.free_contacts_limit})</strong> · Upgrade for more calls`
      }
    </div>
  `;
}

function renderDrawerPremiumCtaHtml(sub) {
  const s = sub || state.subscription || normalizeSubscriptionSnapshot({});
  if (s.premium) {
    return `
      <span class="drawer-premium-star active" aria-hidden="true">${navIcon("starGold")}</span>
      <span class="drawer-premium-copy">
        <span class="drawer-premium-title-row">
          <strong>KLENO Premium</strong>
          <span class="drawer-premium-badge active">ACTIVE</span>
        </span>
        <small>${s.days_remaining > 0 ? `${s.days_remaining} days left · Extend early` : "Full access active · Manage plan"}</small>
      </span>
      <span class="drawer-premium-chevron" aria-hidden="true">${navIcon("chevronRight")}</span>
    `;
  }

  const priceTag = `K${Math.round(s.amount || 15)}`;
  const badgeText = !s.intro_price_used ? "50% OFF" : priceTag;
  return `
    <span class="drawer-premium-star" aria-hidden="true">${navIcon("starGold")}</span>
    <span class="drawer-premium-copy">
      <span class="drawer-premium-title-row">
        <strong>Go Premium</strong>
        <span class="drawer-premium-badge">${escapeHtml(badgeText)}</span>
      </span>
      <small>Maps, Yango &amp; 15 calls · ${escapeHtml(priceTag)}/mo</small>
    </span>
    <span class="drawer-premium-chevron" aria-hidden="true">${navIcon("chevronRight")}</span>
  `;
}

function renderCardPlanStrip(houseId) {
  const s = state.subscription || normalizeSubscriptionSnapshot({});
  const hid = String(houseId || "");
  if (s.premium) {
    const unlockedThis = hid && s.premium_contact_houses.includes(hid);
    return `
      <div class="listing-plan-row">
        <span class="card-plan-pill premium">${navIcon("starGold")}<span>${unlockedThis ? "Premium · Unlocked" : `Premium · ${s.premium_contacts_remaining}/${s.premium_contacts_limit} calls left`}</span></span>
        <span class="card-plan-note">Maps &amp; Yango active</span>
      </div>
    `;
  }

  const unlockedFree = hid && s.free_contact_houses.includes(hid);
  if (unlockedFree) {
    return `
      <div class="listing-plan-row">
        <span class="card-plan-pill unlocked">✓ Free Plan · Call Unlocked</span>
        <span class="card-plan-note">Re-call free · Maps locked</span>
      </div>
    `;
  }

  if (s.free_contacts_remaining > 0) {
    const waitSec = getLiveFreeCooldownSeconds(s);
    if (waitSec > 0) {
      return `
        <div class="listing-plan-row">
          <span class="card-plan-pill locked">Free · ${s.free_contacts_remaining}/${s.free_contacts_limit} Left · Next in ${escapeHtml(formatShortWait(waitSec))}</span>
          <button type="button" class="card-plan-upgrade-btn" data-upgrade-plan="1">${navIcon("starGold")}<span>Upgrade K${Math.round(s.amount || 15)}</span></button>
        </div>
      `;
    }
    return `
      <div class="listing-plan-row">
        <span class="card-plan-pill free">Free Plan · ${s.free_contacts_remaining}/${s.free_contacts_limit} Free Calls</span>
        <span class="card-plan-note">1/day free · K${Math.round(s.amount || 15)}/mo full</span>
      </div>
    `;
  }

  return `
    <div class="listing-plan-row">
      <span class="card-plan-pill locked">Free Plan · 0/${s.free_contacts_limit} Calls Left</span>
      <button type="button" class="card-plan-upgrade-btn" data-upgrade-plan="1">${navIcon("starGold")}<span>Upgrade K${Math.round(s.amount || 15)}</span></button>
    </div>
  `;
}

function updateDrawerSubscriptionUI() {
  const planCard = document.getElementById("drawerPlanCard");
  if (planCard) {
    planCard.innerHTML = renderDrawerPlanCardHtml(state.subscription);
    planCard.classList.toggle("is-premium", Boolean(state.subscription?.premium));
  }
  const ctaLink = document.getElementById("drawerPremiumCta");
  if (ctaLink) {
    ctaLink.innerHTML = renderDrawerPremiumCtaHtml(state.subscription);
    ctaLink.classList.toggle("is-active-premium", Boolean(state.subscription?.premium));
  }
}

async function loadSubscriptionStatus(force = false) {
  if (!session.university || !session.userId || session.role !== "student") return;
  const now = Date.now();
  if (!force && state.subscriptionLoaded && now - state.subscriptionLoadedAt < 15000) return;
  try {
    const uni = normalizeCampusCode(session.university);
    const res = await apiFetch(
      `/payments/subscription/${encodeURIComponent(uni)}/${encodeURIComponent(session.userId)}`
    );
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    const normalized = normalizeSubscriptionSnapshot(data);
    state.subscription = normalized;
    state.subscriptionLoaded = true;
    state.subscriptionLoadedAt = now;
    saveSubscriptionSnapshot(normalized);
    updateDrawerSubscriptionUI();
    if (["home", "available", "pinned"].includes(state.tab) && state.houses.length) {
      renderListingCards();
    }
  } catch (_) {
    /* keep cached subscription snapshot */
  }
}

function toast(message) {
  const element = document.getElementById("toast");
  if (!element) return;
  element.textContent = message;
  element.classList.add("show");
  window.setTimeout(() => element.classList.remove("show"), 2600);
}

function closeDrawer() {
  document.body.classList.remove("drawer-open");
}

function openCampusDrawer() {
  document.body.classList.remove("drawer-open");
  document.body.classList.add("campus-drawer-open");
}

function closeCampusDrawer() {
  document.body.classList.remove("campus-drawer-open");
}

function closeAllDrawers() {
  document.body.classList.remove("drawer-open", "campus-drawer-open");
}

function safeImageUrl(value) {
  if (!value) return "";
  if (typeof value === "string" && value.startsWith("/static/")) return value;
  return mediaUrl(value);
}

function createDeviceToken() {
  return `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function imageMarkup(image, alt, fallbackIcon = "⌂") {
  const url = safeImageUrl(image);
  if (!url) {
    return `<div class="house-placeholder" aria-label="No image">${fallbackIcon}</div>`;
  }
  return `<img loading="lazy" decoding="async" src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'house-placeholder',textContent:'${fallbackIcon}'}))">`;
}

function normalizeGenderMeta(house) {
  const raw = String(
    house.gender ||
      (house.gender_male ? "male" : "") ||
      (house.gender_female ? "female" : "") ||
      (house.gender_both ? "both" : "") ||
      ""
  ).toLowerCase();

  if (raw.includes("female") && !raw.includes("male")) {
    return { code: "female", label: "Female Only", icon: "/static/assets/icons/female.png" };
  }
  if (raw.includes("male") && !raw.includes("female")) {
    return { code: "male", label: "Male Only", icon: "/static/assets/icons/male.png" };
  }
  if (raw.includes("both") || raw.includes("mixed")) {
    return { code: "both", label: "Mixed / Co-ed", icon: "/static/assets/icons/both.png" };
  }
  return { code: "all", label: "All Genders", icon: "/static/assets/icons/both.png" };
}

function formatPriceBadge(house) {
  const raw = house.price || house.price_1 || house.starting_price || house.lowest_price;
  if (raw === undefined || raw === null || String(raw).trim() === "" || String(raw).trim().toLowerCase() === "n/a") {
    return "Check price";
  }
  const text = String(raw).trim();
  if (/^zmw/i.test(text) || text.includes("/")) return text;
  const num = Number(text.replace(/,/g, ""));
  const formatted = Number.isFinite(num) ? num.toLocaleString("en-US") : text;
  return `ZMW ${formatted}/mo`;
}

function formatRoomSummary(house) {
  const activeKey = state.quickFilter !== "none" ? state.quickFilter : state.filter;
  const activeRooms =
    state.tab === "available" && Array.isArray(house.available_room_types) && house.available_room_types.length
      ? house.available_room_types
      : Array.isArray(house.room_types)
        ? house.room_types
        : [];
  if (ROOM_SLUG_LABELS[activeKey] && activeRooms.includes(activeKey)) {
    return ROOM_SLUG_LABELS[activeKey];
  }
  if (activeKey === "shared") {
    const matchedShared = activeRooms.find((r) => String(r).startsWith("shared_") && ROOM_SLUG_LABELS[r]);
    if (matchedShared) return ROOM_SLUG_LABELS[matchedShared];
  }
  if (house.room_type) return String(house.room_type);
  const firstSupported = activeRooms.find((r) => ROOM_SLUG_LABELS[r]);
  if (firstSupported) return ROOM_SLUG_LABELS[firstSupported];
  const keys = [
    ["singleroom", "Single Room"],
    ["sharedroom_2", "2 Shared Room"],
    ["sharedroom_3", "3 Shared Room"],
    ["sharedroom_4", "4 Shared Room"],
    ["apartment", "Apartment"],
  ];
  for (const [k, label] of keys) {
    if (String(house[k] || "").toLowerCase().includes("available") && !String(house[k] || "").toLowerCase().includes("unavailable")) {
      return label;
    }
  }
  return house.available_rooms ? `${house.available_rooms} Rooms` : "Student Boarding";
}

function pickHighlightAmenity(house) {
  const list = Array.isArray(house.amenities) ? house.amenities : [];
  const lower = list.map((a) => String(a || "").trim());
  const wifi = lower.find((a) => /wi-?fi|internet/i.test(a));
  if (wifi) return { label: /free/i.test(wifi) ? wifi : "Free Wi-Fi", isWifi: true };
  if (lower[0]) return { label: lower[0], isWifi: false };
  return null;
}

function renderFlutterHouseCard(house, forcePinned = false) {
  const id = house.id || "";
  const name = house.name || house.name_boardinghouse || house.title || "Unnamed";
  const priceText = formatPriceBadge(house);
  const location = house.location || "Location not provided";
  const cover = house.cover_image || house.image || house.image_url || house.gallery || house.images;
  const gender = normalizeGenderMeta(house);
  const roomSummary = formatRoomSummary(house);
  const pinned = forcePinned || house.pinned === true;
  const commute = resolveHouseCommute(house, state.university || session.university);
  const walkBadge = commute?.walk_minutes
    ? `<span class="walk-badge">${navIcon("walk")}<span>${escapeHtml(String(commute.walk_minutes))} min walk to campus</span></span>`
    : "";
  const distanceText = formatDistanceLabel(commute?.distance_m);
  const amenity = pickHighlightAmenity(house);
  const ratingVal = house.rating || house.average_rating;
  const reviewCount = house.reviews_count || house.review_count;

  return `
    <article class="listing-card" data-house="${escapeHtml(id)}">
      <div class="listing-media">
        ${imageMarkup(cover, name, "⌂")}
        <div class="listing-media-top">
          ${walkBadge}
          <div class="listing-media-right">
            <span class="price-badge">${escapeHtml(priceText)}</span>
            <button type="button" class="pin-floating-btn ${pinned ? "pinned" : ""}" data-pin="${escapeHtml(id)}" aria-label="${pinned ? "Remove saved listing" : "Save listing"}">
              ${pinned ? navIcon("heartFilled") : navIcon("heartOutline")}
            </button>
          </div>
        </div>
      </div>
      <div class="listing-body">
        <h3 class="listing-title">${escapeHtml(name)}</h3>
        <p class="listing-location">
          ${navIcon("pin")}
          <span>${escapeHtml(location)}${distanceText ? ` &bull; ${escapeHtml(distanceText)}` : ""}</span>
        </p>
        <div class="listing-specs-line">
          <span class="spec-item">${navIcon("users")}<span>${escapeHtml(roomSummary)}</span></span>
          <span class="spec-dot" aria-hidden="true">&bull;</span>
          <span class="spec-item"><img src="${gender.icon}" alt="" width="16" height="16" decoding="async"><span>${escapeHtml(gender.label)}</span></span>
          ${
            amenity
              ? `<span class="spec-dot" aria-hidden="true">&bull;</span>
                 <span class="spec-item">${amenity.isWifi ? navIcon("wifi") : ""}<span>${escapeHtml(amenity.label)}</span></span>`
              : ""
          }
        </div>
        <div class="listing-trust-row">
          ${
            ratingVal
              ? `<span class="listing-rating">★ <strong>${escapeHtml(String(ratingVal))}</strong>${reviewCount ? ` <span>(${escapeHtml(String(reviewCount))} reviews)</span>` : ""}</span>`
              : ""
          }
          <span class="verified-landlord-pill">${navIcon("shieldCheck")}<span>Verified Landlord</span></span>
        </div>
        ${renderCardPlanStrip(id)}
      </div>
    </article>
  `;
}

function bindHouseCardEvents(container, houseList) {
  container.querySelectorAll("[data-upgrade-plan]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      window.location.href = "/payment_page.html";
    });
  });

  container.querySelectorAll("[data-house]").forEach((card) => {
    card.addEventListener("click", (event) => {
      if (event.target.closest("[data-pin]") || event.target.closest("[data-upgrade-plan]")) return;
      const house = houseList.find((item) => String(item.id) === card.dataset.house);
      if (house) openDetail(house);
    });
  });

  container.querySelectorAll("[data-pin]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      togglePin(button.dataset.pin, button);
    });
  });
}

function openDetail(house) {
  const id = house.id;
  if (!id) return toast("This listing has no house ID.");
  const params = new URLSearchParams({
    id,
    university: state.university || session.university,
    student_id: session.userId,
  });
  window.location.href = `/detail.html?${params.toString()}`;
}

async function togglePin(id, button) {
  if (!id) return;
  const deviceToken = localStorage.getItem("device_token") || createDeviceToken();
  localStorage.setItem("device_token", deviceToken);
  const method = button.classList.contains("pinned") ? "DELETE" : "POST";
  const params = new URLSearchParams({
    student_id: session.userId,
    device_token: deviceToken,
  });
  button.disabled = true;
  try {
    const response = await apiFetch(
      `/pinned/${encodeURIComponent(session.university)}/${encodeURIComponent(id)}?${params}`,
      { method }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Could not update pinned houses.");
    toast(method === "POST" ? "Added to Pinned Listings." : "Removed from Pinned Listings.");
    if (state.tab === "pinned") {
      state.page = 1;
      state.houses = [];
      state.hasMore = true;
      loadListings(true);
    } else {
      button.classList.toggle("pinned");
      const nowPinned = button.classList.contains("pinned");
      button.innerHTML = nowPinned ? navIcon("heartFilled") : navIcon("heartOutline");
    }
  } catch (error) {
    toast(error.message || "Request failed.");
  } finally {
    button.disabled = false;
  }
}

/* =========================================================
   STUDENT SHELL (Clean Topbar + Screen 5 Navigation Drawer + Bottom Nav)
========================================================= */
function getTopbarTitle() {
  if (state.tab === "events" && state.eventView === "university") {
    return TAB_TITLES.event_detail;
  }
  return TAB_TITLES[state.tab] || "KLENO";
}

function renderStudentShell() {
  const firstName = localStorage.getItem("first_name") || "Student";
  const isProxy = state.tab === "proxy";
  const activeUni = normalizeCampusCode(state.university || session.university || "UNZAM");
  const homeUni = normalizeCampusCode(session.university || "");
  const activeMeta = universityMeta(activeUni);
  const homeMeta = universityMeta(homeUni);
  document.title = `${getTopbarTitle()} | KLENO`;

  root.innerHTML = `
    <div class="drawer-backdrop" id="drawerBackdrop"></div>
    <aside class="drawer" id="drawer" aria-label="Navigation Menu">
      <div class="drawer-head">
        <div class="drawer-avatar" aria-hidden="true">${navIcon("user")}</div>
        <div class="drawer-user-meta">
          <h2 class="drawer-user-name">${escapeHtml(firstName)}</h2>
          <div class="drawer-user-sub">Student Account · ${escapeHtml(homeUni || "KLENO")}</div>
        </div>
      </div>

      <div class="drawer-plan-card ${state.subscription?.premium ? "is-premium" : ""}" id="drawerPlanCard">
        ${renderDrawerPlanCardHtml(state.subscription)}
      </div>

      <nav class="drawer-nav">
        ${drawerItems
          .map(
            ([key, iconName, label]) => `
            <button type="button" class="drawer-link ${state.tab === key ? "active" : ""}" data-tab="${key}">
              <span class="nav-icon">${navIcon(iconName)}</span>
              <span>${label}</span>
              ${
                key === "notifications"
                  ? `<span class="drawer-badge" id="drawerNotifBadge" ${state.unreadNotifCount > 0 ? "" : "hidden"}>${state.unreadNotifCount > 99 ? "99+" : state.unreadNotifCount}</span>`
                  : ""
              }
            </button>`
          )
          .join("")}

        <a class="drawer-premium-cta ${state.subscription?.premium ? "is-active-premium" : ""}" id="drawerPremiumCta" href="/payment_page.html">
          ${renderDrawerPremiumCtaHtml(state.subscription)}
        </a>

        <div class="drawer-divider"></div>

        <a class="drawer-link" href="/mission.html">
          <span class="nav-icon">${navIcon("compass")}</span>
          <span>How KLENO Works</span>
        </a>
        <button type="button" class="drawer-link" id="drawerHomeGuideBtn">
          <span class="nav-icon">${navIcon("help")}</span>
          <span>Homepage Guide</span>
        </button>
        <a class="drawer-link" href="/detail.html?demo=1&guide=1">
          <span class="nav-icon">${navIcon("demo")}</span>
          <span>Yango &amp; Maps Demo</span>
        </a>
        <button type="button" class="drawer-link" id="customerSupportBtn">
          <span class="nav-icon">${navIcon("support")}</span>
          <span>Customer Support</span>
        </button>
      </nav>

      <div class="drawer-footer">
        <button type="button" class="drawer-link logout-link" id="logoutButton">
          <span class="nav-icon">${navIcon("logout")}</span>
          <span>Logout</span>
        </button>
      </div>
    </aside>

    <aside class="drawer campus-drawer" id="campusDrawer" aria-label="Switch Campus">
      <div class="drawer-head campus-drawer-head">
        <div class="campus-drawer-head-crest" aria-hidden="true">
          <img src="${universityCrest(activeUni)}" alt="${escapeHtml(activeUni)}" width="34" height="34" decoding="async">
        </div>
        <div class="drawer-user-meta" style="flex:1;">
          <h2 class="drawer-user-name">Switch Campus</h2>
          <div class="drawer-user-sub">Viewing · ${escapeHtml(activeMeta.full)}</div>
        </div>
        <button type="button" class="drawer-close-btn" id="closeCampusDrawerBtn" aria-label="Close campus menu">✕</button>
      </div>

      <nav class="drawer-nav" aria-label="Universities and Campuses">
        ${campuses
          .map(([code, fullName]) => {
            const meta = universityMeta(code);
            const isSelected = activeUni === code;
            const isHome = homeUni && homeUni === code;
            return `
              <button type="button" class="drawer-link campus-drawer-item ${isSelected ? "active" : ""}" data-campus-code="${escapeHtml(code)}">
                <img class="campus-drawer-crest" src="${universityCrest(code)}" alt="${escapeHtml(fullName)}" width="36" height="36" decoding="async">
                <span class="campus-drawer-meta">
                  <strong>${escapeHtml(fullName)}</strong>
                  <span>${escapeHtml(code)} · ${escapeHtml(meta.sub)}${isHome ? " · Your campus" : ""}</span>
                </span>
                ${isSelected ? `<span class="campus-drawer-check" aria-hidden="true">✓</span>` : ""}
              </button>`;
          })
          .join("")}
      </nav>

      <div class="drawer-footer">
        ${
          homeUni && activeUni !== homeUni
            ? `<button type="button" class="drawer-link" id="resetMyCampusBtn">
                <span class="nav-icon">${navIcon("home")}</span>
                <span>Back to My Campus (${escapeHtml(homeMeta.short)})</span>
              </button>`
            : `<div class="campus-drawer-footnote">Showing your registered campus</div>`
        }
      </div>
    </aside>

    <div class="app-shell ${isProxy ? "proxy-mode" : ""}">
      <header class="topbar">
        <button type="button" class="icon-button" id="menuButton" aria-label="Open navigation">
          ${navIcon("menu")}
          <span class="notif-badge" id="menuNotifBadge" ${state.unreadNotifCount > 0 ? "" : "hidden"}>${state.unreadNotifCount > 9 ? "9+" : state.unreadNotifCount}</span>
        </button>
        ${
          state.tab === "home"
            ? `<span class="brand-lockup"><span class="brand-kleno">KLENO</span><span class="brand-sub">Boarding</span><span class="brand-dot" aria-hidden="true"></span></span>`
            : `<span class="topbar-title">${escapeHtml(getTopbarTitle())}</span>`
        }
        <span class="topbar-spacer"></span>
        <button type="button" class="icon-button topbar-bell-btn" id="topNotifBtn" aria-label="Notifications" title="Notifications">
          ${navIcon("notifications")}
          <span class="notif-badge" id="topNotifBadge" ${state.unreadNotifCount > 0 ? "" : "hidden"}>${state.unreadNotifCount > 9 ? "9+" : state.unreadNotifCount}</span>
        </button>
        <button type="button" class="icon-button topbar-help-btn" id="openHomeGuideBtn" aria-label="How to read listings" title="Homepage Guide">
          ${navIcon("help")}
        </button>
        <button type="button" class="topbar-uni-btn" id="topUniBtn" title="Switch University">
          <img class="topbar-uni-crest" src="${universityCrest(activeUni)}" alt="${escapeHtml(activeUni)}" width="28" height="28" decoding="async">
          <span class="topbar-uni-text">
            <strong>${escapeHtml(universityMeta(activeUni).short)}</strong>
            <span>${escapeHtml(universityMeta(activeUni).sub)}</span>
          </span>
        </button>
      </header>

      <main class="content" id="view"></main>

      <nav class="bottom-nav" aria-label="Quick navigation">
        ${bottomNavItems
          .map(
            ([key, iconName, label]) => `
            <button type="button" class="bottom-link ${state.tab === key ? "active" : ""}" data-tab="${key}">
              <span class="nav-icon">${navIcon(iconName)}</span>
              <span>${label}</span>
            </button>`
          )
          .join("")}
      </nav>
    </div>
    <div class="toast" id="toast" role="status"></div>

    <div class="spotlight-backdrop home-guide-backdrop" id="homeSpotlightBackdrop" hidden aria-hidden="true"></div>
    <div class="spotlight-card home-guide-card" id="homeSpotlightCard" role="dialog" aria-modal="true" aria-labelledby="homeSpotlightTitle" hidden aria-hidden="true">
      <div class="spotlight-top-row">
        <span class="spotlight-step-pill" id="homeSpotlightStepPill">1 OF 6 · WALKING DISTANCE</span>
        <button type="button" class="spotlight-skip" id="homeSpotlightSkipBtn">Skip</button>
      </div>

      <div class="spotlight-preview-badge" id="homeSpotlightPreview" hidden></div>

      <h3 class="spotlight-title" id="homeSpotlightTitle">Walking Time to Campus</h3>
      <p class="spotlight-copy" id="homeSpotlightCopy"></p>

      <div class="spotlight-footer">
        <div class="spotlight-dots" id="homeSpotlightDots"></div>
        <div class="spotlight-actions">
          <button type="button" class="spotlight-back-btn" id="homeSpotlightBackBtn" hidden>Back</button>
          <button type="button" class="spotlight-next-btn" id="homeSpotlightNextBtn">Next →</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("menuButton").addEventListener("click", () => {
    closeCampusDrawer();
    document.body.classList.add("drawer-open");
    loadSubscriptionStatus();
  });
  document.getElementById("drawerBackdrop").addEventListener("click", closeAllDrawers);
  document.getElementById("closeCampusDrawerBtn")?.addEventListener("click", closeCampusDrawer);
  document.getElementById("drawerHomeGuideBtn")?.addEventListener("click", () => {
    closeAllDrawers();
    openHomeGuide(0);
  });
  document.getElementById("openHomeGuideBtn")?.addEventListener("click", () => {
    closeAllDrawers();
    openHomeGuide(0);
  });
  document.getElementById("topNotifBtn")?.addEventListener("click", () => {
    switchTab("notifications");
  });
  bindHomeGuideControls();
  document.getElementById("customerSupportBtn").addEventListener("click", () => {
    closeAllDrawers();
    toast("KLENO Support: Reach us via your landlord/campus helpdesk or support@kleno.app");
  });
  document.getElementById("logoutButton").addEventListener("click", () => {
    clearSession();
    localStorage.removeItem("last_student_page");
    window.location.href = "/login.html";
  });

  function selectCampus(code) {
    const nextUni = normalizeCampusCode(code);
    if (!nextUni) return;
    closeCampusDrawer();
    state.university = nextUni;
    if (!["home", "available"].includes(state.tab)) {
      state.tab = "home";
      localStorage.setItem("last_student_page", "home");
    }
    state.requestId += 1;
    state.loading = false;
    state.page = 1;
    state.houses = [];
    state.hasMore = true;
    renderStudentShell();
    renderListingsView();
    loadListings(true);
  }

  document.getElementById("topUniBtn").addEventListener("click", openCampusDrawer);
  root.querySelectorAll("[data-campus-code]").forEach((btn) => {
    btn.addEventListener("click", () => selectCampus(btn.dataset.campusCode));
  });
  document.getElementById("resetMyCampusBtn")?.addEventListener("click", () => {
    if (homeUni) selectCampus(homeUni);
  });

  root.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      switchTab(button.dataset.tab);
    });
  });
}

function switchTab(tab) {
  closeAllDrawers();
  window.onscroll = null;
  state.tab = tab;
  if (tab === "events") state.eventView = "categories";
  localStorage.setItem("last_student_page", tab);
  state.page = 1;
  state.requestId += 1;
  state.loading = false;
  state.hasMore = true;
  state.houses = [];
  renderStudentShell();
  renderCurrentView();
}

function renderCurrentView() {
  if (["home", "available", "pinned"].includes(state.tab)) {
    renderListingsView();
    loadListings(true);
  } else if (state.tab === "events") {
    if (state.eventView === "university") {
      renderUniversityEventsView();
    } else {
      renderEventCategoriesView();
    }
  } else if (state.tab === "store") {
    renderStoreView();
  } else if (state.tab === "notifications") {
    renderNotificationsView();
  } else if (state.tab === "proxy") {
    renderProxyView();
  } else if (state.tab === "yearbook") {
    renderYearbookView();
  }
}

/* =========================================================
   HOME / AVAILABLE / PINNED VIEWS
========================================================= */
function renderListingsView() {
  const view = document.getElementById("view");
  const activeFilterKey = state.quickFilter !== "none" ? state.quickFilter : state.filter || "all";
  const activeMeta = universityMeta(state.university || session.university);
  const headingText =
    state.tab === "pinned"
      ? "Pinned Listings"
      : state.tab === "available"
        ? `Available near ${activeMeta.short}`
        : `Listings near ${activeMeta.short}`;

  view.innerHTML = `
    <div class="search-pill-row">
      <label class="search-box">
        ${navIcon("search")}
        <input id="houseSearch" type="search" value="${escapeHtml(state.query)}" placeholder="Search boarding houses near campus..." autocomplete="off">
        ${
          state.tab !== "pinned"
            ? `<button type="button" class="search-sliders-btn" id="toggleCampusBtn" aria-label="Switch university campus">${navIcon("sliders")}</button>`
            : ""
        }
      </label>
    </div>

    <div class="filters-row">
      <div class="filters">
        ${FILTER_CHIPS.map((chip) => {
          const isActive = activeFilterKey === chip.key;
          const accentClass = chip.accent ? "chip-accent" : "";
          const label = chip.key === "all" && isActive ? `✓ ${chip.label}` : chip.label;
          return `<button type="button" class="filter-chip ${accentClass} ${isActive ? "active" : ""}" data-filter-key="${chip.key}">${label}</button>`;
        }).join("")}
      </div>
    </div>

    <div class="listings-header-row">
      <div>
        <h2>${escapeHtml(headingText)}</h2>
        <p class="listings-count" id="listingsCount">Loading properties…</p>
      </div>
      <button type="button" class="text-button" id="refreshButton">↻ Refresh</button>
    </div>

    <div class="house-grid" id="results">
      <div class="state-panel"><div><strong>Loading boarding houses…</strong>Connecting to KLENO.</div></div>
    </div>
    <div class="loader" id="moreLoader" aria-live="polite"></div>
  `;

  document.getElementById("toggleCampusBtn")?.addEventListener("click", (e) => {
    e.preventDefault();
    openCampusDrawer();
  });

  document.getElementById("houseSearch").addEventListener("input", (event) => {
    state.query = event.target.value.trim().toLowerCase();
    renderListingCards();
  });

  document.getElementById("refreshButton").addEventListener("click", () => {
    state.requestId += 1;
    state.loading = false;
    state.page = 1;
    state.houses = [];
    state.hasMore = true;
    loadListings(true);
  });

  view.querySelectorAll("[data-filter-key]").forEach((button) => {
    button.addEventListener("click", () => {
      const clicked = button.dataset.filterKey;
      const currentKey = state.quickFilter !== "none" ? state.quickFilter : state.filter || "all";
      const nextKey = clicked !== "all" && currentKey === clicked ? "all" : clicked;
      state.filter = nextKey;
      state.quickFilter = nextKey === "all" || nextKey === "new" ? "none" : nextKey;

      if (state.tab === "pinned") {
        renderListingsView();
        renderListingCards();
        return;
      }

      state.requestId += 1;
      state.loading = false;
      state.page = 1;
      state.houses = [];
      state.hasMore = true;
      renderListingsView();
      loadListings(true);
    });
  });

  window.onscroll = () => {
    if (!state.loading && state.hasMore && window.innerHeight + window.scrollY > document.body.offsetHeight - 240) {
      loadListings(false);
    }
  };
}

function _isLegacyRoomSupported(house, statusKey, priceKey) {
  const statusText = String(house[statusKey] || "").trim().toLowerCase();
  if (statusText && !statusText.includes("not supported") && !["none", "null", "n/a", "false", "0", "-"].includes(statusText)) {
    return true;
  }
  const priceText = String(house[priceKey] || "").trim();
  return /\d/.test(priceText);
}

function matchesQuickFilter(house, quickFilter) {
  if (!quickFilter || quickFilter === "none" || quickFilter === "all" || quickFilter === "new") return true;
  if (quickFilter === "near_campus") {
    const commute = resolveHouseCommute(house, state.university || session.university);
    if (!commute) return false;
    return (commute.walk_minutes ?? 99) <= 25 || (commute.distance_m ?? 9999) <= 2000;
  }
  if (quickFilter === "female") return normalizeGenderMeta(house).code === "female";
  if (quickFilter === "male") return normalizeGenderMeta(house).code === "male";
  if (quickFilter === "mixed") {
    const g = normalizeGenderMeta(house).code;
    return g === "both" || g === "mixed";
  }

  const roomList =
    state.tab === "available" && Array.isArray(house.available_room_types) && house.available_room_types.length
      ? house.available_room_types
      : Array.isArray(house.room_types)
        ? house.room_types
        : [];

  if (roomList.length > 0) {
    if (quickFilter === "shared") {
      return roomList.some((r) => String(r).startsWith("shared_") || r === "shared");
    }
    return roomList.includes(quickFilter);
  }

  const summary = String(house.room_type || "").toLowerCase();
  if (quickFilter === "single") {
    return _isLegacyRoomSupported(house, "singleroom", "price_1") || summary.includes("single");
  }
  if (quickFilter === "shared") {
    return (
      _isLegacyRoomSupported(house, "sharedroom_2", "price_2") ||
      _isLegacyRoomSupported(house, "sharedroom_3", "price_3") ||
      _isLegacyRoomSupported(house, "sharedroom_4", "price_4") ||
      summary.includes("shared")
    );
  }
  const sharedMatch = quickFilter.match(/^shared_(\d+)$/);
  if (sharedMatch) {
    const n = sharedMatch[1];
    return _isLegacyRoomSupported(house, `sharedroom_${n}`, `price_${n}`) || summary.includes(`${n} shared`);
  }
  if (quickFilter === "apartment") {
    return _isLegacyRoomSupported(house, "apartment", "price_apartment") || summary.includes("apartment");
  }
  return true;
}

function renderListingCards() {
  const results = document.getElementById("results");
  const countEl = document.getElementById("listingsCount");
  if (!results) return;

  const activeQuick = state.quickFilter !== "none" ? state.quickFilter : state.filter;
  const filtered = state.houses.filter((house) => {
    if (!matchesQuickFilter(house, activeQuick)) return false;
    if (!state.query) return true;
    const text = `${house.name || house.name_boardinghouse || ""} ${house.location || ""}`.toLowerCase();
    return text.includes(state.query);
  });

  if (activeQuick === "near_campus") {
    filtered.sort((a, b) => {
      const ca = resolveHouseCommute(a, state.university || session.university);
      const cb = resolveHouseCommute(b, state.university || session.university);
      return (ca?.walk_minutes ?? 999) - (cb?.walk_minutes ?? 999);
    });
  }

  if (countEl) {
    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? "property" : "properties"} available`;
  }

  if (!filtered.length) {
    const hasFilterOrQuery = Boolean(state.query) || (state.filter && state.filter !== "all") || state.quickFilter !== "none";
    const emptyTitle = hasFilterOrQuery
      ? "No matching boarding houses"
      : state.tab === "pinned"
        ? "No pinned houses found"
        : state.tab === "available"
          ? "No available houses found"
          : "No boarding houses found";
    const emptySub = hasFilterOrQuery
      ? `Try clearing your search or switching back to All.<br><button type="button" class="text-button" id="resetFilterBtn">Show all listings</button>`
      : state.tab === "pinned"
        ? "Tap the heart on a boarding house to save it here."
        : "Tap Refresh to check again.";
    results.innerHTML = `<div class="state-panel"><div><strong>${emptyTitle}</strong>${emptySub}</div></div>`;
    document.getElementById("resetFilterBtn")?.addEventListener("click", () => {
      state.filter = "all";
      state.quickFilter = "none";
      state.query = "";
      if (state.tab === "pinned") {
        renderListingsView();
        renderListingCards();
      } else {
        renderListingsView();
        loadListings(true);
      }
    });
    return;
  }

  results.innerHTML = filtered
    .map((house) => renderFlutterHouseCard(house, state.tab === "pinned"))
    .join("");
  bindHouseCardEvents(results, filtered);
  maybeAutoOpenHomeGuide();
}

async function loadListings(reset = false) {
  if (reset) {
    state.requestId += 1;
    state.loading = false;
    state.page = 1;
    state.houses = [];
    state.hasMore = true;
  }
  if (state.loading || !state.hasMore) return;

  const requestId = ++state.requestId;
  state.loading = true;
  const loader = document.getElementById("moreLoader");
  if (loader) loader.textContent = "Loading…";

  const targetUni = state.university || session.university;
  const params = new URLSearchParams({
    university: targetUni,
    student_id: session.userId,
    page: String(state.page),
    limit: String(state.limit),
    filter: state.filter,
  });

  let url;
  if (state.tab === "available") {
    url = `/available/?${params}`;
  } else if (state.tab === "pinned") {
    url = `/pinned/${encodeURIComponent(session.university)}?${new URLSearchParams({
      student_id: session.userId,
      page: String(state.page),
      limit: String(state.limit),
    })}`;
  } else {
    url = `/home/?${params}${targetUni !== session.university ? "&scope=scoped" : ""}`;
  }

  try {
    const response = await apiFetch(url, { headers: { Accept: "application/json" } });
    const data = await response.json().catch(() => ({}));
    if (requestId !== state.requestId) return;
    if (!response.ok) {
      throw new Error(data.detail || `Server returned ${response.status}.`);
    }
    const rows = Array.isArray(data.data) ? data.data : [];
    state.houses.push(...rows);
    state.hasMore = Boolean(data.has_more ?? (rows.length === state.limit));
    state.page += 1;
    renderListingCards();
  } catch (error) {
    if (requestId !== state.requestId) return;
    const results = document.getElementById("results");
    if (results && !state.houses.length) {
      results.innerHTML = `
        <div class="state-panel">
          <div>
            <strong>Could not load listings</strong>
            ${escapeHtml(error.message || "Check your connection and try again.")}
            <br><button type="button" class="text-button" id="retryButton">Try again</button>
          </div>
        </div>`;
      document.getElementById("retryButton")?.addEventListener("click", () => loadListings(true));
    }
  } finally {
    if (requestId === state.requestId) {
      state.loading = false;
      if (loader) loader.textContent = state.hasMore && state.houses.length ? "Scroll for more" : "";
      maybeAutoOpenHomeGuide();
    }
  }
}

/* =========================================================
   INTERACTIVE HOMEPAGE CARD & ICON SPOTLIGHT GUIDE
========================================================= */
const HOME_GUIDE_STEPS = [
  {
    pill: "1 OF 6 · WALKING TIME",
    title: "Walking Time to Campus",
    copy: "Shows the estimated walk from this boarding house to your campus gate.",
    targetSelector: ".listing-card .walk-badge",
    fallbackSelector: ".listing-card .listing-media",
    elevateSelector: ".listing-card",
  },
  {
    pill: "2 OF 6 · RENT & SAVE",
    title: "Monthly Rent & Save Heart",
    copy: "Check the starting monthly rent or tap the heart to save to Pinned.",
    targetSelector: ".listing-card .listing-media-right",
    fallbackSelector: ".listing-card .listing-media",
    elevateSelector: ".listing-card",
  },
  {
    pill: "3 OF 6 · LOCATION",
    title: "Location & Distance",
    copy: "Shows neighbourhood and distance. Tap any card for rooms, landlord call & Maps.",
    targetSelector: ".listing-card .listing-location",
    elevateSelector: ".listing-card",
  },
  {
    pill: "4 OF 6 · GENDER & AMENITIES",
    title: "Gender, Rooms & Wi-Fi",
    copy: "Shows who can stay, room sharing options, and amenities like Free Wi-Fi:",
    targetSelector: ".listing-card .listing-specs-line",
    elevateSelector: ".listing-card",
    previewHtml: `
      <div class="home-guide-gender-inline">
        <span class="home-guide-gender-pill"><img src="/static/assets/icons/female.png" alt="Female" width="16" height="16" decoding="async">Female</span>
        <span class="home-guide-gender-pill"><img src="/static/assets/icons/male.png" alt="Male" width="16" height="16" decoding="async">Male</span>
        <span class="home-guide-gender-pill"><img src="/static/assets/icons/both.png" alt="Mixed" width="16" height="16" decoding="async">Mixed</span>
      </div>
    `,
  },
  {
    pill: "5 OF 6 · VERIFIED TRUST",
    title: "Ratings & Verified Landlord",
    copy: "Verified means KLENO confirmed the landlord so you deal directly—zero agents.",
    targetSelector: ".listing-card .listing-trust-row",
    elevateSelector: ".listing-card",
  },
  {
    pill: "6 OF 6 · FILTERS & CAMPUS",
    title: "Filters & Campus Switcher",
    copy: "Filter by Near Campus, Female Only, or tap top-right to switch campuses.",
    targetSelector: ".filters-row",
    secondarySelector: "#topUniBtn",
    elevateSelector: ".filters-row",
    secondaryElevateSelector: ".topbar",
  },
];

let homeGuideStepIndex = 0;
let homeGuideOpen = false;
let homeGuideKeyListenerBound = false;
let homeGuideAutoChecked = false;
let homeGuideCurrentTarget = null;
let homeGuidePositionTimer = 0;
let homeGuideRepositionRaf = 0;

function clearHomeGuideHighlights() {
  document.querySelectorAll(".home-guide-highlight").forEach((el) => {
    el.classList.remove("home-guide-highlight");
  });
  document.querySelectorAll(".home-guide-elevated").forEach((el) => {
    el.classList.remove("home-guide-elevated");
  });
}

function positionHomeGuideCard(target) {
  const card = document.getElementById("homeSpotlightCard");
  if (!card || !homeGuideOpen) return;

  const pad = 12;
  const gap = 12;
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const cardHeight = card.offsetHeight || 130;

  let top;
  if (!target) {
    top = Math.max(pad, vh - cardHeight - 16);
  } else {
    const rect = target.getBoundingClientRect();
    const spaceBelow = vh - rect.bottom;
    const spaceAbove = rect.top;

    if (spaceBelow >= cardHeight + gap + pad) {
      top = Math.min(rect.bottom + gap, vh - cardHeight - pad);
    } else if (spaceAbove >= cardHeight + gap + pad) {
      top = Math.max(pad, rect.top - cardHeight - gap);
    } else if (spaceBelow >= spaceAbove) {
      top = Math.max(pad, Math.min(rect.bottom + gap, vh - cardHeight - pad));
    } else {
      top = Math.max(pad, Math.min(rect.top - cardHeight - gap, vh - cardHeight - pad));
    }
  }

  card.style.top = `${Math.round(top)}px`;
}

function scheduleHomeGuideReposition() {
  if (!homeGuideOpen) return;
  if (homeGuideRepositionRaf) window.cancelAnimationFrame(homeGuideRepositionRaf);
  homeGuideRepositionRaf = window.requestAnimationFrame(() => {
    homeGuideRepositionRaf = 0;
    positionHomeGuideCard(homeGuideCurrentTarget);
  });
}

function renderHomeGuideStep() {
  const step = HOME_GUIDE_STEPS[homeGuideStepIndex];
  const backdrop = document.getElementById("homeSpotlightBackdrop");
  const card = document.getElementById("homeSpotlightCard");
  const stepPill = document.getElementById("homeSpotlightStepPill");
  const titleEl = document.getElementById("homeSpotlightTitle");
  const copyEl = document.getElementById("homeSpotlightCopy");
  const previewEl = document.getElementById("homeSpotlightPreview");
  const dotsEl = document.getElementById("homeSpotlightDots");
  const backBtn = document.getElementById("homeSpotlightBackBtn");
  const nextBtn = document.getElementById("homeSpotlightNextBtn");

  if (!step || !backdrop || !card) return;

  clearHomeGuideHighlights();
  if (homeGuidePositionTimer) {
    window.clearTimeout(homeGuidePositionTimer);
    homeGuidePositionTimer = 0;
  }

  stepPill.textContent = step.pill;
  titleEl.textContent = step.title;
  copyEl.textContent = step.copy;

  if (step.previewHtml) {
    previewEl.innerHTML = step.previewHtml;
    previewEl.hidden = false;
  } else {
    previewEl.innerHTML = "";
    previewEl.hidden = true;
  }

  dotsEl.innerHTML = HOME_GUIDE_STEPS.map(
    (_, idx) => `<span class="spotlight-dot ${idx === homeGuideStepIndex ? "active" : ""}"></span>`
  ).join("");

  backBtn.hidden = homeGuideStepIndex === 0;
  nextBtn.textContent = homeGuideStepIndex === HOME_GUIDE_STEPS.length - 1 ? "Got it!" : "Next →";

  const target =
    document.querySelector(step.targetSelector) ||
    (step.fallbackSelector ? document.querySelector(step.fallbackSelector) : null);

  homeGuideCurrentTarget = target;

  if (target) {
    const elevateTarget = step.elevateSelector ? target.closest(step.elevateSelector) || document.querySelector(step.elevateSelector) : null;
    if (elevateTarget) elevateTarget.classList.add("home-guide-elevated");
    target.classList.add("home-guide-highlight");

    if (step.secondarySelector) {
      const sec = document.querySelector(step.secondarySelector);
      const secElev = step.secondaryElevateSelector ? document.querySelector(step.secondaryElevateSelector) : null;
      if (secElev) secElev.classList.add("home-guide-elevated");
      if (sec) sec.classList.add("home-guide-highlight");
    }

    const rect = target.getBoundingClientRect();
    if (rect.top < 72 || rect.bottom > window.innerHeight - 160) {
      const desiredTop = Math.max(0, window.scrollY + rect.top - Math.round(window.innerHeight * 0.22));
      window.scrollTo({ top: desiredTop, behavior: "smooth" });
    }
    scheduleHomeGuideReposition();
    homeGuidePositionTimer = window.setTimeout(() => positionHomeGuideCard(target), 320);
  } else {
    scheduleHomeGuideReposition();
  }
}

function openHomeGuide(startIndex = 0) {
  if (!["home", "available", "pinned"].includes(state.tab)) {
    switchTab("home");
    window.setTimeout(() => openHomeGuide(startIndex), 150);
    return;
  }
  const backdrop = document.getElementById("homeSpotlightBackdrop");
  const card = document.getElementById("homeSpotlightCard");
  if (!backdrop || !card) return;
  homeGuideStepIndex = Math.max(0, Math.min(startIndex, HOME_GUIDE_STEPS.length - 1));
  homeGuideOpen = true;
  document.body.classList.add("spotlight-active");
  backdrop.hidden = false;
  backdrop.setAttribute("aria-hidden", "false");
  card.hidden = false;
  card.setAttribute("aria-hidden", "false");
  renderHomeGuideStep();
}

function closeHomeGuide() {
  const backdrop = document.getElementById("homeSpotlightBackdrop");
  const card = document.getElementById("homeSpotlightCard");
  homeGuideOpen = false;
  homeGuideCurrentTarget = null;
  if (homeGuidePositionTimer) {
    window.clearTimeout(homeGuidePositionTimer);
    homeGuidePositionTimer = 0;
  }
  if (homeGuideRepositionRaf) {
    window.cancelAnimationFrame(homeGuideRepositionRaf);
    homeGuideRepositionRaf = 0;
  }
  localStorage.setItem("homeCardGuideSeen", "true");
  document.body.classList.remove("spotlight-active");
  clearHomeGuideHighlights();
  if (backdrop) {
    backdrop.hidden = true;
    backdrop.setAttribute("aria-hidden", "true");
  }
  if (card) {
    card.hidden = true;
    card.setAttribute("aria-hidden", "true");
  }
}

function bindHomeGuideControls() {
  const backdrop = document.getElementById("homeSpotlightBackdrop");
  const skipBtn = document.getElementById("homeSpotlightSkipBtn");
  const backBtn = document.getElementById("homeSpotlightBackBtn");
  const nextBtn = document.getElementById("homeSpotlightNextBtn");

  skipBtn?.addEventListener("click", closeHomeGuide);

  backBtn?.addEventListener("click", () => {
    if (homeGuideStepIndex > 0) {
      homeGuideStepIndex -= 1;
      renderHomeGuideStep();
    }
  });

  nextBtn?.addEventListener("click", () => {
    if (homeGuideStepIndex < HOME_GUIDE_STEPS.length - 1) {
      homeGuideStepIndex += 1;
      renderHomeGuideStep();
    } else {
      closeHomeGuide();
    }
  });

  backdrop?.addEventListener("click", closeHomeGuide);

  if (!homeGuideKeyListenerBound) {
    homeGuideKeyListenerBound = true;
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (document.body.classList.contains("drawer-open") || document.body.classList.contains("campus-drawer-open")) {
          closeAllDrawers();
          return;
        }
      }
      if (!homeGuideOpen) return;
      if (event.key === "Escape") {
        closeHomeGuide();
      } else if (event.key === "ArrowRight") {
        if (homeGuideStepIndex < HOME_GUIDE_STEPS.length - 1) {
          homeGuideStepIndex += 1;
          renderHomeGuideStep();
        } else {
          closeHomeGuide();
        }
      } else if (event.key === "ArrowLeft" && homeGuideStepIndex > 0) {
        homeGuideStepIndex -= 1;
        renderHomeGuideStep();
      }
    });
    window.addEventListener("resize", scheduleHomeGuideReposition);
    window.addEventListener("scroll", scheduleHomeGuideReposition, { passive: true });
  }
}

function maybeAutoOpenHomeGuide() {
  if (homeGuideAutoChecked || state.tab !== "home") return;
  homeGuideAutoChecked = true;
  const forceGuide = new URLSearchParams(window.location.search).get("guide") === "1";
  const alreadySeen = localStorage.getItem("homeCardGuideSeen") === "true";
  if (forceGuide || !alreadySeen) {
    window.setTimeout(() => openHomeGuide(0), 450);
  }
}

/* =========================================================
   EVENTS (EventPage.dart -> EventDetailPage.dart)
========================================================= */
function renderEventCategoriesView() {
  const view = document.getElementById("view");
  view.innerHTML = `
    <div class="event-categories-grid">
      <button type="button" class="event-category-card" id="univEventsBtn">
        <div class="event-category-media">
          <img src="/static/assets/images/university_event.jpeg" alt="University Events">
        </div>
        <div class="event-category-title">University</div>
      </button>

      <button type="button" class="event-category-card" data-coming-soon="Student Hosted">
        <div class="event-category-media">
          <div class="event-category-fallback">🎉</div>
        </div>
        <div class="event-category-title">Student Hosted</div>
      </button>

      <button type="button" class="event-category-card align-right" data-coming-soon="Artist Concerts">
        <div class="event-category-media">
          <div class="event-category-fallback">🎤</div>
        </div>
        <div class="event-category-title">Artist Concerts</div>
      </button>
    </div>
  `;

  document.getElementById("univEventsBtn").addEventListener("click", () => {
    state.eventView = "university";
    renderStudentShell();
    renderUniversityEventsView();
  });

  view.querySelectorAll("[data-coming-soon]").forEach((btn) => {
    btn.addEventListener("click", () => {
      toast(`${btn.dataset.comingSoon} events are coming soon!`);
    });
  });
}

async function renderUniversityEventsView() {
  const view = document.getElementById("view");
  view.innerHTML = `
    <div class="filters-row">
      <button type="button" class="text-button" id="backToEventCats">‹ Back to Event Categories</button>
      <button type="button" class="text-button" id="refreshEventsBtn">↻ Refresh</button>
    </div>
    <div class="house-grid" id="eventResults">
      <div class="state-panel"><div><strong>Loading University Events…</strong>Connecting to KLENO.</div></div>
    </div>
  `;

  document.getElementById("backToEventCats").addEventListener("click", () => {
    state.eventView = "categories";
    renderStudentShell();
    renderEventCategoriesView();
  });
  document.getElementById("refreshEventsBtn").addEventListener("click", loadUniversityEvents);
  await loadUniversityEvents();
}

async function loadUniversityEvents() {
  const container = document.getElementById("eventResults");
  if (!container) return;
  try {
    const params = new URLSearchParams({ student_id: session.userId, page: "1", limit: "20" });
    const response = await apiFetch(`/event/${encodeURIComponent(session.university)}/list?${params}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || `Server returned ${response.status}`);

    const events = Array.isArray(body) ? body : (body.data || []);
    if (!events.length) {
      container.innerHTML = `<div class="state-panel"><div><strong>No events found</strong>University events will appear here when posted.</div></div>`;
      return;
    }

    container.innerHTML = events
      .map((ev) => {
        const eventId = ev.event_id || ev.id || "";
        const img = ev.image_url || "/static/assets/images/university_event.jpeg";
        return `
          <article class="flutter-house-card" data-event-id="${escapeHtml(eventId)}">
            ${imageMarkup(img, ev.title || "Event", "📅")}
            <div class="card-overlay-bar">
              <div class="card-overlay-info">
                <h3 class="card-overlay-title">${escapeHtml(ev.title || "University Event")}</h3>
                <p class="card-overlay-price">📅 ${escapeHtml(ev.date || "TBA")} ${escapeHtml(ev.time || "")}</p>
                <p class="card-overlay-location">📍 ${escapeHtml(ev.location || "Campus")}</p>
              </div>
              <div class="overlay-action-col">
                <button type="button" class="mini-circle-btn google" data-ev-google="${escapeHtml(eventId)}" title="Google Maps Directions">
                  <img src="/static/assets/icons/direction.png" alt="Google Maps">
                </button>
                <button type="button" class="mini-circle-btn yango" data-ev-yango="${escapeHtml(eventId)}" title="Yango Ride">
                  <img src="/static/assets/icons/yango.png" alt="Yango">
                </button>
              </div>
            </div>
          </article>`;
      })
      .join("");

    container.querySelectorAll("[data-ev-google]").forEach((btn) =>
      btn.addEventListener("click", () => openEntityDirections("event", btn.dataset.evGoogle, "google"))
    );
    container.querySelectorAll("[data-ev-yango]").forEach((btn) =>
      btn.addEventListener("click", () => openEntityDirections("event", btn.dataset.evYango, "yango"))
    );
  } catch (error) {
    container.innerHTML = `<div class="state-panel"><div><strong>Could not load events</strong>${escapeHtml(error.message)}</div></div>`;
  }
}

/* =========================================================
   STORES (StorePage.dart with cluster logic + Google/Yango)
========================================================= */
async function renderStoreView() {
  const view = document.getElementById("view");
  view.innerHTML = `
    <div class="filters-row">
      <span style="font-weight:700;font-size:15px;">Nearby Stores (${escapeHtml(session.university)})</span>
      <button type="button" class="text-button" id="refreshStoresBtn">↻ Refresh</button>
    </div>
    <div class="house-grid" id="storeResults">
      <div class="state-panel"><div><strong>Loading Nearby Stores…</strong>Connecting to KLENO.</div></div>
    </div>
  `;
  document.getElementById("refreshStoresBtn").addEventListener("click", loadStores);
  await loadStores();
}

async function loadStores() {
  const container = document.getElementById("storeResults");
  if (!container) return;
  try {
    const uni = session.university;
    const isClustered = STORE_CLUSTERS[uni] && STORE_CLUSTERS[uni].length > 1;
    const endpoint = isClustered ? `/store/cluster/${encodeURIComponent(uni)}` : `/store/${encodeURIComponent(uni)}`;
    const params = new URLSearchParams({ student_id: session.userId, page: "1", limit: "20" });

    const response = await apiFetch(`${endpoint}?${params}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || `Server returned ${response.status}`);

    const stores = Array.isArray(body.data) ? body.data : [];
    if (!stores.length) {
      container.innerHTML = `<div class="state-panel"><div><strong>No stores found</strong>Nearby student stores will appear here.</div></div>`;
      return;
    }

    container.innerHTML = stores
      .map((store) => {
        const storeUni = store.university || uni;
        return `
          <article class="flutter-house-card">
            ${imageMarkup(store.image_url, store.name || "Store", "🏪")}
            <div class="card-overlay-bar">
              <div class="card-overlay-info">
                <h3 class="card-overlay-title">${escapeHtml(store.name || "Nearby Store")}</h3>
                <p class="card-overlay-price">${escapeHtml(store.type || "Store")}</p>
                <p class="card-overlay-location">${escapeHtml(store.details || "")}</p>
              </div>
              <div class="overlay-action-col">
                <button type="button" class="mini-circle-btn google" data-store-google="${escapeHtml(store.id)}" data-store-uni="${escapeHtml(storeUni)}" title="Google Maps Directions">
                  <img src="/static/assets/icons/direction.png" alt="Google Maps">
                </button>
                <button type="button" class="mini-circle-btn yango" data-store-yango="${escapeHtml(store.id)}" data-store-uni="${escapeHtml(storeUni)}" title="Yango Ride">
                  <img src="/static/assets/icons/yango.png" alt="Yango">
                </button>
              </div>
            </div>
          </article>`;
      })
      .join("");

    container.querySelectorAll("[data-store-google]").forEach((btn) =>
      btn.addEventListener("click", () =>
        openEntityDirections("store", btn.dataset.storeGoogle, "google", btn.dataset.storeUni)
      )
    );
    container.querySelectorAll("[data-store-yango]").forEach((btn) =>
      btn.addEventListener("click", () =>
        openEntityDirections("store", btn.dataset.storeYango, "yango", btn.dataset.storeUni)
      )
    );
  } catch (error) {
    container.innerHTML = `<div class="state-panel"><div><strong>Could not load stores</strong>${escapeHtml(error.message)}</div></div>`;
  }
}

async function openEntityDirections(kind, entityId, provider, overrideUni) {
  if (!entityId) return toast("Missing item ID for directions.");
  const uni = overrideUni || session.university;

  if (provider === "yango") {
    toast("Opening Yango…");
    try {
      const pos = getCachedPosition(600000) || (await requestCurrentPosition());
      const query = new URLSearchParams({
        student_id: session.userId,
        current_lat: String(pos.latitude),
        current_lon: String(pos.longitude),
        secure: "true",
      });
      const response = await apiFetch(
        `/${kind}/${encodeURIComponent(uni)}/${encodeURIComponent(entityId)}/directions/yango?${query}`
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Could not load directions.");

      const appLink = resolveRouteUrl(data.link || data.app_link || data.browser_link || "");
      const liteLink = resolveRouteUrl(data.lite_link || "");
      const targetUrl = isLegacyYangoBrowser() ? (liteLink || appLink) : (appLink || liteLink);
      if (!targetUrl) throw new Error("No Yango link returned.");
      const win = window.open(targetUrl, "_blank");
      if (!win || win.closed) {
        window.location.href = targetUrl;
      }
    } catch (error) {
      toast(error.message || "Could not open Yango directions.");
    }
    return;
  }

  toast("Getting Google Maps route…");
  try {
    const pos = await requestCurrentPosition();
    const query = new URLSearchParams({
      student_id: session.userId,
      current_lat: String(pos.latitude),
      current_lon: String(pos.longitude),
    });
    const response = await apiFetch(
      `/${kind}/${encodeURIComponent(uni)}/${encodeURIComponent(entityId)}/directions/${provider}?${query}`
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Could not load directions.");

    const link = data.link;
    if (!link) throw new Error("No directions link returned.");
    openExternalLink(link);
  } catch (error) {
    toast(error.message || "Could not open directions.");
  }
}

/* =========================================================
   NOTIFICATIONS (NotificationPage.dart)
========================================================= */
function notificationCategoryMeta(category) {
  const cat = String(category || "").toLowerCase();
  if (cat === "boardinghouse") return { label: "Boarding House", icon: "home", cls: "cat-boardinghouse" };
  if (cat === "university") return { label: "Campus Event", icon: "events", cls: "cat-university" };
  if (cat === "payment") return { label: "Payment", icon: "premium", cls: "cat-payment" };
  return { label: "KLENO Update", icon: "notifications", cls: "cat-boardinghouse" };
}

function formatRelativeTime(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";
  const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : `${text}Z`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return text.slice(0, 16).replace("T", " ");
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return text.slice(0, 10);
}

async function renderNotificationsView() {
  const view = document.getElementById("view");
  const activeMeta = universityMeta(session.university || state.university);
  const filterTabs = [
    ["all", "All"],
    ["unread", "Unread"],
    ["boardinghouse", "Boarding Houses"],
    ["university", "Events"],
    ["payment", "Payments"],
  ];

  view.innerHTML = `
    <div class="notifications-hero">
      <div>
        <h2>Notifications</h2>
        <p class="notifications-sub" id="notificationsSub">${state.unreadNotifCount > 0 ? `${state.unreadNotifCount} unread` : "All caught up"} · ${escapeHtml(activeMeta.short)}</p>
      </div>
      <div class="notifications-actions">
        <button type="button" class="notif-pill-btn" id="markAllReadBtn" ${state.unreadNotifCount > 0 ? "" : "disabled"}>✓ Mark all read</button>
        <button type="button" class="notif-pill-btn" id="sortNotesBtn">⇅ ${state.notificationSortDesc ? "Newest" : "Oldest"}</button>
        <button type="button" class="notif-pill-btn" id="refreshNotesBtn">↻ Refresh</button>
      </div>
    </div>

    <div class="notif-filter-row" id="notifFilterRow">
      ${filterTabs
        .map(
          ([key, label]) => `
          <button type="button" class="filter-chip ${state.notificationFilter === key ? "active" : ""}" data-notif-filter="${key}">
            ${state.notificationFilter === key ? "✓ " : ""}${label}
          </button>`
        )
        .join("")}
    </div>

    <div id="notificationsList">
      <div class="state-panel"><div><strong>Loading notifications…</strong>Connecting to KLENO.</div></div>
    </div>
  `;

  document.getElementById("markAllReadBtn").addEventListener("click", markAllNotificationsRead);
  document.getElementById("sortNotesBtn").addEventListener("click", () => {
    state.notificationSortDesc = !state.notificationSortDesc;
    document.getElementById("sortNotesBtn").textContent = `⇅ ${state.notificationSortDesc ? "Newest" : "Oldest"}`;
    drawNotifications();
  });
  document.getElementById("refreshNotesBtn").addEventListener("click", loadNotifications);
  view.querySelectorAll("[data-notif-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.notificationFilter = btn.dataset.notifFilter || "all";
      view.querySelectorAll("[data-notif-filter]").forEach((el) => {
        const active = el.dataset.notifFilter === state.notificationFilter;
        el.classList.toggle("active", active);
        const base = filterTabs.find(([k]) => k === el.dataset.notifFilter)?.[1] || "";
        el.textContent = `${active ? "✓ " : ""}${base}`;
      });
      drawNotifications();
    });
  });

  await loadNotifications();
}

function updateNotificationBadges() {
  const count = state.unreadNotifCount || 0;
  for (const [id, cap] of [["topNotifBadge", 9], ["menuNotifBadge", 9], ["drawerNotifBadge", 99]]) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.hidden = count <= 0;
    el.textContent = count > cap ? `${cap}+` : String(count);
  }
  const sub = document.getElementById("notificationsSub");
  if (sub) {
    const activeMeta = universityMeta(session.university || state.university);
    sub.textContent = `${count > 0 ? `${count} unread` : "All caught up"} · ${activeMeta.short}`;
  }
  const markAllBtn = document.getElementById("markAllReadBtn");
  if (markAllBtn) markAllBtn.disabled = count <= 0;
}

function seenNotifStorageKey() {
  return `kleno_seen_notifs_${session.userId || "anon"}`;
}

function getSeenNotifIds() {
  try {
    const raw = localStorage.getItem(seenNotifStorageKey());
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch (_) {
    return new Set();
  }
}

function saveSeenNotifIds(seenSet) {
  try {
    const trimmed = Array.from(seenSet).slice(-120);
    localStorage.setItem(seenNotifStorageKey(), JSON.stringify(trimmed));
  } catch (_) {
    /* ignore storage limits */
  }
}

async function markNotificationRead(notificationId) {
  if (!notificationId || !session.university || !session.userId) return;
  const note = state.notifications.find((n) => String(n.id) === String(notificationId));
  if (note && !note.read) {
    note.read = true;
    state.unreadNotifCount = Math.max(0, state.notifications.filter((n) => !n.read).length);
    updateNotificationBadges();
    if (state.tab === "notifications") drawNotifications();
  }
  try {
    await apiFetch(
      `/notification/${encodeURIComponent(session.university)}/${encodeURIComponent(notificationId)}/read?${new URLSearchParams({ student_id: session.userId })}`,
      { method: "PUT" }
    );
  } catch (_) {
    /* ignore transient mark-read failures */
  }
}

async function markAllNotificationsRead() {
  const unread = state.notifications.filter((n) => n && n.id && !n.read);
  if (!unread.length) return;
  unread.forEach((n) => {
    n.read = true;
  });
  state.unreadNotifCount = 0;
  updateNotificationBadges();
  if (state.tab === "notifications") drawNotifications();
  await Promise.allSettled(
    unread.map((n) =>
      apiFetch(
        `/notification/${encodeURIComponent(session.university)}/${encodeURIComponent(n.id)}/read?${new URLSearchParams({ student_id: session.userId })}`,
        { method: "PUT" }
      )
    )
  );
  toast("All notifications marked as read.");
}

function openNotificationTarget(note) {
  if (!note) return;
  if (note.id) markNotificationRead(note.id);
  if (note.boardinghouse_id) {
    const params = new URLSearchParams({
      id: String(note.boardinghouse_id),
      university: note.university || state.university || session.university,
      student_id: session.userId,
    });
    window.location.href = `/detail.html?${params.toString()}`;
    return;
  }
  if (note.category === "university" || note.event_id) {
    switchTab("events");
    return;
  }
  switchTab("notifications");
}

function showLiveNotificationPopup(note) {
  if (!note) return;
  document.getElementById("liveNotifPopup")?.remove();

  const meta = notificationCategoryMeta(note.category);
  const rel = formatRelativeTime(note.timestamp || note.created_at) || "Just now";
  const popup = document.createElement("aside");
  popup.id = "liveNotifPopup";
  popup.className = "live-notif-popup";
  popup.setAttribute("role", "alert");
  popup.innerHTML = `
    <div class="live-notif-icon">${navIcon(meta.icon)}</div>
    <div class="live-notif-content">
      <div class="live-notif-top">
        <span class="live-notif-tag">${escapeHtml(meta.label)}</span>
        <span class="live-notif-time">${escapeHtml(rel)}</span>
      </div>
      <h4>${escapeHtml(note.title || "KLENO Update")}</h4>
      <p>${escapeHtml(note.body || note.message || "Tap View to check details.")}</p>
    </div>
    <div class="live-notif-actions">
      <button type="button" class="live-notif-close" aria-label="Dismiss">✕</button>
      <button type="button" class="live-notif-view">View →</button>
    </div>
  `;
  document.body.appendChild(popup);
  requestAnimationFrame(() => popup.classList.add("show"));

  const timer = window.setTimeout(() => popup.remove(), 9000);
  popup.querySelector(".live-notif-close")?.addEventListener("click", () => {
    window.clearTimeout(timer);
    popup.remove();
  });
  popup.querySelector(".live-notif-view")?.addEventListener("click", () => {
    window.clearTimeout(timer);
    popup.remove();
    openNotificationTarget(note);
  });
}

async function pollNotifications(initial = false) {
  if (!session.university || !session.userId) return;
  if (!initial && document.hidden) return;
  try {
    const params = new URLSearchParams({ student_id: session.userId, page: "1", limit: "20" });
    const response = await apiFetch(`/notification/${encodeURIComponent(session.university)}?${params}`);
    if (!response.ok) return;
    const body = await response.json().catch(() => ({}));
    const list = Array.isArray(body.data) ? body.data : [];
    state.notifications = list;
    state.unreadNotifCount = list.filter((n) => !n.read).length;
    updateNotificationBadges();

    const seen = getSeenNotifIds();
    const unseen = list.filter((n) => n && n.id && !seen.has(String(n.id)));
    for (const n of list) {
      if (n && n.id) seen.add(String(n.id));
    }
    saveSeenNotifIds(seen);

    if (initial) {
      const twoMinsAgo = Date.now() - 2 * 60 * 1000;
      const veryRecent = unseen.find((n) => {
        if (n.read) return false;
        const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(String(n.timestamp || "")) ? String(n.timestamp) : `${n.timestamp}Z`;
        const parsed = Date.parse(iso);
        return Number.isFinite(parsed) && parsed >= twoMinsAgo;
      });
      if (veryRecent) showLiveNotificationPopup(veryRecent);
    } else if (unseen.length) {
      const freshUnread = unseen.find((n) => !n.read) || unseen[0];
      showLiveNotificationPopup(freshUnread);
      if (state.tab === "notifications") drawNotifications();
    }
  } catch (_) {
    /* ignore background poll failures */
  }
}

async function loadNotifications() {
  const container = document.getElementById("notificationsList");
  if (!container) return;
  try {
    const params = new URLSearchParams({ student_id: session.userId, page: "1", limit: "30" });
    const response = await apiFetch(`/notification/${encodeURIComponent(session.university)}?${params}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || `Server returned ${response.status}`);
    state.notifications = Array.isArray(body.data) ? body.data : [];
    state.unreadNotifCount = state.notifications.filter((n) => !n.read).length;
    updateNotificationBadges();
    const seen = getSeenNotifIds();
    for (const n of state.notifications) {
      if (n && n.id) seen.add(String(n.id));
    }
    saveSeenNotifIds(seen);
    drawNotifications();
  } catch (error) {
    container.innerHTML = `<div class="state-panel"><div><strong>Could not load notifications</strong>${escapeHtml(error.message)}</div></div>`;
  }
}

function drawNotifications() {
  const container = document.getElementById("notificationsList");
  if (!container) return;

  const filtered = state.notifications.filter((note) => {
    if (state.notificationFilter === "unread") return !note.read;
    if (state.notificationFilter === "all") return true;
    return String(note.category || "").toLowerCase() === state.notificationFilter;
  });

  if (!filtered.length) {
    const emptyTitle = state.notificationFilter === "all" ? "No notifications yet" : "No matching notifications";
    const emptySub = state.notificationFilter === "unread"
      ? "You have read all your notifications."
      : "Boarding house & campus updates will appear here.";
    container.innerHTML = `<div class="state-panel"><div><strong>${emptyTitle}</strong>${emptySub}</div></div>`;
    return;
  }

  const ordered = state.notificationSortDesc ? [...filtered] : [...filtered].reverse();
  container.innerHTML = ordered
    .map((note) => {
      const meta = notificationCategoryMeta(note.category);
      const timeLabel = formatRelativeTime(note.timestamp || note.created_at);
      const updates = note.structured_updates && typeof note.structured_updates === "object"
        ? Object.entries(note.structured_updates).slice(0, 4)
        : [];
      const ctaLabel = note.boardinghouse_id
        ? "View boarding house →"
        : (note.category === "university" || note.event_id)
          ? "View event →"
          : "";

      return `
        <article class="notification-card ${note.read ? "" : "unread"}" data-note-id="${escapeHtml(note.id || "")}">
          <div class="notification-bell ${meta.cls}">${navIcon(meta.icon)}</div>
          <div class="notification-body">
            <div class="notif-meta-row">
              <span class="notif-category-pill ${meta.cls}">${escapeHtml(meta.label)}</span>
              ${note.read ? "" : `<span class="notif-unread-dot" aria-label="Unread"></span>`}
              <span class="notification-time">${escapeHtml(timeLabel)}</span>
            </div>
            <h3>${escapeHtml(note.title || meta.label)}</h3>
            <p>${escapeHtml(note.body || note.message || note.description || "You have a new update.")}</p>
            ${
              updates.length
                ? `<div class="notif-tags">${updates
                    .map(([k, v]) => `<span class="notif-tag">${escapeHtml(String(k))}: ${escapeHtml(String(v))}</span>`)
                    .join("")}</div>`
                : ""
            }
            ${ctaLabel ? `<span class="notif-cta">${escapeHtml(ctaLabel)}</span>` : ""}
          </div>
        </article>
      `;
    })
    .join("");

  container.querySelectorAll("[data-note-id]").forEach((card) => {
    card.addEventListener("click", () => {
      const note = state.notifications.find((n) => String(n.id) === card.dataset.noteId);
      if (note) openNotificationTarget(note);
    });
  });
}

/* =========================================================
   PROXY LOCATION (ProxyLocationPage.dart Radar + Scan + Alert)
========================================================= */
function renderProxyView() {
  const view = document.getElementById("view");
  let bodyMarkup = "";

  if (state.proxyScanning) {
    bodyMarkup = `
      <div class="proxy-center-state">
        <div class="radar-wrap">
          <div class="radar-ring r1"></div>
          <div class="radar-ring r2"></div>
          <div class="radar-ring r3"></div>
          <div class="radar-ring r4"></div>
          <div class="radar-sweep"></div>
        </div>
        <p style="color:rgba(255,255,255,0.85);font-size:14px;">Scanning nearby boarding houses…</p>
      </div>
    `;
  } else if (state.proxyShowListings) {
    bodyMarkup = `
      <h2 style="margin:0 0 12px;font-size:18px;">Nearby Boarding Houses:</h2>
      ${
        state.proxyHouses.length
          ? `<div class="house-grid" id="proxyGrid">${state.proxyHouses.map((h) => renderFlutterHouseCard(h)).join("")}</div>`
          : `<div class="state-panel" style="background:rgba(255,255,255,0.08);color:#fff;border-color:rgba(255,255,255,0.2);">
              <div><strong style="color:#fff;">No nearby boarding houses found</strong>Try scanning again from another spot.</div>
            </div>`
      }
    `;
  } else {
    bodyMarkup = `
      <div class="proxy-center-state">
        <div style="font-size:42px;opacity:0.85;">◎</div>
        <p style="color:rgba(255,255,255,0.75);font-size:14px;">Ready to scan nearby boarding houses…</p>
      </div>
    `;
  }

  view.innerHTML = `
    <div class="proxy-stage">
      ${bodyMarkup}
    </div>
    <div class="proxy-fab-stack">
      <button type="button" class="proxy-fab-btn alert" id="proxyAlertBtn" title="Send nearby alert to landlords">
        <img src="/static/assets/icons/alert.png" alt="Alert">
      </button>
      <button type="button" class="proxy-fab-btn scan" id="proxyScanBtn" title="Scan nearby boarding houses">
        <img src="/static/assets/icons/scan.png" alt="Scan">
      </button>
    </div>
  `;

  if (state.proxyShowListings && state.proxyHouses.length) {
    bindHouseCardEvents(document.getElementById("proxyGrid"), state.proxyHouses);
  }

  document.getElementById("proxyScanBtn").addEventListener("click", startProxyScan);
  document.getElementById("proxyAlertBtn").addEventListener("click", sendProxyAlert);
}

async function startProxyScan() {
  if (state.proxyScanning) return;
  let pos;
  try {
    pos = await requestCurrentPosition();
  } catch (error) {
    toast(error.message || "Location permission is needed to scan nearby boarding houses.");
    return;
  }

  state.proxyScanning = true;
  state.proxyShowListings = false;
  renderProxyView();

  try {
    const query = new URLSearchParams({
      use_profile_location: "false",
      current_lat: String(pos.latitude),
      current_lon: String(pos.longitude),
      page: "1",
      limit: "20",
    });
    const response = await apiFetch(
      `/fine_me/${encodeURIComponent(session.university)}/${encodeURIComponent(session.userId)}/nearby?${query}`
    );
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || `Server returned ${response.status}`);

    state.proxyHouses = Array.isArray(body.data) ? body.data : [];
    if (!state.proxyHouses.length && body.reason) {
      toast(body.reason);
    }
  } catch (error) {
    toast(error.message || "Scan failed.");
    state.proxyHouses = [];
  } finally {
    window.setTimeout(() => {
      state.proxyScanning = false;
      state.proxyShowListings = true;
      if (state.tab === "proxy") renderProxyView();
    }, 1200);
  }
}

async function sendProxyAlert() {
  toast("Landlord proximity alert requires stored profile location & premium access.");
}

/* =========================================================
   YEARBOOK (YearbookHomePage.dart + UserProfilePage.dart)
========================================================= */
async function renderYearbookView() {
  const view = document.getElementById("view");
  view.innerHTML = `
    <div class="filters-row">
      <span style="font-weight:700;font-size:15px;">Campus Yearbook</span>
      <button type="button" class="text-button" id="refreshYearbookBtn">↻ Refresh</button>
    </div>
    <div id="yearbookContainer">
      <div class="state-panel"><div><strong>Loading Yearbook…</strong>Connecting to KLENO.</div></div>
    </div>
  `;
  document.getElementById("refreshYearbookBtn").addEventListener("click", loadYearbook);
  await loadYearbook();
}

async function loadYearbook() {
  const container = document.getElementById("yearbookContainer");
  if (!container) return;

  try {
    const response = await apiFetch(`/yearbook/profile/feed/homepage_extended?limit=20`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || `Server returned ${response.status}`);

    const items = Array.isArray(body.items) ? body.items : (Array.isArray(body.data) ? body.data : []);
    const cards = [];

    for (const item of items) {
      if (Array.isArray(item.students)) {
        for (const student of item.students) {
          for (const photo of student.photo_urls || []) {
            cards.push({
              name: student.name || student.student_id || "Student",
              studentId: student.student_id || "",
              programme: item.title || "Campus Event",
              photo,
              likes: student.likes_count || 0,
              eventId: item.event_id || "",
            });
          }
        }
      } else if (item.photo_url || item.photo) {
        cards.push({
          name: item.name || "Student",
          studentId: item.student_id || "",
          programme: item.programme || "Yearbook",
          photo: item.photo_url || item.photo,
          likes: item.likes_count || 0,
          eventId: item.event_id || "",
        });
      }
    }

    state.yearbookCards = cards;
    if (!cards.length) {
      container.innerHTML = `<div class="state-panel"><div><strong>No yearbook moments yet</strong>Student event photos will appear here.</div></div>`;
      return;
    }

    container.innerHTML = `
      <div class="yearbook-grid">
        ${cards
          .map(
            (card, idx) => `
            <article class="flutter-yearbook-card" data-yb-index="${idx}">
              ${imageMarkup(card.photo, card.name, "🎓")}
              <div class="yearbook-top-user">
                <img class="yearbook-avatar" src="/static/assets/icons/user.png" alt="">
                <span class="yearbook-username">${escapeHtml(card.name)}</span>
              </div>
              <div class="yearbook-likes">
                <span class="heart">♥</span>
                <span>${card.likes}</span>
              </div>
            </article>`
          )
          .join("")}
      </div>
    `;

    container.querySelectorAll("[data-yb-index]").forEach((el) => {
      el.addEventListener("click", () => openYearbookProfile(cards[Number(el.dataset.ybIndex)]));
    });
  } catch (error) {
    container.innerHTML = `<div class="state-panel"><div><strong>Could not load yearbook</strong>${escapeHtml(error.message)}</div></div>`;
  }
}

function openYearbookProfile(card) {
  if (!card) return;
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="Yearbook Profile">
      <div class="modal-header">
        <h3>${escapeHtml(card.name)}</h3>
        <button type="button" class="icon-button" id="closeModalBtn" aria-label="Close">✕</button>
      </div>
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:14px;">
        <img src="/static/assets/icons/user.png" alt="" style="width:64px;height:64px;border-radius:50%;background:#E8F1F5;padding:8px;">
        <div>
          <div style="font-weight:700;font-size:16px;">${escapeHtml(card.programme)}</div>
          <div style="color:#6B7280;font-size:13px;">University: ${escapeHtml(session.university)}</div>
          ${card.studentId ? `<div style="color:#6B7280;font-size:13px;">Student ID: ${escapeHtml(card.studentId)}</div>` : ""}
        </div>
      </div>
      <div style="border-radius:14px;overflow:hidden;max-height:360px;background:#E8F1F5;">
        ${imageMarkup(card.photo, card.name, "🎓")}
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.remove();
  });
  modal.querySelector("#closeModalBtn").addEventListener("click", () => modal.remove());
}

/* =========================================================
   NON-STUDENT ROLES (AdminHome / LandlordHome / UnionHome)
========================================================= */
function renderAdminDashboard() {
  document.title = "Admin Dashboard | KLENO";
  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <span class="topbar-title">Admin Dashboard</span>
        <span class="topbar-spacer"></span>
        <button type="button" class="topbar-pill" id="adminLogoutBtn">Sign Out</button>
      </header>
      <main class="content">
        <button type="button" class="admin-card" id="adminAssignBtn">
          <span class="admin-card-icon">🏠</span>
          <span class="admin-card-copy">
            <strong>Assign Boarding House</strong>
            <span>Add new boarding houses for landlords</span>
          </span>
          <span>›</span>
        </button>
        <button type="button" class="admin-card" id="adminEventsBtn">
          <span class="admin-card-icon">📅</span>
          <span class="admin-card-copy">
            <strong>Create Events</strong>
            <span>Create scoped or global events (Yearbook &amp; Campus)</span>
          </span>
          <span>›</span>
        </button>
        <button type="button" class="admin-card" id="adminNotifyBtn">
          <span class="admin-card-icon">🔔</span>
          <span class="admin-card-copy">
            <strong>Send Notifications</strong>
            <span>Broadcast to all users or categories</span>
          </span>
          <span>›</span>
        </button>
        <button type="button" class="admin-card" id="adminLogsBtn">
          <span class="admin-card-icon">📋</span>
          <span class="admin-card-copy">
            <strong>View Audit Logs</strong>
            <span>Review all admin activities</span>
          </span>
          <span>›</span>
        </button>
      </main>
    </div>
    <div class="toast" id="toast" role="status"></div>
  `;

  document.getElementById("adminLogoutBtn").addEventListener("click", () => {
    clearSession();
    window.location.href = "/login.html";
  });

  document.getElementById("adminLogsBtn").addEventListener("click", async () => {
    try {
      const res = await apiFetch("/users/admin/audit_logs");
      const data = await res.json();
      openSimpleModal("Audit Logs", `<pre style="white-space:pre-wrap;font-size:12px;">${escapeHtml(JSON.stringify(data, null, 2))}</pre>`);
    } catch (err) {
      toast(err.message || "Failed to load audit logs.");
    }
  });

  document.getElementById("adminEventsBtn").addEventListener("click", () => {
    openAdminFormModal("Create Event", [
      { id: "uni", label: "University (UNZAM, CUZM, CUZMED, CHRESO, UNILUSM)", value: "UNZAM" },
      { id: "title", label: "Event Title" },
      { id: "date", label: "Date (YYYY-MM-DD)" },
      { id: "time", label: "Time (HH:MM)" },
    ], async (vals) => {
      const res = await apiFetch(`/event/${encodeURIComponent(vals.uni)}/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: vals.title,
          date: vals.date,
          time: vals.time,
          event_type: "university",
          category: "event",
          created_by: "admin",
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      toast("Event created successfully!");
    });
  });

  document.getElementById("adminNotifyBtn").addEventListener("click", () => {
    openAdminFormModal("Send Notification", [
      { id: "uni", label: "University (UNZAM, CUZM, CUZMED, CHRESO, UNILUSM)", value: "UNZAM" },
      { id: "category", label: "Category (university, party, boardinghouse)", value: "university" },
      { id: "title", label: "Notification Title" },
      { id: "body", label: "Notification Message" },
    ], async (vals) => {
      const res = await apiFetch(
        `/notification/${encodeURIComponent(vals.uni)}/${encodeURIComponent(vals.category)}/send`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: vals.title,
            body: vals.body,
            target_topic: `${vals.category}_${vals.uni}`,
          }),
        }
      );
      if (!res.ok) throw new Error(await res.text());
      toast("Notification sent successfully!");
    });
  });

  document.getElementById("adminAssignBtn").addEventListener("click", () => {
    openAdminFormModal("Assign Boarding House", [
      { id: "uni", label: "University", value: "UNZAM" },
      { id: "name", label: "Boarding House Name" },
      { id: "location", label: "Region / Location" },
      { id: "amenities", label: "Amenities (comma separated)" },
    ], async (vals) => {
      const res = await apiFetch("/boardinghouse/admin/assign_boardinghouse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: vals.name,
          location: vals.location,
          amenities: vals.amenities.split(",").map((s) => s.trim()).filter(Boolean),
          universities: [vals.uni],
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      toast("Boarding house assigned successfully!");
    });
  });
}

function openSimpleModal(title, htmlBody) {
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="icon-button" id="closeSimpleModal">✕</button>
      </div>
      <div>${htmlBody}</div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector("#closeSimpleModal").addEventListener("click", () => modal.remove());
  modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
}

function openAdminFormModal(title, fields, onSubmit) {
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="icon-button" id="closeAdminModal">✕</button>
      </div>
      <form id="adminModalForm">
        ${fields
          .map(
            (f) => `
          <div class="form-field">
            <label for="f_${f.id}">${escapeHtml(f.label)}</label>
            <input id="f_${f.id}" value="${escapeHtml(f.value || "")}" required>
          </div>`
          )
          .join("")}
        <button type="submit" class="primary-button">Submit</button>
      </form>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector("#closeAdminModal").addEventListener("click", () => modal.remove());
  modal.querySelector("#adminModalForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const values = {};
    for (const f of fields) values[f.id] = modal.querySelector(`#f_${f.id}`).value.trim();
    try {
      await onSubmit(values);
      modal.remove();
    } catch (err) {
      toast(err.message || "Request failed.");
    }
  });
}

function renderSimpleRoleHome(title, greeting) {
  document.title = `${title} | KLENO`;
  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <span class="topbar-title">${escapeHtml(title)}</span>
        <span class="topbar-spacer"></span>
        <button type="button" class="topbar-pill" id="roleLogoutBtn">Sign Out</button>
      </header>
      <main class="content">
        <div class="state-panel" style="min-height:60vh;">
          <div>
            <strong>${escapeHtml(greeting)}</strong>
            You are signed in as ${escapeHtml(session.role)}.
          </div>
        </div>
      </main>
    </div>
  `;
  document.getElementById("roleLogoutBtn").addEventListener("click", () => {
    clearSession();
    window.location.href = "/login.html";
  });
}

/* =========================================================
   BOOT
========================================================= */
if (session.role === "admin" || session.role === "landlord") {
  renderRolePortal(session, { clearSession, apiFetch, mediaUrl, escapeHtml, toast });
} else if (session.role === "student_union") {
  renderSimpleRoleHome("Student Union Dashboard", "Welcome, Student Union!");
} else {
  renderStudentShell();
  renderCurrentView();
  loadSubscriptionStatus(true);
  loadDynamicCampuses();
  prewarmGpsCache();
  pollNotifications(true);
  window.setInterval(() => pollNotifications(false), 12000);
  window.addEventListener("pageshow", () => {
    state.subscription = loadSavedSubscription();
    updateDrawerSubscriptionUI();
    loadSubscriptionStatus(true);
  });
}
