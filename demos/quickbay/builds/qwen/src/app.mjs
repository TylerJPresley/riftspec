// SPDX-License-Identifier: MIT
/**
 * QuickBay Auto Service — workstation controller.
 *
 * Binds the pure Catalog, Scheduler, and Storage modules to the Operate-mode
 * shell in ./index.html. Every dynamic node is built with the safe helpers in
 * ./dom.mjs, so no untrusted customer text is ever interpreted as markup.
 */

import {
  getBays,
  getBayById,
  getServices,
  getServiceById,
  getShopHours,
  getValidStartTimes,
  formatMinutes,
  formatTime24,
  localTodayDate,
  shiftIsoDate,
} from "./catalog.mjs";

import {
  ACTIVE_STATUSES,
  ALL_STATUSES,
  ALLOWED_TRANSITIONS,
  STATUS_LABELS,
  detectBayConflict,
  findNextOpenSlot,
  filterQueue,
  computeDailyKpis,
  getBayBoardSnapshot,
  getCustomerVehicleHistory,
  buildReturnVisitDraft,
  getNextPrimaryStatus,
  transitionAppointmentStatus,
  upsertAppointment,
} from "./scheduler.mjs";

import {
  loadState,
  saveAppointments,
  exportStateJson,
  importStateJson,
  resetState,
  STORAGE_HEALTH,
} from "./storage.mjs";

import { el, replaceChildren, announce, sanitizeTelHref, focusFirstFocusable } from "./dom.mjs";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function parseIso(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
}

function formatDateLabel(iso) {
  const { year, month, day } = parseIso(iso);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday}, ${MONTHS[month - 1]} ${day}, ${year}`;
}

function statusClass(status) {
  return `badge badge--${status}`;
}

function vehicleLine(appointment) {
  return `${appointment.vehicleYear} ${appointment.vehicleMake} ${appointment.vehicleModel}`;
}

function statusBadge(status) {
  return el("span", { class: statusClass(status) }, [
    el("span", { class: "badge__dot", "aria-hidden": "true" }),
    STATUS_LABELS[status],
  ]);
}

/* --------------------------------------------------------------------------
 * Application state
 * ----------------------------------------------------------------------- */

const state = {
  appointments: [],
  selectedDate: localTodayDate(),
  filters: { search: "", bayId: "all", status: "all", serviceId: "all" },
  editingId: null,
  historyTarget: null,
  activeView: "floor",
  health: STORAGE_HEALTH.SEEDED,
  notice: null,
  lastFocused: null,
};

const dom = {};

function cacheDom() {
  const ids = [
    "sidebar",
    "nav-scrim",
    "nav-toggle",
    "topbar-title",
    "btn-new-booking",
    "storage-notice",
    "storage-notice-text",
    "kpi-strip",
    "bay-board",
    "bay-board-date",
    "queue-date",
    "date-prev",
    "date-today",
    "date-next",
    "filter-search",
    "filter-bay",
    "filter-status",
    "filter-service",
    "queue-counter",
    "queue-empty",
    "btn-clear-filters",
    "queue-table-wrap",
    "queue-tbody",
    "queue-cards",
    "bay-list",
    "service-list",
    "btn-export",
    "btn-import-pick",
    "import-file",
    "data-notice",
    "data-notice-text",
    "btn-reset",
    "storage-health-text",
    "booking-dialog",
    "booking-form",
    "booking-dialog-title",
    "booking-close",
    "booking-cancel",
    "booking-save",
    "booking-conflict",
    "booking-conflict-text",
    "btn-use-next-slot",
    "booking-date",
    "booking-bay",
    "booking-service",
    "booking-service-hint",
    "booking-start",
    "booking-status",
    "booking-customer",
    "booking-phone",
    "booking-year",
    "booking-make",
    "booking-model",
    "booking-plate",
    "booking-notes",
    "booking-notes-count",
    "booking-error",
    "reset-dialog",
    "reset-cancel",
    "reset-confirm",
    "history-drawer",
    "history-title",
    "history-close",
    "history-body",
    "history-return-visit",
    "live-announcer",
  ];
  for (const id of ids) {
    dom[id] = document.getElementById(id);
  }
  dom.views = {
    floor: document.getElementById("view-floor"),
    catalog: document.getElementById("view-catalog"),
    data: document.getElementById("view-data"),
  };
  dom.navButtons = Array.from(document.querySelectorAll(".nav-link[data-view]"));
}

/* --------------------------------------------------------------------------
 * Rendering
 * ----------------------------------------------------------------------- */

function renderStorageNotice() {
  const show = state.health === STORAGE_HEALTH.RECOVERED || state.health === STORAGE_HEALTH.MEMORY_ONLY;
  dom["storage-notice"].hidden = !show;
  if (show) {
    dom["storage-notice-text"].textContent = state.notice || "Browser storage is limited for this session.";
  }
  const labels = {
    [STORAGE_HEALTH.AVAILABLE]: "Schedule data is saved in this browser under quickbay-admin:v1.",
    [STORAGE_HEALTH.SEEDED]: "A fresh sample shop day was created for today and saved in this browser.",
    [STORAGE_HEALTH.RECOVERED]: "Saved data could not be read, so a fresh sample shop day was restored.",
    [STORAGE_HEALTH.MEMORY_ONLY]: "Browser storage is unavailable, so this session runs in memory only.",
  };
  dom["storage-health-text"].textContent = labels[state.health] || "";
}

function renderKpis() {
  const kpis = computeDailyKpis(state.appointments, state.selectedDate);
  const cards = [
    {
      label: "Bays Active",
      value: `${kpis.baysOccupied} / ${kpis.totalBays}`,
      meta: `${kpis.inBayCount} vehicle${kpis.inBayCount === 1 ? "" : "s"} on the lift`,
    },
    {
      label: "Waiting / Checked-In",
      value: String(kpis.checkedInCount),
      meta: `${kpis.scheduledCount} scheduled ahead`,
    },
    {
      label: "Ready for Pickup",
      value: String(kpis.readyCount),
      meta: `${kpis.completedCount} completed today`,
    },
    {
      label: "Completed Today",
      value: String(kpis.completedCount),
      meta: `${kpis.totalBooked} appointments booked`,
    },
    {
      label: "Projected Revenue",
      value: money.format(kpis.projectedRevenueUsd),
      meta: `${money.format(kpis.completedRevenueUsd)} completed`,
    },
  ];

  replaceChildren(
    dom["kpi-strip"],
    cards.map((card) =>
      el("div", { class: "kpi" }, [
        el("span", { class: "kpi__label", text: card.label }),
        el("span", { class: "kpi__value", text: card.value }),
        el("span", { class: "kpi__meta", text: card.meta }),
      ]),
    ),
  );

  const next = kpis.nextOpenSlot;
  dom["bay-board-date"].textContent = next
    ? `${formatDateLabel(state.selectedDate)} — next open slot ${formatMinutes(next.startMin)} on ${getBayById(next.bayId).name}`
    : `${formatDateLabel(state.selectedDate)} — no open slots remain`;
}

function vehicleCard(appointment, actions) {
  const children = [
    el("div", { class: "vehicle__top" }, [
      el("p", { class: "vehicle__name", text: appointment.customerName }),
      statusBadge(appointment.status),
    ]),
    el("p", {
      class: "vehicle__meta",
      text: `${vehicleLine(appointment)}${appointment.licensePlate ? ` — ${appointment.licensePlate}` : ""}`,
    }),
    el("p", {
      class: "vehicle__meta",
      text: `${formatMinutes(appointment.startMin)} to ${formatMinutes(appointment.startMin + appointment.durationMin)} — ${getServiceById(appointment.serviceId).name}`,
    }),
  ];
  if (actions.length > 0) {
    children.push(el("div", { class: "vehicle__actions" }, actions));
  }
  return el("div", { class: `vehicle${appointment.status === "in-bay" ? " vehicle--active" : ""}` }, children);
}

function actionButton(label, onClick, options = {}) {
  const { variant = "", ariaLabel = label, small = true } = options;
  const classes = ["btn", variant ? `btn--${variant}` : "", small ? "btn--sm" : ""].filter(Boolean).join(" ");
  const button = el("button", { type: "button", class: classes, "aria-label": ariaLabel, text: label }, null);
  if (typeof onClick === "function") {
    button.addEventListener("click", onClick);
  }
  return button;
}

function renderBayBoard() {
  const snapshot = getBayBoardSnapshot(state.appointments, state.selectedDate);

  replaceChildren(
    dom["bay-board"],
    snapshot.map((entry) => {
      const children = [
        el("div", { class: "bay__head" }, [
          el("div", {}, [
            el("h3", { class: "bay__title", text: `${entry.bay.name} — ${entry.bay.specialty}` }),
            el("p", { class: "bay__tech", text: `Tech ${entry.bay.technician}` }),
          ]),
          el("span", {
            class: "badge",
            text: entry.activeInBay ? "Occupied" : "Open",
          }),
        ]),
      ];

      const inBaySection = el("div", { class: "bay__section" }, [
        el("p", { class: "bay__section-label", text: "In Bay" }),
      ]);
      if (entry.activeInBay) {
        const appointment = entry.activeInBay;
        inBaySection.appendChild(
          vehicleCard(appointment, [
            actionButton("Mark Ready", () => advance(appointment.id, "ready"), {
              variant: "primary",
              ariaLabel: `Mark ${appointment.customerName} ready for pickup`,
            }),
            actionButton("Edit", () => openEditDialog(appointment.id), {
              ariaLabel: `Edit appointment for ${appointment.customerName}`,
            }),
            actionButton("History", () => openHistory(appointment), {
              ariaLabel: `View history for ${appointment.customerName}`,
            }),
          ]),
        );
      } else {
        inBaySection.appendChild(el("p", { class: "bay__empty", text: "Bay is open." }));
      }
      children.push(inBaySection);

      const readySection = el("div", { class: "bay__section" }, [
        el("p", { class: "bay__section-label", text: "Ready for Pickup" }),
      ]);
      if (entry.readyVehicle) {
        const appointment = entry.readyVehicle;
        readySection.appendChild(
          vehicleCard(appointment, [
            actionButton("Complete", () => advance(appointment.id, "completed"), {
              variant: "primary",
              ariaLabel: `Complete service for ${appointment.customerName}`,
            }),
            actionButton("Back to Bay", () => advance(appointment.id, "in-bay"), {
              ariaLabel: `Move ${appointment.customerName} back into the bay`,
            }),
          ]),
        );
      } else {
        readySection.appendChild(el("p", { class: "bay__empty", text: "Nothing ready." }));
      }
      children.push(readySection);

      const waitingSection = el("div", { class: "bay__section" }, [
        el("p", { class: "bay__section-label", text: `Checked In (${entry.waitingQueue.length})` }),
      ]);
      if (entry.waitingQueue.length === 0) {
        waitingSection.appendChild(el("p", { class: "bay__empty", text: "No vehicles checked in." }));
      } else {
        for (const appointment of entry.waitingQueue) {
          waitingSection.appendChild(
            vehicleCard(appointment, [
              actionButton("Move to Bay", () => advance(appointment.id, "in-bay"), {
                variant: "secondary",
                ariaLabel: `Move ${appointment.customerName} into ${entry.bay.name}`,
              }),
              actionButton("Edit", () => openEditDialog(appointment.id), {
                ariaLabel: `Edit appointment for ${appointment.customerName}`,
              }),
            ]),
          );
        }
      }
      children.push(waitingSection);

      const upcomingSection = el("div", { class: "bay__section" }, [
        el("p", { class: "bay__section-label", text: `Upcoming (${entry.upcomingQueue.length})` }),
      ]);
      if (entry.upcomingQueue.length === 0) {
        upcomingSection.appendChild(el("p", { class: "bay__empty", text: "No upcoming bookings." }));
      } else {
        for (const appointment of entry.upcomingQueue.slice(0, 4)) {
          upcomingSection.appendChild(
            vehicleCard(appointment, [
              actionButton("Check In", () => advance(appointment.id, "checked-in"), {
                ariaLabel: `Check in ${appointment.customerName}`,
              }),
              actionButton("History", () => openHistory(appointment), {
                ariaLabel: `View history for ${appointment.customerName}`,
              }),
            ]),
          );
        }
        if (entry.upcomingQueue.length > 4) {
          upcomingSection.appendChild(
            el("p", { class: "bay__empty", text: `${entry.upcomingQueue.length - 4} more scheduled.` }),
          );
        }
      }
      children.push(upcomingSection);

      return el("article", { class: `bay${entry.activeInBay ? " bay--occupied" : ""}` }, children);
    }),
  );
}

function queueActions(appointment, compact) {
  const nextStatus = getNextPrimaryStatus(appointment.status);
  const buttons = [];

  if (nextStatus) {
    buttons.push(
      actionButton(
        nextStatus === "completed" ? "Complete" : `Next: ${STATUS_LABELS[nextStatus]}`,
        () => advance(appointment.id, nextStatus),
        { variant: "primary", ariaLabel: `Advance ${appointment.customerName} to ${STATUS_LABELS[nextStatus]}` },
      ),
    );
  }

  buttons.push(
    actionButton("Edit", () => openEditDialog(appointment.id), {
      ariaLabel: `Edit appointment for ${appointment.customerName}`,
    }),
  );
  buttons.push(
    actionButton("History", () => openHistory(appointment), {
      ariaLabel: `View history for ${appointment.customerName}`,
    }),
  );

  if (compact) {
    return buttons.slice(0, 2);
  }
  return buttons;
}

function renderQueueTable(rows) {
  replaceChildren(
    dom["queue-tbody"],
    rows.map((appointment) => {
      const bay = getBayById(appointment.bayId);
      const service = getServiceById(appointment.serviceId);
      const tr = el("tr", {});
      tr.appendChild(el("td", { class: "num", text: formatMinutes(appointment.startMin) }));
      tr.appendChild(el("td", { text: bay.name }));
      tr.appendChild(el("td", { text: appointment.customerName }));
      tr.appendChild(el("td", { text: vehicleLine(appointment) }));
      tr.appendChild(el("td", { text: service.name }));
      tr.appendChild(el("td", { class: "num", text: money.format(appointment.priceUsd) }));
      tr.appendChild(el("td", {}, [statusBadge(appointment.status)]));
      tr.appendChild(el("td", {}, [el("div", { class: "actions" }, queueActions(appointment, false))]));
      return tr;
    }),
  );
}

function renderQueueCards(rows) {
  replaceChildren(
    dom["queue-cards"],
    rows.map((appointment) => {
      const bay = getBayById(appointment.bayId);
      const service = getServiceById(appointment.serviceId);
      return el("article", { class: "queue-card" }, [
        el("div", { class: "queue-card__top" }, [
          el("p", { class: "queue-card__name", text: appointment.customerName }),
          statusBadge(appointment.status),
        ]),
        el("p", {
          class: "queue-card__meta",
          text: `${formatMinutes(appointment.startMin)} — ${bay.name} — ${service.name}`,
        }),
        el("p", { class: "queue-card__meta", text: `${vehicleLine(appointment)} — ${money.format(appointment.priceUsd)}` }),
        el("div", { class: "queue-card__actions" }, queueActions(appointment, true)),
      ]);
    }),
  );
}

function renderQueue() {
  const rows = filterQueue(state.appointments, {
    date: state.selectedDate,
    ...state.filters,
  });
  const totalForDate = state.appointments.filter((appointment) => appointment.date === state.selectedDate).length;

  dom["queue-counter"].textContent = `Showing ${rows.length} of ${totalForDate} appointments`;
  dom["queue-empty"].hidden = rows.length !== 0;
  dom["queue-table-wrap"].hidden = rows.length === 0;

  renderQueueTable(rows);
  renderQueueCards(rows);
}

function renderReference() {
  replaceChildren(
    dom["bay-list"],
    getBays().map((bay) =>
      el("div", { class: "ref-item" }, [
        el("p", { class: "ref-item__title", text: `${bay.name} — ${bay.specialty}` }),
        el("p", { class: "ref-item__meta", text: `Technician: ${bay.technician}` }),
      ]),
    ),
  );

  const hours = getShopHours();
  replaceChildren(
    dom["service-list"],
    getServices().map((service) =>
      el("div", { class: "ref-item" }, [
        el("p", { class: "ref-item__title", text: service.name }),
        el("p", { class: "ref-item__meta", text: `${service.durationMin} minutes — ${money.format(service.priceUsd)}` }),
        el("p", { class: "ref-item__meta", text: service.description }),
      ]),
    ),
  );

  dom["storage-health-text"].textContent =
    dom["storage-health-text"].textContent ||
    `Shop hours ${hours.openLabel} to ${hours.closeLabel} in ${hours.incrementMin}-minute increments.`;
}

function renderAll() {
  renderStorageNotice();
  renderKpis();
  renderBayBoard();
  renderQueue();
  renderReference();
}

/* --------------------------------------------------------------------------
 * View switching and mobile navigation
 * ----------------------------------------------------------------------- */

const VIEW_TITLES = {
  floor: "Live Floor & Queue",
  catalog: "Bays & Packages",
  data: "Data & Backup",
};

function setActiveView(view) {
  state.activeView = view;
  for (const [key, section] of Object.entries(dom.views)) {
    section.hidden = key !== view;
  }
  for (const button of dom.navButtons) {
    const active = button.dataset.view === view;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  dom["topbar-title"].textContent = VIEW_TITLES[view];
  closeNav();
}

function openNav() {
  dom.sidebar.classList.add("is-open");
  dom["nav-scrim"].hidden = false;
  dom["nav-toggle"].setAttribute("aria-expanded", "true");
}

function closeNav() {
  dom.sidebar.classList.remove("is-open");
  dom["nav-scrim"].hidden = true;
  dom["nav-toggle"].setAttribute("aria-expanded", "false");
}

/* --------------------------------------------------------------------------
 * Dialog focus choreography
 * ----------------------------------------------------------------------- */

function captureFocus() {
  state.lastFocused = document.activeElement;
}

function restoreFocus() {
  if (state.lastFocused && typeof state.lastFocused.focus === "function") {
    state.lastFocused.focus();
  }
  state.lastFocused = null;
}

function openDialog(dialog, focusSelector) {
  captureFocus();
  dialog.showModal();
  if (focusSelector) {
    const target = dialog.querySelector(focusSelector);
    if (target) target.focus();
  } else {
    focusFirstFocusable(dialog);
  }
}

/* --------------------------------------------------------------------------
 * Stage progression
 * ----------------------------------------------------------------------- */

function persist(appointments) {
  const result = saveAppointments({ version: 1, appointments }, appointments);
  if (result.rejected) {
    state.notice = result.notice;
    return result;
  }
  state.appointments = appointments;
  state.health = result.health;
  if (!result.ok) state.notice = result.notice;
  return result;
}

function advance(id, toStatus) {
  const result = transitionAppointmentStatus(state.appointments, id, toStatus, {
    nowIso: new Date().toISOString(),
  });

  if (!result.ok) {
    if (result.reason === "bay-occupied") {
      const occupant = result.conflict;
      announce(
        dom["live-announcer"],
        `${getBayById(occupant.bayId).name} is already occupied by ${occupant.customerName}. Move that vehicle out first.`,
      );
      showDataNotice(
        "error",
        `${getBayById(occupant.bayId).name} already holds ${occupant.customerName}'s vehicle. Only one vehicle can occupy a bay at a time.`,
      );
    } else {
      announce(dom["live-announcer"], result.error);
    }
    return;
  }

  const saved = persist(result.appointments);
  if (saved.rejected) {
    announce(dom["live-announcer"], saved.notice);
    showDataNotice("error", saved.notice);
    return;
  }
  renderAll();
  announce(
    dom["live-announcer"],
    `${result.appointment.customerName} moved to ${STATUS_LABELS[toStatus]}.`,
  );
}

/* --------------------------------------------------------------------------
 * Booking dialog
 * ----------------------------------------------------------------------- */

function fillSelect(select, options, selectedValue) {
  replaceChildren(
    select,
    options.map((option) =>
      el("option", { value: String(option.value), text: option.label, selected: String(option.value) === String(selectedValue) }),
    ),
  );
}

function currentBookingDraft() {
  return {
    id: state.editingId,
    date: dom["booking-date"].value,
    bayId: dom["booking-bay"].value,
    serviceId: dom["booking-service"].value,
    startMin: Number(dom["booking-start"].value),
    status: dom["booking-status"].value,
    customerName: dom["booking-customer"].value,
    customerPhone: dom["booking-phone"].value,
    vehicleYear: Number(dom["booking-year"].value),
    vehicleMake: dom["booking-make"].value,
    vehicleModel: dom["booking-model"].value,
    licensePlate: dom["booking-plate"].value,
    notes: dom["booking-notes"].value,
  };
}

function refreshStartTimes(preserveStartMin) {
  const service = getServiceById(dom["booking-service"].value);
  if (!service) return;

  const slots = getValidStartTimes(service.durationMin);
  const previous = preserveStartMin ?? Number(dom["booking-start"].value);
  fillSelect(
    dom["booking-start"],
    slots.map((startMin) => ({
      value: startMin,
      label: `${formatMinutes(startMin)} to ${formatMinutes(startMin + service.durationMin)}`,
    })),
    slots.includes(previous) ? previous : slots[0],
  );

  dom["booking-service-hint"].textContent = `${service.durationMin} minutes — ${money.format(service.priceUsd)}`;
}

function refreshStatusOptions(selectedStatus) {
  const editing = Boolean(state.editingId);
  if (!editing) {
    fillSelect(
      dom["booking-status"],
      [
        { value: "scheduled", label: STATUS_LABELS.scheduled },
        { value: "checked-in", label: STATUS_LABELS["checked-in"] },
      ],
      selectedStatus || "scheduled",
    );
    return;
  }

  const appointment = state.appointments.find((item) => item.id === state.editingId);
  if (!appointment) return;
  const allowed = [appointment.status, ...ALLOWED_TRANSITIONS[appointment.status]];
  fillSelect(
    dom["booking-status"],
    allowed.map((status) => ({ value: status, label: STATUS_LABELS[status] })),
    selectedStatus || appointment.status,
  );
}

let nextSlotSuggestion = null;

function refreshConflictFeedback() {
  const draft = currentBookingDraft();
  const conflict = detectBayConflict(state.appointments, draft, { excludeId: state.editingId });
  nextSlotSuggestion = null;

  if (!conflict.hasConflict) {
    dom["booking-conflict"].hidden = true;
    dom["booking-save"].disabled = false;
    return;
  }

  nextSlotSuggestion = findNextOpenSlot(state.appointments, {
    date: draft.date,
    bayId: draft.bayId,
    serviceId: draft.serviceId,
    preferredStartMin: draft.startMin,
    excludeId: state.editingId,
  });

  dom["booking-conflict"].hidden = false;
  dom["booking-conflict-text"].textContent = nextSlotSuggestion
    ? `${conflict.message} Next open slot: ${formatMinutes(nextSlotSuggestion.startMin)} on ${getBayById(nextSlotSuggestion.bayId).name}.`
    : `${conflict.message} No open slot remains on this date.`;
  dom["btn-use-next-slot"].hidden = !nextSlotSuggestion;
  dom["booking-save"].disabled = true;
}

function resetBookingForm(appointment) {
  state.editingId = appointment ? appointment.id : null;
  dom["booking-dialog-title"].textContent = appointment ? "Edit Appointment" : "New Appointment";
  dom["booking-save"].textContent = appointment ? "Save Changes" : "Save Appointment";
  dom["booking-error"].hidden = true;
  dom["booking-conflict"].hidden = true;
  dom["booking-save"].disabled = false;

  const date = appointment ? appointment.date : state.selectedDate;
  dom["booking-date"].value = date;
  fillSelect(
    dom["booking-bay"],
    getBays().map((bay) => ({ value: bay.id, label: `${bay.name} — ${bay.specialty}` })),
    appointment ? appointment.bayId : getBays()[0].id,
  );
  fillSelect(
    dom["booking-service"],
    getServices().map((service) => ({ value: service.id, label: service.name })),
    appointment ? appointment.serviceId : getServices()[0].id,
  );
  refreshStartTimes(appointment ? appointment.startMin : getValidStartTimes(getServices()[0].durationMin)[0]);
  refreshStatusOptions(appointment ? appointment.status : "scheduled");

  dom["booking-customer"].value = appointment ? appointment.customerName : "";
  dom["booking-phone"].value = appointment ? appointment.customerPhone : "";
  dom["booking-year"].value = appointment ? appointment.vehicleYear : 2020;
  dom["booking-make"].value = appointment ? appointment.vehicleMake : "";
  dom["booking-model"].value = appointment ? appointment.vehicleModel : "";
  dom["booking-plate"].value = appointment ? appointment.licensePlate : "";
  dom["booking-notes"].value = appointment ? appointment.notes : "";
  dom["booking-notes-count"].textContent = `${dom["booking-notes"].value.length} of 280 characters`;

  refreshConflictFeedback();
}

function openNewDialog(prefill) {
  resetBookingForm(null);
  if (prefill) {
    dom["booking-date"].value = prefill.date || state.selectedDate;
    dom["booking-bay"].value = prefill.bayId;
    dom["booking-service"].value = prefill.serviceId;
    refreshStartTimes(prefill.startMin);
    dom["booking-customer"].value = prefill.customerName || "";
    dom["booking-phone"].value = prefill.customerPhone || "";
    dom["booking-year"].value = prefill.vehicleYear || 2020;
    dom["booking-make"].value = prefill.vehicleMake || "";
    dom["booking-model"].value = prefill.vehicleModel || "";
    dom["booking-plate"].value = prefill.licensePlate || "";
    refreshConflictFeedback();
  }
  openDialog(dom["booking-dialog"]);
}

function openEditDialog(id) {
  const appointment = state.appointments.find((item) => item.id === id);
  if (!appointment) return;
  resetBookingForm(appointment);
  openDialog(dom["booking-dialog"]);
}

function submitBooking(event) {
  event.preventDefault();
  const draft = currentBookingDraft();

  const result = upsertAppointment(state.appointments, draft, {
    nowIso: new Date().toISOString(),
  });

  if (!result.ok) {
    dom["booking-error"].hidden = false;
    dom["booking-error"].textContent = result.error;
    announce(dom["live-announcer"], result.error);
    return;
  }

  const saved = persist(result.appointments);
  if (saved.rejected) {
    dom["booking-error"].hidden = false;
    dom["booking-error"].textContent = saved.notice;
    announce(dom["live-announcer"], saved.notice);
    return;
  }
  state.selectedDate = result.appointment.date;
  dom["queue-date"].value = result.appointment.date;
  dom["booking-dialog"].close();
  renderAll();
  announce(
    dom["live-announcer"],
    `${result.appointment.customerName} saved for ${formatDateLabel(result.appointment.date)} at ${formatMinutes(result.appointment.startMin)}.`,
  );
}

/* --------------------------------------------------------------------------
 * Customer & vehicle history drawer
 * ----------------------------------------------------------------------- */

function openHistory(appointment) {
  captureFocus();
  state.historyTarget = {
    customerName: appointment.customerName,
    customerPhone: appointment.customerPhone,
    licensePlate: appointment.licensePlate,
  };

  const history = getCustomerVehicleHistory(state.appointments, state.historyTarget);
  dom["history-title"].textContent = `History — ${history.customerName || "Customer"}`;

  const stats = el("div", { class: "history-stats" }, [
    el("div", { class: "history-stat" }, [
      el("span", { class: "history-stat__label", text: "Total visits" }),
      el("span", { class: "history-stat__value", text: String(history.visitCount) }),
    ]),
    el("div", { class: "history-stat" }, [
      el("span", { class: "history-stat__label", text: "Completed" }),
      el("span", { class: "history-stat__value", text: String(history.completedCount) }),
    ]),
    el("div", { class: "history-stat" }, [
      el("span", { class: "history-stat__label", text: "Lifetime spend" }),
      el("span", { class: "history-stat__value", text: money.format(history.totalSpendUsd) }),
    ]),
  ]);

  const children = [stats];

  if (history.customerPhone) {
    const href = sanitizeTelHref(history.customerPhone);
    const phoneNode = href
      ? el("a", { href, text: history.customerPhone })
      : el("span", { text: history.customerPhone });
    children.push(el("p", { class: "vehicle__meta" }, ["Phone: ", phoneNode]));
  }

  if (history.vehicles.length > 0) {
    children.push(
      el("p", { class: "vehicle__meta", text: `Vehicles: ${history.vehicles.join(" · ")}` }),
    );
  }

  children.push(el("h3", { text: "Visit timeline" }));
  if (history.appointments.length === 0) {
    children.push(el("p", { class: "bay__empty", text: "No recorded visits yet." }));
  } else {
    children.push(
      el(
        "ul",
        { class: "timeline" },
        history.appointments.map((visit) =>
          el("li", { class: "timeline__item" }, [
            el("p", { class: "timeline__date", text: `${formatDateLabel(visit.date)} — ${formatMinutes(visit.startMin)}` }),
            el("p", { class: "vehicle__name", text: getServiceById(visit.serviceId).name }),
            el("p", { class: "vehicle__meta", text: `${getBayById(visit.bayId).name} — ${money.format(visit.priceUsd)}` }),
            el("div", {}, [statusBadge(visit.status)]),
            visit.notes ? el("p", { class: "vehicle__meta", text: visit.notes }) : null,
          ]),
        ),
      ),
    );
  }

  replaceChildren(dom["history-body"], children);
  dom["history-drawer"].showModal();
  dom["history-close"].focus();
}

function bookReturnVisit() {
  const { draft } = buildReturnVisitDraft(state.appointments, state.historyTarget, state.selectedDate);
  dom["history-drawer"].close();
  openNewDialog(draft);
  announce(dom["live-announcer"], "Return visit draft opened with customer and vehicle details pre-filled.");
}

/* --------------------------------------------------------------------------
 * Backup, import, and reset
 * ----------------------------------------------------------------------- */

function showDataNotice(kind, message) {
  dom["data-notice"].className = `notice notice--${kind}`;
  dom["data-notice"].hidden = false;
  dom["data-notice-text"].textContent = message;
}

function hideDataNotice() {
  dom["data-notice"].hidden = true;
}

function exportBackup() {
  const json = exportStateJson({ appointments: state.appointments });
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = el("a", { href: url, download: `quickbay-backup-${state.selectedDate}.json` });
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  showDataNotice("success", `Backup exported as quickbay-backup-${state.selectedDate}.json.`);
  announce(dom["live-announcer"], "Schedule backup exported.");
}

function importBackup(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const result = importStateJson(String(reader.result));
    if (!result.ok) {
      showDataNotice("error", `Import rejected: ${result.error}`);
      announce(dom["live-announcer"], `Import rejected. ${result.error}`);
      return;
    }
    state.appointments = result.state.appointments;
    state.health = result.health;
    if (result.warnings.length > 0) state.notice = result.warnings[0];
    hideDataNotice();
    renderAll();
    showDataNotice(
      "success",
      `Imported ${result.state.appointments.length} appointments. ${result.warnings.join(" ")}`.trim(),
    );
    announce(dom["live-announcer"], `Imported ${result.state.appointments.length} appointments.`);
  };
  reader.onerror = () => {
    showDataNotice("error", "The backup file could not be read. Choose a JSON file exported from QuickBay.");
  };
  reader.readAsText(file);
}

function confirmReset() {
  const result = resetState(state.selectedDate, {
    confirmed: true,
    currentState: { version: 1, appointments: state.appointments },
  });
  dom["reset-dialog"].close();
  if (!result.reset) return;

  state.appointments = result.state.appointments;
  state.health = result.health;
  state.notice = result.notice;
  renderAll();
  showDataNotice("success", result.notice);
  announce(dom["live-announcer"], "Schedule reset to a fresh sample shop day.");
}

/* --------------------------------------------------------------------------
 * Filters and date navigation
 * ----------------------------------------------------------------------- */

function setSelectedDate(iso) {
  state.selectedDate = iso;
  dom["queue-date"].value = iso;
  renderAll();
  announce(dom["live-announcer"], `Showing schedule for ${formatDateLabel(iso)}.`);
}

function clearFilters() {
  state.filters = { search: "", bayId: "all", status: "all", serviceId: "all" };
  dom["filter-search"].value = "";
  dom["filter-bay"].value = "all";
  dom["filter-status"].value = "all";
  dom["filter-service"].value = "all";
  renderQueue();
  announce(dom["live-announcer"], "Filters cleared.");
}

/* --------------------------------------------------------------------------
 * Keyboard shortcuts
 * ----------------------------------------------------------------------- */

function isTextEntry(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function onKeydown(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const anyDialogOpen = document.querySelector("dialog[open]");
  if (anyDialogOpen) return;
  if (isTextEntry(event.target)) return;

  if (event.key === "n" || event.key === "N") {
    event.preventDefault();
    openNewDialog();
  } else if (event.key === "/") {
    event.preventDefault();
    dom["filter-search"].focus();
  }
}

/* --------------------------------------------------------------------------
 * Wiring
 * ----------------------------------------------------------------------- */

function wireEvents() {
  for (const button of dom.navButtons) {
    button.addEventListener("click", () => setActiveView(button.dataset.view));
  }

  dom["nav-toggle"].addEventListener("click", () => {
    if (dom.sidebar.classList.contains("is-open")) closeNav();
    else openNav();
  });
  dom["nav-scrim"].addEventListener("click", closeNav);

  dom["btn-new-booking"].addEventListener("click", () => openNewDialog());

  dom["queue-date"].addEventListener("change", () => {
    if (dom["queue-date"].value) setSelectedDate(dom["queue-date"].value);
  });
  dom["date-prev"].addEventListener("click", () => setSelectedDate(shiftIsoDate(state.selectedDate, -1)));
  dom["date-next"].addEventListener("click", () => setSelectedDate(shiftIsoDate(state.selectedDate, 1)));
  dom["date-today"].addEventListener("click", () => setSelectedDate(localTodayDate()));

  dom["filter-search"].addEventListener("input", () => {
    state.filters.search = dom["filter-search"].value;
    renderQueue();
  });
  dom["filter-bay"].addEventListener("change", () => {
    state.filters.bayId = dom["filter-bay"].value;
    renderQueue();
  });
  dom["filter-status"].addEventListener("change", () => {
    state.filters.status = dom["filter-status"].value;
    renderQueue();
  });
  dom["filter-service"].addEventListener("change", () => {
    state.filters.serviceId = dom["filter-service"].value;
    renderQueue();
  });
  dom["btn-clear-filters"].addEventListener("click", clearFilters);

  dom["booking-form"].addEventListener("submit", submitBooking);
  dom["booking-close"].addEventListener("click", () => dom["booking-dialog"].close());
  dom["booking-cancel"].addEventListener("click", () => dom["booking-dialog"].close());
  dom["booking-dialog"].addEventListener("close", restoreFocus);

  dom["booking-service"].addEventListener("change", () => {
    refreshStartTimes(null);
    refreshConflictFeedback();
  });
  for (const id of ["booking-date", "booking-bay", "booking-start", "booking-status"]) {
    dom[id].addEventListener("change", refreshConflictFeedback);
  }
  dom["booking-notes"].addEventListener("input", () => {
    dom["booking-notes-count"].textContent = `${dom["booking-notes"].value.length} of 280 characters`;
  });

  dom["btn-use-next-slot"].addEventListener("click", () => {
    if (!nextSlotSuggestion) return;
    dom["booking-date"].value = nextSlotSuggestion.date;
    dom["booking-bay"].value = nextSlotSuggestion.bayId;
    refreshStartTimes(nextSlotSuggestion.startMin);
    refreshConflictFeedback();
    announce(dom["live-announcer"], `Booking moved to the next open slot at ${formatMinutes(nextSlotSuggestion.startMin)}.`);
  });

  dom["history-close"].addEventListener("click", () => dom["history-drawer"].close());
  dom["history-drawer"].addEventListener("close", restoreFocus);
  dom["history-return-visit"].addEventListener("click", bookReturnVisit);

  dom["btn-export"].addEventListener("click", exportBackup);
  dom["btn-import-pick"].addEventListener("click", () => dom["import-file"].click());
  dom["import-file"].addEventListener("change", () => {
    importBackup(dom["import-file"].files[0]);
    dom["import-file"].value = "";
  });

  dom["btn-reset"].addEventListener("click", () => {
    captureFocus();
    dom["reset-dialog"].showModal();
    dom["reset-cancel"].focus();
  });
  dom["reset-cancel"].addEventListener("click", () => dom["reset-dialog"].close());
  dom["reset-confirm"].addEventListener("click", confirmReset);
  dom["reset-dialog"].addEventListener("close", restoreFocus);

  document.addEventListener("keydown", onKeydown);
}

function populateFilterSelects() {
  fillSelect(
    dom["filter-bay"],
    [{ value: "all", label: "All bays" }, ...getBays().map((bay) => ({ value: bay.id, label: bay.name }))],
    "all",
  );
  fillSelect(
    dom["filter-status"],
    [{ value: "all", label: "All statuses" }, ...ALL_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] }))],
    "all",
  );
  fillSelect(
    dom["filter-service"],
    [{ value: "all", label: "All packages" }, ...getServices().map((service) => ({ value: service.id, label: service.name }))],
    "all",
  );
}

function boot() {
  cacheDom();
  populateFilterSelects();
  wireEvents();

  const loaded = loadState(state.selectedDate);
  state.appointments = loaded.state.appointments;
  state.health = loaded.health;
  state.notice = loaded.notice;

  dom["queue-date"].value = state.selectedDate;
  dom["queue-date"].min = shiftIsoDate(state.selectedDate, -365);
  dom["queue-date"].max = shiftIsoDate(state.selectedDate, 365);
  dom["booking-date"].value = state.selectedDate;

  renderAll();
  setActiveView("floor");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}

export { state, renderAll, setActiveView };