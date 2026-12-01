# Setting up Todi on your Windows PC

Four one-time steps (plus an optional fifth for music), then a short
checklist to make sure everything works.

> **Updating from the first version?** Run migration 3 below
> (`20261202000000_music.sql`) when you get the chance. Todi keeps working
> without it, but music settings can't be saved until it's run.

## 1. Create Todi's tables in Supabase

Run each file in [`supabase/migrations/`](../supabase/migrations/) once, in
order. For each one: open your project in the Supabase dashboard →
**SQL Editor** → **New query**, paste the whole file and click **Run**. You
should see "Success. No rows returned".

1. [`20261201000000_checkins_settings.sql`](../supabase/migrations/20261201000000_checkins_settings.sql)
   creates two private tables (`checkins` and `settings`). Only you, signed
   in, can read or write them.
2. [`20261201010000_checkins_text_not_blank.sql`](../supabase/migrations/20261201010000_checkins_text_not_blank.sql)
   stops check-ins that are only blank lines from being saved.
3. [`20261202000000_music.sql`](../supabase/migrations/20261202000000_music.sql)
   adds the music settings (on/off and your playlist). Your Spotify login
   itself is never stored here — it stays encrypted on your PC.

If a file says `relation "checkins" already exists` or
`column "music_enabled" … already exists`, it was already run: skip it and
go on to the next.

## 2. Create your Todi login

Supabase dashboard → **Authentication** → **Users** → **Add user** →
**Create new user**. Enter your email and a password, and tick
**Auto Confirm User**. This is the login the Todi app asks for.

## 3. Download the installer

1. Sign in to GitHub, open the repository's **Actions** tab →
   **Desktop (Windows)**.
2. Open the latest green run (a new one is built on every push to `master`
   or a `claude/...` branch) and, under **Artifacts**, download
   **Todi-Setup** (a zip). Unzip it to get `Todi-Setup-0.1.0.exe`.
   GitHub keeps each run's download for 90 days; push again for a fresh one.

## 4. Install

Double-click `Todi-Setup-0.1.0.exe`. The installer isn't code-signed yet, so
Windows SmartScreen may say "Windows protected your PC": click
**More info** → **Run anyway**.

Todi installs for your user only, puts a **Todi** shortcut on your desktop
and in the Start menu, and opens. Sign in with the login from step 2.

## 5. Music with Spotify (optional, needs Spotify Premium)

1. Go to **developer.spotify.com/dashboard**, sign in with your Spotify
   account and click **Create app**:
   - **App name:** Todi
   - **Description:** Personal check-in music
   - **Redirect URI:** `http://127.0.0.1:43821/callback` (click **Add**)
   - **Which API/SDKs:** tick **Web API**
   - Accept the terms and **Save**.
2. Open the app's **Settings** → **Basic Information** and copy the
   **Client ID** (32 letters and numbers). Send it to Claude — **not** the
   Client secret; Todi doesn't use it. Claude adds it to Todi and a new
   installer is built.
3. Install that new build, open Todi → **Music** → **Connect Spotify**, and
   approve in your browser. Todi picks a binaural-beats focus playlist; paste
   any Spotify playlist link under **Music** to use your own instead.

## What to expect

- A round green **Todi icon in the system tray** (bottom-right, near the
  clock; it may be under the **^** arrow). Right-click it for the menu.
- A **check-in window** when you sign in to Windows, unlock, or wake the PC
  (not again if you saved one in the last 30 minutes), and every 3 hours
  while you're at the computer. It waits if you're away or something is
  full screen.
- With Spotify connected, each check-in starts your playlist on this PC
  (opening Spotify if it's closed) and shows **♪ playlist · Stop**. If music
  can't start you'll see "Music couldn't start" and the check-in works as
  normal. Todi never changes your volume.
- Closing Todi's main window keeps it running in the tray. **Quit Todi** in
  the tray menu stops it.

## Test checklist

- [ ] The desktop shortcut opens Todi; clicking it again brings the same
      window forward (no second copy).
- [ ] **Check in now** → write something → **Save** → it appears under
      "Recent check-ins".
- [ ] Lock the PC (Windows key + L) and unlock: a check-in opens.
- [ ] Save it, lock and unlock again within 30 minutes: no new check-in.
- [ ] **Snooze 30 min** closes it; it comes back about 30 minutes later.
- [ ] Tray → **Pause for 1 hour**: no check-ins; **Resume Todi** turns them
      back on.
- [ ] Change "Check in every" to 60 and see "Saved."
- [ ] Turn Wi-Fi off, write a check-in and Save: the message says it
      couldn't save and **your text is still there**. Turn Wi-Fi on and Save.
- [ ] Tray → **Sign out**: the sign-in window appears; sign back in.
- [ ] Restart the PC: Todi starts by itself and opens a check-in after you
      sign in.

Music (after step 5):

- [ ] **Check in now**: your playlist starts in Spotify and the check-in shows
      **♪ playlist name** with **Stop**.
- [ ] **Stop** pauses the music.
- [ ] Quit Spotify, then **Check in now**: Spotify opens and plays within
      about 15 seconds.
- [ ] Untick **Play music when a check-in opens**: check-ins are silent.
- [ ] Paste a Spotify playlist link and click **Use playlist**: the next
      check-in plays it. An album link says it isn't a playlist link.

If anything doesn't behave like this, tell Claude what happened.
