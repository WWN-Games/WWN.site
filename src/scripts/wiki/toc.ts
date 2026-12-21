/* ============================================================================
   WWN — оглавление статьи: раскрытие на десктопе, scrollspy, переход к якорю.
   Скрипт переживает View Transitions: инициализация на каждом astro:page-load.
   ============================================================================ */

import { prefersReducedMotion } from "@/lib/utils";

const WIDE_QUERY = "(min-width: 1241px)";
/** Запас под фиксированную шапку: заголовок после перехода оказывается выше линии. */
const SPY_EXTRA = 44;

let cleanup: (() => void) | null = null;

/** Плавный переход к якорю при загрузке страницы (scroll-padding-top задаёт CSS). */
function scrollToHash(): void {
  const raw = window.location.hash.slice(1);
  if (!raw) return;
  let target: HTMLElement | null = null;
  try {
    target = document.getElementById(decodeURIComponent(raw));
  } catch {
    target = document.getElementById(raw);
  }
  if (!target) return;
  target.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

function initToc(): void {
  cleanup?.();
  cleanup = null;

  const toc = document.querySelector<HTMLDetailsElement>(".article__toc");
  const body = document.querySelector<HTMLElement>(".article__body");

  /* На десктопе список раскрыт, на мобильных — свёрнут (высота в CSS). */
  if (toc) toc.open = window.matchMedia(WIDE_QUERY).matches;

  scrollToHash();

  if (!toc || !body) return;

  const links = [...toc.querySelectorAll<HTMLAnchorElement>("a[href^='#']")];
  const headings = [...body.querySelectorAll<HTMLElement>("h2, h3")].filter(
    (heading) => heading.id,
  );
  if (!links.length || !headings.length) return;

  const aside = toc.closest<HTMLElement>(".article__aside");
  const controller = new AbortController();
  const { signal } = controller;

  let offsets: number[] = [];
  let spyLine = 120;
  let ticking = false;
  let frame = 0;
  let pinned: number | null = null;
  let pinTimer = 0;
  let lastActive = -1;

  const measure = (): void => {
    const header = document.querySelector<HTMLElement>(".header");
    spyLine = (header?.offsetHeight ?? 74) + SPY_EXTRA;
    offsets = headings.map((heading) => heading.getBoundingClientRect().top + window.scrollY);
  };

  const applyActive = (index: number): void => {
    if (index === lastActive) return;
    lastActive = index;
    links.forEach((link, i) => {
      const active = i === index;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
    /* Держим активный пункт на виду, если оглавление прокручивается. */
    const activeLink = links[index];
    if (activeLink && aside && aside.scrollHeight > aside.clientHeight + 4) {
      const asideRect = aside.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      if (linkRect.top < asideRect.top + 8 || linkRect.bottom > asideRect.bottom - 8) {
        aside.scrollBy({
          top: linkRect.top - asideRect.top - aside.clientHeight / 3,
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
      }
    }
  };

  const update = (): void => {
    ticking = false;
    frame = 0;
    if (pinned !== null) {
      applyActive(pinned);
      return;
    }
    const line = window.scrollY + spyLine;
    let current = 0;
    for (let index = 0; index < offsets.length; index += 1) {
      const offset = offsets[index];
      if (offset !== undefined && offset <= line) current = index;
    }
    /* У конца страницы последний раздел может не доехать до линии спая —
       подсвечиваем его, иначе активным остаётся пункт выше. */
    const atBottom =
      window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    if (atBottom) current = links.length - 1;
    applyActive(Math.min(current, links.length - 1));
  };

  const schedule = (): void => {
    if (ticking) return;
    ticking = true;
    frame = requestAnimationFrame(update);
  };

  const clearPin = (): void => {
    if (pinned === null) return;
    pinned = null;
    window.clearTimeout(pinTimer);
    schedule();
  };

  const remeasure = (): void => {
    measure();
    schedule();
  };

  links.forEach((link, index) => {
    link.addEventListener(
      "click",
      () => {
        pinned = index;
        lastActive = -1;
        applyActive(index);
        window.clearTimeout(pinTimer);
        pinTimer = window.setTimeout(clearPin, 2000);
        if (!window.matchMedia(WIDE_QUERY).matches) toc.open = false;
      },
      { signal },
    );
  });

  window.addEventListener("scroll", schedule, { passive: true, signal });
  window.addEventListener("scrollend", clearPin, { signal });
  window.addEventListener("wheel", clearPin, { passive: true, signal });
  window.addEventListener("touchstart", clearPin, { passive: true, signal });
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && toc.open && !window.matchMedia(WIDE_QUERY).matches) {
        toc.open = false;
      }
      clearPin();
    },
    { signal },
  );
  window.addEventListener("resize", remeasure, { signal });
  document.fonts.ready
    .then(() => {
      if (!signal.aborted) remeasure();
    })
    .catch(() => {});

  const observer = new ResizeObserver(remeasure);
  observer.observe(body);

  measure();
  update();

  cleanup = () => {
    window.clearTimeout(pinTimer);
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    observer.disconnect();
    controller.abort();
  };
}

document.addEventListener("astro:before-swap", () => {
  cleanup?.();
  cleanup = null;
});
document.addEventListener("astro:page-load", initToc);
initToc();
