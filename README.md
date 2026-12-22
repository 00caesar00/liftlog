# LiftLog

A single-user training log that an LLM can read. No backend, no account, no subscription.

```
   phone (PWA)                      GitHub repo                     Claude
┌──────────────────┐  1 commit/sync ┌────────────────────┐  raw URL ┌─────────────────┐
│ log sets/reps    │ ─────────────► │ data/meta.json     │ ───────► │ project chat    │
│ offline-first    │                │ data/sessions/YYYY │          │ reads digest +  │
│ localStorage     │ ◄───────────── │ data/index.json    │          │ COACH.md        │
└───────┬──────────┘    restore     └────────────────────┘          └────────┬────────┘
        │  ▲                                                                 │
        │  └──── copy the reply, tap "Paste plan" ◄──────────────────────────┘
        │
        └──── optional: "Ask the coach" calls the Claude API directly, plan loads itself
```

## Getting back into training

**Build a workout** runs entirely on the device. Pick a time budget of 20, 35 or 50
minutes, a body area, equipment and effort. Recent use and familiarity inform the first
suggestion. Swap one movement, shuffle the whole workout, watch a demo or start logging.
The time is an estimate. A limited equipment selection can produce a shorter workout.
Loads start blank. Built sessions count toward training and strength check-ins while
leaving the scheduled day and any saved coach plan in place.

**Review workout** appears after saving and in History. A local summary compares
similar efforts and identifies a target to revisit. The editable ChatGPT prompt contains
logged working sets and comparable estimates. Custom movement names become generic
labels. It excludes notes, dates, profile, body measurements and credentials. Copy and
paste the preview into ChatGPT if you want feedback. Nothing is sent to a model by
default. An optional [private feedback server](relay/README.md) can return OpenAI
feedback in the app. Never enter an OpenAI key into LiftLog.

**Quick Play** on Today gives you a short workout without an API key. Choose about 8, 15 or
25 minutes and a mixed, upper or lower session. Shuffle for another pairing. The picker
favors movements you've logged and gives recently trained lifts a break. Pick your own
weight and finish whenever you want. A regular day or pasted coach plan stays queued.
A quick session still counts in the log, volume, estimated max history and attendance.

**Progress** compares 7, 28 or 84 days against the immediately preceding period. Tap a
calendar day to open the workouts. Use the arrows to move back in time, or jump to the
last active period after a break. The comparison shows distinct days, sessions, working
sets, volume, estimated max PRs, recorded minutes and Quick Play sessions. The lift list
compares each lift's best estimated max in both periods. Missing timestamps add no minutes.
Returning after a gap of at least 10 calendar days counts as a comeback.

**Session mix** rotates accessories and set or rep targets. Review the changes, shuffle
or open the original before you start. A power primer leaves both opening lift slots intact.
The built-in Lower B mix alternates its lead in line with COACH.md. A split squat leads
its session and gets two ramp-up sets. Disable automatic variation in Settings. Pasted
plans have an optional **Mix it up** button. Swapped movements start with a blank load.
The local picker uses the catalog and recent activity. It cannot interpret arbitrary
equipment or injury notes. Review the selection and swap or skip as needed.

**Form guidance** opens from a lift or from Today's searchable **Form library**. All 81
catalog movements have three cues and an original, silent 3D loop with half-speed playback.
These are simplified illustrations. Equipment and individual setups vary. The app never
records the user or assesses technique. Each clip downloads on demand. Once the service
worker is active, a viewed clip can replay offline until an update or cache eviction.
The cues remain available with the app shell. Unmapped custom movements have no clip.

**Box jumps** can stand alone or open a session. The starter is two sets of three with
a rest timer. Jumps are tracked as reps. Power practice contributes to attendance and
stays out of lifting volume, PRs, strength calculations and the program rotation.
See the [ACE box jump guide](https://www.acefitness.org/resources/everyone/exercise-library/115/box-jumps/)
for technique context.

**Strength check-ins** appear after eight regular strength sessions by default. Set a
different reminder interval or turn reminders off under Training. Open Progress to
start manually. Once the log has two eligible compound lifts, a check-in selects up
to three familiar movements. Warm up, then log a set of five with two reps in reserve.
LiftLog uses its existing Epley estimate and compares each lift with its previous check-in.
This is an estimate from logged reps and weight. It does not measure an actual max.
Two scored lifts reset the reminder. A partial result stays visible. Quick Play,
check-ins and jumps alone do not advance the counter. The Strength Index includes all
lifting sessions by default. Tap **Skip Quick Play** to recalculate without easy days
and **Inside the index** to see the baseline and latest result for each lift.
Milestones are calculated from your log, including returns, check-ins and anniversaries.

**Recovery** lives in Settings under Data. If another window has updated this device’s
copy, the older window pauses saving and offers an export before reloading. Download a full backup before changing devices
or restoring. If GitHub changed on another device, sync pauses. Restore reads a single
Git commit and saves a local copy first. To combine different sets of workouts, restore
and then import the missing sessions from a backup. Existing IDs, plans and settings
stay intact during import. If the same ID has different edits, compare backups manually.
The next restore replaces the local recovery copy, so download it first if you need it.

## Design notes

**GitHub is the database.** Sync uses versioned commits. The repository
has a CORS-enabled API a browser can call, and serves files at a plain URL that Claude can
fetch without auth. A real database would need a server and a secret Claude cannot send.

**One atomic commit per sync.** The app uses the Git Data API: read the branch head, write
only the files whose contents changed, commit, move the branch. The log and the digest can
never disagree, and edits you make on github.com (to COACH.md, say) are preserved.

**Sessions are split by year** (`data/sessions/2026.json`), and reads use the raw media type,
so there is no 1 MB ceiling on restore no matter how many years accumulate.

**The digest is what the coach reads.** `data/index.json` (`liftlog/3`) is regenerated on every
sync: per-lift history keyed by canonical name (26 weeks per session, monthly bests before
that), a layoff-aware status per lift, weekly attendance, a strength index, what is in rotation
and for how long, weekly hard sets, scans, the last 4 sessions. It stays roughly the same size
forever.

**The app shows what the coach sees.** The Progress tab is built from the same functions as the
digest (`weeklyStats`, `strengthIndex`, `liftSummary`, `prFeed`, `rotation` in `core.js`), so the
default charts and the coaching digest share their definitions.

**Nothing on screen depends on the app staying alive.** Half-entered sets, the rest timer and
your place in the app live in `localStorage` under `liftlog.ui` (never synced), so a lock/unlock
or iOS reloading the app changes nothing. The rest timer is a timestamp, not a counter.

**Lock-screen timer.** A web app cannot post an iOS Live Activity. The one thing it can put on a
lock screen without a server is the Now Playing card, so (opt-in, Settings → Rest timer) a rest
is played as a silent audio track of exactly that length ending in three beeps. iOS hands the
audio session to LiftLog while it plays, which pauses music from the same phone.

**Raw logs are never rewritten.** Exercise aliases, warm-up detection and bodyweight loads are
interpreted at read time from `core.js`. Merging two exercise names is an alias you can undo.

**Local-first.** Every tap writes to `localStorage` immediately. Sync runs on its own (30 s after
a change, at most every 4 minutes mid-session, and when you leave the app). A session left open
for 3 hours after its last set closes itself at that last set.

**Versioned data format.** `core.js` has a `MIGRATIONS` table. Each step takes version N and
returns N+1, only adding fields. To change the format later: bump `SCHEMA`, add one step, add a
test. `test.js` runs every migration against the real v1 log.

## Files

| | |
|---|---|
| `index.html` | shell and styles |
| `core.js` | pure logic: catalog, aliases, warm-ups, e1RM, analytics, rotation, digest, migrations, repo layout |
| `app.js` | UI, rest timer, Progress screens, GitHub sync, optional Claude API call |
| `builder.js` | Local workout creation and equipment-aware swaps |
| `review.js` | Offline review and opt-in feedback |
| `quick.js` | Short sessions and regular program rotation |
| `insights.js` | Calendar, comeback counts and period comparisons |
| `momentum.js`, `momentum.css` | Today, workout picker, recap, interactive Progress overview and theme |
| `training.js` | Session mixes, check-ins and milestones |
| `studio.js` | Form library, training controls and check-in results |
| `form-cues.js`, `demos/` | Three prompts and a short H.264 demonstration per catalog entry |
| `sw.js` | Versioned offline shell and on-demand video cache |
| `data/program.json` | the 4-day upper/lower template |
| `data/meta.json` | profile, program, notes, bodyweight, scans, aliases, plan, open session |
| `data/sessions/YYYY.json` | sessions for that year |
| `data/index.json` | digest the coach reads |
| `data/backup/log-v1.json` | frozen copy of the original v1 log, made on the first v2 sync |
| `COACH.md` | coaching ruleset: edit this to change how the coach behaves |
| `PROJECT-INSTRUCTIONS.md` | paste into a Claude project |
| `SETUP.md` | one-time setup and upgrade notes |
| `test.js`, `test-*.js` | Run `npm ci && npm test` with Node 22. GitHub and coach requests are simulated. |

Serve the folder locally with `python3 -m http.server 8000 --bind 127.0.0.1`.
Open `http://127.0.0.1:8000/` in a fresh browser profile to try it with empty storage.
Keep production credentials out of test builds. Bump the service worker version on
each new shell release. An update activates once existing tabs close.

## Adding an exercise to the library

Add a line to `CATALOG` in `core.js` (muscles, kind, load type, pattern). Spelling variants go in
`BUILTIN_ALIASES`. Add setup, movement and control cues to `form-cues.js`. Add a short
H.264 MP4 to `demos/` using the lowercase hyphenated name without apostrophes. Use a
fast-start file up to 250 KB. Run `node test-demos.js` to check coverage. For a personal
alias or movement, open the lift under Progress and use **Merge** or **Classify**.

## Rendering the demos

The optional tools use Chrome and FFmpeg with libx264. In a development checkout, run
`npm install --prefix tools --no-save --package-lock=false playwright-core@1.66.1 three@0.160.0`.
Run `node tools/render-demos.cjs ../rendered "Box Jump"` with a new output directory.
Omit the name to rebuild the entire catalog. Use the `CHROME` and `FFMPEG` environment
variables for custom executable paths. For a new motion, append a stable ID in the
renderer and implement its poses in `tools/motions.js`. Review the loop and cues before
copying the output into `demos/`. The phone downloads neither tool nor build dependencies.

## Changing the coaching

Edit `COACH.md` in GitHub's web editor and commit. The next message you send (or the next
"Ask the coach" tap) picks it up. There is nothing to redeploy.
