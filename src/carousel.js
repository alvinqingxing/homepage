export function initAppsCarousel({ root, prefersReducedMotion }) {
  if (!root) return null;

  const track = root.querySelector(".apps-track");
  const slides = Array.from(root.querySelectorAll(".app-card"));
  const controls = root.querySelector(".carousel-controls");
  const prevBtn = root.querySelector(".carousel-prev");
  const nextBtn = root.querySelector(".carousel-next");
  const dotsContainer = root.querySelector(".carousel-dots");
  const statusEl = root.querySelector(".carousel-status");

  if (!track || slides.length === 0) return null;

  const titles = slides.map(
    (slide, index) =>
      slide.querySelector(".app-title")?.textContent?.trim() ||
      `App ${index + 1}`,
  );

  let stops = [];
  let dotButtons = [];
  let activeIndex = 0;
  let scrollRaf = null;

  function computeStops() {
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const paddingLeft = parseFloat(getComputedStyle(track).paddingLeft) || 0;
    const nextStops = [];

    slides.forEach((slide, index) => {
      const raw = Math.round(slide.offsetLeft - paddingLeft);
      const clamped = Math.min(maxScroll, Math.max(0, raw));

      if (
        nextStops.length === 0 ||
        Math.abs(clamped - nextStops[nextStops.length - 1].left) > 2
      ) {
        nextStops.push({ left: clamped, startIndex: index });
      }
    });

    return nextStops;
  }

  function formatStopLabel(stopIndex, prefix) {
    const visibleCount = Math.max(1, slides.length - stops.length + 1);
    const start = stops[stopIndex]?.startIndex ?? 0;
    const end = Math.min(slides.length - 1, start + visibleCount - 1);

    if (start === end) {
      return `${prefix} ${titles[start]} (${start + 1} of ${slides.length})`;
    }

    const visibleTitles = titles.slice(start, end + 1).join(" and ");
    return `${prefix} ${visibleTitles} (${start + 1}–${end + 1} of ${slides.length})`;
  }

  function getClosestStopIndex() {
    const scrollLeft = track.scrollLeft;
    let closest = 0;
    let minDist = Infinity;

    for (let i = 0; i < stops.length; i++) {
      const dist = Math.abs(stops[i].left - scrollLeft);
      if (dist < minDist) {
        minDist = dist;
        closest = i;
      }
    }

    return closest;
  }

  function syncUi(index) {
    activeIndex = Math.min(Math.max(0, index), Math.max(0, stops.length - 1));

    if (prevBtn) {
      prevBtn.disabled = activeIndex <= 0;
    }

    if (nextBtn) {
      nextBtn.disabled = activeIndex >= stops.length - 1;
    }

    dotButtons.forEach((dot, i) => {
      if (i === activeIndex) {
        dot.setAttribute("aria-current", "true");
      } else {
        dot.removeAttribute("aria-current");
      }
    });
  }

  function goToStop(index, { announce = false } = {}) {
    if (stops.length === 0) return;

    const targetIndex = Math.min(Math.max(0, index), stops.length - 1);
    const behavior = prefersReducedMotion?.matches ? "auto" : "smooth";

    track.scrollTo({
      left: stops[targetIndex].left,
      behavior,
    });

    syncUi(targetIndex);

    if (announce && statusEl) {
      statusEl.textContent = formatStopLabel(targetIndex, "Showing");
    }
  }

  function rebuildDots() {
    if (!dotsContainer) return;
    dotsContainer.textContent = "";
    dotButtons = [];

    stops.forEach((_, index) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "carousel-dot";
      dot.setAttribute("aria-label", formatStopLabel(index, "Show"));
      dot.addEventListener("click", () => {
        goToStop(index, { announce: true });
      });
      dotsContainer.appendChild(dot);
      dotButtons.push(dot);
    });
  }

  function refreshLayout() {
    const prevCount = stops.length;
    stops = computeStops();

    if (controls) {
      controls.hidden = stops.length <= 1;
    }

    if (stops.length !== prevCount) {
      rebuildDots();
    } else {
      dotButtons.forEach((dot, index) => {
        dot.setAttribute("aria-label", formatStopLabel(index, "Show"));
      });
    }

    syncUi(getClosestStopIndex());
  }

  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      goToStop(activeIndex - 1, { announce: true });
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      goToStop(activeIndex + 1, { announce: true });
    });
  }

  track.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      goToStop(activeIndex + 1, { announce: true });
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      goToStop(activeIndex - 1, { announce: true });
    } else if (event.key === "Home") {
      event.preventDefault();
      goToStop(0, { announce: true });
    } else if (event.key === "End") {
      event.preventDefault();
      goToStop(stops.length - 1, { announce: true });
    }
  });

  function scheduleSync() {
    if (scrollRaf !== null) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = null;
      syncUi(getClosestStopIndex());
    });
  }

  track.addEventListener("scroll", scheduleSync, { passive: true });
  track.addEventListener("scrollend", () => {
    syncUi(getClosestStopIndex());
  });

  if (typeof ResizeObserver === "function") {
    const resizeObserver = new ResizeObserver(() => {
      refreshLayout();
    });
    resizeObserver.observe(track);
  } else {
    window.addEventListener("resize", refreshLayout, { passive: true });
  }

  refreshLayout();

  return { refreshLayout, goToStop };
}
