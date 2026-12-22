# Setup: about 15 minutes, once

You need a GitHub account (free). Steps 1–3 are much easier on a computer; everything after
that is phone-only. If you truly have no computer, see the fallback at the bottom.

---

## Updating an existing LiftLog installation

1. Finish any active workout. Save a **Settings → Data → Download full backup** copy from
   each phone. Sync your current installation before upgrading if your copies agree.
2. Deploy the application files together, including `quick.js`, `insights.js`,
   `builder.js`, `review.js`, `momentum.js`, `momentum.css`, `training.js`, `form-cues.js`, `studio.js`, `sw.js`
   and the entire `demos/` directory. Leave the entire `data/` folder intact.
   The current v2 layout stays in use. Optional flags identify new quick workouts
   (`quick`), custom sessions (`built`) and check-ins (`checkIn`). Training preferences stay on each device.
3. Open the app online, close all open LiftLog windows and reopen. Look for Build a workout
   on Today. Open any demos you want available offline. Check History on each device before starting another workout.
4. If sync reports different copies, download a fresh backup and check the remote log.
   **Restore from GitHub** loads one version of the remote log. **Import missing workouts**
   adds completed sessions from your backup whose IDs are missing. You can also use
   **Recover missing workouts from last restore**. Different edits to an existing ID
   need your review. Keep both backups until you've checked everything.

If you see **Saving paused**, another window may have updated the log or device storage
may be full. Download this window's copy before reloading. Keep any active workout in
the backup until you have checked the most recent copy. Import recovers completed
sessions only. A full backup excludes the GitHub token and coach API key.

### iPhone updates

Keep your existing Home Screen icon and site data. Back up from that installation
before updating, especially if you have unsynced sets. Open it online, wait for the
download, then close the app and any LiftLog tabs. Reopen from the same icon and
check History. Release 6 shows **Build a workout** on Today and adds **Settings →
App updates → Check for updates** for later releases. If a workout is missing, save
copies of both logs before any restore. Do not reset the device log.

### Optional feedback

Use **Review workout** after finishing or open an old workout in History. You can
edit the preview and paste it into ChatGPT without an API key. To receive feedback
inside LiftLog, see the [private feedback server guide](relay/README.md). Never put
an OpenAI key into the phone app, a committed file or a GitHub Pages setting.

## 1. Create the repo

1. Go to **github.com/new**.
2. Name it something plain: `liftlog`.
3. The public URL workflow below exposes your workout history, notes and profile to
   anyone who knows the repository address. The app regenerates the digest on sync.
   Editing just the digest will not keep those fields private. Choose a private data
   repository if you only need authenticated sync and can host the app separately.
4. Create it. Don't add a README.

## 2. Upload the files

On the empty repo page choose **uploading an existing file**, then drag in the contents of the
`liftlog-repo` folder. You should end up with:

```
index.html                 the app shell
core.js                    data logic (catalog, digest, migrations)
app.js                     UI and sync
quick.js  insights.js       short workouts and analytics
builder.js  review.js       local planning and workout feedback
momentum.js  momentum.css   Today, recap and Progress
training.js  studio.js      varied sessions, check-ins and form guidance
form-cues.js  demos/        written cues and video clips
sw.js                      offline cache
manifest.webmanifest       makes it installable
icon.png
COACH.md                   coaching rules (the coach reads this)
PROJECT-INSTRUCTIONS.md    paste into your Claude project
SETUP.md  README.md
data/program.json          your 4-day template
(data/meta.json, data/sessions/, data/index.json are written by the app on first sync)
test.js  test-*.js  package*.json    optional files for local tests
```

Commit to `main`.

## 3. Turn on GitHub Pages

**Settings → Pages → Source: Deploy from a branch → Branch: `main`, folder `/ (root)` → Save.**

After a minute your app is live at:

```
https://<your-username>.github.io/liftlog/
```

## 4. Make a write token

The app writes your sessions back to the repo, so it needs a token scoped to just that repo.

1. **github.com/settings/personal-access-tokens/new**
2. Token name: `liftlog-app`. Expiration: 1 year (set a reminder to rotate it).
3. Repository access → **Only select repositories** → pick `liftlog`.
4. Permissions → Repository permissions → **Contents: Read and write**. Nothing else.
5. Generate, then copy the `github_pat_…` string. You only see it once.

## 5. Install the app on your phone

1. Open `https://<your-username>.github.io/liftlog/` in Safari (iOS) or Chrome (Android).
2. iOS: **Share → Add to Home Screen**. Android: **⋮ → Install app**.
3. Open it from the home screen, go to **Settings**, and fill in:
   - Owner: your GitHub username
   - Repo: `liftlog`
   - Branch: `main`
   - Token: paste the `github_pat_…` string
   - Units: `lb`
4. Tap **Sync now**. The dot in the top-right should go green. If it goes red, the token
   scope is usually the culprit, re-check step 4.

The token lives only in your phone's local storage. It is never committed to the repo.

## 6. Set up the coach

1. In the **Claude mobile app**, create a Project called *Gym Coach*.
2. Open `PROJECT-INSTRUCTIONS.md`, replace `OWNER` and `REPO` with your values, and paste
   the whole thing into the project's **Project instructions**.
3. Start a chat in that project and type **workout**.

---

## Daily loop

| | |
|---|---|
| Morning | Claude project → "workout" → it reads your log and writes today's session |
| Copy | Copy the whole reply (or just the plan block) |
| Gym | Open LiftLog → **Paste plan** → **Start session** |
| During | ± or tap the number to type it, **Log set**. Tap **Warm-up** first for warm-up sets. Tap any logged set to fix it. Tap the rest bar for the full-screen timer. |
| End | **Finish & sync**. If you forget, the app closes the session itself and syncs. |

With an API key set (below), the first three rows become one: **Ask the coach** on the Today tab.

Anything unusual (a tweaky shoulder, four hours of sleep, a 40-minute window), just say it
in chat. Constraints that are permanent go in **Standing notes for the coach** in the app,
which travels with your data.

---

## Optional: the coach inside the app

This removes the copy/paste entirely. It uses the Claude API, which is billed separately from a
Claude subscription (pay as you go, roughly $0.03-0.05 per plan).

1. Sign up at **platform.claude.com** with a personal email, add a payment method and a small
   credit balance, and create an API key.
2. LiftLog → **Settings → Coach in the app** → paste the key. Leave the model as `claude-sonnet-5`
   unless you want to try another.
3. Today tab → type any constraint for the day → **Ask the coach for today's plan**.

The key stays on the phone. The Claude project keeps working as before for questions and
progress checks.

---

## Upgrading from v1

1. Include the additional files in the update instructions above. On github.com, upload the new `index.html`, `core.js`, `app.js`, `sw.js`, `COACH.md`,
   `README.md`, `SETUP.md`, `test.js`, `test-ui.js`, `package.json`. Do **not** upload anything
   into `data/`; the app owns those files.
2. Wait a minute for Pages to redeploy, then open LiftLog on the phone with signal. Close and
   reopen it once if it still looks old.
3. The app upgrades your local data to v2 (the v1 copy stays on the phone untouched). Go to
   **Settings**: it should say *Data format v2 · upgraded from v1*.
4. Tap **Sync now**. That one commit writes `data/meta.json`, `data/sessions/2026.json` and the
   new digest, and moves `data/log.json` to `data/backup/log-v1.json` unchanged.
5. No change to the Claude project instructions is needed.

---

## Upgrading from v2 to v3

1. Include the additional files in the update instructions above. On github.com: **Add file → Upload files**, drop in `index.html`, `core.js`, `app.js`, `sw.js`,
   `COACH.md`, `README.md`, `SETUP.md`, `test.js`, `test-ui.js`, and commit to `main`. Do **not**
   upload anything into `data/`; the app owns those files.
2. Wait a minute for Pages, then open LiftLog with signal. Close and reopen it once: the first
   open still shows the old version while the new one downloads. The fourth tab should now say
   **Progress**.
3. Tap the sync dot once. That writes the new `liftlog/3` digest so the coach sees rotation,
   attendance and lift status. No data is converted: the stored format is unchanged.
4. Optional: **Settings → Rest timer** to put the timer on the lock screen. Use the
   **Try a 20 s rest now** button and lock the phone to check it on your device.
5. No change to the Claude project instructions is needed.

---

## Phone-only fallback

If you have no computer at all: open github.com in your phone browser, request the desktop
site (iOS: **aA → Request Desktop Website**), and use **Add file → Create new file** for each
file, pasting the contents in and naming `data/program.json` with the slash to create the
folder. It is tedious but it works, and you only do it once.

## Troubleshooting

- **Red sync dot**: token expired or wrong repo scope. Regenerate at step 4.
- **Claude says it can't fetch your data**: check the raw URL loads in your browser:
  `https://raw.githubusercontent.com/<user>/liftlog/main/data/index.json`. It must be public.
- **Claude shows stale numbers**: raw URLs are CDN-cached for a few minutes. Ask it to
  refetch with a different `?cb=` value.
- **Lost your phone / cleared the browser**: reinstall, enter your GitHub details, then
  **Settings → Restore from GitHub**.
