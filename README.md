# Crestwood Staff Christmas Party lesson site

A static site: plain HTML, CSS and JavaScript built from the files in `content/`. No server runs, so on Render it never sleeps and loads straight away.

## Run locally

```bash
npm install
npm start
```

This builds the site into `dist/` and previews it at http://localhost:3000. `npm run build` only builds. `npm test` builds into a temporary folder and checks every page exists, every link works, the Core and Full packs have the right number of comments and suppliers, and no student page shows teacher notes or curveballs.

## Teacher page

The teacher page is at `/teacher/`. It has no password and isn't linked from any student page, so only people who know the address will find it. Anyone who does can see the answers.

It runs entirely in the teacher's browser:

- **Projector view:** full screen with the timer large, plus any updates (curveballs) you have shown. Esc or Close comes back.
- **Timer:** set to 60, 25 or 3 minutes, then start, pause, reset. It carries on if the page is refreshed or reopened on the same computer.
- **Curveballs:** "Show on projector" puts one on screen and opens the projector view. Students no longer get curveballs on their own devices; read them out or show them on the projector.
- **Pack size:** lists the links for each pack (below).

## Task pages

Both task pages have a **Don't forget** list (getting there and home, the wheelchair user, staff under 18, food, staff on shift, drink, the date, the money) that teams tick off, and a **planning sheet** at the bottom with a box for every part of the hand-in and a costs table. The sheet saves in the browser as students type, so a refresh loses nothing. It stays on that computer until someone presses **Clear our answers**, so on shared PCs clear it between classes. Students can print it, save it as a PDF or copy it all into their slides. The items are in `content.json` under each task's `checks` and `worksheet` blocks.

## Scoring tool

`/scoring/` is for the teacher, linked from the teacher page and not from any student page. Enter one team's choices: when, where, every supplier they picked (with how many vehicles or tickets, and how many people each carries), their policies and any staff contribution. It shows projected attendance, total cost and cost per head, whether transport covers everyone, a score out of 2,000, and every member of staff sorted into listened to, not listened to, not coming because of the choices, and not coming anyway, each with the reason.

Use the All, Local, Brighton and London buttons and the category buttons to narrow the supplier list.

## Dashboard

On the scoring tool, type every team name at once into **Add teams** (separated by commas) and they all appear on the dashboard as "Waiting to be scored". Click a team's button to score it; every change goes straight to the dashboard, including a change of name. **Save to dashboard** adds a team typed into the Team box.

`/dashboard/` is a leaderboard of every team on the scoring tool: rank, score, verdict, attendance, cost to Crestwood, cost per head, staff listened to and lost, plus four awards. Open it in a second window (on the projector, say). It updates within a moment whenever a team is saved, and keeps updating while you change a saved team.

Teams are kept in this browser only, so the dashboard and the scoring tool must be open in the same browser on the same computer. **Reset all** on the scoring tool deletes every saved team and clears the form; **Clear all** on the dashboard does the same for the leaderboard.

The rules for each member of staff are in `public/js/scoring.js`, written out one person at a time. If you change a staff comment in `content.json`, change their rule there too.

## Core and Full pack

Students get the Core pack at the normal links: 20 staff comments and 60 suppliers. The Full pack (all 40 comments and 167 suppliers) is a copy of the site under `/full/`, for example `/full/suppliers/`. Every Full pack page links to other Full pack pages. Core pages don't include the hidden comments or suppliers at all.

To change what's in the Core pack, edit `client.coreComments` (staff names) and `suppliers.core` (supplier IDs) in `content/content.json`. `npm test` fails if a name or ID doesn't exist. Supplier IDs are the same in both packs.

## Deploy to Render

1. Push this repo to GitHub.
2. In Render: New > Blueprint, pick the repo and branch. It reads `render.yaml` and creates a static site. There are no secrets to set.

Render runs `npm ci && npm run build` and publishes `dist/`. Each push to the branch rebuilds the site in a minute or two. Old `/tlevel` links redirect to `/main/`.

## Where to edit content

Everything is in `content/`. Run `npm start` again (or `npm run build`) to see a change locally. On Render, commit and push to rebuild.

| File | What it holds |
|---|---|
| `content.json` | Client pack (brief, staff profile, survey, staff comments), Main task (both classes), Unit 3 finance task, curveball wording, landing text |
| `suppliers.json` | Supplier pack. Fields: id, category, supplier, location, included, price, notes, price_type, url |
| `previous.md` | Previous parties page (Markdown) |
| `teacher.md` | Teacher notes and answer tables (Markdown). Only ever shown on `/teacher/` |

In `content.json` text, `**bold**` and `[link text](/suppliers)` work. Supplier categories (name, order, colour and the one-line description under each heading) are listed under `suppliers.categories` in `content.json`. Every `category` in `suppliers.json` must match one of those names exactly: `npm test` fails if one doesn't. `price` can be a number (shown as £) or a string.

The hotel's colours are CSS variables at the top of `public/css/style.css`. The logo is `public/img/crestwood-mark.svg`. Each section has its own colour (Client pack teal, Previous parties plum, Supplier pack coral, Main task gold, Unit 3 green), set in the `body.section-*` rules.
