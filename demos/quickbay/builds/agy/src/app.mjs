// SPDX-License-Identifier: MIT
// Operate-mode 3-bay oil change workstation controller for QuickBay Auto Service.
// Uses XSS-safe DOM construction exclusively via ./dom.mjs.

import {
  formatMinutes,
  getBayById,
  getBays,
  getServiceById,
  getServices,
  getShopHours,
  getShopMeta,
  getValidStartTimes,
  isIsoDate,
  shiftIsoDate,
} from "./catalog.mjs";
import {
  ALLOWED_TRANSITIONS,
  ALL_STATUSES,
  buildReturnVisitDraft,
  computeDailyKpis,
  detectBayConflict,
  filterQueue,
  findNextOpenSlot,
  getBayBoardSnapshot,
  getCustomerVehicleHistory,
  getNextPrimaryStatus,
  transitionAppointmentStatus,
  upsertAppointment,
} from "./scheduler.mjs";
import {
  exportStateJson,
  importStateJson,
  loadState,
  resetState,
  saveAppointments,
} from "./storage.mjs";
import {
  clearAndAppend,
  el,
  formatLocalIsoDate,
  sanitizeTelHref,
  svgIcon,
} from "./dom.mjs";

const STATUS_LABELS = Object.freeze({
  scheduled: "Scheduled",
  "checked-in": "Checked In",
  "in-bay": "In Bay",
  ready: "Ready",
  completed: "Completed",
  "no-show": "No-Show",
  cancelled: "Cancelled",
});

const PRIMARY_ACTION_LABELS = Object.freeze({
  "checked-in": "Check In",
  "in-bay": "Move to Bay",
  ready: "Mark Ready",
  completed: "Complete",
});

const SECONDARY_STATUS_LABELS = Object.freeze({
  scheduled: "Move back to Scheduled",
  "checked-in": "Move back to Checked In",
  "in-bay": "Move back to In Bay",
  ready: "Mark Ready",
  completed: "Complete Visit",
  "no-show": "Mark No-Show",
  cancelled: "Cancel Appointment",
});

const NEW_BOOKING_STATUSES = Object.freeze(["scheduled", "checked-in"]);
const MAX_NOTES_LENGTH = 280;

function formatCurrency(amount) {
  const num = Number.isFinite(amount) ? amount : 0;
  return `$${num}`;
}

function formatVehicle(apt) {
  return `${apt.vehicleYear} ${apt.vehicleMake} ${apt.vehicleModel}`.trim();
}

function formatTimeRange(startMin, durationMin) {
  return `${formatMinutes(startMin)} – ${formatMinutes(startMin + durationMin)}`;
}

function isEditableElement(node) {
  if (!node || node.nodeType !== 1) return false;
  const tag = String(node.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (node.isContentEditable === true) return true;
  const ce = node.getAttribute?.("contenteditable");
  return ce === "" || ce === "true";
}

function buildStatusBadge(status, doc) {
  const label = STATUS_LABELS[status] ?? status;
  return el(
    "span",
    { className: `status-badge status-${status}` },
    [svgIcon(`status-${status}`, { size: 13 }, doc), label],
    doc,
  );
}

export function createWorkstationApp(opts = {}) {
  const doc = opts.document ?? globalThis.document;
  if (!doc) {
    throw new Error("createWorkstationApp() requires a Document instance");
  }

  const todayDate = opts.todayDate ?? formatLocalIsoDate(new Date());
  const nowIso = typeof opts.nowIso === "function" ? opts.nowIso : () => new Date().toISOString();
  const storageOpts = Object.hasOwn(opts, "storage") ? { storage: opts.storage } : {};
  const shopMeta = getShopMeta();
  const shopHours = getShopHours();

  const loaded = loadState(todayDate, storageOpts);
  let state = loaded.state;
  let storageHealth = loaded.health;
  let storageNotice = loaded.notice;
  let storageNoticeDismissed = false;

  const view = {
    activeSection: "floor",
    selectedDate: todayDate,
    filters: {
      search: "",
      bayId: "all",
      status: "all",
      serviceId: "all",
    },
    editingAppointmentId: null,
    historyTarget: null,
    mobileNavOpen: false,
    floorNotice: null,
    dataNotice: null,
  };

  let lastTriggerEl = null;
  let lastTriggerSelectors = null;
  let suppressNextRestoreFocus = false;

  // Cached DOM references for shell and active floor sub-regions
  const refs = {
    appRoot: null,
    mobileMenuBtn: null,
    mobileNewBookingBtn: null,
    sidebarBackdrop: null,
    sidebar: null,
    main: null,
    footer: null,
    appointmentDialog: null,
    historyDialog: null,
    resetDialog: null,
    announcer: null,
    // Floor view sub-containers (preserved across filter/search updates)
    storageBannerSlot: null,
    floorDateSubtitle: null,
    kpiContainer: null,
    floorNoticeSlot: null,
    bayBoardContainer: null,
    queueDateInput: null,
    queueSearchInput: null,
    filterBaySelect: null,
    filterStatusSelect: null,
    filterServiceSelect: null,
    clearFiltersBtn: null,
    queueCountEl: null,
    queueResultsContainer: null,
    // Data section notice slot
    dataNoticeSlot: null,
    dataCountMeta: null,
  };

  function announce(message) {
    if (!refs.announcer) return;
    refs.announcer.textContent = "";
    refs.announcer.textContent = String(message || "");
  }

  function escapeAttrValue(value) {
    return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  function buildTriggerSelectors(triggerEl) {
    if (!triggerEl || triggerEl.nodeType !== 1) return null;
    const selectors = [];
    const id = triggerEl.getAttribute?.("id");
    if (id) {
      selectors.push(`#${id}`);
    }

    const action = triggerEl.getAttribute?.("data-action");
    const appointmentId = triggerEl.getAttribute?.("data-appointment-id");
    if (action && appointmentId) {
      const safeAction = escapeAttrValue(action);
      const safeAptId = escapeAttrValue(appointmentId);
      const baseSel = `button[data-action="${safeAction}"][data-appointment-id="${safeAptId}"]`;

      let cur = triggerEl.parentNode;
      let containerPrefix = null;
      while (cur && cur.nodeType === 1) {
        const bayId = cur.getAttribute?.("data-bay-id");
        if (bayId && cur.classList?.contains?.("bay-column")) {
          containerPrefix = `.bay-column[data-bay-id="${escapeAttrValue(bayId)}"]`;
          break;
        }
        if (cur.classList?.contains?.("queue-table")) {
          containerPrefix = ".queue-table";
          break;
        }
        if (cur.classList?.contains?.("queue-cards")) {
          containerPrefix = ".queue-cards";
          break;
        }
        cur = cur.parentNode;
      }

      if (containerPrefix) {
        selectors.push(`${containerPrefix} ${baseSel}`);
      }
      selectors.push(baseSel);
    }

    return selectors.length > 0 ? selectors : null;
  }

  function recordTrigger(triggerEl) {
    if (!triggerEl) return;
    lastTriggerEl = triggerEl;
    lastTriggerSelectors = buildTriggerSelectors(triggerEl);
  }

  function isElementFocusable(node) {
    if (!node || typeof node.focus !== "function" || node.isConnected === false) {
      return false;
    }
    if (node.disabled || node.hidden) return false;
    if (
      typeof globalThis.getComputedStyle === "function" &&
      typeof node.getBoundingClientRect === "function"
    ) {
      let cur = node;
      while (cur && cur.nodeType === 1) {
        if (cur.hidden) return false;
        const cs = globalThis.getComputedStyle(cur);
        if (cs && (cs.display === "none" || cs.visibility === "hidden")) {
          return false;
        }
        cur = cur.parentNode;
      }
      const rect = node.getBoundingClientRect();
      if (rect && rect.width === 0 && rect.height === 0) {
        return false;
      }
    }
    return true;
  }

  function findFocusableBySelector(selector) {
    if (!selector) return null;
    const matches = doc.querySelectorAll?.(selector) ?? [];
    for (const candidate of matches) {
      if (isElementFocusable(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  function restoreTriggerFocus() {
    if (suppressNextRestoreFocus) {
      suppressNextRestoreFocus = false;
      return;
    }
    if (isAnyDialogOpen()) {
      return;
    }

    let target = null;
    if (isElementFocusable(lastTriggerEl)) {
      target = lastTriggerEl;
    } else if (Array.isArray(lastTriggerSelectors)) {
      for (const selector of lastTriggerSelectors) {
        target = findFocusableBySelector(selector);
        if (target) break;
      }
    }

    if (!target) {
      const fallbacks = [
        doc.getElementById?.("new-appointment-btn"),
        doc.getElementById?.("mobile-new-booking-btn"),
        doc.getElementById?.("open-reset-dialog-btn"),
        refs.main,
      ];
      for (const fb of fallbacks) {
        if (isElementFocusable(fb)) {
          target = fb;
          break;
        }
      }
    }

    if (target) {
      target.focus();
    }
    lastTriggerEl = null;
    lastTriggerSelectors = null;
  }

  function isAnyDialogOpen() {
    return Boolean(
      refs.appointmentDialog?.open ||
      refs.historyDialog?.open ||
      refs.resetDialog?.open,
    );
  }

  function hasActiveFilters() {
    return Boolean(
      view.filters.search.trim().length > 0 ||
      view.filters.bayId !== "all" ||
      view.filters.status !== "all" ||
      view.filters.serviceId !== "all",
    );
  }

  function closeMobileNav({ restoreFocus = false } = {}) {
    if (!view.mobileNavOpen) return;
    view.mobileNavOpen = false;
    refs.sidebar?.classList.remove("is-open");
    refs.sidebar?.setAttribute("data-open", "false");
    refs.sidebarBackdrop?.classList.remove("is-open");
    refs.sidebarBackdrop?.setAttribute("data-open", "false");
    if (refs.sidebarBackdrop) refs.sidebarBackdrop.hidden = true;
    refs.mobileMenuBtn?.setAttribute("aria-expanded", "false");
    if (restoreFocus) {
      refs.mobileMenuBtn?.focus();
    }
  }

  function openMobileNav() {
    view.mobileNavOpen = true;
    refs.sidebar?.classList.add("is-open");
    refs.sidebar?.setAttribute("data-open", "true");
    if (refs.sidebarBackdrop) refs.sidebarBackdrop.hidden = false;
    refs.sidebarBackdrop?.classList.add("is-open");
    refs.sidebarBackdrop?.setAttribute("data-open", "true");
    refs.mobileMenuBtn?.setAttribute("aria-expanded", "true");
  }

  function toggleMobileNav() {
    if (view.mobileNavOpen) {
      closeMobileNav({ restoreFocus: true });
    } else {
      openMobileNav();
    }
  }

  function syncSidebarActiveState() {
    if (!refs.sidebar) return;
    const navButtons = refs.sidebar.querySelectorAll("button[data-section]");
    for (const btn of navButtons) {
      const isActive = btn.getAttribute("data-section") === view.activeSection;
      btn.classList.toggle("is-active", isActive);
      if (isActive) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    }
  }

  function setActiveSection(section) {
    if (section !== "floor" && section !== "catalog" && section !== "data") return;
    view.activeSection = section;
    closeMobileNav();
    syncSidebarActiveState();
    renderMainSection();
    const labelMap = {
      floor: "Live Floor and Queue",
      catalog: "Bays and Service Packages",
      data: "Data and Backup",
    };
    announce(`Switched to ${labelMap[section]}`);
  }

  function ensureDialog(id, className, labelledBy) {
    let dialog = doc.getElementById(id);
    if (!dialog) {
      dialog = el(
        "dialog",
        { id, className, "aria-labelledby": labelledBy },
        [],
        doc,
      );
      doc.body.appendChild(dialog);
    }
    dialog.addEventListener("close", () => {
      restoreTriggerFocus();
    });
    return dialog;
  }

  function buildSidebar() {
    const closeBtn = el(
      "button",
      {
        type: "button",
        id: "sidebar-close-btn",
        className: "btn btn-ghost btn-icon sidebar-close-btn",
        "aria-label": "Close navigation menu",
        onClick: () => closeMobileNav({ restoreFocus: true }),
      },
      [svgIcon("x", { size: 18 }, doc)],
      doc,
    );

    const brandBlock = el(
      "div",
      { className: "brand-block" },
      [
        el("div", { className: "brand-mark", "aria-hidden": "true" }, [svgIcon("wrench", { size: 18 }, doc)], doc),
        el(
          "div",
          { className: "brand-text" },
          [
            el("span", { className: "brand-name" }, [shopMeta.name], doc),
            el("span", { className: "brand-sub" }, ["3-Bay Express Admin"], doc),
          ],
          doc,
        ),
      ],
      doc,
    );

    const sectionItems = [
      { id: "floor", label: "Live Floor & Queue", icon: "layout-grid" },
      { id: "catalog", label: "Bays & Packages", icon: "layers" },
      { id: "data", label: "Data & Backup", icon: "database" },
    ];

    const primaryNav = el(
      "nav",
      { className: "sidebar-group", "aria-label": "Workstation sections" },
      [
        el("span", { className: "sidebar-group-label" }, ["Workstation"], doc),
        el(
          "ul",
          { className: "nav-list" },
          sectionItems.map((item) =>
            el(
              "li",
              {},
              [
                el(
                  "button",
                  {
                    type: "button",
                    className: item.id === view.activeSection ? "nav-link is-active" : "nav-link",
                    dataset: { section: item.id },
                    "aria-current": item.id === view.activeSection ? "page" : null,
                    onClick: () => setActiveSection(item.id),
                  },
                  [svgIcon(item.icon, { size: 17 }, doc), item.label],
                  doc,
                ),
              ],
              doc,
            ),
          ),
          doc,
        ),
      ],
      doc,
    );

    const docsNav = el(
      "nav",
      { className: "sidebar-group", "aria-label": "Project links" },
      [
        el("span", { className: "sidebar-group-label" }, ["Documentation"], doc),
        el(
          "ul",
          { className: "nav-list" },
          [
            el(
              "li",
              {},
              [
                el(
                  "a",
                  { className: "nav-link", href: "./blueprints.html" },
                  [svgIcon("file-text", { size: 17 }, doc), "Blueprints Viewer"],
                  doc,
                ),
              ],
              doc,
            ),
            el(
              "li",
              {},
              [
                el(
                  "a",
                  {
                    className: "nav-link",
                    href: "https://riftspec.com/",
                    target: "_blank",
                    rel: "noopener noreferrer",
                  },
                  [svgIcon("external-link", { size: 17 }, doc), "Back to riftspec.com"],
                  doc,
                ),
              ],
              doc,
            ),
          ],
          doc,
        ),
      ],
      doc,
    );

    const footerBox = el(
      "div",
      { className: "sidebar-footer" },
      [
        el(
          "div",
          { className: "sidebar-hours" },
          [
            el("strong", {}, ["Shop Hours"], doc),
            el(
              "span",
              { className: "tabular-nums" },
              [`${shopHours.openLabel} – ${shopHours.closeLabel} · ${shopHours.incrementMin}-min slots`],
              doc,
            ),
          ],
          doc,
        ),
      ],
      doc,
    );

    clearAndAppend(
      refs.sidebar,
      el("div", { className: "sidebar-top" }, [brandBlock, closeBtn], doc),
      primaryNav,
      docsNav,
      footerBox,
    );
  }

  function ensureShell() {
    let appRoot = doc.getElementById("app-root");
    if (!appRoot) {
      appRoot = el("div", { id: "app-root", className: "app-shell" }, [], doc);
      doc.body.appendChild(appRoot);
    }
    refs.appRoot = appRoot;

    // Mobile header
    let mobileHeader = doc.getElementById("mobile-header");
    if (!mobileHeader) {
      mobileHeader = el("header", { id: "mobile-header", className: "mobile-header" }, [], doc);
      appRoot.appendChild(mobileHeader);
    }
    const menuBtn = el(
      "button",
      {
        type: "button",
        id: "mobile-menu-btn",
        className: "btn btn-ghost btn-icon",
        "aria-label": "Open navigation menu",
        "aria-expanded": "false",
        "aria-controls": "app-sidebar",
        onClick: () => toggleMobileNav(),
      },
      [svgIcon("menu", { size: 20 }, doc)],
      doc,
    );
    const mobileNewBtn = el(
      "button",
      {
        type: "button",
        id: "mobile-new-booking-btn",
        className: "btn btn-primary btn-sm",
        "aria-label": "New Appointment",
        onClick: (evt) => openAppointmentDialog({ mode: "create", triggerEl: evt.currentTarget }),
      },
      [svgIcon("plus", { size: 15 }, doc), "New"],
      doc,
    );
    clearAndAppend(
      mobileHeader,
      el(
        "div",
        { className: "mobile-header-left" },
        [menuBtn, el("span", { className: "mobile-brand-title" }, [shopMeta.name], doc)],
        doc,
      ),
      mobileNewBtn,
    );
    refs.mobileMenuBtn = menuBtn;
    refs.mobileNewBookingBtn = mobileNewBtn;

    // Backdrop
    let backdrop = doc.getElementById("sidebar-backdrop");
    if (!backdrop) {
      backdrop = el("div", { id: "sidebar-backdrop", className: "sidebar-backdrop", hidden: true }, [], doc);
      appRoot.appendChild(backdrop);
    }
    backdrop.hidden = true;
    backdrop.addEventListener("click", () => closeMobileNav({ restoreFocus: true }));
    refs.sidebarBackdrop = backdrop;

    // Sidebar
    let sidebar = doc.getElementById("app-sidebar");
    if (!sidebar) {
      sidebar = el("aside", { id: "app-sidebar", className: "sidebar", "aria-label": "Workstation navigation" }, [], doc);
      appRoot.appendChild(sidebar);
    }
    refs.sidebar = sidebar;
    buildSidebar();

    // Main wrapper + main + footer
    let mainEl = doc.getElementById("main");
    let appMainWrap = appRoot.querySelector(".app-main");
    if (!appMainWrap) {
      appMainWrap = el("div", { className: "app-main" }, [], doc);
      appRoot.appendChild(appMainWrap);
    }
    if (!mainEl) {
      mainEl = el("main", { id: "main", tabindex: "-1" }, [], doc);
      appMainWrap.appendChild(mainEl);
    }
    refs.main = mainEl;

    let footer = doc.getElementById("app-footer");
    if (!footer) {
      footer = el("footer", { id: "app-footer", className: "queue-meta-bar app-footer" }, [], doc);
      appMainWrap.appendChild(footer);
    } else {
      footer.classList?.add?.("app-footer");
    }
    clearAndAppend(
      footer,
      el("span", {}, [`${shopMeta.name} · ${shopMeta.license} License`], doc),
      el(
        "div",
        { className: "workspace-actions" },
        [
          el("a", { href: "./blueprints.html" }, ["Blueprints Viewer"], doc),
          el(
            "a",
            { href: "https://riftspec.com/", target: "_blank", rel: "noopener noreferrer" },
            ["riftspec.com"],
            doc,
          ),
        ],
        doc,
      ),
    );
    refs.footer = footer;

    // Native <dialog> elements & live announcer
    refs.appointmentDialog = ensureDialog("appointment-dialog", "modal-dialog", "appointment-dialog-title");
    refs.historyDialog = ensureDialog("history-dialog", "drawer-dialog", "history-dialog-title");
    refs.resetDialog = ensureDialog("reset-dialog", "modal-dialog modal-dialog-sm", "reset-dialog-title");

    let announcer = doc.getElementById("live-announcer");
    if (!announcer) {
      announcer = el(
        "div",
        {
          id: "live-announcer",
          className: "sr-only",
          role: "status",
          "aria-live": "polite",
          "aria-atomic": "true",
        },
        [],
        doc,
      );
      doc.body.appendChild(announcer);
    }
    refs.announcer = announcer;
  }

  function renderStorageBanner() {
    if (!refs.storageBannerSlot) return;
    const shouldShow =
      !storageNoticeDismissed &&
      (storageHealth === "recovered" || storageHealth === "memory-only" || Boolean(storageNotice));

    if (!shouldShow) {
      clearAndAppend(refs.storageBannerSlot);
      return;
    }

    const message =
      storageNotice ||
      (storageHealth === "memory-only"
        ? "Browser storage is unavailable. Operating in memory-only mode for this session."
        : "Saved schedule data was restored to a fresh sample shop day.");

    const banner = el(
      "div",
      {
        id: "storage-health-banner",
        className: "notice-banner notice-warning",
        role: "status",
      },
      [
        el(
          "div",
          { className: "notice-banner-content" },
          [svgIcon("alert-triangle", { size: 18 }, doc), el("span", {}, [message], doc)],
          doc,
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-ghost btn-sm",
            "aria-label": "Dismiss storage notice",
            onClick: () => {
              storageNoticeDismissed = true;
              renderStorageBanner();
            },
          },
          ["Dismiss"],
          doc,
        ),
      ],
      doc,
    );
    clearAndAppend(refs.storageBannerSlot, banner);
  }

  function renderFloorNotice() {
    if (!refs.floorNoticeSlot) return;
    if (!view.floorNotice) {
      clearAndAppend(refs.floorNoticeSlot);
      return;
    }

    const kind = view.floorNotice.kind || "warning";
    const iconName =
      kind === "error"
        ? "x-circle"
        : kind === "success"
          ? "check-circle"
          : kind === "info"
            ? "info"
            : "alert-triangle";

    const banner = el(
      "div",
      {
        id: "floor-notice",
        className: `notice-banner notice-${kind}`,
        role: kind === "warning" || kind === "error" ? "alert" : "status",
      },
      [
        el(
          "div",
          { className: "notice-banner-content" },
          [svgIcon(iconName, { size: 18 }, doc), el("span", {}, [view.floorNotice.text], doc)],
          doc,
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-ghost btn-sm",
            "aria-label": "Dismiss notice",
            onClick: () => {
              view.floorNotice = null;
              renderFloorNotice();
            },
          },
          ["Dismiss"],
          doc,
        ),
      ],
      doc,
    );
    clearAndAppend(refs.floorNoticeSlot, banner);
  }

  function handleStatusTransition(appointmentId, toStatus) {
    const res = transitionAppointmentStatus(state.appointments, appointmentId, toStatus, nowIso());
    if (!res.ok) {
      if (res.reason === "bay-occupied" && res.conflict) {
        const bayName = getBayById(res.conflict.bayId)?.name ?? res.conflict.bayId;
        const msg = `${bayName} is already occupied by ${res.conflict.customerName} (${formatVehicle(res.conflict)}). Mark that vehicle Ready or move it back before moving another vehicle in.`;
        view.floorNotice = { kind: "warning", text: msg };
        renderFloorNotice();
        announce(msg);
      } else {
        view.floorNotice = { kind: "error", text: res.error || "Could not update appointment status." };
        renderFloorNotice();
        announce(view.floorNotice.text);
      }
      return res;
    }

    const saved = saveAppointments(state, res.appointments, storageOpts);
    state = saved.state;
    if (!saved.ok) {
      storageHealth = saved.health;
      storageNotice = saved.notice;
      storageNoticeDismissed = false;
    }

    view.floorNotice = null;
    const statusLabel = STATUS_LABELS[res.appointment.status] ?? res.appointment.status;
    announce(`${res.appointment.customerName} moved to ${statusLabel}.`);
    refreshActiveSection();
    return res;
  }

  function renderKpiStrip() {
    if (!refs.kpiContainer) return;
    const kpi = computeDailyKpis(state.appointments, view.selectedDate);
    const nextSlot = kpi.nextOpenSlot;
    const nextBay = nextSlot ? getBayById(nextSlot.bayId) : null;

    const cards = [
      el(
        "article",
        { className: "kpi-card" },
        [
          el("span", { className: "kpi-label" }, ["Bays Active"], doc),
          el("span", { className: "kpi-value tabular-nums" }, [`${kpi.baysOccupied} / ${kpi.totalBays}`], doc),
          el("span", { className: "kpi-meta tabular-nums" }, [`${kpi.totalBooked} booked · ${kpi.activeCount} active`], doc),
        ],
        doc,
      ),
      el(
        "article",
        { className: "kpi-card" },
        [
          el("span", { className: "kpi-label" }, ["Waiting / Checked-In"], doc),
          el("span", { className: "kpi-value tabular-nums" }, [String(kpi.checkedInCount)], doc),
          el("span", { className: "kpi-meta tabular-nums" }, [`${kpi.scheduledCount} upcoming scheduled`], doc),
        ],
        doc,
      ),
      el(
        "article",
        { className: "kpi-card" },
        [
          el("span", { className: "kpi-label" }, ["Ready for Pickup"], doc),
          el("span", { className: "kpi-value tabular-nums" }, [String(kpi.readyCount)], doc),
          el("span", { className: "kpi-meta" }, ["Keys awaiting advisor handoff"], doc),
        ],
        doc,
      ),
      el(
        "article",
        { className: "kpi-card" },
        [
          el("span", { className: "kpi-label" }, ["Completed Today"], doc),
          el("span", { className: "kpi-value tabular-nums" }, [String(kpi.completedCount)], doc),
          el("span", { className: "kpi-meta tabular-nums" }, [`${kpi.noShowCount} no-show · ${kpi.cancelledCount} cancelled`], doc),
        ],
        doc,
      ),
      el(
        "article",
        { className: "kpi-card" },
        [
          el("span", { className: "kpi-label" }, ["Revenue (Proj. / Done)"], doc),
          el("span", { className: "kpi-value tabular-nums" }, [formatCurrency(kpi.projectedRevenueUsd)], doc),
          el("span", { className: "kpi-meta tabular-nums" }, [`${formatCurrency(kpi.completedRevenueUsd)} completed`], doc),
        ],
        doc,
      ),
      el(
        "article",
        { className: "kpi-card kpi-card-highlight" },
        [
          el("span", { className: "kpi-label" }, ["Next Open Slot"], doc),
          el(
            "span",
            { className: "kpi-value tabular-nums" },
            [nextSlot ? formatMinutes(nextSlot.startMin) : "Full"],
            doc,
          ),
          nextSlot
            ? el(
                "button",
                {
                  type: "button",
                  className: "btn btn-subtle btn-sm",
                  "aria-label": `Book next open slot in ${nextBay?.name ?? nextSlot.bayId} at ${formatMinutes(nextSlot.startMin)}`,
                  onClick: (evt) =>
                    openAppointmentDialog({
                      mode: "create",
                      prefill: {
                        date: nextSlot.date,
                        bayId: nextSlot.bayId,
                        startMin: nextSlot.startMin,
                      },
                      triggerEl: evt.currentTarget,
                    }),
                },
                [`${nextBay?.name ?? nextSlot.bayId} · Quick Book`],
                doc,
              )
            : el("span", { className: "kpi-meta" }, ["No open slots on this date"], doc),
        ],
        doc,
      ),
    ];

    clearAndAppend(refs.kpiContainer, cards);
  }

  function buildBayAppointmentCard(apt, { variant, bay, occupiedBy }) {
    const service = getServiceById(apt.serviceId);
    const nextStatus = getNextPrimaryStatus(apt.status);
    const primaryLabel = nextStatus ? PRIMARY_ACTION_LABELS[nextStatus] : null;

    const cardClasses = ["bay-card"];
    if (variant === "active") cardClasses.push("bay-card-active");
    if (variant === "ready") cardClasses.push("bay-card-ready");
    if (variant === "waiting") cardClasses.push("bay-card-waiting");

    const actionButtons = [];
    if (nextStatus && primaryLabel) {
      const btnClass =
        variant === "active"
          ? "btn btn-primary btn-sm"
          : variant === "ready"
            ? "btn btn-secondary btn-sm"
            : variant === "waiting"
              ? "btn btn-accent btn-sm"
              : "btn btn-subtle btn-sm";

      actionButtons.push(
        el(
          "button",
          {
            type: "button",
            className: btnClass,
            dataset: { action: "advance", appointmentId: apt.id, nextStatus },
            "aria-label": `${primaryLabel} for ${apt.customerName} in ${bay.name}`,
            onClick: () => handleStatusTransition(apt.id, nextStatus),
          },
          [primaryLabel],
          doc,
        ),
      );
    }

    actionButtons.push(
      el(
        "button",
        {
          type: "button",
          className: "btn btn-subtle btn-sm",
          dataset: { action: "history", appointmentId: apt.id },
          "aria-label": `View history for ${apt.customerName}`,
          onClick: (evt) => openHistoryDialog(apt, evt.currentTarget),
        },
        [svgIcon("history", { size: 14 }, doc), "History"],
        doc,
      ),
    );

    actionButtons.push(
      el(
        "button",
        {
          type: "button",
          className: "btn btn-ghost btn-sm",
          dataset: { action: "edit", appointmentId: apt.id },
          "aria-label": `Edit appointment for ${apt.customerName}`,
          onClick: (evt) => openAppointmentDialog({ mode: "edit", appointment: apt, triggerEl: evt.currentTarget }),
        },
        [svgIcon("edit", { size: 14 }, doc), "Edit"],
        doc,
      ),
    );

    const children = [
      el(
        "div",
        { className: "bay-card-top" },
        [
          el("span", { className: "bay-card-time" }, [formatTimeRange(apt.startMin, apt.durationMin)], doc),
          buildStatusBadge(apt.status, doc),
        ],
        doc,
      ),
      el("div", { className: "bay-card-customer" }, [apt.customerName], doc),
      el(
        "div",
        { className: "bay-card-vehicle" },
        [
          el("span", {}, [formatVehicle(apt)], doc),
          apt.licensePlate ? el("span", { className: "plate-tag" }, [apt.licensePlate], doc) : null,
        ],
        doc,
      ),
      el(
        "div",
        { className: "bay-card-service tabular-nums" },
        [`${service?.name ?? apt.serviceId} · ${apt.durationMin} min · ${formatCurrency(apt.priceUsd)}`],
        doc,
      ),
    ];

    if (variant === "waiting" && occupiedBy) {
      children.push(
        el(
          "div",
          { className: "field-hint" },
          [`Bay occupied by ${occupiedBy.customerName} — mark ready before moving in.`],
          doc,
        ),
      );
    }

    children.push(el("div", { className: "bay-card-actions" }, actionButtons, doc));

    return el(
      "article",
      { className: cardClasses.join(" "), dataset: { appointmentId: apt.id } },
      children,
      doc,
    );
  }

  function renderBayBoard() {
    if (!refs.bayBoardContainer) return;
    const snapshots = getBayBoardSnapshot(state.appointments, view.selectedDate);

    const columns = snapshots.map((snap) => {
      const { bay, activeInBay, readyVehicle, waitingQueue, upcomingQueue, completedCount, totalCount } = snap;
      const isOccupied = Boolean(activeInBay);

      const header = el(
        "div",
        { className: "bay-column-header" },
        [
          el(
            "div",
            { className: "bay-title-wrap" },
            [
              el("h3", {}, [bay.name], doc),
              el("span", { className: "bay-specialty" }, [`${bay.specialty} · ${bay.technician}`], doc),
            ],
            doc,
          ),
          el(
            "span",
            { className: isOccupied ? "bay-pill bay-pill-occupied" : "bay-pill bay-pill-open" },
            [
              svgIcon(isOccupied ? "status-in-bay" : "check-circle", { size: 13 }, doc),
              isOccupied ? "Occupied" : "Bay Open",
            ],
            doc,
          ),
        ],
        doc,
      );

      const bodyGroups = [];

      // In Bay slot
      bodyGroups.push(
        el(
          "div",
          { className: "bay-slot-group" },
          [
            el("span", { className: "bay-slot-label" }, ["In Bay Now"], doc),
            activeInBay
              ? buildBayAppointmentCard(activeInBay, { variant: "active", bay, occupiedBy: null })
              : el("div", { className: "bay-empty" }, [`${bay.name} is open for the next checked-in vehicle.`], doc),
          ],
          doc,
        ),
      );

      // Ready for pickup slot
      if (readyVehicle) {
        bodyGroups.push(
          el(
            "div",
            { className: "bay-slot-group" },
            [
              el("span", { className: "bay-slot-label" }, ["Ready for Pickup"], doc),
              buildBayAppointmentCard(readyVehicle, { variant: "ready", bay, occupiedBy: null }),
            ],
            doc,
          ),
        );
      }

      // Checked-in waiting queue
      if (waitingQueue.length > 0) {
        bodyGroups.push(
          el(
            "div",
            { className: "bay-slot-group" },
            [
              el("span", { className: "bay-slot-label" }, [`Checked In (${waitingQueue.length})`], doc),
              ...waitingQueue.map((apt) =>
                buildBayAppointmentCard(apt, { variant: "waiting", bay, occupiedBy: activeInBay }),
              ),
            ],
            doc,
          ),
        );
      }

      // Upcoming scheduled
      if (upcomingQueue.length > 0) {
        bodyGroups.push(
          el(
            "div",
            { className: "bay-slot-group" },
            [
              el("span", { className: "bay-slot-label" }, [`Upcoming Scheduled (${upcomingQueue.length})`], doc),
              ...upcomingQueue.map((apt) =>
                buildBayAppointmentCard(apt, { variant: "upcoming", bay, occupiedBy: activeInBay }),
              ),
            ],
            doc,
          ),
        );
      }

      const footer = el(
        "div",
        { className: "bay-column-footer" },
        [
          el("span", {}, [`Completed: ${completedCount}`], doc),
          el("span", {}, [`Booked today: ${totalCount}`], doc),
        ],
        doc,
      );

      return el(
        "section",
        {
          className: "bay-column",
          dataset: { bayId: bay.id },
          "aria-label": `${bay.name} — ${bay.specialty}`,
        },
        [header, el("div", { className: "bay-column-body" }, bodyGroups, doc), footer],
        doc,
      );
    });

    clearAndAppend(refs.bayBoardContainer, columns);
  }

  function buildQueueActions(apt) {
    const nextStatus = getNextPrimaryStatus(apt.status);
    const primaryLabel = nextStatus ? PRIMARY_ACTION_LABELS[nextStatus] : null;
    const allowed = ALLOWED_TRANSITIONS[apt.status] ?? [];
    const secondary = allowed.filter((s) => s !== nextStatus);
    const actions = [];

    if (nextStatus && primaryLabel) {
      actions.push(
        el(
          "button",
          {
            type: "button",
            className: "btn btn-primary btn-sm",
            dataset: { action: "advance", appointmentId: apt.id, nextStatus },
            "aria-label": `Advance ${apt.customerName} to ${STATUS_LABELS[nextStatus] ?? nextStatus}`,
            onClick: () => handleStatusTransition(apt.id, nextStatus),
          },
          [primaryLabel],
          doc,
        ),
      );
    }

    actions.push(
      el(
        "button",
        {
          type: "button",
          className: "btn btn-subtle btn-sm",
          dataset: { action: "history", appointmentId: apt.id },
          "aria-label": `View history for ${apt.customerName}`,
          onClick: (evt) => openHistoryDialog(apt, evt.currentTarget),
        },
        ["History"],
        doc,
      ),
    );

    actions.push(
      el(
        "button",
        {
          type: "button",
          className: "btn btn-ghost btn-sm",
          dataset: { action: "edit", appointmentId: apt.id },
          "aria-label": `Edit appointment for ${apt.customerName}`,
          onClick: (evt) => openAppointmentDialog({ mode: "edit", appointment: apt, triggerEl: evt.currentTarget }),
        },
        ["Edit"],
        doc,
      ),
    );

    if (secondary.length > 0) {
      const select = el(
        "select",
        {
          className: "select select-compact",
          dataset: { action: "status-select", appointmentId: apt.id },
          "aria-label": `Change status for ${apt.customerName}`,
          onChange: (evt) => {
            const val = evt.currentTarget.value;
            if (val) {
              handleStatusTransition(apt.id, val);
              evt.currentTarget.value = "";
            }
          },
        },
        [
          el("option", { value: "" }, ["Status..."], doc),
          ...secondary.map((st) =>
            el("option", { value: st }, [SECONDARY_STATUS_LABELS[st] ?? STATUS_LABELS[st] ?? st], doc),
          ),
        ],
        doc,
      );
      actions.push(select);
    }

    return actions;
  }

  function clearFilters() {
    view.filters.search = "";
    view.filters.bayId = "all";
    view.filters.status = "all";
    view.filters.serviceId = "all";

    if (refs.queueSearchInput) refs.queueSearchInput.value = "";
    if (refs.filterBaySelect) refs.filterBaySelect.value = "all";
    if (refs.filterStatusSelect) refs.filterStatusSelect.value = "all";
    if (refs.filterServiceSelect) refs.filterServiceSelect.value = "all";

    renderQueueResults({ announceCount: true });
  }

  function renderQueueResults({ announceCount = false } = {}) {
    if (!refs.queueResultsContainer) return;

    const totalForDate = state.appointments.filter((a) => a.date === view.selectedDate).length;
    const filtered = filterQueue(state.appointments, {
      date: view.selectedDate,
      search: view.filters.search,
      bayId: view.filters.bayId,
      status: view.filters.status,
      serviceId: view.filters.serviceId,
    });

    const countText = `Showing ${filtered.length} of ${totalForDate} appointments`;
    if (refs.queueCountEl) {
      refs.queueCountEl.textContent = countText;
    }
    if (refs.clearFiltersBtn) {
      refs.clearFiltersBtn.disabled = !hasActiveFilters();
    }
    if (announceCount) {
      announce(countText);
    }

    if (filtered.length === 0) {
      const filtersActive = hasActiveFilters();
      const emptyBox = el(
        "div",
        { className: "empty-state" },
        [
          svgIcon("calendar", { size: 24 }, doc),
          el(
            "p",
            {},
            [
              filtersActive
                ? `No appointments match the current search or filters for ${view.selectedDate}.`
                : `No appointments are scheduled for ${view.selectedDate}.`,
            ],
            doc,
          ),
          el(
            "div",
            { className: "workspace-actions" },
            [
              filtersActive
                ? el(
                    "button",
                    {
                      type: "button",
                      className: "btn btn-primary btn-sm",
                      dataset: { action: "clear-filters" },
                      onClick: () => clearFilters(),
                    },
                    ["Clear Filters"],
                    doc,
                  )
                : null,
              el(
                "button",
                {
                  type: "button",
                  className: filtersActive ? "btn btn-subtle btn-sm" : "btn btn-primary btn-sm",
                  onClick: (evt) =>
                    openAppointmentDialog({
                      mode: "create",
                      prefill: { date: view.selectedDate },
                      triggerEl: evt.currentTarget,
                    }),
                },
                [svgIcon("plus", { size: 15 }, doc), "New Appointment"],
                doc,
              ),
            ],
            doc,
          ),
        ],
        doc,
      );
      clearAndAppend(refs.queueResultsContainer, emptyBox);
      return;
    }

    // Desktop semantic <table>
    const tableRows = filtered.map((apt) => {
      const bay = getBayById(apt.bayId);
      const service = getServiceById(apt.serviceId);
      return el(
        "tr",
        { dataset: { appointmentId: apt.id } },
        [
          el(
            "td",
            { className: "tabular-nums" },
            [
              el("div", { className: "cell-primary" }, [formatMinutes(apt.startMin)], doc),
              el("div", { className: "cell-secondary" }, [`${apt.durationMin} min`], doc),
            ],
            doc,
          ),
          el("td", {}, [el("span", { className: "bay-pill" }, [bay?.name ?? apt.bayId], doc)], doc),
          el(
            "td",
            {},
            [
              el("div", { className: "cell-primary" }, [apt.customerName], doc),
              el("div", { className: "cell-secondary tabular-nums" }, [apt.customerPhone], doc),
            ],
            doc,
          ),
          el(
            "td",
            {},
            [
              el("div", { className: "cell-primary" }, [formatVehicle(apt)], doc),
              apt.licensePlate ? el("span", { className: "plate-tag" }, [apt.licensePlate], doc) : null,
            ],
            doc,
          ),
          el(
            "td",
            { className: "tabular-nums" },
            [
              el("div", { className: "cell-primary" }, [service?.shortName ?? apt.serviceId], doc),
              el("div", { className: "cell-secondary" }, [formatCurrency(apt.priceUsd)], doc),
            ],
            doc,
          ),
          el("td", {}, [buildStatusBadge(apt.status, doc)], doc),
          el("td", {}, [el("div", { className: "table-actions" }, buildQueueActions(apt), doc)], doc),
        ],
        doc,
      );
    });

    const desktopTableWrap = el(
      "div",
      { className: "queue-table-wrap" },
      [
        el(
          "table",
          { className: "queue-table" },
          [
            el("caption", { className: "sr-only" }, [`Schedule queue for ${view.selectedDate}`], doc),
            el(
              "thead",
              {},
              [
                el(
                  "tr",
                  {},
                  ["Time", "Bay", "Customer", "Vehicle", "Package", "Status", "Actions"].map((label) =>
                    el("th", { scope: "col" }, [label], doc),
                  ),
                  doc,
                ),
              ],
              doc,
            ),
            el("tbody", {}, tableRows, doc),
          ],
          doc,
        ),
      ],
      doc,
    );

    // Mobile cards (.queue-cards)
    const mobileCards = el(
      "div",
      { className: "queue-cards" },
      filtered.map((apt) => {
        const bay = getBayById(apt.bayId);
        const service = getServiceById(apt.serviceId);
        return el(
          "article",
          { className: "queue-card", dataset: { appointmentId: apt.id } },
          [
            el(
              "div",
              { className: "queue-card-header" },
              [
                el("span", { className: "bay-card-time" }, [formatTimeRange(apt.startMin, apt.durationMin)], doc),
                el("span", { className: "bay-pill" }, [bay?.name ?? apt.bayId], doc),
                buildStatusBadge(apt.status, doc),
              ],
              doc,
            ),
            el(
              "div",
              { className: "queue-card-details" },
              [
                el("div", { className: "cell-primary" }, [apt.customerName], doc),
                el("div", { className: "cell-secondary tabular-nums" }, [apt.customerPhone], doc),
                el(
                  "div",
                  { className: "bay-card-vehicle" },
                  [
                    el("span", {}, [formatVehicle(apt)], doc),
                    apt.licensePlate ? el("span", { className: "plate-tag" }, [apt.licensePlate], doc) : null,
                  ],
                  doc,
                ),
                el(
                  "div",
                  { className: "bay-card-service tabular-nums" },
                  [`${service?.name ?? apt.serviceId} · ${formatCurrency(apt.priceUsd)}`],
                  doc,
                ),
                apt.notes ? el("div", { className: "cell-secondary" }, [apt.notes], doc) : null,
              ],
              doc,
            ),
            el("div", { className: "queue-card-actions" }, buildQueueActions(apt), doc),
          ],
          doc,
        );
      }),
      doc,
    );

    clearAndAppend(refs.queueResultsContainer, desktopTableWrap, mobileCards);
  }

  function setSelectedDate(nextDate) {
    if (!isIsoDate(nextDate)) return;
    if (nextDate === view.selectedDate) return;
    view.selectedDate = nextDate;
    view.floorNotice = null;
    if (refs.queueDateInput) refs.queueDateInput.value = view.selectedDate;
    if (refs.floorDateSubtitle) {
      refs.floorDateSubtitle.textContent = `${view.selectedDate} · 3 service bays · ${shopHours.openLabel}–${shopHours.closeLabel}`;
    }
    refreshFloorView();
    announce(`Viewing schedule for ${view.selectedDate}`);
  }

  function refreshFloorView() {
    renderStorageBanner();
    renderFloorNotice();
    renderKpiStrip();
    renderBayBoard();
    renderQueueResults();
  }

  function buildFloorSection() {
    refs.storageBannerSlot = el("div", { id: "storage-banner-slot" }, [], doc);
    refs.floorDateSubtitle = el(
      "p",
      { className: "workspace-subtitle tabular-nums" },
      [`${view.selectedDate} · 3 service bays · ${shopHours.openLabel}–${shopHours.closeLabel}`],
      doc,
    );

    const header = el(
      "div",
      { className: "workspace-header" },
      [
        el(
          "div",
          { className: "workspace-title-group" },
          [el("h1", {}, ["Live Floor & Queue"], doc), refs.floorDateSubtitle],
          doc,
        ),
        el(
          "div",
          { className: "workspace-actions" },
          [
            el(
              "button",
              {
                type: "button",
                id: "new-appointment-btn",
                className: "btn btn-primary",
                "aria-label": "New Appointment (Shortcut N)",
                onClick: (evt) => openAppointmentDialog({ mode: "create", triggerEl: evt.currentTarget }),
              },
              [svgIcon("plus", { size: 16 }, doc), "New Appointment", el("span", { className: "kbd-hint", "aria-hidden": "true" }, ["N"], doc)],
              doc,
            ),
          ],
          doc,
        ),
      ],
      doc,
    );

    refs.kpiContainer = el("section", { className: "kpi-strip", "aria-label": "Daily shop metrics" }, [], doc);
    refs.floorNoticeSlot = el("div", { id: "floor-notice-slot" }, [], doc);

    const boardHeading = el(
      "div",
      { className: "section-heading-row" },
      [
        el("h2", {}, ["3-Bay Live Board"], doc),
        el("span", { className: "section-meta" }, ["1-click stage progression · Single vehicle active per bay"], doc),
      ],
      doc,
    );
    refs.bayBoardContainer = el("section", { className: "bay-board", "aria-label": "3-Bay Live Board" }, [], doc);

    // Schedule Queue controls
    refs.queueDateInput = el(
      "input",
      {
        type: "date",
        id: "queue-date-input",
        className: "input date-input",
        value: view.selectedDate,
        "aria-label": "Schedule date",
        onChange: (evt) => {
          if (evt.currentTarget.value) {
            setSelectedDate(evt.currentTarget.value);
          }
        },
      },
      [],
      doc,
    );

    const dateSwitcher = el(
      "div",
      { className: "date-switcher", role: "group", "aria-label": "Schedule date navigation" },
      [
        el(
          "button",
          {
            type: "button",
            id: "date-prev-btn",
            className: "btn btn-sm",
            "aria-label": "Previous day",
            onClick: () => setSelectedDate(shiftIsoDate(view.selectedDate, -1)),
          },
          [svgIcon("chevron-left", { size: 15 }, doc), "Prev"],
          doc,
        ),
        el(
          "button",
          {
            type: "button",
            id: "date-today-btn",
            className: "btn btn-subtle btn-sm",
            onClick: () => setSelectedDate(todayDate),
          },
          ["Today"],
          doc,
        ),
        el(
          "button",
          {
            type: "button",
            id: "date-next-btn",
            className: "btn btn-sm",
            "aria-label": "Next day",
            onClick: () => setSelectedDate(shiftIsoDate(view.selectedDate, 1)),
          },
          ["Next", svgIcon("chevron-right", { size: 15 }, doc)],
          doc,
        ),
        refs.queueDateInput,
      ],
      doc,
    );

    refs.queueSearchInput = el(
      "input",
      {
        type: "search",
        id: "queue-search",
        className: "input",
        value: view.filters.search,
        placeholder: "Search customer, phone, vehicle, or plate... (/)",
        "aria-label": "Search schedule queue",
        onInput: (evt) => {
          view.filters.search = evt.currentTarget.value;
          renderQueueResults({ announceCount: true });
        },
      },
      [],
      doc,
    );

    refs.filterBaySelect = el(
      "select",
      {
        id: "filter-bay",
        className: "select",
        "aria-label": "Filter by bay",
        onChange: (evt) => {
          view.filters.bayId = evt.currentTarget.value;
          renderQueueResults({ announceCount: true });
        },
      },
      [
        el("option", { value: "all" }, ["All Bays"], doc),
        ...getBays().map((b) => el("option", { value: b.id, selected: view.filters.bayId === b.id }, [b.name], doc)),
      ],
      doc,
    );
    refs.filterBaySelect.value = view.filters.bayId;

    refs.filterStatusSelect = el(
      "select",
      {
        id: "filter-status",
        className: "select",
        "aria-label": "Filter by status",
        onChange: (evt) => {
          view.filters.status = evt.currentTarget.value;
          renderQueueResults({ announceCount: true });
        },
      },
      [
        el("option", { value: "all" }, ["All Statuses"], doc),
        ...ALL_STATUSES.map((st) =>
          el("option", { value: st, selected: view.filters.status === st }, [STATUS_LABELS[st] ?? st], doc),
        ),
      ],
      doc,
    );
    refs.filterStatusSelect.value = view.filters.status;

    refs.filterServiceSelect = el(
      "select",
      {
        id: "filter-service",
        className: "select",
        "aria-label": "Filter by service package",
        onChange: (evt) => {
          view.filters.serviceId = evt.currentTarget.value;
          renderQueueResults({ announceCount: true });
        },
      },
      [
        el("option", { value: "all" }, ["All Packages"], doc),
        ...getServices().map((svc) =>
          el("option", { value: svc.id, selected: view.filters.serviceId === svc.id }, [svc.shortName], doc),
        ),
      ],
      doc,
    );
    refs.filterServiceSelect.value = view.filters.serviceId;

    refs.clearFiltersBtn = el(
      "button",
      {
        type: "button",
        id: "clear-filters-btn",
        className: "btn btn-subtle",
        disabled: !hasActiveFilters(),
        onClick: () => clearFilters(),
      },
      ["Clear Filters"],
      doc,
    );

    const filterRow = el(
      "div",
      { className: "filter-row" },
      [
        el(
          "div",
          { className: "field" },
          [el("label", { className: "field-label", htmlFor: "queue-search" }, ["Search Queue"], doc), refs.queueSearchInput],
          doc,
        ),
        el(
          "div",
          { className: "field" },
          [el("label", { className: "field-label", htmlFor: "filter-bay" }, ["Bay"], doc), refs.filterBaySelect],
          doc,
        ),
        el(
          "div",
          { className: "field" },
          [el("label", { className: "field-label", htmlFor: "filter-status" }, ["Status"], doc), refs.filterStatusSelect],
          doc,
        ),
        el(
          "div",
          { className: "field" },
          [el("label", { className: "field-label", htmlFor: "filter-service" }, ["Package"], doc), refs.filterServiceSelect],
          doc,
        ),
        refs.clearFiltersBtn,
      ],
      doc,
    );

    refs.queueCountEl = el("span", { id: "queue-count", className: "tabular-nums" }, [], doc);
    refs.queueResultsContainer = el("div", { id: "queue-results" }, [], doc);

    const queueSection = el(
      "section",
      { className: "queue-section", "aria-label": "Schedule Queue" },
      [
        el("div", { className: "section-heading-row" }, [el("h2", {}, ["Schedule Queue"], doc), dateSwitcher], doc),
        el("div", { className: "queue-controls" }, [filterRow], doc),
        el(
          "div",
          { className: "queue-meta-bar" },
          [
            refs.queueCountEl,
            el("span", {}, ["Shortcuts: N = New Booking · / = Search"], doc),
          ],
          doc,
        ),
        refs.queueResultsContainer,
      ],
      doc,
    );

    clearAndAppend(
      refs.main,
      refs.storageBannerSlot,
      header,
      refs.kpiContainer,
      refs.floorNoticeSlot,
      boardHeading,
      refs.bayBoardContainer,
      queueSection,
    );

    refreshFloorView();
  }

  function buildCatalogSection() {
    refs.storageBannerSlot = el("div", { id: "storage-banner-slot" }, [], doc);

    const header = el(
      "div",
      { className: "workspace-header" },
      [
        el(
          "div",
          { className: "workspace-title-group" },
          [
            el("h1", {}, ["Bays & Service Packages"], doc),
            el(
              "p",
              { className: "workspace-subtitle tabular-nums" },
              [`Fixed catalog · ${shopHours.openLabel}–${shopHours.closeLabel} · ${shopHours.incrementMin}-minute start slots`],
              doc,
            ),
          ],
          doc,
        ),
        el(
          "div",
          { className: "workspace-actions" },
          [
            el(
              "button",
              {
                type: "button",
                id: "new-appointment-btn",
                className: "btn btn-primary",
                onClick: (evt) => openAppointmentDialog({ mode: "create", triggerEl: evt.currentTarget }),
              },
              [svgIcon("plus", { size: 16 }, doc), "New Appointment"],
              doc,
            ),
          ],
          doc,
        ),
      ],
      doc,
    );

    const baysGrid = el(
      "div",
      { className: "catalog-grid" },
      getBays().map((bay) =>
        el(
          "article",
          { className: "surface-card" },
          [
            el("h3", {}, [bay.name], doc),
            el("p", { className: "cell-secondary" }, [`Specialty: ${bay.specialty}`], doc),
            el("p", { className: "cell-secondary" }, [`Lead Technician: ${bay.technician}`], doc),
            el(
              "div",
              { className: "workspace-actions" },
              [
                el(
                  "button",
                  {
                    type: "button",
                    className: "btn btn-subtle btn-sm",
                    onClick: (evt) =>
                      openAppointmentDialog({
                        mode: "create",
                        prefill: { date: view.selectedDate, bayId: bay.id },
                        triggerEl: evt.currentTarget,
                      }),
                  },
                  [`Book in ${bay.name}`],
                  doc,
                ),
              ],
              doc,
            ),
          ],
          doc,
        ),
      ),
      doc,
    );

    const servicesGrid = el(
      "div",
      { className: "catalog-grid" },
      getServices().map((svc) =>
        el(
          "article",
          { className: "surface-card" },
          [
            el("h3", {}, [svc.name], doc),
            el(
              "div",
              { className: "package-meta-row" },
              [
                el("span", { className: "price-chip" }, [formatCurrency(svc.priceUsd)], doc),
                el("span", { className: "duration-chip" }, [`${svc.durationMin} min`], doc),
              ],
              doc,
            ),
            el("p", { className: "cell-secondary" }, [svc.description], doc),
            el(
              "div",
              { className: "workspace-actions" },
              [
                el(
                  "button",
                  {
                    type: "button",
                    className: "btn btn-subtle btn-sm",
                    onClick: (evt) =>
                      openAppointmentDialog({
                        mode: "create",
                        prefill: { date: view.selectedDate, serviceId: svc.id },
                        triggerEl: evt.currentTarget,
                      }),
                  },
                  [`Book ${svc.shortName}`],
                  doc,
                ),
              ],
              doc,
            ),
          ],
          doc,
        ),
      ),
      doc,
    );

    clearAndAppend(
      refs.main,
      refs.storageBannerSlot,
      header,
      el("div", { className: "section-heading-row" }, [el("h2", {}, ["Service Bays (3)"], doc)], doc),
      baysGrid,
      el("div", { className: "section-heading-row" }, [el("h2", {}, ["Oil Change & Maintenance Packages (5)"], doc)], doc),
      servicesGrid,
    );

    renderStorageBanner();
  }

  function renderDataNotice() {
    if (!refs.dataNoticeSlot) return;
    if (!view.dataNotice) {
      clearAndAppend(refs.dataNoticeSlot);
      return;
    }

    const kind = view.dataNotice.kind || "info";
    const iconName = kind === "error" ? "x-circle" : kind === "success" ? "check-circle" : "info";
    const banner = el(
      "div",
      {
        id: "data-notice",
        className: `notice-banner notice-${kind}`,
        role: kind === "error" ? "alert" : "status",
      },
      [
        el(
          "div",
          { className: "notice-banner-content" },
          [svgIcon(iconName, { size: 18 }, doc), el("span", {}, [view.dataNotice.text], doc)],
          doc,
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-ghost btn-sm",
            "aria-label": "Dismiss backup message",
            onClick: () => {
              view.dataNotice = null;
              renderDataNotice();
            },
          },
          ["Dismiss"],
          doc,
        ),
      ],
      doc,
    );
    clearAndAppend(refs.dataNoticeSlot, banner);
  }

  function exportBackup() {
    const content = exportStateJson(state);
    const filename = `quickbay-backup-${todayDate}.json`;
    let objectUrl = null;

    const BlobCtor = opts.Blob ?? globalThis.Blob;
    const createUrl = opts.createObjectURL ?? globalThis.URL?.createObjectURL?.bind(globalThis.URL);
    const revokeUrl = opts.revokeObjectURL ?? globalThis.URL?.revokeObjectURL?.bind(globalThis.URL);

    if (typeof BlobCtor === "function" && typeof createUrl === "function") {
      const blob = new BlobCtor([content], { type: "application/json" });
      objectUrl = createUrl(blob);
      const anchor = doc.createElement("a");
      anchor.setAttribute("href", objectUrl);
      anchor.setAttribute("download", filename);
      anchor.setAttribute("class", "sr-only");
      anchor.textContent = filename;
      doc.body.appendChild(anchor);
      anchor.click?.();
      anchor.parentNode?.removeChild?.(anchor);
      if (typeof revokeUrl === "function") {
        if (typeof globalThis.setTimeout === "function") {
          globalThis.setTimeout(() => revokeUrl(objectUrl), 0);
        } else {
          revokeUrl(objectUrl);
        }
      }
    }

    if (typeof opts.onDownload === "function") {
      opts.onDownload({ filename, content, url: objectUrl });
    }

    const msg = `Exported ${state.appointments.length} appointments to ${filename}.`;
    view.dataNotice = { kind: "success", text: msg };
    renderDataNotice();
    announce(msg);
    return { filename, content };
  }

  function importBackupText(rawText) {
    const res = importStateJson(rawText, storageOpts);
    if (!res.ok) {
      const errMsg = res.error || "Import failed: invalid backup JSON.";
      view.dataNotice = { kind: "error", text: errMsg };
      renderDataNotice();
      announce(errMsg);
      return res;
    }

    state = res.state;
    if (res.health === "memory-only") {
      storageHealth = res.health;
      storageNotice = res.notice;
      storageNoticeDismissed = false;
    }

    const warnNote =
      res.warnings && res.warnings.length > 0
        ? ` (${res.warnings.length} field normalization note${res.warnings.length === 1 ? "" : "s"})`
        : "";
    const msg = `Imported ${state.appointments.length} appointments successfully${warnNote}.`;
    view.dataNotice = { kind: "success", text: msg };
    refreshActiveSection();
    announce(msg);
    return res;
  }

  function handleImportFile(file) {
    if (!file) return;
    if (typeof file.text === "function") {
      file.text().then(
        (txt) => importBackupText(txt),
        () => {
          const msg = "Could not read the selected backup file.";
          view.dataNotice = { kind: "error", text: msg };
          renderDataNotice();
          announce(msg);
        },
      );
      return;
    }

    if (typeof globalThis.FileReader === "function") {
      const reader = new globalThis.FileReader();
      reader.addEventListener("load", () => {
        importBackupText(String(reader.result ?? ""));
      });
      reader.addEventListener("error", () => {
        const msg = "Could not read the selected backup file.";
        view.dataNotice = { kind: "error", text: msg };
        renderDataNotice();
        announce(msg);
      });
      reader.readAsText(file);
    }
  }

  function buildDataSection() {
    refs.storageBannerSlot = el("div", { id: "storage-banner-slot" }, [], doc);
    refs.dataNoticeSlot = el("div", { id: "data-notice-slot" }, [], doc);
    refs.dataCountMeta = el(
      "p",
      { className: "cell-secondary tabular-nums" },
      [`Current local schedule: ${state.appointments.length} appointments · Storage status: ${storageHealth}`],
      doc,
    );

    const header = el(
      "div",
      { className: "workspace-header" },
      [
        el(
          "div",
          { className: "workspace-title-group" },
          [
            el("h1", {}, ["Data & Backup"], doc),
            el(
              "p",
              { className: "workspace-subtitle" },
              ["Export or restore local shop schedules safely. Invalid imports never overwrite your current schedule."],
              doc,
            ),
          ],
          doc,
        ),
      ],
      doc,
    );

    const exportCard = el(
      "article",
      { className: "surface-card" },
      [
        el("h2", {}, ["Export Backup JSON"], doc),
        refs.dataCountMeta,
        el(
          "p",
          { className: "cell-secondary" },
          [`Downloads a portable quickbay-backup-${todayDate}.json snapshot of all appointments.`],
          doc,
        ),
        el(
          "div",
          { className: "workspace-actions" },
          [
            el(
              "button",
              {
                type: "button",
                id: "export-backup-btn",
                className: "btn btn-primary",
                onClick: () => exportBackup(),
              },
              [svgIcon("download", { size: 16 }, doc), "Export Backup JSON"],
              doc,
            ),
          ],
          doc,
        ),
      ],
      doc,
    );

    const fileInput = el(
      "input",
      {
        type: "file",
        id: "import-backup-input",
        className: "input",
        accept: ".json,application/json",
        "aria-label": "Choose JSON backup file to import",
        onChange: (evt) => {
          const file = evt.currentTarget.files?.[0];
          if (file) {
            handleImportFile(file);
            evt.currentTarget.value = "";
          }
        },
      },
      [],
      doc,
    );

    const importCard = el(
      "article",
      { className: "surface-card" },
      [
        el("h2", {}, ["Import Backup JSON"], doc),
        el(
          "p",
          { className: "cell-secondary" },
          ["Validates schema version, 64 KB size limit, 250-record cap, and zero bay overlaps before replacing data."],
          doc,
        ),
        el(
          "div",
          { className: "field" },
          [
            el("label", { className: "field-label", htmlFor: "import-backup-input" }, ["Select Backup File (.json)"], doc),
            fileInput,
          ],
          doc,
        ),
      ],
      doc,
    );

    const resetCard = el(
      "article",
      { className: "surface-card surface-card-danger" },
      [
        el("h2", {}, ["Reset to Sample Shop Day"], doc),
        el(
          "p",
          { className: "cell-secondary" },
          ["Replaces current appointments with the deterministic 18-appointment sample shop day anchored to today."],
          doc,
        ),
        el(
          "div",
          { className: "workspace-actions" },
          [
            el(
              "button",
              {
                type: "button",
                id: "open-reset-dialog-btn",
                className: "btn btn-danger-outline",
                onClick: (evt) => openResetDialog(evt.currentTarget),
              },
              [svgIcon("rotate-ccw", { size: 16 }, doc), "Reset to Sample Shop Day"],
              doc,
            ),
          ],
          doc,
        ),
      ],
      doc,
    );

    clearAndAppend(
      refs.main,
      refs.storageBannerSlot,
      header,
      refs.dataNoticeSlot,
      el("div", { className: "data-grid" }, [exportCard, importCard, resetCard], doc),
    );

    renderStorageBanner();
    renderDataNotice();
  }

  function renderMainSection() {
    if (view.activeSection === "floor") {
      buildFloorSection();
    } else if (view.activeSection === "catalog") {
      buildCatalogSection();
    } else {
      buildDataSection();
    }
  }

  function refreshActiveSection() {
    if (view.activeSection === "floor") {
      refreshFloorView();
    } else if (view.activeSection === "data") {
      renderStorageBanner();
      renderDataNotice();
      if (refs.dataCountMeta) {
        refs.dataCountMeta.textContent = `Current local schedule: ${state.appointments.length} appointments · Storage status: ${storageHealth}`;
      }
    } else {
      renderStorageBanner();
    }
  }

  // ============================================================================
  // New / Edit Appointment Native <dialog>
  // ============================================================================

  function openAppointmentDialog({ mode = "create", appointment = null, prefill = null, triggerEl = null } = {}) {
    recordTrigger(triggerEl);

    const isEdit = mode === "edit" && Boolean(appointment);
    view.editingAppointmentId = isEdit ? appointment.id : null;

    const services = getServices();
    const bays = getBays();
    const defaultServiceId = prefill?.serviceId ?? (isEdit ? appointment.serviceId : services[0].id);
    const defaultDate = prefill?.date ?? (isEdit ? appointment.date : view.selectedDate);

    let initialBayId = prefill?.bayId ?? (isEdit ? appointment.bayId : null);
    let initialStartMin = prefill?.startMin ?? (isEdit ? appointment.startMin : null);

    if (!isEdit && (!initialBayId || initialStartMin === null || initialStartMin === undefined)) {
      const openSlot = findNextOpenSlot(state.appointments, {
        date: defaultDate,
        bayId: initialBayId,
        serviceId: defaultServiceId,
        preferredStartMin: shopHours.openMin,
      });
      if (!initialBayId) initialBayId = openSlot?.bayId ?? bays[0].id;
      if (initialStartMin === null || initialStartMin === undefined) {
        initialStartMin = openSlot?.startMin ?? shopHours.openMin;
      }
    }

    const initialDraft = isEdit
      ? { ...appointment }
      : {
          date: defaultDate,
          bayId: initialBayId,
          serviceId: defaultServiceId,
          startMin: initialStartMin,
          status: prefill?.status ?? "scheduled",
          customerName: prefill?.customerName ?? "",
          customerPhone: prefill?.customerPhone ?? "",
          vehicleYear: prefill?.vehicleYear ?? "",
          vehicleMake: prefill?.vehicleMake ?? "",
          vehicleModel: prefill?.vehicleModel ?? "",
          licensePlate: prefill?.licensePlate ?? "",
          notes: prefill?.notes ?? "",
        };

    const errorSlots = {};
    const fieldInputs = {};

    function makeField(key, labelText, controlEl, { fullWidth = false, extraLabelNode = null } = {}) {
      const errEl = el("span", { id: `err-${key}`, className: "field-error", hidden: true }, [], doc);
      errorSlots[key] = errEl;
      fieldInputs[key] = controlEl;
      return el(
        "div",
        { className: fullWidth ? "field form-grid-full" : "field" },
        [
          el("label", { className: "field-label", htmlFor: controlEl.id }, [labelText, extraLabelNode], doc),
          controlEl,
          errEl,
        ],
        doc,
      );
    }

    const dateInput = el(
      "input",
      { type: "date", id: "apt-date", className: "input", value: initialDraft.date, required: true },
      [],
      doc,
    );
    const baySelect = el(
      "select",
      { id: "apt-bay", className: "select", required: true },
      bays.map((b) => el("option", { value: b.id, selected: b.id === initialDraft.bayId }, [`${b.name} — ${b.specialty}`], doc)),
      doc,
    );
    baySelect.value = initialDraft.bayId;

    const serviceSelect = el(
      "select",
      { id: "apt-service", className: "select", required: true },
      services.map((s) =>
        el(
          "option",
          { value: s.id, selected: s.id === initialDraft.serviceId },
          [`${s.name} (${s.durationMin} min · ${formatCurrency(s.priceUsd)})`],
          doc,
        ),
      ),
      doc,
    );
    serviceSelect.value = initialDraft.serviceId;

    const startSelect = el("select", { id: "apt-start", className: "select", required: true }, [], doc);

    const allowedStatuses = isEdit
      ? [appointment.status, ...(ALLOWED_TRANSITIONS[appointment.status] ?? [])]
      : [...NEW_BOOKING_STATUSES];
    const statusSelect = el(
      "select",
      { id: "apt-status", className: "select", disabled: isEdit && allowedStatuses.length === 1 },
      allowedStatuses.map((st) =>
        el("option", { value: st, selected: st === initialDraft.status }, [STATUS_LABELS[st] ?? st], doc),
      ),
      doc,
    );
    statusSelect.value = initialDraft.status;

    const nameInput = el(
      "input",
      {
        type: "text",
        id: "apt-customer-name",
        className: "input",
        maxlength: "80",
        required: true,
        value: initialDraft.customerName,
      },
      [],
      doc,
    );
    const phoneInput = el(
      "input",
      {
        type: "tel",
        id: "apt-customer-phone",
        className: "input",
        maxlength: "20",
        required: true,
        placeholder: "(555) 201-4418",
        value: initialDraft.customerPhone,
      },
      [],
      doc,
    );
    const yearInput = el(
      "input",
      {
        type: "number",
        id: "apt-vehicle-year",
        className: "input",
        min: "1950",
        max: "2035",
        required: true,
        value: initialDraft.vehicleYear === "" ? "" : String(initialDraft.vehicleYear),
      },
      [],
      doc,
    );
    const makeInput = el(
      "input",
      {
        type: "text",
        id: "apt-vehicle-make",
        className: "input",
        maxlength: "40",
        required: true,
        value: initialDraft.vehicleMake,
      },
      [],
      doc,
    );
    const modelInput = el(
      "input",
      {
        type: "text",
        id: "apt-vehicle-model",
        className: "input",
        maxlength: "40",
        required: true,
        value: initialDraft.vehicleModel,
      },
      [],
      doc,
    );
    const plateInput = el(
      "input",
      {
        type: "text",
        id: "apt-license-plate",
        className: "input",
        maxlength: "16",
        value: initialDraft.licensePlate,
      },
      [],
      doc,
    );

    const notesCountEl = el(
      "span",
      { id: "apt-notes-count", className: "field-hint tabular-nums" },
      [`${String(initialDraft.notes || "").length} / ${MAX_NOTES_LENGTH}`],
      doc,
    );
    const notesInput = el(
      "textarea",
      {
        id: "apt-notes",
        className: "textarea",
        maxlength: String(MAX_NOTES_LENGTH),
        value: initialDraft.notes,
        onInput: (evt) => {
          notesCountEl.textContent = `${evt.currentTarget.value.length} / ${MAX_NOTES_LENGTH}`;
        },
      },
      [],
      doc,
    );
    notesInput.value = initialDraft.notes;

    const conflictBanner = el(
      "div",
      { id: "apt-conflict-banner", className: "conflict-banner", role: "alert", hidden: true },
      [],
      doc,
    );

    const submitBtn = el(
      "button",
      { type: "submit", id: "apt-submit-btn", className: "btn btn-primary" },
      [isEdit ? "Save Changes" : "Book Appointment"],
      doc,
    );

    const cancelBtn = el(
      "button",
      {
        type: "button",
        id: "apt-cancel-btn",
        className: "btn",
        onClick: () => refs.appointmentDialog.close(),
      },
      ["Cancel"],
      doc,
    );

    function populateStartTimes(serviceId, preferredStart) {
      const svc = getServiceById(serviceId) ?? services[0];
      const validStarts = getValidStartTimes(svc.durationMin);
      const preferred = Number(preferredStart);
      let chosen = validStarts[0] ?? shopHours.openMin;
      if (validStarts.includes(preferred)) {
        chosen = preferred;
      } else if (Number.isFinite(preferred) && validStarts.length > 0) {
        chosen = validStarts[validStarts.length - 1];
      }

      clearAndAppend(
        startSelect,
        validStarts.map((min) =>
          el("option", { value: String(min), selected: min === chosen }, [formatMinutes(min)], doc),
        ),
      );
      startSelect.value = String(chosen);
    }

    function clearFieldErrors() {
      for (const [key, errEl] of Object.entries(errorSlots)) {
        errEl.hidden = true;
        errEl.textContent = "";
        fieldInputs[key]?.removeAttribute("aria-invalid");
      }
    }

    function showFieldErrors(fieldErrors) {
      clearFieldErrors();
      if (!fieldErrors) return;
      for (const [key, msg] of Object.entries(fieldErrors)) {
        if (errorSlots[key]) {
          errorSlots[key].textContent = msg;
          errorSlots[key].hidden = false;
          fieldInputs[key]?.setAttribute("aria-invalid", "true");
        }
      }
    }

    function evaluateFormConflict({ shouldAnnounce = true } = {}) {
      const candidate = {
        id: view.editingAppointmentId ?? undefined,
        date: dateInput.value,
        bayId: baySelect.value,
        serviceId: serviceSelect.value,
        startMin: Number(startSelect.value),
        status: statusSelect.value,
      };

      const conflict = detectBayConflict(state.appointments, candidate, {
        excludeId: view.editingAppointmentId,
      });

      if (!conflict.hasConflict) {
        conflictBanner.hidden = true;
        clearAndAppend(conflictBanner);
        submitBtn.disabled = false;
        return conflict;
      }

      const nextSlot = findNextOpenSlot(state.appointments, {
        date: candidate.date,
        bayId: candidate.bayId,
        serviceId: candidate.serviceId,
        preferredStartMin: candidate.startMin,
        excludeId: view.editingAppointmentId,
        status: candidate.status,
      });

      const nextBay = nextSlot ? getBayById(nextSlot.bayId) : null;
      const bannerChildren = [
        el(
          "div",
          { className: "notice-banner-content" },
          [svgIcon("alert-triangle", { size: 17 }, doc), el("strong", {}, [conflict.message], doc)],
          doc,
        ),
      ];

      if (nextSlot) {
        const slotDesc = `${nextBay?.name ?? nextSlot.bayId} at ${formatMinutes(nextSlot.startMin)}`;
        bannerChildren.push(
          el(
            "div",
            { className: "conflict-banner-actions" },
            [
              el("span", {}, [`Next open slot: ${slotDesc}`], doc),
              el(
                "button",
                {
                  type: "button",
                  id: "use-next-slot-btn",
                  className: "btn btn-primary btn-sm",
                  onClick: () => {
                    dateInput.value = nextSlot.date;
                    baySelect.value = nextSlot.bayId;
                    populateStartTimes(serviceSelect.value, nextSlot.startMin);
                    evaluateFormConflict({ shouldAnnounce: false });
                    announce(`Applied next open slot: ${slotDesc}.`);
                  },
                },
                ["Use Next Open Slot"],
                doc,
              ),
            ],
            doc,
          ),
        );
      } else {
        bannerChildren.push(
          el("span", { className: "field-hint" }, ["No open slots remain on this date for the selected package."], doc),
        );
      }

      clearAndAppend(conflictBanner, bannerChildren);
      conflictBanner.hidden = false;
      submitBtn.disabled = true;
      if (shouldAnnounce) {
        announce(conflict.message);
      }
      return conflict;
    }

    serviceSelect.addEventListener("change", () => {
      populateStartTimes(serviceSelect.value, startSelect.value);
      evaluateFormConflict();
    });
    dateInput.addEventListener("change", () => evaluateFormConflict());
    baySelect.addEventListener("change", () => evaluateFormConflict());
    startSelect.addEventListener("change", () => evaluateFormConflict());
    statusSelect.addEventListener("change", () => evaluateFormConflict());

    populateStartTimes(initialDraft.serviceId, initialDraft.startMin);

    const form = el(
      "form",
      {
        id: "appointment-form",
        novalidate: true,
        onSubmit: (evt) => {
          evt.preventDefault();
          const conflict = evaluateFormConflict({ shouldAnnounce: true });
          if (conflict.hasConflict) return;

          const draft = {
            id: view.editingAppointmentId ?? undefined,
            date: dateInput.value,
            bayId: baySelect.value,
            serviceId: serviceSelect.value,
            startMin: Number(startSelect.value),
            status: statusSelect.value,
            customerName: nameInput.value,
            customerPhone: phoneInput.value,
            vehicleYear: yearInput.value,
            vehicleMake: makeInput.value,
            vehicleModel: modelInput.value,
            licensePlate: plateInput.value,
            notes: notesInput.value,
          };

          const result = upsertAppointment(state.appointments, draft, nowIso());
          if (!result.ok) {
            if (result.fieldErrors) {
              showFieldErrors(result.fieldErrors);
            }
            if (result.conflict) {
              evaluateFormConflict({ shouldAnnounce: true });
            }
            announce(result.error || "Please correct the highlighted appointment fields.");
            return;
          }

          const saved = saveAppointments(state, result.appointments, storageOpts);
          state = saved.state;
          if (!saved.ok) {
            storageHealth = saved.health;
            storageNotice = saved.notice;
            storageNoticeDismissed = false;
          }

          view.selectedDate = result.appointment.date;
          if (refs.queueDateInput) refs.queueDateInput.value = view.selectedDate;
          if (refs.floorDateSubtitle) {
            refs.floorDateSubtitle.textContent = `${view.selectedDate} · 3 service bays · ${shopHours.openLabel}–${shopHours.closeLabel}`;
          }
          view.floorNotice = null;
          refs.appointmentDialog.close();
          refreshActiveSection();
          const bayName = getBayById(result.appointment.bayId)?.name ?? result.appointment.bayId;
          announce(
            `Saved appointment for ${result.appointment.customerName} in ${bayName} at ${formatMinutes(result.appointment.startMin)}.`,
          );
        },
      },
      [
        el(
          "div",
          { className: "dialog-body" },
          [
            conflictBanner,
            el(
              "div",
              { className: "form-grid" },
              [
                makeField("date", "Date", dateInput),
                makeField("bayId", "Service Bay", baySelect),
                makeField("serviceId", "Service Package", serviceSelect, { fullWidth: true }),
                makeField("startMin", "Start Time", startSelect),
                makeField("status", "Status", statusSelect),
                makeField("customerName", "Customer Name", nameInput),
                makeField("customerPhone", "Phone", phoneInput),
                makeField("vehicleYear", "Vehicle Year", yearInput),
                makeField("vehicleMake", "Make", makeInput),
                makeField("vehicleModel", "Model", modelInput),
                makeField("licensePlate", "License Plate", plateInput),
                makeField("notes", "Service Notes", notesInput, { fullWidth: true, extraLabelNode: notesCountEl }),
              ],
              doc,
            ),
          ],
          doc,
        ),
        el("div", { className: "dialog-footer" }, [cancelBtn, submitBtn], doc),
      ],
      doc,
    );

    const dialogHeader = el(
      "div",
      { className: "dialog-header" },
      [
        el("h2", { id: "appointment-dialog-title" }, [isEdit ? "Edit Appointment" : "New Appointment"], doc),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-ghost btn-icon",
            "aria-label": "Close appointment dialog",
            onClick: () => refs.appointmentDialog.close(),
          },
          [svgIcon("x", { size: 18 }, doc)],
          doc,
        ),
      ],
      doc,
    );

    clearAndAppend(refs.appointmentDialog, dialogHeader, form);
    evaluateFormConflict({ shouldAnnounce: false });
    refs.appointmentDialog.showModal();
  }

  // ============================================================================
  // Customer & Vehicle History Slide-Over <dialog>
  // ============================================================================

  function openHistoryDialog(target, triggerEl = null) {
    recordTrigger(triggerEl);
    view.historyTarget = target;
    const history = getCustomerVehicleHistory(state.appointments, target);
    const safeTel = sanitizeTelHref(history.customerPhone);

    const phoneNode = safeTel
      ? el(
          "a",
          { href: safeTel, className: "btn btn-subtle btn-sm" },
          [svgIcon("phone", { size: 15 }, doc), history.customerPhone],
          doc,
        )
      : el("span", { className: "cell-secondary" }, [history.customerPhone || "No phone on file"], doc);

    const vehicleBadges = el(
      "div",
      { className: "workspace-actions" },
      [
        ...history.vehicles.map((v) => el("span", { className: "bay-pill" }, [svgIcon("car", { size: 14 }, doc), v], doc)),
        ...history.plates.map((p) => el("span", { className: "plate-tag" }, [p], doc)),
      ],
      doc,
    );

    const metrics = el(
      "div",
      { className: "history-metrics" },
      [
        el(
          "div",
          { className: "history-metric" },
          [
            el("span", { className: "history-metric-label" }, ["Total Visits"], doc),
            el("span", { className: "history-metric-value" }, [String(history.visitCount)], doc),
          ],
          doc,
        ),
        el(
          "div",
          { className: "history-metric" },
          [
            el("span", { className: "history-metric-label" }, ["Completed"], doc),
            el("span", { className: "history-metric-value" }, [String(history.completedCount)], doc),
          ],
          doc,
        ),
        el(
          "div",
          { className: "history-metric" },
          [
            el("span", { className: "history-metric-label" }, ["Lifetime Spend"], doc),
            el("span", { className: "history-metric-value" }, [formatCurrency(history.totalSpendUsd)], doc),
          ],
          doc,
        ),
      ],
      doc,
    );

    const timeline =
      history.appointments.length > 0
        ? el(
            "ul",
            { className: "history-timeline" },
            history.appointments.map((apt) => {
              const svc = getServiceById(apt.serviceId);
              const bay = getBayById(apt.bayId);
              return el(
                "li",
                { className: "history-visit-card" },
                [
                  el(
                    "div",
                    { className: "bay-card-top" },
                    [
                      el("span", { className: "bay-card-time" }, [`${apt.date} · ${formatMinutes(apt.startMin)}`], doc),
                      buildStatusBadge(apt.status, doc),
                    ],
                    doc,
                  ),
                  el(
                    "div",
                    { className: "bay-card-service tabular-nums" },
                    [`${svc?.name ?? apt.serviceId} · ${bay?.name ?? apt.bayId} · ${formatCurrency(apt.priceUsd)}`],
                    doc,
                  ),
                  el("div", { className: "cell-secondary" }, [formatVehicle(apt)], doc),
                  apt.notes ? el("p", { className: "cell-secondary" }, [apt.notes], doc) : null,
                ],
                doc,
              );
            }),
            doc,
          )
        : el("div", { className: "bay-empty" }, ["No previous visits recorded for this customer or plate."], doc);

    const header = el(
      "div",
      { className: "dialog-header" },
      [
        el("h2", { id: "history-dialog-title" }, [history.customerName || "Customer History"], doc),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-ghost btn-icon",
            "aria-label": "Close customer history",
            onClick: () => refs.historyDialog.close(),
          },
          [svgIcon("x", { size: 18 }, doc)],
          doc,
        ),
      ],
      doc,
    );

    const body = el(
      "div",
      { className: "dialog-body" },
      [
        el("div", { className: "workspace-actions" }, [phoneNode], doc),
        vehicleBadges,
        metrics,
        el("h3", {}, ["Service Timeline (Newest First)"], doc),
        timeline,
      ],
      doc,
    );

    const footer = el(
      "div",
      { className: "dialog-footer" },
      [
        el(
          "button",
          {
            type: "button",
            className: "btn",
            onClick: () => refs.historyDialog.close(),
          },
          ["Close"],
          doc,
        ),
        el(
          "button",
          {
            type: "button",
            id: "book-return-visit-btn",
            className: "btn btn-primary",
            onClick: () => {
              const draft = buildReturnVisitDraft(state.appointments, target, todayDate);
              suppressNextRestoreFocus = true;
              refs.historyDialog.close();
              openAppointmentDialog({ mode: "create", prefill: draft });
              announce(`Pre-filled return visit for ${draft.customerName}.`);
            },
          },
          [svgIcon("plus", { size: 15 }, doc), "Book Return Visit"],
          doc,
        ),
      ],
      doc,
    );

    clearAndAppend(refs.historyDialog, header, body, footer);
    refs.historyDialog.showModal();
  }

  // ============================================================================
  // Confirmed Reset Native <dialog>
  // ============================================================================

  function openResetDialog(triggerEl = null) {
    recordTrigger(triggerEl);

    const cancelBtn = el(
      "button",
      {
        type: "button",
        id: "reset-cancel-btn",
        className: "btn",
        onClick: () => refs.resetDialog.close(),
      },
      ["Cancel"],
      doc,
    );

    const confirmBtn = el(
      "button",
      {
        type: "button",
        id: "reset-confirm-btn",
        className: "btn btn-danger",
        onClick: () => {
          const res = resetState(todayDate, {
            confirmed: true,
            currentState: state,
            ...storageOpts,
          });
          if (res.reset) {
            state = res.state;
            storageHealth = res.health;
            storageNotice = res.notice;
            storageNoticeDismissed = false;
            view.selectedDate = todayDate;
            view.filters.search = "";
            view.filters.bayId = "all";
            view.filters.status = "all";
            view.filters.serviceId = "all";
            view.floorNotice = null;
            view.dataNotice = {
              kind: "success",
              text: `Restored sample shop day (${state.appointments.length} appointments anchored to ${todayDate}).`,
            };
          }
          refs.resetDialog.close();
          refreshActiveSection();
          announce("Schedule reset to sample shop day.");
        },
      },
      ["Reset Schedule"],
      doc,
    );

    const header = el(
      "div",
      { className: "dialog-header" },
      [
        el("h2", { id: "reset-dialog-title" }, ["Reset to Sample Shop Day?"], doc),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-ghost btn-icon",
            "aria-label": "Close reset dialog",
            onClick: () => refs.resetDialog.close(),
          },
          [svgIcon("x", { size: 18 }, doc)],
          doc,
        ),
      ],
      doc,
    );

    const body = el(
      "div",
      { className: "dialog-body" },
      [
        el(
          "p",
          {},
          [
            `This replaces all ${state.appointments.length} current appointments with the default 18-appointment sample shop day anchored to ${todayDate}.`,
          ],
          doc,
        ),
        el(
          "p",
          { className: "field-hint" },
          ["Export a JSON backup first if you want to keep your current schedule."],
          doc,
        ),
      ],
      doc,
    );

    const footer = el("div", { className: "dialog-footer" }, [cancelBtn, confirmBtn], doc);

    clearAndAppend(refs.resetDialog, header, body, footer);
    refs.resetDialog.showModal();
    cancelBtn.focus();
  }

  // ============================================================================
  // Global Keyboard Shortcuts
  // ============================================================================

  function onDocumentKeydown(event) {
    if (event.key === "Escape" && view.mobileNavOpen) {
      event.preventDefault();
      closeMobileNav({ restoreFocus: true });
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isAnyDialogOpen()) return;
    if (isEditableElement(event.target) || isEditableElement(doc.activeElement)) return;

    if (event.key === "n" || event.key === "N") {
      event.preventDefault();
      openAppointmentDialog({ mode: "create", triggerEl: doc.activeElement });
      return;
    }

    if (event.key === "/") {
      event.preventDefault();
      if (view.activeSection !== "floor") {
        setActiveSection("floor");
      }
      refs.queueSearchInput?.focus();
    }
  }

  ensureShell();
  renderMainSection();
  doc.addEventListener("keydown", onDocumentKeydown);

  return {
    getState: () => state,
    getView: () => ({ ...view, filters: { ...view.filters } }),
    setActiveSection,
    setSelectedDate,
    openAppointmentDialog,
    openHistory: (target, triggerEl = null) => openHistoryDialog(target, triggerEl),
    openResetDialog,
    exportBackup,
    importBackupText,
    destroy() {
      doc.removeEventListener("keydown", onDocumentKeydown);
    },
  };
}

// Auto-mount in browser environments when #app-root or #main is present
if (typeof globalThis.document !== "undefined") {
  const autoMount = () => {
    const doc = globalThis.document;
    if (doc.getElementById?.("app-root") || doc.getElementById?.("main")) {
      createWorkstationApp({ document: doc });
    }
  };
  if (globalThis.document.readyState === "loading") {
    globalThis.document.addEventListener("DOMContentLoaded", autoMount, { once: true });
  } else {
    autoMount();
  }
}
