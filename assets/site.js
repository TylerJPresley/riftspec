(() => {
  const root = document.documentElement;
  const btn = document.querySelector("[data-theme-toggle]");

  const updateLabel = () => {
    if (!btn) return;
    const isLight = root.getAttribute("data-theme") === "light";
    btn.textContent = isLight ? "☾ Dark" : "☀ Light";
    btn.setAttribute("aria-label", isLight ? "Switch to dark mode" : "Switch to light mode");
  };

  if (btn) {
    updateLabel();
    btn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      root.setAttribute("data-theme", next);
      try {
        localStorage.setItem("riftspec-theme", next);
      } catch {}
      updateLabel();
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
    pre.appendChild(copy);
  }
})();
