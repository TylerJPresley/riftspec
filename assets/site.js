(() => {
  'use strict';

  const DARK_THEME = 'obsidian-dark';
  const LIGHT_THEME = 'obsidian-light';
  const THEME_KEY = 'riftspec-v3-theme';
  const MOTION_KEY = 'riftspec-v3-motion';
  const THEME_COLORS = {
    'obsidian-dark': '#0a0e14',
    'obsidian-light': '#f8fafc',
  };

  const root = document.documentElement;
  const liveRegion = document.getElementById('live-announcer');
  const reducedMotionQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const lightSchemeQuery = window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: light)')
    : null;

  // Suppresses animations on keyboard-initiated switches (emil-design-eng)
  let suppressNextSwapAnimation = false;

  function isMotionReduced() {
    return (
      root.getAttribute('data-motion') === 'paused' ||
      Boolean(reducedMotionQuery && reducedMotionQuery.matches)
    );
  }

  function announce(message) {
    if (!liveRegion) return;
    liveRegion.textContent = '';
    window.setTimeout(() => {
      liveRegion.textContent = message;
    }, 20);
  }

  function readStoredThemeMode() {
    try {
      const stored = window.localStorage.getItem(THEME_KEY);
      if (stored === 'light' || stored === LIGHT_THEME || stored === 'riftspec-light') return 'light';
      if (stored === 'dark' || stored === DARK_THEME || stored === 'riftspec-dark') return 'dark';
    } catch (_err) {
      // Ignore storage restrictions
    }
    return 'system';
  }

  function resolveTheme(mode) {
    const prefersLight = Boolean(lightSchemeQuery && lightSchemeQuery.matches);
    return mode === 'light' || (mode === 'system' && prefersLight)
      ? LIGHT_THEME
      : DARK_THEME;
  }

  function syncThemeMeta(theme) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && THEME_COLORS[theme]) {
      meta.setAttribute('content', THEME_COLORS[theme]);
    }
  }

  function applyTheme(theme, persist, suppressTransitions) {
    const valid = theme === LIGHT_THEME ? LIGHT_THEME : DARK_THEME;
    const isLight = valid === LIGHT_THEME;

    if (suppressTransitions) {
      root.classList.add('theme-switching');
    }

    root.setAttribute('data-theme', valid);
    root.style.colorScheme = isLight ? 'light' : 'dark';
    syncThemeMeta(valid);

    if (suppressTransitions) {
      void root.offsetHeight;
      root.classList.remove('theme-switching');
    }

    if (persist) {
      try {
        window.localStorage.setItem(THEME_KEY, isLight ? 'light' : 'dark');
      } catch (_err) {
        // Ignore storage restrictions
      }
    }

    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(isLight));
      btn.setAttribute(
        'aria-label',
        isLight ? 'Switch to dark theme' : 'Switch to light theme'
      );
      const sun = btn.querySelector('[data-icon-sun]');
      const moon = btn.querySelector('[data-icon-moon]');
      if (sun && moon) {
        sun.toggleAttribute('hidden', isLight);
        moon.toggleAttribute('hidden', !isLight);
      }
    });
  }

  function applyMotion(paused, persist) {
    if (paused) {
      root.setAttribute('data-motion', 'paused');
    } else {
      root.removeAttribute('data-motion');
    }
    if (persist) {
      try {
        window.localStorage.setItem(MOTION_KEY, paused ? 'paused' : 'running');
      } catch (_err) {
        // Ignore storage restrictions
      }
    }
    document.querySelectorAll('[data-motion-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(paused));
      const label = btn.querySelector('[data-motion-label]');
      if (label) {
        label.textContent = paused ? 'Resume motion' : 'Pause motion';
      }
    });
    window.dispatchEvent(new CustomEvent('riftspec:motion-change', { detail: { paused } }));
  }

  function updateQueryParam(key, value) {
    try {
      const url = new URL(window.location.href);
      if (value) {
        url.searchParams.set(key, value);
      } else {
        url.searchParams.delete(key);
      }
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch (_err) {
      // Ignore history API restrictions in file:// contexts
    }
  }

  function readQueryParam(key) {
    try {
      return new URLSearchParams(window.location.search).get(key);
    } catch (_err) {
      return null;
    }
  }

  function pulseSwap(el) {
    if (suppressNextSwapAnimation) {
      suppressNextSwapAnimation = false;
      return;
    }
    if (!el || isMotionReduced()) return;
    el.classList.add('is-swapping');
    window.setTimeout(() => {
      el.classList.remove('is-swapping');
    }, 110);
  }

  // Render inline text containing `backticked code` tokens safely using DOM nodes
  function renderCodeText(el, text) {
    if (!el) return;
    el.textContent = '';
    const parts = String(text).split(/(`[^`]+`)/g);
    parts.forEach((part) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        const token = part.slice(1, -1);
        const code = document.createElement('code');
        code.setAttribute('translate', 'no');
        if (token.length <= 24 && !token.includes(' ')) {
          code.className = 'whitespace-nowrap';
        }
        code.textContent = token;
        el.appendChild(code);
      } else if (part) {
        el.appendChild(document.createTextNode(part));
      }
    });
  }

  // Initialize theme & motion controls
  const initialTheme =
    root.getAttribute('data-theme') || resolveTheme(readStoredThemeMode());
  applyTheme(initialTheme, false, false);
  applyMotion(root.getAttribute('data-motion') === 'paused', false);

  if (lightSchemeQuery && typeof lightSchemeQuery.addEventListener === 'function') {
    lightSchemeQuery.addEventListener('change', () => {
      if (readStoredThemeMode() === 'system') {
        applyTheme(resolveTheme('system'), false, true);
      }
    });
  }

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next =
        root.getAttribute('data-theme') === LIGHT_THEME
          ? DARK_THEME
          : LIGHT_THEME;
      applyTheme(next, true, true);
      announce(
        next === LIGHT_THEME
          ? 'Switched to light theme.'
          : 'Switched to dark theme.'
      );
    });
  });

  document.querySelectorAll('[data-motion-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = root.getAttribute('data-motion') !== 'paused';
      applyMotion(next, true);
      announce(next ? 'Ambient motion paused.' : 'Ambient motion resumed.');
    });
  });

  // Mobile navigation drawer (closes on link click, outside click, Escape, and resize >= 1024px)
  const siteHeader = document.querySelector('.site-header');
  const menuBtn = document.querySelector('[data-mobile-menu-toggle]');
  const mobileNav = document.getElementById('mobile-nav');
  if (menuBtn && mobileNav) {
    const closeMenu = () => {
      if (mobileNav.hidden) return;
      mobileNav.hidden = true;
      menuBtn.setAttribute('aria-expanded', 'false');
    };
    menuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      const open = mobileNav.hidden;
      mobileNav.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    mobileNav.addEventListener('click', (event) => {
      if (event.target.closest('a')) {
        closeMenu();
      }
    });
    document.addEventListener('click', (event) => {
      if (!mobileNav.hidden && siteHeader && !siteHeader.contains(event.target)) {
        closeMenu();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !mobileNav.hidden) {
        closeMenu();
        menuBtn.focus();
      }
    });
    const desktopMedia = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;
    if (desktopMedia) {
      const onDesktopChange = (e) => {
        if (e.matches) closeMenu();
      };
      if (typeof desktopMedia.addEventListener === 'function') {
        desktopMedia.addEventListener('change', onDesktopChange);
      }
    }
    window.addEventListener(
      'resize',
      () => {
        if (window.innerWidth >= 1024) closeMenu();
      },
      { passive: true }
    );
  }

  // Keyboard arrow navigation inside segmented & chip button groups (instant, zero animation)
  document.querySelectorAll('.ui-segmented:not([data-tablist]), [data-arrow-group]').forEach((group) => {
    const buttons = Array.from(group.querySelectorAll('button'));
    if (buttons.length < 2) return;
    group.addEventListener('keydown', (event) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      const index = buttons.indexOf(document.activeElement);
      if (index === -1) return;
      event.preventDefault();
      let next = null;
      if (event.key === 'ArrowRight') next = buttons[(index + 1) % buttons.length];
      else if (event.key === 'ArrowLeft') next = buttons[(index - 1 + buttons.length) % buttons.length];
      else if (event.key === 'Home') next = buttons[0];
      else if (event.key === 'End') next = buttons[buttons.length - 1];
      if (next) {
        next.focus();
        suppressNextSwapAnimation = true;
        next.click();
        suppressNextSwapAnimation = false;
      }
    });
  });

  // Generic URL-synced panel switcher ([data-switch-group])
  document.querySelectorAll('[data-switch-group]').forEach((group) => {
    const groupName = group.getAttribute('data-switch-group');
    const paramName = group.getAttribute('data-switch-param');
    const targetId = group.getAttribute('data-switch-target');
    const isTablist = group.getAttribute('role') === 'tablist';
    const buttons = Array.from(group.querySelectorAll('[data-switch-value]'));
    const panels = Array.from(
      document.querySelectorAll(`[data-switch-panel="${groupName}"]`)
    );
    const swapContainer = targetId ? document.getElementById(targetId) : null;

    if (!buttons.length || !panels.length) return;

    function activate(value, syncUrl, animate) {
      const match = buttons.find((b) => b.getAttribute('data-switch-value') === value);
      if (!match) return;
      if (animate && swapContainer) pulseSwap(swapContainer);

      buttons.forEach((btn) => {
        const active = btn === match;
        btn.classList.toggle('is-active', active);
        if (isTablist) {
          btn.setAttribute('aria-selected', String(active));
          btn.tabIndex = active ? 0 : -1;
        } else {
          btn.setAttribute('aria-pressed', String(active));
        }
      });

      panels.forEach((panel) => {
        panel.hidden = panel.getAttribute('data-panel-value') !== value;
      });

      if (syncUrl && paramName) {
        updateQueryParam(paramName, value);
      }
    }

    buttons.forEach((btn) => {
      btn.addEventListener('click', (event) => {
        const val = btn.getAttribute('data-switch-value');
        const isKeyboard = event.detail === 0;
        activate(val, true, !isKeyboard);
        const desc = btn.getAttribute('data-announce');
        if (desc) announce(desc);
      });
    });

    const fromUrl = paramName ? readQueryParam(paramName) : null;
    if (fromUrl) {
      activate(fromUrl, false, false);
    }
  });

  // Homepage: Failure Mode #4 Interactive Same-Thread vs. Cold Review Diff Simulator
  const reviewSim = document.querySelector('[data-review-sim]');
  if (reviewSim) {
    const RV_STATES = {
      self: {
        meta: 'tests/auth.test.ts · Same context',
        line1: '- expect(res.status).toBe(403);',
        line1Class: 'art-diff-line art-diff-line--del',
        line2: '+ expect(res.status).toBeTruthy(); // fixed flaky check',
        line2Class: 'art-diff-line art-diff-line--warn',
        verdictClass: 'rv-verdict rv-verdict--danger',
        badge: 'Self-approved',
        note: 'agent> “Tests pass (also tweaked src/billing.ts). Ready to merge!”',
      },
      cold: {
        meta: 'Cold diff · Blind reviewer + scripts',
        line1: 'test-diff.mjs> WEAKENED tests/auth.test.ts: removed assertion',
        line1Class: 'art-diff-line art-diff-line--del',
        line2: 'verify-plan.mjs> FAIL scope-sync: src/billing.ts outside plan Scope:',
        line2Class: 'art-diff-line art-diff-line--ok',
        verdictClass: 'rv-verdict rv-verdict--success',
        badge: 'Caught · FAIL',
        note: 'reviewer> “FAIL — restore 403 assertion and revert out-of-scope billing edit.”',
      },
    };

    const btns = Array.from(reviewSim.querySelectorAll('[data-rv-mode]'));
    const bodyEl = reviewSim.querySelector('[data-rv-body]');
    const metaEl = reviewSim.querySelector('[data-rv-meta]');
    const l1El = reviewSim.querySelector('[data-rv-line1]');
    const l2El = reviewSim.querySelector('[data-rv-line2]');
    const verdictEl = reviewSim.querySelector('[data-rv-verdict]');
    const badgeEl = reviewSim.querySelector('[data-rv-badge]');
    const noteEl = reviewSim.querySelector('[data-rv-note]');

    btns.forEach((btn) => {
      btn.addEventListener('click', (event) => {
        const mode = btn.getAttribute('data-rv-mode');
        const s = RV_STATES[mode];
        if (!s) return;
        btns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        if (event.detail !== 0) pulseSwap(bodyEl);
        if (metaEl) metaEl.textContent = s.meta;
        if (l1El) {
          l1El.textContent = s.line1;
          l1El.className = s.line1Class;
        }
        if (l2El) {
          l2El.textContent = s.line2;
          l2El.className = s.line2Class;
        }
        if (verdictEl) verdictEl.className = s.verdictClass;
        if (badgeEl) badgeEl.textContent = s.badge;
        if (noteEl) noteEl.textContent = s.note;
        announce(
          mode === 'cold'
            ? 'Showing Cold Review verdict: caught weakened assertion and out-of-scope edit.'
            : 'Showing Same-Thread verdict: agent self-approved weakened test.'
        );
      });
    });
  }

  // Homepage: Interactive 2-Click Lane Picker
  const lanePicker = document.getElementById('lane-picker');
  if (lanePicker) {
    const LANE_MAP = {
      script: {
        badge: 'Skip Riftspec',
        tone: 'accent',
        title: 'Skip Riftspec — just write the script',
        summary: 'For a quick, disposable one-off script, specs, plans, and formal reviews only slow you down. Keep it fast and simple.',
        checks: 'None required',
        reviewNative: 'No workflow overhead needed.',
        reviewSingle: 'No workflow overhead needed.',
        ctaText: 'When to use vs. skip',
        ctaHref: '#fit',
      },
      spike: {
        badge: 'Spike lane (spike/*)',
        tone: 'warning',
        title: 'Use a throwaway Spike branch (spike/*)',
        summary: 'Explore freely with zero plan or review ceremony while testing an idea. `push.mjs` blocks pushing `spike/*` to a remote so half-baked experiments never land on main.',
        checks: '`push.mjs` refuses remote pushes from `spike/*`',
        reviewNative: 'None while prototyping; crystallize proven findings into a blueprint before rebuilding on `feature/<slug>`.',
        reviewSingle: 'None while prototyping; crystallize proven findings into a blueprint before rebuilding on `feature/<slug>`.',
        ctaText: 'See right-sized lanes',
        ctaHref: '/agent-framework/#lanes',
      },
      small: {
        badge: 'Small Work',
        tone: 'primary',
        title: 'Use Small Work (1–2 files, no plan file needed)',
        summary: 'For focused fixes or doc alignment touching at most 2 code/test files with zero existing test, rule, limit, or blueprint changes, execute directly and verify fresh.',
        checks: '`node gate.mjs` (unit tests + lint, zero weakened assertions)',
        reviewNative: 'Director executes directly and verifies with `gate.mjs` — no 5-stage ceremony.',
        reviewSingle: 'Executes directly and verifies with `gate.mjs` — identical experience on single-agent tools.',
        ctaText: 'Explore Agent Framework',
        ctaHref: '/agent-framework/',
      },
      quick: {
        badge: 'Quick Change',
        tone: 'primary',
        title: 'Use Quick Change (3–6 bounded files, lightweight review)',
        summary: 'For routine 3–6 file bugfixes or refactors (or <= 2 modified test assertions) with zero architecture, blueprint, permission, or public API shifts: agree a 5-line inline scope, build test-first, and run a lightweight cold diff check.',
        checks: '`node gate.mjs`, `test-diff.mjs` (auto merge-base + `WEAKENED` scan)',
        reviewNative: 'One lightweight fresh-context `riftspec-reviewer` diff check — no 6-section plan or mandatory worktree.',
        reviewSingle: 'Codex and Gemini run all scripts and report `UNVERIFIED` if no subagent tool is present.',
        ctaText: 'See all 4 lanes',
        ctaHref: '/agent-framework/#lanes',
      },
      planned: {
        badge: 'Planned Work',
        tone: 'success',
        title: 'Use Riftspec Agent Framework — Planned Work',
        summary: 'Update the blueprint first, pin allowed files and acceptance criteria, build test-first in an isolated branch or worktree, and verify before merging.',
        checks: '`riftspec-blueprints-lint.mjs`, `verify-plan.mjs`, `test-diff.mjs`, `gate.mjs`',
        reviewNative: 'Spawns a fresh-context `riftspec-reviewer` with zero builder narrative (PASS/FAIL).',
        reviewSingle: 'Codex and Gemini run all deterministic scripts and report `UNVERIFIED: no subagent tool for fresh-context review` if no subagent tool is present.',
        ctaText: 'See the 5-stage walkthrough',
        ctaHref: '/agent-framework/#walkthrough',
      },
      doc: {
        badge: 'Blueprints standalone',
        tone: 'warning',
        title: 'Use Riftspec Blueprints standalone (no Agent Framework needed)',
        summary: 'Extract cited intent from existing repos, RFPs, schemas, or notes into a lint-verified brief, author Vision, Structure, and optional Detail in plain Markdown with `Not supplied:` blanks, trace edits with `--impact`, and publish clean prose for Word or Google Docs.',
        checks: '`riftspec-blueprints-extract-inventory.mjs`, `riftspec-blueprints-extract-lint.mjs`, `riftspec-blueprints-lint.mjs`, `riftspec-blueprints-publish-lint.mjs`',
        reviewNative: 'Try it on one existing repo or RFP in five minutes — drop `skills/riftspec-blueprints/` into your skills folder with zero code framework needed.',
        reviewSingle: 'Works identically on Gemini, Codex, or by hand — plain Markdown and Node.js 22+ scripts with zero lock-in.',
        ctaText: 'Explore Riftspec Blueprints',
        ctaHref: '/blueprints/',
      },
    };

    let task = readQueryParam('task');
    if (!LANE_MAP[task]) task = 'quick';
    let harness = readQueryParam('harness') === 'single' ? 'single' : 'native';

    const taskBtns = Array.from(lanePicker.querySelectorAll('[data-lp-task]'));
    const harnessBtns = Array.from(lanePicker.querySelectorAll('[data-lp-harness]'));
    const outEl = document.getElementById('lp-output');
    const badgeEl = document.getElementById('lp-badge');
    const titleEl = document.getElementById('lp-title');
    const summaryEl = document.getElementById('lp-summary');
    const checksEl = document.getElementById('lp-checks');
    const reviewEl = document.getElementById('lp-review');
    const ctaEl = document.getElementById('lp-cta');

    function renderLanePicker(syncUrl, animate) {
      const s = LANE_MAP[task];
      if (!s) return;
      if (animate) pulseSwap(outEl);

      taskBtns.forEach((b) => {
        const active = b.getAttribute('data-lp-task') === task;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      harnessBtns.forEach((b) => {
        const active = b.getAttribute('data-lp-harness') === harness;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });

      if (badgeEl) {
        badgeEl.textContent = s.badge;
        badgeEl.setAttribute('data-tone', s.tone);
      }
      if (titleEl) titleEl.textContent = s.title;
      renderCodeText(summaryEl, s.summary);
      renderCodeText(checksEl, s.checks);
      renderCodeText(reviewEl, harness === 'native' ? s.reviewNative : s.reviewSingle);
      if (ctaEl) {
        ctaEl.textContent = s.ctaText;
        ctaEl.setAttribute('href', s.ctaHref);
      }

      if (syncUrl) {
        updateQueryParam('task', task);
        updateQueryParam('harness', harness);
      }
    }

    taskBtns.forEach((b) => {
      b.addEventListener('click', (event) => {
        task = b.getAttribute('data-lp-task');
        renderLanePicker(true, event.detail !== 0);
        announce(`Recommended lane: ${LANE_MAP[task].badge}.`);
      });
    });
    harnessBtns.forEach((b) => {
      b.addEventListener('click', (event) => {
        harness = b.getAttribute('data-lp-harness');
        renderLanePicker(true, event.detail !== 0);
        announce(`Updated harness tier to ${harness === 'native' ? 'native subagents' : 'root rules and skills'}.`);
      });
    });

    renderLanePicker(false, false);
  }

  // Blueprints: Interactive Three-Layer Zoom Inspector
  const layerZoom = document.getElementById('layer-zoom');
  if (layerZoom) {
    const LAYERS = {
      vision: {
        headline: 'Layer 1 — Vision (rsb-vision.md)',
        badge: 'Highest zoom',
        tone: 'warning',
        answers: 'Why does this exist and what counts as success?',
        cites: 'None (root of truth; cited inward by Structure & Detail)',
        cascade: 'Changes here cascade mechanically via `--impact` to Layers 2 & 3',
        speaker: 'vision-3.1',
        snippet: 'Given the keeper has a commitment in mind, when they write it down in a few seconds, then it is saved and shows up as something to do.',
      },
      structure: {
        headline: 'Layer 2 — Structure (rsb-structure.md)',
        badge: 'Parts & seams',
        tone: 'primary',
        answers: 'What are the parts, seams, and end-to-end scenario paths?',
        cites: 'Inward only — cites Layer 1 (for example, `Realizes vision-3.1`)',
        cascade: 'Changes here trace strictly into affected Layer 3 part rules',
        speaker: 'structure-6.1',
        snippet: 'Realizes vision-3.1. Keeper enters commitment via Access, then Ledger commits it durably before confirmation.',
      },
      detail: {
        headline: 'Layer 3 — Detail (rsb-detail-ledger.md)',
        badge: 'Isolated per part',
        tone: 'success',
        answers: 'How does one specific part enforce rules, states, and hard limits?',
        cites: 'Inward only — cites Layer 1 & Layer 2 (never sideways across parts)',
        cascade: 'Edits stay 100% local inside Ledger and never leak upward',
        speaker: 'detail.ledger-4.1',
        snippet: 'Realizes vision-3.1. Ledger saves the commitment as active and confirms it is saved before the keeper looks away.',
      },
    };

    const btns = Array.from(layerZoom.querySelectorAll('[data-layer-btn]'));
    const bodyEl = document.getElementById('lz-body');
    const headlineEl = document.getElementById('lz-headline');
    const badgeEl = document.getElementById('lz-badge');
    const answersEl = document.getElementById('lz-answers');
    const citesEl = document.getElementById('lz-cites');
    const cascadeEl = document.getElementById('lz-cascade');
    const speakerEl = document.getElementById('lz-speaker');
    const snippetEl = document.getElementById('lz-snippet');

    function renderLayer(key, syncUrl, animate) {
      const s = LAYERS[key];
      if (!s) return;
      if (animate) pulseSwap(bodyEl);

      btns.forEach((b) => {
        const active = b.getAttribute('data-layer-btn') === key;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      if (headlineEl) headlineEl.textContent = s.headline;
      if (badgeEl) {
        badgeEl.textContent = s.badge;
        badgeEl.setAttribute('data-tone', s.tone);
      }
      if (answersEl) answersEl.textContent = s.answers;
      renderCodeText(citesEl, s.cites);
      renderCodeText(cascadeEl, s.cascade);
      if (speakerEl) speakerEl.textContent = s.speaker;
      if (snippetEl) snippetEl.textContent = s.snippet;

      if (syncUrl) updateQueryParam('layer', key);
    }

    btns.forEach((b) => {
      b.addEventListener('click', (event) => {
        const key = b.getAttribute('data-layer-btn');
        renderLayer(key, true, event.detail !== 0);
        announce(`Inspecting ${LAYERS[key].headline}.`);
      });
    });

    const initialLayer = readQueryParam('layer');
    renderLayer(LAYERS[initialLayer] ? initialLayer : 'vision', false, false);
  }

  // Blueprints: Interactive --impact Cascade Explorer (Verbatim To-Do App Outputs)
  const impactRoot = document.getElementById('impact-tracer');
  if (impactRoot) {
    const IMPACTS = {
      'vision-3.1': {
        headline: 'Changing “Task capture” in Vision',
        cmd: 'node skills/riftspec-blueprints/scripts/riftspec-blueprints-lint.mjs --impact vision-3.1 docs/blueprints/',
        summary: '3 files affected · 4 parts safe',
        tone: 'warning',
        structureLabel: 'structure-6.1',
        visionState: 'origin',
        structureState: 'reached',
        arrow1: 'cascades down to citing scenario',
        arrow2: 'touches only Access and Ledger',
        arrowActive: true,
        origin: [],
        reached: ['access', 'ledger'],
        note: 'Editing `vision-3.1` (how a user captures a new task) affects only `structure-6.1`, `Access`, and `Ledger`. The other four parts stay completely untouched.',
        lines: [
          { type: 'key', text: 'impact vision-3.1: defined in Layer 1, rsb-vision.md line 27' },
          { type: 'cmd', text: 'vision-3.1' },
          { type: 'str', text: '  d1  rsb-structure.md line 50     Layer 2 > Scenario paths      structure-6.1' },
          { type: 'str', text: '  d1  rsb-detail-access.md line 28 Layer 3 > Access > Rules      detail.access-4.1' },
          { type: 'str', text: '  d1  rsb-detail-ledger.md line 30 Layer 3 > Ledger > Rules      detail.ledger-4.1' },
          { type: 'pass', text: 'INFO impact: 3 element(s) reached, deepest 1' },
        ],
      },
      'vision-3.2': {
        headline: 'Changing “Multi-folder tasks” in Vision',
        cmd: 'node skills/riftspec-blueprints/scripts/riftspec-blueprints-lint.mjs --impact vision-3.2 docs/blueprints/',
        summary: '2 files affected · 5 parts safe',
        tone: 'warning',
        structureLabel: 'structure-6.2',
        visionState: 'origin',
        structureState: 'reached',
        arrow1: 'cascades down to citing scenario',
        arrow2: 'touches only Folders',
        arrowActive: true,
        origin: [],
        reached: ['folders'],
        note: 'Editing `vision-3.2` (allowing tasks in multiple folders) affects only `structure-6.2` and `Folders`. The other five parts stay completely untouched.',
        lines: [
          { type: 'key', text: 'impact vision-3.2: defined in Layer 1, rsb-vision.md line 28' },
          { type: 'cmd', text: 'vision-3.2' },
          { type: 'str', text: '  d1  rsb-structure.md line 51      Layer 2 > Scenario paths      structure-6.2' },
          { type: 'str', text: '  d1  rsb-detail-folders.md line 28 Layer 3 > Folders > Rules     detail.folders-4.1' },
          { type: 'pass', text: 'INFO impact: 2 element(s) reached, deepest 1' },
        ],
      },
      'vision-3.6': {
        headline: 'Changing “Cross-device sync” in Vision',
        cmd: 'node skills/riftspec-blueprints/scripts/riftspec-blueprints-lint.mjs --impact vision-3.6 docs/blueprints/',
        summary: '2 files affected · 5 parts safe',
        tone: 'warning',
        structureLabel: 'structure-6.6',
        visionState: 'origin',
        structureState: 'reached',
        arrow1: 'cascades down to citing scenario',
        arrow2: 'touches only Presence',
        arrowActive: true,
        origin: [],
        reached: ['presence'],
        note: 'Editing `vision-3.6` (cross-device sync) affects only `structure-6.6` and `Presence`. The other five parts stay completely untouched.',
        lines: [
          { type: 'key', text: 'impact vision-3.6: defined in Layer 1, rsb-vision.md line 32' },
          { type: 'cmd', text: 'vision-3.6' },
          { type: 'str', text: '  d1  rsb-structure.md line 55       Layer 2 > Scenario paths      structure-6.6' },
          { type: 'str', text: '  d1  rsb-detail-presence.md line 29 Layer 3 > Presence > Rules    detail.presence-4.1' },
          { type: 'pass', text: 'INFO impact: 2 element(s) reached, deepest 1' },
        ],
      },
      'detail.ledger-4.1': {
        headline: 'Changing an internal Layer 3 rule in Ledger',
        cmd: 'node skills/riftspec-blueprints/scripts/riftspec-blueprints-lint.mjs --impact detail.ledger-4.1 docs/blueprints/',
        summary: '0 upstream hits · isolated to Ledger',
        tone: 'success',
        structureLabel: 'rsb-structure.md',
        visionState: 'untouched',
        structureState: 'untouched',
        arrow1: 'isolated — Layer 3 never leaks up to Vision',
        arrow2: 'isolated — no other part cites Ledger',
        arrowActive: false,
        origin: ['ledger'],
        reached: [],
        note: 'Editing `detail.ledger-4.1` stays 100% isolated inside `Ledger`. Because citations only point inward, Layer 3 edits never leak upward into Structure or Vision.',
        lines: [
          { type: 'key', text: 'impact detail.ledger-4.1: defined in Layer 3, rsb-detail-ledger.md line 30' },
          { type: 'cmd', text: 'detail.ledger-4.1' },
          { type: 'pass', text: 'INFO impact: 0 element(s) reached, deepest 0' },
        ],
      },
    };

    const buttons = Array.from(impactRoot.querySelectorAll('[data-impact-id]'));
    const parts = Array.from(impactRoot.querySelectorAll('[data-part]'));
    const visionEl = document.getElementById('impact-vision-node');
    const structEl = document.getElementById('impact-structure-node');
    const structLabelEl = document.getElementById('impact-structure-label');
    const arrow1El = document.getElementById('impact-arrow-1');
    const arrow2El = document.getElementById('impact-arrow-2');
    const headlineEl = document.getElementById('impact-headline');
    const noteEl = document.getElementById('impact-note');
    const outputEl = document.getElementById('impact-output');
    const summaryEl = document.getElementById('impact-summary');
    const cmdEl = document.getElementById('impact-cmd');

    function renderImpact(id, syncUrl, animate) {
      const data = IMPACTS[id];
      if (!data) return;

      if (animate) pulseSwap(outputEl);

      buttons.forEach((btn) => {
        const active = btn.getAttribute('data-impact-id') === id;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });

      if (visionEl) {
        visionEl.setAttribute('data-state', data.visionState);
        const visionBadge = visionEl.querySelector('[data-node-badge]');
        if (visionBadge) {
          visionBadge.textContent =
            data.visionState === 'origin' ? 'Edited here' : 'Untouched';
        }
      }
      if (structEl) {
        structEl.setAttribute('data-state', data.structureState);
        const structBadge = structEl.querySelector('[data-node-badge]');
        if (structBadge) {
          structBadge.textContent =
            data.structureState === 'reached' ? 'Affected' : 'Untouched';
        }
      }
      if (structLabelEl) structLabelEl.textContent = data.structureLabel;

      [
        [arrow1El, data.arrow1],
        [arrow2El, data.arrow2],
      ].forEach(([el, text]) => {
        if (!el) return;
        el.classList.toggle('text-warning', data.arrowActive);
        el.classList.toggle('text-faint', !data.arrowActive);
        const glyph = el.querySelector('span[aria-hidden]');
        const label = el.querySelector('[data-arrow-text]');
        if (glyph) glyph.textContent = data.arrowActive ? '↓' : '—';
        if (label) label.textContent = text;
      });

      parts.forEach((partEl) => {
        const partKey = partEl.getAttribute('data-part');
        const badge = partEl.querySelector('[data-part-badge]');
        if (data.origin.includes(partKey)) {
          partEl.setAttribute('data-state', 'origin');
          if (badge) badge.textContent = 'Edited here';
        } else if (data.reached.includes(partKey)) {
          partEl.setAttribute('data-state', 'reached');
          if (badge) badge.textContent = 'Affected';
        } else {
          partEl.setAttribute('data-state', 'untouched');
          if (badge) badge.textContent = 'Untouched';
        }
      });

      if (headlineEl) headlineEl.textContent = data.headline;
      if (summaryEl) {
        summaryEl.textContent = data.summary;
        summaryEl.setAttribute('data-tone', data.tone);
      }
      if (cmdEl) cmdEl.textContent = data.cmd;
      renderCodeText(noteEl, data.note);

      if (outputEl) {
        outputEl.textContent = '';
        data.lines.forEach((line, idx) => {
          const span = document.createElement('span');
          span.className = `tok-${line.type}`;
          span.textContent = line.text;
          outputEl.appendChild(span);
          if (idx < data.lines.length - 1) {
            outputEl.appendChild(document.createTextNode('\n'));
          }
        });
      }

      if (syncUrl) updateQueryParam('impact', id);
    }

    buttons.forEach((btn) => {
      btn.addEventListener('click', (event) => {
        const id = btn.getAttribute('data-impact-id');
        renderImpact(id, true, event.detail !== 0);
        announce(`Tracing impact for ${id}: ${IMPACTS[id].summary}.`);
      });
    });

    const initialImpact = readQueryParam('impact');
    renderImpact(IMPACTS[initialImpact] ? initialImpact : 'vision-3.2', false, false);
  }

  // Agent Framework: Interactive Right-Sized Lane Selector
  const laneExplorer = document.getElementById('lane-explorer');
  if (laneExplorer) {
    const LANES = {
      spike: {
        headline: 'Spike lane (spike/*)',
        badge: 'Exploration',
        tone: 'warning',
        fit: 'Throwaway prototypes, messy experiments, and proving feasibility',
        roles: 'No plan or review ceremony required while exploring',
        guard: '`push.mjs` hard-refuses pushing `spike/*` — crystallize clean work into a blueprint or discard',
        speaker: 'push.mjs',
        log: 'push: REFUSED [spike] spike/try-cache is a throwaway spike branch; crystallize into a blueprint and rebuild on feature/<slug>.',
        logTone: 'warn',
      },
      small: {
        headline: 'Small Work (1–2 files)',
        badge: 'Fast path',
        tone: 'primary',
        fit: 'Targeted bug fixes or doc alignment with 0 existing test, rule, limit, or blueprint changes',
        roles: 'Director executes directly with fresh verification',
        guard: '`node gate.mjs` must pass with zero weakened assertions',
        speaker: 'gate.mjs',
        log: 'steering lint OK (~3.4k tokens) | all tests pass | gate: all checks passed.',
        logTone: 'pass',
      },
      quick: {
        headline: 'Quick Change (3–6 files)',
        badge: 'Lightweight loop',
        tone: 'accent',
        fit: 'Bounded 3–6 file bugfixes or refactors (<= 2 modified test assertions) with 0 architecture or blueprint changes',
        roles: '5-line inline scope + RED-to-GREEN build, then lightweight cold diff check',
        guard: '`node gate.mjs` + `test-diff.mjs` (auto branch merge-base & `WEAKENED` scan)',
        speaker: 'test-diff.mjs',
        log: 'M tests/parser.test.mjs +14 -2 | 0 WEAKENED | blind diff check PASS.',
        logTone: 'pass',
      },
      planned: {
        headline: 'Planned Work (multi-session)',
        badge: 'Full 5-stage loop',
        tone: 'success',
        fit: 'Features spanning > 6 files, new architecture, blueprints, permissions, or team compliance policies',
        roles: 'Architect, Planner, and Implementer (isolated from Blind Reviewer), then Documenter',
        guard: '`verify-plan.mjs` enforces `branch-sync`, `scope-sync`, `Reviewed Commit:` freshness, `Evidence Quality`, and auto `test-diff.mjs`',
        speaker: 'verify-plan.mjs',
        log: 'PASS branch-sync | PASS scope-sync | PASS test-diff | PASS review-verdict (4/4 criteria).',
        logTone: 'pass',
      },
    };

    const btns = Array.from(laneExplorer.querySelectorAll('[data-lane-btn]'));
    const bodyEl = document.getElementById('le-body');
    const headlineEl = document.getElementById('le-headline');
    const badgeEl = document.getElementById('le-badge');
    const fitEl = document.getElementById('le-fit');
    const rolesEl = document.getElementById('le-roles');
    const guardEl = document.getElementById('le-guard');
    const speakerEl = document.getElementById('le-speaker');
    const logEl = document.getElementById('le-log');

    function renderLane(key, syncUrl, animate) {
      const s = LANES[key];
      if (!s) return;
      if (animate) pulseSwap(bodyEl);

      btns.forEach((b) => {
        const active = b.getAttribute('data-lane-btn') === key;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      if (headlineEl) headlineEl.textContent = s.headline;
      if (badgeEl) {
        badgeEl.textContent = s.badge;
        badgeEl.setAttribute('data-tone', s.tone);
      }
      if (fitEl) fitEl.textContent = s.fit;
      if (rolesEl) rolesEl.textContent = s.roles;
      renderCodeText(guardEl, s.guard);
      if (speakerEl) speakerEl.textContent = s.speaker;
      if (logEl) {
        logEl.textContent = s.log;
        logEl.className = `tok-${s.logTone}`;
      }

      if (syncUrl) updateQueryParam('lane', key);
    }

    btns.forEach((b) => {
      b.addEventListener('click', (event) => {
        const key = b.getAttribute('data-lane-btn');
        renderLane(key, true, event.detail !== 0);
        announce(`Selected ${LANES[key].headline}.`);
      });
    });

    const initialLane = readQueryParam('lane');
    renderLane(LANES[initialLane] ? initialLane : 'planned', false, false);
  }

  // Agent Framework: Interactive 5-Stage Role Write Boundary Inspector
  const stageRoot = document.getElementById('stage-inspector');
  if (stageRoot) {
    const STAGES = {
      spec: {
        badge: 'Stage 1 — extract & intent',
        tone: 'primary',
        role: '`riftspec-architect` (extracts existing sources and interviews you for missing answers)',
        allow: '`**/rsb-*.md`, `**/*blueprint*.md`, `questions.md`, and `_internal/research/findings/intent-brief-*.md`',
        deny: 'Cannot guess `Not supplied:`; cannot edit source code, tests, or plans',
        gate: '`riftspec-blueprints-extract-inventory.mjs`, `riftspec-blueprints-extract-lint.mjs`, `riftspec-blueprints-lint.mjs --impact <id>`',
      },
      plan: {
        badge: 'Stage 2 — pin scope & criteria',
        tone: 'primary',
        role: '`riftspec-planner` (plus optional fresh-context plan red-team)',
        allow: '`_internal/plans/<slug>.md`, `<slug>.criteria`, and `_internal/proposals/**`',
        deny: 'No shell execution, no source code edits, no test edits, no doc edits',
        gate: '`verify-plan.mjs --check` (flags syntax errors & static-only criteria)',
      },
      build: {
        badge: 'Stage 3 — test-first build',
        tone: 'accent',
        role: '`riftspec-implementer` (isolated branch or sibling git worktree)',
        allow: 'Files inside plan `Scope:` / seam `Files:`, tests, and commits on `feature/<slug>`',
        deny: 'Cannot edit blueprints, `AGENTS.md`, `README.md`, or `*.review.md`',
        gate: '`node gate.mjs` + `verify-plan.mjs` (enforces `branch-sync` & `scope-sync`)',
      },
      review: {
        badge: 'Blind review — read-only',
        tone: 'warning',
        role: '`riftspec-reviewer` (fresh context, zero builder explanation)',
        allow: '`_internal/plans/<slug>.review.md`, `.plan-review.md`, and scratch probes only',
        deny: 'Read-only on source code, tests, blueprints, plans, and docs',
        gate: '`verify-plan.mjs --require-review`, `test-diff.mjs`, `gate.mjs`',
      },
      fail: {
        badge: 'No self-overruling',
        tone: 'error',
        role: 'Director routes defects back to `riftspec-implementer` or `riftspec-planner`',
        allow: 'Builder fixes the real defect or sends a cold `file:line` citation back to Reviewer',
        deny: 'Builder and Director can never edit `<slug>.review.md` or dismiss a `FAIL`',
        gate: 'Two-Strike Rule stops repeated failed fixes; halts with `CONFLICT` after 3 rounds',
      },
      docs: {
        badge: 'Stage 5 — human merge',
        tone: 'success',
        role: '`riftspec-documenter` + human merge approval',
        allow: '`README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, and `docs/**`',
        deny: 'Cannot edit source code, tests, blueprints, or merge without your approval',
        gate: '`push.mjs --dry-run` (local squash-merge or `Merge: pr-required` PR)',
      },
    };

    const btns = Array.from(stageRoot.querySelectorAll('[data-st-key]'));
    const bodyEl = document.getElementById('st-body');
    const badgeEl = document.getElementById('st-badge');
    const roleEl = document.getElementById('st-role');
    const allowEl = document.getElementById('st-allow');
    const denyEl = document.getElementById('st-deny');
    const gateEl = document.getElementById('st-gate');

    function renderStage(key, syncUrl, animate) {
      const s = STAGES[key];
      if (!s) return;
      if (animate) pulseSwap(bodyEl);

      btns.forEach((b) => {
        const active = b.getAttribute('data-st-key') === key;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      if (badgeEl) {
        badgeEl.textContent = s.badge;
        badgeEl.setAttribute('data-tone', s.tone);
      }
      renderCodeText(roleEl, s.role);
      renderCodeText(allowEl, s.allow);
      renderCodeText(denyEl, s.deny);
      renderCodeText(gateEl, s.gate);

      if (syncUrl) updateQueryParam('stage', key);
    }

    btns.forEach((b) => {
      b.addEventListener('click', (event) => {
        const key = b.getAttribute('data-st-key');
        renderStage(key, true, event.detail !== 0);
        announce(`Inspecting ${STAGES[key].badge}.`);
      });
    });

    const initialStage = readQueryParam('stage');
    renderStage(STAGES[initialStage] ? initialStage : 'review', false, false);
  }

  // Agent Framework: Interactive Concentric 3-Ring Inspector (semantic table buttons + SVG group)
  const ringRoot = document.getElementById('ring-inspector');
  if (ringRoot) {
    const RINGS = {
      '1': {
        badge: 'Ring 1 — ~3.4k tokens (< 5k cap)',
        tone: 'warning',
        desc: 'Plain file on disk: `templates/AGENTS.md` appended inside a fenced `<!-- RIFTSPEC:START -->` block in your tool’s root rules file (or `steering/riftspec.md` for Kiro), mechanically capped under 5,000 tokens by `steering-lint.mjs`. Zero background code — just Markdown rules.',
      },
      '2': {
        badge: 'Ring 2 — Metadata only at startup',
        tone: 'primary',
        desc: 'Plain Markdown profiles and skill headers: `agents/riftspec-*.md` (or `.json` for Kiro; 8 specialist roles compiled per harness) and `skills/riftspec-*/SKILL.md` (6 skills: Blueprints v0.6.0, Interfaces v0.1.0, Engineering, Lifecycle, plus `riftspec-optimization-loop` and `riftspec-teach`). Bodies load only when triggered.',
      },
      '3': {
        badge: 'Ring 3 — 0 tokens until invoked',
        tone: 'success',
        desc: 'Sharded per-stage guides (`stage-1-discovery.md`…`stage-5-closeout.md`), starter templates, and zero-dependency Node.js check scripts inside `skills/riftspec-*/{references,assets,scripts}/` (`verify-plan.mjs`, `test-diff.mjs`, `worktree.mjs`, `hook-helper.mjs`, `audit.mjs`, `riftspec-blueprints-lint.mjs`, `riftspec-blueprints-extract-lint.mjs`) plus repo `scripts/links-check.mjs` in `gate.mjs`.',
      },
    };

    const circles = Array.from(ringRoot.querySelectorAll('[data-ring-pick]'));
    const rows = Array.from(ringRoot.querySelectorAll('[data-ring-row]'));
    const rowBtns = Array.from(ringRoot.querySelectorAll('[data-ring-btn]'));
    const detailEl = document.getElementById('ring-detail');
    const badgeEl = document.getElementById('ring-badge');
    const descEl = document.getElementById('ring-desc');

    function selectRing(num, syncUrl, animate) {
      const r = RINGS[num];
      if (!r) return;
      if (animate) pulseSwap(detailEl);

      circles.forEach((c) => {
        const active = c.getAttribute('data-ring-pick') === num;
        c.classList.toggle('is-selected', active);
        c.setAttribute('aria-pressed', String(active));
      });
      rows.forEach((row) => {
        const active = row.getAttribute('data-ring-row') === num;
        row.classList.toggle('is-selected', active);
      });
      rowBtns.forEach((btn) => {
        const active = btn.getAttribute('data-ring-btn') === num;
        btn.setAttribute('aria-pressed', String(active));
      });
      if (badgeEl) {
        badgeEl.textContent = r.badge;
        badgeEl.setAttribute('data-tone', r.tone);
      }
      renderCodeText(descEl, r.desc);

      if (syncUrl) updateQueryParam('ring', num);
    }

    circles.forEach((c) => {
      c.addEventListener('click', (event) => {
        const n = c.getAttribute('data-ring-pick');
        selectRing(n, true, event.detail !== 0);
        announce(`Inspecting ${RINGS[n].badge}.`);
      });
      c.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const n = c.getAttribute('data-ring-pick');
          selectRing(n, true, false);
          announce(`Inspecting ${RINGS[n].badge}.`);
        }
      });
    });

    rowBtns.forEach((btn) => {
      btn.addEventListener('click', (event) => {
        const n = btn.getAttribute('data-ring-btn');
        selectRing(n, true, event.detail !== 0);
        announce(`Inspecting ${RINGS[n].badge}.`);
      });
    });

    rows.forEach((row) => {
      row.addEventListener('click', (event) => {
        if (event.target.closest('button, a')) return;
        const n = row.getAttribute('data-ring-row');
        selectRing(n, true, true);
        announce(`Inspecting ${RINGS[n].badge}.`);
      });
    });

    const initialRing = readQueryParam('ring');
    selectRing(RINGS[initialRing] ? initialRing : '1', false, false);
  }

  // Agent Framework: Interactive 7-Harness + Custom File Inspector
  const harnessRoot = document.getElementById('harness-inspector');
  if (harnessRoot) {
    const HARNESSES = {
      claude: {
        tier: 'Full native subagents',
        tone: 'success',
        tree: [
          '~/.claude/',
          '├── CLAUDE.md               # fenced <!-- RIFTSPEC:START --> block',
          '├── agents/riftspec-*.md    # 8 compiled Markdown specialist profiles',
          '├── skills/riftspec-*/      # 6 Markdown skills + .mjs check scripts',
          '└── .riftspec-manifest.json # managed file list for clean uninstall',
        ].join('\n'),
        untouched: 'Everything you wrote above the Riftspec fence in `CLAUDE.md`, your own skills, MCP settings, and project repos.',
        review: 'Deploys native `riftspec-*` specialist profiles for fresh-context cold review.',
        cmd: 'node scripts/distribute.mjs --dry-run',
      },
      kiro: {
        tier: 'Full native subagents + hooks',
        tone: 'success',
        tree: [
          '~/.kiro/',
          '├── steering/riftspec.md              # Ring 1 steering (~3.4k tokens)',
          '├── agents/riftspec-*.json            # 8 specialist JSONs (synced tools)',
          '├── skills/riftspec-*/                # 6 Markdown skills + .mjs scripts',
          '├── hooks/riftspec-handoff-start.json # loads _internal/handoff.md',
          '├── hooks/riftspec-guard-pretool.json # PreToolUse secret & git guard',
          '└── .riftspec-manifest.json           # managed list for clean uninstall',
        ].join('\n'),
        untouched: 'Your own steering files, custom agents, and any MCP tools added via `extraTools` (preserved on upgrade).',
        review: 'Deploys native Kiro specialist JSON profiles with synced per-role tool sets (no shell tool on Planner) plus native SessionStart and PreToolUse guard hooks.',
        cmd: 'node scripts/distribute.mjs --dry-run',
      },
      pi: {
        tier: 'Full native subagents',
        tone: 'success',
        tree: [
          '~/.pi/agent/',
          '├── AGENTS.md               # fenced <!-- RIFTSPEC:START --> block',
          '├── agents/riftspec-*.md    # 8 compiled Pi specialist profiles',
          '├── skills/riftspec-*/      # 6 Markdown skills + .mjs check scripts',
          '└── .riftspec-manifest.json # managed file list for clean uninstall',
        ].join('\n'),
        untouched: 'Your existing rules above the fence in `AGENTS.md`, model configs, and local extensions.',
        review: 'Deploys native Pi specialist profiles so local models run separate cold reviews.',
        cmd: 'node scripts/distribute.mjs --dry-run',
      },
      qwen: {
        tier: 'Full native subagents',
        tone: 'success',
        tree: [
          '~/.qwen/',
          '├── QWEN.md                 # fenced <!-- RIFTSPEC:START --> block',
          '├── agents/riftspec-*.md    # 8 compiled Qwen specialist profiles',
          '├── skills/riftspec-*/      # 6 Markdown skills + .mjs check scripts',
          '└── .riftspec-manifest.json # managed file list for clean uninstall',
        ].join('\n'),
        untouched: 'Your existing rules above the fence in `QWEN.md`, settings, and personal skills.',
        review: 'Deploys native Qwen specialist profiles for fresh-context cold review.',
        cmd: 'node scripts/distribute.mjs --dry-run --targets qwen',
      },
      opencode: {
        tier: 'Full native subagents',
        tone: 'success',
        tree: [
          '~/.config/opencode/',
          '├── AGENTS.md               # fenced <!-- RIFTSPEC:START --> block',
          '├── agents/riftspec-*.md    # 8 compiled OpenCode specialist profiles',
          '├── skills/riftspec-*/      # 6 Markdown skills + .mjs check scripts',
          '└── .riftspec-manifest.json # managed file list for clean uninstall',
        ].join('\n'),
        untouched: 'Your existing `AGENTS.md` rules above the fence, provider configs, and custom agents.',
        review: 'Deploys native OpenCode specialist profiles for fresh-context cold review.',
        cmd: 'node scripts/distribute.mjs --dry-run --targets opencode',
      },
      gemini: {
        tier: 'Root rules + skills mode',
        tone: 'accent',
        tree: [
          '~/.gemini/',
          '├── GEMINI.md                 # fenced <!-- RIFTSPEC:START --> block',
          '├── config/skills/riftspec-*/ # 6 Markdown skills + .mjs check scripts',
          '└── .riftspec-manifest.json   # managed file list for clean uninstall',
        ].join('\n'),
        untouched: 'Your existing `GEMINI.md` rules above the fence, auth, and other skills.',
        review: 'Deploys root rules + skills (no `agents/` folder). If no subagent tool is present, Stage 4 runs scripts and reports `UNVERIFIED` honestly.',
        cmd: 'node scripts/distribute.mjs --dry-run --targets gemini',
      },
      codex: {
        tier: 'Root rules + skills mode',
        tone: 'accent',
        tree: [
          '~/.codex/',
          '├── AGENTS.md               # fenced <!-- RIFTSPEC:START --> block',
          '├── skills/riftspec-*/      # 6 Markdown skills + .mjs check scripts',
          '└── .riftspec-manifest.json # managed file list for clean uninstall',
        ].join('\n'),
        untouched: 'Your existing `AGENTS.md` rules above the fence, Codex config, and auth.',
        review: 'Deploys root rules + skills (no `agents/` folder). If no subagent tool is present, Stage 4 runs scripts and reports `UNVERIFIED` honestly.',
        cmd: 'node scripts/distribute.mjs --dry-run --targets codex',
      },
      custom: {
        tier: 'Custom or project folder',
        tone: 'warning',
        tree: [
          '<your-folder>/',
          '├── AGENTS.md               # fenced <!-- RIFTSPEC:START --> block',
          '├── agents/riftspec-*.md    # included when layout supports subagents',
          '├── skills/riftspec-*/      # 6 Markdown skills + .mjs check scripts',
          '└── .riftspec-manifest.json # managed list for clean --remove',
        ].join('\n'),
        untouched: 'Every other file in the target folder; pass `--remove <dir>` anytime to cleanly strip only managed files.',
        review: 'Matches whichever layout you infer or specify (`:kiro`, `:pi`, `:claude`, `:qwen`, `:opencode`, `:gemini`, `:codex`, `:agents`, or `:agents-global`).',
        cmd: 'node scripts/distribute.mjs --add ~/.config/my-agent:pi',
      },
    };

    const btns = Array.from(harnessRoot.querySelectorAll('[data-hi-key]'));
    const bodyEl = document.getElementById('hi-body');
    const tierEl = document.getElementById('hi-tier');
    const treeEl = document.getElementById('hi-tree');
    const untouchedEl = document.getElementById('hi-untouched');
    const reviewEl = document.getElementById('hi-review');
    const cmdEl = document.getElementById('hi-cmd');

    function renderHarness(key, syncUrl, animate) {
      const h = HARNESSES[key];
      if (!h) return;
      if (animate) pulseSwap(bodyEl);

      btns.forEach((b) => {
        const active = b.getAttribute('data-hi-key') === key;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      if (tierEl) {
        tierEl.textContent = h.tier;
        tierEl.setAttribute('data-tone', h.tone);
      }
      if (treeEl) treeEl.textContent = h.tree;
      renderCodeText(untouchedEl, h.untouched);
      renderCodeText(reviewEl, h.review);
      if (cmdEl) {
        cmdEl.textContent = h.cmd;
        cmdEl.setAttribute('data-copy-raw', h.cmd);
      }

      if (syncUrl) updateQueryParam('target', key);
    }

    btns.forEach((b) => {
      b.addEventListener('click', (event) => {
        const key = b.getAttribute('data-hi-key');
        renderHarness(key, true, event.detail !== 0);
        announce(`Inspecting installed files for ${key}.`);
      });
    });

    const initialHarness = readQueryParam('target');
    renderHarness(HARNESSES[initialHarness] ? initialHarness : 'claude', false, false);
  }

  // Copy-to-clipboard buttons (honest success/failure feedback)
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    const labelEl = btn.querySelector('[data-copy-label]');
    const originalText = labelEl ? labelEl.textContent : 'Copy';
    let resetTimer = null;

    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-copy-target');
      const targetEl = document.getElementById(targetId);
      if (!targetEl) return;

      const text = (targetEl.getAttribute('data-copy-raw') || targetEl.textContent || '').trim();
      if (!text) return;

      let ok = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch (_err) {
        ok = false;
      }

      if (!ok) {
        try {
          const area = document.createElement('textarea');
          area.value = text;
          area.setAttribute('readonly', '');
          area.style.position = 'fixed';
          area.style.opacity = '0';
          document.body.appendChild(area);
          area.select();
          ok = Boolean(document.execCommand('copy'));
          document.body.removeChild(area);
        } catch (_err) {
          ok = false;
        }
      }

      if (labelEl) labelEl.textContent = ok ? 'Copied' : 'Copy failed';
      announce(ok ? 'Copied to clipboard.' : 'Unable to copy to clipboard.');

      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        if (labelEl) labelEl.textContent = originalText;
      }, 1800);
    });
  });

  // Living SVG Diagrams: glowing length-matched signal pulses + marching return loops + 3-ring orbit
  document.querySelectorAll('svg[data-living-diagram]').forEach((svg) => {
    const connectors = Array.from(svg.querySelectorAll('line[marker-end], path[marker-end]'));
    connectors.forEach((el, idx) => {
      if (el.hasAttribute('stroke-dasharray')) {
        el.classList.add('svg-dash-flow');
      }
      let len = 0;
      try {
        if (typeof el.getTotalLength === 'function') {
          len = el.getTotalLength();
        }
      } catch (_err) {
        len = 0;
      }
      if (len < 12 && el.tagName.toLowerCase() === 'line') {
        const dx = Number(el.getAttribute('x2')) - Number(el.getAttribute('x1'));
        const dy = Number(el.getAttribute('y2')) - Number(el.getAttribute('y1'));
        len = Math.hypot(dx, dy);
      }
      if (len < 12) return;

      const pulse = el.cloneNode(false);
      pulse.removeAttribute('marker-end');
      pulse.removeAttribute('stroke-dasharray');
      pulse.removeAttribute('stroke-opacity');
      pulse.setAttribute('aria-hidden', 'true');
      pulse.classList.remove('svg-dash-flow');
      pulse.classList.add('svg-flow-pulse');

      const strokeVal = el.getAttribute('stroke') || 'var(--color-primary)';
      pulse.style.color = strokeVal;
      const comet = Math.max(10, Math.min(44, Math.round(len * 0.24)));
      const gap = Math.ceil(len + comet);
      pulse.setAttribute('stroke-dasharray', `${comet} ${gap}`);
      pulse.setAttribute('stroke-width', String(Number(el.getAttribute('stroke-width') || 1.6) + 0.75));

      const dur = Math.max(1.8, Math.min(4.2, len / 145 + 1.55));
      pulse.style.setProperty('--dash-start', `${Math.ceil(len + 2 * comet)}`);
      pulse.style.setProperty('--dash-end', `${comet}`);
      pulse.style.setProperty('--dash-dur', `${dur.toFixed(2)}s`);
      pulse.style.setProperty('--dash-delay', `${(idx * 0.34).toFixed(2)}s`);
      el.parentNode.insertBefore(pulse, el.nextSibling);
    });
  });

  document.querySelectorAll('svg[data-living-rings]').forEach((svg) => {
    const circles = Array.from(svg.querySelectorAll('circle[r]'));
    if (circles.length === 3) {
      const sorted = [...circles].sort(
        (a, b) => Number(a.getAttribute('r')) - Number(b.getAttribute('r'))
      );
      sorted[0].classList.add('svg-ring-core');
      sorted[2].classList.add('svg-ring-outer');
    }
  });

  // Interfaces pages: scrollspy navigation, dropdown close, ARIA tablist, DaisyUI tabs, dialog, toast, form & table demo
  const scrollspyLinks = Array.from(document.querySelectorAll('[data-scrollspy-nav] a[href^="#"]'));
  if (scrollspyLinks.length) {
    const spyIds = [...new Set(scrollspyLinks.map((a) => a.getAttribute('href').slice(1)))];
    const spySections = spyIds.map((id) => document.getElementById(id)).filter(Boolean);
    const setActiveSpy = (id) => {
      if (!id) return;
      scrollspyLinks.forEach((a) => {
        if (a.getAttribute('href') === `#${id}`) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
    };
    scrollspyLinks.forEach((a) => {
      a.addEventListener('click', () => setActiveSpy(a.getAttribute('href').slice(1)));
    });
    if (spySections.length && 'IntersectionObserver' in window) {
      const spyObserver = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((e) => e.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible.length > 0) setActiveSpy(visible[0].target.id);
        },
        { rootMargin: '-20% 0px -65% 0px', threshold: 0 }
      );
      spySections.forEach((sec) => spyObserver.observe(sec));
    }
    if (window.location.hash) {
      const hashId = window.location.hash.slice(1);
      if (spyIds.includes(hashId)) setActiveSpy(hashId);
    }
  }

  const navDropdowns = Array.from(document.querySelectorAll('[data-nav-dropdown]'));
  if (navDropdowns.length) {
    navDropdowns.forEach((dd) => {
      dd.addEventListener('click', (e) => {
        if (e.target.closest('a')) dd.open = false;
      });
    });
    document.addEventListener('click', (e) => {
      navDropdowns.forEach((dd) => {
        if (dd.open && !dd.contains(e.target)) dd.open = false;
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        navDropdowns.forEach((dd) => {
          if (dd.open) {
            dd.open = false;
            const summary = dd.querySelector('summary');
            if (summary) summary.focus();
          }
        });
      }
    });
  }

  document.querySelectorAll('[data-tablist]').forEach((tablist) => {
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    const selectTab = (target, focusTab) => {
      tabs.forEach((tab) => {
        const active = tab === target;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        tab.classList.toggle('is-active', active);
        const panel = document.getElementById(tab.getAttribute('aria-controls') || '');
        if (panel) panel.hidden = !active;
      });
      if (focusTab) target.focus();
    };
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => selectTab(tab, false));
      tab.addEventListener('keydown', (e) => {
        let next = null;
        if (e.key === 'ArrowRight') next = tabs[(idx + 1) % tabs.length];
        else if (e.key === 'ArrowLeft') next = tabs[(idx - 1 + tabs.length) % tabs.length];
        else if (e.key === 'Home') next = tabs[0];
        else if (e.key === 'End') next = tabs[tabs.length - 1];
        if (next) {
          e.preventDefault();
          e.stopPropagation();
          selectTab(next, true);
        }
      });
    });
  });

  document.querySelectorAll('[role="tablist"]:has([data-daisy-tab])').forEach((tablist) => {
    const tabs = Array.from(tablist.querySelectorAll('[data-daisy-tab]'));
    const selectDaisyTab = (target, focusTab) => {
      tabs.forEach((t) => {
        const active = t === target;
        t.classList.toggle('tab-active', active);
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active ? 0 : -1;
      });
      if (focusTab) target.focus();
    };
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => selectDaisyTab(tab, false));
      tab.addEventListener('keydown', (e) => {
        let next = null;
        if (e.key === 'ArrowRight') next = tabs[(idx + 1) % tabs.length];
        else if (e.key === 'ArrowLeft') next = tabs[(idx - 1 + tabs.length) % tabs.length];
        else if (e.key === 'Home') next = tabs[0];
        else if (e.key === 'End') next = tabs[tabs.length - 1];
        if (next) {
          e.preventDefault();
          selectDaisyTab(next, true);
        }
      });
    });
  });

  let lastDialogTrigger = null;
  document.querySelectorAll('[data-open-dialog]').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const dlg = document.getElementById(trigger.getAttribute('data-open-dialog') || '');
      if (dlg && typeof dlg.showModal === 'function') {
        lastDialogTrigger = trigger;
        dlg.showModal();
      }
    });
  });
  document.querySelectorAll('dialog.ui-dialog').forEach((dlg) => {
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close('cancel');
    });
    dlg.addEventListener('close', () => {
      if (lastDialogTrigger) lastDialogTrigger.focus();
      announce(`Dialog closed (${dlg.returnValue || 'cancel'}).`);
    });
  });

  const toastStack = document.getElementById('demo-toast-stack');
  let toastCount = 0;
  document.querySelectorAll('[data-trigger-toast]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!toastStack) return;
      toastCount++;
      const el = document.createElement('div');
      el.className = 'alert alert-success border border-success/40 shadow-lg text-sm';
      const msg = document.createElement('span');
      msg.textContent = `Toast #${toastCount}: Theme tokens verified (106/106 AA).`;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'btn btn-ghost btn-xs';
      closeBtn.textContent = 'Dismiss';
      closeBtn.addEventListener('click', () => el.remove());
      el.append(msg, closeBtn);
      toastStack.appendChild(el);
      announce(msg.textContent);
      window.setTimeout(() => {
        if (el.isConnected) el.remove();
      }, 4000);
    });
  });

  const demoForm = document.getElementById('demo-form');
  const demoEmail = document.getElementById('demo-email');
  const demoEmailErr = document.getElementById('demo-email-err');
  const demoFormStatus = document.getElementById('demo-form-status');
  if (demoForm && demoEmail && demoEmailErr) {
    let touched = false;
    const validate = () => {
      const val = demoEmail.value.trim();
      const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
      demoEmail.setAttribute('aria-invalid', String(!valid));
      if (!valid) {
        demoEmailErr.textContent = val ? 'Enter a valid email address.' : 'Maintainer email is required.';
        demoEmailErr.hidden = false;
      } else {
        demoEmailErr.textContent = '';
        demoEmailErr.hidden = true;
      }
      return valid;
    };
    demoEmail.addEventListener('blur', () => {
      touched = true;
      validate();
    });
    demoEmail.addEventListener('input', () => {
      if (touched) validate();
    });
    demoForm.addEventListener('submit', (e) => {
      e.preventDefault();
      touched = true;
      if (validate()) {
        if (demoFormStatus) demoFormStatus.textContent = 'Form valid — ready to save.';
        announce('Form validated successfully.');
      } else {
        if (demoFormStatus) demoFormStatus.textContent = '';
        demoEmail.focus();
      }
    });
  }

  const demoRange = document.getElementById('demo-range');
  const rangeVal = document.getElementById('range-val');
  if (demoRange && rangeVal) {
    demoRange.addEventListener('input', () => {
      rangeVal.textContent = demoRange.value;
    });
  }

  const tableFeedback = document.getElementById('table-feedback');
  document.querySelectorAll('[data-row-inspect]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.getAttribute('data-row-inspect');
      if (tableFeedback) {
        tableFeedback.textContent = `Selected "${name}" via semantic <button> inside <td>.`;
      }
      announce(`Inspecting ${name}.`);
    });
  });

  // Interactive Blueprint Terminal Replay on Overview (#bp-terminal-replay)
  const bpReplay = document.getElementById('bp-terminal-replay');
  if (bpReplay) {
    const BP_SCENES = [
      {
        label: '01 EXTRACT',
        caption: 'Scan an existing repo or docs into a hashed, lint-verified spec',
        cmd: 'node riftspec-blueprints-extract-inventory.mjs ./todo-app',
        lines: [
          [['  S1  ', 'font-semibold text-warning'], ['./todo-app  ', ''], ['9 files · 35,629 bytes · sha256: b2fbb2d4...', 'text-muted']],
          [['  ├── ', 'text-faint'], ['rsb-vision.md       ', 'text-primary'], ['Layer 1 · Vision (Approved)', 'text-muted']],
          [['  ├── ', 'text-faint'], ['rsb-structure.md    ', 'text-primary'], ['Layer 2 · Structure (Approved)', 'text-muted']],
          [['  └── ', 'text-faint'], ['rsb-detail-*.md     ', 'text-primary'], ['Layer 3 · 6 parts (access, folders, ledger, notifier...)', 'text-muted']],
          [],
          [['$ ', 'font-semibold text-primary'], ['node riftspec-blueprints-lint.mjs ./todo-app', 'font-semibold']],
          [['  INFO ', 'font-semibold text-primary'], ['status: blueprint Review; vision Approved; structure Approved', 'text-muted']],
          [['  INFO not-supplied: 5', 'font-semibold text-warning'], ['   # open unknowns marked explicitly', 'text-faint']],
          [['  PASS riftspec-blueprints-lint: 0 warning(s)', 'font-semibold text-success']],
        ],
      },
      {
        label: '02 TRIAGE',
        caption: 'Agents stop at Not supplied: blanks instead of guessing auth rules',
        cmd: 'grep -rn "Not supplied:" ./todo-app/rsb-*.md',
        lines: [
          [['  rsb-vision.md:87        Not supplied:', 'font-semibold text-warning'], [' invite non-account users to shared group?', '']],
          [['  rsb-structure.md:79     Not supplied:', 'font-semibold text-warning'], [' owner-only unshare, or any member?', '']],
          [['  rsb-detail-access.md:47 Not supplied:', 'font-semibold text-warning'], [' session timeout before re-auth', '']],
          [],
          [['  ### Decisions  ', 'font-semibold text-primary'], ['Focus: access & sharing — 1 of 5 open', 'text-muted']],
          [['    a* ', 'font-semibold text-success'], ['Existing keepers only ', 'font-semibold'], ['(Recommended — avoids unverified invite flow)', 'text-muted']],
          [['    b  Allow email invites for people without an account', 'text-muted']],
          [['    c  defer — keep Not supplied: until launch', 'text-faint']],
          [],
          [['  > owner: ', 'font-semibold text-primary'], ['a', 'font-semibold text-success'], ['   → recorded in rsb-vision.md:87 (zero code mutated)', 'text-success']],
        ],
      },
      {
        label: '03 --impact',
        caption: 'Edit a requirement and trace every downstream layer before coding',
        cmd: 'node riftspec-blueprints-lint.mjs --impact vision-3.7,vision-3.4 ./todo-app',
        lines: [
          [['  impact ', 'font-semibold text-primary'], ['vision-3.7', 'font-semibold text-warning'], [': defined in Layer 1, rsb-vision.md line 33', 'text-muted']],
          [['    d1  ', 'font-semibold text-accent'], ['rsb-structure.md:56       ', ''], ['structure-6.7       ', 'text-primary'], ['Scenario path (shared group)', 'text-muted']],
          [['    d1  ', 'font-semibold text-accent'], ['rsb-detail-folders.md:29  ', ''], ['detail.folders-4.2  ', 'text-primary'], ['Folders > Rules', 'text-muted']],
          [],
          [['  impact ', 'font-semibold text-primary'], ['vision-3.4', 'font-semibold text-warning'], [': defined in Layer 1, rsb-vision.md line 30', 'text-muted']],
          [['    d1  ', 'font-semibold text-accent'], ['rsb-structure.md:53       ', ''], ['structure-6.4       ', 'text-primary'], ['Scenario path (due alert)', 'text-muted']],
          [['    d1  ', 'font-semibold text-accent'], ['rsb-detail-notifier.md:28 ', ''], ['detail.notifier-4.1 ', 'text-primary'], ['Notifier > Rules', 'text-muted']],
          [],
          [['  INFO 4 downstream elements traced across 3 files — exact scope pinned for plan', 'font-semibold text-success']],
        ],
      },
    ];

    const stepBtns = Array.from(bpReplay.querySelectorAll('[data-bp-step]'));
    const toggleBtn = document.getElementById('bp-replay-toggle');
    const tagEl = document.getElementById('bp-replay-tag');
    const captionEl = document.getElementById('bp-replay-caption');
    const screenEl = document.getElementById('bp-replay-screen');
    const progressEl = document.getElementById('bp-replay-progress');

    const prefersReduced = isMotionReduced;

    let bpStep = 0;
    let bpPlaying = !prefersReduced();
    let bpInView = false;
    let bpTimer = null;

    function syncPlayBtn() {
      if (!toggleBtn) return;
      toggleBtn.textContent = bpPlaying ? 'Pause' : 'Play';
      toggleBtn.setAttribute('aria-pressed', String(!bpPlaying));
    }

    function buildLine(segs) {
      const row = document.createElement('div');
      if (!segs.length) {
        row.className = 'h-2.5';
        return row;
      }
      row.className = 'whitespace-pre';
      segs.forEach(([text, cls]) => {
        const span = document.createElement('span');
        if (cls) span.className = cls;
        span.textContent = text;
        row.appendChild(span);
      });
      return row;
    }

    function renderBpStep(idx, instant) {
      window.clearTimeout(bpTimer);
      bpStep = idx;
      const sc = BP_SCENES[bpStep];
      if (!sc || !screenEl) return;

      stepBtns.forEach((btn, i) => {
        const active = i === bpStep;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
        btn.tabIndex = active ? 0 : -1;
      });
      screenEl.setAttribute('aria-labelledby', `bp-tab-${bpStep}`);
      if (tagEl) tagEl.textContent = sc.label;
      if (captionEl) captionEl.textContent = sc.caption;
      if (progressEl) progressEl.style.width = `${((bpStep + 1) / BP_SCENES.length) * 100}%`;

      const useInstant = instant || prefersReduced();

      const renderFrame = (typedChars, lineCount) => {
        screenEl.textContent = '';
        const cmdRow = document.createElement('div');
        cmdRow.className = 'whitespace-pre font-semibold';
        const promptSpan = document.createElement('span');
        promptSpan.className = 'text-primary';
        promptSpan.textContent = '$ ';
        cmdRow.appendChild(promptSpan);
        cmdRow.appendChild(document.createTextNode(sc.cmd.slice(0, typedChars)));
        if (!useInstant && lineCount === 0 && typedChars < sc.cmd.length) {
          const cur = document.createElement('span');
          cur.className = 'ml-0.5 inline-block h-3.5 w-2 align-middle bg-primary';
          cmdRow.appendChild(cur);
        }
        screenEl.appendChild(cmdRow);

        if (lineCount > 0) {
          const outWrap = document.createElement('div');
          outWrap.className = 'mt-2.5 space-y-1';
          for (let i = 0; i < Math.min(lineCount, sc.lines.length); i++) {
            outWrap.appendChild(buildLine(sc.lines[i]));
          }
          screenEl.appendChild(outWrap);
        }
      };

      if (useInstant) {
        renderFrame(sc.cmd.length, sc.lines.length);
        if (bpPlaying && bpInView && !prefersReduced()) {
          bpTimer = window.setTimeout(() => renderBpStep((bpStep + 1) % BP_SCENES.length, false), 5200);
        }
        return;
      }

      let charIdx = 0;
      const typeNext = () => {
        charIdx = Math.min(sc.cmd.length, charIdx + 3);
        renderFrame(charIdx, 0);
        if (charIdx < sc.cmd.length) {
          bpTimer = window.setTimeout(typeNext, 26);
        } else {
          bpTimer = window.setTimeout(() => revealLine(1), 240);
        }
      };

      const revealLine = (count) => {
        renderFrame(sc.cmd.length, count);
        if (count < sc.lines.length) {
          bpTimer = window.setTimeout(() => revealLine(count + 1), 95);
        } else if (bpPlaying && bpInView && !prefersReduced()) {
          bpTimer = window.setTimeout(() => renderBpStep((bpStep + 1) % BP_SCENES.length, false), 4800);
        }
      };

      typeNext();
    }

    stepBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = Number(btn.getAttribute('data-bp-step'));
        if (!Number.isNaN(target)) {
          renderBpStep(target, false);
        }
      });
    });

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        bpPlaying = !bpPlaying;
        syncPlayBtn();
        if (bpPlaying) {
          renderBpStep((bpStep + 1) % BP_SCENES.length, false);
        } else {
          window.clearTimeout(bpTimer);
          renderBpStep(bpStep, true);
        }
      });
    }

    window.addEventListener('riftspec:motion-change', (ev) => {
      const paused = Boolean(ev.detail && ev.detail.paused);
      bpPlaying = !paused;
      syncPlayBtn();
      if (paused) {
        window.clearTimeout(bpTimer);
        renderBpStep(bpStep, true);
      } else if (bpInView) {
        renderBpStep(bpStep, false);
      }
    });

    syncPlayBtn();

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            bpInView = entry.isIntersecting;
            if (bpInView && bpPlaying && !prefersReduced()) {
              renderBpStep(bpStep, false);
            } else if (!bpInView) {
              window.clearTimeout(bpTimer);
            }
          });
        },
        { threshold: 0.25 }
      );
      io.observe(bpReplay);
    } else {
      bpInView = true;
      renderBpStep(0, prefersReduced());
    }
  }

  // Interactive Day 1 / Day 14 / Day 30 Project Drift Simulator (Overview Hero)
  const driftSim = document.querySelector('[data-drift-sim]');
  if (driftSim) {
    const DRIFT_STATES = {
      chat: {
        1: {
          headline: 'Chat Default · Day 1',
          badge: 'LOOKS FAST',
          badgeTone: 'warning',
          spec: { pct: 84, text: 'Fresh · held in chat', tone: 'primary' },
          craft: { pct: 80, text: 'Clean · greenfield UI & code', tone: 'primary' },
          context: { pct: 86, text: 'Open · short thread', tone: 'success' },
          trust: { pct: 76, text: 'Fair · simple prototype', tone: 'primary' },
          speaker: 'agent>',
          speakerClass: 'font-semibold text-primary',
          log: '"Scaffolded the prototype in two prompts. Everything runs locally!"',
        },
        14: {
          headline: 'Chat Default · Day 14',
          badge: 'SILENT DRIFT',
          badgeTone: 'warning',
          spec: { pct: 44, text: 'Degrading · buried in scrollback', tone: 'warning' },
          craft: { pct: 48, text: 'Uneven · mobile clips, skipped errors', tone: 'warning' },
          context: { pct: 46, text: 'Crowded · growing rules file', tone: 'warning' },
          trust: { pct: 40, text: 'Mixed · 2 unasked refactors', tone: 'warning' },
          speaker: 'agent>',
          speakerClass: 'font-semibold text-warning',
          log: '"Assumed team RBAC roles and rewrote auth middleware while fixing checkout."',
        },
        30: {
          headline: 'Chat Default · Day 30',
          badge: 'HIGH DRIFT',
          badgeTone: 'error',
          spec: { pct: 16, text: 'Low · PRD frozen 26d ago', tone: 'error' },
          craft: { pct: 20, text: 'Fragile · 375px clips, GPL dep', tone: 'error' },
          context: { pct: 22, text: 'Squeezed · 48k prompt bloat', tone: 'warning' },
          trust: { pct: 18, text: 'Low · self-approved', tone: 'error' },
          speaker: 'agent>',
          speakerClass: 'font-semibold text-warning',
          log: '"Adjusted the failing auth assertion so tests pass. Ready to merge!"',
        },
      },
      riftspec: {
        1: {
          headline: 'With Riftspec · Day 1',
          badge: 'LIGHT ON-RAMP',
          badgeTone: 'success',
          spec: { pct: 90, text: 'Clear · 1-page Vision + gaps', tone: 'success' },
          craft: { pct: 90, text: 'Deliberate · UI & code floors set', tone: 'success' },
          context: { pct: 92, text: 'Open · ~3.4k Ring 1', tone: 'success' },
          trust: { pct: 88, text: 'Strong · Small / Quick / spike/*', tone: 'success' },
          speaker: 'architect>',
          speakerClass: 'font-semibold text-primary',
          log: '"Found 2 Not supplied: limits in rsb-vision.md — confirm before planning?"',
        },
        14: {
          headline: 'With Riftspec · Day 14',
          badge: 'TRACEABLE CASCADE',
          badgeTone: 'success',
          spec: { pct: 92, text: 'Synced · --impact traced', tone: 'success' },
          craft: { pct: 92, text: 'Solid · WCAG AA & repro-first fixes', tone: 'success' },
          context: { pct: 86, text: 'Open · skills load on demand', tone: 'success' },
          trust: { pct: 92, text: 'Strong · scoped TDD + gate', tone: 'success' },
          speaker: 'planner>',
          speakerClass: 'font-semibold text-primary',
          log: '"vision-3.2 changed → only Folders & tests in scope. 5 other parts untouched."',
        },
        30: {
          headline: 'With Riftspec · Day 30',
          badge: 'VERIFIED PASS',
          badgeTone: 'success',
          spec: { pct: 95, text: 'High · living blueprint synced', tone: 'success' },
          craft: { pct: 94, text: 'Verified · 106 AA pairs, audit clean', tone: 'success' },
          context: { pct: 88, text: 'Open · ~3.4k Ring 1, zero bloat', tone: 'success' },
          trust: { pct: 96, text: 'Verified · cold review PASS', tone: 'success' },
          speaker: 'reviewer>',
          speakerClass: 'font-semibold text-success',
          log: '"Cold diff matches spec, 0 assertions weakened, audit clean — PASS (awaiting merge)."',
        },
      },
    };

    let simMode = 'chat';
    let simDay = '1';
    const modeBtns = Array.from(driftSim.querySelectorAll('[data-sim-mode]'));
    const dayBtns = Array.from(driftSim.querySelectorAll('[data-sim-day]'));
    const simBody = driftSim.querySelector('[data-sim-body]');
    const simHeadline = driftSim.querySelector('[data-sim-headline]');
    const simBadge = driftSim.querySelector('[data-sim-badge]');
    const simSpeaker = driftSim.querySelector('[data-sim-speaker]');
    const simLog = driftSim.querySelector('[data-sim-log]');
    const simRail = driftSim.querySelector('[data-sim-rail]');
    const simAutoBtn = driftSim.querySelector('[data-sim-auto]');

    const renderDriftSim = (animate, shouldAnnounce) => {
      const state = DRIFT_STATES[simMode] && DRIFT_STATES[simMode][simDay];
      if (!state) return;
      modeBtns.forEach((btn) => {
        const active = btn.getAttribute('data-sim-mode') === simMode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      dayBtns.forEach((btn) => {
        const active = btn.getAttribute('data-sim-day') === simDay;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      if (simHeadline) simHeadline.textContent = state.headline;
      if (simBadge) {
        simBadge.textContent = state.badge;
        simBadge.setAttribute('data-tone', state.badgeTone);
      }
      ['spec', 'craft', 'context', 'trust'].forEach((key) => {
        const metric = state[key];
        const valEl = driftSim.querySelector(`[data-sim-val="${key}"]`);
        const barEl = driftSim.querySelector(`[data-sim-bar="${key}"]`);
        if (valEl) valEl.textContent = metric.text;
        if (barEl) {
          barEl.style.width = `${metric.pct}%`;
          barEl.setAttribute('data-tone', metric.tone);
        }
      });
      if (simSpeaker) {
        simSpeaker.textContent = state.speaker;
        simSpeaker.className = state.speakerClass;
      }
      if (simLog) simLog.textContent = state.log;
      if (shouldAnnounce) announce(`${state.headline}: ${state.badge}.`);
    };

    // Auto-tour playback stepping chronologically through all 6 states:
    // Chat Default (Day 1 -> 14 -> 30) then With Riftspec (Day 1 -> 14 -> 30) (WCAG 2.2.2 pausable)
    const TOUR_STEPS = [
      { mode: 'chat', day: '1', ms: 3600 },
      { mode: 'chat', day: '14', ms: 3800 },
      { mode: 'chat', day: '30', ms: 4600 },
      { mode: 'riftspec', day: '1', ms: 3600 },
      { mode: 'riftspec', day: '14', ms: 3800 },
      { mode: 'riftspec', day: '30', ms: 4800 },
    ];
    let tourTimer = null;
    let tourPlaying = !isMotionReduced();
    let tourHoverPaused = false;

    const getCurrentStepIndex = () => {
      const idx = TOUR_STEPS.findIndex((s) => s.mode === simMode && s.day === simDay);
      return idx >= 0 ? idx : 0;
    };

    const syncSimAutoBtn = () => {
      if (!simAutoBtn) return;
      simAutoBtn.setAttribute('aria-pressed', String(tourPlaying));
      simAutoBtn.setAttribute(
        'aria-label',
        tourPlaying ? 'Pause automatic workflow walkthrough' : 'Play automatic workflow walkthrough'
      );
      simAutoBtn.textContent = tourPlaying ? 'Pause' : 'Play';
    };

    const restartSimRail = (ms) => {
      if (!simRail) return;
      simRail.classList.remove('is-running');
      simRail.style.setProperty('--tour-dur', `${ms}ms`);
      void simRail.offsetWidth;
      if (tourPlaying && !tourHoverPaused && !isMotionReduced()) {
        simRail.classList.add('is-running');
      }
    };

    const stopSimTour = () => {
      window.clearTimeout(tourTimer);
      if (simRail) simRail.classList.remove('is-running');
    };

    const advanceSimStep = () => {
      const nextIdx = (getCurrentStepIndex() + 1) % TOUR_STEPS.length;
      const step = TOUR_STEPS[nextIdx];
      simMode = step.mode;
      simDay = step.day;
      renderDriftSim(true, false);
      return step;
    };

    const scheduleSimNext = (overrideMs) => {
      stopSimTour();
      if (!tourPlaying || tourHoverPaused || isMotionReduced()) return;
      const currentStep = TOUR_STEPS[getCurrentStepIndex()];
      const delayMs = overrideMs || currentStep.ms;
      restartSimRail(delayMs);
      tourTimer = window.setTimeout(() => {
        const nextStep = advanceSimStep();
        scheduleSimNext(nextStep.ms);
      }, delayMs);
    };

    const pauseManual = () => {
      tourPlaying = false;
      stopSimTour();
      syncSimAutoBtn();
    };

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        pauseManual();
        simMode = btn.getAttribute('data-sim-mode') || 'chat';
        renderDriftSim(true, true);
      });
    });
    dayBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        pauseManual();
        simDay = btn.getAttribute('data-sim-day') || '1';
        renderDriftSim(true, true);
      });
    });

    if (simAutoBtn) {
      simAutoBtn.addEventListener('click', () => {
        tourPlaying = !tourPlaying;
        syncSimAutoBtn();
        if (tourPlaying && !isMotionReduced()) {
          const nextStep = advanceSimStep();
          scheduleSimNext(nextStep.ms);
        } else {
          stopSimTour();
        }
      });
    }

    driftSim.addEventListener('mouseenter', () => {
      tourHoverPaused = true;
      stopSimTour();
    });
    driftSim.addEventListener('mouseleave', () => {
      tourHoverPaused = false;
      if (tourPlaying) scheduleSimNext();
    });
    driftSim.addEventListener('focusin', () => {
      tourHoverPaused = true;
      stopSimTour();
    });
    driftSim.addEventListener('focusout', (ev) => {
      if (!driftSim.contains(ev.relatedTarget)) {
        tourHoverPaused = false;
        if (tourPlaying) scheduleSimNext();
      }
    });

    window.addEventListener('riftspec:motion-change', (ev) => {
      const paused = Boolean(ev.detail && ev.detail.paused);
      tourPlaying = !paused && !isMotionReduced();
      syncSimAutoBtn();
      if (tourPlaying) scheduleSimNext();
      else stopSimTour();
    });

    syncSimAutoBtn();
    if (tourPlaying) scheduleSimNext();
  }

  // Safe 404 route display
  const missingPathEl = document.getElementById('missing-route-path');
  if (missingPathEl) {
    missingPathEl.textContent = window.location.pathname || '/unknown';
  }

  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      root.removeAttribute('data-hydrating');
    });
  });
})();
