# Ассеты

Два корня: `src/assets/` — файлы, которые Astro обрабатывает на сборке (импортируются из кода и Markdown); `public/` — отдаётся как есть (копируется в `dist/` без изменений).

## src/assets

| Папка | Что внутри |
| --- | --- |
| `fonts/` | woff2: Onest (вариативный 100–900, полный набор — латиница и кириллица), Geist Mono (сабсеты latin/cyrillic), Science Gothic (сабсеты latin/cyrillic), рядом лицензии `OFL-*.txt`. Подключаются через Fonts API в `astro.config.ts` (`cssVariable`: `--font-body`, `--font-mono`, `--font-display`), `<Font>` в `src/layouts/BaseLayout.astro` подключает их (display и body — с preload) |
| `img/lore/` | картинки статей вики и туториалов (карты эпох, портреты, территории, обложки и иллюстрации). Astro оптимизирует их в AVIF |
| `img/gallery/` | скриншоты галереи; список и подписи — `src/data/gallery.json` |
| `img/factions/` | SVG-эмблемы фракций; `FactionCard` подключает их через `import.meta.glob`, имя файла указано в `factions.json` |

## public

| Путь | Что внутри |
| --- | --- |
| `img/brand/` | `logo.svg` (Aurora-вордмарк), `favicon.svg` (анимированная зелёная эмблема), `icon-192.png`, `icon-512.png` — бренд и статичные иконки PWA/Apple |
| `img/bg/preview.webp` | превью для соцсетей (`og:image`, 1200×630). **Остаётся WebP** — скраперы не понимают AVIF |
| `img/database/` | иконки карточек `<id>.avif`, ширина не более 256 px (бокс карточки 256 px) |
| `img/database/mini/` | дополнительные мини-иконки карточек `<id>.avif` (необязательно, загружаются через админку) |
| `img/maps/` | скриншоты карт `<id>.avif` |
| `img/feats/` | картинки подвигов `<id>.avif` |
| `audio/` | mp3: гимны фракций, пример речи; подключаются в статьях через `<audio src="../assets/audio/...">` |
| `video/` | mp4 с AV1: ролики для статей вики и туториалов; подключаются через `<video src="../assets/video/...">` |
| `robots.txt` | `Allow: /` и ссылка на `sitemap-index.xml` |
| `site.webmanifest` | PWA-манифест: имя, `start_url`, иконки из `img/brand/` |

## Правила замены

- Замена картинки — положить новый файл **с тем же именем** на место старого; ссылки менять не нужно.
- Переименование или смена формата — обновить все ссылки: путь в статье вики, `image`/`emblem` в `src/data/*.json`, `image` в `src/data/gallery.json`.
- Новая иконка базы — `public/img/database/<id>.avif` (имя = `id` карточки), не шире 256 px.
- Дополнительная мини-иконка юнита — `public/img/database/mini/<id>.avif`; загружается отдельным полем в админке и показывается только в полной карточке. Если файла нет, поле остаётся пустым и иконка не выводится.
- Картинки статей — только `src/assets/img/lore/`, скриншоты — только `src/assets/img/gallery/`; галерея и статьи не смешиваются.
- Все картинки контента — AVIF. Image service (`src/lib/image-service.ts`) по умолчанию переводит изображения Astro в AVIF, SVG не трогает. Исключения: `preview.webp` и PNG-иконки манифеста.
- Галерея: исходника шириной ~1600 px достаточно (лайтбокс показывает до 1240 px), варианты размеров (320–960) Astro делает сам.

## Пережатие

```bash
# AVIF без альфы
ffmpeg -i in.png -c:v libsvtav1 -crf 30 -preset 4 -pix_fmt yuv420p -svtav1-params tune=0 out.avif

# AVIF с альфой
avifenc -q 58 --qalpha 80 -s 6 in.png out.avif

# AVIF без потери качества (вход — PNG, WebP сначала декодировать через ffmpeg)
avifenc --lossless -s 6 in.png out.avif

# Видео: AV1 в MP4; для ролика без звука добавить -an
ffmpeg -i in.mp4 -c:v libsvtav1 -preset 4 -crf 30 -pix_fmt yuv420p -svtav1-params tune=0 -c:a copy -movflags +faststart out.mp4

# WebP — только для og-banner
ffmpeg -i in.png -c:v libwebp -quality 78 -compression_level 6 out.webp
```

## CSS и шрифты

- `src/styles/tokens.css` — дизайн-токены, общие для сайта и админки.
- `src/styles/ui.css` — общая база, кнопки, icon-btn и UI-примитивы (page-intro, карточки, таблицы, тулбары).
- `src/styles/style.css` — фон и каркас сайта, шапка и главная.
- `src/styles/wiki.css` — только страницы вики и общие стили статей.
- `src/styles/tutorials.css` — хаб и карточки туториалов.
- `src/styles/database.css` — только страница базы данных.
- `admin/src/app.css` — только локальная админка; подключает `tokens.css` и `ui.css`, но не стили страниц сайта.
- Трансформер — Lightning CSS (`vite.css.transformer: "lightningcss"` в `astro.config.ts`).
- Переменные `--font-display`, `--font-body`, `--font-mono` создаёт Fonts API: локальные woff2, `display: swap`. Onest — один вариативный файл 100–900 (latin + cyrillic), Geist Mono и Science Gothic — сабсеты latin/cyrillic с `unicode-range`. Меняете набор или веса — правьте блок `fonts` в `astro.config.ts`; внешние Google Fonts не используются.
- Onest обновляется из релиза [simpals/onest](https://github.com/simpals/onest/releases) (файл `fonts/webfonts/Onest[wght].woff2` + `OFL.txt`), Geist Mono — из набора Geist, Science Gothic — из Google Fonts (сабсеты уже нарезаны и лежат в репозитории).
- В шапке и футере логотип рисует `src/components/ui/BrandLogo.astro` (инлайновый Aurora-SVG с hover-анимацией штрихов и уникальными id градиентов по `uid`); `public/img/brand/logo.svg` остаётся копией вордмарка для внешних ссылок и превью.
- `favicon.svg` — анимированный SVG (SMIL: вращение и пульсация лучей); браузеры без поддержки анимации показывают первый кадр. `icon-192.png` и `icon-512.png` — статичные кадры для Apple/PWA; при замене favicon перегенерировать их из `favicon.svg`.
- Иконки — IconPark (outline, Apache-2.0): в `.astro`-шаблонах `astro-icon` + `@iconify-json/icon-park-outline` (`<Icon name="icon-park-outline:rocket" />`), в Svelte-островах `@icon-park/svg` + хелпер `src/components/ui/icon.ts`. Брендовые лого (Steam, Discord, Telegram, YouTube, Google Drive) — из `simple-icons` (CC0) там, где IconPark их не содержит. Ручные inline-SVG не используются, кроме `BrandLogo.astro`; эмблемы фракций и брендовые картинки (favicon, иконки PWA) — файлы в `src/assets`/`public`.

Локальный просмотр — `pnpm dev` (см. `docs/wiki.md`).
