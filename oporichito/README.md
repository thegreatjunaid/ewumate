# অপরিচিত (Oporichito)

Anonymous random chat for Bangladesh, in Bangla and English: 1-on-1 or 3-4 person group chat, optional campus matching ("Campus Stranger"), text, voice messages, emoji reactions and seen receipts (1-on-1). Node.js, Express, Socket.IO. No accounts, no chat storage.

    npm install
    npm start        # http://localhost:3000  (open two tabs)
    npm test         # automated checks
    npm run load -- 2000 60   # 2,000 simulated users for 60 seconds

Production setup: see `docs/DEPLOY.md`.

## Modes
- **1-on-1**: one random stranger. Optional campus; tick "only my campus" to match students of the same campus only.
- **Group**: 3-4 strangers (`GROUP_MIN`, `GROUP_MAX`). A group starts when 3 are waiting; open seats are filled by new people. Members appear as "Stranger N". If only one person is left, the group ends.
- **Campus** is self-selected and not verified. The list is `public/campuses.json` (edit it to add or rename campuses).
- **Department** is optional too. `public/departments.json` groups departments into fields of study (Computing & IT, Business, ...). "Only a similar department" matches people in the same field, so CSE, CS, SWE and ICT all match each other. Campus and department filters can be combined, and both sides must agree.

## Files
- `server.js`: matching (1-on-1, campus, groups), relay, limits, reports, bans, admin stats
- `public/campuses.json`: campus list used by the page and the server
- `config.js`: settings (from `.env`)
- `lib/filter.js`: hides links, emails and phone numbers; word list from `data/badwords.txt`
- `lib/store.js`: bans saved to `data/bans.json`, reports saved to `data/reports.jsonl`
- `public/`: chat page, Privacy and Terms pages, blocked-country page
- `deploy/nginx.conf`, `ecosystem.config.js`, `Dockerfile`, `docker-compose.yml`
- `test/smoke.js`, `test/load.js`

## Tests
`npm install` then `npm test` runs 73 checks: `test/smoke.js` (server, matching, groups, reports) and `test/ui.js` (the real page in jsdom: department bar, group size, groups, logos, caching). The department list is built into `public/app.js` and must match `public/departments.json`; the UI test checks that.
