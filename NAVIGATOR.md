# Карта проекта

| Тема | Где |
|---|---|
| Календарь, штат, нормы, план | `src/engine/{calendar,staff,evaluate,config}.ts` |
| Каталог, цены, валюты; серии групп, редкая, коллекция Круэллы | `src/engine/{catalog,coins}.ts` |
| Игрушка дня: выбор по кругу, замена, «купили / ушла / выходной» | `src/engine/toyOfDay.ts` (то же в `Code.gs`: `toyOfDay_`) |
| Ёлка, домики, недели, Гринч, финал | `src/engine/{tree,house,weeks,grinch,finale}.ts` |
| Снегурочки: недели 07–13 / 14–20 / 21–27, конфеты (1 % плана недели), итог недели с порогом; рубли — вывод и разбор «целой строкой» | `src/engine/{snow,format}.ts`, недели — `SNOW_WEEKS` в `config.ts` |
| Рейтинги людей | `src/engine/ranking.ts` |
| Разбор выгрузок (правило Академии — `payments.ts`) | `src/import` |
| Снимок, опрос, ключ экрана, факты, демо | `src/data/{api,store,facts,metrics}.ts`, `src/demo/demo.ts` |
| Страница РГ: блок Снегурочек (карточки ёлки и недели, платёжка с суммой, заглушка поляны), платёжки, лавка (серия, редкая, игрушка дня, записка), подарки, комната с примеркой и цветом | `src/rg/{main,model,spend,snowBlock}.ts` |
| Комната домика (волна 2б, общая для ТВ и страницы РГ): замеры фонов и точки мест по комнатам, крепление и размер вещей, рамки (`roomView`), отрисовка с тенями и светом, места на ёлке; правила раскладки — тест по всем парам вещей | `src/room/{layout,view,render,treeGeometry,thingSize}.ts`, `src/room/layout.test.ts` |
| Нажатие на домик на площади → комната группы (просмотр для руководства) | `src/square/houseHit.ts`, `src/hud/room.ts` (`view`) |
| Админка: вход и PIN сессии, ключ экрана при входе | `src/admin/{main,session,ctx}.ts` |
| Админка: «Сегодня» (задачи, прогноз ёлки) | `src/admin/today.ts` |
| Админка: итоги групп, ручные правки фактов | `src/admin/{results,resultsText,resultsView,resultsTab,resultsFlow,correctionSaver}.ts` |
| Админка: оплаты и рубли за сегодня, журнал внесений с суммами | `src/admin/payments.ts` |
| Админка: «Снегурочки» — планы недели в рублях и порог, факт недели | `src/admin/{snow,snowTab}.ts` |
| Админка: импорт воронки и оплат, что изменит загрузка | `src/admin/{importTab,importPlan,importPreview,effects}.ts` |
| Админка: сотрудники, JSON штата с отсутствиями | `src/admin/{staffTab,staffForm}.ts` |
| Админка: штат из снимка «Питомцев» (уволенные до старта не переходят) | `src/admin/petsStaff.ts` |
| Админка: планы и даты приёма из служебки (xlsx или таблица из Excel) | `src/admin/{memoPlans,memoBlock}.ts` |
| Памятки владельца, РГ, координатора | `docs/memo-{owner,rg,admin}.md` |
| Админка: нормы, выходные, предпросмотр | `src/admin/{normsTab,configForm,configPreview,calendarForm,holidaysBlock}.ts` |
| Админка: покупки (отмена с причиной), выдача валюты, замена игрушки дня | `src/admin/{purchasesTab,purchases,toyOfDay}.ts` |
| Админка: Гринч (кнопки, «Сам по себе», тишина) | `src/admin/{grinchTab,grinch}.ts` |
| Админка: сцены на экранах, ссылка и смена ключа экрана | `src/admin/{screenTab,screen}.ts` |
| Админка: финал (отсечка, предпросмотр, провести, отменить) | `src/admin/{finaleTab,finale}.ts`, `src/data/finale.ts` |
| Админка: PIN групп | `src/admin/{pins,pinForm}.ts` |
| Экран площади: вход, лента данных, демо `?demo=…` | `src/main.ts`, `src/square/SquareScene.ts` |
| Площадь: разметка кадра, места вещей домиков, пути маскотов | `src/square/layout.ts` |
| Площадь: события между снимками, очередь, сутки, открытие | `src/square/{events,queue,daytime,opening}.ts` |
| Площадь: ёлка (ленты имён), домики, маскоты, погода, камера, режиссёр | `src/square/{Tree,House,Mascot,Weather,rig,Director,life}.ts` |
| Площадь: витрина Круэллы, часовой показ (комнаты, лавка, облёт ёлки) | `src/square/{Showcase,show,tour}.ts`, `src/square/scenes/{show,tour}.ts` |
| Сцены: покупка, платёжка, ярус, домик, неделя, утро, Гринч, команды | `src/square/scenes/*.ts` |
| Картинки площади, догрузка при сбое, бюджет текстур | `src/square/{art,textures}.ts` |
| HUD: вывеска, свежесть, состояния, свиток, `?stats=1` | `src/hud/*` |
| Сервер (Apps Script) и его тесты | `apps-script/Code.gs`, `apps-script/test` |
| Мок сервера на настоящем `Code.gs` | `tools/mock-backend.mjs` |
| Проверки в браузере | `tools/check-render.mjs` (площадь), `tools/check-admin.mjs`, `tools/check-rg.mjs`, `tools/check-dist.mjs` (сборка), `tools/perf.mjs` |
| Пробная площадь (автопоказ, `?stats=1`) | `public/trial` |
| Сборка графики из листов; перекраска вещей комнаты, макет комнаты для Codex; размеры картинок вещей для раскладки | `tools/pack.py`, `tools/recolor.py`, `tools/room-template.py`, `tools/thing-sizes.py` |
| Проверка перед коммитом и публикацией | `tools/audit-publish.mjs`, `tools/deploy-guard.mjs` |

Тесты движка, перенесённые из ноябрьской игры, идут на ноябрьском календаре: `novemberConfig` в `src/engine/testkit.ts`.
