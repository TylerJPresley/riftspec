import {
  filterVenues,
  getCatalogMeta,
  getCategories,
  getPickerGroups,
  getVenueById,
  getVenues,
  loadCatalog,
} from "./catalog.mjs";
import { getPickerOptions, pickRandomVenue } from "./planner.mjs";
import { wireDemoTelemetry } from "./telemetry.mjs";
import {
  MAX_IMPORT_BYTES,
  MAX_NOTE_LENGTH,
  exportStateJson,
  importStateJson,
  loadState,
  resetState,
  saveState,
  setVenueNote,
  toggleFavorite,
  toggleVisited,
} from "./storage.mjs";

const LIGHT_THEME = "obsidian-light";
const LIGHT_THEME_COLOR = "#ffffff";
const LOCAL_IMAGE_SRC_RE = /^\.\/assets\/images\/[a-z0-9][a-z0-9-]*\.webp$/;
const PHONE_CHARS_RE = /^[0-9+().\-\s]+$/;

const SHORT_CATEGORY_LABELS = Object.freeze({
  "coffee-bakeries": "Coffee & Bakeries",
  dining: "Local Dining",
  "breweries-nightlife": "Breweries & Nightlife",
  "outdoors-trails": "Parks & Trails",
  "arts-culture": "Arts & Culture",
  shopping: "Shopping",
  "active-recreation": "Active & Ranges",
});

/**
 * Resolve effective Obsidian theme token for Explore Conway (daylight light-mode guide).
 * @returns {"obsidian-light"}
 */
export function resolveObsidianTheme() {
  return LIGHT_THEME;
}

/**
 * Validate external venue links strictly to https:// URLs.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isSafeHttpsUrl(value) {
  if (typeof value !== "string" || !value.startsWith("https://")) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Validate local relative WebP venue image paths under ./assets/images/.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isSafeLocalImageSrc(value) {
  return typeof value === "string" && LOCAL_IMAGE_SRC_RE.test(value);
}

/**
 * Sanitize a verified phone string into a safe tel: href with dialable digits only.
 * Formats 10-digit US numbers as tel:+1XXXXXXXXXX. Returns null when invalid or empty.
 * @param {unknown} phone
 * @returns {string | null}
 */
export function formatTelHref(phone) {
  if (typeof phone !== "string") return null;
  const trimmed = phone.trim();
  if (trimmed.length === 0 || !PHONE_CHARS_RE.test(trimmed)) return null;
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/[^0-9]/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  if (hasPlus) return `tel:+${digits}`;
  if (digits.length === 10) return `tel:+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `tel:+${digits}`;
  return `tel:${digits}`;
}

/**
 * Build a zero-API Google Maps directions search URL from venue name and street address.
 * @param {{ name?: string, address?: string } | null | undefined} venue
 * @returns {string | null}
 */
export function buildDirectionsUrl(venue) {
  if (!venue || typeof venue !== "object") return null;
  const name = typeof venue.name === "string" ? venue.name.trim() : "";
  const address = typeof venue.address === "string" ? venue.address.trim() : "";
  if (!name || !address) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}`)}`;
}

/**
 * Extract a concise primary source label from ratingSource for scannable star badges.
 * @param {unknown} ratingSource
 * @returns {string}
 */
export function formatShortRatingSource(ratingSource) {
  if (typeof ratingSource !== "string" || ratingSource.trim().length === 0) return "";
  const primary = ratingSource.split(/\s+(?:via|&|\/)\s+|\s*\(/i)[0].trim();
  return primary || ratingSource.trim();
}

const DAY_NAME_TO_INDEX = Object.freeze({
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
});

const DAY_TOKEN_RE = /^(?:sun|mon|tue|wed|thu|fri|sat)$/i;
const DAY_RANGE_RE = /^(sun|mon|tue|wed|thu|fri|sat)\s*[–—-]\s*(sun|mon|tue|wed|thu|fri|sat)$/i;
const CLOSED_SEG_RE =
  /^Closed\s+((?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)(?:\s*[–—-]\s*(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat))?)$/i;
const DAILY_SEG_RE = /^Daily\s+(.+)$/i;
const SCHEDULE_SEG_RE =
  /^(?:([A-Za-z][A-Za-z\s]*?)\s+)?(\b(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b(?:\s*[–—-]\s*\b(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b)?)\s+(.+)$/i;

function daySpecMatchesToday(daySpec, todayIndex) {
  if (!Number.isInteger(todayIndex) || todayIndex < 0 || todayIndex > 6) {
    return false;
  }
  const spec = String(daySpec || "").trim();
  if (/^daily$/i.test(spec)) {
    return true;
  }
  const rangeMatch = spec.match(DAY_RANGE_RE);
  if (rangeMatch) {
    const start = DAY_NAME_TO_INDEX[rangeMatch[1].toLowerCase()];
    const end = DAY_NAME_TO_INDEX[rangeMatch[2].toLowerCase()];
    if (start <= end) {
      return todayIndex >= start && todayIndex <= end;
    }
    return todayIndex >= start || todayIndex <= end;
  }
  if (DAY_TOKEN_RE.test(spec)) {
    return DAY_NAME_TO_INDEX[spec.toLowerCase()] === todayIndex;
  }
  return false;
}

/**
 * Parse a concise Conway venue hours string into structured Day | Time rows and notes.
 * @param {unknown} hoursStr
 * @param {number} [todayIndex] Day-of-week index (0 = Sun .. 6 = Sat)
 * @returns {{ rows: Array<{ days: string, time: string, closed: boolean, isToday: boolean }>, notes: string[] }}
 */
export function parseHoursSchedule(hoursStr, todayIndex = new Date().getDay()) {
  if (typeof hoursStr !== "string") {
    return { rows: [], notes: [] };
  }
  const trimmed = hoursStr.trim();
  if (trimmed.length === 0) {
    return { rows: [], notes: [] };
  }

  const validToday =
    Number.isInteger(todayIndex) && todayIndex >= 0 && todayIndex <= 6 ? todayIndex : null;
  const segments = trimmed
    .split(/\s*·\s*|\s*,\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  const rows = [];
  const notes = [];

  for (const segment of segments) {
    const closedMatch = segment.match(CLOSED_SEG_RE);
    if (closedMatch) {
      const days = closedMatch[1].replace(/\s*[–—-]\s*/g, "–");
      rows.push({
        days,
        time: "Closed",
        closed: true,
        isToday: daySpecMatchesToday(days, validToday),
      });
      continue;
    }

    const dailyMatch = segment.match(DAILY_SEG_RE);
    if (dailyMatch) {
      rows.push({
        days: "Daily",
        time: dailyMatch[1].trim(),
        closed: false,
        isToday: validToday !== null,
      });
      continue;
    }

    const schedMatch = segment.match(SCHEDULE_SEG_RE);
    if (schedMatch) {
      const prefix = schedMatch[1] ? schedMatch[1].trim() : "";
      const dayRange = schedMatch[2].replace(/\s*[–—-]\s*/g, "–");
      const time = schedMatch[3].trim();
      rows.push({
        days: prefix ? `${prefix} ${dayRange}` : dayRange,
        time,
        closed: false,
        isToday: daySpecMatchesToday(dayRange, validToday),
      });
      continue;
    }

    notes.push(segment);
  }

  if (rows.length === 0 && notes.length > 0) {
    rows.push({
      days: "Hours",
      time: notes.shift(),
      closed: false,
      isToday: false,
    });
  }

  return { rows, notes };
}

/**
 * Build deterministic portable backup filename.
 * @param {Date} [date]
 * @returns {string}
 */
export function buildBackupFilename(date = new Date()) {
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const yyyy = safeDate.getUTCFullYear();
  const mm = String(safeDate.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(safeDate.getUTCDate()).padStart(2, "0");
  return `explore-conway-backup-${yyyy}-${mm}-${dd}.json`;
}

/**
 * Strictly XSS-safe DOM builder using document.createElement and textContent only.
 */
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === "object") {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "className") {
        node.className = String(value);
      } else if (key === "textContent") {
        node.textContent = String(value);
      } else if (key === "dataset" && typeof value === "object") {
        for (const [dataKey, dataVal] of Object.entries(value)) {
          if (dataVal !== undefined && dataVal !== null) {
            node.dataset[dataKey] = String(dataVal);
          }
        }
      } else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (value === true) {
        node.setAttribute(key, "");
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }
  const items = Array.isArray(children) ? children : [children];
  for (const child of items) {
    if (child === undefined || child === null || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

function getShortCategoryLabel(categoryId, categoryLabelMap) {
  return SHORT_CATEGORY_LABELS[categoryId] || categoryLabelMap.get(categoryId) || categoryId;
}

function createVenueMedia(venue, { spotlight = false } = {}) {
  const image = venue && venue.image;
  if (!image || !isSafeLocalImageSrc(image.src)) return null;

  const isPhoto = image.kind === "photo";
  const frameChildren = [
    el("img", {
      className: "venue-media-img",
      src: image.src,
      alt: image.alt || venue.name,
      width: "800",
      height: "450",
      loading: "lazy",
      decoding: "async",
    }),
  ];

  if (isPhoto) {
    frameChildren.push(
      el("span", { className: "venue-photo-pill", textContent: "Photo · Conway, AR" })
    );
  }

  const figureChildren = [el("div", { className: "venue-media-frame" }, frameChildren)];

  if (isPhoto && image.credit) {
    const creditNode = isSafeHttpsUrl(image.creditUrl)
      ? el("a", {
          className: "venue-credit-link",
          href: image.creditUrl,
          target: "_blank",
          rel: "noopener noreferrer",
          textContent: image.credit,
        })
      : el("span", { textContent: image.credit });

    figureChildren.push(
      el("figcaption", { className: "venue-media-credit" }, ["Photo: ", creditNode])
    );
  }

  return el(
    "figure",
    {
      className: spotlight ? "venue-media venue-media--spotlight" : "venue-media",
      dataset: { mediaKind: isPhoto ? "photo" : "illustration" },
    },
    figureChildren
  );
}

function createVenueBadges(venue, categoryLabelMap) {
  const shortSource = formatShortRatingSource(venue.ratingSource);
  const ratingText = shortSource
    ? `★ ${venue.rating.toFixed(1)} · ${shortSource}`
    : `★ ${venue.rating.toFixed(1)}`;

  const badges = [
    el("span", {
      className: "badge badge-rating",
      title: venue.ratingSource,
      textContent: ratingText,
    }),
    el("span", { className: "badge badge-price", textContent: venue.price }),
    el("span", {
      className: "badge badge-category",
      title: categoryLabelMap.get(venue.category) || venue.category,
      textContent: getShortCategoryLabel(venue.category, categoryLabelMap),
    }),
  ];

  if (venue.familyFriendly) {
    badges.push(el("span", { className: "badge badge-family", textContent: "Family-friendly" }));
  }

  if (/mayflower|12 mi/i.test(venue.area)) {
    badges.push(
      el("span", { className: "badge badge-distance", textContent: "~12 mi SE (Mayflower)" })
    );
  }

  return el("div", { className: "badge-row" }, badges);
}

function createVenueDetailsList(venue) {
  const sections = [];

  // 1. Structured Day | Time Hours block
  const schedule = parseHoursSchedule(venue.hours);
  if (schedule.rows.length > 0 || schedule.notes.length > 0) {
    const hoursChildren = [el("div", { className: "venue-details-heading", textContent: "Hours" })];

    if (schedule.rows.length > 0) {
      const rowItems = schedule.rows.map((row) => {
        const classes = ["hours-row"];
        if (row.isToday) classes.push("hours-row--today");
        if (row.closed) classes.push("hours-row--closed");

        const dayChildren = [el("span", { textContent: row.days })];
        if (row.isToday) {
          dayChildren.push(el("span", { className: "hours-today-pill", textContent: "Today" }));
        }

        return el("li", { className: classes.join(" ") }, [
          el("span", { className: "hours-day" }, dayChildren),
          el("span", { className: "hours-time", textContent: row.time }),
        ]);
      });

      hoursChildren.push(
        el("ul", { className: "hours-list", "aria-label": `${venue.name} hours` }, rowItems)
      );
    }

    for (const note of schedule.notes) {
      hoursChildren.push(el("p", { className: "hours-note", textContent: note }));
    }

    sections.push(el("div", { className: "venue-hours-block" }, hoursChildren));
  }

  // 2. Contact info (Address + Area, clickable Phone)
  const contactRows = [];
  const addressDdChildren = [el("span", { textContent: venue.address })];
  if (venue.area) {
    addressDdChildren.push(el("span", { className: "venue-area-sub", textContent: venue.area }));
  }
  contactRows.push(
    el("div", { className: "venue-detail-row" }, [
      el("dt", { textContent: "Address" }),
      el("dd", {}, addressDdChildren),
    ])
  );

  const telHref = formatTelHref(venue.phone);
  if (telHref) {
    contactRows.push(
      el("div", { className: "venue-detail-row" }, [
        el("dt", { textContent: "Phone" }),
        el("dd", {}, [
          el("a", {
            href: telHref,
            className: "venue-detail-link",
            "aria-label": `Call ${venue.name} at ${venue.phone}`,
            textContent: venue.phone,
          }),
        ]),
      ])
    );
  }

  sections.push(el("dl", { className: "venue-contact-list" }, contactRows));

  // 3. Action Links bar (Menu, Website, Directions)
  const actionLinks = [];
  if (isSafeHttpsUrl(venue.menuUrl)) {
    actionLinks.push(
      el("a", {
        href: venue.menuUrl,
        className: "venue-action-link venue-action-link--menu",
        target: "_blank",
        rel: "noopener noreferrer",
        "aria-label": `View ${venue.name} menu (opens in new tab)`,
        textContent: "Menu ↗",
      })
    );
  }
  if (isSafeHttpsUrl(venue.website)) {
    actionLinks.push(
      el("a", {
        href: venue.website,
        className: "venue-action-link",
        target: "_blank",
        rel: "noopener noreferrer",
        "aria-label": `Visit ${venue.name} website (opens in new tab)`,
        textContent: "Website ↗",
      })
    );
  }
  const directionsUrl = buildDirectionsUrl(venue);
  if (directionsUrl) {
    actionLinks.push(
      el("a", {
        href: directionsUrl,
        className: "venue-action-link",
        target: "_blank",
        rel: "noopener noreferrer",
        "aria-label": `Directions to ${venue.name} on Google Maps (opens in new tab)`,
        textContent: "Directions ↗",
      })
    );
  }

  if (actionLinks.length > 0) {
    sections.push(el("div", { className: "venue-links-bar" }, actionLinks));
  }

  return el("div", { className: "venue-details" }, sections);
}

export async function initApp() {
  const dom = {
    announcer: document.getElementById("live-announcer"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    heroMeta: document.getElementById("hero-meta"),
    globalBanner: document.getElementById("global-banner-region"),
    pickerGroupChips: document.getElementById("picker-group-chips"),
    pickerCategoryChips: document.getElementById("picker-category-chips"),
    pickerSelectionDesc: document.getElementById("picker-selection-desc"),
    pickerSpinBtn: document.getElementById("picker-spin-btn"),
    pickerPriceSelect: document.getElementById("picker-price-select"),
    pickerSkipVisited: document.getElementById("picker-skip-visited"),
    pickerSpotlight: document.getElementById("picker-spotlight"),
    directoryCategoryChips: document.getElementById("directory-category-chips"),
    dirSearch: document.getElementById("dir-search"),
    dirPrice: document.getElementById("dir-price"),
    dirRating: document.getElementById("dir-rating"),
    dirFamilyOnly: document.getElementById("dir-family-only"),
    dirHideVisited: document.getElementById("dir-hide-visited"),
    clearFiltersBtn: document.getElementById("clear-filters-btn"),
    emptyClearFiltersBtn: document.getElementById("empty-clear-filters-btn"),
    directoryCount: document.getElementById("directory-count"),
    directoryGrid: document.getElementById("directory-grid"),
    directoryEmpty: document.getElementById("directory-empty"),
    favoritesCountBadge: document.getElementById("favorites-count-badge"),
    favoritesList: document.getElementById("favorites-list"),
    savedStatsLine: document.getElementById("saved-stats-line"),
    visitedList: document.getElementById("visited-list"),
    storageHealthNote: document.getElementById("storage-health-note"),
    backupFeedback: document.getElementById("backup-feedback"),
    exportBackupBtn: document.getElementById("export-backup-btn"),
    openImportDialogBtn: document.getElementById("open-import-dialog-btn"),
    openResetDialogBtn: document.getElementById("open-reset-dialog-btn"),
    resetDialog: document.getElementById("reset-dialog"),
    resetCancelBtn: document.getElementById("reset-cancel-btn"),
    resetConfirmBtn: document.getElementById("reset-confirm-btn"),
    importDialog: document.getElementById("import-dialog"),
    importDialogForm: document.getElementById("import-dialog-form"),
    importFileInput: document.getElementById("import-file-input"),
    importTextarea: document.getElementById("import-json-textarea"),
    importDialogError: document.getElementById("import-dialog-error"),
    importCancelBtn: document.getElementById("import-cancel-btn"),
    footerVerified: document.getElementById("footer-verified"),
    footerDisclaimer: document.getElementById("footer-disclaimer"),
  };

  let appState = null;
  let storageHealth = "available";
  let storageNotice = null;
  let categoryLabelMap = new Map();
  let pickerGroupMap = new Map();
  let activePickerSelection = "food";
  let lastPickResult = null;
  let openNoteKeys = new Set();
  let lastResetTrigger = null;
  let lastImportTrigger = null;

  const filters = {
    search: "",
    category: "all",
    price: "all",
    minRating: 4.0,
    familyOnly: false,
    hideVisited: false,
  };

  function announce(message) {
    if (!dom.announcer || !message) return;
    dom.announcer.textContent = "";
    window.requestAnimationFrame(() => {
      if (dom.announcer) dom.announcer.textContent = message;
    });
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", LIGHT_THEME);
    document.documentElement.style.colorScheme = "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", LIGHT_THEME_COLOR);
  }

  function persistState(nextState) {
    const result = saveState(nextState);
    appState = result.state;
    storageHealth = result.health;
    storageNotice = result.notice;
    renderStorageHealth();
    return result;
  }

  function renderGlobalBanner(message, variant = "warning", retryHandler = null) {
    if (!dom.globalBanner) return;
    if (!message) {
      dom.globalBanner.hidden = true;
      dom.globalBanner.replaceChildren();
      return;
    }
    const children = [el("span", { textContent: message })];
    if (typeof retryHandler === "function") {
      children.push(
        el("button", {
          type: "button",
          className: "btn btn-secondary btn-sm",
          textContent: "Retry Loading",
          onClick: retryHandler,
        })
      );
    }
    const banner = el(
      "div",
      {
        className: `notice-banner notice-banner--${variant}`,
        role: variant === "error" ? "alert" : "status",
      },
      children
    );
    dom.globalBanner.replaceChildren(banner);
    dom.globalBanner.hidden = false;
  }

  function renderStorageHealth() {
    if (!dom.storageHealthNote) return;
    if (storageNotice) {
      dom.storageHealthNote.textContent = storageNotice;
      renderGlobalBanner(storageNotice, "warning");
    } else {
      dom.storageHealthNote.textContent =
        "Stored locally in your browser under explore-conway:v1 with zero servers or tracking.";
      renderGlobalBanner(null);
    }
  }

  function setBackupFeedback(message, variant = "success") {
    if (!dom.backupFeedback) return;
    if (!message) {
      dom.backupFeedback.hidden = true;
      dom.backupFeedback.textContent = "";
      return;
    }
    dom.backupFeedback.className = `notice-banner notice-banner--${variant}`;
    dom.backupFeedback.textContent = message;
    dom.backupFeedback.hidden = false;
  }

  function escapeSelectorId(id) {
    return typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(id) : id;
  }

  function syncCardPersonalStateInPlace(venueId) {
    const isFav = appState.favorites.includes(venueId);
    const isVis = appState.visited.includes(venueId);
    const escapedId = escapeSelectorId(venueId);

    const favButtons = document.querySelectorAll(
      `button[data-kind="favorite"][data-venue-id="${escapedId}"]`
    );
    for (const btn of favButtons) {
      btn.setAttribute("aria-pressed", String(isFav));
      btn.textContent = isFav ? "★ Favorited" : "☆ Favorite";
    }

    const visButtons = document.querySelectorAll(
      `button[data-kind="visited"][data-venue-id="${escapedId}"]`
    );
    for (const btn of visButtons) {
      btn.setAttribute("aria-pressed", String(isVis));
      btn.textContent = isVis ? "✓ Visited" : "Mark Visited";
    }
  }

  function syncCardNoteInPlace(venueId, sourceTextarea = null) {
    const savedText = appState.notes[venueId] || "";
    const escapedId = escapeSelectorId(venueId);

    const previews = document.querySelectorAll(
      `[data-note-preview="${escapedId}"]`
    );
    for (const preview of previews) {
      preview.textContent = savedText ? `Your note: ${savedText}` : "";
      preview.hidden = savedText.length === 0;
    }

    const toggles = document.querySelectorAll(
      `button[data-note-toggle="${escapedId}"]`
    );
    for (const btn of toggles) {
      btn.textContent = savedText ? "Edit Note" : "Add Note";
    }

    const textareas = document.querySelectorAll(
      `textarea[data-note-input="${escapedId}"]`
    );
    for (const ta of textareas) {
      if (ta !== sourceTextarea) {
        ta.value = savedText;
      } else {
        ta.value = savedText;
      }
    }

    const counters = document.querySelectorAll(
      `[data-note-counter="${escapedId}"]`
    );
    for (const counter of counters) {
      counter.textContent = `${savedText.length} / ${MAX_NOTE_LENGTH}`;
    }
  }

  function handleToggleFavorite(venueId) {
    const venue = getVenueById(venueId);
    const next = toggleFavorite(appState, venueId);
    persistState(next);
    syncCardPersonalStateInPlace(venueId);
    renderSavedSection();
    if (venue) {
      const nowFav = appState.favorites.includes(venueId);
      announce(
        nowFav ? `Added ${venue.name} to favorites.` : `Removed ${venue.name} from favorites.`
      );
    }
  }

  function handleToggleVisited(venueId) {
    const venue = getVenueById(venueId);
    const next = toggleVisited(appState, venueId);
    persistState(next);
    if (filters.hideVisited) {
      renderDirectory();
    }
    // Always sync in place across both Spotlight and Directory even when Hide visited is active
    syncCardPersonalStateInPlace(venueId);
    renderSavedSection();
    if (venue) {
      const nowVis = appState.visited.includes(venueId);
      announce(nowVis ? `Marked ${venue.name} as visited.` : `Unmarked ${venue.name} as visited.`);
    }
  }

  function createPersonalToggleButtons(venue) {
    const isFav = appState.favorites.includes(venue.id);
    const isVis = appState.visited.includes(venue.id);

    const favBtn = el("button", {
      type: "button",
      className: "action-toggle",
      "aria-pressed": String(isFav),
      dataset: { kind: "favorite", venueId: venue.id },
      textContent: isFav ? "★ Favorited" : "☆ Favorite",
      onClick: () => handleToggleFavorite(venue.id),
    });

    const visBtn = el("button", {
      type: "button",
      className: "action-toggle",
      "aria-pressed": String(isVis),
      dataset: { kind: "visited", venueId: venue.id },
      textContent: isVis ? "✓ Visited" : "Mark Visited",
      onClick: () => handleToggleVisited(venue.id),
    });

    return [favBtn, visBtn];
  }

  function createVenueNoteControls(venue, context) {
    const existingNote = appState.notes[venue.id] || "";
    const noteKey = `${context}:${venue.id}`;
    const isEditorOpen = openNoteKeys.has(noteKey);

    const notePreview = el("p", {
      className: "saved-note-preview",
      dataset: { notePreview: venue.id },
      hidden: existingNote.length === 0,
      textContent: existingNote ? `Your note: ${existingNote}` : "",
    });

    const noteCounter = el("span", {
      className: "note-counter",
      dataset: { noteCounter: venue.id },
      textContent: `${existingNote.length} / ${MAX_NOTE_LENGTH}`,
    });

    const noteStatus = el("span", {
      className: "note-status",
      role: "status",
      hidden: true,
    });

    const noteInputId = `note-input-${context}-${venue.id}`;
    const noteTextarea = el("textarea", {
      id: noteInputId,
      className: "textarea-input",
      dataset: { noteInput: venue.id },
      maxlength: String(MAX_NOTE_LENGTH),
      rows: "2",
      placeholder: "Add a personal note (e.g. best table, favorite dish, parking tip)…",
      onInput: (e) => {
        const len = e.currentTarget.value.length;
        noteCounter.textContent = `${len} / ${MAX_NOTE_LENGTH}`;
        noteStatus.hidden = true;
      },
    });
    noteTextarea.value = existingNote;

    const noteToggleBtn = el("button", {
      type: "button",
      className: "action-toggle",
      dataset: { noteToggle: venue.id },
      "aria-expanded": String(isEditorOpen),
      textContent: existingNote ? "Edit Note" : "Add Note",
    });

    const saveNoteBtn = el("button", {
      type: "button",
      className: "btn btn-primary btn-sm",
      textContent: "Save Note",
      onClick: () => {
        const next = setVenueNote(appState, venue.id, noteTextarea.value);
        persistState(next);
        const savedText = appState.notes[venue.id] || "";
        syncCardNoteInPlace(venue.id, noteTextarea);
        noteStatus.textContent = savedText ? "Saved locally" : "Note cleared";
        noteStatus.hidden = false;
        renderSavedSection();
        announce(savedText ? `Saved note for ${venue.name}.` : `Cleared note for ${venue.name}.`);
      },
    });

    const noteEditorPanel = el(
      "div",
      { className: "note-editor-panel", hidden: !isEditorOpen },
      [
        el("label", {
          className: "field-label",
          for: noteInputId,
          textContent: `Personal note for ${venue.name}`,
        }),
        noteTextarea,
        el("div", { className: "note-editor-footer" }, [
          noteCounter,
          el("div", { className: "badge-row" }, [noteStatus, saveNoteBtn]),
        ]),
      ]
    );

    noteToggleBtn.addEventListener("click", () => {
      const opening = noteEditorPanel.hidden;
      noteEditorPanel.hidden = !opening;
      noteToggleBtn.setAttribute("aria-expanded", String(opening));
      if (opening) {
        openNoteKeys.add(noteKey);
        noteTextarea.focus();
      } else {
        openNoteKeys.delete(noteKey);
      }
    });

    return { notePreview, noteToggleBtn, noteEditorPanel };
  }

  /**
   * Shared Rich Business Listing Card used across both Directory Grid and Spotlight Pick.
   */
  function createBusinessCardContent(venue, { context = "directory" } = {}) {
    const [favBtn, visBtn] = createPersonalToggleButtons(venue);
    const { notePreview, noteToggleBtn, noteEditorPanel } = createVenueNoteControls(venue, context);

    return [
      el("div", { className: "venue-card-header" }, [
        el("h3", { className: "venue-name", textContent: venue.name }),
        createVenueBadges(venue, categoryLabelMap),
      ]),
      el("p", { className: "venue-summary", textContent: venue.summary }),
      createVenueDetailsList(venue),
      el("p", {
        className: "venue-rating-source",
        textContent: `Rating source: ${venue.ratingSource}`,
      }),
      notePreview,
      el("div", { className: "venue-card-actions" }, [favBtn, visBtn, noteToggleBtn]),
      noteEditorPanel,
    ];
  }

  function createDirectoryVenueCard(venue) {
    return el(
      "article",
      {
        className: "ui-surface venue-card",
        tabindex: "-1",
        dataset: { venueId: venue.id },
      },
      [
        createVenueMedia(venue),
        el("div", { className: "venue-card-body" }, createBusinessCardContent(venue, { context: "directory" })),
      ]
    );
  }

  function getSelectionLabel(selectionId) {
    const group = pickerGroupMap.get(selectionId);
    if (group) return group.label;
    return getShortCategoryLabel(selectionId, categoryLabelMap);
  }

  function getSelectionDescription(selectionId) {
    const group = pickerGroupMap.get(selectionId);
    if (group) return group.description;
    const fullCat = categoryLabelMap.get(selectionId);
    return fullCat ? `Picking from Conway's ${fullCat} listings.` : "";
  }

  function syncPickerChipsState() {
    const allButtons = document.querySelectorAll(
      "#picker-group-chips button[data-picker-selection], #picker-category-chips button[data-picker-selection]"
    );
    for (const btn of allButtons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.pickerSelection === activePickerSelection));
    }
    if (dom.pickerSelectionDesc) {
      dom.pickerSelectionDesc.textContent = getSelectionDescription(activePickerSelection);
    }
  }

  function mountPickerChips() {
    const options = getPickerOptions();

    if (dom.pickerGroupChips && dom.pickerGroupChips.childElementCount === 0) {
      const groupNodes = options.groups.map((group) =>
        el("button", {
          type: "button",
          className: "chip chip--group",
          "aria-pressed": String(group.id === activePickerSelection),
          dataset: { pickerSelection: group.id },
          textContent: group.label,
          onClick: () => {
            activePickerSelection = group.id;
            syncPickerChipsState();
            runRandomPick({ announceResult: true });
          },
        })
      );
      dom.pickerGroupChips.replaceChildren(...groupNodes);
    }

    if (dom.pickerCategoryChips && dom.pickerCategoryChips.childElementCount === 0) {
      const catNodes = options.categories.map((cat) =>
        el("button", {
          type: "button",
          className: "chip chip--compact",
          "aria-pressed": String(cat.id === activePickerSelection),
          title: cat.label,
          dataset: { pickerSelection: cat.id },
          textContent: getShortCategoryLabel(cat.id, categoryLabelMap),
          onClick: () => {
            activePickerSelection = cat.id;
            syncPickerChipsState();
            runRandomPick({ announceResult: true });
          },
        })
      );
      dom.pickerCategoryChips.replaceChildren(...catNodes);
    }

    syncPickerChipsState();
  }

  function runRandomPick({ announceResult = true, focusPickAnother = false } = {}) {
    const price = dom.pickerPriceSelect ? dom.pickerPriceSelect.value : "all";
    const skipVisited = Boolean(dom.pickerSkipVisited && dom.pickerSkipVisited.checked);
    const lastVenueId =
      lastPickResult &&
      lastPickResult.selection === activePickerSelection &&
      lastPickResult.venue
        ? lastPickResult.venue.id
        : null;

    const result = pickRandomVenue({
      selection: activePickerSelection,
      price,
      skipVisited,
      visitedIds: appState.visited,
      lastVenueId,
    });
    lastPickResult = result;
    renderPickerSpotlight(result, { focusPickAnother });

    if (announceResult) {
      const label = getSelectionLabel(activePickerSelection);
      if (result.venue) {
        const noticeText = result.notice ? ` ${result.notice}` : "";
        announce(
          `${label} picked ${result.venue.name}, ${result.venue.rating.toFixed(1)} stars.${noticeText}`
        );
      } else {
        announce(`${label}: ${result.notice || "No matching venues found."}`);
      }
    }
  }

  function renderPickerSpotlight(result, { focusPickAnother = false } = {}) {
    if (!dom.pickerSpotlight) return;

    const activeEl = document.activeElement;
    const shouldRestorePickAnother =
      focusPickAnother ||
      Boolean(
        activeEl &&
          dom.pickerSpotlight.contains(activeEl) &&
          activeEl.hasAttribute("data-picker-another")
      );

    if (!result || !result.venue) {
      dom.pickerSpotlight.replaceChildren(
        el("div", { className: "spotlight-card" }, [
          el("p", {
            className: "notice-banner notice-banner--warning",
            role: "status",
            textContent:
              (result && result.notice) ||
              "No venues match that category and price filter. Try selecting Any price.",
          }),
        ])
      );
      if (shouldRestorePickAnother && dom.pickerSpinBtn) {
        dom.pickerSpinBtn.focus({ preventScroll: true });
      }
      return;
    }

    const venue = result.venue;
    const poolLabel = getSelectionLabel(result.selection);
    const children = [];

    if (result.notice) {
      children.push(
        el("div", {
          className: "notice-banner notice-banner--warning",
          role: "status",
          textContent: result.notice,
        })
      );
    }

    const pickAnotherBtn = el("button", {
      type: "button",
      className: "btn btn-secondary btn-sm",
      dataset: { pickerAnother: "true" },
      textContent: "Pick Another",
      onClick: () => runRandomPick({ announceResult: true, focusPickAnother: true }),
    });

    children.push(
      el("div", { className: "spotlight-bar" }, [
        el("span", {
          className: "spotlight-pool-label",
          textContent: `${poolLabel} · ${result.candidateCount} matching spot${result.candidateCount === 1 ? "" : "s"}`,
        }),
        pickAnotherBtn,
      ])
    );

    children.push(
      el("div", { className: "spotlight-layout" }, [
        createVenueMedia(venue, { spotlight: true }),
        el(
          "div",
          { className: "spotlight-body" },
          createBusinessCardContent(venue, { context: "spotlight" })
        ),
      ])
    );

    dom.pickerSpotlight.replaceChildren(
      el(
        "article",
        { className: "spotlight-card", dataset: { venueId: venue.id } },
        children
      )
    );

    if (shouldRestorePickAnother) {
      pickAnotherBtn.focus({ preventScroll: true });
    }
  }

  function syncDirectoryCategoryChipsState() {
    if (!dom.directoryCategoryChips) return;
    const buttons = dom.directoryCategoryChips.querySelectorAll("button[data-category-id]");
    for (const btn of buttons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.categoryId === filters.category));
    }
  }

  function mountDirectoryCategoryChips() {
    if (!dom.directoryCategoryChips) return;
    if (dom.directoryCategoryChips.childElementCount === 0) {
      const allVenues = getVenues();
      const categories = getCategories();
      const foodCount = filterVenues({ category: "food" }, allVenues).length;
      const thingsCount = filterVenues({ category: "things-to-do" }, allVenues).length;
      const catCounts = new Map();
      for (const venue of allVenues) {
        catCounts.set(venue.category, (catCounts.get(venue.category) || 0) + 1);
      }

      const makeChip = (id, label, fullTitle = null, isGroup = false) =>
        el("button", {
          type: "button",
          className: isGroup ? "chip chip--group" : "chip chip--compact",
          "aria-pressed": String(filters.category === id),
          title: fullTitle || undefined,
          dataset: { categoryId: id },
          textContent: label,
          onClick: () => {
            filters.category = id;
            syncDirectoryCategoryChipsState();
            renderDirectory({ announceCount: true });
          },
        });

      const chips = [
        makeChip("all", `All (${allVenues.length})`, null, true),
        makeChip("food", `Food & Drink (${foodCount})`, null, true),
        makeChip("things-to-do", `Stuff to Do (${thingsCount})`, null, true),
        ...categories.map((cat) =>
          makeChip(
            cat.id,
            `${getShortCategoryLabel(cat.id, categoryLabelMap)} (${catCounts.get(cat.id) || 0})`,
            cat.label,
            false
          )
        ),
      ];

      dom.directoryCategoryChips.replaceChildren(...chips);
    }
    syncDirectoryCategoryChipsState();
  }

  function renderDirectory({ announceCount = false } = {}) {
    if (!dom.directoryGrid || !dom.directoryCount || !dom.directoryEmpty) return;

    const total = getVenues().length;
    const matches = filterVenues({
      ...filters,
      visitedIds: appState.visited,
    });

    const summaryText = `Showing ${matches.length} of ${total} verified venues`;
    dom.directoryCount.textContent = summaryText;

    if (matches.length === 0) {
      dom.directoryGrid.replaceChildren();
      dom.directoryEmpty.hidden = false;
    } else {
      dom.directoryEmpty.hidden = true;
      dom.directoryGrid.replaceChildren(...matches.map((venue) => createDirectoryVenueCard(venue)));
    }

    if (announceCount) {
      announce(summaryText);
    }
  }

  function clearDirectoryFilters() {
    filters.search = "";
    filters.category = "all";
    filters.price = "all";
    filters.minRating = 4.0;
    filters.familyOnly = false;
    filters.hideVisited = false;

    if (dom.dirSearch) dom.dirSearch.value = "";
    if (dom.dirPrice) dom.dirPrice.value = "all";
    if (dom.dirRating) dom.dirRating.value = "4.0";
    if (dom.dirFamilyOnly) dom.dirFamilyOnly.checked = false;
    if (dom.dirHideVisited) dom.dirHideVisited.checked = false;

    syncDirectoryCategoryChipsState();
    renderDirectory({ announceCount: true });
  }

  function jumpToDirectoryCard(venueId) {
    if (!dom.directoryGrid) return;
    const escapedId = escapeSelectorId(venueId);
    let card = dom.directoryGrid.querySelector(`article[data-venue-id="${escapedId}"]`);
    if (!card) {
      clearDirectoryFilters();
      card = dom.directoryGrid.querySelector(`article[data-venue-id="${escapedId}"]`);
    }
    if (!card) return;
    const prefersReducedMotion = Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
    card.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "nearest" });
    card.focus({ preventScroll: true });
  }

  function renderSavedSection() {
    const favCount = appState.favorites.length;
    const visCount = appState.visited.length;
    const noteCount = Object.keys(appState.notes).length;

    if (dom.favoritesCountBadge) {
      dom.favoritesCountBadge.textContent = `${favCount} saved`;
    }

    if (dom.savedStatsLine) {
      dom.savedStatsLine.textContent = `${favCount} Favorite${favCount === 1 ? "" : "s"} · ${visCount} Visited · ${noteCount} Note${noteCount === 1 ? "" : "s"}`;
    }

    if (dom.favoritesList) {
      if (favCount === 0) {
        dom.favoritesList.replaceChildren(
          el("li", {
            className: "ui-caption",
            textContent: "No favorites yet. Click Favorite on any Conway listing to pin it here.",
          })
        );
      } else {
        const favItems = appState.favorites
          .map((id) => getVenueById(id))
          .filter(Boolean)
          .map((venue) => {
            const note = appState.notes[venue.id];
            const directionsUrl = buildDirectionsUrl(venue);
            const hasMenu = isSafeHttpsUrl(venue.menuUrl);
            return el("li", { className: "saved-item" }, [
              el("div", { className: "saved-item-top" }, [
                el("span", { className: "saved-item-title", textContent: venue.name }),
                el("span", {
                  className: "badge badge-rating",
                  textContent: `★ ${venue.rating.toFixed(1)}`,
                }),
              ]),
              el("p", {
                className: "saved-item-meta",
                textContent: `${getShortCategoryLabel(venue.category, categoryLabelMap)} · ${venue.price} · ★ ${venue.rating.toFixed(1)}`,
              }),
              note ? el("p", { className: "saved-note-preview", textContent: note }) : null,
              el("div", { className: "saved-item-actions" }, [
                el("button", {
                  type: "button",
                  className: "btn btn-secondary btn-sm",
                  textContent: "View Card",
                  onClick: () => jumpToDirectoryCard(venue.id),
                }),
                hasMenu
                  ? el("a", {
                      href: venue.menuUrl,
                      className: "btn btn-ghost btn-sm",
                      target: "_blank",
                      rel: "noopener noreferrer",
                      "aria-label": `View ${venue.name} menu (opens in new tab)`,
                      textContent: "Menu ↗",
                    })
                  : null,
                directionsUrl
                  ? el("a", {
                      href: directionsUrl,
                      className: "btn btn-ghost btn-sm",
                      target: "_blank",
                      rel: "noopener noreferrer",
                      textContent: "Directions ↗",
                    })
                  : null,
                el("button", {
                  type: "button",
                  className: "btn btn-ghost btn-sm",
                  textContent: "Remove",
                  onClick: () => handleToggleFavorite(venue.id),
                }),
              ]),
            ]);
          });
        dom.favoritesList.replaceChildren(...favItems);
      }
    }

    if (dom.visitedList) {
      if (visCount === 0) {
        dom.visitedList.replaceChildren(
          el("li", {
            className: "ui-caption",
            textContent:
              "No visited places marked yet. Click Mark Visited on any listing to track where you have been.",
          })
        );
      } else {
        const visitedItems = appState.visited
          .map((id) => getVenueById(id))
          .filter(Boolean)
          .map((venue) =>
            el("li", { className: "saved-item" }, [
              el("div", { className: "saved-item-top" }, [
                el("span", { className: "saved-item-title", textContent: venue.name }),
                el("span", {
                  className: "badge badge-category",
                  textContent: getShortCategoryLabel(venue.category, categoryLabelMap),
                }),
              ]),
              el("div", { className: "saved-item-actions" }, [
                el("button", {
                  type: "button",
                  className: "btn btn-secondary btn-sm",
                  textContent: "View Card",
                  onClick: () => jumpToDirectoryCard(venue.id),
                }),
                el("button", {
                  type: "button",
                  className: "btn btn-ghost btn-sm",
                  textContent: "Unmark Visited",
                  onClick: () => handleToggleVisited(venue.id),
                }),
              ]),
            ])
          );
        dom.visitedList.replaceChildren(...visitedItems);
      }
    }
  }

  function renderMetaTransparency() {
    const meta = getCatalogMeta();
    if (dom.heroMeta) {
      dom.heroMeta.replaceChildren(
        el("span", { className: "hero-meta-item", textContent: `Verified ${meta.lastVerified}` }),
        el("span", { "aria-hidden": "true", textContent: "·" }),
        el("span", {
          className: "hero-meta-item",
          textContent: `${meta.venueCount} open venues (${meta.ratingFloor.toFixed(1)}★+ floor)`,
        }),
        el("span", { "aria-hidden": "true", textContent: "·" }),
        el("span", { className: "hero-meta-item", textContent: "Saved locally in your browser" })
      );
    }
    if (dom.footerVerified) {
      dom.footerVerified.textContent = `Explore Conway (${meta.city}) · Last verified ${meta.lastVerified}`;
    }
    if (dom.footerDisclaimer) {
      dom.footerDisclaimer.textContent = `Hours, phone numbers, and ratings verified ${meta.lastVerified} — confirm directly before visiting.`;
    }
  }

  function wireEvents() {
    if (dom.pickerSpinBtn) {
      dom.pickerSpinBtn.addEventListener("click", () => {
        runRandomPick({ announceResult: true });
      });
    }

    if (dom.pickerPriceSelect) {
      dom.pickerPriceSelect.addEventListener("change", () => {
        runRandomPick({ announceResult: true });
      });
    }

    if (dom.pickerSkipVisited) {
      dom.pickerSkipVisited.addEventListener("change", () => {
        runRandomPick({ announceResult: true });
      });
    }

    if (dom.dirSearch) {
      dom.dirSearch.addEventListener("input", () => {
        filters.search = dom.dirSearch.value;
        renderDirectory({ announceCount: false });
      });
    }

    if (dom.dirPrice) {
      dom.dirPrice.addEventListener("change", () => {
        filters.price = dom.dirPrice.value;
        renderDirectory({ announceCount: true });
      });
    }

    if (dom.dirRating) {
      dom.dirRating.addEventListener("change", () => {
        filters.minRating = Number(dom.dirRating.value);
        renderDirectory({ announceCount: true });
      });
    }

    if (dom.dirFamilyOnly) {
      dom.dirFamilyOnly.addEventListener("change", () => {
        filters.familyOnly = dom.dirFamilyOnly.checked;
        renderDirectory({ announceCount: true });
      });
    }

    if (dom.dirHideVisited) {
      dom.dirHideVisited.addEventListener("change", () => {
        filters.hideVisited = dom.dirHideVisited.checked;
        renderDirectory({ announceCount: true });
      });
    }

    if (dom.clearFiltersBtn) {
      dom.clearFiltersBtn.addEventListener("click", clearDirectoryFilters);
    }

    if (dom.emptyClearFiltersBtn) {
      dom.emptyClearFiltersBtn.addEventListener("click", clearDirectoryFilters);
    }

    if (dom.exportBackupBtn) {
      dom.exportBackupBtn.addEventListener("click", () => {
        const json = exportStateJson(appState);
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const filename = buildBackupFilename();
        const anchor = el("a", { href: url, download: filename });
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setBackupFeedback(`Exported backup file ${filename}.`, "success");
        announce(`Exported backup file ${filename}.`);
      });
    }

    // Native <dialog> for Import Backup
    if (dom.openImportDialogBtn && dom.importDialog) {
      dom.openImportDialogBtn.addEventListener("click", () => {
        lastImportTrigger = document.activeElement;
        if (dom.importFileInput) dom.importFileInput.value = "";
        if (dom.importTextarea) dom.importTextarea.value = "";
        if (dom.importDialogError) {
          dom.importDialogError.hidden = true;
          dom.importDialogError.textContent = "";
        }
        dom.importDialog.showModal();
        if (dom.importFileInput) dom.importFileInput.focus();
      });

      dom.importDialog.addEventListener("close", () => {
        if (lastImportTrigger && typeof lastImportTrigger.focus === "function") {
          lastImportTrigger.focus();
        }
      });
    }

    if (dom.importCancelBtn && dom.importDialog) {
      dom.importCancelBtn.addEventListener("click", () => {
        dom.importDialog.close("cancel");
      });
    }

    if (dom.importFileInput) {
      dom.importFileInput.addEventListener("change", () => {
        const file = dom.importFileInput.files && dom.importFileInput.files[0];
        if (!file) return;
        if (file.size > MAX_IMPORT_BYTES) {
          if (dom.importTextarea) dom.importTextarea.value = "";
          if (dom.importDialogError) {
            dom.importDialogError.textContent = `Backup file exceeds the 64 KB (${MAX_IMPORT_BYTES.toLocaleString("en-US")}-byte) size limit.`;
            dom.importDialogError.hidden = false;
          }
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (dom.importTextarea && typeof reader.result === "string") {
            dom.importTextarea.value = reader.result;
          }
          if (dom.importDialogError) {
            dom.importDialogError.hidden = true;
            dom.importDialogError.textContent = "";
          }
        };
        reader.onerror = () => {
          if (dom.importDialogError) {
            dom.importDialogError.textContent =
              "Could not read the selected file. Please try again.";
            dom.importDialogError.hidden = false;
          }
        };
        reader.readAsText(file);
      });
    }

    if (dom.importDialogForm && dom.importDialog) {
      dom.importDialogForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const rawText = dom.importTextarea ? dom.importTextarea.value.trim() : "";
        if (!rawText) {
          if (dom.importDialogError) {
            dom.importDialogError.textContent =
              "Select a JSON backup file or paste backup JSON first.";
            dom.importDialogError.hidden = false;
          }
          return;
        }
        const imported = importStateJson(rawText);
        if (!imported.ok) {
          if (dom.importDialogError) {
            dom.importDialogError.textContent = imported.error;
            dom.importDialogError.hidden = false;
          }
          return;
        }

        appState = imported.state;
        if (imported.health) storageHealth = imported.health;
        if (imported.notice !== undefined) storageNotice = imported.notice;
        applyTheme(appState.theme);
        renderStorageHealth();
        if (lastPickResult) renderPickerSpotlight(lastPickResult);
        renderDirectory();
        renderSavedSection();
        dom.importDialog.close("confirm");

        const warningText =
          imported.warnings && imported.warnings.length > 0
            ? ` Imported with ${imported.warnings.length} cleanup note${imported.warnings.length === 1 ? "" : "s"}: ${imported.warnings.slice(0, 3).join(" ")}`
            : "";
        const msg = `Backup imported successfully.${warningText}`;
        setBackupFeedback(msg, imported.warnings.length > 0 ? "warning" : "success");
        announce(msg);
      });
    }

    // Native <dialog> for Confirmed Reset
    if (dom.openResetDialogBtn && dom.resetDialog) {
      dom.openResetDialogBtn.addEventListener("click", () => {
        lastResetTrigger = document.activeElement;
        dom.resetDialog.showModal();
        // Focus Cancel initially to protect against accidental destructive reset
        if (dom.resetCancelBtn) dom.resetCancelBtn.focus();
      });

      dom.resetDialog.addEventListener("close", () => {
        if (lastResetTrigger && typeof lastResetTrigger.focus === "function") {
          lastResetTrigger.focus();
        }
      });
    }

    if (dom.resetCancelBtn && dom.resetDialog) {
      dom.resetCancelBtn.addEventListener("click", () => {
        dom.resetDialog.close("cancel");
      });
    }

    if (dom.resetConfirmBtn && dom.resetDialog) {
      dom.resetConfirmBtn.addEventListener("click", () => {
        const result = resetState({ confirmed: true });
        appState = result.state;
        storageHealth = result.health || "available";
        storageNotice = result.notice || null;
        openNoteKeys = new Set();
        applyTheme(appState.theme);
        renderStorageHealth();
        if (lastPickResult) renderPickerSpotlight(lastPickResult);
        renderDirectory();
        renderSavedSection();
        dom.resetDialog.close("confirm");
        setBackupFeedback(
          "All saved Conway data in this browser has been reset to defaults.",
          "success"
        );
        announce("All saved Explore Conway data has been reset.");
      });
    }
  }

  async function boot() {
    try {
      await loadCatalog();
    } catch (error) {
      renderGlobalBanner(
        `Could not load Conway venue catalog (${error instanceof Error ? error.message : "network error"}). Check your connection and try again.`,
        "error",
        () => {
          renderGlobalBanner(null);
          boot();
        }
      );
      if (dom.directoryCount) {
        dom.directoryCount.textContent = "Venue catalog failed to load.";
      }
      if (dom.pickerSpotlight) {
        dom.pickerSpotlight.replaceChildren(
          el("p", {
            className: "spotlight-empty",
            textContent: "Venue catalog failed to load.",
          })
        );
      }
      return;
    }

    categoryLabelMap = new Map(getCategories().map((c) => [c.id, c.label]));
    pickerGroupMap = new Map(getPickerGroups().map((g) => [g.id, g]));

    const loaded = loadState();
    appState = loaded.state;
    storageHealth = loaded.health;
    storageNotice = loaded.notice;

    applyTheme(appState.theme);
    renderMetaTransparency();
    renderStorageHealth();
    mountPickerChips();
    mountDirectoryCategoryChips();
    runRandomPick({ announceResult: false });
    renderDirectory({ announceCount: false });
    renderSavedSection();
  }

  wireDemoTelemetry();
  wireEvents();
  await boot();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initApp();
    });
  } else {
    initApp();
  }
}
