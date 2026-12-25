import { requestCurrentPosition } from "./api.js?v=20261225-3";

const DEFAULT_CAMPUSES = [
  { code: "UNZAM", name: "UNZA Main Campus", label: "UNZAM (UNZA Main)", cluster: "kalingalinga", builtin: true },
  { code: "CUZM", name: "Cavendish Main Campus", label: "CUZM (Cavendish Main)", cluster: "cuzm", builtin: true },
  { code: "CUZMED", name: "Cavendish Medical Campus", label: "CUZMED (Cavendish Medical)", cluster: "kalingalinga", builtin: true },
  { code: "CHRESO", name: "Chreso University", label: "CHRESO (Chreso)", cluster: "kalingalinga", builtin: true },
  { code: "UNILUSM", name: "UNILUS Main Campus", label: "UNILUSM (UNILUS Main)", cluster: "kalingalinga", builtin: true },
];

const UNZA_CLUSTER = ["UNZAM", "CHRESO", "UNILUSM", "CUZMED"];

const GALLERY_TAG_OPTIONS = [
  "Exterior",
  "Single Room",
  "2 Shared",
  "3 Shared",
  "4 Shared",
  "5 Shared",
  "6 Shared",
  "12 Shared",
  "Apartment",
  "Common Area",
  "Bathroom / Kitchen",
];

const ROOM_TIERS = [
  { slug: "single", label: "Single Room", statusKey: "singleroom", priceKey: "price_1", imageKey: "image_1", primary: true },
  { slug: "shared_2", label: "2 Shared", statusKey: "sharedroom_2", priceKey: "price_2", imageKey: "image_2", primary: true },
  { slug: "shared_3", label: "3 Shared", statusKey: "sharedroom_3", priceKey: "price_3", imageKey: "image_3", primary: true },
  { slug: "shared_4", label: "4 Shared", statusKey: "sharedroom_4", priceKey: "price_4", imageKey: "image_4", primary: true },
  { slug: "shared_5", label: "5 Shared", statusKey: "sharedroom_5", priceKey: "price_5", imageKey: "image_5", primary: false },
  { slug: "shared_6", label: "6 Shared", statusKey: "sharedroom_6", priceKey: "price_6", imageKey: "image_6", primary: false },
  { slug: "shared_12", label: "12 Shared", statusKey: "sharedroom_12", priceKey: "price_12", imageKey: "image_12", primary: false },
  { slug: "apartment", label: "Apartment", statusKey: "apartment", priceKey: "price_apartment", imageKey: "image_apartment", primary: false },
];

const COMMON_AMENITIES = [
  "Free Wi-Fi",
  "24/7 Security",
  "Backup Power / Solar",
  "Borehole Water",
  "Study Desk",
  "Laundry Area",
  "Fitted Kitchen",
  "Parking",
  "CCTV",
  "DSTV / TV Lounge",
];

function isAvailableStatus(val) {
  const s = String(val || "").trim().toLowerCase();
  return s.includes("available") && !s.includes("unavailable");
}

function isSupportedRoom(statusVal, priceVal) {
  const s = String(statusVal || "").trim().toLowerCase();
  if (s && !s.includes("not supported") && !["none", "null", "n/a", "false", "0", "-"].includes(s)) {
    return true;
  }
  return Boolean(String(priceVal || "").trim());
}

export function parseMapCoordinates(input) {
  const text = String(input || "").trim();
  if (!text) return null;

  const patterns = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|destination|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /^\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\s*$/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
      }
    }
  }
  return null;
}

export function renderRolePortal(session, helpers) {
  const { clearSession, apiFetch, mediaUrl, escapeHtml, toast } = helpers;
  const isAdmin = session.role === "admin";
  const root = document.getElementById("app");

  let initialLinked = [];
  try {
    const rawLinked = sessionStorage.getItem("kleno_linked_houses");
    if (rawLinked) {
      const parsed = JSON.parse(rawLinked);
      if (Array.isArray(parsed)) initialLinked = parsed;
    }
  } catch (_) {
    /* Ignore parse error */
  }

  const pState = {
    tab: "listings", // "listings" | "reports" | "records" | "tools"
    campuses: DEFAULT_CAMPUSES.map((c) => ({ ...c })),
    listings: [],
    landlords: [],
    scoutReports: [],
    scoutPriorityCount: 0,
    scoutLoading: false,
    scoutError: "",
    scoutFilter: "all", // "all" | "priority" | "watch"
    records: [],
    reminders: [],
    recordsSummary: {
      year: new Date().getFullYear(),
      available_years: [new Date().getFullYear()],
      total_students_year: 0,
      active_students: 0,
      moved_out_students: 0,
      overdue_count: 0,
      due_today_count: 0,
      due_soon_count: 0,
      total_collected_year: 0,
      by_house: {},
    },
    recordsYear: new Date().getFullYear(),
    recordsHouseFilter: "ALL",
    recordsStatusFilter: "all",
    recordsSearch: "",
    recordsLoading: false,
    recordsError: "",
    expandedLedgers: {},
    linkedBanner: initialLinked,
    loading: false,
    error: "",
    search: "",
    campusFilter: "ALL",
  };

  function campusLabel(item) {
    if (!item) return "";
    return item.label || (item.name && item.name !== item.code ? `${item.code} (${item.name})` : item.code);
  }

  function todayIsoLocal() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function addMonthsIso(dateStr, months) {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ""))
      ? new Date(`${dateStr}T00:00:00`)
      : new Date();
    const target = new Date(base.getTime());
    target.setMonth(target.getMonth() + months);
    const y = target.getFullYear();
    const m = String(target.getMonth() + 1).padStart(2, "0");
    const d = String(target.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseHouseRoomPrice(house, roomSlug) {
    if (!house) return "";
    const tier = ROOM_TIERS.find((t) => t.slug === roomSlug);
    if (!tier) return "";
    const raw = house[tier.priceKey];
    if (raw === undefined || raw === null) return "";
    const cleaned = String(raw).replace(/,/g, "").replace(/[^0-9.]/g, "");
    return cleaned || "";
  }

  function formatMoneyZmw(val) {
    const num = Number(val || 0);
    return `ZMW ${Number.isFinite(num) ? num.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "0"}`;
  }

  async function fetchCampuses() {
    try {
      const res = await apiFetch("/campuses/");
      if (!res.ok) return;
      const body = await res.json().catch(() => ({}));
      const rows = Array.isArray(body.data) ? body.data : [];
      if (rows.length) {
        pState.campuses = rows.map((c) => ({
          ...c,
          label: c.name && c.name !== c.code ? `${c.code} (${c.name})` : c.code,
        }));
        renderShell();
      }
    } catch (_) {
      /* Fallback to built-in campuses list */
    }
  }

  async function loadRecords(yearOverride) {
    if (isAdmin) return;
    const yr = yearOverride || pState.recordsYear || new Date().getFullYear();
    pState.recordsLoading = true;
    pState.recordsError = "";
    if (pState.tab === "records") renderShell();
    try {
      const res = await apiFetch(`/landlord/records/?year=${encodeURIComponent(String(yr))}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || `Server returned ${res.status}`);
      pState.records = Array.isArray(body.data) ? body.data : [];
      pState.reminders = Array.isArray(body.reminders) ? body.reminders : [];
      if (body.summary && typeof body.summary === "object") {
        pState.recordsSummary = body.summary;
        if (body.summary.year) pState.recordsYear = body.summary.year;
      }
    } catch (err) {
      pState.recordsError = err.message || "Failed to load student records.";
    } finally {
      pState.recordsLoading = false;
      renderShell();
    }
  }

  function resolveGenderLabel(house) {
    if (house.gender_female && !house.gender_male && !house.gender_both) return "Female Only";
    if (house.gender_male && !house.gender_female && !house.gender_both) return "Male Only";
    return "Mixed / Co-ed";
  }

  function roomPillsHtml(house) {
    const badges = [];
    for (const tier of ROOM_TIERS) {
      const st = house[tier.statusKey];
      const pr = house[tier.priceKey];
      if (!isSupportedRoom(st, pr)) continue;
      const avail = isAvailableStatus(st);
      const priceStr = pr ? ` · K${escapeHtml(String(pr))}` : "";
      badges.push(
        `<span class="portal-room-pill ${avail ? "avail" : "full"}">${escapeHtml(tier.label)}${priceStr} (${avail ? "Available" : "Full"})</span>`
      );
    }
    return badges.length ? badges.join("") : `<span class="portal-room-pill">No rooms configured</span>`;
  }

  async function fetchLandlords() {
    if (!isAdmin) return;
    try {
      const res = await apiFetch("/users/admin/landlords");
      if (!res.ok) return;
      const body = await res.json().catch(() => ({}));
      pState.landlords = Array.isArray(body.data) ? body.data : [];
    } catch (_) {
      /* Optional dropdown cache */
    }
  }

  async function loadListings() {
    pState.loading = true;
    pState.error = "";
    renderShell();
    try {
      const path = isAdmin ? "/boardinghouse/admin/list" : "/boardinghouse/landlord/mine";
      const res = await apiFetch(path);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || `Server returned ${res.status}`);
      pState.listings = Array.isArray(body.data) ? body.data : [];
    } catch (err) {
      pState.error = err.message || "Failed to load boarding houses.";
    } finally {
      pState.loading = false;
      renderShell();
    }
  }

  async function loadScoutReports() {
    if (!isAdmin) return;
    pState.scoutLoading = true;
    pState.scoutError = "";
    if (pState.tab === "reports") renderShell();
    try {
      const res = await apiFetch("/boardinghouse/admin/availability-reports");
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || `Server returned ${res.status}`);
      pState.scoutReports = Array.isArray(body.data) ? body.data : [];
      pState.scoutPriorityCount = Number(body.priority_count || 0);
    } catch (err) {
      pState.scoutError = err.message || "Failed to load availability reports.";
    } finally {
      pState.scoutLoading = false;
      renderShell();
    }
  }

  function filteredListings() {
    return pState.listings.filter((h) => {
      if (isAdmin && pState.campusFilter !== "ALL") {
        const unis = Array.isArray(h.universities) ? h.universities.map((u) => String(u).toUpperCase()) : [];
        if (!unis.includes(pState.campusFilter)) return false;
      }
      if (pState.search) {
        const hay = `${h.name || ""} ${h.location || ""} ${h.id || ""}`.toLowerCase();
        if (!hay.includes(pState.search)) return false;
      }
      return true;
    });
  }

  function renderListingsTab() {
    const items = filteredListings();
    const totalAvail = pState.listings.filter((h) =>
      ROOM_TIERS.some((t) => isAvailableStatus(h[t.statusKey]))
    ).length;

    const linkedBannerHtml =
      !isAdmin && pState.linkedBanner.length
        ? `<div class="portal-linked-banner">
            <div>
              <strong>Connected automatically!</strong>
              <span>We linked your account via phone number to: ${escapeHtml(
                pState.linkedBanner.map((h) => h.name || h.id).join(", ")
              )}</span>
            </div>
            <button type="button" class="icon-button" id="dismissLinkedBanner" aria-label="Dismiss">✕</button>
          </div>`
        : "";

    return `
      ${linkedBannerHtml}
      <section class="portal-hero">
        <div>
          <h2>${isAdmin ? "Boarding Houses" : "My Boarding Houses"}</h2>
          <p>${pState.listings.length} total listings &bull; ${totalAvail} with open rooms</p>
        </div>
        <button type="button" class="primary-button portal-add-btn" id="portalAddHouseBtn">+ Add Boarding House</button>
      </section>

      <div class="portal-filter-bar">
        <label class="search-box">
          <input id="portalSearchInput" type="search" value="${escapeHtml(pState.search)}" placeholder="Search by name, neighbourhood or ID..." autocomplete="off">
        </label>
        ${
          isAdmin
            ? `<div class="filters portal-campus-chips">
                <button type="button" class="filter-chip ${pState.campusFilter === "ALL" ? "active" : ""}" data-campus-filter="ALL">All Campuses</button>
                ${pState.campuses.map(
                  (c) => `<button type="button" class="filter-chip ${pState.campusFilter === c.code ? "active" : ""}" data-campus-filter="${escapeHtml(c.code)}">${escapeHtml(c.code)}</button>`
                ).join("")}
              </div>`
            : ""
        }
      </div>

      ${
        pState.loading
          ? `<div class="state-panel"><div><strong>Loading listings…</strong>Syncing with KLENO.</div></div>`
          : pState.error
            ? `<div class="state-panel"><div><strong>Could not load listings</strong>${escapeHtml(pState.error)}<br><button type="button" class="text-button" id="portalRetryBtn">Try again</button></div></div>`
            : !items.length
              ? `<div class="state-panel"><div><strong>No boarding houses yet</strong>Tap “+ Add Boarding House” to publish your first listing.</div></div>`
              : `<div class="portal-listing-grid">
                  ${items
                    .map((house) => {
                      const firstMedia =
                        house.cover_image ||
                        (Array.isArray(house.gallery) ? (house.gallery.find((g) => g && g.url)?.url || "") : "") ||
                        (Array.isArray(house.images) ? (house.images[0] || "") : "");
                      const coverSrc = firstMedia ? mediaUrl(firstMedia) : "";
                      const unis = Array.isArray(house.universities) ? house.universities : [];
                      const gpsOk = Array.isArray(house.GPS_coordinates) && house.GPS_coordinates.length >= 2;
                      return `
                        <article class="portal-listing-card" data-hid="${escapeHtml(house.id)}">
                          <div class="portal-card-top">
                            <div class="portal-card-thumb">
                              ${
                                coverSrc
                                  ? `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(house.name || "House")}" onerror="this.remove()">`
                                  : `<span>🏠</span>`
                              }
                            </div>
                            <div class="portal-card-meta">
                              <div class="portal-card-title-row">
                                <h3>${escapeHtml(house.name || "Unnamed")}</h3>
                                <span class="portal-gender-tag">${escapeHtml(resolveGenderLabel(house))}</span>
                              </div>
                              <p class="portal-card-loc">📍 ${escapeHtml(house.location || "No location")} &bull; ${gpsOk ? "GPS pinned" : "No GPS pin"}</p>
                              <div class="portal-uni-row">
                                ${unis.map((u) => `<span class="portal-uni-badge">${escapeHtml(u)}</span>`).join("")}
                                <span class="portal-id-tag">ID: ${escapeHtml(house.id)}</span>
                              </div>
                            </div>
                          </div>
                          <div class="portal-rooms-strip">${roomPillsHtml(house)}</div>
                          <div class="portal-card-actions">
                            <button type="button" class="portal-action-btn primary" data-avail-id="${escapeHtml(house.id)}">Quick Availability</button>
                            <button type="button" class="portal-action-btn" data-edit-id="${escapeHtml(house.id)}">Edit Details</button>
                            ${
                              isAdmin
                                ? `<button type="button" class="portal-action-btn danger" data-del-id="${escapeHtml(house.id)}">Delete</button>`
                                : `<button type="button" class="portal-action-btn" data-house-students="${escapeHtml(house.id)}">Students</button>`
                            }
                          </div>
                        </article>`;
                    })
                    .join("")}
                </div>`
      }
    `;
  }

  function renderRecordsTab() {
    const s = pState.recordsSummary || {};
    const years = Array.isArray(s.available_years) && s.available_years.length
      ? s.available_years
      : [pState.recordsYear];

    const filtered = pState.records.filter((r) => {
      if (pState.recordsHouseFilter !== "ALL" && r.boardinghouse_id !== pState.recordsHouseFilter) return false;
      if (pState.recordsStatusFilter === "active" && r.status !== "active") return false;
      if (pState.recordsStatusFilter === "moved_out" && r.status !== "moved_out") return false;
      if (pState.recordsStatusFilter === "due" && !(r.status === "active" && ["overdue", "due_today", "due_soon"].includes(r.due_status))) {
        return false;
      }
      if (pState.recordsSearch) {
        const hay = `${r.student_name || ""} ${r.student_phone || ""} ${r.room_label || ""} ${r.room_number || ""} ${r.boardinghouse_name || ""}`.toLowerCase();
        if (!hay.includes(pState.recordsSearch)) return false;
      }
      return true;
    });

    const remindersHtml = pState.reminders.length
      ? `<section class="reminders-strip" aria-label="Rent Reminders">
          <div class="reminders-strip-head">
            <strong>🔔 Rent Reminders (${pState.reminders.length})</strong>
            <span>Tenants whose rent due date has arrived or is coming up</span>
          </div>
          <div class="reminders-list">
            ${pState.reminders.map((r) => {
              const urgencyText =
                r.due_status === "overdue"
                  ? `Overdue by ${Math.abs(r.days_until_due)}d`
                  : r.due_status === "due_today"
                    ? "Due Today"
                    : `Due in ${r.days_until_due}d`;
              return `
                <div class="reminder-alert-item ${r.due_status}">
                  <div class="reminder-alert-copy">
                    <strong>${escapeHtml(r.student_name)} · ${escapeHtml(urgencyText)}</strong>
                    <span>${escapeHtml(r.boardinghouse_name)} (${escapeHtml(r.room_label)}${r.room_number ? ` · Rm ${escapeHtml(r.room_number)}` : ""}) · ${formatMoneyZmw(r.monthly_price)} · Due ${escapeHtml(r.due_date)}</span>
                  </div>
                  <button type="button" class="portal-action-btn primary" data-pay-record="${escapeHtml(r.id)}">Log Paid</button>
                </div>`;
            }).join("")}
          </div>
        </section>`
      : "";

    const dueTotal = Number(s.overdue_count || 0) + Number(s.due_today_count || 0) + Number(s.due_soon_count || 0);

    function dueBadgeHtml(r) {
      if (r.status === "moved_out") return `<span class="tenant-status-pill moved-out">Moved Out</span>`;
      if (r.due_status === "overdue") return `<span class="tenant-status-pill overdue">Overdue ${Math.abs(r.days_until_due)}d</span>`;
      if (r.due_status === "due_today") return `<span class="tenant-status-pill due-today">Due Today</span>`;
      if (r.due_status === "due_soon") return `<span class="tenant-status-pill due-soon">Due in ${r.days_until_due}d</span>`;
      return `<span class="tenant-status-pill paid">Active · ${r.days_until_due ?? "—"}d left</span>`;
    }

    return `
      ${remindersHtml}
      <section class="portal-hero">
        <div>
          <h2>Student Records &amp; Rent Log</h2>
          <p>Keep track of tenants, room prices, rent expiry dates &amp; yearly totals</p>
        </div>
        <div class="records-hero-actions">
          <select class="select-control" id="recordsYearSelect" aria-label="Filter summary by year">
            ${years.map((y) => `<option value="${y}" ${Number(y) === Number(pState.recordsYear) ? "selected" : ""}>Year: ${y}</option>`).join("")}
          </select>
          <button type="button" class="primary-button portal-add-btn" id="addStudentRecordBtn">+ Add Student</button>
        </div>
      </section>

      <div class="records-kpi-grid">
        <div class="records-kpi-card">
          <span>Students (${escapeHtml(String(pState.recordsYear))})</span>
          <strong>${escapeHtml(String(s.total_students_year ?? 0))}</strong>
          <small>Total recorded for the year</small>
        </div>
        <div class="records-kpi-card">
          <span>Currently Active</span>
          <strong>${escapeHtml(String(s.active_students ?? 0))}</strong>
          <small>${escapeHtml(String(s.moved_out_students ?? 0))} moved out</small>
        </div>
        <div class="records-kpi-card ${dueTotal > 0 ? "warn" : ""}">
          <span>Due / Upcoming</span>
          <strong>${dueTotal}</strong>
          <small>${Number(s.overdue_count || 0)} overdue · ${Number(s.due_today_count || 0)} today</small>
        </div>
        <div class="records-kpi-card accent">
          <span>Recorded Rent (${escapeHtml(String(pState.recordsYear))})</span>
          <strong>${formatMoneyZmw(s.total_collected_year || 0)}</strong>
          <small>Logged manual rent records</small>
        </div>
      </div>

      <div class="portal-filter-bar records-filter-bar">
        <div class="wizard-two-col">
          <label class="search-box">
            <input id="recordsSearchInput" type="search" value="${escapeHtml(pState.recordsSearch)}" placeholder="Search student name, phone or room..." autocomplete="off">
          </label>
          <select class="select-control" id="recordsHouseFilter" aria-label="Filter by boarding house">
            <option value="ALL" ${pState.recordsHouseFilter === "ALL" ? "selected" : ""}>All My Boarding Houses</option>
            ${pState.listings.map((h) => `<option value="${escapeHtml(h.id)}" ${pState.recordsHouseFilter === h.id ? "selected" : ""}>${escapeHtml(h.name || h.id)}</option>`).join("")}
          </select>
        </div>
        <div class="filters portal-campus-chips">
          ${[
            ["all", "All Records"],
            ["active", "Active"],
            ["due", "Due / Overdue"],
            ["moved_out", "Moved Out"],
          ].map(([k, lbl]) => `<button type="button" class="filter-chip ${pState.recordsStatusFilter === k ? "active" : ""}" data-rec-status="${k}">${lbl}</button>`).join("")}
        </div>
      </div>

      ${
        pState.recordsLoading
          ? `<div class="state-panel"><div><strong>Loading student records…</strong>Syncing with KLENO.</div></div>`
          : pState.recordsError
            ? `<div class="state-panel"><div><strong>Could not load records</strong>${escapeHtml(pState.recordsError)}<br><button type="button" class="text-button" id="retryRecordsBtn">Try again</button></div></div>`
            : !filtered.length
              ? `<div class="state-panel"><div><strong>No student records match yet</strong>Tap “+ Add Student” to record who checked in, their room rate, and when rent expires.</div></div>`
              : `<div class="tenant-card-grid">
                  ${filtered.map((rec) => {
                    const ledgerOpen = Boolean(pState.expandedLedgers[rec.id]);
                    const payments = Array.isArray(rec.payments) ? rec.payments : [];
                    return `
                      <article class="tenant-card ${rec.due_status}">
                        <div class="tenant-card-head">
                          <div>
                            <h3>${escapeHtml(rec.student_name)}</h3>
                            <p class="tenant-sub">
                              ${escapeHtml(rec.boardinghouse_name)} · <strong>${escapeHtml(rec.room_label)}</strong>${rec.room_number ? ` · Rm ${escapeHtml(rec.room_number)}` : ""}
                            </p>
                          </div>
                          ${dueBadgeHtml(rec)}
                        </div>

                        <div class="tenant-meta-row">
                          <span>💵 <strong>${formatMoneyZmw(rec.monthly_price)}</strong>/mo</span>
                          <span>📅 Paid: ${escapeHtml(rec.paid_date || "—")} → Due: <strong>${escapeHtml(rec.due_date || "—")}</strong></span>
                          ${rec.student_phone ? `<span>📞 <a href="tel:${escapeHtml(rec.student_phone)}">${escapeHtml(rec.student_phone)}</a></span>` : ""}
                        </div>

                        ${rec.notes ? `<p class="tenant-notes">${escapeHtml(rec.notes)}</p>` : ""}

                        <div class="tenant-ledger-summary">
                          <span>${rec.payment_count || 0} logged transaction(s) · Total: <strong>${formatMoneyZmw(rec.total_paid_all_time || 0)}</strong></span>
                          ${payments.length ? `<button type="button" class="text-button" data-toggle-ledger="${escapeHtml(rec.id)}">${ledgerOpen ? "Hide History ▲" : "Payment History ▼"}</button>` : ""}
                        </div>

                        ${
                          ledgerOpen && payments.length
                            ? `<div class="tenant-ledger">
                                ${payments.map((p) => `
                                  <div class="tenant-ledger-row">
                                    <span>${escapeHtml(p.paid_date)} → ${escapeHtml(p.next_due_date || "")}</span>
                                    <span>${escapeHtml(p.note || "Rent payment")}</span>
                                    <strong>${formatMoneyZmw(p.amount)}</strong>
                                  </div>`).join("")}
                              </div>`
                            : ""
                        }

                        <div class="portal-card-actions">
                          <button type="button" class="portal-action-btn primary" data-pay-record="${escapeHtml(rec.id)}">Record Payment</button>
                          <button type="button" class="portal-action-btn" data-edit-record="${escapeHtml(rec.id)}">Edit</button>
                          <button type="button" class="portal-action-btn" data-toggle-rec-status="${escapeHtml(rec.id)}">${rec.status === "moved_out" ? "Reactivate" : "Move Out"}</button>
                          <button type="button" class="portal-action-btn danger" data-del-record="${escapeHtml(rec.id)}">Delete</button>
                        </div>
                      </article>`;
                  }).join("")}
                </div>`
      }
    `;
  }

  function renderToolsTab() {
    return `
      <section class="portal-hero">
        <div>
          <h2>Admin Tools</h2>
          <p>Campus registry, events, announcements, commute cache &amp; logs</p>
        </div>
      </section>
      <div class="portal-tools-list">
        <button type="button" class="admin-card" id="adminCampusesBtn">
          <span class="admin-card-icon">🏫</span>
          <span class="admin-card-copy">
            <strong>Manage Campuses &amp; Clusters</strong>
            <span>Create new university campuses &amp; group nearby ones into clusters</span>
          </span>
          <span>›</span>
        </button>
        <button type="button" class="admin-card" id="adminEventsBtn">
          <span class="admin-card-icon">📅</span>
          <span class="admin-card-copy">
            <strong>Create Events</strong>
            <span>Create scoped or cluster events (Yearbook &amp; Campus)</span>
          </span>
          <span>›</span>
        </button>
        <button type="button" class="admin-card" id="adminNotifyBtn">
          <span class="admin-card-icon">🔔</span>
          <span class="admin-card-copy">
            <strong>Send Notifications</strong>
            <span>Broadcast alerts to students by university and category</span>
          </span>
          <span>›</span>
        </button>
        <button type="button" class="admin-card" id="adminRecomputeBtn">
          <span class="admin-card-icon">🚶</span>
          <span class="admin-card-copy">
            <strong>Recompute Walking Times</strong>
            <span>Refresh campus commute estimates for all boarding houses</span>
          </span>
          <span>›</span>
        </button>
        <button type="button" class="admin-card" id="adminLogsBtn">
          <span class="admin-card-icon">📋</span>
          <span class="admin-card-copy">
            <strong>View Audit Logs</strong>
            <span>Review recent admin &amp; security events</span>
          </span>
          <span>›</span>
        </button>
      </div>
    `;
  }

  function renderReportsTab() {
    const allReports = pState.scoutReports || [];
    const priorityTotal = allReports.filter((r) => r.severity === "priority").length;
    const watchTotal = allReports.filter((r) => r.severity === "watch").length;
    const items = allReports.filter((r) => {
      if (pState.scoutFilter === "priority") return r.severity === "priority";
      if (pState.scoutFilter === "watch") return r.full_count >= 1;
      return true;
    });

    return `
      <section class="portal-hero">
        <div>
          <h2>Availability Scout Reports</h2>
          <p>Call landlords to verify student "It's Full" flags before changing room availability</p>
        </div>
        <button type="button" class="portal-action-btn primary" id="refreshScoutReportsBtn">↻ Refresh</button>
      </section>

      <div class="filters portal-campus-chips" style="margin-bottom:14px;">
        <button type="button" class="filter-chip ${pState.scoutFilter === "all" ? "active" : ""}" data-scout-filter="all">All Open (${allReports.length})</button>
        <button type="button" class="filter-chip ${pState.scoutFilter === "priority" ? "active" : ""}" data-scout-filter="priority">2+ Full Flags (${priorityTotal})</button>
        <button type="button" class="filter-chip ${pState.scoutFilter === "watch" ? "active" : ""}" data-scout-filter="watch">Any Full Flag (${priorityTotal + watchTotal})</button>
      </div>

      ${
        pState.scoutLoading
          ? `<div class="state-panel"><div><strong>Loading reports…</strong>Checking student scout submissions.</div></div>`
          : pState.scoutError
            ? `<div class="state-panel"><div><strong>Could not load scout reports</strong>${escapeHtml(pState.scoutError)}<br><button type="button" class="text-button" id="retryScoutBtn">Try again</button></div></div>`
            : !items.length
              ? `<div class="state-panel"><div><strong>No open availability reports</strong>Students' post-call updates will appear here whenever someone reports a house is full.</div></div>`
              : `<div class="scout-admin-grid">
                  ${items.map((item) => {
                    const sevLabel =
                      item.severity === "priority"
                        ? `Needs Call · ${item.full_count} Full Reports`
                        : item.severity === "watch"
                          ? "1 Full Report (Watch)"
                          : "Caller Check";
                    const latestLabel = item.latest_reported_at
                      ? new Date(item.latest_reported_at).toLocaleString()
                      : "";
                    const cleanPhone = String(item.landlord_phone || "").replace(/\s+/g, "");
                    return `
                      <article class="scout-report-card ${escapeHtml(item.severity || "info")}">
                        <div class="scout-card-top">
                          <div>
                            <h3>${escapeHtml(item.house_name || item.house_id)}</h3>
                            <p class="scout-card-sub">
                              📍 ${escapeHtml(item.house_location || "No location")} &bull; ID: ${escapeHtml(item.house_id)}
                            </p>
                          </div>
                          <span class="scout-severity-badge ${escapeHtml(item.severity || "info")}">${escapeHtml(sevLabel)}</span>
                        </div>

                        <div class="scout-counts-row">
                          <span class="scout-count-chip full">✕ ${item.full_count || 0} Full</span>
                          <span class="scout-count-chip avail">✓ ${item.available_count || 0} Available</span>
                          <span class="scout-count-chip noans">◔ ${item.no_answer_count || 0} No Answer</span>
                          ${latestLabel ? `<span class="portal-id-tag">Latest: ${escapeHtml(latestLabel)}</span>` : ""}
                        </div>

                        <div class="scout-call-strip">
                          <span>Landlord Phone: <strong>${escapeHtml(item.landlord_phone || "Not listed")}</strong></span>
                          ${
                            cleanPhone
                              ? `<a class="scout-call-link" href="tel:${escapeHtml(cleanPhone)}">📞 Call ${escapeHtml(item.landlord_phone)}</a>`
                              : ""
                          }
                        </div>

                        <div class="portal-card-actions">
                          <button type="button" class="portal-action-btn danger" data-scout-resolve="${escapeHtml(item.house_id)}" data-resolve-action="confirmed_full" data-mark-full="1">Mark Open Rooms Full &amp; Resolve</button>
                          <button type="button" class="portal-action-btn primary" data-scout-edit="${escapeHtml(item.house_id)}">Edit Specific Rooms</button>
                          <button type="button" class="portal-action-btn" data-scout-resolve="${escapeHtml(item.house_id)}" data-resolve-action="confirmed_available" data-mark-full="0">Still Available (Dismiss)</button>
                        </div>
                      </article>
                    `;
                  }).join("")}
                </div>`
      }
    `;
  }

  function renderShell() {
    document.title = `${isAdmin ? "Admin Portal" : "Landlord Portal"} | KLENO`;
    const dueAlertCount = !isAdmin ? pState.reminders.length : 0;
    const scoutCount = isAdmin ? (pState.scoutReports || []).length : 0;
    const scoutAlert = isAdmin && pState.scoutPriorityCount > 0;
    root.innerHTML = `
      <div class="app-shell portal-shell">
        <header class="topbar portal-topbar">
          <span class="brand-lockup">
            <span class="brand-kleno">KLENO</span>
            <span class="brand-sub">${isAdmin ? "Admin" : "Landlord"}</span>
            <span class="brand-dot" aria-hidden="true"></span>
          </span>
          <span class="topbar-spacer"></span>
          ${
            isAdmin
              ? `<div class="portal-tabs">
                  <button type="button" class="portal-tab-btn ${pState.tab === "listings" ? "active" : ""}" data-portal-tab="listings">Listings</button>
                  <button type="button" class="portal-tab-btn ${pState.tab === "reports" ? "active" : ""}" data-portal-tab="reports">
                    Reports${scoutCount > 0 ? `<span class="portal-tab-badge ${scoutAlert ? "alert" : ""}">${scoutCount}</span>` : ""}
                  </button>
                  <button type="button" class="portal-tab-btn ${pState.tab === "tools" ? "active" : ""}" data-portal-tab="tools">Tools</button>
                </div>`
              : `<div class="portal-tabs">
                  <button type="button" class="portal-tab-btn ${pState.tab === "listings" ? "active" : ""}" data-portal-tab="listings">My Houses</button>
                  <button type="button" class="portal-tab-btn ${pState.tab === "records" ? "active" : ""}" data-portal-tab="records">
                    Student Records${dueAlertCount > 0 ? `<span class="portal-tab-badge">${dueAlertCount}</span>` : ""}
                  </button>
                </div>`
          }
          <button type="button" class="topbar-pill" id="portalLogoutBtn">Sign Out</button>
        </header>
        <main class="content portal-content">
          ${
            pState.tab === "tools" && isAdmin
              ? renderToolsTab()
              : pState.tab === "reports" && isAdmin
                ? renderReportsTab()
                : pState.tab === "records" && !isAdmin
                  ? renderRecordsTab()
                  : renderListingsTab()
          }
        </main>
      </div>
      <div class="toast" id="toast" role="status"></div>
    `;

    bindShellEvents();
  }

  function bindReportsEvents() {
    document.getElementById("refreshScoutReportsBtn")?.addEventListener("click", loadScoutReports);
    document.getElementById("retryScoutBtn")?.addEventListener("click", loadScoutReports);
    root.querySelectorAll("[data-scout-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pState.scoutFilter = btn.dataset.scoutFilter || "all";
        renderShell();
      });
    });
    root.querySelectorAll("[data-scout-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const house = pState.listings.find((h) => h.id === btn.dataset.scoutEdit);
        if (house) {
          openQuickAvailabilityModal(house);
        } else {
          toast("Loading house details… try refreshing listings.");
        }
      });
    });
    root.querySelectorAll("[data-scout-resolve]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const hid = btn.dataset.scoutResolve;
        const action = btn.dataset.resolveAction || "dismissed";
        const markFull = btn.dataset.markFull === "1";
        if (markFull && !window.confirm("Mark all currently Available rooms in this house as Unavailable (Full) and resolve open reports?")) {
          return;
        }
        btn.disabled = true;
        try {
          const res = await apiFetch(`/boardinghouse/admin/availability-reports/${encodeURIComponent(hid)}/resolve`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, mark_open_rooms_full: markFull }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.detail || "Could not resolve reports");
          toast(
            markFull
              ? `Updated ${body.rooms_marked_full?.length || 0} room(s) to Full & resolved reports.`
              : "Reports marked as confirmed available."
          );
          await Promise.all([loadScoutReports(), loadListings()]);
        } catch (err) {
          toast(err.message || "Failed to update report status.");
          btn.disabled = false;
        }
      });
    });
  }

  function bindShellEvents() {
    document.getElementById("portalLogoutBtn")?.addEventListener("click", () => {
      clearSession();
      sessionStorage.removeItem("kleno_linked_houses");
      window.location.href = isAdmin ? "/login.html" : "/landlord_login.html";
    });

    root.querySelectorAll("[data-portal-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pState.tab = btn.dataset.portalTab;
        if (pState.tab === "reports" && isAdmin && !pState.scoutLoading) {
          loadScoutReports();
          return;
        }
        renderShell();
      });
    });

    bindListingControlsOnly();
    bindReportsEvents();
    bindRecordsControlsOnly();
    bindToolsEvents();
  }

  function bindRecordsControlsOnly() {
    document.getElementById("addStudentRecordBtn")?.addEventListener("click", () => openRecordModal(null));
    document.getElementById("retryRecordsBtn")?.addEventListener("click", () => loadRecords());

    document.getElementById("recordsYearSelect")?.addEventListener("change", (e) => {
      pState.recordsYear = Number(e.target.value) || new Date().getFullYear();
      loadRecords(pState.recordsYear);
    });

    document.getElementById("recordsHouseFilter")?.addEventListener("change", (e) => {
      pState.recordsHouseFilter = e.target.value;
      renderShell();
    });

    document.getElementById("recordsSearchInput")?.addEventListener("input", (e) => {
      pState.recordsSearch = e.target.value.trim().toLowerCase();
      const caret = e.target.selectionStart ?? pState.recordsSearch.length;
      const content = root.querySelector(".portal-content");
      if (content) {
        content.innerHTML = renderRecordsTab();
        bindRecordsControlsOnly();
        const input = document.getElementById("recordsSearchInput");
        if (input) {
          input.focus();
          input.setSelectionRange(caret, caret);
        }
      }
    });

    root.querySelectorAll("[data-rec-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pState.recordsStatusFilter = btn.dataset.recStatus;
        renderShell();
      });
    });

    root.querySelectorAll("[data-toggle-ledger]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.toggleLedger;
        pState.expandedLedgers[id] = !pState.expandedLedgers[id];
        renderShell();
      });
    });

    root.querySelectorAll("[data-pay-record]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rec = pState.records.find((r) => r.id === btn.dataset.payRecord)
          || pState.reminders.find((r) => r.id === btn.dataset.payRecord);
        if (rec) openPaymentModal(rec);
      });
    });

    root.querySelectorAll("[data-edit-record]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rec = pState.records.find((r) => r.id === btn.dataset.editRecord);
        if (rec) openRecordModal(rec);
      });
    });

    root.querySelectorAll("[data-toggle-rec-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rec = pState.records.find((r) => r.id === btn.dataset.toggleRecStatus);
        if (!rec) return;
        const nextStatus = rec.status === "moved_out" ? "active" : "moved_out";
        try {
          const res = await apiFetch(`/landlord/records/${encodeURIComponent(rec.id)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: nextStatus }),
          });
          if (!res.ok) throw new Error("Could not update status");
          toast(nextStatus === "moved_out" ? `${rec.student_name} marked as Moved Out.` : `${rec.student_name} reactivated.`);
          await loadRecords(pState.recordsYear);
        } catch (err) {
          toast(err.message || "Update failed.");
        }
      });
    });

    root.querySelectorAll("[data-del-record]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rec = pState.records.find((r) => r.id === btn.dataset.delRecord);
        if (!rec) return;
        if (!window.confirm(`Delete student record for "${rec.student_name}"?`)) return;
        try {
          const res = await apiFetch(`/landlord/records/${encodeURIComponent(rec.id)}`, {
            method: "DELETE",
          });
          if (!res.ok) throw new Error("Delete failed");
          toast(`Deleted record for ${rec.student_name}.`);
          await loadRecords(pState.recordsYear);
        } catch (err) {
          toast(err.message || "Could not delete record.");
        }
      });
    });
  }

  function bindListingControlsOnly() {
    document.getElementById("dismissLinkedBanner")?.addEventListener("click", () => {
      pState.linkedBanner = [];
      sessionStorage.removeItem("kleno_linked_houses");
      renderShell();
    });
    document.getElementById("portalAddHouseBtn")?.addEventListener("click", () => openHouseWizard(null));
    document.getElementById("portalRetryBtn")?.addEventListener("click", loadListings);

    document.getElementById("portalSearchInput")?.addEventListener("input", (e) => {
      pState.search = e.target.value.trim().toLowerCase();
      const caret = e.target.selectionStart ?? pState.search.length;
      const content = root.querySelector(".portal-content");
      if (content) {
        content.innerHTML = renderListingsTab();
        bindListingControlsOnly();
        const input = document.getElementById("portalSearchInput");
        if (input) {
          input.focus();
          input.setSelectionRange(caret, caret);
        }
      }
    });

    root.querySelectorAll("[data-campus-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pState.campusFilter = btn.dataset.campusFilter;
        renderShell();
      });
    });

    root.querySelectorAll("[data-avail-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const house = pState.listings.find((h) => h.id === btn.dataset.availId);
        if (house) openQuickAvailabilityModal(house);
      });
    });

    root.querySelectorAll("[data-edit-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const house = pState.listings.find((h) => h.id === btn.dataset.editId);
        if (house) openHouseWizard(house);
      });
    });

    root.querySelectorAll("[data-del-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const house = pState.listings.find((h) => h.id === btn.dataset.delId);
        if (!house) return;
        if (!window.confirm(`Permanently delete "${house.name}" (${house.id}) from all campuses?`)) return;
        try {
          const res = await apiFetch(`/boardinghouse/admin/delete/${encodeURIComponent(house.id)}`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ university: house.universities?.[0] || "UNZAM" }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.detail || "Delete failed");
          toast(`Deleted ${house.name}`);
          await loadListings();
        } catch (err) {
          toast(err.message || "Could not delete listing.");
        }
      });
    });

    root.querySelectorAll("[data-house-students]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pState.recordsHouseFilter = btn.dataset.houseStudents || "ALL";
        pState.tab = "records";
        renderShell();
      });
    });
  }

  function openCampusesManagerModal() {
    const modal = document.createElement("div");
    modal.className = "modal-backdrop";

    function renderModal() {
      modal.innerHTML = `
        <div class="modal-card modal-card-wide">
          <div class="modal-header">
            <div>
              <h3>Manage Campuses &amp; Clusters</h3>
              <p class="modal-sub">Add new university campuses (e.g. UNILUSC) — students can browse and sign up under them immediately.</p>
            </div>
            <button type="button" class="icon-button" id="closeCampusesModal">✕</button>
          </div>

          <form id="createCampusForm" class="inline-campus-box" style="margin-bottom:14px;">
            <div class="wizard-two-col">
              <div class="form-field">
                <label for="cmCode">Campus Code *</label>
                <input id="cmCode" placeholder="e.g. UNILUSC" required>
              </div>
              <div class="form-field">
                <label for="cmName">Campus Name *</label>
                <input id="cmName" placeholder="e.g. UNILUS Chongwe Campus" required>
              </div>
            </div>
            <div class="wizard-two-col">
              <div class="form-field">
                <label for="cmCity">City / Town</label>
                <input id="cmCity" value="Lusaka" placeholder="e.g. Chongwe">
              </div>
              <div class="form-field">
                <label for="cmCluster">Cluster Group (optional)</label>
                <input id="cmCluster" placeholder="Leave blank for own cluster">
              </div>
            </div>
            <button type="submit" class="primary-button">+ Save Campus to Database</button>
          </form>

          <div class="campus-manage-list">
            ${pState.campuses.map((c) => `
              <div class="campus-manage-row">
                <div>
                  <strong>${escapeHtml(c.code)} — ${escapeHtml(c.name || c.code)}</strong>
                  <small>${escapeHtml(c.city || c.sub || "Lusaka")} · Cluster: <code>${escapeHtml(c.cluster || c.code.toLowerCase())}</code></small>
                </div>
                ${
                  c.builtin
                    ? `<span class="portal-uni-badge">Built-in</span>`
                    : `<button type="button" class="portal-action-btn danger" data-del-campus="${escapeHtml(c.code)}">Delete</button>`
                }
              </div>`).join("")}
          </div>
        </div>
      `;

      modal.querySelector("#closeCampusesModal").addEventListener("click", () => modal.remove());
      modal.querySelector("#createCampusForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const code = modal.querySelector("#cmCode").value.trim().toUpperCase();
        const name = modal.querySelector("#cmName").value.trim();
        const city = modal.querySelector("#cmCity").value.trim() || "Lusaka";
        const cluster = modal.querySelector("#cmCluster").value.trim().toLowerCase();
        try {
          const res = await apiFetch("/campuses/admin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code, name, city, sub: city, cluster: cluster || code.toLowerCase() }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.detail || "Could not create campus");
          await fetchCampuses();
          toast(`Campus ${body.campus?.code || code} created!`);
          renderModal();
        } catch (err) {
          toast(err.message || "Failed to save campus.");
        }
      });

      modal.querySelectorAll("[data-del-campus]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const code = btn.dataset.delCampus;
          if (!window.confirm(`Remove custom campus ${code}?`)) return;
          try {
            const res = await apiFetch(`/campuses/admin/${encodeURIComponent(code)}`, { method: "DELETE" });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body.detail || "Delete failed");
            await fetchCampuses();
            toast(`Removed ${code}`);
            renderModal();
          } catch (err) {
            toast(err.message || "Failed to remove campus.");
          }
        });
      });
    }

    document.body.appendChild(modal);
    renderModal();
  }

  function openRecordModal(existing) {
    if (!pState.listings.length) {
      toast("Add a boarding house first before creating student records.");
      return;
    }
    const isEdit = Boolean(existing);
    const defaultHouseId = existing?.boardinghouse_id
      || (pState.recordsHouseFilter !== "ALL" ? pState.recordsHouseFilter : pState.listings[0].id);
    const defaultRoom = existing?.room_type || "shared_4";
    const defaultHouse = pState.listings.find((h) => h.id === defaultHouseId) || pState.listings[0];
    const autoInitialPrice = parseHouseRoomPrice(defaultHouse, defaultRoom);
    const initialPrice = existing ? String(existing.monthly_price ?? "") : autoInitialPrice;
    const initialPaidDate = existing?.paid_date || todayIsoLocal();
    const initialDueDate = existing?.due_date || addMonthsIso(initialPaidDate, 1);

    const modal = document.createElement("div");
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-card modal-card-wide">
        <div class="modal-header">
          <div>
            <h3>${isEdit ? "Edit Student Record" : "Add Student Record"}</h3>
            <p class="modal-sub">Track occupancy, configured room price, and rent expiry reminder</p>
          </div>
          <button type="button" class="icon-button" id="closeRecModal">✕</button>
        </div>

        <form id="recordModalForm" class="wizard-section-grid">
          <div class="wizard-two-col">
            <div class="form-field">
              <label for="recHouse">Boarding House *</label>
              <select id="recHouse" class="select-control" required>
                ${pState.listings.map((h) => `<option value="${escapeHtml(h.id)}" ${h.id === defaultHouseId ? "selected" : ""}>${escapeHtml(h.name || h.id)}</option>`).join("")}
              </select>
            </div>
            <div class="form-field">
              <label for="recRoomType">Room Tier *</label>
              <select id="recRoomType" class="select-control" required>
                ${ROOM_TIERS.map((t) => `<option value="${escapeHtml(t.slug)}" ${t.slug === defaultRoom ? "selected" : ""}>${escapeHtml(t.label)}</option>`).join("")}
              </select>
            </div>
          </div>

          <div class="wizard-two-col">
            <div class="form-field">
              <label for="recName">Student Full Name *</label>
              <input id="recName" value="${escapeHtml(existing?.student_name || "")}" placeholder="e.g. James Banda" required>
            </div>
            <div class="form-field">
              <label for="recPhone">Phone Number (optional)</label>
              <input id="recPhone" value="${escapeHtml(existing?.student_phone || "")}" placeholder="e.g. 0977123456">
            </div>
          </div>

          <div class="wizard-two-col">
            <div class="form-field">
              <label for="recPrice">Monthly Price (ZMW) *</label>
              <input id="recPrice" type="number" min="0" step="any" value="${escapeHtml(initialPrice)}" placeholder="e.g. 1300" required>
              <small id="recPriceHint" class="wizard-hint"></small>
            </div>
            <div class="form-field">
              <label for="recRoomNum">Room / Bed Label (optional)</label>
              <input id="recRoomNum" value="${escapeHtml(existing?.room_number || "")}" placeholder="e.g. Room 4B">
            </div>
          </div>

          <div class="wizard-two-col">
            <div class="form-field">
              <label for="recPaidDate">Date Paid *</label>
              <input id="recPaidDate" type="date" value="${escapeHtml(initialPaidDate)}" required>
            </div>
            <div class="form-field">
              <label for="recDueDate">Rent Expiry / Due Date *</label>
              <input id="recDueDate" type="date" value="${escapeHtml(initialDueDate)}" required>
            </div>
          </div>

          <div class="duration-chip-row">
            <span class="wizard-hint">Quick rent period:</span>
            ${[1, 2, 3, 4, 6].map((m) => `<button type="button" class="toggle-pill" data-add-months="${m}">+${m} Month${m > 1 ? "s" : ""}</button>`).join("")}
          </div>

          <div class="wizard-two-col">
            <div class="form-field">
              <label for="recRemindDays">Remind Me</label>
              <select id="recRemindDays" class="select-control">
                ${[
                  [0, "On the exact due date"],
                  [3, "3 days before due date"],
                  [5, "5 days before due date"],
                  [7, "7 days before due date"],
                ].map(([d, lbl]) => `<option value="${d}" ${Number(existing?.reminder_days_before ?? 3) === d ? "selected" : ""}>${lbl}</option>`).join("")}
              </select>
            </div>
            ${
              !isEdit
                ? `<div class="form-field">
                    <label for="recAmountPaid">Amount Paid Now (ZMW)</label>
                    <input id="recAmountPaid" type="number" min="0" step="any" value="${escapeHtml(initialPrice)}" placeholder="Same as monthly rent">
                  </div>`
                : `<div class="form-field">
                    <label for="recStatus">Tenancy Status</label>
                    <select id="recStatus" class="select-control">
                      <option value="active" ${existing?.status === "active" ? "selected" : ""}>Active</option>
                      <option value="moved_out" ${existing?.status === "moved_out" ? "selected" : ""}>Moved Out</option>
                    </select>
                  </div>`
            }
          </div>

          <div class="form-field">
            <label for="recNotes">Notes (optional)</label>
            <input id="recNotes" value="${escapeHtml(existing?.notes || "")}" placeholder="e.g. Paid via mobile money, bed near window">
          </div>

          <div class="wizard-footer-actions">
            <button type="button" class="portal-action-btn" id="cancelRecModal">Cancel</button>
            <button type="submit" class="primary-button">${isEdit ? "Save Changes" : "Save Student Record"}</button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(modal);
    const houseEl = modal.querySelector("#recHouse");
    const roomEl = modal.querySelector("#recRoomType");
    const priceEl = modal.querySelector("#recPrice");
    const amtEl = modal.querySelector("#recAmountPaid");
    const hintEl = modal.querySelector("#recPriceHint");
    const paidEl = modal.querySelector("#recPaidDate");
    const dueEl = modal.querySelector("#recDueDate");

    function syncAutoPrice(forceFill) {
      const h = pState.listings.find((item) => item.id === houseEl.value);
      const tier = ROOM_TIERS.find((t) => t.slug === roomEl.value);
      const configured = parseHouseRoomPrice(h, roomEl.value);
      if (configured) {
        if (forceFill || !priceEl.value) {
          priceEl.value = configured;
          if (amtEl && (forceFill || !amtEl.value)) amtEl.value = configured;
        }
        hintEl.textContent = `Auto-filled from ${h?.name || "house"}'s ${tier?.label || "room"} price (editable).`;
      } else {
        hintEl.textContent = `No saved price for ${tier?.label || "this room"} — enter rent price manually.`;
      }
    }

    syncAutoPrice(!isEdit);
    houseEl.addEventListener("change", () => syncAutoPrice(true));
    roomEl.addEventListener("change", () => syncAutoPrice(true));

    modal.querySelectorAll("[data-add-months]").forEach((btn) => {
      btn.addEventListener("click", () => {
        dueEl.value = addMonthsIso(paidEl.value || todayIsoLocal(), Number(btn.dataset.addMonths));
      });
    });

    const close = () => modal.remove();
    modal.querySelector("#closeRecModal").addEventListener("click", close);
    modal.querySelector("#cancelRecModal").addEventListener("click", close);

    modal.querySelector("#recordModalForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = {
        boardinghouse_id: houseEl.value,
        room_type: roomEl.value,
        student_name: modal.querySelector("#recName").value.trim(),
        student_phone: modal.querySelector("#recPhone").value.trim(),
        room_number: modal.querySelector("#recRoomNum").value.trim(),
        monthly_price: Number(priceEl.value || 0),
        paid_date: paidEl.value,
        due_date: dueEl.value,
        reminder_days_before: Number(modal.querySelector("#recRemindDays").value || 3),
        notes: modal.querySelector("#recNotes").value.trim(),
      };
      if (!isEdit && amtEl) {
        body.amount_paid = amtEl.value !== "" ? Number(amtEl.value) : body.monthly_price;
      }
      if (isEdit) {
        body.status = modal.querySelector("#recStatus")?.value || existing.status || "active";
      }

      try {
        const res = await apiFetch(
          isEdit ? `/landlord/records/${encodeURIComponent(existing.id)}` : "/landlord/records/",
          {
            method: isEdit ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || "Could not save student record");
        close();
        toast(isEdit ? "Student record updated!" : "Student added to your records!");
        await loadRecords(pState.recordsYear);
      } catch (err) {
        toast(err.message || "Failed to save record.");
      }
    });
  }

  function openPaymentModal(rec) {
    const todayStr = todayIsoLocal();
    const baseDue = rec.due_date && rec.due_date >= todayStr ? rec.due_date : todayStr;
    const defaultNextDue = addMonthsIso(baseDue, 1);

    const modal = document.createElement("div");
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <div>
            <h3>Log Rent Payment</h3>
            <p class="modal-sub">${escapeHtml(rec.student_name)} · ${escapeHtml(rec.boardinghouse_name)} (${escapeHtml(rec.room_label)})</p>
          </div>
          <button type="button" class="icon-button" id="closePayModal">✕</button>
        </div>
        <form id="payModalForm" class="wizard-section-grid">
          <div class="form-field">
            <label for="payAmount">Amount Paid (ZMW) *</label>
            <input id="payAmount" type="number" min="1" step="any" value="${escapeHtml(String(rec.monthly_price || rec.amount_paid || ""))}" required>
          </div>
          <div class="wizard-two-col">
            <div class="form-field">
              <label for="payDate">Paid Date *</label>
              <input id="payDate" type="date" value="${escapeHtml(todayStr)}" required>
            </div>
            <div class="form-field">
              <label for="payNextDue">Next Rent Expiry Date *</label>
              <input id="payNextDue" type="date" value="${escapeHtml(defaultNextDue)}" required>
            </div>
          </div>
          <div class="duration-chip-row">
            <span class="wizard-hint">Extend:</span>
            ${[1, 2, 3, 4].map((m) => `<button type="button" class="toggle-pill" data-pay-months="${m}">+${m} Month${m > 1 ? "s" : ""}</button>`).join("")}
          </div>
          <div class="form-field">
            <label for="payNote">Note (optional)</label>
            <input id="payNote" value="Rent renewal" placeholder="e.g. March rent cash / MoMo">
          </div>
          <div class="wizard-footer-actions">
            <button type="button" class="portal-action-btn" id="cancelPayModal">Cancel</button>
            <button type="submit" class="primary-button">Save Payment</button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector("#closePayModal").addEventListener("click", close);
    modal.querySelector("#cancelPayModal").addEventListener("click", close);
    const payDateEl = modal.querySelector("#payDate");
    const nextDueEl = modal.querySelector("#payNextDue");

    modal.querySelectorAll("[data-pay-months]").forEach((btn) => {
      btn.addEventListener("click", () => {
        nextDueEl.value = addMonthsIso(payDateEl.value || todayStr, Number(btn.dataset.payMonths));
      });
    });

    modal.querySelector("#payModalForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await apiFetch(`/landlord/records/${encodeURIComponent(rec.id)}/payment`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: Number(modal.querySelector("#payAmount").value || 0),
            paid_date: payDateEl.value,
            next_due_date: nextDueEl.value,
            note: modal.querySelector("#payNote").value.trim(),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.detail || "Could not log payment");
        close();
        toast(`Payment recorded for ${rec.student_name}!`);
        await loadRecords(pState.recordsYear);
      } catch (err) {
        toast(err.message || "Payment log failed.");
      }
    });
  }

  function bindToolsEvents() {
    document.getElementById("adminCampusesBtn")?.addEventListener("click", openCampusesManagerModal);

    document.getElementById("adminLogsBtn")?.addEventListener("click", async () => {
      try {
        const res = await apiFetch("/users/admin/audit_logs");
        const data = await res.json();
        openSimpleModal("Audit Logs", `<pre class="portal-pre">${escapeHtml(JSON.stringify(data, null, 2))}</pre>`);
      } catch (err) {
        toast(err.message || "Failed to load audit logs.");
      }
    });

    document.getElementById("adminRecomputeBtn")?.addEventListener("click", async () => {
      try {
        toast("Recomputing campus walk times…");
        const res = await apiFetch("/boardinghouse/admin/recompute-commute", { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || "Failed");
        toast(`Recomputed commute for ${data.updated ?? data.total ?? "all"} houses!`);
        await loadListings();
      } catch (err) {
        toast(err.message || "Recompute failed.");
      }
    });

    document.getElementById("adminEventsBtn")?.addEventListener("click", () => {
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

    document.getElementById("adminNotifyBtn")?.addEventListener("click", () => {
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

  /* ---------------------------------------------------------
     QUICK AVAILABILITY MODAL
  --------------------------------------------------------- */
  function openQuickAvailabilityModal(house) {
    const modal = document.createElement("div");
    modal.className = "modal-backdrop";

    const rowsHtml = ROOM_TIERS.map((tier) => {
      const currentStatus = String(house[tier.statusKey] || "").trim().toLowerCase();
      const val = isAvailableStatus(currentStatus)
        ? "Available"
        : currentStatus.includes("unavailable")
          ? "Unavailable"
          : "not supported";
      const price = house[tier.priceKey] || "";
      return `
        <div class="avail-row">
          <span class="avail-tier-label">${escapeHtml(tier.label)}</span>
          <select class="select-control avail-select" data-status-key="${tier.statusKey}">
            <option value="Available" ${val === "Available" ? "selected" : ""}>Available</option>
            <option value="Unavailable" ${val === "Unavailable" ? "selected" : ""}>Unavailable (Full)</option>
            <option value="not supported" ${val === "not supported" ? "selected" : ""}>Not Supported</option>
          </select>
          <input type="text" class="avail-price-input" data-price-key="${tier.priceKey}" value="${escapeHtml(String(price))}" placeholder="ZMW">
        </div>`;
    }).join("");

    modal.innerHTML = `
      <div class="modal-card modal-card-wide">
        <div class="modal-header">
          <div>
            <h3>Quick Room Availability</h3>
            <p class="modal-sub">${escapeHtml(house.name || "")}</p>
          </div>
          <button type="button" class="icon-button" id="closeAvailModal">✕</button>
        </div>
        <div class="avail-list">${rowsHtml}</div>
        <div class="wizard-footer-actions">
          <button type="button" class="portal-action-btn" id="cancelAvailBtn">Cancel</button>
          <button type="button" class="primary-button" id="saveAvailBtn">Save &amp; Notify Students</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector("#closeAvailModal").addEventListener("click", close);
    modal.querySelector("#cancelAvailBtn").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });

    modal.querySelector("#saveAvailBtn").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Saving…";
      const updates = {};
      modal.querySelectorAll("[data-status-key]").forEach((sel) => {
        updates[sel.dataset.statusKey] = sel.value;
      });
      modal.querySelectorAll("[data-price-key]").forEach((inp) => {
        const val = inp.value.trim();
        updates[inp.dataset.priceKey] = val || null;
      });
      try {
        const res = await apiFetch(
          `/boardinghouse/landlord/update_availability/${encodeURIComponent(house.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(updates),
          }
        );
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.detail || "Could not update availability");
        close();
        toast(`Updated ${house.name}! Notified ${(body.notified_universities || []).join(", ") || "students"}.`);
        await loadListings();
      } catch (err) {
        toast(err.message || "Update failed.");
        btn.disabled = false;
        btn.textContent = "Save & Notify Students";
      }
    });
  }

  /* ---------------------------------------------------------
     GUIDED 4-STEP UPLOADER / EDITOR WIZARD
  --------------------------------------------------------- */
  async function uploadSingleFile(file, universities) {
    const fd = new FormData();
    fd.append("university", (universities && universities[0]) || "ALL");
    fd.append("student_id", session.userId || "admin");
    fd.append("file", file);
    const res = await apiFetch("/boardinghouse/upload", { method: "POST", body: fd });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.detail || `Upload failed (${res.status})`);
    return {
      type: (body.content_type || file.type || "").startsWith("video/") ? "video" : "image",
      url: body.url,
      thumbnail_url: null,
      caption: null,
    };
  }

  function openHouseWizard(existing) {
    const isEdit = Boolean(existing && existing.id);
    const initialGender = existing
      ? existing.gender_female && !existing.gender_male && !existing.gender_both
        ? "female"
        : existing.gender_male && !existing.gender_female && !existing.gender_both
          ? "male"
          : "both"
      : "both";

    const initialRooms = {};
    let hasSecondaryTier = false;
    for (const t of ROOM_TIERS) {
      const enabled = existing ? isSupportedRoom(existing[t.statusKey], existing[t.priceKey]) : t.slug === "shared_2";
      if (enabled && !t.primary) hasSecondaryTier = true;
      const status = existing && isAvailableStatus(existing[t.statusKey]) ? "Available" : (existing && enabled ? "Unavailable" : "Available");
      initialRooms[t.slug] = {
        enabled,
        status: existing && String(existing[t.statusKey] || "").toLowerCase().includes("unavailable") ? "Unavailable" : status,
        price: existing?.[t.priceKey] ? String(existing[t.priceKey]) : "",
        image: existing?.[t.imageKey] ? String(existing[t.imageKey]) : "",
      };
    }

    const initialGallery = [];
    if (existing && Array.isArray(existing.gallery) && existing.gallery.length) {
      for (const item of existing.gallery) {
        if (item && item.url) {
          initialGallery.push({
            type: item.type === "video" ? "video" : "image",
            url: item.url,
            thumbnail_url: item.thumbnail_url || null,
            caption: item.caption || null,
          });
        }
      }
    } else if (existing && Array.isArray(existing.images)) {
      for (const img of existing.images) {
        if (img) initialGallery.push({ type: "image", url: img, thumbnail_url: null, caption: null });
      }
    }

    const gps = Array.isArray(existing?.GPS_coordinates) && existing.GPS_coordinates.length >= 2 ? existing.GPS_coordinates : null;
    const yango = Array.isArray(existing?.yango_coordinates) && existing.yango_coordinates.length >= 2 ? existing.yango_coordinates : null;
    const sameYango = !yango || !gps || (Number(gps[0]) === Number(yango[0]) && Number(gps[1]) === Number(yango[1]));

    const draft = {
      step: 1,
      name: existing?.name || "",
      location: existing?.location || "",
      region: existing?.region || "lusaka",
      phone_number: existing?.phone_number || "",
      universities: existing?.universities?.length ? [...existing.universities] : (isAdmin ? ["UNZAM"] : []),
      detectedCluster: null,
      detectingCampuses: false,
      gender: initialGender,
      landlord_id: existing?.landlord_id || (isAdmin ? "adminL-id" : session.userId),
      rooms: initialRooms,
      showMoreTiers: hasSecondaryTier,
      gallery: initialGallery,
      cover_image: existing?.cover_image || (initialGallery.find((g) => g.type === "image")?.url || ""),
      amenities: Array.isArray(existing?.amenities) ? [...existing.amenities] : ["Free Wi-Fi"],
      customAmenity: "",
      space_description: existing?.space_description || "",
      conditions: existing?.conditions || "",
      mapsLinkInput: "",
      lat: gps ? String(gps[0]) : "",
      lng: gps ? String(gps[1]) : "",
      sameYango,
      yangoLat: yango ? String(yango[0]) : "",
      yangoLng: yango ? String(yango[1]) : "",
      uploadingKey: "",
      submitting: false,
    };

    const overlay = document.createElement("div");
    overlay.className = "wizard-overlay";
    document.body.appendChild(overlay);

    async function runCampusDetection(latStr, lngStr) {
      const lat = Number(latStr);
      const lng = Number(lngStr);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      draft.detectingCampuses = true;
      renderWizard();
      try {
        const res = await apiFetch(
          `/boardinghouse/detect-campuses?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
        );
        const body = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(body.universities) && body.universities.length) {
          draft.universities = body.universities;
          draft.detectedCluster = body;
        }
      } catch (_) {
        /* Fallback handled on submit */
      } finally {
        draft.detectingCampuses = false;
        renderWizard();
      }
    }

    function syncStepInputs() {
      if (draft.step === 1) {
        draft.name = overlay.querySelector("#wName")?.value.trim() ?? draft.name;
        draft.location = overlay.querySelector("#wLocation")?.value.trim() ?? draft.location;
        draft.region = overlay.querySelector("#wRegion")?.value.trim() ?? draft.region;
        draft.phone_number = overlay.querySelector("#wPhone")?.value.trim() ?? draft.phone_number;
        const step1Lat = overlay.querySelector("#wStep1Lat");
        const step1Lng = overlay.querySelector("#wStep1Lng");
        if (step1Lat) draft.lat = step1Lat.value.trim();
        if (step1Lng) draft.lng = step1Lng.value.trim();
        const lidSel = overlay.querySelector("#wLandlordSelect");
        const lidCustom = overlay.querySelector("#wLandlordCustom");
        if (lidSel) {
          draft.landlord_id = lidSel.value === "__custom__" ? (lidCustom?.value.trim() || "adminL-id") : lidSel.value;
        }
      } else if (draft.step === 2) {
        for (const t of ROOM_TIERS) {
          const chk = overlay.querySelector(`#tier_chk_${t.slug}`);
          const st = overlay.querySelector(`#tier_st_${t.slug}`);
          const pr = overlay.querySelector(`#tier_pr_${t.slug}`);
          if (chk) draft.rooms[t.slug].enabled = chk.checked;
          if (st) draft.rooms[t.slug].status = st.value;
          if (pr) draft.rooms[t.slug].price = pr.value.trim();
        }
      } else if (draft.step === 3) {
        draft.space_description = overlay.querySelector("#wSpaceDesc")?.value ?? draft.space_description;
        draft.conditions = overlay.querySelector("#wConditions")?.value ?? draft.conditions;
        overlay.querySelectorAll("[data-gallery-tag]").forEach((sel) => {
          const idx = Number(sel.dataset.galleryTag);
          if (draft.gallery[idx]) draft.gallery[idx].caption = sel.value || null;
        });
      } else if (draft.step === 4) {
        draft.lat = overlay.querySelector("#wLat")?.value.trim() ?? draft.lat;
        draft.lng = overlay.querySelector("#wLng")?.value.trim() ?? draft.lng;
        draft.yangoLat = overlay.querySelector("#wYangoLat")?.value.trim() ?? draft.yangoLat;
        draft.yangoLng = overlay.querySelector("#wYangoLng")?.value.trim() ?? draft.yangoLng;
      }
    }

    function validateStep(stepNum) {
      syncStepInputs();
      if (stepNum === 1) {
        if (!draft.name) { toast("Enter the boarding house name."); return false; }
        if (!draft.location) { toast("Enter the neighbourhood or location."); return false; }
        if (isAdmin && !draft.universities.length) {
          toast("Select at least one campus.");
          return false;
        }
        if (!isAdmin && (!draft.lat || !draft.lng) && !draft.universities.length) {
          toast("Pin your GPS location so we can connect your house to nearby campuses.");
          return false;
        }
      }
      return true;
    }

    function buildPayload() {
      const gpsLat = Number(draft.lat);
      const gpsLng = Number(draft.lng);
      const hasGps = draft.lat !== "" && draft.lng !== "" && Number.isFinite(gpsLat) && Number.isFinite(gpsLng);
      const yLat = Number(draft.yangoLat);
      const yLng = Number(draft.yangoLng);
      const hasYango = !draft.sameYango && draft.yangoLat !== "" && draft.yangoLng !== "" && Number.isFinite(yLat) && Number.isFinite(yLng);

      const imagesList = draft.gallery.filter((g) => g.type === "image").map((g) => g.url);
      const videosList = draft.gallery.filter((g) => g.type === "video").map((g) => g.url);

      const payload = {
        name: draft.name,
        location: draft.location,
        region: draft.region || "lusaka",
        landlord_id: isAdmin ? (draft.landlord_id || "adminL-id") : session.userId,
        phone_number: draft.phone_number || null,
        gender_male: draft.gender === "male",
        gender_female: draft.gender === "female",
        gender_both: draft.gender === "both",
        amenities: draft.amenities,
        space_description: draft.space_description.trim() || "Kleno will update you when number of space is available.",
        conditions: draft.conditions.trim() || null,
        cover_image: draft.cover_image || imagesList[0] || null,
        gallery: draft.gallery,
        images: imagesList,
        videos: videosList,
        GPS_coordinates: hasGps ? [gpsLat, gpsLng] : null,
        yango_coordinates: hasYango ? [yLat, yLng] : (hasGps ? [gpsLat, gpsLng] : null),
      };

      if (isAdmin || draft.universities.length) {
        payload.universities = draft.universities;
      }

      for (const t of ROOM_TIERS) {
        const r = draft.rooms[t.slug];
        if (r.enabled) {
          payload[t.statusKey] = r.status || "Available";
          payload[t.priceKey] = r.price || null;
          payload[t.imageKey] = r.image || null;
        } else {
          payload[t.statusKey] = "not supported";
          payload[t.priceKey] = null;
          payload[t.imageKey] = null;
        }
      }
      return payload;
    }

    function renderClusterBadge() {
      if (draft.detectingCampuses) {
        return `<div class="cluster-detect-pill">Detecting nearby campuses from GPS…</div>`;
      }
      if (draft.detectedCluster) {
        const d = draft.detectedCluster;
        const walkText = d.walk_minutes ? ` (~${d.walk_minutes} min walk to ${d.nearest_campus_name})` : "";
        return `<div class="cluster-detect-pill ok">Auto-detected cluster: <strong>${escapeHtml((d.universities || []).join(", "))}</strong>${escapeHtml(walkText)}</div>`;
      }
      if (draft.universities.length) {
        return `<div class="cluster-detect-pill ok">Connected campuses: <strong>${escapeHtml(draft.universities.join(", "))}</strong></div>`;
      }
      return `<div class="cluster-detect-pill">Pin your GPS or paste a Google Maps link — KLENO automatically matches your property to nearby campuses.</div>`;
    }

    function renderStep1() {
      const landlordOptions = [
        { user_id: "adminL-id", label: "Admin Managed (adminL-id)" },
        ...pState.landlords.map((l) => ({
          user_id: l.user_id,
          label: `${l.first_name || ""} ${l.last_name || ""} (${l.boarding_house || l.email || l.user_id})`.trim(),
        })),
      ];
      const inKnown = landlordOptions.some((o) => o.user_id === draft.landlord_id);

      const gpsBoxHtml = `
        <div class="wizard-block">
          <label>Property GPS Location ${isAdmin ? "(Optional Auto-detect)" : "*"}</label>
          <div class="gps-helper-row">
            <button type="button" class="portal-action-btn primary" id="step1GpsBtn">📍 Use My Current GPS</button>
            <input id="wStep1MapsLink" value="${escapeHtml(draft.mapsLinkInput)}" placeholder="Paste Google Maps link or lat, lng…">
            <button type="button" class="portal-action-btn" id="step1ParseMapsBtn">Extract</button>
          </div>
          <div class="wizard-two-col">
            <div class="form-field">
              <label for="wStep1Lat">Latitude</label>
              <input id="wStep1Lat" value="${escapeHtml(draft.lat)}" placeholder="-15.3915">
            </div>
            <div class="form-field">
              <label for="wStep1Lng">Longitude</label>
              <input id="wStep1Lng" value="${escapeHtml(draft.lng)}" placeholder="28.3325">
            </div>
          </div>
          ${renderClusterBadge()}
        </div>
      `;

      return `
        <div class="wizard-section-grid">
          <div class="form-field">
            <label for="wName">Boarding House Name *</label>
            <input id="wName" value="${escapeHtml(draft.name)}" placeholder="e.g. Comfort Student Residences">
          </div>
          <div class="form-field">
            <label for="wLocation">Neighbourhood / Location *</label>
            <input id="wLocation" value="${escapeHtml(draft.location)}" placeholder="e.g. Marshlands, near Great East Rd">
          </div>
          <div class="wizard-two-col">
            <div class="form-field">
              <label for="wRegion">Region / City</label>
              <input id="wRegion" value="${escapeHtml(draft.region)}" placeholder="lusaka">
            </div>
            <div class="form-field">
              <label for="wPhone">Landlord Phone</label>
              <input id="wPhone" value="${escapeHtml(draft.phone_number)}" placeholder="e.g. 0977123456">
            </div>
          </div>

          ${!isAdmin ? gpsBoxHtml : ""}

          ${
            isAdmin
              ? `<div class="wizard-block">
                  <div class="wizard-block-head">
                    <label>Campuses Served *</label>
                    <div>
                      <button type="button" class="text-button" id="unzaClusterBtn">+ UNZA Cluster</button>
                      <button type="button" class="text-button" id="adminAutoClusterBtn">Auto-detect from GPS</button>
                      <button type="button" class="text-button" id="toggleNewCampusBtn">${draft.showNewCampusBox ? "Close" : "+ New Campus"}</button>
                    </div>
                  </div>
                  <div class="chip-toggle-grid">
                    ${(() => {
                      const list = [...pState.campuses];
                      for (const u of draft.universities) {
                        if (!list.some((c) => c.code === u)) list.push({ code: u, name: u, label: u });
                      }
                      return list.map((c) => {
                        const on = draft.universities.includes(c.code);
                        return `<button type="button" class="toggle-pill ${on ? "active" : ""}" data-uni-chip="${escapeHtml(c.code)}">${on ? "✓ " : ""}${escapeHtml(campusLabel(c))}</button>`;
                      }).join("");
                    })()}
                  </div>
                  ${
                    draft.showNewCampusBox
                      ? `<div class="inline-campus-box">
                          <div class="wizard-two-col">
                            <div class="form-field">
                              <label for="newCampusCode">New Code *</label>
                              <input id="newCampusCode" value="${escapeHtml(draft.newCampusCode || "")}" placeholder="e.g. UNILUSC">
                            </div>
                            <div class="form-field">
                              <label for="newCampusName">Campus Name *</label>
                              <input id="newCampusName" value="${escapeHtml(draft.newCampusName || "")}" placeholder="e.g. UNILUS Chongwe Campus">
                            </div>
                          </div>
                          <div class="wizard-two-col">
                            <div class="form-field">
                              <label for="newCampusCity">City / Town</label>
                              <input id="newCampusCity" value="${escapeHtml(draft.newCampusCity || "Chongwe")}" placeholder="Chongwe">
                            </div>
                            <div class="form-field">
                              <label for="newCampusCluster">Cluster Group (optional)</label>
                              <input id="newCampusCluster" value="${escapeHtml(draft.newCampusCluster || "")}" placeholder="e.g. chongwe or leave blank">
                            </div>
                          </div>
                          <div class="slot-actions">
                            <button type="button" class="primary-button" id="saveNewCampusBtn">Create Campus &amp; Select</button>
                          </div>
                        </div>`
                      : ""
                  }
                </div>`
              : ""
          }

          <div class="wizard-block">
            <label>Gender Policy</label>
            <div class="chip-toggle-grid">
              ${[
                ["both", "Mixed / Co-ed"],
                ["female", "Female Only"],
                ["male", "Male Only"],
              ].map(([code, label]) => `
                <button type="button" class="toggle-pill ${draft.gender === code ? "active" : ""}" data-gender-chip="${code}">${escapeHtml(label)}</button>
              `).join("")}
            </div>
          </div>

          ${
            isAdmin
              ? `<div class="wizard-block">
                  <label for="wLandlordSelect">Owner / Landlord Account</label>
                  <select id="wLandlordSelect" class="select-control">
                    ${landlordOptions.map((o) => `<option value="${escapeHtml(o.user_id)}" ${draft.landlord_id === o.user_id ? "selected" : ""}>${escapeHtml(o.label)}</option>`).join("")}
                    <option value="__custom__" ${!inKnown ? "selected" : ""}>Custom Landlord ID…</option>
                  </select>
                  <input id="wLandlordCustom" style="margin-top:8px;${inKnown ? "display:none;" : ""}" value="${inKnown ? "" : escapeHtml(draft.landlord_id)}" placeholder="Enter landlord user_id">
                </div>`
              : ""
          }
        </div>
      `;
    }

    function renderRoomCard(t) {
      const r = draft.rooms[t.slug];
      return `
        <div class="room-tier-card ${r.enabled ? "enabled" : ""}">
          <label class="room-tier-head">
            <input type="checkbox" id="tier_chk_${t.slug}" data-tier-toggle="${t.slug}" ${r.enabled ? "checked" : ""}>
            <strong>${escapeHtml(t.label)}</strong>
            <span class="room-tier-state">${r.enabled ? escapeHtml(r.status) : "Not supported"}</span>
          </label>
          ${
            r.enabled
              ? `<div class="room-tier-fields">
                  <select id="tier_st_${t.slug}" class="select-control">
                    <option value="Available" ${r.status === "Available" ? "selected" : ""}>Available</option>
                    <option value="Unavailable" ${r.status === "Unavailable" ? "selected" : ""}>Unavailable (Full)</option>
                  </select>
                  <input id="tier_pr_${t.slug}" type="text" value="${escapeHtml(r.price)}" placeholder="Price ZMW/mo (e.g. 1500)">
                  <div class="room-photo-hint">${r.image ? "✓ Photo attached (edit in Step 3)" : "Upload " + escapeHtml(t.label) + " photo in Step 3"}</div>
                </div>`
              : ""
          }
        </div>
      `;
    }

    function renderStep2() {
      const primary = ROOM_TIERS.filter((t) => t.primary);
      const secondary = ROOM_TIERS.filter((t) => !t.primary);
      return `
        <p class="wizard-hint">Toggle ON every room type this boarding house offers. Untoggled tiers are saved as “not supported” so homepage filters stay accurate.</p>
        <div class="room-tier-list">
          ${primary.map(renderRoomCard).join("")}
        </div>
        <button type="button" class="text-button" id="toggleMoreTiersBtn" style="margin-top:10px;">
          ${draft.showMoreTiers ? "▾ Hide extra room tiers (5, 6, 12 Shared & Apartment)" : "▸ More room tiers (5, 6, 12 Shared & Apartment)"}
        </button>
        ${draft.showMoreTiers ? `<div class="room-tier-list" style="margin-top:8px;">${secondary.map(renderRoomCard).join("")}</div>` : ""}
      `;
    }

    function renderStep3() {
      const enabledRooms = ROOM_TIERS.filter((t) => draft.rooms[t.slug].enabled);
      const coverSrc = draft.cover_image ? mediaUrl(draft.cover_image) : "";

      return `
        <div class="wizard-block">
          <label>1. Main Exterior / Cover Photo (shown on homepage card)</label>
          <div class="labeled-photo-slot cover-slot">
            <div class="slot-preview">
              ${
                coverSrc
                  ? `<img src="${escapeHtml(coverSrc)}" alt="Cover Photo">`
                  : `<span>🏠 No Cover Photo</span>`
              }
            </div>
            <div class="slot-meta">
              <strong>Exterior / Cover Photo</strong>
              <small>This is the main photo students see while browsing listings.</small>
              <div class="slot-actions">
                <label class="portal-action-btn primary">
                  <input type="file" accept="image/*" hidden id="coverUploadInput">
                  ${draft.uploadingKey === "cover" ? "Uploading…" : (coverSrc ? "Replace Cover Photo" : "Upload Cover Photo")}
                </label>
                ${coverSrc ? `<button type="button" class="portal-action-btn danger" id="removeCoverBtn">Remove</button>` : ""}
              </div>
            </div>
          </div>
        </div>

        <div class="wizard-block">
          <label>2. Photos by Room Type (students see each photo inside its matching room card)</label>
          ${
            !enabledRooms.length
              ? `<p class="wizard-hint">Enable room types in Step 2 (Single, 2 Shared, 3 Shared, 4 Shared…) to attach their dedicated room photos here.</p>`
              : `<div class="room-photo-slots-grid">
                  ${enabledRooms
                    .map((t) => {
                      const roomImg = draft.rooms[t.slug].image;
                      const src = roomImg ? mediaUrl(roomImg) : "";
                      const isUp = draft.uploadingKey === t.slug;
                      return `
                        <div class="labeled-photo-slot">
                          <div class="slot-preview">
                            ${
                              src
                                ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(t.label)} Photo">`
                                : `<span>🛏️ ${escapeHtml(t.label)}</span>`
                            }
                          </div>
                          <div class="slot-meta">
                            <strong>${escapeHtml(t.label)} Photo</strong>
                            <small>${draft.rooms[t.slug].price ? `ZMW ${escapeHtml(draft.rooms[t.slug].price)}/mo` : "Room tier"}</small>
                            <div class="slot-actions">
                              <label class="portal-action-btn primary">
                                <input type="file" accept="image/*" hidden data-room-slot-upload="${t.slug}">
                                ${isUp ? "Uploading…" : (src ? "Replace Photo" : "Choose Photo")}
                              </label>
                              ${src ? `<button type="button" class="portal-action-btn danger" data-remove-room-slot="${t.slug}">✕</button>` : ""}
                            </div>
                          </div>
                        </div>`;
                    })
                    .join("")}
                </div>`
          }
        </div>

        <div class="wizard-block">
          <label>3. Extra Gallery Photos &amp; Walkthrough Videos</label>
          <div class="upload-dropzone" id="uploadDropzone">
            <input type="file" id="galleryFileInput" multiple accept="image/*,video/*" hidden>
            <strong>${draft.uploadingKey === "gallery" ? "Uploading media…" : "Click or drag extra photos / videos here"}</strong>
            <span>Label each extra photo below (Exterior, Common Area, Bathroom / Kitchen, or a room type).</span>
          </div>
          ${
            draft.gallery.length
              ? `<div class="media-thumb-grid">
                  ${draft.gallery
                    .map((g, idx) => {
                      const src = mediaUrl(g.url);
                      const tag = g.caption || "Exterior";
                      return `
                        <div class="media-thumb-item">
                          ${
                            g.type === "video"
                              ? `<div class="media-video-pill">🎬 Video</div>`
                              : `<img src="${escapeHtml(src)}" alt="Gallery photo ${idx + 1}">`
                          }
                          <div class="media-thumb-tag-row">
                            <select class="select-control" data-gallery-tag="${idx}">
                              ${GALLERY_TAG_OPTIONS.map(
                                (opt) => `<option value="${escapeHtml(opt)}" ${tag === opt ? "selected" : ""}>${escapeHtml(opt)}</option>`
                              ).join("")}
                            </select>
                            <button type="button" class="thumb-btn danger" data-remove-media="${idx}" title="Remove">✕</button>
                          </div>
                        </div>`;
                    })
                    .join("")}
                </div>`
              : ""
          }
        </div>

        <div class="wizard-block">
          <label>Amenities</label>
          <div class="chip-toggle-grid">
            ${COMMON_AMENITIES.map((a) => {
              const on = draft.amenities.includes(a);
              return `<button type="button" class="toggle-pill ${on ? "active" : ""}" data-amenity-chip="${escapeHtml(a)}">${on ? "✓ " : ""}${escapeHtml(a)}</button>`;
            }).join("")}
            ${draft.amenities
              .filter((a) => !COMMON_AMENITIES.includes(a))
              .map((a) => `<button type="button" class="toggle-pill active" data-amenity-chip="${escapeHtml(a)}">✓ ${escapeHtml(a)} ✕</button>`)
              .join("")}
          </div>
          <div class="custom-amenity-row">
            <input id="wCustomAmenity" value="" placeholder="Add custom amenity (e.g. Swimming Pool)">
            <button type="button" class="portal-action-btn" id="addCustomAmenityBtn">Add</button>
          </div>
        </div>

        <div class="form-field">
          <label for="wSpaceDesc">Space Description</label>
          <textarea id="wSpaceDesc" rows="3" placeholder="Describe rooms, study space, shared areas, and proximity...">${escapeHtml(draft.space_description)}</textarea>
        </div>
        <div class="form-field">
          <label for="wConditions">House Rules / Conditions</label>
          <textarea id="wConditions" rows="2" placeholder="e.g. Curfew at 22:00, booking fee required...">${escapeHtml(draft.conditions)}</textarea>
        </div>
      `;
    }

    function renderStep4() {
      const activeRooms = ROOM_TIERS.filter((t) => draft.rooms[t.slug].enabled);
      const prices = activeRooms
        .map((t) => Number(String(draft.rooms[t.slug].price || "").replace(/[^\d]/g, "")))
        .filter((n) => Number.isFinite(n) && n > 0);
      const minPrice = prices.length ? `ZMW ${Math.min(...prices).toLocaleString("en-US")}/mo` : "Check price";
      const topRoom = activeRooms[0]?.label || "Student Boarding";
      const genderText = draft.gender === "female" ? "Female Only" : draft.gender === "male" ? "Male Only" : "Mixed / Co-ed";
      const coverSrc = draft.cover_image ? mediaUrl(draft.cover_image) : "";

      return `
        <div class="wizard-block">
          <label>GPS Pin &amp; Yango Drop-off</label>
          <div class="gps-helper-row">
            <button type="button" class="portal-action-btn primary" id="useMyGpsBtn">📍 Use My Current GPS</button>
            <input id="wMapsLink" value="${escapeHtml(draft.mapsLinkInput)}" placeholder="Or paste Google Maps link / coordinates…">
            <button type="button" class="portal-action-btn" id="parseMapsBtn">Extract</button>
          </div>
          <div class="wizard-two-col" style="margin-top:8px;">
            <div class="form-field">
              <label for="wLat">Latitude</label>
              <input id="wLat" value="${escapeHtml(draft.lat)}" placeholder="-15.3915">
            </div>
            <div class="form-field">
              <label for="wLng">Longitude</label>
              <input id="wLng" value="${escapeHtml(draft.lng)}" placeholder="28.3325">
            </div>
          </div>
          ${renderClusterBadge()}
          <label class="yango-same-check">
            <input type="checkbox" id="wSameYango" ${draft.sameYango ? "checked" : ""}>
            Use same pin for Yango drop-off
          </label>
          ${
            !draft.sameYango
              ? `<div class="wizard-two-col" style="margin-top:8px;">
                  <div class="form-field"><label for="wYangoLat">Yango Latitude</label><input id="wYangoLat" value="${escapeHtml(draft.yangoLat)}"></div>
                  <div class="form-field"><label for="wYangoLng">Yango Longitude</label><input id="wYangoLng" value="${escapeHtml(draft.yangoLng)}"></div>
                </div>`
              : ""
          }
        </div>

        <div class="wizard-block">
          <label>Student Card Preview</label>
          <div class="preview-card-wrap">
            <div class="listing-card">
              <div class="listing-media">
                ${coverSrc ? `<img src="${escapeHtml(coverSrc)}" alt="Cover preview">` : `<div class="house-placeholder">⌂</div>`}
                <div class="listing-media-top">
                  <span class="walk-badge">${draft.lat && draft.lng ? "GPS Pinned" : "No GPS Pin"}</span>
                  <div class="listing-media-right">
                    <span class="price-badge">${escapeHtml(minPrice)}</span>
                  </div>
                </div>
              </div>
              <div class="listing-body">
                <h3 class="listing-title">${escapeHtml(draft.name || "Boarding House Name")}</h3>
                <p class="listing-location">📍 ${escapeHtml(draft.location || "Location")}</p>
                <div class="listing-specs-line">
                  <span class="spec-item">${escapeHtml(topRoom)}</span>
                  <span class="spec-dot">&bull;</span>
                  <span class="spec-item">${escapeHtml(genderText)}</span>
                  ${draft.amenities[0] ? `<span class="spec-dot">&bull;</span><span class="spec-item">${escapeHtml(draft.amenities[0])}</span>` : ""}
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    function renderWizard() {
      const stepsMeta = [
        [1, "Basics"],
        [2, "Rooms"],
        [3, "Photos"],
        [4, "Publish"],
      ];
      overlay.innerHTML = `
        <div class="wizard-sheet" role="dialog" aria-modal="true" aria-label="${isEdit ? "Edit Boarding House" : "Add Boarding House"}">
          <div class="wizard-head">
            <div>
              <h3>${isEdit ? "Edit Boarding House" : "New Boarding House"}</h3>
              <p class="modal-sub">Step ${draft.step} of 4 &bull; ${isEdit ? escapeHtml(existing.id) : (isAdmin ? "Admin Uploader" : "Landlord Uploader")}</p>
            </div>
            <button type="button" class="icon-button" id="closeWizardBtn">✕</button>
          </div>

          <div class="wizard-stepper">
            ${stepsMeta
              .map(([n, label]) => `
                <button type="button" class="step-dot-btn ${draft.step === n ? "active" : ""} ${draft.step > n ? "done" : ""}" data-jump-step="${n}">
                  <span>${draft.step > n ? "✓" : n}</span>
                  <small>${label}</small>
                </button>`)
              .join("")}
          </div>

          <div class="wizard-body">
            ${
              draft.step === 1
                ? renderStep1()
                : draft.step === 2
                  ? renderStep2()
                  : draft.step === 3
                    ? renderStep3()
                    : renderStep4()
            }
          </div>

          <div class="wizard-footer-actions">
            ${
              draft.step > 1
                ? `<button type="button" class="portal-action-btn" id="wizardBackBtn">← Back</button>`
                : `<button type="button" class="portal-action-btn" id="wizardCancelBtn">Cancel</button>`
            }
            ${
              draft.step < 4
                ? `<button type="button" class="primary-button" id="wizardNextBtn">Next →</button>`
                : `<button type="button" class="primary-button" id="wizardSubmitBtn" ${draft.submitting ? "disabled" : ""}>${draft.submitting ? "Publishing…" : (isEdit ? "Save Changes" : "Publish Boarding House")}</button>`
            }
          </div>
        </div>
      `;

      bindWizardEvents();
    }

    function bindWizardEvents() {
      const close = () => overlay.remove();
      overlay.querySelector("#closeWizardBtn")?.addEventListener("click", close);
      overlay.querySelector("#wizardCancelBtn")?.addEventListener("click", close);

      overlay.querySelectorAll("[data-jump-step]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const target = Number(btn.dataset.jumpStep);
          if (target > draft.step && !validateStep(draft.step)) return;
          syncStepInputs();
          draft.step = target;
          renderWizard();
        });
      });

      overlay.querySelector("#wizardBackBtn")?.addEventListener("click", () => {
        syncStepInputs();
        draft.step = Math.max(1, draft.step - 1);
        renderWizard();
      });

      overlay.querySelector("#wizardNextBtn")?.addEventListener("click", () => {
        if (!validateStep(draft.step)) return;
        draft.step = Math.min(4, draft.step + 1);
        renderWizard();
      });

      // Step 1 GPS + campus events
      overlay.querySelector("#step1GpsBtn")?.addEventListener("click", async () => {
        syncStepInputs();
        try {
          toast("Reading device GPS…");
          const pos = await requestCurrentPosition(12000);
          draft.lat = String(Number(pos.latitude.toFixed(6)));
          draft.lng = String(Number(pos.longitude.toFixed(6)));
          await runCampusDetection(draft.lat, draft.lng);
        } catch (err) {
          toast(err.message || "Could not read GPS.");
        }
      });

      overlay.querySelector("#step1ParseMapsBtn")?.addEventListener("click", async () => {
        syncStepInputs();
        const raw = overlay.querySelector("#wStep1MapsLink")?.value || "";
        draft.mapsLinkInput = raw;
        const parsed = parseMapCoordinates(raw);
        if (!parsed) {
          toast("Paste a valid Google Maps link or lat, lng.");
          return;
        }
        draft.lat = String(parsed[0]);
        draft.lng = String(parsed[1]);
        await runCampusDetection(draft.lat, draft.lng);
      });

      overlay.querySelector("#adminAutoClusterBtn")?.addEventListener("click", async () => {
        syncStepInputs();
        if (draft.lat && draft.lng) {
          await runCampusDetection(draft.lat, draft.lng);
          return;
        }
        try {
          toast("Reading device GPS…");
          const pos = await requestCurrentPosition(12000);
          draft.lat = String(Number(pos.latitude.toFixed(6)));
          draft.lng = String(Number(pos.longitude.toFixed(6)));
          await runCampusDetection(draft.lat, draft.lng);
        } catch (err) {
          toast(err.message || "Enter coordinates in Step 4 or allow GPS.");
        }
      });

      overlay.querySelector("#unzaClusterBtn")?.addEventListener("click", () => {
        syncStepInputs();
        for (const u of UNZA_CLUSTER) {
          if (!draft.universities.includes(u)) draft.universities.push(u);
        }
        renderWizard();
      });
      overlay.querySelector("#toggleNewCampusBtn")?.addEventListener("click", () => {
        syncStepInputs();
        draft.showNewCampusBox = !draft.showNewCampusBox;
        renderWizard();
      });
      overlay.querySelector("#saveNewCampusBtn")?.addEventListener("click", async () => {
        syncStepInputs();
        const code = (overlay.querySelector("#newCampusCode")?.value || "").trim().toUpperCase();
        const name = (overlay.querySelector("#newCampusName")?.value || "").trim();
        const city = (overlay.querySelector("#newCampusCity")?.value || "").trim() || "Lusaka";
        const cluster = (overlay.querySelector("#newCampusCluster")?.value || "").trim().toLowerCase();
        if (!code || !name) {
          toast("Enter both a campus code and campus name.");
          return;
        }
        try {
          const res = await apiFetch("/campuses/admin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code, name, city, sub: city, cluster: cluster || code.toLowerCase() }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.detail || "Failed to create campus");
          const createdCode = body.campus?.code || code;
          await fetchCampuses();
          if (!draft.universities.includes(createdCode)) draft.universities.push(createdCode);
          draft.showNewCampusBox = false;
          draft.newCampusCode = "";
          draft.newCampusName = "";
          draft.newCampusCity = "";
          draft.newCampusCluster = "";
          toast(`Campus ${createdCode} created and selected!`);
          renderWizard();
        } catch (err) {
          toast(err.message || "Could not create campus.");
        }
      });
      overlay.querySelectorAll("[data-uni-chip]").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncStepInputs();
          const code = btn.dataset.uniChip;
          if (draft.universities.includes(code)) {
            draft.universities = draft.universities.filter((u) => u !== code);
          } else {
            draft.universities.push(code);
          }
          renderWizard();
        });
      });
      overlay.querySelectorAll("[data-gender-chip]").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncStepInputs();
          draft.gender = btn.dataset.genderChip;
          renderWizard();
        });
      });
      overlay.querySelector("#wLandlordSelect")?.addEventListener("change", (e) => {
        const custom = overlay.querySelector("#wLandlordCustom");
        if (custom) custom.style.display = e.target.value === "__custom__" ? "block" : "none";
      });

      // Step 2 events
      overlay.querySelectorAll("[data-tier-toggle]").forEach((chk) => {
        chk.addEventListener("change", () => {
          syncStepInputs();
          draft.rooms[chk.dataset.tierToggle].enabled = chk.checked;
          renderWizard();
        });
      });
      overlay.querySelector("#toggleMoreTiersBtn")?.addEventListener("click", () => {
        syncStepInputs();
        draft.showMoreTiers = !draft.showMoreTiers;
        renderWizard();
      });

      // Step 3: Cover Photo + Per-Room Photo + Extra Gallery
      overlay.querySelector("#coverUploadInput")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        syncStepInputs();
        draft.uploadingKey = "cover";
        renderWizard();
        try {
          const uploaded = await uploadSingleFile(file, draft.universities);
          draft.cover_image = uploaded.url;
          toast("Cover photo uploaded!");
        } catch (err) {
          toast(err.message || "Cover upload failed.");
        } finally {
          draft.uploadingKey = "";
          renderWizard();
        }
      });
      overlay.querySelector("#removeCoverBtn")?.addEventListener("click", () => {
        syncStepInputs();
        draft.cover_image = "";
        renderWizard();
      });

      overlay.querySelectorAll("[data-room-slot-upload]").forEach((inp) => {
        inp.addEventListener("change", async () => {
          const file = inp.files?.[0];
          if (!file) return;
          const slug = inp.dataset.roomSlotUpload;
          syncStepInputs();
          draft.uploadingKey = slug;
          renderWizard();
          try {
            const uploaded = await uploadSingleFile(file, draft.universities);
            draft.rooms[slug].image = uploaded.url;
            if (!draft.cover_image) draft.cover_image = uploaded.url;
            toast("Room photo attached!");
          } catch (err) {
            toast(err.message || "Room photo upload failed.");
          } finally {
            draft.uploadingKey = "";
            renderWizard();
          }
        });
      });

      overlay.querySelectorAll("[data-remove-room-slot]").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncStepInputs();
          draft.rooms[btn.dataset.removeRoomSlot].image = "";
          renderWizard();
        });
      });

      const dropzone = overlay.querySelector("#uploadDropzone");
      const fileInput = overlay.querySelector("#galleryFileInput");
      async function handleGalleryFiles(fileList) {
        if (!fileList || !fileList.length) return;
        syncStepInputs();
        draft.uploadingKey = "gallery";
        renderWizard();
        try {
          for (const f of fileList) {
            const uploaded = await uploadSingleFile(f, draft.universities);
            uploaded.caption = "Exterior";
            draft.gallery.push(uploaded);
            if (!draft.cover_image && uploaded.type === "image") {
              draft.cover_image = uploaded.url;
            }
          }
          toast(`Uploaded ${fileList.length} file${fileList.length > 1 ? "s" : ""}!`);
        } catch (err) {
          toast(err.message || "Upload failed.");
        } finally {
          draft.uploadingKey = "";
          renderWizard();
        }
      }
      dropzone?.addEventListener("click", () => fileInput?.click());
      dropzone?.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("drag"); });
      dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("drag"));
      dropzone?.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("drag");
        handleGalleryFiles(e.dataTransfer?.files);
      });
      fileInput?.addEventListener("change", () => handleGalleryFiles(fileInput.files));

      overlay.querySelectorAll("[data-remove-media]").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncStepInputs();
          draft.gallery.splice(Number(btn.dataset.removeMedia), 1);
          renderWizard();
        });
      });

      overlay.querySelectorAll("[data-amenity-chip]").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncStepInputs();
          const val = btn.dataset.amenityChip;
          if (draft.amenities.includes(val)) {
            draft.amenities = draft.amenities.filter((a) => a !== val);
          } else {
            draft.amenities.push(val);
          }
          renderWizard();
        });
      });
      overlay.querySelector("#addCustomAmenityBtn")?.addEventListener("click", () => {
        syncStepInputs();
        const val = overlay.querySelector("#wCustomAmenity")?.value.trim();
        if (val && !draft.amenities.includes(val)) {
          draft.amenities.push(val);
          renderWizard();
        }
      });

      // Step 4 events
      overlay.querySelector("#useMyGpsBtn")?.addEventListener("click", async () => {
        syncStepInputs();
        try {
          toast("Reading device GPS…");
          const pos = await requestCurrentPosition(12000);
          draft.lat = String(Number(pos.latitude.toFixed(6)));
          draft.lng = String(Number(pos.longitude.toFixed(6)));
          if (!isAdmin) {
            await runCampusDetection(draft.lat, draft.lng);
          } else {
            toast("GPS coordinates filled!");
            renderWizard();
          }
        } catch (err) {
          toast(err.message || "Could not get device GPS.");
        }
      });

      overlay.querySelector("#parseMapsBtn")?.addEventListener("click", async () => {
        syncStepInputs();
        const raw = overlay.querySelector("#wMapsLink")?.value || "";
        draft.mapsLinkInput = raw;
        const parsed = parseMapCoordinates(raw);
        if (!parsed) {
          toast("Could not find coordinates in that link. Try pasting lat, lng or full Maps URL.");
          return;
        }
        draft.lat = String(parsed[0]);
        draft.lng = String(parsed[1]);
        if (!isAdmin) {
          await runCampusDetection(draft.lat, draft.lng);
        } else {
          toast(`Extracted ${parsed[0]}, ${parsed[1]}`);
          renderWizard();
        }
      });

      overlay.querySelector("#wSameYango")?.addEventListener("change", (e) => {
        syncStepInputs();
        draft.sameYango = e.target.checked;
        renderWizard();
      });

      overlay.querySelector("#wizardSubmitBtn")?.addEventListener("click", async () => {
        if (!validateStep(1)) return;
        syncStepInputs();
        const payload = buildPayload();
        draft.submitting = true;
        renderWizard();

        try {
          let res;
          if (isEdit) {
            if (isAdmin) {
              res = await apiFetch(`/boardinghouse/admin/update/${encodeURIComponent(existing.id)}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
              });
            } else {
              res = await apiFetch(`/boardinghouse/landlord/update/${encodeURIComponent(existing.id)}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ university: payload.universities?.[0] || null, updates: payload }),
              });
            }
          } else {
            const createUrl = isAdmin
              ? "/boardinghouse/admin/assign_boardinghouse"
              : "/boardinghouse/landlord/create";
            res = await apiFetch(createUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
          }

          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.detail || `Server returned ${res.status}`);
          overlay.remove();
          const notified = (body.notified_universities || []).join(", ");
          toast(
            isEdit
              ? `Saved changes to ${payload.name}!`
              : `Published ${payload.name} (${body.boardinghouse_id})${notified ? ` · Notified ${notified}` : ""}`
          );
          await loadListings();
        } catch (err) {
          toast(err.message || "Failed to publish boarding house.");
          draft.submitting = false;
          renderWizard();
        }
      });
    }

    renderWizard();
  }

  fetchCampuses();
  fetchLandlords();
  loadListings();
  if (isAdmin) loadScoutReports();
  if (!isAdmin) loadRecords();
}
