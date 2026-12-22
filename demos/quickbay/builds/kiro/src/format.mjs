// Pure display helpers shared by the UI and unit tests. No DOM access.
import { formatMinutes } from "./catalog.mjs";

export const STATUS_LABELS = Object.freeze({
  scheduled: "Scheduled",
  "checked-in": "Checked In",
  "in-bay": "In Bay",
  ready: "Ready",
  completed: "Completed",
  "no-show": "No-Show",
  cancelled: "Cancelled",
});

export const ACTION_LABELS = Object.freeze({
  "checked-in": "Check In",
  "in-bay": "Move to Bay",
  ready: "Mark Ready",
  completed: "Complete",
});

export const STATUS_ICONS = Object.freeze({
  scheduled: "circle",
  "checked-in": "user",
  "in-bay": "wrench",
  ready: "triangle",
  completed: "check",
  "no-show": "x",
  cancelled: "slash",
});

/** Formats a Date using its local calendar fields as YYYY-MM-DD. */
export function localIsoDate(date = new Date()) {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatUsd(amount) {
  return `$${Number(amount || 0).toLocaleString("en-US")}`;
}

export function timeRange(appt) {
  return `${formatMinutes(appt.startMin)} to ${formatMinutes(appt.startMin + appt.durationMin)}`;
}

export function vehicleLabel(appt) {
  return `${appt.vehicleYear} ${appt.vehicleMake} ${appt.vehicleModel}`;
}

export function formatDateLong(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}
