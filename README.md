# Crestwood Staff Christmas Party lesson site

Node + Express, no database, no build step.

## Run locally

```bash
npm install
TEACHER_PASSWORD=choose-one npm start
```

Open http://localhost:3000. The teacher page is at `/teacher` (not linked from the student nav).

`npm test` starts the server and checks every page loads, the teacher login works, curveballs reach only the right pages, and no public route shows teacher notes or unreleased curveballs.

## Deploy to Render

1. Push this repo to GitHub.
2. In Render: New > Blueprint, pick the repo. It reads `render.yaml`.
3. Render asks for `TEACHER_PASSWORD`. Set it. That is the only secret.

Render's free tier sleeps when idle and takes up to a minute to wake. A restart or sleep also clears released curveballs and resets the timer, because they are held in memory. **Open the site a few minutes before the lesson**, and release curveballs after it is awake. Run one instance only (the default), or instances will disagree about what is released.

## Where to edit content

Everything is in `content/`. Pages read these files on every request, so locally a refresh shows your change. On Render, commit and push to redeploy.

| File | What it holds |
|---|---|
| `content.json` | Client pack (brief, staff profile, survey, staff comments), T Level task, Unit 3 task, curveball wording, landing text |
| `suppliers.json` | Supplier pack. Fields: id, category, supplier, location, included, price, notes, price_type, url |
| `previous.md` | Previous parties page (Markdown) |
| `teacher.md` | Teacher notes and answer tables (Markdown). Only ever shown on `/teacher` after sign-in |

In `content.json` text, `**bold**` and `[link text](/suppliers)` work. Category and price-type filter chips are built from `suppliers.json`, so a new category appears on its own. `price` can be a number (shown as £) or a string.
