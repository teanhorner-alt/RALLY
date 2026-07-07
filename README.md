# Rally — real backend

The full version of Rally with a real server and shared database, so
organizations and their members all see the same board — not just data saved
to one browser.

- **600 real accounts already exist**, spread across **121 organizations**
  covering every type (nonprofits, small businesses, franchises, corporations,
  startups, schools, community groups, faith groups, government offices, and
  solo individuals) — created automatically the very first time the server
  starts, and never again after that. Nobody visiting the site can trigger
  this or even see that it happened.
- Every organization has its own realistic-looking data already in it:
  transactions, a couple of spending limits, shifts (some already marked
  attended/no-show so reliability stats aren't empty), announcements, and
  inventory (some items intentionally low-stock).
- Real people who sign up land in their own new group (if they choose
  "Create a group") or share data with an existing group (if they use a join
  code) — same as the live app already worked before this build, just backed
  by a real database now instead of Claude's storage.
- You can check the real totals any time at a hidden URL —
  `https://your-app-url.com/api/_internal/counts` — not linked anywhere in
  the app.

## What's inside

```
rally-server/
  server/
    server.js   — the web server + all API routes
    db.js       — the database (a single JSON file, safely written)
    seed.js     — creates the 600 starting accounts across 100+ orgs
    test.js     — automated tests, run with `npm test`
  public/
    index.html  — the entire app (what people actually see and use)
  package.json
```

Passwords are hashed with bcrypt before they're ever saved. Sessions use an
httpOnly cookie (JavaScript in the browser can't read it), and signing out
immediately invalidates that session server-side, not just in the browser.

## Running it yourself first (optional, but recommended)

If you have Node.js installed:

```
cd rally-server
npm install
npm test        # confirms everything works (27 automated checks)
npm start        # starts it at http://localhost:3000
```

The very first `npm start` will pause for roughly a minute while it quietly
creates the 600 starting accounts — you'll see
`First boot detected — seeding initial account base...` in the terminal.
That only happens once; every restart after that is instant.

## Putting it online (free) — GitHub + Render

1. Create a new GitHub repository and upload everything in this folder,
   keeping the `server/` and `public/` folders intact (drag the folder icons
   themselves into GitHub's uploader, not their contents — GitHub can flatten
   folder structure if you drag files out of their folders first).
2. Go to [render.com](https://render.com) → sign up (easiest: with GitHub).
3. **New +** → **Web Service** → select your repo.
4. Settings:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
5. **Create Web Service.** Render gives you a live URL — that's the link you
   share with people. The first deploy takes an extra minute to seed the 600
   accounts, same as running it locally.

### Free tier notes

Free Render/Railway services "sleep" after inactivity, so the first visit
after a quiet stretch can take 20–30 seconds to wake up — normal, and only
affects that one request.

The whole database is a single file at `data/db.json`. On a free tier, this
can be wiped if the service restarts on a new machine. For anything you want
to keep long-term, add a small persistent disk in your host's settings
pointed at the `data/` folder.
