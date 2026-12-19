/**
 * Lightweight, standalone GTM/GA4 dataLayer funnel telemetry for Explore Conway.
 * Zero external network calls, zero PII, safe under Node/SSR tests.
 */

export function pushDemoEvent(eventName, params = {}) {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: eventName,
    demo_name: "conway",
    page_path: window.location.pathname || "/demos/conway/",
    ...params,
  });
}

export function wireDemoTelemetry() {
  if (typeof document === "undefined" || typeof window === "undefined") return;

  const interacted = new Set();
  const trackOnce = (action) => {
    if (interacted.has(action)) return;
    interacted.add(action);
    pushDemoEvent("demo_interact", { action });
  };

  const handleLink = (ev) => {
    if (ev.type === "auxclick" && ev.button !== 1) return;
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;

    const link = target.closest("a[href]");
    if (!link) return;

    const href = link.getAttribute("href") || "";
    const ctaType = link.getAttribute("data-cta") || "";
    const ctaLocation = link.getAttribute("data-cta-location") || "demo";
    const linkText = (link.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);

    if (href.includes("github.com")) {
      const repoMatch = href.match(/github\.com\/[^/]+\/([^/?#]+)/);
      pushDemoEvent("cta_github", {
        cta_location: ctaLocation,
        repo: repoMatch ? repoMatch[1] : "unknown",
        link_text: linkText || "GitHub",
        link_url: href,
      });
    } else if (ctaType === "get_started" || href.includes("#install")) {
      pushDemoEvent("cta_get_started", {
        cta_location: ctaLocation,
        link_text: linkText || "Install",
        link_url: href,
      });
    } else if (href.includes("blueprints.html")) {
      pushDemoEvent("demo_blueprint_open", {
        cta_location: ctaLocation,
        link_url: href,
      });
    } else if (href.startsWith("https://riftspec.com/")) {
      pushDemoEvent("demo_host_return", {
        cta_location: ctaLocation,
        link_url: href,
      });
    }
  };

  document.addEventListener("click", (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (target) {
      if (target.closest("#picker-spin-btn, #picker-again-btn")) {
        trackOnce("random_spin");
      } else if (target.closest(".bp-tab")) {
        trackOnce("blueprint_tab");
      }
    }
    handleLink(ev);
  });

  document.addEventListener("auxclick", handleLink);
}
