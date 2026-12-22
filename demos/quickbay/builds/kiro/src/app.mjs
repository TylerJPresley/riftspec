// QuickBay workstation controller. All dynamic DOM is built with el()/createElement, text nodes, and setAttribute.
import {
  getBays, getBayById, getServices, getServiceById, getShopMeta, getValidStartTimes,
  formatMinutes, shiftIsoDate, isValidIsoDate,
} from "./catalog.mjs";
import {
  ALLOWED_TRANSITIONS, ALL_STATUSES, getNextPrimaryStatus, detectBayConflict, findNextOpenSlot,
  upsertAppointment, transitionAppointmentStatus, getBayBoardSnapshot, computeDailyKpis, filterQueue,
  getCustomerVehicleHistory, buildReturnVisitDraft,
} from "./scheduler.mjs";
import { loadState, saveAppointments, exportStateJson, importStateJson, resetState, MAX_IMPORT_BYTES } from "./storage.mjs";
import { el, icon, sanitizeTelHref } from "./dom.mjs";
import {
  STATUS_LABELS, ACTION_LABELS, STATUS_ICONS, localIsoDate, formatUsd, timeRange, vehicleLabel, formatDateLong,
} from "./format.mjs";

const todayDate = localIsoDate();
const loaded = loadState(todayDate);
const state = { appointments: loaded.state.appointments, health: loaded.health, notice: loaded.notice };
const view = {
  activeSection: "floor",
  selectedDate: todayDate,
  filters: { search: "", bayId: "all", status: "all", serviceId: "all" },
  editingAppointmentId: null,
  historyTarget: null,
  mobileNavOpen: false,
};
const refs = {};
let lastTrigger = null;

const $ = (id) => document.getElementById(id);

function announce(message) {
  const region = $("live-announcer");
  region.textContent = "";
  setTimeout(() => { region.textContent = message; }, 30);
}

function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function restoreFocus(trigger) {
  if (trigger && trigger.isConnected) { trigger.focus(); return; }
  const key = trigger && trigger.dataset ? trigger.dataset.focusKey : null;
  if (key) {
    const apptId = trigger.dataset.apptId;
    const match = [...document.querySelectorAll("[data-focus-key]")].find(
      (n) => n.dataset.focusKey === key && n.dataset.apptId === apptId && n.offsetParent !== null,
    );
    if (match) { match.focus(); return; }
  }
  $("main").focus();
}

function statusBadge(status) {
  return el("span", { class: "badge", "data-status": status }, [icon(STATUS_ICONS[status], 14), STATUS_LABELS[status]]);
}

function button(label, onclick, opts = {}) {
  return el("button", {
    type: "button",
    class: `btn ${opts.primary ? "btn-primary" : ""} ${opts.small ? "btn-sm" : ""}`.trim(),
    "aria-label": opts.aria,
    "data-focus-key": opts.focusKey,
    onclick,
  }, [opts.icon ? icon(opts.icon, 16) : null, label]);
}

/* ---------- state changes ---------- */

function commit(appointments, message) {
  const result = saveAppointments({ version: 1, appointments: state.appointments }, appointments);
  state.appointments = appointments;
  state.health = result.health;
  state.notice = result.notice;
  refresh();
  if (message) announce(message);
}

function showFloorNotice(message) {
  refs.floorNotice.replaceChildren(
    el("span", {}, message),
    button("Dismiss", () => { refs.floorNotice.hidden = true; }, { small: true }),
  );
  refs.floorNotice.hidden = false;
}

function advance(appt, toStatus, focusKey) {
  const res = transitionAppointmentStatus(state.appointments, appt.id, toStatus, new Date().toISOString());
  if (!res.ok) {
    const msg = res.reason === "bay-occupied"
      ? `${getBayById(appt.bayId).name} is occupied by ${res.conflict.customerName} (${vehicleLabel(res.conflict)}). Mark that vehicle ready first.`
      : res.error;
    showFloorNotice(msg);
    announce(msg);
    return;
  }
  refs.floorNotice.hidden = true;
  commit(res.appointments, `${appt.customerName} is now ${STATUS_LABELS[toStatus]}.`);
  focusAfter(appt.id, focusKey);
}

function focusAfter(id, focusKey) {
  const nodes = [...document.querySelectorAll(`[data-appt-id]`)].filter(
    (n) => n.dataset.apptId === id && n.offsetParent !== null,
  );
  const sameKey = nodes.find((n) => n.dataset.focusKey === focusKey);
  (sameKey || nodes[0] || $("main")).focus();
}

/* ---------- shell ---------- */

const SECTIONS = [
  { id: "floor", label: "Live Floor & Queue", icon: "grid" },
  { id: "catalog", label: "Bays & Packages", icon: "bay" },
  { id: "data", label: "Data & Backup", icon: "data" },
];

function buildShell() {
  const nav = $("nav");
  nav.replaceChildren(
    el("ul", { class: "nav-list" }, [
      ...SECTIONS.map((s) => el("li", {}, el("button", {
        type: "button", class: "nav-item", "data-section": s.id,
        "aria-current": s.id === view.activeSection ? "page" : null,
        onclick: () => { setSection(s.id); closeNav(false); },
      }, [icon(s.icon), s.label]))),
      el("li", {}, el("a", { class: "nav-item", href: "./blueprints.html" }, [icon("book"), "Blueprints Viewer"])),
      el("li", {}, el("a", { class: "nav-item", href: "https://riftspec.com/", rel: "noopener" }, [icon("link"), "Back to riftspec.com"])),
    ]),
  );
  refs.menuBtn = el("button", {
    type: "button", class: "btn btn-menu", "aria-controls": "sidebar", "aria-expanded": "false", onclick: toggleNav,
  }, [icon("menu"), el("span", {}, "Menu")]);
  refs.title = el("h1", { class: "page-title" }, getShopMeta().name);
  $("topbar").replaceChildren(
    refs.menuBtn,
    refs.title,
    el("button", { type: "button", class: "btn btn-primary", id: "new-btn", onclick: (e) => openBooking(null, e.currentTarget) }, [icon("plus", 16), "New Appointment"]),
  );
  $("scrim").addEventListener("click", () => closeNav(true));
}

function toggleNav() {
  if (view.mobileNavOpen) closeNav(true);
  else openNav();
}

function setPageInert(on) {
  const content = document.querySelector(".content");
  if (!content) return;
  if (on) content.setAttribute("inert", "");
  else content.removeAttribute("inert");
}

function openNav() {
  view.mobileNavOpen = true;
  $("sidebar").classList.add("open");
  $("scrim").hidden = false;
  refs.menuBtn.setAttribute("aria-expanded", "true");
  setPageInert(true);
  $("nav").querySelector(".nav-item").focus();
}

function closeNav(returnFocus) {
  if (!view.mobileNavOpen) return;
  view.mobileNavOpen = false;
  $("sidebar").classList.remove("open");
  $("scrim").hidden = true;
  refs.menuBtn.setAttribute("aria-expanded", "false");
  setPageInert(false);
  if (returnFocus) refs.menuBtn.focus();
}

function setSection(id) {
  view.activeSection = id;
  for (const s of SECTIONS) {
    refs.sections[s.id].hidden = s.id !== id;
  }
  for (const b of $("nav").querySelectorAll("button[data-section]")) {
    if (b.dataset.section === id) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  refs.title.textContent = SECTIONS.find((s) => s.id === id).label;
  document.title = `QuickBay Auto Service | ${refs.title.textContent}`;
  announce(`${refs.title.textContent} view.`);
}

/* ---------- floor view ---------- */

function buildFloor() {
  refs.floorNotice = el("div", { class: "notice notice-warn inline-notice", role: "alert", hidden: true });
  refs.kpis = el("section", { class: "kpis", "aria-label": "Daily key figures" });
  refs.board = el("section", { class: "board", "aria-label": "3-Bay Live Board" });
  refs.dateLabel = el("p", { class: "date-label", "aria-live": "off" });
  refs.dateInput = el("input", {
    type: "date", id: "date-input", class: "field", value: view.selectedDate,
    onchange: (e) => { if (isValidIsoDate(e.target.value)) { view.selectedDate = e.target.value; refresh(); announce(`Showing ${formatDateLong(view.selectedDate)}.`); } },
  });
  refs.search = el("input", {
    type: "search", id: "queue-search", class: "field", placeholder: "Customer, phone, vehicle, or plate", autocomplete: "off",
    oninput: (e) => { view.filters.search = e.target.value; refresh(); },
  });
  const bayOpts = [el("option", { value: "all" }, "All bays"), ...getBays().map((b) => el("option", { value: b.id }, `${b.name} (${b.specialty})`))];
  const statusOpts = [el("option", { value: "all" }, "All statuses"), ...ALL_STATUSES.map((s) => el("option", { value: s }, STATUS_LABELS[s]))];
  const svcOpts = [el("option", { value: "all" }, "All packages"), ...getServices().map((s) => el("option", { value: s.id }, s.name))];
  const sel = (id, opts, key) => el("select", { id, class: "field", onchange: (e) => { view.filters[key] = e.target.value; refresh(); } }, opts);
  refs.bayFilter = sel("filter-bay", bayOpts, "bayId");
  refs.statusFilter = sel("filter-status", statusOpts, "status");
  refs.serviceFilter = sel("filter-service", svcOpts, "serviceId");
  refs.counter = el("p", { class: "counter", role: "status" });
  refs.results = el("div", { class: "results" });

  const lab = (text, id, control) => el("div", { class: "field-group" }, [el("label", { for: id }, text), control]);
  const dateBar = el("div", { class: "datebar" }, [
    button("Prev", () => shiftDate(-1), { aria: "Previous day" }),
    button("Today", () => { view.selectedDate = todayDate; refresh(); announce("Showing today."); }),
    button("Next", () => shiftDate(1), { aria: "Next day" }),
    lab("Date", "date-input", refs.dateInput),
  ]);
  const filters = el("div", { class: "filters" }, [
    lab("Search", "queue-search", refs.search),
    lab("Bay", "filter-bay", refs.bayFilter),
    lab("Status", "filter-status", refs.statusFilter),
    lab("Package", "filter-service", refs.serviceFilter),
  ]);
  return el("div", { class: "section", id: "sec-floor" }, [
    refs.floorNotice,
    refs.kpis,
    el("h2", { class: "section-title" }, "3-Bay Live Board"),
    refs.board,
    el("h2", { class: "section-title" }, "Schedule Queue"),
    refs.dateLabel,
    dateBar,
    filters,
    refs.counter,
    refs.results,
  ]);
}

function shiftDate(delta) {
  view.selectedDate = shiftIsoDate(view.selectedDate, delta);
  refresh();
  announce(`Showing ${formatDateLong(view.selectedDate)}.`);
}

function kpiItem(label, value, sub) {
  return el("div", { class: "kpi" }, [
    el("span", { class: "kpi-label" }, label),
    el("span", { class: "kpi-value" }, value),
    sub ? el("span", { class: "kpi-sub" }, sub) : null,
  ]);
}

function renderKpis() {
  const k = computeDailyKpis(state.appointments, view.selectedDate, {
    nowMin: view.selectedDate === todayDate ? nowMin() : undefined,
  });
  const slot = k.nextOpenSlot;
  const slotText = slot ? `Next open: ${getBayById(slot.bayId).name} ${formatMinutes(slot.startMin)}` : "No open slot left";
  refs.kpis.replaceChildren(
    kpiItem("Bays Active", `${k.baysOccupied} / ${k.totalBays}`),
    kpiItem("Waiting / Checked-In", String(k.checkedInCount)),
    kpiItem("Ready for Pickup", String(k.readyCount)),
    kpiItem(view.selectedDate === todayDate ? "Completed Today" : "Completed", String(k.completedCount)),
    kpiItem("Completed / Projected Revenue", `${formatUsd(k.completedRevenueUsd)} / ${formatUsd(k.projectedRevenueUsd)}`, slotText),
  );
}

function vehicleCard(appt, role) {
  const next = getNextPrimaryStatus(appt.status);
  const name = appt.customerName;
  const actions = [];
  if (next) {
    actions.push(el("button", {
      type: "button", class: "btn btn-primary btn-sm", "data-appt-id": appt.id, "data-focus-key": "advance",
      "aria-label": `${ACTION_LABELS[next]} for ${name}`,
      onclick: () => advance(appt, next, "advance"),
    }, ACTION_LABELS[next]));
  }
  actions.push(el("button", {
    type: "button", class: "btn btn-sm", "data-appt-id": appt.id, "data-focus-key": "edit",
    "aria-label": `Edit booking for ${name}`, onclick: (e) => openBooking(appt, e.currentTarget),
  }, "Edit"));
  actions.push(el("button", {
    type: "button", class: "btn btn-sm", "data-appt-id": appt.id, "data-focus-key": "history",
    "aria-label": `View history for ${name}`, onclick: (e) => openHistory(appt, e.currentTarget),
  }, "History"));
  return el("li", { class: `vcard vcard-${role}` }, [
    el("div", { class: "vcard-head" }, [el("strong", {}, formatMinutes(appt.startMin)), statusBadge(appt.status)]),
    el("p", { class: "vcard-name" }, name),
    el("p", { class: "vcard-meta" }, `${vehicleLabel(appt)}${appt.licensePlate ? ` | ${appt.licensePlate}` : ""}`),
    el("p", { class: "vcard-meta" }, `${getServiceById(appt.serviceId).shortName} | ${timeRange(appt)}`),
    el("div", { class: "actions" }, actions),
  ]);
}

function laneSection(title, items, role, hint) {
  if (!items.length && !hint) return null;
  return el("div", { class: "lane" }, [
    el("h4", { class: "lane-title" }, title),
    hint ? el("p", { class: "lane-hint" }, hint) : null,
    items.length ? el("ul", { class: "vlist" }, items.map((a) => vehicleCard(a, role))) : null,
  ]);
}

function renderBoard() {
  const snap = getBayBoardSnapshot(state.appointments, view.selectedDate);
  refs.board.replaceChildren(...snap.map((s) => {
    const occupied = Boolean(s.activeInBay);
    const hint = occupied && s.waitingQueue.length
      ? `Occupied by ${s.activeInBay.customerName}. Mark that vehicle ready before moving another in.`
      : null;
    const empty = !s.activeInBay && !s.readyVehicle && !s.waitingQueue.length && !s.upcomingQueue.length;
    return el("article", { class: "bay", "aria-labelledby": `bay-title-${s.bay.id}` }, [
      el("header", { class: "bay-head" }, [
        el("h3", { id: `bay-title-${s.bay.id}` }, `${s.bay.name}: ${s.bay.specialty}`),
        el("p", { class: "bay-tech" }, [icon("wrench", 14), `Technician ${s.bay.technician}`]),
        el("span", { class: `badge occupancy ${occupied ? "is-busy" : "is-open"}` }, [icon(occupied ? "wrench" : "check", 14), occupied ? "Occupied" : "Open"]),
      ]),
      laneSection("In bay", s.activeInBay ? [s.activeInBay] : [], "in-bay"),
      laneSection("Ready for pickup", s.readyVehicle ? [s.readyVehicle] : [], "ready"),
      laneSection("Checked in", s.waitingQueue, "checked-in", hint),
      laneSection("Scheduled", s.upcomingQueue, "scheduled"),
      el("p", { class: "bay-foot" }, empty ? "Nothing active on this bay." : `${s.completedCount} completed of ${s.totalCount} booked.`),
    ]);
  }));
}

function statusMenu(appt) {
  const options = ALLOWED_TRANSITIONS[appt.status];
  if (!options.length) return null;
  return el("select", {
    class: "field field-sm", "aria-label": `Change status for ${appt.customerName}`,
    onchange: (e) => { const v = e.target.value; e.target.value = ""; if (v) advance(appt, v, "status"); },
    "data-appt-id": appt.id, "data-focus-key": "status",
  }, [el("option", { value: "" }, "Change status"), ...options.map((s) => el("option", { value: s }, STATUS_LABELS[s]))]);
}

function rowActions(appt) {
  const next = getNextPrimaryStatus(appt.status);
  return el("div", { class: "actions" }, [
    next ? el("button", {
      type: "button", class: "btn btn-primary btn-sm", "data-appt-id": appt.id, "data-focus-key": "advance",
      "aria-label": `Next stage for ${appt.customerName}: ${ACTION_LABELS[next]}`, onclick: () => advance(appt, next, "advance"),
    }, "Next Stage") : null,
    el("button", {
      type: "button", class: "btn btn-sm", "data-appt-id": appt.id, "data-focus-key": "edit",
      "aria-label": `Edit booking for ${appt.customerName}`, onclick: (e) => openBooking(appt, e.currentTarget),
    }, "Edit"),
    el("button", {
      type: "button", class: "btn btn-sm", "data-appt-id": appt.id, "data-focus-key": "history",
      "aria-label": `View history for ${appt.customerName}`, onclick: (e) => openHistory(appt, e.currentTarget),
    }, "History"),
    statusMenu(appt),
  ]);
}

function telNode(phone) {
  const href = sanitizeTelHref(phone);
  return href ? el("a", { href, class: "tel" }, phone) : el("span", {}, phone);
}

function renderQueue() {
  const dayAll = state.appointments.filter((a) => a.date === view.selectedDate);
  const rows = filterQueue(state.appointments, { ...view.filters, date: view.selectedDate });
  refs.dateLabel.textContent = formatDateLong(view.selectedDate) + (view.selectedDate === todayDate ? " (today)" : "");
  refs.dateInput.value = view.selectedDate;
  refs.counter.textContent = `Showing ${rows.length} of ${dayAll.length} appointments`;
  if (!rows.length) {
    refs.results.replaceChildren(el("div", { class: "empty" }, [
      el("p", {}, dayAll.length ? "No appointments match these filters." : "No appointments on this date."),
      dayAll.length ? button("Clear Filters", clearFilters, { primary: true }) : null,
    ]));
    return;
  }
  const table = el("div", { class: "table-wrap queue-table" }, el("table", { class: "queue" }, [
    el("caption", { class: "sr-only" }, "Schedule queue in chronological order"),
    el("thead", {}, el("tr", {}, ["Time and bay", "Customer", "Vehicle", "Package", "Status", "Actions"].map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, rows.map((a) => el("tr", {}, [
      el("td", {}, [el("strong", {}, formatMinutes(a.startMin)), el("div", { class: "muted" }, getBayById(a.bayId).name)]),
      el("td", {}, [el("div", {}, a.customerName), el("div", { class: "muted" }, telNode(a.customerPhone))]),
      el("td", {}, [el("div", {}, `${a.vehicleYear} ${a.vehicleMake} ${a.vehicleModel}`), el("div", { class: "muted" }, a.licensePlate)]),
      el("td", {}, [el("div", {}, getServiceById(a.serviceId).shortName), el("div", { class: "muted" }, `${formatUsd(a.priceUsd)} | ${a.durationMin} min`)]),
      el("td", {}, statusBadge(a.status)),
      el("td", {}, rowActions(a)),
    ]))),
  ]));
  const cards = el("ul", { class: "queue-cards" }, rows.map((a) => el("li", { class: "qcard" }, [
    el("div", { class: "vcard-head" }, [el("strong", {}, `${formatMinutes(a.startMin)} | ${getBayById(a.bayId).name}`), statusBadge(a.status)]),
    el("p", { class: "vcard-name" }, a.customerName),
    el("p", { class: "vcard-meta" }, telNode(a.customerPhone)),
    el("p", { class: "vcard-meta" }, `${vehicleLabel(a)}${a.licensePlate ? ` | ${a.licensePlate}` : ""}`),
    el("p", { class: "vcard-meta" }, `${getServiceById(a.serviceId).name} | ${formatUsd(a.priceUsd)}`),
    rowActions(a),
  ])));
  refs.results.replaceChildren(table, cards);
}

function clearFilters() {
  view.filters = { search: "", bayId: "all", status: "all", serviceId: "all" };
  refs.search.value = "";
  refs.bayFilter.value = "all";
  refs.statusFilter.value = "all";
  refs.serviceFilter.value = "all";
  refresh();
  announce("Filters cleared.");
  refs.search.focus();
}

/* ---------- catalog and data views ---------- */

function buildCatalogView() {
  return el("div", { class: "section", id: "sec-catalog" }, [
    el("h2", { class: "section-title" }, "Service Bays"),
    el("ul", { class: "ref-grid" }, getBays().map((b) => el("li", { class: "card" }, [
      el("h3", {}, `${b.name}: ${b.specialty}`),
      el("p", {}, `Technician ${b.technician}`),
    ]))),
    el("h2", { class: "section-title" }, "Service Packages"),
    el("ul", { class: "ref-grid" }, getServices().map((s) => el("li", { class: "card" }, [
      el("h3", {}, s.name),
      el("p", {}, `${s.durationMin} min | ${formatUsd(s.priceUsd)}`),
      el("p", { class: "muted" }, s.description),
    ]))),
    el("h2", { class: "section-title" }, "Operating Window"),
    el("p", {}, "Bookings run 8:00 AM to 5:30 PM local time, starting on 15-minute increments, and must finish by closing."),
  ]);
}

function buildDataView() {
  refs.health = el("p", { class: "muted" });
  refs.dataMsg = el("div", { class: "notice", role: "status", hidden: true });
  refs.importInput = el("input", {
    type: "file", id: "import-file", class: "field", accept: "application/json,.json", onchange: onImportFile,
  });
  return el("div", { class: "section", id: "sec-data" }, [
    el("h2", { class: "section-title" }, "Data & Backup"),
    refs.health,
    refs.dataMsg,
    el("div", { class: "card stack" }, [
      el("h3", {}, "Export backup"),
      el("p", {}, "Download the full schedule as a JSON file."),
      button("Export backup", exportBackup, { primary: true, icon: "download" }),
    ]),
    el("div", { class: "card stack" }, [
      el("h3", {}, "Import backup"),
      el("p", {}, "Choose a QuickBay backup (up to 64 KB). Invalid files are rejected and your schedule stays as it is."),
      el("label", { for: "import-file" }, "Backup file"),
      refs.importInput,
    ]),
    el("div", { class: "card stack" }, [
      el("h3", {}, "Reset to sample shop day"),
      el("p", {}, "Replace the whole schedule with a fresh sample day for today. This needs confirmation."),
      button("Reset to sample day", (e) => openReset(e.currentTarget), { icon: "refresh" }),
    ]),
  ]);
}

function dataMessage(text, isError) {
  refs.dataMsg.className = `notice ${isError ? "notice-error" : "notice-ok"}`;
  refs.dataMsg.textContent = text;
  refs.dataMsg.hidden = false;
  announce(text);
}

function exportBackup() {
  const blob = new Blob([exportStateJson({ appointments: state.appointments })], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = el("a", { href: url, download: `quickbay-backup-${todayDate}.json` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  dataMessage(`Backup downloaded as quickbay-backup-${todayDate}.json.`, false);
}

function onImportFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) {
    dataMessage("Import failed: the file is larger than 64 KB. Your schedule was not changed.", true);
    e.target.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => dataMessage("Import failed: the file could not be read. Your schedule was not changed.", true);
  reader.onload = () => {
    const res = importStateJson(String(reader.result));
    if (!res.ok) {
      dataMessage(`Import failed: ${res.error} Your schedule was not changed.`, true);
    } else {
      state.appointments = res.state.appointments;
      state.health = res.health;
      state.notice = res.warnings[0] || null;
      refresh();
      dataMessage(`Imported ${res.state.appointments.length} appointments.`, false);
    }
    e.target.value = "";
  };
  reader.readAsText(file);
}

/* ---------- dialogs ---------- */

function field(labelText, id, control, extra) {
  return el("div", { class: "field-group" }, [el("label", { for: id }, labelText), control, extra || null]);
}

function closeDialog(dialog) {
  if (dialog.open) dialog.close();
}

function buildBookingDialog() {
  const f = refs.form = {};
  f.title = el("h2", { id: "booking-title" }, "New Appointment");
  f.date = el("input", { type: "date", id: "f-date", class: "field", required: true, onchange: evaluate });
  f.bay = el("select", { id: "f-bay", class: "field", onchange: evaluate }, getBays().map((b) => el("option", { value: b.id }, `${b.name}: ${b.specialty}`)));
  f.service = el("select", { id: "f-service", class: "field", onchange: () => { fillStartOptions(); evaluate(); } },
    getServices().map((s) => el("option", { value: s.id }, `${s.name} (${s.durationMin} min, ${formatUsd(s.priceUsd)})`)));
  f.start = el("select", { id: "f-start", class: "field", onchange: evaluate });
  f.status = el("select", { id: "f-status", class: "field", onchange: evaluate });
  f.name = el("input", { type: "text", id: "f-name", class: "field", required: true, maxlength: "80", autocomplete: "off" });
  f.phone = el("input", { type: "tel", id: "f-phone", class: "field", required: true, maxlength: "20", autocomplete: "off" });
  f.year = el("input", { type: "number", id: "f-year", class: "field", required: true, min: "1950", max: "2035", step: "1", inputmode: "numeric" });
  f.make = el("input", { type: "text", id: "f-make", class: "field", required: true, maxlength: "40", autocomplete: "off" });
  f.model = el("input", { type: "text", id: "f-model", class: "field", required: true, maxlength: "40", autocomplete: "off" });
  f.plate = el("input", { type: "text", id: "f-plate", class: "field", maxlength: "16", autocomplete: "off" });
  f.notes = el("textarea", {
    id: "f-notes", class: "field", rows: "3", maxlength: "280",
    oninput: () => { f.counter.textContent = `${f.notes.value.length} / 280`; },
  });
  f.counter = el("span", { class: "muted", "aria-live": "off" }, "0 / 280");
  f.banner = el("div", { class: "notice", role: "status", id: "conflict-banner" });
  f.errors = el("div", { class: "notice notice-error", role: "alert", hidden: true });
  f.save = el("button", { type: "submit", class: "btn btn-primary", id: "f-save" }, "Save Appointment");
  const form = el("form", { class: "form", novalidate: true, onsubmit: onBookingSubmit }, [
    el("div", { class: "form-grid" }, [
      field("Date", "f-date", f.date),
      field("Service bay", "f-bay", f.bay),
      field("Service package", "f-service", f.service),
      field("Start time", "f-start", f.start),
      field("Status", "f-status", f.status),
      field("Customer name", "f-name", f.name),
      field("Phone", "f-phone", f.phone),
      field("Vehicle year", "f-year", f.year),
      field("Vehicle make", "f-make", f.make),
      field("Vehicle model", "f-model", f.model),
      field("License plate", "f-plate", f.plate),
    ]),
    field("Notes", "f-notes", f.notes, f.counter),
    f.banner,
    f.errors,
    el("div", { class: "dialog-actions" }, [
      el("button", { type: "button", class: "btn", onclick: () => closeDialog(refs.bookingDialog) }, "Cancel"),
      f.save,
    ]),
  ]);
  refs.bookingDialog = el("dialog", { class: "modal", "aria-labelledby": "booking-title" }, [f.title, form]);
  refs.bookingDialog.addEventListener("close", () => { view.editingAppointmentId = null; restoreFocus(lastTrigger); });
  return refs.bookingDialog;
}

function fillStartOptions(selected) {
  const f = refs.form;
  const svc = getServiceById(f.service.value);
  const times = getValidStartTimes(svc.durationMin);
  const keep = selected ?? Number(f.start.value);
  f.start.replaceChildren(...times.map((t) => el("option", { value: String(t) }, formatMinutes(t))));
  f.start.value = times.includes(keep) ? String(keep) : String(times[0]);
}

function fillStatusOptions(current, editing) {
  const f = refs.form;
  const options = editing ? [current, ...ALLOWED_TRANSITIONS[current]] : ["scheduled", "checked-in"];
  f.status.replaceChildren(...options.map((s) => el("option", { value: s }, STATUS_LABELS[s])));
  f.status.value = current;
}

function formCandidate() {
  const f = refs.form;
  return {
    id: view.editingAppointmentId || undefined,
    date: f.date.value,
    bayId: f.bay.value,
    serviceId: f.service.value,
    startMin: Number(f.start.value),
    status: f.status.value,
  };
}

function evaluate() {
  const f = refs.form;
  const cand = formCandidate();
  const res = detectBayConflict(state.appointments, cand, { excludeId: cand.id });
  f.errors.hidden = true;
  if (!res.hasConflict) {
    f.banner.className = "notice notice-ok";
    f.banner.replaceChildren(el("span", {}, `${getBayById(cand.bayId)?.name ?? "Bay"} is open at ${formatMinutes(cand.startMin)}.`));
    f.save.disabled = false;
    return res;
  }
  const slot = res.reason === "invalid-input" ? null : findNextOpenSlot(state.appointments, {
    date: cand.date, bayId: cand.bayId, serviceId: cand.serviceId, preferredStartMin: cand.startMin, excludeId: cand.id,
  });
  f.banner.className = "notice notice-warn";
  f.banner.replaceChildren(
    el("span", {}, res.message),
    slot
      ? el("button", {
        type: "button", class: "btn btn-sm", id: "use-slot",
        onclick: () => {
          f.bay.value = slot.bayId;
          fillStartOptions(slot.startMin);
          evaluate();
          announce(`Moved to ${getBayById(slot.bayId).name} at ${formatMinutes(slot.startMin)}.`);
        },
      }, `Use Next Open Slot (${getBayById(slot.bayId).name}, ${formatMinutes(slot.startMin)})`)
      : el("span", {}, res.reason === "invalid-input" ? "" : " No open slot remains on this date."),
  );
  f.save.disabled = true;
  announce(res.message);
  return res;
}

function openBooking(source, trigger) {
  lastTrigger = trigger || null;
  const f = refs.form;
  const editing = Boolean(source && source.id);
  view.editingAppointmentId = editing ? source.id : null;
  let draft = source;
  if (!source) {
    const svc = getServices()[1];
    const slot = findNextOpenSlot(state.appointments, {
      date: view.selectedDate, bayId: getBays()[0].id, serviceId: svc.id, preferredStartMin: view.selectedDate === todayDate ? Math.ceil(nowMin() / 15) * 15 : undefined,
    });
    draft = {
      date: view.selectedDate, bayId: slot?.bayId ?? getBays()[0].id, serviceId: svc.id, startMin: slot?.startMin ?? 480,
      status: "scheduled", customerName: "", customerPhone: "", vehicleYear: "", vehicleMake: "", vehicleModel: "", licensePlate: "", notes: "",
    };
  }
  f.title.textContent = editing ? "Edit Appointment" : "New Appointment";
  f.date.value = draft.date;
  f.bay.value = draft.bayId;
  f.service.value = draft.serviceId;
  fillStartOptions(draft.startMin);
  fillStatusOptions(draft.status || "scheduled", editing);
  f.name.value = draft.customerName || "";
  f.phone.value = draft.customerPhone || "";
  f.year.value = draft.vehicleYear ? String(draft.vehicleYear) : "";
  f.make.value = draft.vehicleMake || "";
  f.model.value = draft.vehicleModel || "";
  f.plate.value = draft.licensePlate || "";
  f.notes.value = draft.notes || "";
  f.counter.textContent = `${f.notes.value.length} / 280`;
  evaluate();
  refs.bookingDialog.showModal();
  f.name.focus();
}

function onBookingSubmit(e) {
  e.preventDefault();
  const f = refs.form;
  const cand = formCandidate();
  const draft = {
    ...cand,
    customerName: f.name.value,
    customerPhone: f.phone.value,
    vehicleYear: f.year.value.trim() === "" ? null : Number(f.year.value),
    vehicleMake: f.make.value,
    vehicleModel: f.model.value,
    licensePlate: f.plate.value,
    notes: f.notes.value,
  };
  const res = upsertAppointment(state.appointments, draft, new Date().toISOString());
  if (!res.ok) {
    f.errors.replaceChildren(
      el("ul", {}, (res.errors || [res.error]).map((m) => el("li", {}, m))),
    );
    f.errors.hidden = false;
    return;
  }
  const saved = res.appointment;
  const editing = Boolean(view.editingAppointmentId);
  closeDialog(refs.bookingDialog);
  if (saved.date !== view.selectedDate) view.selectedDate = saved.date;
  commit(res.appointments, `${editing ? "Updated" : "Booked"} ${saved.customerName} at ${formatMinutes(saved.startMin)} in ${getBayById(saved.bayId).name}.`);
}

function buildHistoryDialog() {
  refs.historyBody = el("div", { class: "drawer-body" });
  refs.historyDialog = el("dialog", { class: "drawer", "aria-labelledby": "history-title" }, [
    el("div", { class: "drawer-head" }, [
      el("h2", { id: "history-title" }, "Customer & Vehicle History"),
      el("button", { type: "button", class: "btn btn-sm", onclick: () => closeDialog(refs.historyDialog), "aria-label": "Close history" }, "Close"),
    ]),
    refs.historyBody,
  ]);
  refs.historyDialog.addEventListener("close", () => { view.historyTarget = null; if (refs.skipRestore) { refs.skipRestore = false; return; } restoreFocus(lastTrigger); });
  return refs.historyDialog;
}

function openHistory(appt, trigger) {
  lastTrigger = trigger || null;
  view.historyTarget = appt;
  const h = getCustomerVehicleHistory(state.appointments, appt);
  const tel = sanitizeTelHref(h.customerPhone);
  refs.historyBody.replaceChildren(
    el("p", { class: "drawer-name" }, h.customerName),
    el("p", {}, tel ? el("a", { href: tel, class: "tel" }, [icon("phone", 14), h.customerPhone]) : h.customerPhone),
    el("ul", { class: "chips" }, [
      ...h.vehicles.map((v) => el("li", { class: "chip" }, v)),
      appt.licensePlate ? el("li", { class: "chip" }, `Plate ${appt.licensePlate}`) : null,
    ]),
    el("dl", { class: "stats" }, [
      el("div", {}, [el("dt", {}, "Total visits"), el("dd", {}, String(h.visitCount))]),
      el("div", {}, [el("dt", {}, "Completed"), el("dd", {}, String(h.completedCount))]),
      el("div", {}, [el("dt", {}, "Lifetime spend"), el("dd", {}, formatUsd(h.totalSpendUsd))]),
    ]),
    el("h3", {}, "Service timeline, newest first"),
    el("ol", { class: "timeline" }, h.appointments.map((a) => el("li", {}, [
      el("div", { class: "vcard-head" }, [el("strong", {}, `${formatDateLong(a.date)} ${formatMinutes(a.startMin)}`), statusBadge(a.status)]),
      el("p", { class: "vcard-meta" }, `${getServiceById(a.serviceId).name} | ${formatUsd(a.priceUsd)} | ${getBayById(a.bayId).name}`),
      el("p", { class: "vcard-meta" }, vehicleLabel(a)),
    ]))),
    el("div", { class: "dialog-actions" }, [
      el("button", {
        type: "button", class: "btn btn-primary", id: "book-return",
        onclick: () => {
          const draft = buildReturnVisitDraft(state.appointments, appt, todayDate);
          refs.skipRestore = true;
          closeDialog(refs.historyDialog);
          view.selectedDate = todayDate;
          refresh();
          openBooking(draft, trigger);
        },
      }, "Book Return Visit"),
    ]),
  );
  refs.historyDialog.showModal();
}

function buildResetDialog() {
  refs.resetDialog = el("dialog", { class: "modal modal-sm", "aria-labelledby": "reset-title" }, [
    el("h2", { id: "reset-title" }, "Reset to Sample Shop Day"),
    el("p", {}, "This replaces every appointment with a fresh sample schedule for today. Your current schedule will be lost unless you exported it."),
    el("div", { class: "dialog-actions" }, [
      el("button", { type: "button", class: "btn", id: "reset-cancel", autofocus: true, onclick: () => closeDialog(refs.resetDialog) }, "Cancel"),
      el("button", { type: "button", class: "btn btn-danger", id: "reset-confirm", onclick: confirmReset }, "Reset Schedule"),
    ]),
  ]);
  refs.resetDialog.addEventListener("close", () => restoreFocus(lastTrigger));
  return refs.resetDialog;
}

function openReset(trigger) {
  lastTrigger = trigger || null;
  refs.resetDialog.showModal();
  $("reset-cancel").focus();
}

function confirmReset() {
  const res = resetState(todayDate, { confirmed: true, currentState: { version: 1, appointments: state.appointments } });
  closeDialog(refs.resetDialog);
  if (res.reset) {
    state.appointments = res.state.appointments;
    state.health = res.health;
    state.notice = res.notice || null;
    view.selectedDate = todayDate;
    refresh();
    dataMessage("Schedule reset to a fresh sample shop day.", false);
  }
}

/* ---------- refresh and boot ---------- */

function renderNotices() {
  const box = $("notices");
  if (state.health === "recovered" || state.health === "memory-only") {
    box.replaceChildren(el("div", { class: "notice notice-warn", role: "status" }, state.notice || "Storage is running in a limited mode."));
  } else {
    box.replaceChildren();
  }
}

function refresh() {
  renderNotices();
  renderKpis();
  renderBoard();
  renderQueue();
  refs.health.textContent = `Storage status: ${state.health}. ${state.appointments.length} appointments saved in this browser.`;
}

function isTyping(target) {
  if (!target || !target.tagName) return false;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable;
}

function onKey(e) {
  if (e.key === "Escape" && view.mobileNavOpen) { closeNav(true); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (isTyping(e.target) || document.querySelector("dialog[open]")) return;
  if (e.key === "n" || e.key === "N") {
    e.preventDefault();
    openBooking(null, $("new-btn"));
  } else if (e.key === "/") {
    e.preventDefault();
    setSection("floor");
    refs.search.focus();
  }
}

function boot() {
  buildShell();
  refs.sections = {
    floor: buildFloor(),
    catalog: buildCatalogView(),
    data: buildDataView(),
  };
  $("view").replaceChildren(refs.sections.floor, refs.sections.catalog, refs.sections.data);
  $("dialogs").replaceChildren(buildBookingDialog(), buildHistoryDialog(), buildResetDialog());
  setSection("floor");
  refresh();
  document.addEventListener("keydown", onKey);
}

boot();
