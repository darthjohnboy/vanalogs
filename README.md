# VanaLogs — standalone site

Battle logs and coaching for Final Fantasy XI.

The public VanaLogs fight-log site: rankings board, full
charts/compare, beta signup, and the About/Privacy page. Static
files only — no build step, no framework, nothing to pay for. It
talks to the VanaLogs Apps Script receiver
(JSONP, because Apps Script sends no CORS headers). Install
(v1.13.1): unzip the addon to `Windower/addons/vanalogs/`
(addon files, including the `Upload-VanaLogs.ps1` upload helper,
directly in that folder), save the config as
`Windower/addons/vanalogs/data/upload_config.json`, then in game
`//lua load vanalogs`. In-game commands are `//vana …`, with
`//coach …` as an alias.

**Files**

| File | What it is |
|---|---|
| `index.html` | Rankings board (Recent last-10, then target + category + difficulty groups, % of best), character pages, fight reports, Join Beta + config-template download |
| `charts.html` | Full charts / compare: uploaded-fight list (Recent last-10, category tabs, grouping), graph + tabs, manual `fight.json` drop/paste, compare vs best kill |
| `signup.html` | Beta signup: request form (character, server, optional contact, public-logs agreement), one-time retrieval code, key reveal + config download, and Darthjohnboy's hidden admin section (`signup.html#admin`: manage/revoke signups, obscure players) |
| `about.html` | About / Privacy: public-by-design logs, signup data + expiry, removal within 7 days, AI-built transparency |
| `fightview.js` | Shared fight-view/render code loaded by `index.html` + `charts.html` (tables, timeline, deep/player links, delete modal) — edit once, both pages pick it up |
| `config.js` | **`RECEIVER_URL` is the single constant** the pages load — paste the receiver `/exec` URL there (see step 1) |
| `README.md` | This file |

Internal links are only `index.html` / `charts.html` /
`signup.html` / `about.html`, all relative, so the site works at
a domain root or under any repo subpath.

## Deploy (Darthjohnboy)

1. **Set the receiver.** In `config.js`, replace the
   `RECEIVER-NOT-SET` placeholder with the VanaLogs receiver's Apps
   Script web-app URL (ends in `/exec`). That's the only edit — the
   pages read it from there, and the Join Beta / signup-reveal
   config downloads fill their `url` from it too. Until it's set,
   the board shows clearly labelled sample data and charts still
   renders a dropped `fight.json` by hand. Signup approvals also
   need the receiver's `ADMIN_KEY` Script Property set (see
   `UPLOAD_SETUP.md` in the addon repo) — Darthjohnboy only, never in
   this repo.
2. **Create the repo.** On GitHub, create a new **public** repository,
   e.g. `darthjohnboy/battlecoach-logs`.
3. **Push these files** to the repo root (`index.html`, `charts.html`,
   `signup.html`, `about.html`, `config.js`, `fightview.js`, `README.md`):

   ```sh
   git init
   git add index.html charts.html signup.html about.html config.js fightview.js README.md
   git commit -m "VanaLogs site"
   git branch -M main
   git remote add origin https://github.com/darthjohnboy/battlecoach-logs.git
   git push -u origin main
   ```

4. **Enable Pages.** Repo → Settings → Pages → Source: **Deploy from a
   branch**, branch `main`, folder `/ (root)`. Save. After a minute or
   two the site is live at
   `https://darthjohnboy.github.io/battlecoach-logs/`.

### Alternative: `docs/` in the battlecoach repo

Skip the new repo and put these files in a `docs/` folder in the
existing `darthjohnboy/battlecoach` repo instead, then Settings →
Pages → Deploy from a branch → `main` → `/docs`. The site lands at
`https://darthjohnboy.github.io/battlecoach/`. Same files, same
`config.js` edit; the only trade-off is site commits mixing with
addon commits.

## Player config format (Join Beta / signup reveal download)

The config the board generates — and the one an approved signup
downloads when revealing their key — is the VanaLogs format —
a `keys` map, one entry per character (add entries if you multibox):

```json
{
  "player": "YourCharacter",
  "url": "<receiver /exec URL, filled in from config.js>",
  "keys": {
    "YourCharacter": "PASTE-YOUR-KEY-HERE"
  },
  "helper_auto_update": true
}
```

Saved as `Windower/addons/vanalogs/data/upload_config.json`, with
the placeholder replaced by the upload key revealed after an
approved signup (shown once — save it then). Upload keys
only authorize uploading — they cannot delete logs. Deleting needs
the separate admin `DELETE_KEY` (Darthjohnboy + Stoutheart only), entered in
the delete modal on the board/charts page, with an opt-in
"remember on this browser" checkbox.

## Secrets — never commit these

- No upload keys, no `DELETE_KEY`, no `ADMIN_KEY`, no real
  `upload_config.json` in this repo, ever. Keys live in each
  player's local config and in the receiver's Script Properties.
  `ADMIN_KEY` (signup approve/reject, Darthjohnboy only) is its own fresh
  value in Script Properties — different from every `KEY_<player>`
  upload key and from the `DELETE_KEY`s.
- The receiver URL in `config.js` is a public endpoint, not a secret;
  it's a placeholder in this folder only because the standalone
  receiver isn't wired up yet.

## Quick check after deploy

- Board loads live fights, Recent shows the last 10 uploads; picking a
  category groups by target + category + difficulty with % of best.
- Charts list matches; View / Compare / Best open a fight.
- Delete button opens the modal (password field + remember opt-in);
  a wrong key fails and clears, the right admin key deletes.
- Signup: submitting the form (character, server — Quetzalcoatl
  pre-filled — optional contact, public-logs agreement) creates a
  pending request, no instant key, and shows a one-time retrieval
  code once. A character that already has a key or a pending
  request is rejected as a duplicate.
- Admin: hidden unless `signup.html#admin` or a remembered admin
  login on that browser. A wrong `ADMIN_KEY` fails; the right one
  lists all signups (approve/reject pending, revoke/delete any —
  deletes key + record) and manages the privacy obscure list
  (names masked as Player-XXXX in public site/API responses,
  uploader included; the list itself is never public).
- Reveal: character + retrieval code before approval shows no key;
  after approval it reveals the upload key once, with the config
  download. Pending requests expire after 30 days, approved but
  unrevealed keys after 14 days.
- About page shows the tagline, privacy note (incl. signup data),
  and 7-day removal SLA.

## Skillchain separation

Personal DPS excludes skillchain damage. New fight JSON sets
`sc_separate:true`: party `dealt` is personal damage, per-player
`sc_damage`/`sc_count` is skillchains closed, and top-level
`sc_damage` is the party skillchain total. Old uploads counted
skillchains inside `dealt`; the site dedupes double-credited
chains first, then subtracts each player's `sc_damage` from
`dealt` (floor 0) for display. Damage tables show personal rows
plus a Skillchain pseudo-row, an "SC closed" column (amount x
count), shares of personal + skillchain, and Total = personal +
skillchain, so totals reconcile — unlike parsers that credit
skillchain damage to the closer. Rankings / % of best use meta
`personal_dps` when present, else `total_dps` (older rankings
may include skillchains until the receiver is
redeployed/backfilled).

## Deep links

Both the board (`index.html`) and charts (`charts.html`) accept the
same hash routes, so links can be shared and bookmarked:

- `#fight=<id>` — open that fight's report
- `#player=<name>` — character page (board) / player filter
  (charts); use the name as served, so obscured players link by
  their `Player-XXXX` alias
- `#category=<cat>` — rankings tab (`Recent` or a category, e.g.
  `#category=High%20Tier%20BF`)
- Combos: `#category=Sortie&player=Name` filters the board/list,
  `#fight=<id>&player=Name` highlights that player in the report

"Copy link" buttons on the fight view and player rows copy the
absolute URL. Player names are clickable everywhere they appear
(rankings, fight list, party tables, buffs, deaths, WS, parse,
timeline party actors, compare, chart legend) and open that
character's page — from charts they link to
`index.html#player=<name>`. Back/forward works via `hashchange`; an unknown
fight/player/category shows a message and leaves the page usable.
