# Архитектура вики

Вики целиком строится на сборке из Content Collections: отдельных сгенерированных HTML/JSON в репозитории нет, синхронизировать вручную ничего не нужно.

## Маршруты

| Страница | Файл-роут | URL |
| --- | --- | --- |
| Хаб RU | `src/pages/wiki/index.astro` | `/wiki/` |
| Статья RU | `src/pages/wiki/[...slug].astro` | `/wiki/<раздел>/<статья>/` |
| Хаб EN | `src/pages/en/wiki/index.astro` | `/en/wiki/` |
| Статья EN | `src/pages/en/wiki/[...slug].astro` | `/en/wiki/<раздел>/<статья>/` |

`getStaticPaths()` берёт статьи из коллекции (`getEntries(lang)`), поэтому каждая статья — статическая страница. RU живёт в корне, EN — с префиксом `/en/` (i18n в `astro.config.ts`), base сайта — `/WWN.site`.

## Туториалы

Туториалы — отдельная коллекция `tutorials` (`src/content/tutorials/{ru,en}/<slug>.md`), а не раздел вики. Они не попадают в сайдбар, хаб, статистику, related и пейджер вики. Маршруты — `/tutorials/` и `/tutorials/<slug>/` (EN — `/en/...`), компоненты — `src/components/tutorials/`, данные — `src/lib/tutorials.ts`, стили хаба — `src/styles/tutorials.css`. У туториалов собственный сайдбар, пейджер и поиск с областью `/tutorials/`; поиск вики ограничен `/wiki/`. Подробности по контенту — `docs/content.md`.

## Навигация и блоки — из коллекций

Всё считает `src/lib/wiki.ts` на сборке:

| Функция | Что даёт |
| --- | --- |
| `getEntries` / `getPublished` | статьи языка (в dev — с черновиками), порядок: раздел → `order` → title |
| `getNav` | разделы с опубликованными статьями — сайдбар и хаб |
| `getRelated` | «Читать также»: исходящие и входящие `.md`-ссылки + соседи по разделу, максимум 4 |
| `getPager` | предыдущая/следующая статья в общем порядке |

Компоненты — в `src/components/wiki/`: `WikiSidebar` (на `WikiSidebarShell`), `WikiHub`, `Related`, `Pager`, `Toc`, `Breadcrumbs`, `ArticleMeta`. Общие цифры сайта — `collectStats()` из `src/lib/stats.ts`. Оглавление строится из `headings` рендера (`h2`/`h3`, если их не меньше трёх). Меню, related и пейджер руками не правятся.

## Черновики

`includeDrafts = import.meta.env.DEV` (`src/lib/wiki.ts`): `draft: true` виден в `pnpm dev`, но `pnpm build` его не собирает — страницы нет, в сайдбаре, хабе, related, пейджере и поиске он не появляется. Чтобы опубликовать — `draft: false` или удалить строку в обеих языковых версиях.

## Поиск

- Pagefind (`astro-pagefind` в `astro.config.ts`) индексирует HTML на `pnpm build` и кладёт бандл в `dist/pagefind/`.
- Индексируются только статьи вики и туториалов: у `<article>` стоит `data-pagefind-body`, раздел — фильтр `data-pagefind-filter="section:<id>"`, заголовок — `data-pagefind-meta="title"`. Служебные блоки помечены `data-pagefind-ignore`.
- UI — `src/components/search/WikiSearch.svelte` (в сайдбаре, Ctrl/Cmd+K): поиск, фильтры по разделам, недавние запросы. Компонент принимает `searchScope: "wiki" | "tutorials"` и фильтрует выдачу по префиксу URL; у каждого скоупа свой ключ недавних запросов. Загрузка бандла и хелперы URL — в `src/lib/search.ts`.
- В `pnpm dev` сервер отдаёт `/pagefind/` из `dist/`: если `pnpm build` ещё не запускался, поиск не заработает — соберите сайт или смотрите через `pnpm preview`.

## Локально

```bash
pnpm dev          # dev-сервер Astro, base /WWN.site (порт по умолчанию 4321)
pnpm build        # dist/ + индекс Pagefind
pnpm build:timings # сборка с отчётом, где потрачено время
pnpm preview      # предпросмотр собранного сайта
```

Под управлением агента / в неинтерактивном режиме Astro сам переводит серверы в фон. Управлять ими можно явно:

```bash
pnpm exec astro dev --background
pnpm exec astro dev status
pnpm exec astro dev logs
pnpm exec astro dev stop

pnpm exec astro preview --background
pnpm exec astro preview status
pnpm exec astro preview logs
pnpm exec astro preview stop
```

Для Playwright используется foreground-режим `astro preview --ignore-lock`.

- Статьи — `docs/content.md`, данные базы — `docs/data.md`, ассеты — `docs/assets.md`.
- В каждой статье есть ссылки «Редактировать» и «Сообщить» на GitHub: файл статьи — `src/content/wiki/<язык>/<slug>.md`, файл туториала — `src/content/tutorials/<язык>/<slug>.md`.
