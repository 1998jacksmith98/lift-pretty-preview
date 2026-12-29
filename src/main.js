(() => {
  const doc = document.documentElement;
  const header = document.querySelector(".site-header");
  const navToggle = document.querySelector(".nav-toggle");
  const navOverlay = document.querySelector("#nav-overlay");
  const navLinks = document.querySelectorAll("[data-nav-link]");
  const form = document.querySelector("#enquire-form");
  const formWrap = document.querySelector(".form-wrap");
  const formSuccess = document.querySelector(".form-success");
  const resetFormBtn = document.querySelector("[data-reset-form]");
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const setNavOpen = (open) => {
    if (!navToggle || !navOverlay) return;
    navToggle.setAttribute("aria-expanded", String(open));
    navOverlay.hidden = !open;
    doc.classList.toggle("nav-open", open);
    navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };

  navToggle?.addEventListener("click", () => {
    const open = navToggle.getAttribute("aria-expanded") !== "true";
    setNavOpen(open);
  });

  navLinks.forEach((link) => {
    link.addEventListener("click", () => setNavOpen(false));
  });

  navOverlay?.addEventListener("click", (event) => {
    if (event.target === navOverlay) setNavOpen(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setNavOpen(false);
  });

  let lastY = window.scrollY;
  const onScroll = () => {
    const y = window.scrollY;
    header?.classList.toggle("is-scrolled", y > 12);
    lastY = y;
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener("click", (event) => {
      const id = anchor.getAttribute("href");
      if (!id || id === "#") return;
      const target = document.querySelector(id);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
      history.pushState(null, "", id);
    });
  });

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    formWrap?.classList.add("is-sent");
    formSuccess?.removeAttribute("hidden");
    form.setAttribute("aria-hidden", "true");
    formSuccess?.focus();
  });

  resetFormBtn?.addEventListener("click", () => {
    form?.reset();
    formWrap?.classList.remove("is-sent");
    formSuccess?.setAttribute("hidden", "");
    form?.removeAttribute("aria-hidden");
  });

  // FAQ accordion
  document.querySelectorAll(".faq-item").forEach((item) => {
    const button = item.querySelector(".faq-q");
    const panel = item.querySelector(".faq-a");
    if (!button || !panel) return;
    button.addEventListener("click", () => {
      const open = item.classList.contains("is-open");
      document.querySelectorAll(".faq-item.is-open").forEach((other) => {
        other.classList.remove("is-open");
        other.querySelector(".faq-q")?.setAttribute("aria-expanded", "false");
      });
      if (!open) {
        item.classList.add("is-open");
        button.setAttribute("aria-expanded", "true");
      } else {
        button.setAttribute("aria-expanded", "false");
      }
    });
  });

  // Reveal on scroll
  if (!prefersReducedMotion && "IntersectionObserver" in window) {
    const reveals = document.querySelectorAll("[data-reveal]");
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: "0px 0px -8% 0px" }
    );
    reveals.forEach((el) => io.observe(el));
  } else {
    document.querySelectorAll("[data-reveal]").forEach((el) => el.classList.add("is-in"));
  }

  // Video: play when near viewport
  const video = document.querySelector(".train-video");
  if (video instanceof HTMLVideoElement) {
    const playSafe = () => {
      const p = video.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    };
    if ("IntersectionObserver" in window) {
      const vio = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) playSafe();
            else video.pause();
          });
        },
        { threshold: 0.25 }
      );
      vio.observe(video);
    } else {
      playSafe();
    }
  }
})();
