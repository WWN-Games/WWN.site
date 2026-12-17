/* ============================================================================
   WWN — общий интерфейс: шапка, прогресс, scrollspy, reveal, год.
   Скрипт переживает View Transitions: на каждом astro:page-load старые
   обработчики и observers отменяются, затем создаются новые.
   ============================================================================ */

import { navigate, type TransitionBeforeSwapEvent } from "astro:transitions/client";

import { nextFocusIndex, prefersReducedMotion } from "../lib/utils";

const REVEAL = { threshold: 0, rootMargin: "0px" };
let revealObserver: IntersectionObserver | null = null;
let cleanup: (() => void) | null = null;

function initYear(): void {
  const year = document.querySelector("#year");
  if (year) year.textContent = String(new Date().getFullYear());
}

/** Плашка «Новинка!» исчезает по дате без пересборки сайта. */
function initNewBadges(): void {
  const today = new Date().toISOString().slice(0, 10);
  for (const badge of document.querySelectorAll<HTMLElement>("[data-new-until]")) {
    const until = badge.dataset.newUntil;
    if (until && until < today) badge.remove();
  }
}

function initNavGroups(signal: AbortSignal): void {
  const groups = [...document.querySelectorAll<HTMLElement>(".nav-group")];
  if (!groups.length) return;

  const setOpen = (group: HTMLElement, open: boolean): void => {
    group.classList.toggle("is-open", open);
    group
      .querySelector<HTMLButtonElement>(".nav-group__trigger")
      ?.setAttribute("aria-expanded", String(open));
  };
  const closeAll = (except?: HTMLElement): void => {
    for (const group of groups) {
      if (group !== except) setOpen(group, false);
    }
  };

  for (const group of groups) {
    const trigger = group.querySelector<HTMLButtonElement>(".nav-group__trigger");
    if (!trigger) continue;
    trigger.addEventListener(
      "click",
      () => {
        const next = !group.classList.contains("is-open");
        closeAll(group);
        setOpen(group, next);
      },
      { signal },
    );
    group.addEventListener(
      "focusout",
      (event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || !group.contains(next)) setOpen(group, false);
      },
      { signal },
    );
  }

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      for (const group of groups) {
        if (!group.contains(target)) setOpen(group, false);
      }
    },
    { signal },
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") closeAll();
    },
    { signal },
  );
}

const LANG_STORAGE_KEY = "wwn-lang";

/* Статический HTML не знает runtime query/hash: переносим их на ссылки
   переключателя, чтобы сравнение и якорь статьи не терялись при смене языка. */
function syncLanguageLinks(): void {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(".lang a[data-lang]")) {
    const url = new URL(link.href, location.origin);
    url.search = location.search;
    url.hash = location.hash;
    link.href = url.href;
  }
}

function initLangSwitcher(signal: AbortSignal): void {
  syncLanguageLinks();

  const roots = [...document.querySelectorAll<HTMLElement>(".lang")];
  if (!roots.length) return;

  const menuLinks = (root: HTMLElement): HTMLAnchorElement[] => [
    ...root.querySelectorAll<HTMLAnchorElement>(".lang__menu a[data-lang]"),
  ];
  const setMenuOpen = (root: HTMLElement, open: boolean): void => {
    root.classList.toggle("is-open", open);
    root
      .querySelector<HTMLButtonElement>(".lang__trigger")
      ?.setAttribute("aria-expanded", String(open));
  };
  const closeMenus = (except?: HTMLElement): void => {
    for (const root of roots) {
      if (root !== except) setMenuOpen(root, false);
    }
  };

  for (const root of roots) {
    const trigger = root.querySelector<HTMLButtonElement>(".lang__trigger");
    const menu = root.querySelector<HTMLElement>(".lang__menu");
    if (!trigger || !menu) continue;

    trigger.addEventListener(
      "click",
      (event) => {
        event.stopPropagation();
        const open = !root.classList.contains("is-open");
        closeMenus(root);
        setMenuOpen(root, open);
      },
      { signal },
    );

    trigger.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        closeMenus(root);
        setMenuOpen(root, true);
        menuLinks(root)[0]?.focus();
      },
      { signal },
    );

    menu.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          setMenuOpen(root, false);
          trigger.focus();
          return;
        }
        const links = menuLinks(root);
        const next = nextFocusIndex(links, event);
        if (next === -1) return;
        event.preventDefault();
        links[next]?.focus();
      },
      { signal },
    );

    root.addEventListener(
      "focusout",
      (event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || !root.contains(next)) setMenuOpen(root, false);
      },
      { signal },
    );
  }

  document.addEventListener(
    "click",
    (event) => {
      if (!(event instanceof MouseEvent)) return;
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.defaultPrevented
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>(".lang a[data-lang]");
      if (!link) return;

      const url = new URL(link.href, location.origin);
      url.search = location.search;
      url.hash = location.hash;
      link.href = url.href;
      try {
        localStorage.setItem(LANG_STORAGE_KEY, link.dataset.lang ?? "");
      } catch {
        // приватный режим — выбор не сохранится
      }
      const root = link.closest<HTMLElement>(".lang");
      if (root) setMenuOpen(root, false);
      event.preventDefault();
      void navigate(url.href, {
        sourceElement: link,
        info: { langSwitch: true },
      });
    },
    { capture: true, signal },
  );

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest(".lang")) closeMenus();
    },
    { signal },
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") closeMenus();
    },
    { signal },
  );
}

function initMobileNav(signal: AbortSignal): void {
  const burger = document.querySelector<HTMLElement>("#burger");
  const mobileNav = document.querySelector<HTMLElement>("#mobileNav");
  if (!burger || !mobileNav) return;

  mobileNav.addEventListener(
    "click",
    (event) => {
      if ((event.target as HTMLElement).closest("a")) mobileNav.hidePopover();
    },
    { signal },
  );
  mobileNav.addEventListener(
    "toggle",
    (event) => {
      burger.setAttribute("aria-expanded", String((event as ToggleEvent).newState === "open"));
    },
    { signal },
  );
  window.matchMedia("(min-width: 901px)").addEventListener(
    "change",
    (event) => {
      if (event.matches) mobileNav.hidePopover();
    },
    { signal },
  );
}

function initReveal(): void {
  document.documentElement.classList.add("reveal-ready");
  const elements = [...document.querySelectorAll<HTMLElement>("[data-reveal]")].filter(
    (element) => !element.classList.contains("is-in"),
  );
  if (!elements.length) return;

  if (document.documentElement.dataset.langSwitch === "true" || prefersReducedMotion()) {
    for (const element of elements) element.classList.add("is-in");
    return;
  }

  revealObserver ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-in");
      revealObserver?.unobserve(entry.target);
    }
  }, REVEAL);

  for (const element of elements) revealObserver.observe(element);
}

function initScroll(signal: AbortSignal): void {
  const header = document.querySelector("#header");
  if (!header) return;

  const progress = document.querySelector<HTMLElement>("#scrollProgress");
  const toTop = document.querySelector<HTMLElement>("#toTop");

  let maxScroll = 0;
  const measureScroll = () => {
    maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  };
  measureScroll();
  const resizeObserver = new ResizeObserver(measureScroll);
  resizeObserver.observe(document.body);
  signal.addEventListener("abort", () => resizeObserver.disconnect(), { once: true });

  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    header.classList.toggle("is-scrolled", y > 18);

    if (progress) {
      progress.style.transform = `scaleX(${maxScroll > 0 ? Math.min(y / maxScroll, 1) : 0})`;
    }

    if (toTop) toTop.classList.toggle("is-visible", y > Math.min(700, maxScroll * 0.5));
  };
  const schedule = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  };

  update();
  window.addEventListener("scroll", schedule, { passive: true, signal });

  if (toTop) {
    toTop.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      },
      { signal },
    );
  }
}

function boot(): void {
  cleanup?.();

  const controller = new AbortController();
  const { signal } = controller;

  initYear();
  initNewBadges();
  initNavGroups(signal);
  initLangSwitcher(signal);
  initMobileNav(signal);
  initScroll(signal);
  initReveal();

  cleanup = () => {
    controller.abort();
    revealObserver?.disconnect();
    revealObserver = null;
  };
}

function isLangSwitchSource(event: TransitionBeforeSwapEvent): boolean {
  const source = event.sourceElement;
  return source instanceof Element && source.matches(".lang a[data-lang]");
}

function syncDatabaseTab(doc: Document, url: URL): void {
  const buttons = [...doc.querySelectorAll<HTMLButtonElement>("#databaseTabs .tab[data-tab]")];
  if (!buttons.length) return;
  const ids = buttons.map((button) => button.dataset.tab).filter((id): id is string => Boolean(id));
  const hash = url.hash.slice(1);
  const params = new URLSearchParams(url.search);
  const deep = params.get("compare") ?? params.get("card") ?? "";
  const paramTab = deep.split(":", 1)[0];
  const active = ids.includes(hash) ? hash : paramTab && ids.includes(paramTab) ? paramTab : ids[0];
  if (active) doc.documentElement.dataset.dbTab = active;
}

document.addEventListener("astro:before-swap", (event) => {
  cleanup?.();
  cleanup = null;

  const swapEvent = event as TransitionBeforeSwapEvent;
  syncDatabaseTab(swapEvent.newDocument, swapEvent.to);
  if (isLangSwitchSource(swapEvent)) {
    const root = swapEvent.newDocument.documentElement;
    root.dataset.langSwitch = "true";
    root.dataset.langScroll = String(Math.round(window.scrollY));
  }
});

document.addEventListener("astro:after-swap", () => {
  const root = document.documentElement;
  if (root.dataset.langSwitch !== "true") return;
  const scrollY = Number(root.dataset.langScroll);
  if (Number.isFinite(scrollY) && scrollY > 0) {
    window.scrollTo({ top: scrollY, left: 0, behavior: "instant" });
  }
});

document.addEventListener("astro:page-load", boot);
boot();
