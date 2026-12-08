# Crestwood Staff Christmas Party lesson site

Node + Express, no database, no build step.

## Run locally

```bash
npm install
npm start
```

Open http://localhost:3000. The teacher page is at `/teacher`. It has no password and is not linked from any student page, so only people who know the URL will find it. Anyone who does find it can see the answers and release curveballs.

## Core and Full pack

By default students see a Core pack: 20 staff comments and 50 suppliers. The Pack size setting on `/teacher` switches to the Full pack (all 40 comments and 150 suppliers) and back. Open client and supplier pages reload within about 10 seconds. Only the chosen items are sent to the browser, so students can't find the rest in the page source. A restart sets it back to Core.

To change what is in the Core pack, edit `client.coreComments` (staff names) and `suppliers.core` (supplier IDs) in `content.json`. `npm test` fails if a name or ID doesn't exist. Supplier IDs are the same in both packs.

`npm test` starts the server and checks every page loads, curveballs reach only the right pages, and no student page or API shows teacher notes or unreleased curveballs.

## Deploy to Render

1. Push this repo to GitHub.
2. In Render: New > Blueprint, pick the repo. It reads `render.yaml`. There are no secrets to set.

Render's free tier sleeps when idle and takes up to a minute to wake. A restart or sleep also clears released curveballs and resets the timer, because they are held in memory. **Open the site a few minutes before the lesson**, and release curveballs after it is awake. Run one instance only (the default), or instances will disagree about what is released.

## Where to edit content

Everything is in `content/`. Pages read these files on every request, so locally a refresh shows your change. On Render, commit and push to redeploy.

| File | What it holds |
|---|---|
| `content.json` | Client pack (brief, staff profile, survey, staff comments), Main task (both classes), Unit 3 finance task, curveball wording, landing text |
| `suppliers.json` | Supplier pack. Fields: id, category, supplier, location, included, price, notes, price_type, url |
| `previous.md` | Previous parties page (Markdown) |
| `teacher.md` | Teacher notes and answer tables (Markdown). Only ever shown on `/teacher` |

In `content.json` text, `**bold**` and `[link text](/suppliers)` work. Supplier categories (name, order, colour and the one-line description under each heading) are listed under `suppliers.categories` in `content.json`. Every `category` in `suppliers.json` must match one of those names exactly: `npm test` fails if one doesn't. `price` can be a number (shown as £) or a string.

The hotel's colours are CSS variables at the top of `public/css/style.css`. The logo is `public/img/crestwood-mark.svg`. Each section has its own colour (Client pack teal, Previous parties plum, Supplier pack coral, Main task gold, Unit 3 green), set in the `body.section-*` rules.
