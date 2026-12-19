import { getValidVenueIds } from "./catalog.mjs";

export const STORAGE_KEY = "explore-conway:v1";
export const HOST_THEME_KEY = "riftspec-v3-theme";
export const SCHEMA_VERSION = 1;

export const MAX_IMPORT_BYTES = 65536;
export const MAX_NOTE_LENGTH = 280;
export const MAX_COLLECTION_ENTRIES = 100;

export const VALID_THEMES = Object.freeze(["system", "dark", "light"]);

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const TEXT_ENCODER = new TextEncoder();

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isStorageLike(candidate) {
  return (
    candidate !== null &&
    typeof candidate === "object" &&
    typeof candidate.getItem === "function" &&
    typeof candidate.setItem === "function" &&
    typeof candidate.removeItem === "function"
  );
}

function resolveStorage(opts) {
  if (opts && Object.hasOwn(opts, "storage")) {
    return isStorageLike(opts.storage) ? opts.storage : null;
  }
  try {
    const candidate = globalThis.localStorage;
    return isStorageLike(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function toIdSet(input) {
  if (input instanceof Set) {
    return input;
  }
  if (Array.isArray(input)) {
    return new Set(input);
  }
  return null;
}

function resolveValidVenueIds(opts) {
  if (opts && Object.hasOwn(opts, "validVenueIds") && opts.validVenueIds !== undefined) {
    return toIdSet(opts.validVenueIds);
  }
  try {
    const ids = getValidVenueIds();
    const set = toIdSet(ids);
    if (set && set.size > 0) {
      return set;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidVenueId(venueId, validVenueIds) {
  if (typeof venueId !== "string" || venueId.length === 0 || FORBIDDEN_KEYS.has(venueId)) {
    return false;
  }
  if (validVenueIds !== null) {
    return validVenueIds.has(venueId);
  }
  return true;
}

function stripControlChars(value) {
  return value.replace(CONTROL_CHAR_RE, "");
}

function sanitizeNoteText(raw) {
  if (typeof raw !== "string") {
    return { text: "", truncated: false };
  }
  const cleaned = stripControlChars(raw).trim();
  if (cleaned.length > MAX_NOTE_LENGTH) {
    return { text: cleaned.slice(0, MAX_NOTE_LENGTH), truncated: true };
  }
  return { text: cleaned, truncated: false };
}

function defineSafeProp(target, key, value) {
  if (FORBIDDEN_KEYS.has(key)) {
    return;
  }
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function mapHostTheme(rawHostTheme) {
  if (typeof rawHostTheme !== "string") {
    return "system";
  }
  const normalized = rawHostTheme.trim().toLowerCase();
  if (normalized === "light" || normalized === "obsidian-light" || normalized === "riftspec-light") {
    return "light";
  }
  if (normalized === "dark" || normalized === "obsidian-dark" || normalized === "riftspec-dark") {
    return "dark";
  }
  return "system";
}

function readHostThemeSeed(storage) {
  try {
    return mapHostTheme(storage.getItem(HOST_THEME_KEY));
  } catch {
    return "system";
  }
}

function buildStorageErrorNotice(error, context) {
  if (error && error.name === "QuotaExceededError") {
    return "Browser storage quota exceeded; changes are kept in memory for this session only.";
  }
  if (context === "reset") {
    return "Browser storage is unavailable; in-memory session state has been reset.";
  }
  return "Browser storage is unavailable; changes are kept in memory for this session only.";
}

function cloneState(state) {
  const safe = isPlainObject(state) ? state : createDefaultState();
  const notes = {};
  if (isPlainObject(safe.notes)) {
    for (const key of Object.keys(safe.notes)) {
      if (Object.hasOwn(safe.notes, key) && !FORBIDDEN_KEYS.has(key) && typeof safe.notes[key] === "string") {
        defineSafeProp(notes, key, safe.notes[key]);
      }
    }
  }

  return {
    version: SCHEMA_VERSION,
    theme: VALID_THEMES.includes(safe.theme) ? safe.theme : "system",
    favorites: Array.isArray(safe.favorites) ? [...safe.favorites] : [],
    visited: Array.isArray(safe.visited) ? [...safe.visited] : [],
    notes,
  };
}

function sanitizeIdList(rawList, fieldName, validVenueIds, warnings) {
  if (rawList === undefined) {
    return [];
  }
  if (!Array.isArray(rawList)) {
    warnings.push(`Reset malformed "${fieldName}" collection to empty.`);
    return [];
  }

  const seen = new Set();
  const result = [];
  let capped = false;

  for (const item of rawList) {
    if (typeof item !== "string" || item.length === 0 || FORBIDDEN_KEYS.has(item)) {
      warnings.push(`Ignored invalid venue entry in "${fieldName}".`);
      continue;
    }
    if (!isValidVenueId(item, validVenueIds)) {
      warnings.push(`Pruned unknown venue ID "${item}" from "${fieldName}".`);
      continue;
    }
    if (seen.has(item)) {
      continue;
    }
    if (result.length >= MAX_COLLECTION_ENTRIES) {
      capped = true;
      continue;
    }
    seen.add(item);
    result.push(item);
  }

  if (capped) {
    warnings.push(`Capped "${fieldName}" at ${MAX_COLLECTION_ENTRIES} entries.`);
  }
  return result;
}

function sanitizeNotesMap(rawNotes, validVenueIds, warnings) {
  const cleanNotes = {};
  if (rawNotes === undefined) {
    return cleanNotes;
  }
  if (!isPlainObject(rawNotes)) {
    warnings.push('Reset malformed "notes" map to empty.');
    return cleanNotes;
  }

  let count = 0;
  let capped = false;

  for (const key of Object.keys(rawNotes)) {
    if (!Object.hasOwn(rawNotes, key) || FORBIDDEN_KEYS.has(key)) {
      continue;
    }
    if (!isValidVenueId(key, validVenueIds)) {
      warnings.push(`Pruned note for unknown venue ID "${key}".`);
      continue;
    }
    const rawValue = rawNotes[key];
    if (typeof rawValue !== "string") {
      warnings.push(`Ignored non-text note for "${key}".`);
      continue;
    }
    const { text, truncated } = sanitizeNoteText(rawValue);
    if (text.length === 0) {
      continue;
    }
    if (count >= MAX_COLLECTION_ENTRIES) {
      capped = true;
      continue;
    }
    if (truncated) {
      warnings.push(`Truncated note for "${key}" to ${MAX_NOTE_LENGTH} characters.`);
    }
    defineSafeProp(cleanNotes, key, text);
    count += 1;
  }

  if (capped) {
    warnings.push(`Capped "notes" at ${MAX_COLLECTION_ENTRIES} entries.`);
  }
  return cleanNotes;
}

function sanitizeStateObject(raw, opts = {}) {
  const warnings = [];
  const validVenueIds = resolveValidVenueIds(opts);

  let theme = "system";
  if (raw.theme !== undefined) {
    if (typeof raw.theme === "string" && VALID_THEMES.includes(raw.theme)) {
      theme = raw.theme;
    } else {
      warnings.push('Reset invalid "theme" preference to "system".');
    }
  }

  const favorites = sanitizeIdList(raw.favorites, "favorites", validVenueIds, warnings);
  const visited = sanitizeIdList(raw.visited, "visited", validVenueIds, warnings);
  const notes = sanitizeNotesMap(raw.notes, validVenueIds, warnings);

  // Unknown or legacy top-level keys (such as savedItineraries) are silently ignored.
  return {
    state: {
      version: SCHEMA_VERSION,
      theme,
      favorites,
      visited,
      notes,
    },
    warnings,
  };
}

function parseJsonStrict(rawJson) {
  return JSON.parse(rawJson, (key, value) => (FORBIDDEN_KEYS.has(key) ? undefined : value));
}

export function createDefaultState(theme = "system") {
  const validTheme = typeof theme === "string" && VALID_THEMES.includes(theme) ? theme : "system";
  return {
    version: SCHEMA_VERSION,
    theme: validTheme,
    favorites: [],
    visited: [],
    notes: {},
  };
}

export function loadState(opts = {}) {
  const storage = resolveStorage(opts);
  if (!storage) {
    return {
      state: createDefaultState(),
      health: "memory-only",
      notice: buildStorageErrorNotice(null, "load"),
    };
  }

  let raw = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (error) {
    return {
      state: createDefaultState(),
      health: "memory-only",
      notice: buildStorageErrorNotice(error, "load"),
    };
  }

  if (raw === null || raw === undefined || raw === "") {
    const seededTheme = readHostThemeSeed(storage);
    return {
      state: createDefaultState(seededTheme),
      health: "available",
      notice: null,
    };
  }

  const recoverToDefaults = (reason) => {
    const fallbackState = createDefaultState();
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(fallbackState));
      return {
        state: fallbackState,
        health: "recovered",
        notice: reason,
      };
    } catch (error) {
      return {
        state: fallbackState,
        health: "memory-only",
        notice: `${reason} ${buildStorageErrorNotice(error, "save")}`,
      };
    }
  };

  if (typeof raw !== "string" || TEXT_ENCODER.encode(raw).length > MAX_IMPORT_BYTES) {
    return recoverToDefaults("Saved data was corrupted and has been reset to defaults.");
  }

  let parsed;
  try {
    parsed = parseJsonStrict(raw);
  } catch {
    return recoverToDefaults("Saved data was corrupted and has been reset to defaults.");
  }

  if (!isPlainObject(parsed) || parsed.version !== SCHEMA_VERSION) {
    return recoverToDefaults(
      "Saved data had an unsupported format or version and has been reset to defaults.",
    );
  }

  const { state, warnings } = sanitizeStateObject(parsed, opts);
  if (warnings.length > 0) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
      return {
        state,
        health: "recovered",
        notice: `Sanitized saved data (${warnings.length} item${warnings.length === 1 ? "" : "s"} cleaned).`,
      };
    } catch (error) {
      return {
        state,
        health: "memory-only",
        notice: buildStorageErrorNotice(error, "save"),
      };
    }
  }

  return {
    state,
    health: "available",
    notice: null,
  };
}

export function saveState(state, opts = {}) {
  const { state: sanitized } = sanitizeStateObject(
    isPlainObject(state) ? state : createDefaultState(),
    opts,
  );
  const storage = resolveStorage(opts);
  if (!storage) {
    return {
      ok: false,
      state: sanitized,
      health: "memory-only",
      notice: buildStorageErrorNotice(null, "save"),
    };
  }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    return {
      ok: true,
      state: sanitized,
      health: "available",
      notice: null,
    };
  } catch (error) {
    return {
      ok: false,
      state: sanitized,
      health: "memory-only",
      notice: buildStorageErrorNotice(error, "save"),
    };
  }
}

function toggleCollectionEntry(state, field, venueId, opts = {}) {
  const next = cloneState(state);
  const validVenueIds = resolveValidVenueIds(opts);
  if (!isValidVenueId(venueId, validVenueIds)) {
    return next;
  }

  const current = next[field];
  if (current.includes(venueId)) {
    next[field] = current.filter((id) => id !== venueId);
    return next;
  }

  if (current.length >= MAX_COLLECTION_ENTRIES) {
    return next;
  }

  next[field] = [...current, venueId];
  return next;
}

export function toggleFavorite(state, venueId, opts = {}) {
  return toggleCollectionEntry(state, "favorites", venueId, opts);
}

export function toggleVisited(state, venueId, opts = {}) {
  return toggleCollectionEntry(state, "visited", venueId, opts);
}

export function setVenueNote(state, venueId, note, opts = {}) {
  const next = cloneState(state);
  const validVenueIds = resolveValidVenueIds(opts);
  if (!isValidVenueId(venueId, validVenueIds)) {
    return next;
  }

  const { text } = sanitizeNoteText(note == null ? "" : String(note));
  if (text.length === 0) {
    delete next.notes[venueId];
    return next;
  }

  if (!Object.hasOwn(next.notes, venueId) && Object.keys(next.notes).length >= MAX_COLLECTION_ENTRIES) {
    return next;
  }

  defineSafeProp(next.notes, venueId, text);
  return next;
}

export function setThemePreference(state, theme) {
  const next = cloneState(state);
  if (typeof theme === "string" && VALID_THEMES.includes(theme)) {
    next.theme = theme;
  }
  return next;
}

export function exportStateJson(state, opts = {}) {
  const { state: sanitized } = sanitizeStateObject(
    isPlainObject(state) ? state : createDefaultState(),
    opts,
  );
  return JSON.stringify(sanitized, null, 2);
}

export function importStateJson(rawJson, opts = {}) {
  if (typeof rawJson !== "string") {
    return { ok: false, error: "Backup payload must be a JSON string." };
  }

  const byteLength = TEXT_ENCODER.encode(rawJson).length;
  if (byteLength > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Backup exceeds the 64 KB (${MAX_IMPORT_BYTES.toLocaleString("en-US")}-byte) size limit.`,
    };
  }

  let parsed;
  try {
    parsed = parseJsonStrict(rawJson);
  } catch {
    return { ok: false, error: "Backup file is not valid JSON." };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: "Backup root must be a JSON object." };
  }

  if (parsed.version !== SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schema version (expected version ${SCHEMA_VERSION}).`,
    };
  }

  const { state, warnings } = sanitizeStateObject(parsed, opts);

  if (opts?.persist !== false) {
    const storage = resolveStorage(opts);
    if (storage) {
      const saved = saveState(state, opts);
      return {
        ok: true,
        state: saved.state,
        warnings,
        health: saved.health,
        notice: saved.notice,
      };
    }
  }

  return {
    ok: true,
    state,
    warnings,
  };
}

function readCurrentStateReadOnly(opts) {
  if (isPlainObject(opts?.currentState)) {
    return cloneState(opts.currentState);
  }
  const storage = resolveStorage(opts);
  if (!storage) {
    return createDefaultState();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (typeof raw !== "string" || raw.length === 0 || TEXT_ENCODER.encode(raw).length > MAX_IMPORT_BYTES) {
      return createDefaultState();
    }
    const parsed = parseJsonStrict(raw);
    if (!isPlainObject(parsed) || parsed.version !== SCHEMA_VERSION) {
      return createDefaultState();
    }
    return sanitizeStateObject(parsed, opts).state;
  } catch {
    return createDefaultState();
  }
}

export function resetState(opts = {}) {
  if (!opts || opts.confirmed !== true) {
    return {
      reset: false,
      state: readCurrentStateReadOnly(opts),
    };
  }

  const storage = resolveStorage(opts);
  if (!storage) {
    return {
      reset: true,
      state: createDefaultState(),
      health: "memory-only",
      notice: buildStorageErrorNotice(null, "reset"),
    };
  }

  try {
    storage.removeItem(STORAGE_KEY);
    return {
      reset: true,
      state: createDefaultState(),
      health: "available",
      notice: null,
    };
  } catch (error) {
    return {
      reset: true,
      state: createDefaultState(),
      health: "memory-only",
      notice: buildStorageErrorNotice(error, "reset"),
    };
  }
}
