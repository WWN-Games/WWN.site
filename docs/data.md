# Данные базы

Данные лежат в `src/data/`, читаются Astro Content Collections (`src/content.config.ts`) и валидируются Zod-схемами из `src/lib/schemas.ts`. Схемы — источник правды: те же проверки гоняет `pnpm validate`, плюс ссылки, картинки и уникальность id.

## Файлы

| Файл | Коллекция | Что внутри |
| --- | --- | --- |
| `units.json` | `units` | юниты |
| `buildings.json` | `buildings` | строения |
| `misc.json` | `misc` | вооружение и технологии (вкладка «Разное») |
| `factions.json` | `factions` | фракции |
| `tags.json` | `tags` | реестр тегов |
| `sections.json` | `sections` | разделы вики |
| `maps.json` | `maps` | каталог карт |
| `gallery.json` | `gallery` | скриншоты |
| `videos.json` | `videos` | видео с YouTube |
| `feats.json` | `feats` | подвиги |
| `news.json` | `news` | новости главной и страницы `/news/` |
| `ratings.json` | `ratings` | рейтинг: ник и числовой рейтинг |
| `home.json` | — | настройки главной: версия, статус (`none` / `soon` — «Скоро» / `released` — «Новое») и внешние ссылки (редактируется в админке) |

- В JSON допустимы ключи-комментарии `_schema`/`_comment`: загрузчик читает только массив соответствующей коллекции.
- Все подписи — `{ "ru": "...", "en": "..." }`. Если `en` не писать, он станет равен `ru` (нормализация на границе данных). **Русский — источник истины.**

## Карточки: units.json, buildings.json и misc.json

Массивы `units`, `buildings` и `misc`; набор полей одинаковый, тип карточки больше не хранится — классификация задаётся тегами. «Разное» использует ту же карточку, поиск, фильтры и сравнение.

```json
{
  "id": "ahaosa",
  "name": { "ru": "Лодка ПВО", "en": "AA Boat" },
  "faction": "proton",
  "desc": { "ru": "…", "en": "…" },
  "tags": ["T1", "ship", "HOVER"],
  "cost": 100,
  "energy": 40,
  "hp": 320,
  "shield": 40,
  "armor": 5,
  "selfRegen": 2,
  "shieldRegen": 5,
  "speed": 0.9,
  "turnSpeed": 60,
  "range": 245,
  "vision": 20,
  "buildTime": 6,
  "weapons": [
    {
      "name": { "ru": "Главный калибр", "en": "Main gun" },
      "count": 2,
      "projectileCount": 2,
      "projectileDelay": 0.15,
      "damage": 80,
      "areaDamage": 40,
      "fireDelay": 1.5,
      "warmup": 0.5,
      "minRange": 100,
      "armourIgnoreAmount": 10,
      "tags": ["long", "splash", "front", "right"],
      "spread": 12,
      "splashRadius": 30
    }
  ],
  "builder": {
    "buildRange": 300,
    "repairSpeed": 15,
    "buildSpeed": 10,
    "healTags": ["tank", "bot"],
    "buildings": ["barracks", "tanks"]
  },
  "factories": [
    { "name": { "ru": "Аэродром", "en": "Aerodrome" }, "buildSpeed": 1.23, "producedUnits": ["ahaosa"] }
  ],
  "transports": [
    { "name": { "ru": "Трюм", "en": "Hold" }, "seats": 4, "cargoTags": ["tank"], "unload": ["shore", "water"] }
  ]
}
```

| Поле | Обяз. | Правила |
| --- | --- | --- |
| `id` | да | Уникален; общий namespace у юнитов и строений |
| `name`, `desc` | да | `{ ru, en }` |
| `faction` | да | `id` из `factions.json` |
| `tags` | да | Массив `id` обычных тегов из `tags.json` |
| `cost`, `energy`, `hp`, `buildTime` | да | Числа; `energy` обязательна даже при 0 |
| `shield`, `armor`, `selfRegen`, `shieldRegen`, `speed`, `turnSpeed`, `range`, `vision` | нет | Числа, допустимы дробные; можно не писать, если 0. `vision` — радиус обзора (`fogOfWarSightRange`) |
| `weapons` | нет | Массив орудий (см. ниже) |
| `missileDefense`, `torpedoDefense` | нет | `{ max, recharge }`: максимум зарядов и время восстановления 1 заряда, с |
| `laserDefense` | нет | `{ radius, points, regen }` — как у купольного щита |
| `domeShield` | нет | `{ radius, points, regen }` |
| `atmosphere` | нет | `{ time }` — время входа в атмосферу, с |
| `entrench` | нет | `{ digIn, digOut }` — время окапывания и покидания окопа, с |
| `capture` | нет | `{ time, radius }` — время захвата здания, с, и радиус поиска цели |
| `upgrade` | нет | `{ units, cost, energy, time }` — улучшение в другие зарегистрированные карточки; `units` — массив `id`, `time` — секунды |
| `tacticalInstallation`, `nuclearInstallation`, `hyperInstallation`, `tacticalMissileDefense`, `nuclearMissileDefense`, `hyperMissileDefense` | нет | `true` — простая способность-метка без параметров; выводится чипом в общем списке |
| `ftlJump` | нет | `{ type: "siv" \\| "plasma" \\| "tele", chargeTime, cooldown, minDistance, jumpSpeed?, energyCost? }`; `jumpSpeed` — только СИВ, `energyCost` — только плазма |
| `miniIcon` | нет | Мини-иконка: явный путь или `public/img/database/mini/<id>.avif` по умолчанию; `""` скрывает иконку, без файла она не показывается |
| `builder` | нет | `{ buildRange, repairSpeed, buildSpeed, healTags, buildings }` |
| `factories` | нет | Массив заводов `{ name, buildSpeed, producedUnits }` |
| `transports` | нет | Массив отделений `{ name, seats, cargoTags, unload }` |
| `image` | нет | Путь относительно `public/`; `""` — вместо картинки инициалы |
| `role` | нет | `{ ru, en }` — роль, выводится чипом |
| `strongVs`, `weakVs` | нет | Массив строк или `{ ru, en }` |
| `draft` | нет | `true` — бейдж «Черновик» |
| `new` | нет | `true` — золотая плашка «Новинка!» |
| `newUntil` | нет | Дата `YYYY-MM-DD`; после неё плашка скрывается (в том числе на клиенте) |

- Полная стоимость: `cost + energy / 4`. В списке карточек показывается только она.
- Максимальный DPS карточки: сумма `count * projectileCount * (damage + areaDamage) / fireDelay` по всем орудиям, кроме отмеченных `ignoreMaxDps: true`. Без оружия DPS = 0.
- Основной DPS: сумма только орудий с `mainDps: true`. Если ни одно не отмечено, основной DPS равен полному (сумма всех орудий, включая `ignoreMaxDps`). В списке карточка показывает `ДПС: основной – максимальный`, сортировка идёт по основному. Если орудие отмечено и в `mainDps`, и в `ignoreMaxDps`, основной ДПС может быть больше максимального.
- `buildTime` — секунды при скорости 1; в интерфейсе подписывается `с (×1)`.
- `upgrade` заполняется импортом из действий `convertTo` в зарегистрированную карточку, если у действия есть `price` или `buildSpeed`. `energy` берётся из `energy`, а если его нет — из `power` (например, улучшение протонного Штаба). Смена состояния (например, `convertTo` в себя без цены и времени) улучшением не считается.
- Служебные значения брони и бронебойности в диапазоне `9900…10100` считаются маркером `10000`: из них вычитается `10000`, результат не бывает отрицательным (`9980` → `0`, `10010` → `10`, `10000` → `0`).
- Импорт не перезаписывает теги карточек и теги оружия; английское название оружия должно соответствовать русскому.
- Обычные теги карточки берутся из групп `tier | class | movement | mod`.
- Картинка по умолчанию — `public/img/database/<id>.avif`; если файла нет, показываются инициалы. Поле `image` переопределяет путь, `"image": ""` отключает картинку.
- Полосы характеристик (прочность, щит, броня, реген, реген щита, DPS, скорость, дальность) линейные: 100% — максимальное значение стата в текущей видимой выборке (после поиска и фильтров). Без фильтров это максимум по вкладке. HP и щит делят общий максимум — больший из двух, поэтому их полосы сравнимы между собой; реген и реген щита тоже делят максимум своей пары. Стартовая шкала считается на сборке (`src/lib/card-stats.ts`), затем пересчитывается на клиенте.

### Оружие

Поля орудия:

| Поле | Обяз. | Правила |
| --- | --- | --- |
| `name` | да | `{ ru, en }` |
| `count` | нет | Количество одинаковых орудий, по умолчанию 1; учитывается в DPS |
| `projectileCount` | нет | Снарядов за выстрел, по умолчанию 1; учитывается в DPS |
| `projectileDelay` | нет | Пауза между снарядами залпа, с; в DPS не входит |
| `damage` | да | Урон одного снаряда (`directDamage`) |
| `areaDamage` | нет | Урон сплеша (`areaDamage`); при расчёте DPS суммируется с `damage` |
| `fireDelay` | да | Задержка между выстрелами в секундах, больше нуля |
| `warmup` | нет | Время наведения (`warmup`) в секундах |
| `minRange` | нет | Минимальная дистанция стрельбы (`limitingMinRange`) |
| `armourIgnoreAmount` | нет | Бронебойность снаряда; служебные значения около 10000 нормализуются вычитанием 10000 |
| `mainDps` | нет | `true` — орудие входит в основной ДПС карточки; по умолчанию `false` |
| `ignoreMaxDps` | нет | `true` — не учитывать орудие в максимальном ДПС карточки; по умолчанию `false` |
| `range` | нет | Дальность орудия; дальность карточки — максимум по орудиям |
| `turret` | нет | Только админка: имя секции `[Turret_x]` в файле юнита; заполняется импортом |
| `projectile` | нет | Только админка: имя секции `[projectile_x]` в файле юнита; заполняется импортом |
| `tags` | нет | Теги из групп `weapon` и `sector` |
| `spread` | нет | Разброс; показывается при теге `splash` |
| `splashRadius` | нет | Радиус сплеша; показывается при теге `splash` |
| `stunDuration` | нет | Длительность стана в секундах; показывается при теге `stun` |

Теги оружия: `close`, `long`, `anti-air`, `anti-ground`, `anti-orbital`, `anti-sub`, `splash`, `stun`, `laser`, `plasma`, `blaster`, `rocket`, `space-only`, `surface-only`. Секторы: `front`, `left`, `right`, `rear`.

Поля `turret` и `projectile` нужны только для обновления данных из исходников мода и не выводятся на сайте; импорт заполняет их именами секций автоматически. Дальность карточки считается автоматически как максимум `range` по орудиям; если ни у одного орудия дальность не указана, используется поле `range` карточки.

- Если у орудия есть `energyUsage` и в `[core]` включён `energyNeedsToRechargeToFull`, оно считается залповым: `projectileCount` — сколько выстрелов даёт полный запас (`energyMax / energyUsage`) с учётом числа одинаковых турелей, `projectileDelay` — базовый `shootDelay`, `fireDelay` — время восстановления энергии (`energyMax / (energyRegen * 60)`). Если базовый интервал длиннее цикла, орудие остаётся с одним снарядом и базовым интервалом.
- Без `energyNeedsToRechargeToFull` турель стреляет непрерывно: `projectileCount` = 1, `fireDelay` = максимум из базового интервала и `число турелей × energyUsage / (energyRegen × 60)`. Энергия через `resourceUsage:energy` (например, «Звёздочка») считается залповой.
- Для `resourceUsage` цикл берётся из действия, которое выдаёт или тратит ресурс: `addActionCooldownTime + buildSpeed`. Выданное количество ресурса задаёт число выстрелов, а `fireDelay` включает время залпа. Например, «Булёт» — 63 с (60 с откат + 3 с сборка), «Клин» — 10 бомб за 64 с.
- `canOnlyAttackUnitsWithTags: ORB` даёт тег `anti-orbital`, а `canOnlyAttackUnitsWithoutTags: ORB` — наоборот, наземное/воздушное орудие: теги берутся из `canAttackFlyingUnits`, `canAttackLandUnits` и `canAttackUnderwaterUnits`. Орудия, стреляющие через `fireTurretXAtGround` (например, «Слуга» и «Звёздочка»), добавляются отдельными орудиями, а их цикл считается по действию.
- Турели из `[attachment]` с `onCreateSpawnUnitOf: TurX` добавляются к родительской карточке как оружие. В `turret` и `projectile` пишется префикс `TurX/`, а несколько одинаковых вложений умножают `count`.
- Не пересчитываются ракетные шахты (`turret_siloTop*`), захват (`zahvat`), защита (`MD`/`TMD`/`SMD`), одноразовые орудия (`dieOnAttack`) и `resourceUsage:power` — это ресурс игрока, а не заряд юнита.

### Строитель, заводы и транспорт

- `builder` доступен и юнитам, и строениям; `healTags` — обычные теги карточек, `buildings` — id зданий из `buildings.json`, которые карточка умеет строить.
- `factories` — несколько записей; каждая производит только юнитов (`producedUnits` — id из `units.json`). Заводы бывают и у юнитов; если юнит из `[attachment]` умеет производить юнитов, он добавляется отдельной записью.
- `transports` — несколько отделений; `cargoTags` — обычные теги, `unload` — фиксированные значения `shore | water | air | underwater | space`. Отсеки из `[attachment]` с собственной вместимостью (например, аэродром или док) добавляются отдельными записями.
- Картинок у заводов и транспортных отделений пока нет.

## Фракции: factions.json

```json
{
  "id": "fenearth",
  "order": 1,
  "name": { "ru": "Фенземская Республика", "en": "Fenearth Republic" },
  "color": "#3b9bff",
  "emblem": "assets/img/factions/faction-fer.svg",
  "lore": "factions/fenearth",
  "desc": { "ru": "…", "en": "…" }
}
```

| Поле | Обяз. | Правила |
| --- | --- | --- |
| `id`, `name`, `desc` | да | Как у карточек |
| `order` | да | Порядок в базе и фильтрах: 1 — Фенземская Республика, 2 — Движение Протон, дальше остальные |
| `color` | да | `#rrggbb` |
| `emblem` | да | Путь к SVG; используется имя файла из `src/assets/img/factions/` |
| `lore` | да | Slug статьи вики (`<раздел>/<статья>`); ссылка появится, только если статья опубликована |
| `motto`, `playstyle`, `specialty` | нет | `{ ru, en }` |
| `strengths`, `weaknesses` | нет | `{ "ru": [...], "en": [...] }` |
| `subfaction` | нет | `true` — плашка «Подфракция»; строка — `id` родительской фракции, её имя попадёт в плашку |

## Теги: tags.json

Поля: `id`, `name` `{ ru, en }`, `group` — `tier` | `class` | `movement` | `mod` | `weapon` | `sector`. Сначала добавьте запись сюда, потом впишите `id` в `tags` карточки или оружия. Незарегистрированный тег покажется как есть, но `pnpm validate` на нём упадёт. При удалении тега в админке он автоматически убирается из `tags`, `weapons[].tags`, `builder.healTags` и `transports[].cargoTags` всех карточек.

## Разделы вики: sections.json

`id` = папка в `src/content/wiki/<язык>/` и якорь `#wiki-cat-<id>` на хабе; `icon` — одна из `book | shield | cube | gear | compass | users | clock | rocket | chat | school`; `order` уникален; `title`, `desc` — `{ ru, en }`; `showEmpty` — показывать раздел на хабе без статей. Статьи внутри раздела не перечисляются: они берутся из front matter самих статей (см. `docs/content.md`). Туториалы в `sections.json` не входят — это отдельная коллекция `src/content/tutorials/`.

## Карты, галерея, видео, подвиги

- `maps.json` — `id`, `name`, `desc`, `image` (по умолчанию `img/maps/<id>.avif`), `players`, `size`, `mode`, `author`, `download`, `order`, `new`, `newUntil`.
- `gallery.json` — `id`, `order`, `image` (путь относительно `src/`, например `assets/img/gallery/screenshot-1.avif`), необязательная `caption` (может быть пустой — тогда подпись на сайте не выводится), `wide`. В админке скриншот можно загрузить без заранее заданного `id` и подписи: `id` создастся из имени файла, а в списке галереи показываются миниатюры.
- `videos.json` — `id`, `order`, `youtubeId`, `lang` (`ru` / `en`), `title`, `desc`, `date`. На странице видео автоматически показываются только ролики языка сайта (`lang`); в админке `youtubeId` можно вставить ссылкой, название и дата публикации подтягиваются из YouTube автоматически.
- `feats.json` — `id`, `order`, `name`, `desc`, `image` (по умолчанию `img/feats/<id>.avif`), `date`, `new`, `newUntil`, `type` (`unit` / `battle`), `commanderId` (id из `ratings.json`), `unitIds` (юниты из `units.json`), `cost` (ручная цена), `destroyedCost`, `destroyedCount`, `combatNumber`, а для битв — `heroLossCost`, `enemyLossCost`, `heroLossCount`, `enemyLossCount`. Если `cost` не задана, цена считается как сумма полной стоимости `unitIds`; окупаемость — `destroyedCost / cost`.
- `news.json` — `id`, `date`, `tag` (`update` / `news`), `link` (строка или `{ ru, en }`), `title`, `text`, `featured`, `draft`, `order`. На главной закреплённые идут первыми, затем последние по дате; на `/news/` — все опубликованные.
- `ratings.json` — `id`, `nickname`, `rating`, `wins`, `losses`, `games`, `winRate`, `lossesTotalCost`, `lossesTotalUnits`, `place`. Генерируется скриптом `scripts/sync-rating.ts` из Google Sheets. Workflow `.github/workflows/sync-rating.yml` по расписанию обновляет файл, коммитит изменения в `main` и запускает сборку; сама сборка использует только закоммиченные данные. Если таблица недоступна или данные не прошли проверки, прежний файл не меняется. Страница `/rating/` сортирует записи по `place`, затем по `rating`.

Коллекции редактируются в локальной админке, кроме `ratings.json` (он обновляется скриптом и доступен только для просмотра); картинки загружаются через форму. Поле `order` в формах вручную не вводится: новым записям (включая разделы, фракции и статьи вики) назначается следующий номер после максимального, а при редактировании сохраняется прежний порядок. В списках админки порядок можно менять перетаскиванием строк (для карт, галереи, видео, подвигов, фракций, разделов и статей вики).

## Цифры

Все цифры считаются на сборке по коллекциям: `units`, `buildings`, `misc`, `cards` (= units + buildings + misc), `factions`, `tags`, `maps` — `collectStats()` в `src/lib/stats.ts` и эндпоинт `stats.json`. Количество карт берётся только из `maps.json`: если каталог пуст, счётчик равен 0. Резервного `stats.json` больше нет.

## Публичный API

Сборка публикует статические JSON-эндпоинты: `/api/v1/units.json`, `buildings.json`, `misc.json`, `maps.json`, `factions.json`, `tags.json`, `stats.json`, `index.json` (манифест).

Общий конверт: `{ schemaVersion, generatedAt, count, items }`, `schemaVersion: 3`. Ответ формируется с заголовком `Cache-Control: public, max-age=3600`, но GitHub Pages отдаёт статические файлы без кастомных заголовков — фактический кэш зависит от хостинга/CDN. В `items` — данные коллекции, отсортированные по `id` (исключение — `factions.json`: по `order`, затем по `id`); в `stats.json` элементы `{ id, value }`, в `index.json` — `{ id, url, count }`.

## Сравнение карточек

На странице базы можно выбрать до четырёх юнитов или строений и открыть сравнение. Выбор хранится раздельно для вкладок, в `localStorage` и в URL:

```text
/database/?compare=units:ahaosa,akula#units
```

Формат: `<units|buildings|misc>:<id>,<id>,<id>,<id>`. Ссылка открывает нужную вкладку, восстанавливает выбор и сразу показывает диалог сравнения. Неизвестные id и карточки другой вкладки отбрасываются. Максимум — `MAX_COMPARE` в `src/lib/compare.ts`; чистая логика метрик и URL покрыта `tests/unit/database-view.test.ts`.

Полная карточка открывается в модальном окне и хранится в URL отдельно:

```text
/database/?card=units:ahaosa#units
```

В сравнении есть фильтр оружия по тегам (режимы И / ИЛИ). DPS по выбранным тегам считается только по подходящим орудиям, а эффективность — всегда по общему максимальному DPS на 100 полной стоимости. Без выбранных тегов строка «ДПС по тегам» не дублирует максимальный DPS.


## Валидация

```bash
pnpm validate
```

Проверяет Zod-схемы всех файлов; уникальность `id` (в том числе между `units.json`, `buildings.json` и `misc.json`); ссылки `faction` и `tags` на существующие записи; теги оружия из групп `weapon`/`sector`; ссылки заводов на существующих юнитов; обычные теги строителя и транспорта; существование картинок карточек, карт, подвигов и галереи; новости и рейтинг. Плюс проверки вики — см. `docs/content.md`.
