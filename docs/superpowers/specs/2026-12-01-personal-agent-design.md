# Todi — Personal Agent Design

Date: 2026-12-01
Status: Draft, awaiting owner approval

## Intent

Todi is a private, single-user personal agent. The owner wants something that
looks after them during the working day: it keeps track of what they're doing,
gives them short briefs, checks in on how they're feeling, and can see their
screen and make changes on their computer when asked.

The heart of it is a **wellness check**: each time the owner sits down at their
Windows PC, and every few hours after, Todi gives them a quiet place to write
down what's going on in their head, and starts some calming binaural-beats
music on Spotify.

## Goals

1. **Wellness check-ins** at Windows sign-in and every few hours while the
   owner is active, with a single free-text box, saved privately.
2. **Binaural-beats music** auto-plays on Spotify (owner has Premium) when a
   check-in opens.
3. **A daily morning brief**: today's tasks and reminders, follow-ups from
   yesterday's screen activity, gentle notes on recurring themes from
   check-ins.
4. **Screen control**: on request, Todi looks at the screen and carries out
   steps (click, type, scroll, open things), asking before each action.
5. **A web chat** with long-term memory and notes/tasks, usable from any
   browser (including a phone), sharing one memory with the desktop helper.

## Non-goals (for the first version)

- Multiple users or sharing. One owner only.
- Email, calendar, Notion, Slack, web search, voice. Possible later.
- macOS or Linux desktop builds. Windows only for now.
- Mobile apps. The web app on a phone browser is enough.
- Fully autonomous screen control. Every action is confirmed for now.

## Anti-goals (would make it a failure even if it works)

- **Acting without consent.** Any screen action the owner didn't approve.
- **Judging or diagnosing.** Check-ins and briefs must never label the
  owner's mental state, give medical advice, or nag. Tone: calm, brief,
  kind.
- **Leaking private thoughts.** Journal entries and screenshots readable by
  anyone but the owner, or sent anywhere except the model call that needs
  them.
- **Being in the way.** Check-ins that interrupt a game, video call or
  full-screen presentation; music that blares unexpectedly.
- **Unstoppable.** There must always be a one-click pause/stop.

## Constraints

- **Existing stack** (already in the repo / environment):
  - Supabase project `rrtnhzlmoisjduhefwrt` (Postgres, Auth, Storage,
    pgvector available). `@supabase/supabase-js` and `@supabase/ssr` are
    installed. Supabase agent skills live in `.claude/skills/`.
  - Vercel project linked to this repo (preview deployments run on PRs).
  - Vercel AI Gateway for model calls (`ai-gateway.vercel.sh`). The gateway
    key in the cloud environment is currently rejected and must be replaced
    by the owner before model calls can be tested from the cloud.
- **Desktop OS:** Windows (owner's PC). The cloud dev environment is Linux;
  the desktop app is written and packaged here but run and tested by the
  owner on Windows.
- **Windows limits:** a normal (non-admin) app cannot send input to elevated
  (administrator) windows such as Task Manager or installers. Todi can see
  them but not control them, and must say so rather than fail silently.
- **Spotify:** playback control through the Spotify Web API requires
  Premium (owner has it), a Spotify developer app the owner creates (it
  starts in development mode, which allows the owner's own account), and a
  one-time sign-in.
- **Secrets:** never committed. The Supabase secret key is server-side only
  (Vercel env / Supabase Edge Functions), never shipped in the desktop app
  or browser bundle.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | Use the Claude desktop app's built-in computer use; Todi is only the web app + Supabase | Nothing desktop-side to build, but on-screen work happens in Claude's app, not Todi; check-ins and music couldn't be triggered by Todi itself |
| **B** | **Own Electron tray app (TypeScript), plus web app** | **Chosen.** Fully Todi's own, same language and Supabase login as the web app, can run at sign-in, show check-ins and drive Spotify. Biggest build; tested on the owner's PC |
| C | Background Python script (mss + pyautogui) | Quickest, but a second language, no real app/tray, clunky to install and keep running |

The owner picked **B**.

## Design

### Repository layout

A single npm workspace monorepo:

```
apps/web       Next.js (App Router) web app, deployed on Vercel
apps/desktop   Electron tray app for Windows
packages/core  Shared TypeScript: Supabase types, prompts, model client, schemas
supabase/      Migrations, RLS policies, Edge Functions (if used)
```

### Parts

**1. Supabase (shared memory and data)**

Tables (all with row-level security restricted to the signed-in owner):

- `checkins` — id, created_at, trigger (`login` | `interval` | `manual`),
  text, music_started (bool).
- `notes` and `tasks` — owner's notes and to-dos (task: title, due_at,
  done).
- `memories` — facts/preferences the agent learns, with an `embedding`
  vector column (pgvector) for search by meaning.
- `briefs` — generated brief text, date, read_at.
- `activity` — short text summaries of what was on screen during
  screen-control sessions and briefs (not raw screenshots), used for the
  "follow-ups from yesterday" section.
- `actions_log` — every proposed screen action, whether approved, and the
  outcome.
- `settings` — check-in interval, music on/off, chosen playlist, brief
  time, quiet hours.

Auth: Supabase Auth, single owner account (email magic link or password).
Both apps sign in as the owner; the desktop app stores its session securely
(Windows Credential Manager via Electron `safeStorage`).

Screenshots are **not stored** by default; only the short text summary is.

**2. Web app (`apps/web`, Vercel)**

- Sign-in page.
- Chat with memory: messages go to a server route that calls the model via
  the Vercel AI SDK + AI Gateway, with tools to read/write notes, tasks,
  memories and check-ins.
- Pages to read past check-ins, briefs, notes and tasks, and to change
  settings.
- Hosts the server routes the desktop app calls for model access, so the
  AI Gateway key never lives on the PC.

**3. Desktop helper (`apps/desktop`, Electron, Windows)**

- **Tray icon** with menu: Check in now, Ask Todi to do something…, Pause
  Todi (1h / until I resume), Settings, Quit.
- **Starts at Windows sign-in** (login item).
- **Desktop and Start menu shortcuts**, created by the installer (owner
  request). Opening the shortcut shows Todi's main window (chat, "Ask Todi
  to do something", check in now, settings); if Todi is already running in
  the tray, it brings that window forward instead of starting a second
  copy.
- **Wellness check-in window**: small, calm, centred window.
  - Opens at sign-in, on unlock, and on wake from sleep ("every time I open
    the computer"), unless a check-in was saved in the last 30 minutes;
    then every **3 hours** (configurable).
  - Only while the owner is active: skips if idle (no input for 10+ min) or
    if a full-screen app is in front (game, video call, presentation); waits
    and tries again when that ends.
  - One text box ("What's on your mind?"), Save, Snooze 30 min.
  - Todi does not reply to the entry in the window; it just saves it and
    closes. (Entries feed the brief later.) A crisis signal is the one
    exception: see Tone and safety rules.
  - On open, if music is enabled: starts the binaural playlist on Spotify;
    a stop button in the window. Music keeps playing after save until the
    owner stops it.
- **Morning brief**: at a set time (default 9:00, or the first sign-in
  after it), a Windows notification "Your brief is ready" opens a window
  with the brief.
- **Screen control ("Ask Todi to do something")**:
  1. Owner types a request in a small prompt box.
  2. Todi takes a screenshot, sends it with the request to a model that
     supports computer use.
  3. For each step the model proposes, Todi shows a confirmation ("Click
     'Close all tabs' in Chrome? [Allow] [Skip] [Stop]") with the target
     highlighted on screen.
  4. Allowed steps are executed (mouse/keyboard via a native input library
     such as `@nut-tree/nut-js`); a new screenshot is taken and the loop
     continues until done or stopped.
  5. Every proposed step and its outcome goes to `actions_log`; a one-line
     summary goes to `activity`.
  - A global hotkey (e.g. Ctrl+Alt+Esc) stops any session at once.
  - If the target is an elevated (admin) window, Todi says it can't control
    it.

**4. Briefs**

Generated once a day (server-side, by a scheduled job — Vercel Cron or
Supabase Cron) from: today's tasks/reminders, yesterday's `activity`
summaries, recent check-ins (themes only, gently phrased), and relevant
memories. Short: about 5–8 bullet points. Stored in `briefs`; the desktop
app shows it.

**5. Spotify (desktop app, no server)** — revised 2026-12-01, owner picked
approach B below.

| | Approach | Trade-off |
|---|---|---|
| A | Web app on Vercel holds the Spotify login and a "play" route the desktop app calls | Keeps Spotify tokens off the PC and builds the web app shell early, but needs Vercel secrets set by the owner, a server that must be up, and re-enabling Vercel deploys before any music plays |
| **B** | **Desktop app signs in to Spotify itself and calls the Spotify Web API directly** | **Chosen.** Spotify's recommended desktop sign-in (Authorization Code with PKCE) needs no secret; nothing to deploy. Music control only exists in the desktop app, which is where check-ins happen |

- **Spotify developer app:** the owner creates one at
  developer.spotify.com (Web API), with redirect URI
  `http://127.0.0.1:43821/callback`. Its **Client ID** is public (PKCE has
  no client secret) and is committed in `apps/desktop/todi.config.json`.
- **Connect:** a "Connect Spotify" button in the desktop main window's
  settings opens Spotify's consent page in the default browser (scopes
  `user-modify-playback-state user-read-playback-state`). Todi listens once
  on `127.0.0.1:43821` for the redirect, checks `state`, exchanges the code
  with the PKCE verifier, and gives up after 5 minutes. "Disconnect
  Spotify" forgets the tokens.
- **Tokens** (access + refresh) are stored only on the PC, encrypted with
  Electron `safeStorage` like the Todi session, never in Supabase. Refresh
  tokens are rotated as Spotify returns new ones; a revoked refresh token
  shows "Reconnect Spotify" in settings.
- **On check-in open**, if music is enabled and Spotify is connected:
  1. Find a device: this PC's Spotify app (device type `Computer`), else
     the currently active device.
  2. If none, launch the Spotify desktop app (`spotify:` link) and look
     again for up to 15 seconds.
  3. Start the playlist on that device. Todi does not change volume.
  - The check-in window shows "♪ {playlist name}" with a **Stop** button
    (pauses playback). Music keeps playing after Save until stopped.
  - Music never blocks or delays the check-in: any failure (Spotify not
    installed, offline, no Premium, no device) shows a quiet one-line note
    ("Music couldn't start") and the check-in works as normal.
  - `checkins.music_started` records whether playback started.
- **Default playlist:** on first connect, Todi searches Spotify playlists
  for "binaural beats focus" and picks the first result not owned by
  Spotify itself (new developer apps can't use Spotify's own editorial
  playlists). Its URI and name are saved in `settings`. The owner can paste
  any Spotify playlist link in settings instead.
- **Settings (Supabase):** `music_enabled` (default on),
  `spotify_playlist_uri`, `spotify_playlist_name`. One more migration.

### Tone and safety rules for the model

A system prompt in `packages/core` that every model call uses:

- Calm, brief, warm. No diagnosis, no medical advice, no lecturing.
- Check-in follow-ups reflect themes back ("You've mentioned the deadline a
  few times this week") and never pressure.
- If a check-in contains signs of crisis or self-harm, respond kindly and
  show crisis resources (link to findahelpline.com, which covers every
  country) instead of a normal brief item. This happens right after the
  check-in is saved, in the same window.
- Screen control: never act without an approved step; refuse actions on
  passwords, payments, or deleting files unless the owner explicitly asked
  for exactly that.

## Decided by the owner

- A private agent with web chat, long-term memory, notes/tasks, and briefs.
- Can see the screen and make changes → desktop helper.
- Approach **B**: Electron tray app.
- Platform: **Windows**.
- Wellness check: every time the computer is opened and every few hours;
  a place to write what's on their mind; auto-play music on Spotify.
- Spotify **Premium**; builder picks the playlist.
- Spotify sign-in and playback live in the desktop app, not a web server
  (approach B in Part 5).

## Calls made by Claude (owner may override)

- Check-in interval of 3 hours, skipped when idle or full-screen.
- Confirm every screen action; global stop hotkey; tray pause.
- Screenshots not stored; only text summaries.
- Brief at 9:00 local time (the PC's time zone) or first sign-in after,
  delivered as a Windows notification.
- "Opening the computer" means sign-in, unlock, or wake from sleep, with a
  30-minute gap so check-ins don't repeat.
- Todi saves check-in entries without replying, except to show crisis
  resources (findahelpline.com) if an entry suggests crisis.
- The desktop app calls web app server routes with the owner's Supabase
  session token; routes verify it against the project's JWKS.
- Next.js for the web app; npm workspaces monorepo.
- Model access only via server routes (no AI keys on the PC).
- Music stays on after the check-in is saved until stopped; volume
  untouched.

## Left to the builder

- Exact model(s) for chat and for computer use, as long as they're reached
  through the AI Gateway and support image input / computer-use tools.
  If computer-use tools don't pass through the gateway, fall back to a
  plain vision model that returns structured actions (JSON) which Todi
  executes.
- Libraries for idle detection, full-screen detection and input control on
  Windows.
- Packaging (e.g. electron-builder NSIS installer), auto-update not
  required in v1.
- Schema details, indexes, and migration structure (follow
  `.claude/skills/supabase-postgres-best-practices`).
- UI styling: calm, minimal, readable; light and dark.
