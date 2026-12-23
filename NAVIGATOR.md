# Навигатор проекта

Как пользоваться:
1. Найдите в этом файле раздел своей задачи: там будут файлы, ключевые функции, тесты и документы.
2. Состояние работ, версии и ближайшие шаги — в `PLAN.md`.
3. Решения и ответы владельца — в `docs/decisions.md`.
4. Подробный замысел нужной части — в спеке. Спеки локальные, в git их нет.

Читайте файлы раздела, а не весь проект. Функции удобно искать по имени через Grep.

## Документы

**В git**

| Документ | Что в нём |
|---|---|
| `CLAUDE.md` | правила проекта и команды |
| `NAVIGATOR.md` | эта карта |
| `PLAN.md` | что выпущено, что идёт сейчас, что дальше, история |
| `docs/decisions.md` | решения владельца: игра, картинка, деньги, Снегурочки, порядок работы |
| `docs/deploy.md` | выпуск сайта и сервера, порядок частей, откат |
| `docs/memo-rg.md`, `memo-admin.md`, `memo-owner.md` | памятки руководителя группы, координатора, владельца |
| `apps-script/README.md` | первичное развёртывание сервера, кто что вызывает |
| `CREDITS.md` | шрифты и картинки |

**Только локально** (в `.gitignore`; там показатели групп, рабочие файлы и ссылки):

| Где | Что |
|---|---|
| `docs/superpowers/specs/` | замыслы. `2026-11-24-new-year-square-design` — игра целиком. `2026-11-29-second-wave-design` — волны 2а и 2б. `2026-12-02-rooms-layout-design` — комнаты 2.0. `2026-12-03-show-control-design` — пульт показа. `2026-12-04-snegurochki-design` — «Снегурочки», все 4 части; это главный документ для частей 2–4. |
| `docs/superpowers/plans/` | планы исполнения, по одному на замысел. Последние: `2026-12-04-snegurochki-1-money` (выпущен), `2026-12-05-snegurochki-2-glade` (следующий). |
| `docs/superpowers/art-direction.md` | художественная система маскотов: реестр, стиль, техника, что индивидуализировать в новых рисунках (владелец 05.12) |
| `docs/superpowers/local-links.md` | ссылка на редактор Apps Script, где лежат адрес `/exec` и выгрузки, как проверить живой сервер |
| `.superpowers/brainstorm/*/content/` | утверждённые мокапы. Снегурочки: `snow-layout-v3.html` (кабинет), `snow-layout-v4.html` (круг и мешки), `snow-layout-v2.html` (страница руководства). |
| `.superpowers/sdd/<план>/progress.md` | журнал исполнения плана: решения исполнителя, отложенное. Удаляется после итогового обзора. |
| `work/` | `backend-url.txt` (адрес `/exec`), `выгрузки/` (оплаты xlsx), `НП_СР_декабрь_2026.xlsx` (служебка), `agent-exchange/` (картинки Codex: `requests/`, `jobs/<id>/workspace/assets/`), разовые скрипты (`probe-amounts.mjs` — сверка «Суммы»). |
| `../ny-files/pets-snapshot.json` | снимок «Питомцев» (штат); нужен для аудита фамилий |
| `refs/` | исходные картинки «Питомцев» для Codex |

## Части проекта

### Движок — `src/engine` (чистые функции, без DOM, сети и часов)

| Файл | Что | Ключевое |
|---|---|---|
| `types.ts` | группы и даты | `GROUPS`, `GroupCode`, `DateStr`, `Level` |
| `config.ts` | игровые числа и даты: старт 01.12, конец 30.12, выходные, нормы, отсечка финала 29.12, недели Снегурочек | `defaultConfig`, `SNOW_WEEKS` |
| `calendar.ts` | рабочие дни | `isWorkingDay`, `workingDaysBetween`, `moscowToday` |
| `staff.ts` | штат, уровни, отсутствия | `groupOn`, `levelOn`, `isPresent`, `normalizeName` |
| `evaluate.ts` | планы групп и нормы | `groupPlan` (`gameCents`), `groupNorms`, `evaluateDay` |
| `coins.ts` | кошелёк: монеты, снежинки, ключики | `wallet`, `balances` |
| `catalog.ts` | каталог и цены (после старта не меняются), ярусы, места комнаты, цвета, серии, игрушка дня | `CATALOG`, `TIERS`, `ROOM_PLACES`, `PALETTES`, `DAY_POOL` |
| `tree.ts`, `house.ts`, `purchase.ts` | ёлка, домики и комнаты, покупки | `treeState`, `houseState` |
| `toyOfDay.ts` | игрушка дня: выбор по кругу, «купили / ушла в 18:00 / выходной» | `toyOfDayState` (то же на сервере: `toyOfDay_`) |
| `weeks.ts` | гирлянда недели (лучшая группа недели по оплатам) | `weekResults` |
| `grinch.ts` | Гринч: кража через 2 ч тишины, гирлянда через 4 ч | `grinchState` |
| `finale.ts` | финал 30.12: звезда и номинации | `finale` |
| `ranking.ts` | рейтинги людей, уникальные счета | `uniqueInvoices`, `groupRanking` |
| `format.ts` | рубли (копейки — целые), разбор «целой строкой», склонения | `formatRub`, `rubNumber`, `parseRub`, `RUB_HINT`, `plural` |
| `snow.ts` | Снегурочки: неделя по дате, рубли недели, конфеты, итог недели | `snowWeekOf`, `snowCardWeek`, `weekKop`, `candies`, `weekResult` |
| `testkit.ts` | помощники тестов, ноябрьский календарь для старых тестов | `person`, `novemberConfig`, `buy` |

### Данные и снимок — `src/data`, `src/demo`

- `api.ts` — `Snapshot` (всё, что отдаёт сервер), `api.get/post`, `screenKey` (ключ экрана из `#k=`), `resolveBackend` (`?backend=` только в разработке), `resolvePollMs`, `serverToday`.
- `store.ts` — опрос раз в 15 с. Подписчиков зовёт только при новой версии снимка.
- `facts.ts` — `buildFacts`: группы (кошелёк, оплаты, план), ёлка, Гринч. `GroupView.paid`, `gameCents`.
- `config.ts`, `clock.ts`, `metrics.ts`, `finale.ts`, `build.ts` (новая сборка → перезагрузка страниц).
- `testkit.ts` — `emptySnapshot(...)` для тестов.
- `src/demo/demo.ts` — демо-снимки `?demo=…` (`middle` — 10.12, 16:40), `DEMO_SNOW`, `demoKop`. В демо только выдуманные люди.

### Сервер — `apps-script/Code.gs` (один файл, ~1600 строк)

- **Листы `SHEETS`.** `Payments [date, group, author, invoice, amount]`, `Provisional [date, group, count, amount]`, `PaymentLog [id, at, date, group, delta, source, ref, amount]`, `Funnel`, `Staff`, `Absences`, `Purchases`, `Grants`, `Corrections`, `Settings` (ключи: `snow`, `show`, `grinch`, `config`, …).
- **Действия `ACTIONS_`.**
  - РГ: `groupLogin`, `addPayment`, `buy`.
  - Админ: `setProvisional`, `setSnow`, `closeWeek`, `importPayments`, `importFunnel`, `setStaff`, `setConfig`, `setToyOfDay`, `setShow`, `grant`, `cancelPurchase`, `setGrinch`, `grinchCommand`, `screenCommand`, `setFinale` / `clearFinale`, `setScreenKey`, `setGroupPins`, `changePin`, `getPrivate`, отсутствия, выходные, правки фактов.
- **`doGet` по ключу экрана** отдаёт снимок, в том числе `money` (рубли дня группы), `snow` (планы, пороги, `closed`) и `paymentEntries` (сегодняшние платёжки РГ, которые ещё можно убрать).
- **Деньги.** `writeProvisional_`, `rgStack_` / `removableEntries_` — стек «Убрать последнюю»: запись координатора запирает всё, что было до неё. `readMoney_`, `readSnow_`.
- **Тесты** — `apps-script/test/*.test.mjs` на `gas-harness.mjs` (`loadBackend`): `backend`, `money`, `snow` и другие.
- **Выкладка** — `docs/deploy.md`, раздел «Сервер».

### Экран площади (ТВ) — `index.html`, `src/main.ts`, `src/square`, `src/hud`

- `SquareScene.ts` — сцена Phaser 60 к/с. `layout.ts` — кадр, места, пути, `GROUP_STYLE` (дома групп). `art.ts` — пути картинок, клетка листа `CELL` 288×384, позы `POSE`.
- `events.ts` (`diff` снимков → события), `queue.ts`, `Director.ts` — очередь сцен.
- `scenes/*` — покупка, платёжка, ярус, домик, неделя, утро, Гринч, команды, часовой показ, облёт; `scenes/ceremony.ts` — церемония финала 30.12 (ночь, итог, лучшие, Гринч, номинации, звезда, выход людей, поклон).
- Финал ёлки: `finale/plan.ts` (шаги и строки церемонии), `finale/picture.ts` (места картины и поклона), `finale/party.ts` + `Party.ts` (праздник после финала: разговоры, снежки, догонялки), `finale/looks.ts` (образы людей), `finale/phrase.ts`, `finale/preview.ts` (репетиция из админки), `finale/director.ts` + `scenes/greet.ts` + `src/hud/greeting.ts` (генеральный директор снизу экрана перед салютом: фраза и наряд, сцена, слой страницы; картинки — `tools/pack_director.py`), `finale/salute.ts` + `SkyFx.ts` (салют и сияние pixelfx, `src/vendor/pixelfx`), `People.ts` (семеро людей), `actors.ts` (маскоты и люди одним интерфейсом), `finale/kids.ts` + `Kids.ts` (малыши групп: по одному на сотрудника, места, бег, чем заняты в праздник), `Doors.ts` (двери домиков распахиваются; створки вырезаны из картинки площади, проёмы — `DOOR_LEAF` в `layout.ts`; где стоять нельзя — `freeGround` там же). Листы финала — `tools/pack_finale.py` → `public/assets/finale` (в половину клетки, грузятся только после финала).
- `Mascot.ts`, `House.ts`, `Tree.ts`, `garland.ts` (гирлянда), `slots.ts` (места на ёлке), `gifts.ts`, `Weather.ts`, `daytime.ts` (сутки), `opening.ts` (открытие 01.12), `life.ts` (жизнь в покое), `celebrate.ts`, `dialog.ts`, `Showcase.ts` (лавка Круэллы), `show.ts` (часовой показ), `tour.ts` (облёт), `houseHit.ts` (нажатие на домик → комната), `textures.ts` (бюджет текстур, догрузка при сбое), `rig.ts` (камера).
- `src/hud`:
  - `hud.ts` — вывеска и свежесть данных;
  - `scroll.ts` — свиток облёта;
  - `honor.ts` — «Игрушки в честь…»;
  - `room.ts` — комната поверх площади;
  - `shop.ts`, `state.ts`;
  - `light.ts` — лёгкий режим;
  - `stats.ts` — `?stats=1`.
- Проверки: `npm run check:render`, `npm run perf`. Пробная площадь без ФИО: `public/trial`.

### Комнаты домиков — `src/room` (общие для ТВ и кабинета РГ)

`layout.ts` (места, масштаб, глубина; правила — `layout.test.ts` по всем парам вещей), `view.ts` (`roomView`, `roomViewFor` — примерка), `render.ts` (`renderRoom` на элементах страницы), `thingSize.ts`, `treeGeometry.ts`.

### Кабинет РГ — `rg.html`, `src/rg`

- `main.ts`: вход по PIN группы, затем `showWork`. `render(s)` перерисовывает лавку, подарки, комнату и «Наши игрушки» при каждом новом снимке. `run(key, question)` — любая трата, возвращает `PayOutcome`.
- `snowBlock.ts` — блок Снегурочек. Строится один раз и живёт вне `render`, поэтому набранная сумма переживает опрос. Внутри:
  - карточка ёлки (`[data-tree-card]`);
  - карточка Снегурочки (`[data-snow-card]`);
  - платёжка (`form[data-pay-form]`, `[data-pay-amount]`, `[data-pay-today]`);
  - справа поляна (`[data-snow-stage]`; в части 2 там будет миниатюра).
- `model.ts` — чистая логика кабинета:
  - лавка: `treeCards`, `dayCard`, `rareCard`, `giftCards`, `roomPlaces`, `confirmText`;
  - платёжка: `payKop`, `paymentState`, `todayText`, `buyBody` (ключ траты `pay:1:<коп>`);
  - карточки: `treeCard`, `snowCard`, `snowCardText`.
- `spend.ts` — `createSpender`: повтор той же траты несёт тот же `ref`.
- Проверка: `npm run check:rg` (мок «middle», 10.12 16:40).

### Админка — `admin.html`, `src/admin`

Вкладки — в `main.ts`. Каркас: `dom.ts` (`h`, `tabs`, `ask`), `session.ts`, `ctx.ts`, `theme.ts` (`THEME[g].species` — имя маскота).

| Вкладка | Файлы |
|---|---|
| «Сегодня» (шапка: задачи, прогноз ёлки, «Рубли не загружены…») | `today.ts` |
| Итоги групп, правки фактов | `results*.ts`, `correctionSaver.ts` |
| Оплаты: число и рубли дня, журнал | `payments.ts` |
| Снегурочки: планы недель, порог, факт | `snow.ts`, `snowTab.ts` |
| Импорт воронки и оплат, предпросмотр | `importTab.ts`, `importPlan.ts` (`planPaymentsImport`: непонятная «Сумма» запрещает загрузку), `importPreview.ts`, `effects.ts` |
| Сотрудники, служебка, «Питомцы» | `staffTab.ts`, `staffForm.ts`, `memoBlock.ts`, `memoPlans.ts`, `petsStaff.ts` |
| Нормы и календарь | `normsTab.ts`, `configForm.ts`, `configPreview.ts`, `calendarForm.ts`, `holidaysBlock.ts` |
| Покупки, выдача, игрушка дня | `purchasesTab.ts`, `purchases.ts`, `toyOfDay.ts` |
| Гринч | `grinchTab.ts`, `grinch.ts` |
| Экран: ссылка и ключ экрана, сцены, пульт часового показа | `screenTab.ts`, `screen.ts` (`screenLink`), `show.ts` |
| Финал | `finaleTab.ts`, `finale.ts`, `directorBlock.ts` (поздравление генерального директора) |
| PIN-коды | `pins.ts`, `pinForm.ts` |

Проверка: `npm run check:admin`.

### Импорт выгрузок — `src/import`

- `xlsx.ts` (`readGrid`, `excelDate`, `groupOf`).
- `payments.ts` (`parsePaymentsGrid`): оплата = уникальный «№ счета». Бонус Академии — ровно 30 ₽ с продуктом «Академия». Позиции счёта складываются в `amount`. Непонятная «Сумма» попадает в `badAmounts` вместе со строкой, датой и счётом.
- `funnel.ts`.
- `fixtures.ts` — xlsx для тестов.

### Снегурочки на максималках — игра в кабинете РГ

Замысел: `docs/superpowers/specs/2026-12-04-snegurochki-design.md`. Решения — `docs/decisions.md`, раздел «Снегурочки».

| Часть | Статус | Где в коде |
|---|---|---|
| 1. Деньги | выпущена 05.12 | `engine/format.ts`, `engine/snow.ts`, `SNOW_WEEKS` в `engine/config.ts`; `import/payments.ts`; `admin/importPlan.ts`, `payments.ts`, `today.ts`, `snow.ts`, `snowTab.ts`; `rg/model.ts`, `snowBlock.ts`; сервер: `Provisional.amount`, `PaymentLog.amount`, `Payments.amount`, `setSnow`, `money`, `snow`, `paymentEntries`. Тесты: `apps-script/test/money.test.mjs`, `snow.test.mjs`. |
| 2. Поляна | выпущена 05.12 (3188a55) | движок: `engine/snow.ts` (`gladeWeek`, `weekCandies`, `sackStage`, `snowEvents`). Поляна: `src/snow/layout.ts` (круг по мокапу v4), `art.ts` (пути картинок), `view.ts` (`gladeView`, `snowFeed`), `mini.ts` + `mini.css` (миниатюра, такт 1 с), `glade/game.ts` + `GladeScene.ts` + `fall.ts` + `pour.ts` (Phaser 30 к/с, отдельный чанк; с 08.12 конфеты летят в мешок по заданному пути, без Matter), `results.ts` («Итоги недели»). Кабинет: `rg/snowBlock.ts` («Развернуть/Свернуть», Esc). Страница руководства: `snegurochki.html`, `src/snow/lead/`. Админка: `leadLink` в `admin/screen.ts`, блок в `snowTab.ts`. Картинки: `tools/pack_snow.py` → `public/assets/snow/`. Проверки: `check:rg`, `check:snow`, `perf:snow`. |
| 3. Финал недели | собрана 05.12 на ветке `snow-3`, ждёт выкладки при владельце (цель — утро 14.12) | движок: `readClosed`, `closedResult`, `pendingFinal`, `finalKey` в `engine/snow.ts`; сервер: `SNOW_WEEK_DATES`, `freezeWeek_`, заморозка в `importPaymentsAction_`, `closeWeek`; вид: `finalView` в `snow/view.ts`, победитель в `results.ts`; сцена: `glade/final.ts` (`finalSteps`), `GladeScene.playFinal`; `snow/seen.ts` (кто видел финал); кабинет — значок и первое раскрытие (`rg/snowBlock.ts`, `snow/mini.ts`); страница руководства — при открытии и «Повторить финал»; админка — «Итоги недель» в `admin/snowTab.ts`. Проверки: `check-rg`, `check-snow`, `check-admin` (мок с `realClock: false`, часы на 14.12). Было в плане: закрытие и заморозка недели на сервере (`closed`), награждение, «Фух!», «Переподвести неделю», «Повторить финал» |
| 4а. Жизнь | выпущена 06.12 (69b9d5f) | спека — `docs/superpowers/specs/2026-12-06-snegurochki-4-life-design.md`. Сцена: `glade/closeup.ts` (очередь крупных планов), `camera.ts` (кадр без края фона), `dance.ts` (шесть танцев из поз), `fall.ts` (`hurryFall`), `GladeScene` (камера, танец, соседи, покой, музыка). Звук: `snow/sound/tracks.ts` (отрывки и авторы), `engine.ts` (WebAudio), `button.ts` + `pref.ts` («Звук», `localStorage` `snowSound`), `sound.css`; отрывки — `public/assets/snow/music/`. Кабинет: прокрутка к поляне, зов в миниатюре, поляна вне экрана (`rg/snowBlock.ts`, `snow/mini.ts`); страница руководства — `snow/lead/`. Мок: `latencyMs`. Проверки: `check-rg`, `check-snow`, `perf-snow`. |
| 4б. Реплики | выпущена 06.12 (d3df24d) | список — `docs/superpowers/snow-lines.md` (локально, утверждён 06.12), план — `docs/superpowers/plans/2026-12-06-snegurochki-4b-lines.md`. Слова и выбор — `src/snow/lines/`: `lines.ts` (64 реплики слово в слово, `id` = номер в списке), `pick.ts` (`pickLine`, `thresholdOf`), `memory.ts` (`firstToday`, `localStorage` `snowGreet`). Облачко и поводы — `GladeScene` (`say`, `placeBubble`, `speakShot`, `talkTick`, `greet`); диалог дня — `rg/snowBlock.ts`, `snow/lead/main.ts`. Проверки: `check-rg` («реплика: …»), `check-snow` («диалог дня»). |

### Картинки

- **Codex через мост:** `python tools/agent-bridge/bridge.py run --project . --request work/agent-exchange/requests/<id>.json`; проверка — `bridge.py doctor --project .`. Результат: `work/agent-exchange/jobs/<id>/workspace/assets/*.png` и `manifest.json`. Каждая картинка — с «нравится» владельца.
- **Сборка в сайт:** `python tools/pack.py` берёт утверждённые работы (словари `MASCOT` и другие в начале файла) и кладёт `public/assets/*.webp`. Комнаты: `tools/recolor.py` (перекраска ключа `#d23cc8`), `room-template.py`, `thing-sizes.py`.
- **Поляна Снегурочек:** `PYTHONIOENCODING=utf-8 python tools/pack_snow.py` — только `public/assets/snow/`. Утверждённые работы — в `SNOW_JOBS` в начале файла: маскоты — листы поз в нарядах Снегурочек `snow-poses-srN-001` (4×2: стоит, дышит, радость, «фух», шаг, 3 танца), выравнивает `tools/figures.py` (те же правила, что у площади в `tools/pack.py`); без работы — заглушка (простые фигуры).
- **Листы маскотов площади:** 4×2, клетка 288×384, ноги на линии 376.
- **Песни Снегурочек:** `node tools/music/cut.mjs analyze <группа>` скачивает запись Commons в `work/music/` (в git нет) и печатает темп и громкость тактов; `node tools/music/cut.mjs cut <группа> <начало, с> <долей> [темп]` режет петлю (долей кратно 12) в `public/assets/snow/music/`. «Ёлочка» СР9 — `node tools/music/yolochka.mjs` (синтез). После перенарезки — поправить `loopEnd` и темп в `src/snow/sound/tracks.ts`.

### Проверки и инструменты — `tools`

| Команда | Что проверяет |
|---|---|
| `npm test` | Vitest: движок, данные, админка, РГ, сервер (`apps-script/test`) |
| `npm run build` | `tsc` и сборка Vite (страницы `index`, `admin`, `rg`) |
| `npm run check:rg` / `check:admin` / `check:render` | браузер на моке с настоящим `Code.gs` (`tools/mock-backend.mjs`: админ-PIN `1234`, тестовый ключ экрана). В `check:rg` и `check:snow` `ONLY=<часть имени>` гоняет только эти сценарии, `OUT=<папка>` сохраняет снимки |
| `npm run check:dist` | собранный сайт как на Pages, бюджет первого JS экрана |
| `npm run check:snow` | страница руководства: один экран, «Итоги недели» поверх, без ключа — подсказка, устаревшая ссылка, нет связи |
| `npm run perf:snow` | поляна: память миниатюры (`SOAK_MIN`), 30 к/с раскрытой, фоновая вкладка, отклик ввода; свёрнутый кабинет в покое — снежинки падают без пересчёта раскладки и стилей каждый кадр |
| `npm run perf` | частота и память площади |
| `npm run audit:publish -- <служебка.xlsx> <pets-snapshot.json> [<оплаты.xlsx>]` | фамилии и секреты в дереве, истории, сообщениях коммитов, `dist/` |
| `npm run guard` | сторож публикации (только `sales-new-year`) |
| `node tools/check-live.mjs <сайт> --backend` | живой сайт (`SCREEN_KEY` в окружении) |
| `node tools/smoke-live.mjs <адрес /exec>` | живой сервер после выкладки, только чтение (без входа) |
| `npm run mock-backend -- <демо>` | мок сервера для ручной разработки (`http://127.0.0.1:8788/exec`) |

### Выпуск

`docs/deploy.md`: сначала сервер (новая версия того же развёртывания), потом пуш сайта в `main` — GitHub Actions собирает Pages (`.github/workflows`, `BACKEND_URL` — переменная репозитория). Каждый пуш и каждая выкладка — после «да» владельца.

## Типовые задачи → куда смотреть

| Задача | Начать с |
|---|---|
| Поменять игровое число или дату | `src/engine/config.ts`, `catalog.ts`. Цены после старта не меняем. |
| Новое поле в снимке | `Code.gs` (`doGet`, `read*_`) → `src/data/api.ts` (`Snapshot`) → `src/demo/demo.ts` → `tools/mock-backend.mjs` → тест `backend.test.mjs` (пустой снимок) |
| Новое действие сервера | `Code.gs` (`ACTIONS_`, `*Action_`) → тест в `apps-script/test` → вызов в `src/admin` или `src/rg` → `docs/deploy.md` (сначала сервер) |
| Новая вкладка админки | `src/admin/main.ts` (список вкладок) → новый `*Tab.ts` → сценарий в `tools/check-admin.mjs` (`TABS`) |
| Изменить кабинет РГ | `src/rg/model.ts` (логика, тесты) → `main.ts` или `snowBlock.ts` → `tools/check-rg.mjs` |
| Новая сцена на ТВ | `src/square/events.ts` → `scenes/*.ts` → `Director.ts` → `tools/check-render.mjs` |
| Новая картинка | сначала `docs/superpowers/art-direction.md`, потом запрос в `work/agent-exchange/requests/` → мост → «нравится» владельца → `tools/pack.py` → `public/assets` → `src/square/art.ts` или `src/snow/art.ts` |
| Поправить реплику Снегурочки | только после «да» владельца: `docs/superpowers/snow-lines.md` (локально) и `src/snow/lines/lines.ts` — тест `lines.test.ts` сверяет их слово в слово |
| Правило импорта | `src/import/payments.ts` или `funnel.ts` → `src/admin/importPlan.ts` → `tools/check-admin.mjs` |
| Выпуск | `docs/deploy.md`, `docs/superpowers/local-links.md` |
