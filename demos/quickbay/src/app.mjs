/**
 * QuickBay Auto Service — Operate-Mode Admin Workstation Controller (Seam S4)
 * Strictly XSS-safe DOM construction (zero innerHTML), live 3-bay board,
 * conflict-aware booking dialog, queue filtering, customer history drawer,
 * local backup export/import, and Obsidian Dark/Light theme toggle.
 */

import {
  SHOP_HOURS,
  getBays,
  getBayById,
  getServices,
  getServiceById,
  getValidStartTimes,
  getLocalIsoDate,
  shiftIsoDate,
  parseIsoDate,
  formatMinutes,
} from "./catalog.mjs";
import { wireDemoTelemetry } from "./telemetry.mjs";
import {
  ALLOWED_TRANSITIONS,
  getAllowedTransitions,
  getNextPrimaryStatus,
  detectBayConflict,
  findNextOpenSlot,
  upsertAppointment,
  transitionAppointmentStatus,
  getBayBoardSnapshot,
  computeDailyKpis,
  filterQueue,
  getCustomerVehicleHistory,
  buildReturnVisitDraft,
} from "./scheduler.mjs";
import {
  MAX_IMPORT_BYTES,
  loadState,
  saveAppointments,
  setThemePreference,
  exportStateJson,
  importStateJson,
  resetState,
} from "./storage.mjs";
import { el, sanitizeTelHref, isSafePhoneHref } from "./dom.mjs";

export { sanitizeTelHref, isSafePhoneHref };

export const DARK_THEME = "obsidian-dark";
export const LIGHT_THEME = "obsidian-light";

export const STATUS_META = Object.freeze({
  scheduled: Object.freeze({
    label: "Scheduled",
    nextLabel: "Check In",
    badgeClass: "status-badge--scheduled",
  }),
  "checked-in": Object.freeze({
    label: "Checked In",
    nextLabel: "Move to Bay",
    badgeClass: "status-badge--checked-in",
  }),
  "in-bay": Object.freeze({
    label: "In Bay",
    nextLabel: "Mark Ready",
    badgeClass: "status-badge--in-bay",
  }),
  ready: Object.freeze({
    label: "Ready",
    nextLabel: "Complete",
    badgeClass: "status-badge--ready",
  }),
  completed: Object.freeze({
    label: "Completed",
    nextLabel: null,
    badgeClass: "status-badge--completed",
  }),
  "no-show": Object.freeze({
    label: "No-Show",
    nextLabel: null,
    badgeClass: "status-badge--no-show",
  }),
  cancelled: Object.freeze({
    label: "Cancelled",
    nextLabel: null,
    badgeClass: "status-badge--cancelled",
  }),
});

const STATUS_TABS = Object.freeze([
  { id: "all", label: "All" },
  { id: "scheduled", label: "Scheduled" },
  { id: "checked-in", label: "Checked In" },
  { id: "in-bay", label: "In Bay" },
  { id: "ready", label: "Ready" },
  { id: "completed", label: "Completed" },
  { id: "closed-other", label: "No-Show / Cancelled" },
]);

/**
 * Resolves a stored theme preference into a verified Obsidian data-theme token.
 */
export function resolveObsidianTheme(preference) {
  if (typeof preference === "string") {
    const norm = preference.trim().toLowerCase();
    if (norm === "light" || norm === "obsidian-light") {
      return LIGHT_THEME;
    }
  }
  return DARK_THEME;
}

/**
 * Resolves the next tab index for roving-tabindex keyboard navigation (ArrowRight, ArrowLeft, Home, End).
 * Returns null for unhandled keys.
 */
export function resolveRovingTabIndex(currentIndex, key, count) {
  if (!Number.isInteger(count) || count <= 0) return null;
  if (key === "ArrowRight") return (currentIndex + 1) % count;
  if (key === "ArrowLeft") return (currentIndex - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * Applies a previously suggested open slot safely by capturing slot details before re-evaluating conflicts.
 */
export function applySuggestedOpenSlot(chosen, handlers) {
  if (!chosen) return false;
  const { date, bayId, startMin } = chosen;
  handlers.setDate(date);
  handlers.setBay(bayId);
  handlers.syncStart(startMin);
  handlers.evaluateConflict();
  const bayName = getBayById(bayId)?.name ?? bayId;
  handlers.announce(`Selected next open slot in ${bayName} at ${formatMinutes(startMin)}.`);
  return true;
}

/**
 * Builds deterministic backup filename: quickbay-backup-YYYY-MM-DD.json
 */
export function buildBackupFilename(dateOrIso = new Date()) {
  if (typeof dateOrIso === "string" && parseIsoDate(dateOrIso)) {
    return `quickbay-backup-${dateOrIso}.json`;
  }
  const d = dateOrIso instanceof Date && !Number.isNaN(dateOrIso.getTime()) ? dateOrIso : new Date();
  return `quickbay-backup-${d.toISOString().slice(0, 10)}.json`;
}

export function formatCurrencyUsd(amount) {
  const num = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return `$${num.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

export function formatTimeRange(startMin, durationMin) {
  const endMin = Math.min(1439, startMin + durationMin);
  return `${formatMinutes(startMin)} – ${formatMinutes(endMin)}`;
}

export function formatDisplayDate(isoDate) {
  const parts = parseIsoDate(isoDate);
  if (!parts) return String(isoDate || "");
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return utc.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatVehicleSummary(apt) {
  return `${apt.vehicleYear} ${apt.vehicleMake} ${apt.vehicleModel}`.trim();
}

/**
 * Wraps Scheduler.filterQueue to also support the combined "closed-other" (No-Show / Cancelled) tab.
 */
export function filterQueueForView(appointments, criteria = {}) {
  if (criteria.status === "closed-other") {
    const noShows = filterQueue(appointments, { ...criteria, status: "no-show" });
    const cancelled = filterQueue(appointments, { ...criteria, status: "cancelled" });
    return [...noShows, ...cancelled].sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.startMin !== b.startMin) return a.startMin - b.startMin;
      if (a.bayId !== b.bayId) return a.bayId < b.bayId ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }
  return filterQueue(appointments, criteria);
}

/* ============================================================================
   XSS-Safe Status & Phone Node Builders (Zero innerHTML, shared ./dom.mjs)
   ============================================================================ */

function buildStatusBadge(status) {
  const meta = STATUS_META[status] ?? { label: String(status), badgeClass: "" };
  return el("span", { className: `status-badge ${meta.badgeClass}` }, [
    el("span", { className: "status-dot", "aria-hidden": "true" }),
    el("span", { textContent: meta.label }),
  ]);
}

function buildPhoneNode(phone, customerName) {
  const href = sanitizeTelHref(phone);
  if (href && isSafePhoneHref(href)) {
    return el("a", {
      href,
      textContent: phone,
      "aria-label": `Call ${customerName} at ${phone}`,
    });
  }
  return el("span", { textContent: phone || "No phone" });
}

/* ============================================================================
   Workstation Controller
   ============================================================================ */

function initApp() {
  const kpiStripEl = document.getElementById("kpi-strip");
  const bayBoardEl = document.getElementById("bay-board");
  const queueTableBodyEl = document.getElementById("queue-table-body");
  const queueCardsEl = document.getElementById("queue-cards");
  const queueEmptyEl = document.getElementById("queue-empty");
  const queueTableWrapEl = document.getElementById("queue-table-wrap");
  const queueMatchCountEl = document.getElementById("queue-match-count");
  const statusTabsEl = document.getElementById("status-filter-tabs");
  const packagesGridEl = document.getElementById("packages-grid");
  const sidebarBayListEl = document.getElementById("sidebar-bay-list");
  const sidebarBayRatioEl = document.getElementById("sidebar-bay-ratio");
  const activeDateLabelEl = document.getElementById("active-date-label");
  const activeDateBadgeEl = document.getElementById("active-date-badge");
  const datePickerEl = document.getElementById("date-picker");
  const searchInputEl = document.getElementById("queue-search");
  const filterBayEl = document.getElementById("filter-bay");
  const filterServiceEl = document.getElementById("filter-service");
  const clearFiltersBtn = document.getElementById("clear-filters-btn");
  const emptyClearFiltersBtn = document.getElementById("empty-clear-filters-btn");
  const emptyBookBtn = document.getElementById("empty-book-btn");
  const newAppointmentBtn = document.getElementById("new-appointment-btn");
  const datePrevBtn = document.getElementById("date-prev-btn");
  const dateTodayBtn = document.getElementById("date-today-btn");
  const dateNextBtn = document.getElementById("date-next-btn");
  const scopeButtons = Array.from(document.querySelectorAll("[data-date-scope]"));

  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const themeIconSun = document.getElementById("theme-icon-sun");
  const themeIconMoon = document.getElementById("theme-icon-moon");
  const themeToggleLabel = document.getElementById("theme-toggle-label");

  const sidebarEl = document.getElementById("app-sidebar");
  const sidebarBackdropEl = document.getElementById("sidebar-backdrop");
  const mobileNavToggleBtn = document.getElementById("mobile-nav-toggle");
  const mobileNavCloseBtn = document.getElementById("mobile-nav-close");
  const sidebarNavLinks = Array.from(document.querySelectorAll("[data-nav-link]"));

  const globalNoticeEl = document.getElementById("global-notice");
  const globalNoticeTitleEl = document.getElementById("global-notice-title");
  const globalNoticeTextEl = document.getElementById("global-notice-text");
  const globalNoticeDismissBtn = document.getElementById("global-notice-dismiss");
  const announcerEl = document.getElementById("live-announcer");

  const storageHealthLabelEl = document.getElementById("storage-health-label");
  const storageCountLabelEl = document.getElementById("storage-count-label");
  const exportJsonBtn = document.getElementById("export-json-btn");
  const openImportBtn = document.getElementById("open-import-btn");
  const openResetBtn = document.getElementById("open-reset-btn");

  // Appointment dialog elements
  const aptDialog = document.getElementById("appointment-dialog");
  const aptDialogTitle = document.getElementById("apt-dialog-title");
  const aptDialogCloseBtn = document.getElementById("apt-dialog-close");
  const aptCancelBtn = document.getElementById("apt-cancel-btn");
  const aptSaveBtn = document.getElementById("apt-save-btn");
  const aptForm = document.getElementById("appointment-form");
  const aptIdInput = document.getElementById("apt-id");
  const aptDateInput = document.getElementById("apt-date");
  const aptBaySelect = document.getElementById("apt-bay");
  const aptServiceSelect = document.getElementById("apt-service");
  const aptStartSelect = document.getElementById("apt-start");
  const aptStatusSelect = document.getElementById("apt-status");
  const aptPlateInput = document.getElementById("apt-plate");
  const aptNameInput = document.getElementById("apt-customer-name");
  const aptPhoneInput = document.getElementById("apt-customer-phone");
  const aptYearInput = document.getElementById("apt-vehicle-year");
  const aptMakeInput = document.getElementById("apt-vehicle-make");
  const aptModelInput = document.getElementById("apt-vehicle-model");
  const aptNotesInput = document.getElementById("apt-notes");
  const aptNotesCounter = document.getElementById("apt-notes-counter");
  const aptConflictBox = document.getElementById("apt-conflict-box");
  const aptConflictTitle = document.getElementById("apt-conflict-title");
  const aptConflictMessage = document.getElementById("apt-conflict-message");
  const aptUseSlotBtn = document.getElementById("apt-use-slot-btn");
  const aptFormErrors = document.getElementById("apt-form-errors");

  // History dialog elements
  const historyDialog = document.getElementById("history-dialog");
  const historyTitleEl = document.getElementById("history-dialog-title");
  const historyPhoneWrapEl = document.getElementById("history-phone-wrap");
  const historyVehiclesEl = document.getElementById("history-vehicles");
  const historyStatsEl = document.getElementById("history-stats");
  const historyTimelineEl = document.getElementById("history-timeline");
  const historyCloseBtn = document.getElementById("history-close-btn");
  const historyDismissBtn = document.getElementById("history-dismiss-btn");
  const historyBookReturnBtn = document.getElementById("history-book-return-btn");

  // Import dialog elements
  const importDialog = document.getElementById("import-dialog");
  const importCloseBtn = document.getElementById("import-close-btn");
  const importCancelBtn = document.getElementById("import-cancel-btn");
  const importConfirmBtn = document.getElementById("import-confirm-btn");
  const importFileInput = document.getElementById("import-file-input");
  const importTextarea = document.getElementById("import-json-textarea");
  const importErrorBox = document.getElementById("import-error-box");

  // Reset dialog elements
  const resetDialog = document.getElementById("reset-dialog");
  const resetCancelBtn = document.getElementById("reset-cancel-btn");
  const resetConfirmBtn = document.getElementById("reset-confirm-btn");

  if (!kpiStripEl || !bayBoardEl || !queueTableBodyEl) return;

  const todayDate = getLocalIsoDate(new Date());
  const tomorrowDate = shiftIsoDate(todayDate, 1);

  const loaded = loadState(todayDate);
  let appState = loaded.state;
  let storageHealth = loaded.health;

  let selectedDate = todayDate;
  let dateScope = "today"; // "today" | "tomorrow" | "all" | "custom"
  const filters = {
    search: "",
    bayId: "all",
    status: "all",
    serviceId: "all",
  };

  let bayErrorById = Object.create(null);
  let suggestedOpenSlot = null;
  let activeHistoryTarget = null;
  let lastTriggerEl = null;

  function announce(message) {
    if (!announcerEl) return;
    announcerEl.textContent = "";
    window.requestAnimationFrame(() => {
      announcerEl.textContent = message;
    });
  }

  function showGlobalNotice(title, text, tone = "info") {
    if (!globalNoticeEl) return;
    globalNoticeEl.className = `notice-banner notice-banner--${tone}`;
    globalNoticeTitleEl.textContent = title;
    globalNoticeTextEl.textContent = text;
    globalNoticeEl.hidden = false;
  }

  function hideGlobalNotice() {
    if (globalNoticeEl) globalNoticeEl.hidden = true;
  }

  function applyTheme(mode) {
    const normalized = mode === "light" ? "light" : "dark";
    const obsidianTheme = resolveObsidianTheme(normalized);
    document.documentElement.dataset.theme = obsidianTheme;
    document.documentElement.style.colorScheme = normalized;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", normalized === "light" ? "#ffffff" : "#0a0e14");
    }
    const isLight = normalized === "light";
    if (themeIconSun) themeIconSun.toggleAttribute("hidden", isLight);
    if (themeIconMoon) themeIconMoon.toggleAttribute("hidden", !isLight);
    if (themeToggleLabel) themeToggleLabel.textContent = isLight ? "Dark" : "Light";
    if (themeToggleBtn) {
      themeToggleBtn.setAttribute("aria-pressed", String(isLight));
      themeToggleBtn.setAttribute("aria-label", isLight ? "Switch to dark mode" : "Switch to light mode");
    }
  }

  function findElementByFocusKey(focusKey) {
    if (!focusKey) return null;
    const candidates = document.querySelectorAll("[data-focus-key]");
    for (const node of candidates) {
      if (node.getAttribute("data-focus-key") === focusKey) {
        return node;
      }
    }
    return null;
  }

  function restoreFocusAfterRender({ triggerEl = null, focusKeys = [], fallbackEl = null } = {}) {
    if (triggerEl && triggerEl.isConnected && typeof triggerEl.focus === "function") {
      triggerEl.focus({ preventScroll: true });
      return true;
    }
    for (const key of focusKeys) {
      const match = findElementByFocusKey(key);
      if (match && typeof match.focus === "function") {
        match.focus({ preventScroll: true });
        return true;
      }
    }
    if (fallbackEl && fallbackEl.isConnected && typeof fallbackEl.focus === "function") {
      fallbackEl.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  function restoreTriggerFocus() {
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      const target = lastTriggerEl;
      const focusKey = target.getAttribute?.("data-focus-key") || null;
      lastTriggerEl = null;
      restoreFocusAfterRender({
        triggerEl: target,
        focusKeys: focusKey ? [focusKey] : [],
        fallbackEl: newAppointmentBtn,
      });
    }
  }

  function populateStaticSelects() {
    const bays = getBays();
    const services = getServices();

    filterBayEl.replaceChildren(el("option", { value: "all", textContent: "All Bays" }));
    aptBaySelect.replaceChildren();
    for (const bay of bays) {
      filterBayEl.appendChild(el("option", { value: bay.id, textContent: `${bay.name} — ${bay.specialty}` }));
      aptBaySelect.appendChild(
        el("option", { value: bay.id, textContent: `${bay.name} (${bay.specialty} · ${bay.technician})` })
      );
    }

    filterServiceEl.replaceChildren(el("option", { value: "all", textContent: "All Service Packages" }));
    aptServiceSelect.replaceChildren();
    for (const svc of services) {
      filterServiceEl.appendChild(el("option", { value: svc.id, textContent: svc.name }));
      aptServiceSelect.appendChild(
        el("option", {
          value: svc.id,
          textContent: `${svc.name} (${svc.durationMin} min · ${formatCurrencyUsd(svc.priceUsd)})`,
        })
      );
    }
  }

  function syncStartTimeOptions(serviceId, desiredStartMin) {
    const svc = getServiceById(serviceId) ?? getServices()[0];
    const slots = getValidStartTimes(svc.durationMin);
    aptStartSelect.replaceChildren();
    for (const min of slots) {
      aptStartSelect.appendChild(
        el("option", {
          value: String(min),
          textContent: `${formatMinutes(min)} – ${formatMinutes(min + svc.durationMin)}`,
        })
      );
    }
    const preferred = slots.includes(desiredStartMin) ? desiredStartMin : slots[0];
    if (preferred !== undefined) {
      aptStartSelect.value = String(preferred);
    }
  }

  function syncStatusOptions(existingStatus) {
    aptStatusSelect.replaceChildren();
    const options = existingStatus
      ? [existingStatus, ...getAllowedTransitions(existingStatus)]
      : ["scheduled", "checked-in"];
    for (const st of options) {
      const label = STATUS_META[st]?.label ?? st;
      aptStatusSelect.appendChild(el("option", { value: st, textContent: label }));
    }
    aptStatusSelect.value = existingStatus || "scheduled";
  }

  function updateNotesCounter() {
    if (aptNotesCounter && aptNotesInput) {
      aptNotesCounter.textContent = `${aptNotesInput.value.length} / 280`;
    }
  }

  function evaluateDialogConflict() {
    const excludeId = aptIdInput.value.trim() || null;
    const date = aptDateInput.value.trim();
    const bayId = aptBaySelect.value;
    const serviceId = aptServiceSelect.value;
    const startMin = Number(aptStartSelect.value);
    const status = aptStatusSelect.value;

    const svc = getServiceById(serviceId);
    const check = detectBayConflict(
      appState.appointments,
      { date, bayId, serviceId, startMin, status },
      { excludeId }
    );

    if (check.hasConflict) {
      suggestedOpenSlot = findNextOpenSlot(appState.appointments, {
        date,
        preferredBayId: bayId,
        preferredStartMin: Number.isInteger(startMin) ? startMin : SHOP_HOURS.openMin,
        durationMin: svc ? svc.durationMin : 30,
        status,
        excludeId,
      });

      aptConflictBox.className = "conflict-box";
      aptConflictTitle.textContent =
        check.reason === "bay-occupied" ? "Bay currently occupied" : "Bay time conflict detected";
      aptConflictMessage.textContent =
        check.reason === "bay-occupied" && !suggestedOpenSlot
          ? `${check.message} Finish an active in-bay vehicle first or keep this appointment Checked In.`
          : check.message;
      aptConflictBox.hidden = false;

      if (suggestedOpenSlot) {
        const sugBay = getBayById(suggestedOpenSlot.bayId);
        const sugLabel = `${sugBay ? sugBay.name : suggestedOpenSlot.bayId} · ${formatMinutes(suggestedOpenSlot.startMin)}`;
        aptUseSlotBtn.textContent = `Use Next Open Slot (${sugLabel})`;
        aptUseSlotBtn.hidden = false;
      } else {
        aptUseSlotBtn.hidden = true;
      }

      aptSaveBtn.disabled = true;
      return check;
    }

    suggestedOpenSlot = null;
    aptConflictBox.hidden = true;
    aptUseSlotBtn.hidden = true;
    aptSaveBtn.disabled = false;
    return check;
  }

  function openAppointmentDialog({ existing = null, preset = null, trigger = null } = {}) {
    lastTriggerEl = trigger ?? document.activeElement;
    aptFormErrors.hidden = true;
    aptFormErrors.replaceChildren();

    const defaultSvc = getServices()[0];
    const defaultDate = selectedDate;

    if (existing) {
      aptDialogTitle.textContent = `Edit Appointment — ${existing.customerName}`;
      aptIdInput.value = existing.id;
      aptDateInput.value = existing.date;
      aptBaySelect.value = existing.bayId;
      aptServiceSelect.value = existing.serviceId;
      syncStartTimeOptions(existing.serviceId, existing.startMin);
      syncStatusOptions(existing.status);
      aptPlateInput.value = existing.licensePlate || "";
      aptNameInput.value = existing.customerName || "";
      aptPhoneInput.value = existing.customerPhone || "";
      aptYearInput.value = String(existing.vehicleYear || "");
      aptMakeInput.value = existing.vehicleMake || "";
      aptModelInput.value = existing.vehicleModel || "";
      aptNotesInput.value = existing.notes || "";
      aptSaveBtn.textContent = "Update Appointment";
    } else {
      const p = preset || {};
      const svcId = p.serviceId || defaultSvc.id;
      const svc = getServiceById(svcId) || defaultSvc;
      const initDate = p.date || defaultDate;
      let initBay = p.bayId || getBays()[0].id;
      let initStart = p.startMin;
      if (initStart === undefined || initStart === null) {
        const openSlot = findNextOpenSlot(appState.appointments, {
          date: initDate,
          preferredBayId: initBay,
          preferredStartMin: SHOP_HOURS.openMin,
          durationMin: svc.durationMin,
        });
        if (openSlot) {
          initBay = openSlot.bayId;
          initStart = openSlot.startMin;
        } else {
          initStart = SHOP_HOURS.openMin;
        }
      }

      aptDialogTitle.textContent = p.isReturnVisit ? `Book Return Visit — ${p.customerName}` : "New Appointment";
      aptIdInput.value = "";
      aptDateInput.value = initDate;
      aptBaySelect.value = initBay;
      aptServiceSelect.value = svc.id;
      syncStartTimeOptions(svc.id, initStart);
      syncStatusOptions(null);
      aptPlateInput.value = p.licensePlate || "";
      aptNameInput.value = p.customerName || "";
      aptPhoneInput.value = p.customerPhone || "";
      aptYearInput.value = p.vehicleYear ? String(p.vehicleYear) : "";
      aptMakeInput.value = p.vehicleMake || "";
      aptModelInput.value = p.vehicleModel || "";
      aptNotesInput.value = p.notes || "";
      aptSaveBtn.textContent = "Save Appointment";
    }

    updateNotesCounter();
    evaluateDialogConflict();

    if (typeof aptDialog.showModal === "function") {
      aptDialog.showModal();
    }
    aptNameInput.focus();
  }

  function closeAppointmentDialog() {
    if (aptDialog.open) aptDialog.close();
    restoreTriggerFocus();
  }

  function openHistoryDialog(target, trigger = null) {
    lastTriggerEl = trigger ?? document.activeElement;
    activeHistoryTarget = target;
    const history = getCustomerVehicleHistory(appState.appointments, target);

    historyTitleEl.textContent = history.customerName || "Customer History";
    historyPhoneWrapEl.replaceChildren(buildPhoneNode(history.customerPhone, history.customerName || "customer"));

    historyVehiclesEl.replaceChildren();
    for (const vLabel of history.vehicles) {
      historyVehiclesEl.appendChild(el("span", { className: "plate-pill", textContent: vLabel }));
    }

    historyStatsEl.replaceChildren(
      el("div", { className: "history-stat" }, [
        el("span", { className: "history-stat-label", textContent: "Total Visits" }),
        el("span", { className: "history-stat-val tabular-nums", textContent: String(history.visitCount) }),
      ]),
      el("div", { className: "history-stat" }, [
        el("span", { className: "history-stat-label", textContent: "Completed" }),
        el("span", { className: "history-stat-val tabular-nums", textContent: String(history.completedCount) }),
      ]),
      el("div", { className: "history-stat" }, [
        el("span", { className: "history-stat-label", textContent: "Lifetime Spend" }),
        el("span", {
          className: "history-stat-val tabular-nums",
          textContent: formatCurrencyUsd(history.totalSpendUsd),
        }),
      ])
    );

    historyTimelineEl.replaceChildren();
    if (history.appointments.length === 0) {
      historyTimelineEl.appendChild(
        el("li", { className: "history-entry", textContent: "No prior visits found for this customer." })
      );
    } else {
      for (const apt of history.appointments) {
        const bay = getBayById(apt.bayId);
        const svc = getServiceById(apt.serviceId);
        historyTimelineEl.appendChild(
          el("li", { className: "history-entry" }, [
            el("div", { className: "history-entry-top" }, [
              el("strong", {
                className: "tabular-nums",
                textContent: `${apt.date} · ${formatMinutes(apt.startMin)}`,
              }),
              buildStatusBadge(apt.status),
            ]),
            el("div", {
              className: "bay-item-vehicle",
              textContent: `${svc ? svc.name : apt.serviceId} — ${formatCurrencyUsd(apt.priceUsd)}`,
            }),
            el("div", {
              className: "ui-caption",
              textContent: `${bay ? bay.name : apt.bayId} · ${formatVehicleSummary(apt)}${apt.licensePlate ? ` (${apt.licensePlate})` : ""}`,
            }),
            apt.notes ? el("p", { className: "bay-item-notes", textContent: apt.notes }) : null,
          ])
        );
      }
    }

    if (typeof historyDialog.showModal === "function") {
      historyDialog.showModal();
    }
    historyBookReturnBtn.focus();
  }

  function closeHistoryDialog() {
    if (historyDialog.open) historyDialog.close();
    restoreTriggerFocus();
  }

  function openImportDialog(trigger = null) {
    lastTriggerEl = trigger ?? document.activeElement;
    importErrorBox.hidden = true;
    importErrorBox.textContent = "";
    importFileInput.value = "";
    importTextarea.value = "";
    if (typeof importDialog.showModal === "function") {
      importDialog.showModal();
    }
    importFileInput.focus();
  }

  function closeImportDialog() {
    if (importDialog.open) importDialog.close();
    restoreTriggerFocus();
  }

  function openResetDialog(trigger = null) {
    lastTriggerEl = trigger ?? document.activeElement;
    if (typeof resetDialog.showModal === "function") {
      resetDialog.showModal();
    }
    // Safe destructive default: focus Cancel initially
    resetCancelBtn.focus();
  }

  function closeResetDialog() {
    if (resetDialog.open) resetDialog.close();
    restoreTriggerFocus();
  }

  /* ==========================================================================
     Mutations & Stage Transitions
     ========================================================================== */

  function persistAppointments(nextAppointments, announcement) {
    const saved = saveAppointments(appState, nextAppointments);
    appState = saved.state;
    storageHealth = saved.health;
    if (!saved.ok && saved.notice) {
      showGlobalNotice("Memory-only session", saved.notice, "warning");
    }
    renderAll();
    if (announcement) announce(announcement);
  }

  function handleTransition(appointmentId, toStatus, triggerEl = null) {
    const activeTrigger = triggerEl ?? document.activeElement;
    const triggerKey = activeTrigger?.getAttribute?.("data-focus-key") || null;
    const contextPrefix = triggerKey ? triggerKey.split(":")[0].replace(/-(?:advance|noshow|cancel)$/, "") : null;
    const target = appState.appointments.find((a) => a.id === appointmentId);
    const focusCandidates = [];
    if (triggerKey) focusCandidates.push(triggerKey);
    if (contextPrefix) {
      focusCandidates.push(`${contextPrefix}-advance:${appointmentId}`);
      focusCandidates.push(`${contextPrefix}-edit:${appointmentId}`);
    }
    if (target?.bayId) {
      focusCandidates.push(`bay-book:${target.bayId}`);
    }

    const res = transitionAppointmentStatus(appState.appointments, appointmentId, toStatus);
    if (!res.ok) {
      if (res.reason === "bay-occupied" && target) {
        bayErrorById[target.bayId] = res.error;
        showGlobalNotice("Bay Occupied", res.error, "error");
        renderAll();
        restoreFocusAfterRender({
          triggerEl: activeTrigger,
          focusKeys: focusCandidates,
          fallbackEl: newAppointmentBtn,
        });
        announce(res.error);
      } else {
        showGlobalNotice("Action Blocked", res.error || "Could not change appointment status.", "error");
        announce(res.error || "Could not change appointment status.");
      }
      return;
    }

    bayErrorById = Object.create(null);
    hideGlobalNotice();
    const label = STATUS_META[toStatus]?.label ?? toStatus;
    persistAppointments(
      res.appointments,
      `${res.appointment.customerName} (${formatVehicleSummary(res.appointment)}) moved to ${label}.`
    );
    restoreFocusAfterRender({
      triggerEl: activeTrigger,
      focusKeys: focusCandidates,
      fallbackEl: newAppointmentBtn,
    });
  }

  function setActiveDate(isoDate, scopeOverride = null) {
    if (!parseIsoDate(isoDate)) return;
    selectedDate = isoDate;
    if (scopeOverride) {
      dateScope = scopeOverride;
    } else if (isoDate === todayDate) {
      dateScope = "today";
    } else if (isoDate === tomorrowDate) {
      dateScope = "tomorrow";
    } else {
      dateScope = "custom";
    }
    bayErrorById = Object.create(null);
    renderAll();
  }

  /* ==========================================================================
     Renderers
     ========================================================================== */

  function renderHeaderDate() {
    activeDateLabelEl.textContent = formatDisplayDate(selectedDate);
    datePickerEl.value = selectedDate;

    let badgeText = selectedDate;
    let badgeClass = "status-badge--scheduled";
    if (selectedDate === todayDate) {
      badgeText = "Today";
      badgeClass = "status-badge--in-bay";
    } else if (selectedDate === tomorrowDate) {
      badgeText = "Tomorrow";
      badgeClass = "status-badge--checked-in";
    }
    activeDateBadgeEl.textContent = badgeText;
    activeDateBadgeEl.className = `status-badge ${badgeClass}`;

    for (const btn of scopeButtons) {
      const sc = btn.getAttribute("data-date-scope");
      btn.setAttribute("aria-pressed", String(sc === dateScope));
    }
  }

  function renderSidebarOccupancy(baySnapshot, kpis) {
    sidebarBayRatioEl.textContent = `${kpis.baysOccupied} / ${kpis.totalBays}`;
    sidebarBayListEl.replaceChildren();
    for (const col of baySnapshot) {
      const isBusy = Boolean(col.activeInBay);
      sidebarBayListEl.appendChild(
        el("li", { className: "mini-bay-item" }, [
          el("span", { className: "mini-bay-name", textContent: col.bay.name }),
          el(
            "span",
            {
              className: `mini-bay-state ${isBusy ? "mini-bay-state--busy" : "mini-bay-state--open"}`,
            },
            [
              el("span", { className: "status-dot", "aria-hidden": "true" }),
              el("span", { textContent: isBusy ? "In Bay" : "Open" }),
            ]
          ),
        ])
      );
    }
  }

  function renderKpis(kpis) {
    kpiStripEl.replaceChildren();

    // 1. Appointments
    kpiStripEl.appendChild(
      el("div", { className: "ui-surface kpi-card" }, [
        el("span", { className: "kpi-label", textContent: "Day's Appointments" }),
        el("span", { className: "kpi-value tabular-nums", textContent: String(kpis.totalBooked) }),
        el("span", {
          className: "kpi-sub tabular-nums",
          textContent: `${kpis.activeCount} active · ${kpis.completedCount} completed`,
        }),
      ])
    );

    // 2. Active Bays
    const meter = el(
      "div",
      { className: "kpi-bay-meter", "aria-hidden": "true" },
      [0, 1, 2].map((idx) =>
        el("span", { className: `kpi-bay-seg ${idx < kpis.baysOccupied ? "kpi-bay-seg--busy" : ""}` })
      )
    );
    kpiStripEl.appendChild(
      el("div", { className: "ui-surface kpi-card" }, [
        el("span", { className: "kpi-label", textContent: "Active Bays" }),
        el("span", {
          className: "kpi-value tabular-nums",
          textContent: `${kpis.baysOccupied} / ${kpis.totalBays}`,
        }),
        meter,
        el("span", {
          className: "kpi-sub tabular-nums",
          textContent: `${kpis.checkedInCount} checked-in waiting`,
        }),
      ])
    );

    // 3. Ready for Pickup
    kpiStripEl.appendChild(
      el("div", { className: "ui-surface kpi-card" }, [
        el("span", { className: "kpi-label", textContent: "Ready for Pickup" }),
        el("span", { className: "kpi-value tabular-nums", textContent: String(kpis.readyCount) }),
        el("span", {
          className: "kpi-sub tabular-nums",
          textContent: `${kpis.scheduledCount} upcoming scheduled`,
        }),
      ])
    );

    // 4. Revenue
    kpiStripEl.appendChild(
      el("div", { className: "ui-surface kpi-card" }, [
        el("span", { className: "kpi-label", textContent: "Revenue (Done / Projected)" }),
        el("span", {
          className: "kpi-value tabular-nums",
          textContent: `${formatCurrencyUsd(kpis.completedRevenueUsd)} / ${formatCurrencyUsd(kpis.projectedRevenueUsd)}`,
        }),
        el("span", {
          className: "kpi-sub tabular-nums",
          textContent: `${kpis.noShowCount + kpis.cancelledCount} no-show or cancelled`,
        }),
      ])
    );

    // 5. Next Open Slot with 1-click shortcut
    const slotCard = el("div", { className: "ui-surface kpi-card kpi-card--slot" });
    slotCard.appendChild(el("span", { className: "kpi-label", textContent: "Next Open Slot (30m)" }));
    if (kpis.nextOpenSlot) {
      const bay = getBayById(kpis.nextOpenSlot.bayId);
      const slotLabel = `${bay ? bay.name : kpis.nextOpenSlot.bayId} · ${formatMinutes(kpis.nextOpenSlot.startMin)}`;
      slotCard.appendChild(el("span", { className: "kpi-value kpi-value--slot tabular-nums", textContent: slotLabel }));
      const bookSlotBtn = el("button", {
        type: "button",
        className: "btn btn--xs btn--primary",
        textContent: "Book this slot",
        "data-focus-key": "kpi-book-slot",
        "aria-label": `Book next open slot at ${slotLabel}`,
      });
      bookSlotBtn.addEventListener("click", (ev) => {
        openAppointmentDialog({
          preset: {
            date: kpis.nextOpenSlot.date,
            bayId: kpis.nextOpenSlot.bayId,
            startMin: kpis.nextOpenSlot.startMin,
            serviceId: "full-synthetic",
          },
          trigger: ev.currentTarget,
        });
      });
      slotCard.appendChild(bookSlotBtn);
    } else {
      slotCard.appendChild(el("span", { className: "kpi-value kpi-value--slot", textContent: "Day Full" }));
      slotCard.appendChild(el("span", { className: "kpi-sub", textContent: "Try tomorrow's schedule" }));
    }
    kpiStripEl.appendChild(slotCard);
  }

  function buildBayAppointmentCard(apt, { primaryStyle = "btn--primary", variantClass = "bay-queue-item" } = {}) {
    const svc = getServiceById(apt.serviceId);
    const nextStatus = getNextPrimaryStatus(apt.status);
    const nextLabel = STATUS_META[apt.status]?.nextLabel;

    const actions = el("div", { className: "bay-item-actions" });

    if (nextStatus && nextLabel) {
      const advanceBtn = el("button", {
        type: "button",
        className: `btn btn--xs ${primaryStyle}`,
        textContent: nextLabel,
        "data-focus-key": `bay-advance:${apt.id}`,
        "aria-label": `${nextLabel} for ${apt.customerName} (${formatVehicleSummary(apt)})`,
      });
      advanceBtn.addEventListener("click", (ev) => handleTransition(apt.id, nextStatus, ev.currentTarget));
      actions.appendChild(advanceBtn);
    }

    const editBtn = el("button", {
      type: "button",
      className: "btn btn--xs btn--ghost",
      textContent: "Edit",
      "data-focus-key": `bay-edit:${apt.id}`,
      "aria-label": `Edit appointment for ${apt.customerName}`,
    });
    editBtn.addEventListener("click", (ev) => openAppointmentDialog({ existing: apt, trigger: ev.currentTarget }));
    actions.appendChild(editBtn);

    const historyBtn = el("button", {
      type: "button",
      className: "btn btn--xs btn--ghost",
      textContent: "History",
      "data-focus-key": `bay-history:${apt.id}`,
      "aria-label": `View customer history for ${apt.customerName}`,
    });
    historyBtn.addEventListener("click", (ev) => openHistoryDialog(apt, ev.currentTarget));
    actions.appendChild(historyBtn);

    return el("div", { className: variantClass }, [
      el("div", { className: "bay-item-top" }, [
        el("span", { className: "bay-item-customer", textContent: apt.customerName }),
        el("span", {
          className: "bay-item-time tabular-nums",
          textContent: formatTimeRange(apt.startMin, apt.durationMin),
        }),
      ]),
      el("div", { className: "bay-item-vehicle" }, [
        el("span", { textContent: formatVehicleSummary(apt) }),
        apt.licensePlate ? el("span", { className: "plate-pill", textContent: apt.licensePlate }) : null,
      ]),
      el("div", {
        className: "bay-item-service tabular-nums",
        textContent: `${svc ? svc.shortName : apt.serviceId} · ${apt.durationMin}m · ${formatCurrencyUsd(apt.priceUsd)}`,
      }),
      apt.notes ? el("div", { className: "bay-item-notes", textContent: apt.notes }) : null,
      actions,
    ]);
  }

  function renderBayBoard(baySnapshot) {
    bayBoardEl.replaceChildren();

    for (const col of baySnapshot) {
      const { bay, activeInBay, readyQueue, waitingQueue, upcomingQueue, completedCount } = col;
      const isOccupied = Boolean(activeInBay);

      const statusBadge = isOccupied
        ? buildStatusBadge("in-bay")
        : el("span", { className: "status-badge status-badge--open" }, [
            el("span", { className: "status-dot", "aria-hidden": "true" }),
            el("span", { textContent: "Bay Open" }),
          ]);

      const card = el("article", { className: "ui-surface bay-card", "aria-label": `${bay.name} ${bay.specialty}` });

      card.appendChild(
        el("div", { className: "bay-card-head" }, [
          el("div", { className: "bay-title-wrap" }, [
            el("div", { className: "bay-name-row" }, [
              el("h3", { className: "bay-title", textContent: bay.name }),
              el("span", { className: "ui-caption", textContent: bay.specialty }),
            ]),
            el("span", { className: "bay-tech", textContent: `Tech: ${bay.technician}` }),
          ]),
          statusBadge,
        ])
      );

      if (bayErrorById[bay.id]) {
        card.appendChild(
          el("div", { className: "bay-alert", role: "alert" }, [
            el("strong", { textContent: "Bay occupied — cannot pull in second vehicle" }),
            el("span", { textContent: bayErrorById[bay.id] }),
          ])
        );
      }

      const body = el("div", { className: "bay-body" });

      // Zone 1: Active In-Bay
      const inBayZone = el("div", { className: "bay-zone" }, [
        el("div", { className: "bay-zone-label" }, [
          el("span", { textContent: "On Lift / In Bay" }),
          el("span", { className: "tabular-nums", textContent: isOccupied ? "1 / 1" : "0 / 1" }),
        ]),
      ]);
      if (activeInBay) {
        inBayZone.appendChild(
          buildBayAppointmentCard(activeInBay, {
            primaryStyle: "btn--success",
            variantClass: "bay-active-slot",
          })
        );
      } else {
        const openSlot = el("div", { className: "bay-open-slot" }, [
          el("span", { className: "bay-open-title" }, [
            el("span", { className: "status-dot", "aria-hidden": "true" }),
            el("span", { textContent: "Bay Open — Ready to pull in" }),
          ]),
          el("span", {
            className: "bay-open-hint",
            textContent:
              waitingQueue.length > 0
                ? `${waitingQueue[0].customerName} (${formatVehicleSummary(waitingQueue[0])}) is checked in and ready.`
                : "No vehicle currently on lift.",
          }),
        ]);
        inBayZone.appendChild(openSlot);
      }
      body.appendChild(inBayZone);

      // Zone 2: Ready for Pickup (when present)
      if (readyQueue.length > 0) {
        const readyZone = el("div", { className: "bay-zone" }, [
          el("div", { className: "bay-zone-label" }, [
            el("span", { textContent: "Ready for Pickup" }),
            el("span", { className: "tabular-nums", textContent: String(readyQueue.length) }),
          ]),
        ]);
        for (const apt of readyQueue) {
          readyZone.appendChild(
            buildBayAppointmentCard(apt, {
              primaryStyle: "btn--success",
              variantClass: "bay-active-slot bay-active-slot--ready",
            })
          );
        }
        body.appendChild(readyZone);
      }

      // Zone 3: Checked-In / Waiting
      const waitZone = el("div", { className: "bay-zone" }, [
        el("div", { className: "bay-zone-label" }, [
          el("span", { textContent: "Checked In (Waiting)" }),
          el("span", { className: "tabular-nums", textContent: String(waitingQueue.length) }),
        ]),
      ]);
      if (waitingQueue.length > 0) {
        const ul = el("ul", { className: "bay-queue-list" });
        for (const apt of waitingQueue) {
          ul.appendChild(
            el("li", {}, [
              buildBayAppointmentCard(apt, {
                primaryStyle: isOccupied ? "btn--warning" : "btn--primary",
                variantClass: "bay-queue-item",
              }),
            ])
          );
        }
        waitZone.appendChild(ul);
      } else {
        waitZone.appendChild(el("p", { className: "ui-caption", textContent: "No vehicles waiting in lobby." }));
      }
      body.appendChild(waitZone);

      // Zone 4: Upcoming Scheduled
      const upcomingZone = el("div", { className: "bay-zone" }, [
        el("div", { className: "bay-zone-label" }, [
          el("span", { textContent: "Upcoming Scheduled" }),
          el("span", { className: "tabular-nums", textContent: String(upcomingQueue.length) }),
        ]),
      ]);
      if (upcomingQueue.length > 0) {
        const ul = el("ul", { className: "bay-queue-list" });
        for (const apt of upcomingQueue) {
          ul.appendChild(
            el("li", {}, [
              buildBayAppointmentCard(apt, {
                primaryStyle: "btn--subtle",
                variantClass: "bay-queue-item",
              }),
            ])
          );
        }
        upcomingZone.appendChild(ul);
      } else {
        upcomingZone.appendChild(el("p", { className: "ui-caption", textContent: "No later scheduled slots." }));
      }
      body.appendChild(upcomingZone);

      card.appendChild(body);

      const quickBookBtn = el("button", {
        type: "button",
        className: "btn btn--xs btn--ghost",
        textContent: `+ Book ${bay.name}`,
        "data-focus-key": `bay-book:${bay.id}`,
        "aria-label": `Book new appointment in ${bay.name}`,
      });
      quickBookBtn.addEventListener("click", (ev) => {
        openAppointmentDialog({
          preset: { date: selectedDate, bayId: bay.id },
          trigger: ev.currentTarget,
        });
      });

      card.appendChild(
        el("div", { className: "bay-card-foot" }, [
          el("span", { className: "tabular-nums", textContent: `${completedCount} completed` }),
          quickBookBtn,
        ])
      );

      bayBoardEl.appendChild(card);
    }
  }

  function renderStatusFilterTabs(baseDateCriteria) {
    const scopePool = filterQueueForView(appState.appointments, {
      date: baseDateCriteria,
      search: filters.search,
      bayId: filters.bayId,
      serviceId: filters.serviceId,
      status: "all",
    });

    const counts = {
      all: scopePool.length,
      scheduled: 0,
      "checked-in": 0,
      "in-bay": 0,
      ready: 0,
      completed: 0,
      "closed-other": 0,
    };

    for (const apt of scopePool) {
      if (apt.status === "no-show" || apt.status === "cancelled") {
        counts["closed-other"] += 1;
      } else if (Object.hasOwn(counts, apt.status)) {
        counts[apt.status] += 1;
      }
    }

    const hadTabFocus = statusTabsEl.contains(document.activeElement);
    statusTabsEl.replaceChildren();
    for (let idx = 0; idx < STATUS_TABS.length; idx += 1) {
      const tab = STATUS_TABS[idx];
      const isSelected = filters.status === tab.id;
      const btn = el(
        "button",
        {
          type: "button",
          role: "tab",
          id: `status-tab-${tab.id}`,
          className: "status-tab",
          tabindex: isSelected ? "0" : "-1",
          "aria-selected": String(isSelected),
        },
        [
          el("span", { textContent: tab.label }),
          el("span", { className: "status-tab-count tabular-nums", textContent: String(counts[tab.id] ?? 0) }),
        ]
      );
      btn.addEventListener("click", () => {
        filters.status = tab.id;
        renderQueue();
        document.getElementById(`status-tab-${tab.id}`)?.focus({ preventScroll: true });
      });
      btn.addEventListener("keydown", (ev) => {
        const nextIdx = resolveRovingTabIndex(idx, ev.key, STATUS_TABS.length);
        if (nextIdx !== null) {
          ev.preventDefault();
          const nextTab = STATUS_TABS[nextIdx];
          filters.status = nextTab.id;
          renderQueue();
          document.getElementById(`status-tab-${nextTab.id}`)?.focus({ preventScroll: true });
        }
      });
      statusTabsEl.appendChild(btn);
    }
    if (hadTabFocus) {
      document.getElementById(`status-tab-${filters.status}`)?.focus({ preventScroll: true });
    }
  }

  function buildQueueActions(apt, contextPrefix = "queue-table") {
    const wrap = el("div", { className: "table-actions" });
    const nextStatus = getNextPrimaryStatus(apt.status);
    const nextLabel = STATUS_META[apt.status]?.nextLabel;

    if (nextStatus && nextLabel) {
      const style = nextStatus === "completed" || nextStatus === "ready" ? "btn--success" : "btn--primary";
      const advBtn = el("button", {
        type: "button",
        className: `btn btn--xs ${style}`,
        textContent: nextLabel,
        "data-focus-key": `${contextPrefix}-advance:${apt.id}`,
        "aria-label": `${nextLabel} for ${apt.customerName} (${formatVehicleSummary(apt)})`,
      });
      advBtn.addEventListener("click", (ev) => handleTransition(apt.id, nextStatus, ev.currentTarget));
      wrap.appendChild(advBtn);
    }

    const editBtn = el("button", {
      type: "button",
      className: "btn btn--xs btn--ghost",
      textContent: "Edit",
      "data-focus-key": `${contextPrefix}-edit:${apt.id}`,
      "aria-label": `Edit appointment for ${apt.customerName}`,
    });
    editBtn.addEventListener("click", (ev) => openAppointmentDialog({ existing: apt, trigger: ev.currentTarget }));
    wrap.appendChild(editBtn);

    const histBtn = el("button", {
      type: "button",
      className: "btn btn--xs btn--ghost",
      textContent: "History",
      "data-focus-key": `${contextPrefix}-history:${apt.id}`,
      "aria-label": `View customer history for ${apt.customerName}`,
    });
    histBtn.addEventListener("click", (ev) => openHistoryDialog(apt, ev.currentTarget));
    wrap.appendChild(histBtn);

    const allowed = ALLOWED_TRANSITIONS[apt.status] ?? [];
    if (allowed.includes("no-show")) {
      const nsBtn = el("button", {
        type: "button",
        className: "btn btn--xs btn--danger-outline",
        textContent: "No-Show",
        "data-focus-key": `${contextPrefix}-noshow:${apt.id}`,
        "aria-label": `Mark ${apt.customerName} as No-Show`,
      });
      nsBtn.addEventListener("click", (ev) => handleTransition(apt.id, "no-show", ev.currentTarget));
      wrap.appendChild(nsBtn);
    }
    if (allowed.includes("cancelled")) {
      const cancelBtn = el("button", {
        type: "button",
        className: "btn btn--xs btn--danger-outline",
        textContent: "Cancel",
        "data-focus-key": `${contextPrefix}-cancel:${apt.id}`,
        "aria-label": `Cancel appointment for ${apt.customerName}`,
      });
      cancelBtn.addEventListener("click", (ev) => handleTransition(apt.id, "cancelled", ev.currentTarget));
      wrap.appendChild(cancelBtn);
    }

    return wrap;
  }

  function renderQueue() {
    const dateFilter = dateScope === "all" ? "all" : selectedDate;
    renderStatusFilterTabs(dateFilter);

    const totalInDateScope = filterQueueForView(appState.appointments, { date: dateFilter }).length;
    const matched = filterQueueForView(appState.appointments, {
      date: dateFilter,
      search: filters.search,
      bayId: filters.bayId,
      status: filters.status,
      serviceId: filters.serviceId,
    });

    const hasActiveFilters =
      Boolean(filters.search.trim()) ||
      filters.bayId !== "all" ||
      filters.status !== "all" ||
      filters.serviceId !== "all";
    clearFiltersBtn.hidden = !hasActiveFilters;

    queueMatchCountEl.textContent = `Showing ${matched.length} of ${totalInDateScope} appointments`;

    queueTableBodyEl.replaceChildren();
    queueCardsEl.replaceChildren();

    if (matched.length === 0) {
      queueTableWrapEl.hidden = true;
      queueCardsEl.hidden = true;
      queueEmptyEl.hidden = false;
      return;
    }

    queueTableWrapEl.hidden = false;
    queueCardsEl.hidden = false;
    queueEmptyEl.hidden = true;

    for (const apt of matched) {
      const bay = getBayById(apt.bayId);
      const svc = getServiceById(apt.serviceId);

      // Desktop semantic table row
      const tr = el("tr", {}, [
        el("td", { className: "tabular-nums" }, [
          el("div", { className: "cell-primary", textContent: formatMinutes(apt.startMin) }),
          el("div", {
            className: "cell-sub",
            textContent: dateScope === "all" ? apt.date : `${apt.durationMin} min`,
          }),
        ]),
        el("td", {}, [el("span", { className: "bay-pill", textContent: bay ? bay.name : apt.bayId })]),
        el("td", {}, [
          el("div", { className: "cell-primary", textContent: apt.customerName }),
          el("div", { className: "cell-sub" }, [buildPhoneNode(apt.customerPhone, apt.customerName)]),
        ]),
        el("td", {}, [
          el("div", { className: "cell-primary", textContent: formatVehicleSummary(apt) }),
          apt.licensePlate
            ? el("div", { className: "cell-sub" }, [el("span", { className: "plate-pill", textContent: apt.licensePlate })])
            : null,
        ]),
        el("td", { className: "tabular-nums" }, [
          el("div", { className: "cell-primary", textContent: svc ? svc.shortName : apt.serviceId }),
          el("div", {
            className: "cell-sub",
            textContent: `${formatCurrencyUsd(apt.priceUsd)} · ${apt.durationMin}m`,
          }),
        ]),
        el("td", {}, [buildStatusBadge(apt.status)]),
        el("td", {}, [buildQueueActions(apt, "queue-table")]),
      ]);
      queueTableBodyEl.appendChild(tr);

      // Mobile card item
      const card = el("article", { className: "queue-card" }, [
        el("div", { className: "queue-card-head" }, [
          el("div", {}, [
            el("div", { className: "cell-primary", textContent: apt.customerName }),
            el("div", { className: "cell-sub tabular-nums" }, [
              dateScope === "all" ? `${apt.date} · ` : "",
              formatTimeRange(apt.startMin, apt.durationMin),
              " · ",
              bay ? bay.name : apt.bayId,
            ]),
          ]),
          buildStatusBadge(apt.status),
        ]),
        el("div", { className: "queue-card-meta" }, [
          el("span", { textContent: formatVehicleSummary(apt) }),
          apt.licensePlate ? el("span", { className: "plate-pill", textContent: apt.licensePlate }) : null,
          buildPhoneNode(apt.customerPhone, apt.customerName),
        ]),
        el("div", {
          className: "bay-item-service tabular-nums",
          textContent: `${svc ? svc.name : apt.serviceId} — ${formatCurrencyUsd(apt.priceUsd)} (${apt.durationMin} min)`,
        }),
        apt.notes ? el("div", { className: "bay-item-notes", textContent: apt.notes }) : null,
        buildQueueActions(apt, "queue-card"),
      ]);
      queueCardsEl.appendChild(card);
    }
  }

  function renderPackages() {
    packagesGridEl.replaceChildren();
    for (const svc of getServices()) {
      const bookBtn = el("button", {
        type: "button",
        className: "btn btn--xs btn--subtle",
        textContent: "Book Package",
        "aria-label": `Book ${svc.name}`,
      });
      bookBtn.addEventListener("click", (ev) => {
        openAppointmentDialog({
          preset: { date: selectedDate, serviceId: svc.id },
          trigger: ev.currentTarget,
        });
      });

      packagesGridEl.appendChild(
        el("article", { className: "ui-surface package-card" }, [
          el("div", {}, [
            el("div", { className: "package-head" }, [
              el("h3", { className: "ui-h4", textContent: svc.name }),
              el("span", { className: "package-price tabular-nums", textContent: formatCurrencyUsd(svc.priceUsd) }),
            ]),
            el("div", { className: "package-meta tabular-nums", textContent: `${svc.durationMin} minutes` }),
            el("p", { className: "ui-caption", textContent: svc.description }),
          ]),
          el("div", { className: "bay-item-actions" }, [bookBtn]),
        ])
      );
    }
  }

  function renderStorageInfo() {
    const healthLabels = {
      available: "Available (localStorage)",
      seeded: "Seeded (localStorage)",
      recovered: "Recovered (fresh sample)",
      "memory-only": "Memory-Only (session)",
    };
    storageHealthLabelEl.textContent = healthLabels[storageHealth] || storageHealth;
    storageCountLabelEl.textContent = `${appState.appointments.length} appointments stored`;
  }

  function renderAll() {
    renderHeaderDate();
    const baySnapshot = getBayBoardSnapshot(appState.appointments, selectedDate);
    const kpis = computeDailyKpis(appState.appointments, selectedDate);
    renderSidebarOccupancy(baySnapshot, kpis);
    renderKpis(kpis);
    renderBayBoard(baySnapshot);
    renderQueue();
    renderStorageInfo();
  }

  /* ==========================================================================
     Mobile Nav Drawer Controls
     ========================================================================== */

  function setMobileNavOpen(open) {
    sidebarEl.classList.toggle("is-open", open);
    sidebarBackdropEl.hidden = !open;
    mobileNavToggleBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      mobileNavCloseBtn.focus();
    } else {
      mobileNavToggleBtn.focus({ preventScroll: true });
    }
  }

  /* ==========================================================================
     Event Bindings
     ========================================================================== */

  populateStaticSelects();
  renderPackages();
  applyTheme(appState.theme);
  renderAll();

  if (loaded.health === "recovered" || loaded.health === "memory-only") {
    showGlobalNotice(
      loaded.health === "recovered" ? "Schedule recovered" : "Memory-only storage",
      loaded.notice || "Running with fresh sample data.",
      "warning"
    );
  }

  globalNoticeDismissBtn.addEventListener("click", hideGlobalNotice);

  // Theme toggle
  themeToggleBtn.addEventListener("click", () => {
    const nextTheme = appState.theme === "light" ? "dark" : "light";
    const saved = setThemePreference(appState, nextTheme);
    appState = saved.state;
    storageHealth = saved.health;
    applyTheme(appState.theme);
    renderStorageInfo();
    announce(`Switched to Obsidian ${nextTheme === "light" ? "Light" : "Dark"} mode.`);
  });

  // Mobile nav drawer
  mobileNavToggleBtn.addEventListener("click", () => setMobileNavOpen(true));
  mobileNavCloseBtn.addEventListener("click", () => setMobileNavOpen(false));
  sidebarBackdropEl.addEventListener("click", () => setMobileNavOpen(false));

  for (const link of sidebarNavLinks) {
    link.addEventListener("click", (ev) => {
      for (const l of sidebarNavLinks) {
        l.classList.remove("is-active");
        l.removeAttribute("aria-current");
      }
      link.classList.add("is-active");
      link.setAttribute("aria-current", "location");

      const targetId = link.getAttribute("href")?.replace(/^#/, "");
      const targetEl = targetId ? document.getElementById(targetId) : null;
      if (targetEl) {
        ev.preventDefault();
        if (sidebarEl.classList.contains("is-open")) {
          sidebarEl.classList.remove("is-open");
          sidebarBackdropEl.hidden = true;
          mobileNavToggleBtn.setAttribute("aria-expanded", "false");
        }
        const prefersReducedMotion = Boolean(
          window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
        );
        targetEl.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
      }
    });
  }

  // Date navigation & quick scopes
  datePrevBtn.addEventListener("click", () => setActiveDate(shiftIsoDate(selectedDate, -1)));
  dateTodayBtn.addEventListener("click", () => setActiveDate(todayDate, "today"));
  dateNextBtn.addEventListener("click", () => setActiveDate(shiftIsoDate(selectedDate, 1)));
  datePickerEl.addEventListener("change", () => {
    if (parseIsoDate(datePickerEl.value)) {
      setActiveDate(datePickerEl.value);
    }
  });

  for (const btn of scopeButtons) {
    btn.addEventListener("click", () => {
      const sc = btn.getAttribute("data-date-scope");
      if (sc === "today") {
        setActiveDate(todayDate, "today");
      } else if (sc === "tomorrow") {
        setActiveDate(tomorrowDate, "tomorrow");
      } else if (sc === "all") {
        dateScope = "all";
        renderAll();
      }
    });
  }

  // Queue filters
  searchInputEl.addEventListener("input", () => {
    filters.search = searchInputEl.value;
    renderQueue();
  });
  filterBayEl.addEventListener("change", () => {
    filters.bayId = filterBayEl.value;
    renderQueue();
  });
  filterServiceEl.addEventListener("change", () => {
    filters.serviceId = filterServiceEl.value;
    renderQueue();
  });

  function clearAllFilters() {
    filters.search = "";
    filters.bayId = "all";
    filters.status = "all";
    filters.serviceId = "all";
    searchInputEl.value = "";
    filterBayEl.value = "all";
    filterServiceEl.value = "all";
    renderQueue();
    announce("Cleared all queue filters.");
  }

  clearFiltersBtn.addEventListener("click", clearAllFilters);
  emptyClearFiltersBtn.addEventListener("click", clearAllFilters);
  emptyBookBtn.addEventListener("click", (ev) => openAppointmentDialog({ trigger: ev.currentTarget }));
  newAppointmentBtn.addEventListener("click", (ev) => openAppointmentDialog({ trigger: ev.currentTarget }));

  // Appointment dialog listeners
  aptServiceSelect.addEventListener("change", () => {
    syncStartTimeOptions(aptServiceSelect.value, Number(aptStartSelect.value));
    evaluateDialogConflict();
  });
  aptDateInput.addEventListener("change", evaluateDialogConflict);
  aptBaySelect.addEventListener("change", evaluateDialogConflict);
  aptStartSelect.addEventListener("change", evaluateDialogConflict);
  aptStatusSelect.addEventListener("change", evaluateDialogConflict);
  aptNotesInput.addEventListener("input", updateNotesCounter);

  aptUseSlotBtn.addEventListener("click", () => {
    const chosen = suggestedOpenSlot;
    applySuggestedOpenSlot(chosen, {
      setDate: (val) => {
        aptDateInput.value = val;
      },
      setBay: (val) => {
        aptBaySelect.value = val;
      },
      syncStart: (min) => syncStartTimeOptions(aptServiceSelect.value, min),
      evaluateConflict: evaluateDialogConflict,
      announce,
    });
  });

  aptForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    aptFormErrors.hidden = true;
    aptFormErrors.replaceChildren();

    const conflict = evaluateDialogConflict();
    if (conflict.hasConflict) {
      announce(conflict.message);
      return;
    }

    const draft = {
      ...(aptIdInput.value.trim() ? { id: aptIdInput.value.trim() } : {}),
      date: aptDateInput.value.trim(),
      bayId: aptBaySelect.value,
      serviceId: aptServiceSelect.value,
      startMin: Number(aptStartSelect.value),
      status: aptStatusSelect.value,
      customerName: aptNameInput.value,
      customerPhone: aptPhoneInput.value,
      vehicleYear: aptYearInput.value,
      vehicleMake: aptMakeInput.value,
      vehicleModel: aptModelInput.value,
      licensePlate: aptPlateInput.value,
      notes: aptNotesInput.value,
    };

    const res = upsertAppointment(appState.appointments, draft);
    if (!res.ok) {
      const errs = Array.isArray(res.errors) && res.errors.length > 0 ? res.errors : [res.error];
      aptFormErrors.replaceChildren(
        el("div", { className: "conflict-box-title", textContent: "Please fix before saving:" }),
        ...errs.map((msg) => el("div", { textContent: msg }))
      );
      aptFormErrors.hidden = false;
      evaluateDialogConflict();
      announce(errs[0]);
      return;
    }

    const isUpdate = Boolean(aptIdInput.value.trim());
    if (res.appointment.date !== selectedDate && dateScope !== "all") {
      selectedDate = res.appointment.date;
      dateScope = selectedDate === todayDate ? "today" : selectedDate === tomorrowDate ? "tomorrow" : "custom";
    }
    bayErrorById = Object.create(null);
    const submitTrigger = lastTriggerEl;
    const submitTriggerKey = submitTrigger?.getAttribute?.("data-focus-key") || null;
    lastTriggerEl = null;
    if (aptDialog.open) aptDialog.close();
    persistAppointments(
      res.appointments,
      `${isUpdate ? "Updated" : "Booked"} ${res.appointment.customerName} in ${getBayById(res.appointment.bayId)?.name ?? res.appointment.bayId} at ${formatMinutes(res.appointment.startMin)}.`
    );
    restoreFocusAfterRender({
      triggerEl: submitTrigger,
      focusKeys: [
        ...(submitTriggerKey ? [submitTriggerKey] : []),
        `bay-edit:${res.appointment.id}`,
        `queue-table-edit:${res.appointment.id}`,
        `queue-card-edit:${res.appointment.id}`,
      ],
      fallbackEl: newAppointmentBtn,
    });
  });

  aptDialogCloseBtn.addEventListener("click", closeAppointmentDialog);
  aptCancelBtn.addEventListener("click", closeAppointmentDialog);
  aptDialog.addEventListener("cancel", () => {
    window.requestAnimationFrame(restoreTriggerFocus);
  });

  // History drawer listeners
  historyCloseBtn.addEventListener("click", closeHistoryDialog);
  historyDismissBtn.addEventListener("click", closeHistoryDialog);
  historyDialog.addEventListener("cancel", () => {
    window.requestAnimationFrame(restoreTriggerFocus);
  });
  historyBookReturnBtn.addEventListener("click", () => {
    if (!activeHistoryTarget) return;
    const draft = buildReturnVisitDraft(appState.appointments, activeHistoryTarget, todayDate);
    const trigger = lastTriggerEl;
    if (historyDialog.open) historyDialog.close();
    openAppointmentDialog({
      preset: { ...draft, isReturnVisit: true },
      trigger,
    });
  });

  // Export JSON backup
  exportJsonBtn.addEventListener("click", () => {
    const jsonText = exportStateJson(appState);
    const filename = buildBackupFilename(todayDate);
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showGlobalNotice("Backup exported", `Downloaded ${filename} (${appState.appointments.length} appointments).`, "success");
    announce(`Exported backup ${filename}.`);
  });

  // Import JSON backup
  openImportBtn.addEventListener("click", (ev) => openImportDialog(ev.currentTarget));
  importCloseBtn.addEventListener("click", closeImportDialog);
  importCancelBtn.addEventListener("click", closeImportDialog);
  importDialog.addEventListener("cancel", () => {
    window.requestAnimationFrame(restoreTriggerFocus);
  });

  importFileInput.addEventListener("change", () => {
    importErrorBox.hidden = true;
    importErrorBox.textContent = "";
    const file = importFileInput.files && importFileInput.files[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      importErrorBox.textContent = `Backup file is too large (${file.size} bytes). Maximum allowed size is ${MAX_IMPORT_BYTES} bytes (64 KB).`;
      importErrorBox.hidden = false;
      importFileInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      importTextarea.value = typeof reader.result === "string" ? reader.result : "";
    };
    reader.onerror = () => {
      importErrorBox.textContent = "Could not read the selected file. Please check file permissions and try again.";
      importErrorBox.hidden = false;
    };
    reader.readAsText(file);
  });

  importConfirmBtn.addEventListener("click", () => {
    importErrorBox.hidden = true;
    importErrorBox.textContent = "";
    const raw = importTextarea.value.trim();
    if (!raw) {
      importErrorBox.textContent = "Select a JSON backup file or paste backup JSON before importing.";
      importErrorBox.hidden = false;
      return;
    }
    const result = importStateJson(raw, { todayDate });
    if (!result.ok) {
      importErrorBox.textContent = result.error;
      importErrorBox.hidden = false;
      announce(`Import failed: ${result.error}`);
      return;
    }
    appState = result.state;
    storageHealth = result.health || storageHealth;
    bayErrorById = Object.create(null);
    applyTheme(appState.theme);
    closeImportDialog();
    renderAll();
    showGlobalNotice(
      "Backup imported",
      `Loaded ${appState.appointments.length} validated appointments from backup.`,
      "success"
    );
    announce(`Imported ${appState.appointments.length} appointments.`);
  });

  // Confirmed Reset dialog
  openResetBtn.addEventListener("click", (ev) => openResetDialog(ev.currentTarget));
  resetCancelBtn.addEventListener("click", closeResetDialog);
  resetDialog.addEventListener("cancel", () => {
    window.requestAnimationFrame(restoreTriggerFocus);
  });
  resetConfirmBtn.addEventListener("click", () => {
    const res = resetState(todayDate, { confirmed: true, currentState: appState });
    if (res.reset && res.state) {
      appState = res.state;
      storageHealth = res.health || storageHealth;
      selectedDate = todayDate;
      dateScope = "today";
      bayErrorById = Object.create(null);
      clearAllFilters();
      applyTheme(appState.theme);
      closeResetDialog();
      renderAll();
      showGlobalNotice(
        "Sample shop day restored",
        `Reset schedule to QuickBay's fresh sample day anchored to ${todayDate}.`,
        "success"
      );
      announce("Schedule reset to sample shop day.");
    }
  });

  // Keyboard shortcuts (Escape for mobile drawer; N for New Appointment; / for Queue Search)
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && sidebarEl.classList.contains("is-open")) {
      setMobileNavOpen(false);
      return;
    }
    if (aptDialog.open || historyDialog.open || importDialog.open || resetDialog.open) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;

    const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select" || ev.target?.isContentEditable) {
      return;
    }

    if (ev.key === "n" || ev.key === "N") {
      ev.preventDefault();
      openAppointmentDialog({ trigger: newAppointmentBtn });
    } else if (ev.key === "/") {
      ev.preventDefault();
      searchInputEl.focus();
    }
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      wireDemoTelemetry();
      initApp();
    }, { once: true });
  } else {
    wireDemoTelemetry();
    initApp();
  }
}
