(() => {
  const root = document.documentElement;
  const header = document.querySelector(".site-header");
  const themeBtn = document.querySelector("[data-theme-toggle]");
  const menuBtn = document.querySelector("[data-menu-toggle]");
  const nav = document.querySelector("#site-nav");

  const updateThemeLabel = () => {
    if (!themeBtn) return;
    const isLight = root.getAttribute("data-theme") === "light";
    themeBtn.textContent = isLight ? "☾ Dark" : "☀ Light";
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
    const code = pre.querySelector("code");
    if (!code) continue;
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copy-btn";
    copy.textContent = "Copy";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent.trim());
        copy.textContent = "Copied";
        setTimeout(() => {
          copy.textContent = "Copy";
        }, 1400);
      } catch {
        copy.textContent = "Failed";
        setTimeout(() => {
          copy.textContent = "Copy";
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
    for (const btn of buttons) {
      btn.addEventListener("click", () => activate(btn));
      btn.addEventListener("keydown", (event) => {
        const idx = buttons.indexOf(btn);
        if (event.key === "ArrowRight") {
          event.preventDefault();
          const next = buttons[(idx + 1) % buttons.length];
          activate(next);
          next.focus();
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          const prev = buttons[(idx - 1 + buttons.length) % buttons.length];
          activate(prev);
          prev.focus();
        }
      });
    }
  }
})();
