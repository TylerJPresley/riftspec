(() => {
  const root = document.documentElement;
  const header = document.querySelector(".site-header");
  const themeBtn = document.querySelector("[data-theme-toggle]");
  const menuBtn = document.querySelector("[data-menu-toggle]");
  const nav = document.querySelector("#site-nav");

  const ICON_SUN =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="3.5"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"/></svg>';
  const ICON_MOON =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.2 12.6A6.8 6.8 0 0 1 7.4 3.8a6.8 6.8 0 1 0 8.8 8.8Z"/></svg>';

  const updateThemeLabel = () => {
    if (!themeBtn) return;
    const isLight = root.getAttribute("data-theme") === "light";
    themeBtn.innerHTML = isLight ? `${ICON_MOON}<span>Dark</span>` : `${ICON_SUN}<span>Light</span>`;
    themeBtn.setAttribute("aria-label", isLight ? "Switch to dark mode" : "Switch to light mode");
  };

  if (themeBtn) {
    updateThemeLabel();
    themeBtn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      root.setAttribute("data-theme", next);
      try {
        localStorage.setItem("riftspec-theme", next);
      } catch {}
      updateThemeLabel();
    });
  }

  const ICON_OPEN =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>';
  const ICON_CLOSE =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>';

  const setMenuOpen = (open) => {
    if (!header || !menuBtn) return;
    header.classList.toggle("is-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
    menuBtn.innerHTML = open ? ICON_CLOSE : ICON_OPEN;
  };

  if (header && menuBtn && nav) {
    setMenuOpen(false);
    menuBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      setMenuOpen(!header.classList.contains("is-open"));
    });
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) setMenuOpen(false);
    });
    document.addEventListener("click", (event) => {
      if (header.classList.contains("is-open") && !header.contains(event.target)) {
        setMenuOpen(false);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && header.classList.contains("is-open")) {
        setMenuOpen(false);
        menuBtn.focus();
      }
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 720 && header.classList.contains("is-open")) {
        setMenuOpen(false);
      }
    });
  }

  for (const pre of document.querySelectorAll("pre")) {
    if (pre.hasAttribute("data-no-copy")) continue;
    const code = pre.querySelector("code");
    if (!code) continue;
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copy-btn";
    copy.textContent = "Copy";
    copy.setAttribute("aria-label", "Copy code snippet");
    copy.setAttribute("aria-live", "polite");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent.trim());
        copy.textContent = "Copied";
        copy.setAttribute("aria-label", "Copied code snippet");
        setTimeout(() => {
          copy.textContent = "Copy";
          copy.setAttribute("aria-label", "Copy code snippet");
        }, 1400);
      } catch {
        copy.textContent = "Failed";
        copy.setAttribute("aria-label", "Failed to copy code snippet");
        setTimeout(() => {
          copy.textContent = "Copy";
          copy.setAttribute("aria-label", "Copy code snippet");
        }, 1400);
      }
    });
    const host = pre.parentElement && pre.parentElement.classList.contains("code-block") ? pre.parentElement : pre;
    host.appendChild(copy);
  }

  for (const shell of document.querySelectorAll("[data-tabs]")) {
    const buttons = Array.from(shell.querySelectorAll("[role='tab']"));
    const panels = Array.from(shell.querySelectorAll("[role='tabpanel']"));
    const activate = (btn) => {
      const targetId = btn.getAttribute("data-tab");
      for (const b of buttons) {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
        b.tabIndex = active ? 0 : -1;
      }
      for (const p of panels) {
        const active = p.id === targetId;
        p.classList.toggle("is-active", active);
        p.hidden = !active;
      }
    };
    const initial = buttons.find((b) => b.getAttribute("aria-selected") === "true") || buttons[0];
    if (initial) activate(initial);
    for (const btn of buttons) {
      btn.addEventListener("click", () => activate(btn));
      btn.addEventListener("keydown", (event) => {
        const idx = buttons.indexOf(btn);
        let next = null;
        if (event.key === "ArrowRight") {
          next = buttons[(idx + 1) % buttons.length];
        } else if (event.key === "ArrowLeft") {
          next = buttons[(idx - 1 + buttons.length) % buttons.length];
        } else if (event.key === "Home") {
          next = buttons[0];
        } else if (event.key === "End") {
          next = buttons[buttons.length - 1];
        }
        if (next) {
          event.preventDefault();
          activate(next);
          next.focus();
        }
      });
    }
  }

  const simRoot = document.querySelector("[data-drift-sim]");
  if (simRoot) {
    const STATES = {
      chat: {
        1: {
          headline: "Chat-Driven · Day 1",
          badge: "LOOKS FAST",
          badgeTone: "amber",
          spec: { pct: 84, text: "Fresh · held in chat", tone: "accent" },
          context: { pct: 84, text: "Open · short thread", tone: "green" },
          trust: { pct: 78, text: "Fair · simple prototype", tone: "accent" },
          speaker: "agent>",
          log: "\"Scaffolded the prototype in two prompts. Everything runs locally!\"",
        },
        14: {
          headline: "Chat-Driven · Day 14",
          badge: "SILENT DRIFT",
          badgeTone: "amber",
          spec: { pct: 44, text: "Degrading · buried in scrollback", tone: "amber" },
          context: { pct: 46, text: "Crowded · growing rules file", tone: "amber" },
          trust: { pct: 42, text: "Mixed · 2 unasked refactors", tone: "amber" },
          speaker: "agent>",
          log: "\"Assumed team RBAC roles and rewrote auth middleware while fixing checkout.\"",
        },
        30: {
          headline: "Chat-Driven · Day 30",
          badge: "HIGH DRIFT",
          badgeTone: "danger",
          spec: { pct: 16, text: "Low · PRD frozen 26d ago", tone: "danger" },
          context: { pct: 22, text: "Squeezed · 48k prompt bloat", tone: "amber" },
          trust: { pct: 18, text: "Low · self-approved", tone: "danger" },
          speaker: "agent>",
          log: "\"Adjusted the failing auth assertion so tests pass. Ready to merge!\"",
        },
      },
      riftspec: {
        1: {
          headline: "Spec-Led (Riftspec) · Day 1",
          badge: "LIGHT ON-RAMP",
          badgeTone: "green",
          spec: { pct: 90, text: "Clear · 1-page Vision + gaps", tone: "green" },
          context: { pct: 88, text: "Open · ~5k Ring 1", tone: "green" },
          trust: { pct: 88, text: "Strong · Small Work / spike/*", tone: "green" },
          speaker: "architect>",
          log: "\"Found 2 Not supplied: limits in rsb-vision.md—confirm before planning?\"",
        },
        14: {
          headline: "Spec-Led (Riftspec) · Day 14",
          badge: "TRACEABLE CASCADE",
          badgeTone: "green",
          spec: { pct: 92, text: "Synced · --impact traced", tone: "green" },
          context: { pct: 84, text: "Open · Ring 2 on trigger", tone: "green" },
          trust: { pct: 92, text: "Strong · scoped TDD + gate", tone: "green" },
          speaker: "planner>",
          log: "\"vision-3.2 changed → only Folders & tests in scope. 5 other parts untouched.\"",
        },
        30: {
          headline: "Spec-Led (Riftspec) · Day 30",
          badge: "VERIFIED PASS",
          badgeTone: "green",
          spec: { pct: 94, text: "High · living spec synced", tone: "green" },
          context: { pct: 84, text: "Open · ~5k Ring 1, no bloat", tone: "green" },
          trust: { pct: 94, text: "Verified · cold review PASS", tone: "green" },
          speaker: "reviewer>",
          log: "\"Cold diff matches vision-3.2, tests intact, scope clean — PASS (awaiting merge).\"",
        },
      },
    };

    let currentMode = "chat";
    let currentDay = "30";
    const modeBtns = Array.from(simRoot.querySelectorAll("[data-sim-mode]"));
    const dayBtns = Array.from(simRoot.querySelectorAll("[data-sim-day]"));
    const headlineEl = simRoot.querySelector("[data-sim-headline]");
    const badgeEl = simRoot.querySelector("[data-sim-badge]");
    const speakerEl = simRoot.querySelector("[data-sim-speaker]");
    const logEl = simRoot.querySelector("[data-sim-log]");

    const render = () => {
      const s = STATES[currentMode][currentDay];
      if (!s) return;
      for (const b of modeBtns) {
        const active = b.getAttribute("data-sim-mode") === currentMode;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      }
      for (const b of dayBtns) {
        const active = b.getAttribute("data-sim-day") === currentDay;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      }
      headlineEl.textContent = s.headline;
      badgeEl.textContent = s.badge;
      badgeEl.className = `sim-pill sim-pill--${s.badgeTone}`;
      for (const key of ["spec", "context", "trust"]) {
        const valEl = simRoot.querySelector(`[data-sim-val="${key}"]`);
        const barEl = simRoot.querySelector(`[data-sim-bar="${key}"]`);
        if (valEl) valEl.textContent = s[key].text;
        if (barEl) {
          barEl.style.width = `${s[key].pct}%`;
          barEl.className = `sim-fill sim-fill--${s[key].tone}`;
        }
      }
      speakerEl.textContent = s.speaker;
      logEl.textContent = s.log;
    };

    for (const b of modeBtns) {
      b.addEventListener("click", () => {
        currentMode = b.getAttribute("data-sim-mode");
        render();
      });
    }
    for (const b of dayBtns) {
      b.addEventListener("click", () => {
        currentDay = b.getAttribute("data-sim-day");
        render();
      });
    }
  }

  const layerRoot = document.querySelector("[data-layer-zoom]");
  if (layerRoot) {
    const LAYERS = {
      vision: {
        headline: "Layer 1 · Vision (rsb-vision.md)",
        badge: "HIGHEST ZOOM",
        badgeTone: "accent",
        question: "Why does this exist and what counts as success?",
        cites: "None (root of truth; cited by Structure & Detail)",
        cascade: "Changes here cascade mechanically via --impact to Layers 2 & 3",
        speaker: "vision-3.1>",
        log: "Given the keeper has a commitment in mind, when they write it down in a few seconds, then it is saved.",
      },
      structure: {
        headline: "Layer 2 · Structure (rsb-structure.md)",
        badge: "PARTS & SEAMS",
        badgeTone: "amber",
        question: "What are the parts, seams, and end-to-end scenario paths?",
        cites: "Inward only → cites Layer 1 (e.g., Realizes vision-3.1)",
        cascade: "Changes here trace into affected Layer 3 part rules only",
        speaker: "structure-6.1>",
        log: "Realizes vision-3.1. Keeper enters commitment via Access → stored durably in Ledger.",
      },
      detail: {
        headline: "Layer 3 · Detail (rsb-detail-ledger.md)",
        badge: "ISOLATED PER PART",
        badgeTone: "green",
        question: "How does one specific part enforce rules, states, and limits?",
        cites: "Inward only → cites Layer 1 & Layer 2 (never sideways)",
        cascade: "Edits stay local inside Ledger and never leak upward",
        speaker: "detail.ledger-4.1>",
        log: "Realizes vision-3.1. Ledger saves the commitment as active and confirms it is saved before the keeper looks away.",
      },
    };
    const btns = Array.from(layerRoot.querySelectorAll("[data-layer-btn]"));
    const headlineEl = layerRoot.querySelector("[data-layer-headline]");
    const badgeEl = layerRoot.querySelector("[data-layer-badge]");
    const qEl = layerRoot.querySelector("[data-layer-q]");
    const citesEl = layerRoot.querySelector("[data-layer-cites]");
    const cascadeEl = layerRoot.querySelector("[data-layer-cascade]");
    const speakerEl = layerRoot.querySelector("[data-layer-speaker]");
    const logEl = layerRoot.querySelector("[data-layer-log]");

    for (const btn of btns) {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-layer-btn");
        const s = LAYERS[key];
        if (!s) return;
        for (const b of btns) {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        }
        headlineEl.textContent = s.headline;
        badgeEl.textContent = s.badge;
        badgeEl.className = `sim-pill sim-pill--${s.badgeTone}`;
        qEl.textContent = s.question;
        citesEl.textContent = s.cites;
        cascadeEl.textContent = s.cascade;
        speakerEl.textContent = s.speaker;
        logEl.textContent = s.log;
      });
    }
  }

  const laneRoot = document.querySelector("[data-lane-sim]");
  if (laneRoot) {
    const LANES = {
      spike: {
        headline: "Spike Lane (spike/*)",
        badge: "EXPLORATION",
        badgeTone: "amber",
        fit: "Throwaway prototypes, messy experiments, and proving feasibility",
        roles: "No plan or review ceremony required while exploring",
        guard: "push.mjs hard-refuses pushing spike/* — extract clean work or discard",
        speaker: "push.mjs>",
        log: "push: REFUSED [spike] spike/try-cache is a throwaway spike branch; rebuild on feature/<slug>.",
      },
      small: {
        headline: "Small Work (1–2 files)",
        badge: "FAST PATH",
        badgeTone: "accent",
        fit: "Targeted bug fixes or doc alignment with 0 rule, limit, or blueprint changes",
        roles: "Director executes directly with test-first discipline",
        guard: "node gate.mjs must pass with zero weakened assertions",
        speaker: "gate.mjs>",
        log: "steering lint OK · all tests pass · gate: all checks passed.",
      },
      planned: {
        headline: "Planned Work (Multi-Session)",
        badge: "FULL 5-STAGE LOOP",
        badgeTone: "green",
        fit: "Features spanning files, sessions, blueprints, or team compliance policies",
        roles: "Architect → Planner → Implementer ║ Blind Reviewer → Documenter",
        guard: "verify-plan.mjs enforces branch-sync, scope-sync, drift nudge & cold PASS",
        speaker: "verify-plan.mjs>",
        log: "PASS branch-sync · PASS scope-sync · PASS review-verdict (4/4 criteria).",
      },
    };
    const btns = Array.from(laneRoot.querySelectorAll("[data-lane-btn]"));
    const headlineEl = laneRoot.querySelector("[data-lane-headline]");
    const badgeEl = laneRoot.querySelector("[data-lane-badge]");
    const fitEl = laneRoot.querySelector("[data-lane-fit]");
    const rolesEl = laneRoot.querySelector("[data-lane-roles]");
    const guardEl = laneRoot.querySelector("[data-lane-guard]");
    const speakerEl = laneRoot.querySelector("[data-lane-speaker]");
    const logEl = laneRoot.querySelector("[data-lane-log]");

    for (const btn of btns) {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-lane-btn");
        const s = LANES[key];
        if (!s) return;
        for (const b of btns) {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        }
        headlineEl.textContent = s.headline;
        badgeEl.textContent = s.badge;
        badgeEl.className = `sim-pill sim-pill--${s.badgeTone}`;
        fitEl.textContent = s.fit;
        rolesEl.textContent = s.roles;
        guardEl.textContent = s.guard;
        speakerEl.textContent = s.speaker;
        logEl.textContent = s.log;
      });
    }
  }
})();
