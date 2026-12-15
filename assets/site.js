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

  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reducedMotion) {
    root.classList.add("has-motion");
  }

  const triggerSwap = (el) => {
    if (!el || reducedMotion) return;
    el.classList.remove("is-swapping");
    void el.offsetWidth;
    el.classList.add("is-swapping");
  };

  /* Reading progress hairline in sticky header */
  if (header) {
    const progressEl = document.createElement("div");
    progressEl.className = "read-progress";
    progressEl.setAttribute("aria-hidden", "true");
    header.appendChild(progressEl);
    let ticking = false;
    const updateProgress = () => {
      ticking = false;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      progressEl.style.transform = `scaleX(${ratio})`;
    };
    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(updateProgress);
        }
      },
      { passive: true }
    );
    window.addEventListener("resize", updateProgress, { passive: true });
    updateProgress();
  }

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
          context: { pct: 91, text: "Open · ~3.4k Ring 1", tone: "green" },
          trust: { pct: 88, text: "Strong · Small / Quick / spike/*", tone: "green" },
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
          context: { pct: 88, text: "Open · ~3.4k Ring 1, no bloat", tone: "green" },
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
    const bodyEl = simRoot.querySelector(".sim-body");
    const headlineEl = simRoot.querySelector("[data-sim-headline]");
    const badgeEl = simRoot.querySelector("[data-sim-badge]");
    const speakerEl = simRoot.querySelector("[data-sim-speaker]");
    const logEl = simRoot.querySelector("[data-sim-log]");

    const render = (animate = true) => {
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
      if (animate) triggerSwap(bodyEl);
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

    /* Auto-tour playback showing Day 1 -> Day 30 drift vs Spec-Led recovery (pauses on user interaction) */
    const TOUR_STEPS = [
      { mode: "riftspec", day: "30", ms: 4500 },
      { mode: "chat", day: "1", ms: 4500 },
      { mode: "chat", day: "14", ms: 4500 },
      { mode: "chat", day: "30", ms: 4500 },
    ];
    let tourIdx = 0;
    let tourTimer = null;
    let tourPlaying = !reducedMotion;
    let tourHoverPaused = false;
    let tourFill = null;
    let autoBtn = null;

    const restartRail = (ms) => {
      if (!tourFill) return;
      tourFill.classList.remove("is-running");
      tourFill.style.setProperty("--tour-dur", `${ms}ms`);
      void tourFill.offsetWidth;
      if (tourPlaying && !tourHoverPaused) {
        tourFill.classList.add("is-running");
      }
    };

    const syncAutoBtn = () => {
      if (!autoBtn) return;
      const active = tourPlaying && !tourHoverPaused;
      autoBtn.classList.toggle("is-playing", active);
      autoBtn.setAttribute("aria-pressed", String(tourPlaying));
      autoBtn.innerHTML = tourPlaying
        ? '<span class="sim-auto-dot" aria-hidden="true"></span>Auto'
        : '<span class="sim-auto-dot" aria-hidden="true"></span>Paused';
    };

    const scheduleNext = (delayMs) => {
      clearTimeout(tourTimer);
      if (!tourPlaying || tourHoverPaused) {
        if (tourFill) tourFill.classList.remove("is-running");
        return;
      }
      if (bodyEl) bodyEl.setAttribute("aria-live", "off");
      restartRail(delayMs);
      tourTimer = setTimeout(() => {
        if (bodyEl) bodyEl.setAttribute("aria-live", "off");
        const step = TOUR_STEPS[tourIdx];
        currentMode = step.mode;
        currentDay = step.day;
        render(true);
        tourIdx = (tourIdx + 1) % TOUR_STEPS.length;
        scheduleNext(step.ms);
      }, delayMs);
    };

    const stopTourByUser = () => {
      if (!tourPlaying) return;
      tourPlaying = false;
      clearTimeout(tourTimer);
      if (tourFill) tourFill.classList.remove("is-running");
      syncAutoBtn();
    };

    if (!reducedMotion && bodyEl) {
      bodyEl.setAttribute("aria-live", "off");
      const rail = document.createElement("div");
      rail.className = "sim-tour-rail";
      rail.setAttribute("aria-hidden", "true");
      tourFill = document.createElement("div");
      tourFill.className = "sim-tour-fill";
      rail.appendChild(tourFill);
      bodyEl.prepend(rail);

      const simTop = simRoot.querySelector(".sim-top");
      const modeGroup = simRoot.querySelector(".sim-mode-group");
      if (simTop && modeGroup) {
        autoBtn = document.createElement("button");
        autoBtn.type = "button";
        autoBtn.className = "sim-auto-btn is-playing";
        autoBtn.setAttribute("aria-label", "Toggle automatic comparison tour");
        autoBtn.addEventListener("click", () => {
          tourPlaying = !tourPlaying;
          tourHoverPaused = false;
          syncAutoBtn();
          if (tourPlaying) {
            bodyEl.setAttribute("aria-live", "off");
            scheduleNext(4500);
          } else {
            clearTimeout(tourTimer);
            if (tourFill) tourFill.classList.remove("is-running");
          }
        });
        const controlsWrap = document.createElement("div");
        controlsWrap.className = "sim-tour-controls";
        simTop.insertBefore(controlsWrap, modeGroup);
        controlsWrap.appendChild(autoBtn);
        controlsWrap.appendChild(modeGroup);
        syncAutoBtn();
      }

      simRoot.addEventListener("mouseenter", () => {
        if (!tourPlaying) return;
        tourHoverPaused = true;
        clearTimeout(tourTimer);
        if (tourFill) tourFill.classList.remove("is-running");
        syncAutoBtn();
      });
      simRoot.addEventListener("mouseleave", () => {
        if (!tourPlaying || !tourHoverPaused) return;
        tourHoverPaused = false;
        syncAutoBtn();
        scheduleNext(4500);
      });
      scheduleNext(4500);
    }

    for (const b of modeBtns) {
      b.addEventListener("click", () => {
        stopTourByUser();
        if (bodyEl) bodyEl.setAttribute("aria-live", "polite");
        currentMode = b.getAttribute("data-sim-mode");
        render(true);
      });
    }
    for (const b of dayBtns) {
      b.addEventListener("click", () => {
        stopTourByUser();
        if (bodyEl) bodyEl.setAttribute("aria-live", "polite");
        currentDay = b.getAttribute("data-sim-day");
        render(true);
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
    const bodyEl = layerRoot.querySelector(".sim-body");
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
        triggerSwap(bodyEl);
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
        log: "push: REFUSED [spike] spike/try-cache is a throwaway spike branch; crystallize into a blueprint and rebuild on feature/<slug>.",
      },
      small: {
        headline: "Small Work (1–2 files)",
        badge: "FAST PATH",
        badgeTone: "accent",
        fit: "Targeted bug fixes or doc alignment with 0 existing test, rule, limit, or blueprint changes",
        roles: "Director executes directly with fresh verification",
        guard: "node gate.mjs must pass with zero weakened assertions",
        speaker: "gate.mjs>",
        log: "steering lint OK (~3.4k tokens) · all tests pass · gate: all checks passed.",
      },
      quick: {
        headline: "Quick Change (3–6 files)",
        badge: "LIGHTWEIGHT LOOP",
        badgeTone: "accent",
        fit: "Bounded 3–6 file bugfixes or refactors (<= 2 test assertions) with 0 architecture or blueprint changes",
        roles: "5-line inline scope + RED→GREEN build ║ Lightweight Blind Reviewer diff check",
        guard: "node gate.mjs + test-diff.mjs (auto branch merge-base & WEAKENED scan)",
        speaker: "test-diff.mjs>",
        log: "M tests/parser.test.mjs +14 -2 · 0 WEAKENED · blind diff check PASS.",
      },
      planned: {
        headline: "Planned Work (Multi-Session)",
        badge: "FULL 5-STAGE LOOP",
        badgeTone: "green",
        fit: "Features spanning >6 files, new architecture, blueprints, permissions, or team compliance policies",
        roles: "Architect → Planner → Implementer ║ Blind Reviewer → Documenter",
        guard: "verify-plan.mjs enforces branch/scope-sync, Reviewed Commit freshness, Evidence Quality & auto test-diff.mjs",
        speaker: "verify-plan.mjs>",
        log: "PASS branch-sync · PASS scope-sync · PASS test-diff · PASS review-verdict (4/4 criteria).",
      },
    };
    const btns = Array.from(laneRoot.querySelectorAll("[data-lane-btn]"));
    const bodyEl = laneRoot.querySelector(".sim-body");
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
        triggerSwap(bodyEl);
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

  /* Scroll-triggered staggered reveals */
  if (!reducedMotion && "IntersectionObserver" in window) {
    const groups = [
      ".bento-grid > .bento-card",
      ".manifesto-list > .manifesto-row",
      ".grid-2 > .card",
      ".grid-3 > .card",
      ".fit-grid > .card",
      ".diagram-frame",
      ".timeline > .step",
    ];
    const seen = new Set();
    const targets = [];
    for (const selector of groups) {
      const nodes = Array.from(document.querySelectorAll(selector));
      nodes.forEach((node, idx) => {
        if (seen.has(node)) return;
        seen.add(node);
        node.setAttribute("data-reveal", "");
        node.style.setProperty("--reveal-delay", `${Math.min(idx, 4) * 75}ms`);
        targets.push(node);
      });
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" }
    );

    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.95) {
        el.removeAttribute("data-reveal");
        el.classList.add("is-visible");
      } else {
        observer.observe(el);
      }
    }
  }

  /* Living SVG Diagrams: animated signal pulses along flow connectors + concentric rings */
  if (!reducedMotion) {
    for (const svg of document.querySelectorAll("svg.diagram-svg")) {
      const connectors = Array.from(svg.querySelectorAll("line[marker-end], path[marker-end]"));
      connectors.forEach((el, idx) => {
        /* Skip tiny legend arrows at the very top of diagrams */
        if (el.tagName.toLowerCase() === "line" && Number(el.getAttribute("y1")) <= 28 && Number(el.getAttribute("y2")) <= 28) {
          return;
        }
        if (el.hasAttribute("stroke-dasharray")) {
          el.classList.add("svg-dash-flow");
        }
        let len = 0;
        try {
          if (typeof el.getTotalLength === "function") {
            len = el.getTotalLength();
          }
        } catch {
          len = 0;
        }
        if (len < 12 && el.tagName.toLowerCase() === "line") {
          const dx = Number(el.getAttribute("x2")) - Number(el.getAttribute("x1"));
          const dy = Number(el.getAttribute("y2")) - Number(el.getAttribute("y1"));
          len = Math.hypot(dx, dy);
        }
        if (len < 12) return;
        const pulse = el.cloneNode(false);
        pulse.removeAttribute("marker-end");
        pulse.removeAttribute("stroke-dasharray");
        pulse.setAttribute("aria-hidden", "true");
        pulse.classList.add("svg-flow-pulse");
        const strokeVal = el.getAttribute("stroke") || "var(--accent)";
        pulse.style.color = strokeVal;
        const comet = Math.max(10, Math.min(28, Math.round(len * 0.24)));
        pulse.setAttribute("stroke-dasharray", `${comet} ${Math.ceil(len + comet)}`);
        pulse.setAttribute("stroke-width", String(Number(el.getAttribute("stroke-width") || 1.6) + 0.7));
        const dur = Math.max(1.7, Math.min(3.8, len / 115 + 1.35));
        pulse.style.setProperty("--dash-start", `${Math.ceil(len + comet)}`);
        pulse.style.setProperty("--dash-dur", `${dur.toFixed(2)}s`);
        pulse.style.setProperty("--dash-delay", `${(idx * 0.28).toFixed(2)}s`);
        el.parentNode.insertBefore(pulse, el.nextSibling);
      });

      /* Concentric 3-ring radar pulse on Agent Framework page */
      const circles = Array.from(svg.querySelectorAll("circle[r]"));
      if (circles.length === 3) {
        const sorted = [...circles].sort((a, b) => Number(a.getAttribute("r")) - Number(b.getAttribute("r")));
        sorted[0].classList.add("svg-ring-core");
        sorted[2].classList.add("svg-ring-outer");
      }
    }

    /* Subtle pointer spotlight on tactile cards */
    for (const card of document.querySelectorAll(".bento-card, .card--interactive, .sim-card")) {
      card.addEventListener(
        "pointermove",
        (event) => {
          const rect = card.getBoundingClientRect();
          card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
          card.style.setProperty("--my", `${event.clientY - rect.top}px`);
        },
        { passive: true }
      );
    }
  }

  /* #5 Card 04: Same-Thread vs. Riftspec Cold Review diff catch */
  const reviewSim = document.querySelector("[data-review-sim]");
  if (reviewSim) {
    const RV_STATES = {
      self: {
        meta: "tests/auth.test.ts · SAME CONTEXT",
        line1: "- expect(res.status).toBe(403);",
        line2: "+ expect(res.status).toBeTruthy(); // fixed flaky check",
        tone: "danger",
        badge: "SELF-APPROVED ✓",
        note: 'agent> "Tests pass (also tweaked src/billing.ts). Ready to merge!"',
      },
      cold: {
        meta: "COLD DIFF · BLIND REVIEWER + SCRIPTS",
        line1: "test-diff.mjs> WEAKENED tests/auth.test.ts: removed assertion",
        line2: "verify-plan.mjs> FAIL scope-sync: src/billing.ts outside plan Scope:",
        tone: "green",
        badge: "CAUGHT · FAIL",
        note: 'reviewer> "FAIL — restore 403 assertion and revert out-of-scope billing edit."',
      },
    };
    const btns = Array.from(reviewSim.querySelectorAll("[data-rv-mode]"));
    const bodyEl = reviewSim.querySelector(".rv-body");
    const metaEl = reviewSim.querySelector("[data-rv-meta]");
    const l1El = reviewSim.querySelector("[data-rv-line1]");
    const l2El = reviewSim.querySelector("[data-rv-line2]");
    const verdictEl = reviewSim.querySelector("[data-rv-verdict]");
    const badgeEl = reviewSim.querySelector("[data-rv-badge]");
    const noteEl = reviewSim.querySelector("[data-rv-note]");

    for (const btn of btns) {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-rv-mode");
        const s = RV_STATES[mode];
        if (!s) return;
        for (const b of btns) {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        }
        triggerSwap(bodyEl);
        metaEl.textContent = s.meta;
        l1El.textContent = s.line1;
        l2El.textContent = s.line2;
        verdictEl.className = `rv-verdict rv-verdict--${s.tone}`;
        badgeEl.textContent = s.badge;
        noteEl.textContent = s.note;
      });
    }
  }

  /* #2 Homepage: Interactive 2-Click Lane Picker */
  const lanePicker = document.querySelector("[data-lane-picker]");
  if (lanePicker) {
    let task = "planned";
    let harness = "native";
    const taskBtns = Array.from(lanePicker.querySelectorAll("[data-lp-task]"));
    const harnessBtns = Array.from(lanePicker.querySelectorAll("[data-lp-harness]"));
    const outEl = lanePicker.querySelector(".picker-output");
    const badgeEl = lanePicker.querySelector("[data-lp-badge]");
    const titleEl = lanePicker.querySelector("[data-lp-title]");
    const summaryEl = lanePicker.querySelector("[data-lp-summary]");
    const checksEl = lanePicker.querySelector("[data-lp-checks]");
    const reviewEl = lanePicker.querySelector("[data-lp-review]");
    const ctaEl = lanePicker.querySelector("[data-lp-cta]");

    const LANE_MAP = {
      script: {
        badge: "SKIP RIFTSPEC",
        tone: "accent",
        title: "Skip Riftspec — just write the script",
        summary: "For a quick, disposable one-off script, specs, plans, and formal reviews only slow you down. Keep it fast and simple.",
        checks: "None required",
        reviewNative: "No workflow overhead needed.",
        reviewSingle: "No workflow overhead needed.",
        ctaText: "When to Use vs. Skip ↓",
        ctaHref: "#fit",
      },
      spike: {
        badge: "SPIKE LANE (spike/*)",
        tone: "amber",
        title: "Use a throwaway Spike branch (spike/*)",
        summary: "Explore freely with zero plan or review ceremony while testing an idea. push.mjs blocks pushing spike/* to a remote so half-baked experiments never land on main.",
        checks: "<code>push.mjs</code> refuses remote pushes from <code>spike/*</code>",
        reviewNative: "None while prototyping; crystallize proven findings into a blueprint before rebuilding on <code>feature/&lt;slug&gt;</code>.",
        reviewSingle: "None while prototyping; crystallize proven findings into a blueprint before rebuilding on <code>feature/&lt;slug&gt;</code>.",
        ctaText: "See Right-Sized Lanes →",
        ctaHref: "/agent-framework/",
      },
      small: {
        badge: "SMALL WORK",
        tone: "accent",
        title: "Use Small Work (1–2 files, no plan file needed)",
        summary: "For focused fixes or doc alignment touching at most 2 code/test files with zero existing test, rule, limit, or blueprint changes, execute directly and verify fresh.",
        checks: "<code>node gate.mjs</code> (unit tests + lint, zero weakened assertions)",
        reviewNative: "Director executes directly and verifies with <code>gate.mjs</code> — no 5-stage ceremony.",
        reviewSingle: "Executes directly and verifies with <code>gate.mjs</code> — identical experience on single-agent tools.",
        ctaText: "Explore Agent Framework →",
        ctaHref: "/agent-framework/",
      },
      quick: {
        badge: "QUICK CHANGE",
        tone: "accent",
        title: "Use Quick Change (3–6 bounded files, lightweight review)",
        summary: "For routine 3–6 file bugfixes or refactors (or <= 2 modified test assertions) with zero architecture, blueprint, permission, or public API shifts: agree a 5-line inline scope, build test-first, and run a lightweight cold diff check.",
        checks: "<code>node gate.mjs</code> · <code>test-diff.mjs</code> (auto merge-base + <code>WEAKENED</code> scan)",
        reviewNative: "One lightweight fresh-context <code>riftspec-reviewer</code> diff check — no 6-section plan or mandatory worktree.",
        reviewSingle: "Hermes uses <code>delegate_task</code> when available; Codex and Gemini run all scripts and report <code>UNVERIFIED</code> if no subagent tool is present.",
        ctaText: "See All 4 Lanes →",
        ctaHref: "/agent-framework/",
      },
      planned: {
        badge: "PLANNED WORK",
        tone: "green",
        title: "Use Riftspec Agent Framework · Planned Work",
        summary: "Update the blueprint first, pin allowed files and acceptance criteria, build test-first in an isolated branch or worktree, and verify before merging.",
        checks: "<code>riftspec-blueprints-lint.mjs</code> · <code>verify-plan.mjs</code> · <code>test-diff.mjs</code> · <code>gate.mjs</code>",
        reviewNative: "Spawns a fresh-context <code>riftspec-reviewer</code> with zero builder narrative (PASS/FAIL).",
        reviewSingle: "Hermes uses <code>delegate_task</code> when available; Codex and Gemini run all deterministic scripts and report <code>UNVERIFIED: no subagent tool for fresh-context review</code> if no subagent tool is present.",
        ctaText: "See the 5-Stage Walkthrough →",
        ctaHref: "/agent-framework/",
      },
      doc: {
        badge: "BLUEPRINTS ONLY · EXTRACT + PUBLISH",
        tone: "accent",
        title: "Use Riftspec Blueprints standalone (no Agent Framework needed)",
        summary: "Extract cited intent from existing repos, RFPs, schemas, or notes into a lint-verified brief, author Vision, Structure, and optional Detail in plain Markdown with Not supplied: blanks, trace edits with --impact, and publish clean prose for Word or Google Docs.",
        checks: "<code>riftspec-blueprints-extract-inventory.mjs</code> · <code>riftspec-blueprints-extract-lint.mjs</code> · <code>riftspec-blueprints-lint.mjs</code> · <code>riftspec-blueprints-publish-lint.mjs</code>",
        reviewNative: "Try it on one existing repo or RFP in five minutes — drop <code>skills/riftspec-blueprints/</code> into your skills folder with zero code framework needed.",
        reviewSingle: "Works identically on Gemini, Codex, Hermes, or by hand — plain Markdown and Node.js 22+ scripts with zero lock-in.",
        ctaText: "Explore Riftspec Blueprints →",
        ctaHref: "/blueprints/",
      },
    };

    const renderPicker = () => {
      const s = LANE_MAP[task];
      if (!s) return;
      for (const b of taskBtns) {
        const active = b.getAttribute("data-lp-task") === task;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      }
      for (const b of harnessBtns) {
        const active = b.getAttribute("data-lp-harness") === harness;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      }
      triggerSwap(outEl);
      badgeEl.textContent = s.badge;
      badgeEl.className = `sim-pill sim-pill--${s.tone}`;
      titleEl.textContent = s.title;
      summaryEl.textContent = s.summary;
      checksEl.innerHTML = s.checks;
      reviewEl.innerHTML = harness === "native" ? s.reviewNative : s.reviewSingle;
      ctaEl.textContent = s.ctaText;
      ctaEl.setAttribute("href", s.ctaHref);
    };

    for (const b of taskBtns) {
      b.addEventListener("click", () => {
        task = b.getAttribute("data-lp-task");
        renderPicker();
      });
    }
    for (const b of harnessBtns) {
      b.addEventListener("click", () => {
        harness = b.getAttribute("data-lp-harness");
        renderPicker();
      });
    }
  }

  /* #1 Blueprints: Interactive --impact Cascade Explorer (real verified To-Do App outputs) */
  const impactRoot = document.querySelector("[data-impact-explorer]");
  if (impactRoot) {
    const TRACES = {
      "vision-3.1": {
        badge: "3 REACHED · 4 PARTS UNTOUCHED",
        tone: "amber",
        structureLabel: "structure-6.1",
        nodes: { vision: "source", structure: "hit", access: "hit", ledger: "hit", folders: "dim", timing: "dim", notifier: "dim", presence: "dim" },
        note: "Editing <code>vision-3.1</code> reopens <code>structure-6.1</code>, <code>Access</code>, and <code>Ledger</code>. The other four parts stay untouched.",
        cli: [
          "$ node skills/riftspec-blueprints/scripts/riftspec-blueprints-lint.mjs --impact vision-3.1 docs/blueprints/",
          "",
          "impact vision-3.1: defined in Layer 1, rsb-vision.md line 27",
          "vision-3.1",
          "  d1  rsb-structure.md line 50       Layer 2 > Scenario paths         structure-6.1",
          "  d1  rsb-detail-access.md line 28   Layer 3 > Access (part) > Rules  detail.access-4.1",
          "  d1  rsb-detail-ledger.md line 30   Layer 3 > Ledger (part) > Rules  detail.ledger-4.1",
          "INFO impact: 3 element(s) reached, deepest 1",
        ].join("\n"),
      },
      "vision-3.2": {
        badge: "2 REACHED · 5 PARTS UNTOUCHED",
        tone: "amber",
        structureLabel: "structure-6.2",
        nodes: { vision: "source", structure: "hit", access: "dim", ledger: "dim", folders: "hit", timing: "dim", notifier: "dim", presence: "dim" },
        note: "Editing <code>vision-3.2</code> (e.g., allowing tasks in multiple groupings) reaches only <code>structure-6.2</code> and <code>Folders</code>. Five other parts stay untouched.",
        cli: [
          "$ node skills/riftspec-blueprints/scripts/riftspec-blueprints-lint.mjs --impact vision-3.2 docs/blueprints/",
          "",
          "impact vision-3.2: defined in Layer 1, rsb-vision.md line 28",
          "vision-3.2",
          "  d1  rsb-structure.md line 51        Layer 2 > Scenario paths          structure-6.2",
          "  d1  rsb-detail-folders.md line 28   Layer 3 > Folders (part) > Rules  detail.folders-4.1",
          "INFO impact: 2 element(s) reached, deepest 1",
        ].join("\n"),
      },
      "vision-3.6": {
        badge: "2 REACHED · 5 PARTS UNTOUCHED",
        tone: "amber",
        structureLabel: "structure-6.6",
        nodes: { vision: "source", structure: "hit", access: "dim", ledger: "dim", folders: "dim", timing: "dim", notifier: "dim", presence: "hit" },
        note: "Editing <code>vision-3.6</code> (cross-device sync) traces strictly to <code>structure-6.6</code> and <code>Presence</code>. Five other parts stay untouched.",
        cli: [
          "$ node skills/riftspec-blueprints/scripts/riftspec-blueprints-lint.mjs --impact vision-3.6 docs/blueprints/",
          "",
          "impact vision-3.6: defined in Layer 1, rsb-vision.md line 32",
          "vision-3.6",
          "  d1  rsb-structure.md line 55         Layer 2 > Scenario paths           structure-6.6",
          "  d1  rsb-detail-presence.md line 29   Layer 3 > Presence (part) > Rules  detail.presence-4.1",
          "INFO impact: 2 element(s) reached, deepest 1",
        ].join("\n"),
      },
      "detail.ledger-4.1": {
        badge: "0 UPSTREAM HITS · LOCAL ONLY",
        tone: "green",
        structureLabel: "rsb-structure.md",
        nodes: { vision: "dim", structure: "dim", access: "dim", ledger: "local", folders: "dim", timing: "dim", notifier: "dim", presence: "dim" },
        note: "Editing <code>detail.ledger-4.1</code> stays 100% isolated inside <code>Ledger</code>. Because citations only point inward, Layer 3 edits never leak upward into Structure or Vision.",
        cli: [
          "$ node skills/riftspec-blueprints/scripts/riftspec-blueprints-lint.mjs --impact detail.ledger-4.1 docs/blueprints/",
          "",
          "impact detail.ledger-4.1: defined in Layer 3, rsb-detail-ledger.md line 30",
          "detail.ledger-4.1",
          "INFO impact: 0 element(s) reached, deepest 0",
        ].join("\n"),
      },
    };
    const btns = Array.from(impactRoot.querySelectorAll("[data-ie-id]"));
    const badgeEl = impactRoot.querySelector("[data-ie-badge]");
    const noteEl = impactRoot.querySelector("[data-ie-note]");
    const cliEl = impactRoot.querySelector("[data-ie-cli]");
    const structEl = impactRoot.querySelector('[data-ie-node="structure"]');

    for (const btn of btns) {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-ie-id");
        const t = TRACES[id];
        if (!t) return;
        for (const b of btns) {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        }
        badgeEl.textContent = t.badge;
        badgeEl.className = `sim-pill sim-pill--${t.tone}`;
        if (structEl) structEl.textContent = t.structureLabel;
        for (const [k, state] of Object.entries(t.nodes)) {
          const node = impactRoot.querySelector(`[data-ie-node="${k}"]`);
          if (node) node.className = `ie-chip is-${state}`;
        }
        noteEl.innerHTML = t.note;
        cliEl.textContent = t.cli;
      });
    }
  }

  /* #4a Agent Framework: Clickable 5-Stage Loop Role Boundary Inspector */
  const stageRoot = document.querySelector("[data-stage-inspector]");
  if (stageRoot) {
    const STAGES = {
      spec: {
        badge: "STAGE 1 · EXTRACT & INTENT",
        tone: "accent",
        role: "<code>riftspec-architect</code> (extracts existing sources and interviews you for missing answers)",
        allow: "<code>**/rsb-*.md</code>, <code>**/*blueprint*.md</code>, <code>questions.md</code>, and <code>_internal/research/findings/intent-brief-*.md</code>",
        deny: "Cannot guess <code>Not supplied:</code>; cannot edit source code, tests, or plans",
        gate: "<code>riftspec-blueprints-extract-inventory.mjs</code> · <code>riftspec-blueprints-extract-lint.mjs</code> · <code>riftspec-blueprints-lint.mjs --impact &lt;id&gt;</code>",
      },
      plan: {
        badge: "STAGE 2 · PIN SCOPE & CRITERIA",
        tone: "accent",
        role: "<code>riftspec-planner</code> (plus optional fresh-context plan red-team)",
        allow: "<code>_internal/plans/&lt;slug&gt;.md</code>, <code>&lt;slug&gt;.criteria</code>, and <code>_internal/proposals/**</code>",
        deny: "No shell execution, no source code edits, no test edits, no doc edits",
        gate: "<code>verify-plan.mjs --check</code> (flags syntax errors &amp; static-only criteria)",
      },
      build: {
        badge: "STAGE 3 · TEST-FIRST BUILD",
        tone: "accent",
        role: "<code>riftspec-implementer</code> (isolated branch or sibling git worktree)",
        allow: "Files inside plan <code>Scope:</code> / seam <code>Files:</code>, tests, and commits on <code>feature/&lt;slug&gt;</code>",
        deny: "Cannot edit blueprints, <code>AGENTS.md</code>, <code>README.md</code>, or <code>*.review.md</code>",
        gate: "<code>node gate.mjs</code> + <code>verify-plan.mjs</code> (enforces <code>branch-sync</code> &amp; <code>scope-sync</code>)",
      },
      review: {
        badge: "BLIND REVIEW · READ-ONLY",
        tone: "amber",
        role: "<code>riftspec-reviewer</code> (fresh context, zero builder explanation)",
        allow: "<code>_internal/plans/&lt;slug&gt;.review.md</code>, <code>.plan-review.md</code>, and scratch probes only",
        deny: "Read-only on source code, tests, blueprints, plans, and docs",
        gate: "<code>verify-plan.mjs --require-review</code> · <code>test-diff.mjs</code> · <code>gate.mjs</code>",
      },
      fail: {
        badge: "NO SELF-OVERRULING",
        tone: "amber",
        role: "Director routes defects back to <code>riftspec-implementer</code> or <code>riftspec-planner</code>",
        allow: "Builder fixes the real defect or sends a cold <code>file:line</code> citation back to Reviewer",
        deny: "Builder and Director can never edit <code>&lt;slug&gt;.review.md</code> or dismiss a <code>FAIL</code>",
        gate: "Two-Strike Rule stops repeated failed fixes; halts with <code>CONFLICT</code> after 3 rounds",
      },
      docs: {
        badge: "STAGE 5 · HUMAN MERGE",
        tone: "green",
        role: "<code>riftspec-documenter</code> + human merge approval",
        allow: "<code>README.md</code>, <code>CONTRIBUTING.md</code>, <code>CHANGELOG.md</code>, and <code>docs/**</code>",
        deny: "Cannot edit source code, tests, blueprints, or merge without your approval",
        gate: "<code>push.mjs --dry-run</code> (local squash-merge or <code>Merge: pr-required</code> PR)",
      },
    };
    const btns = Array.from(stageRoot.querySelectorAll("[data-st-key]"));
    const gridEl = stageRoot.querySelector(".inspector-grid");
    const badgeEl = stageRoot.querySelector("[data-st-badge]");
    const roleEl = stageRoot.querySelector("[data-st-role]");
    const allowEl = stageRoot.querySelector("[data-st-allow]");
    const denyEl = stageRoot.querySelector("[data-st-deny]");
    const gateEl = stageRoot.querySelector("[data-st-gate]");

    for (const btn of btns) {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-st-key");
        const s = STAGES[key];
        if (!s) return;
        for (const b of btns) {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        }
        triggerSwap(gridEl);
        badgeEl.textContent = s.badge;
        badgeEl.className = `sim-pill sim-pill--${s.tone}`;
        roleEl.innerHTML = s.role;
        allowEl.innerHTML = s.allow;
        denyEl.innerHTML = s.deny;
        gateEl.innerHTML = s.gate;
      });
    }
  }

  /* #4b Agent Framework: Clickable Concentric 3-Ring Inspector */
  const ringRoot = document.querySelector("[data-ring-inspector]");
  if (ringRoot) {
    const RINGS = {
      "1": {
        badge: "RING 1 · ~3.4K TOKENS (< 5K CAP)",
        tone: "amber",
        desc: "Plain file on disk: <code>templates/AGENTS.md</code> → appended inside a fenced <code>&lt;!-- RIFTSPEC:START --&gt;</code> block in your tool's root rules file (or <code>steering/riftspec.md</code> for Kiro), mechanically capped under 5,000 tokens by <code>steering-lint.mjs</code>. Zero background code—just Markdown rules.",
      },
      "2": {
        badge: "RING 2 · METADATA ONLY AT STARTUP",
        tone: "accent",
        desc: "Plain Markdown profiles &amp; skill headers: <code>agents/riftspec-*.md</code> (or <code>.json</code> for Kiro; 8 specialist roles, compiled per harness) and <code>skills/riftspec-*/SKILL.md</code> (6 skills, including Riftspec Blueprints v0.6.0). Bodies load only when triggered.",
      },
      "3": {
        badge: "RING 3 · 0 TOKENS UNTIL INVOKED",
        tone: "green",
        desc: "Sharded per-stage guides (<code>stage-1-discovery.md</code>..<code>stage-5-closeout.md</code>), starter templates, and zero-dependency Node.js check scripts inside <code>skills/riftspec-*/{references,assets,scripts}/</code> (<code>verify-plan.mjs</code>, <code>test-diff.mjs</code>, <code>worktree.mjs</code>, <code>hook-helper.mjs</code>, <code>audit.mjs</code>, <code>riftspec-blueprints-lint.mjs</code>, <code>riftspec-blueprints-extract-lint.mjs</code>) plus repo <code>scripts/links-check.mjs</code> in <code>gate.mjs</code>.",
      },
    };
    const circles = Array.from(ringRoot.querySelectorAll("[data-ring-pick]"));
    const rows = Array.from(ringRoot.querySelectorAll("[data-ring-row]"));
    const detailEl = ringRoot.querySelector(".ring-detail");
    const badgeEl = ringRoot.querySelector("[data-ring-badge]");
    const descEl = ringRoot.querySelector("[data-ring-desc]");

    const selectRing = (num) => {
      const r = RINGS[num];
      if (!r) return;
      for (const c of circles) {
        const active = c.getAttribute("data-ring-pick") === num;
        c.classList.toggle("is-selected", active);
        c.setAttribute("aria-pressed", String(active));
      }
      for (const row of rows) {
        const active = row.getAttribute("data-ring-row") === num;
        row.classList.toggle("is-selected", active);
        row.setAttribute("aria-pressed", String(active));
      }
      triggerSwap(detailEl);
      badgeEl.textContent = r.badge;
      badgeEl.className = `sim-pill sim-pill--${r.tone}`;
      descEl.innerHTML = r.desc;
    };

    for (const c of circles) {
      c.addEventListener("click", () => selectRing(c.getAttribute("data-ring-pick")));
      c.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectRing(c.getAttribute("data-ring-pick"));
        }
      });
    }
    for (const row of rows) {
      row.addEventListener("click", () => selectRing(row.getAttribute("data-ring-row")));
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectRing(row.getAttribute("data-ring-row"));
        }
      });
    }
  }

  /* #3 Agent Framework: Interactive "What Gets Installed" Harness File Inspector */
  const harnessRoot = document.querySelector("[data-harness-inspector]");
  if (harnessRoot) {
    const HARNESSES = {
      claude: {
        tier: "FULL NATIVE SUBAGENTS",
        tone: "green",
        tree: [
          "~/.claude/",
          "├── CLAUDE.md                  # fenced <!-- RIFTSPEC:START --> block appended only",
          "├── agents/riftspec-*.md       # 8 compiled Markdown specialist profiles",
          "├── skills/riftspec-*/         # 6 plain-Markdown skills + .mjs check scripts",
          "└── .riftspec-manifest.json    # tracks managed files for clean uninstall",
        ].join("\n"),
        untouched: "Everything you wrote above the Riftspec fence in <code>CLAUDE.md</code>, your own skills, MCP settings, and project repos.",
        review: "Deploys native <code>riftspec-*</code> specialist profiles for fresh-context cold review.",
        cmd: "node scripts/distribute.mjs --dry-run",
      },
      kiro: {
        tier: "FULL NATIVE SUBAGENTS + HOOKS",
        tone: "green",
        tree: [
          "~/.kiro/",
          "├── steering/riftspec.md              # dedicated Ring 1 steering file (~3.4k tokens)",
          "├── agents/riftspec-*.json            # 8 compiled specialist JSON configs (synced tool sets)",
          "├── skills/riftspec-*/                # 6 plain-Markdown skills + .mjs check scripts",
          "├── hooks/riftspec-handoff-start.json # loads _internal/handoff.md on start",
          "├── hooks/riftspec-guard-pretool.json # PreToolUse secret & destructive-git guard",
          "└── .riftspec-manifest.json           # tracks managed files for clean uninstall",
        ].join("\n"),
        untouched: "Your own steering files, custom agents, and any MCP tools added via <code>extraTools</code> (preserved on upgrade).",
        review: "Deploys native Kiro specialist JSON profiles with synced per-role tool sets (no shell tool on Planner) plus native SessionStart and PreToolUse guard hooks.",
        cmd: "node scripts/distribute.mjs --dry-run",
      },
      pi: {
        tier: "FULL NATIVE SUBAGENTS",
        tone: "green",
        tree: [
          "~/.pi/agent/",
          "├── AGENTS.md                  # fenced <!-- RIFTSPEC:START --> block appended only",
          "├── agents/riftspec-*.md       # 8 compiled Pi specialist profiles",
          "├── skills/riftspec-*/         # 6 plain-Markdown skills + .mjs check scripts",
          "└── .riftspec-manifest.json    # tracks managed files for clean uninstall",
        ].join("\n"),
        untouched: "Your existing rules above the fence in <code>AGENTS.md</code>, model configs, and local extensions.",
        review: "Deploys native Pi specialist profiles so local models run separate cold reviews.",
        cmd: "node scripts/distribute.mjs --dry-run",
      },
      qwen: {
        tier: "FULL NATIVE SUBAGENTS",
        tone: "green",
        tree: [
          "~/.qwen/",
          "├── QWEN.md                    # fenced <!-- RIFTSPEC:START --> block appended only",
          "├── agents/riftspec-*.md       # 8 compiled Qwen specialist profiles",
          "├── skills/riftspec-*/         # 6 plain-Markdown skills + .mjs check scripts",
          "└── .riftspec-manifest.json    # tracks managed files for clean uninstall",
        ].join("\n"),
        untouched: "Your existing rules above the fence in <code>QWEN.md</code>, settings, and personal skills.",
        review: "Deploys native Qwen specialist profiles for fresh-context cold review.",
        cmd: "node scripts/distribute.mjs --dry-run --targets qwen",
      },
      opencode: {
        tier: "FULL NATIVE SUBAGENTS",
        tone: "green",
        tree: [
          "~/.config/opencode/",
          "├── AGENTS.md                  # fenced <!-- RIFTSPEC:START --> block appended only",
          "├── agents/riftspec-*.md       # 8 compiled OpenCode specialist profiles",
          "├── skills/riftspec-*/         # 6 plain-Markdown skills + .mjs check scripts",
          "└── .riftspec-manifest.json    # tracks managed files for clean uninstall",
        ].join("\n"),
        untouched: "Your existing <code>AGENTS.md</code> rules above the fence, provider configs, and custom agents.",
        review: "Deploys native OpenCode specialist profiles for fresh-context cold review.",
        cmd: "node scripts/distribute.mjs --dry-run --targets opencode",
      },
      gemini: {
        tier: "ROOT RULES + SKILLS MODE",
        tone: "accent",
        tree: [
          "~/.gemini/",
          "├── GEMINI.md                  # fenced <!-- RIFTSPEC:START --> block appended only",
          "├── config/skills/riftspec-*/  # 6 plain-Markdown skills + .mjs check scripts",
          "└── .riftspec-manifest.json    # tracks managed files for clean uninstall",
        ].join("\n"),
        untouched: "Your existing <code>GEMINI.md</code> rules above the fence, auth, and other skills.",
        review: "Deploys root rules + skills (no <code>agents/</code> folder). If no subagent tool is present, Stage 4 runs scripts and reports <code>UNVERIFIED</code> honestly.",
        cmd: "node scripts/distribute.mjs --dry-run --targets gemini",
      },
      codex: {
        tier: "ROOT RULES + SKILLS MODE",
        tone: "accent",
        tree: [
          "~/.codex/",
          "├── AGENTS.md                  # fenced <!-- RIFTSPEC:START --> block appended only",
          "├── skills/riftspec-*/         # 6 plain-Markdown skills + .mjs check scripts",
          "└── .riftspec-manifest.json    # tracks managed files for clean uninstall",
        ].join("\n"),
        untouched: "Your existing <code>AGENTS.md</code> rules above the fence, Codex config, and auth.",
        review: "Deploys root rules + skills (no <code>agents/</code> folder). If no subagent tool is present, Stage 4 runs scripts and reports <code>UNVERIFIED</code> honestly.",
        cmd: "node scripts/distribute.mjs --dry-run --targets codex",
      },
      hermes: {
        tier: "ROOT RULES + SKILLS MODE",
        tone: "accent",
        tree: [
          "~/.hermes/",
          "├── SOUL.md                    # fenced <!-- RIFTSPEC:START --> block appended only",
          "├── skills/riftspec-*/         # 6 plain-Markdown skills + .mjs check scripts",
          "└── .riftspec-manifest.json    # tracks managed files for clean uninstall",
        ].join("\n"),
        untouched: "Your persona and rules above the fence in <code>SOUL.md</code> and your own Hermes skills.",
        review: "Deploys root rules + skills (uses <code>delegate_task</code> when available; otherwise runs scripts and reports <code>UNVERIFIED</code>).",
        cmd: "node scripts/distribute.mjs --dry-run --targets hermes",
      },
      custom: {
        tier: "CUSTOM OR PROJECT FOLDER",
        tone: "amber",
        tree: [
          "<your-folder>/",
          "├── AGENTS.md (or layout root) # fenced <!-- RIFTSPEC:START --> block appended only",
          "├── agents/riftspec-*.md       # included when layout supports subagents",
          "├── skills/riftspec-*/         # 6 plain-Markdown skills + .mjs check scripts",
          "└── .riftspec-manifest.json    # tracks managed files for clean --remove",
        ].join("\n"),
        untouched: "Every other file in the target folder; pass <code>--remove &lt;dir&gt;</code> anytime to cleanly strip only managed files.",
        review: "Matches whichever layout you infer or specify (<code>:kiro</code>, <code>:pi</code>, <code>:claude</code>, <code>:qwen</code>, <code>:opencode</code>, <code>:gemini</code>, <code>:codex</code>, <code>:hermes</code>, <code>:agents</code>, or <code>:agents-global</code>).",
        cmd: "node scripts/distribute.mjs --add ~/.config/my-agent:pi",
      },
    };
    const btns = Array.from(harnessRoot.querySelectorAll("[data-hi-key]"));
    const panelEl = harnessRoot.querySelector(".hi-panel");
    const tierEl = harnessRoot.querySelector("[data-hi-tier]");
    const treeEl = harnessRoot.querySelector("[data-hi-tree]");
    const untouchedEl = harnessRoot.querySelector("[data-hi-untouched]");
    const reviewEl = harnessRoot.querySelector("[data-hi-review]");
    const cmdEl = harnessRoot.querySelector("[data-hi-cmd]");

    for (const btn of btns) {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-hi-key");
        const h = HARNESSES[key];
        if (!h) return;
        for (const b of btns) {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        }
        triggerSwap(panelEl);
        tierEl.textContent = h.tier;
        tierEl.className = `sim-pill sim-pill--${h.tone}`;
        treeEl.textContent = h.tree;
        untouchedEl.innerHTML = h.untouched;
        reviewEl.innerHTML = h.review;
        cmdEl.textContent = h.cmd;
      });
    }
  }
})();
