# Фінанси — особистий бюджет і накопичення наживо

Локальний фінансовий додаток (PWA): працює в браузері, встановлюється як додаток
на Android / Windows / macOS / iPhone, працює офлайн. **Усі дані зберігаються лише
на пристрої** (IndexedDB) — сервера немає.

**Відкрити:** https://zaecmq.github.io/finance-app/

## Як встановити

- **Android (Chrome):** відкрий посилання → меню ⋮ → «Встановити додаток».
- **Windows (Chrome / Edge):** відкрий посилання → іконка «Встановити» праворуч в адресному рядку.
- **iPhone (Safari):** «Поділитися» → «На екран „Додому“».

## Для розробки

```bash
npm install      # встановити залежності
npm run dev      # запустити локально (http://localhost:5173)
npm test         # unit-тести (Vitest)
npm run lint     # перевірка коду (oxlint)
npm run build    # зібрати production-версію в dist/
```

Кожен push у гілку `main` автоматично тестує, збирає й публікує сайт на GitHub Pages
(`.github/workflows/deploy.yml`).

## Стек

Vite + React + TypeScript (strict) · vite-plugin-pwa (Workbox) · Dexie (IndexedDB) ·
Zustand · Tailwind CSS v4 · Motion · i18next (uk / en / ru) · Vitest.

## Структура

```
src/
  app/            оболонка: навігація, маршрути, спільні вікна
  features/       екрани по функціях (home, transactions, savings, analytics, more…)
  shared/
    db/           база даних: типи, схема, міграції
    i18n/         переклади
    lib/          гроші, id, дрібні утиліти (+ тести)
    prefs/        налаштування інтерфейсу (тема, мова)
    pwa/          встановлення, захист сховища
    ui/           дизайн-система: скло, кнопки, картки, перемикачі, шторка
```

Технічне завдання — `SPEC.md` у проєкті Claude «финанс додаток». Хід робіт — `PROGRESS.md`.
