import { requestCurrentPosition } from "./api.js?v=20261204-1";

const CAMPUSES = [
  { code: "UNZAM", label: "UNZAM (UNZA)" },
  { code: "CUZ", label: "CUZ (Cavendish)" },
  { code: "CHRESO", label: "CHRESO" },
  { code: "UNILUS", label: "UNILUS" },
];

const UNZA_CLUSTER = ["UNZAM", "CHRESO", "UNILUS"];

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
    tab: "listings", // "listings" | "tools"
    listings: [],
    landlords: [],
    linkedBanner: initialLinked,
    loading: false,
    error: "",
    search: "",
    campusFilter: "ALL",
  };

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
                ${CAMPUSES.map(
                  (c) => `<button type="button" class="filter-chip ${pState.campusFilter === c.code ? "active" : ""}" data-campus-filter="${c.code}">${escapeHtml(c.code)}</button>`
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
                                : ""
                            }
                          </div>
                        </article>`;
                    })
                    .join("")}
                </div>`
      }
    `;
  }

  function renderToolsTab() {
    return `
      <section class="portal-hero">
        <div>
          <h2>Admin Tools</h2>
          <p>Campus announcements, events, commute cache &amp; logs</p>
        </div>
      </section>
      <div class="portal-tools-list">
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

  function renderShell() {
    document.title = `${isAdmin ? "Admin Portal" : "Landlord Portal"} | KLENO`;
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
                  <button type="button" class="portal-tab-btn ${pState.tab === "tools" ? "active" : ""}" data-portal-tab="tools">Tools</button>
                </div>`
              : ""
          }
          <button type="button" class="topbar-pill" id="portalLogoutBtn">Sign Out</button>
        </header>
        <main class="content portal-content">
          ${pState.tab === "tools" && isAdmin ? renderToolsTab() : renderListingsTab()}
        </main>
      </div>
      <div class="toast" id="toast" role="status"></div>
    `;

    bindShellEvents();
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
        renderShell();
      });
    });

    bindListingControlsOnly();
    bindToolsEvents();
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
  }

  function bindToolsEvents() {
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
        { id: "uni", label: "University (UNZAM, CUZ, CHRESO, UNILUS)", value: "UNZAM" },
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
        { id: "uni", label: "University (UNZAM, CUZ, CHRESO, UNILUS)", value: "UNZAM" },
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
                    </div>
                  </div>
                  <div class="chip-toggle-grid">
                    ${CAMPUSES.map((c) => {
                      const on = draft.universities.includes(c.code);
                      return `<button type="button" class="toggle-pill ${on ? "active" : ""}" data-uni-chip="${c.code}">${on ? "✓ " : ""}${escapeHtml(c.label)}</button>`;
                    }).join("")}
                  </div>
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

  fetchLandlords();
  loadListings();
}
