# dsh-approval-reminder

[Русский](README.md) | **English** | [中文](README.zh.md)

[![check](https://github.com/alexey-marochkin/dsh-approval-reminder/actions/workflows/check.yml/badge.svg)](https://github.com/alexey-marochkin/dsh-approval-reminder/actions/workflows/check.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](package.json)

When a DeepSeek Harness chat needs an answer or approval, the plugin uses only the optional chime if you are already in that chat. If you are in another chat or the DSH window loses focus, the plugin requests a **Windows desktop notification** so you can open the chat that needs you. The same rule applies when a turn ends, if task-finished reminders are enabled.

On Windows the client can be **DSH Desktop (Electron)** or **DSH Web in Microsoft Edge**. Windows treats these as different notification senders.
The plugin is plain JavaScript — **no runtime dependencies, no build step** — and the Host half is an empty shell entry.

| Where you are when the event occurs | What to expect |
| --- | --- |
| The chat where the event occurred is selected, the tab is visible and the window has focus | No desktop notification. Only the **In-page reminder chime**, if enabled (on by default). |
| Another DSH chat is selected in the same window | A desktop notification, even though DSH still has focus. |
| The DSH tab is in the background or the window is minimized or unfocused | A desktop notification, regardless of which chat is selected. |

If you leave a question or approval unanswered and switch chats, the plugin sends its desktop notification **once**. You still make the decision: clicking opens the chat but does not answer the question or approve the command.

---

## Contents

- [What it does](#what-it-does)
- [Requirements](#requirements)
- [Install](#install)
- [First-time permission](#first-time-permission)
- [Using it and testing the channel](#using-it-and-testing-the-channel)
- [Notification log](#notification-log)
- [Troubleshooting: no notification in fullscreen](#troubleshooting-no-notification-in-fullscreen)
- [How it works](#how-it-works)
- [Security and privacy](#security-and-privacy)
- [Repository layout](#repository-layout)
- [Development](#development)
- [Verification status](#verification-status)
- [Known limitations](#known-limitations)
- [Uninstall](#uninstall)
- [Market listing](#market-listing)
- [Version and changelog](#version-and-changelog)
- [License](#license)

## What it does

When a command needs higher privileges, DSH raises an approval request (for example an escalation after the sandbox denied a write) and the Host shows an approval panel above the composer.

Another wait is just as common: the agent calls `ask_user_question` and puts a handful of options in front of you (the `plan-review` plan card is the same kind of request). Until you choose, it stays parked.

The question or approval panel is visible only in the chat where the request was made. If you are reading another DSH chat, the desktop notification tells you where to respond: it includes the question or the reason for approval and the chat name.

One approval notification carries:

| Part | Content |
| --- | --- |
| Title | `Approval needed` |
| Body | The reason supplied by the requester (or “Tool `pwsh` requests privileged execution”) + a newline + the Session name |
| Click | Requests the originating chat and window focus, then closes the notification |
| Lifetime | Closed as soon as the request is answered, cancelled or withdrawn; a newer request in the same Session replaces the older notification |

One question notification carries (**exactly the same rules as the approval one**, only the copy and the `tag` differ):

| Part | Content |
| --- | --- |
| Title | `A choice is needed` |
| Body | The first question of the request + a newline + the Session name (a fixed line when the request carries no readable question text) |
| Trigger | `pendingInteraction.kind === 'question'` or `'plan-review'`; the read-only “review” card of an already answered question is skipped |
| Click | Requests the originating chat and window focus, then closes the notification |
| Lifetime | Closed as soon as the question is answered or cancelled; a newer request in the same Session replaces the older notification |

The task-finished notification (**on by default, can be switched off in Settings**):

| Part | Content |
| --- | --- |
| Title | `Task finished` |
| Body | The Session name |
| Trigger | That Session goes from running to idle (a turn ended); subagent Sessions are skipped |
| Lifetime | Transient (not pinned), so the system may dismiss it |

**Task-finished notifications** controls both channels: turn it off and the end of a turn triggers neither a desktop notification nor a chime. Questions and approvals are unaffected.

What it does **not** do: it does not change outcomes, does not touch sandbox policy, does not answer for you, and does not collect anything.

## Requirements

1. Open Windows **Settings → System → Notifications**. For DSH Desktop, check that banners are enabled for **DeepSeek Harness**; for DSH Web in Edge, check **Microsoft Edge** instead. Do Not Disturb may hide banners even when notifications are allowed.
2. Keep the DSH Desktop window or DSH Web tab open. Minimizing is fine, but closing it stops reminders (no Service Worker or Push).
3. Check notification permission in DSH **Settings → Notifications**. For the Web version, Edge site permission is separate from the Windows setting (see [First-time permission](#first-time-permission)).

## Install

In **Settings → Plugins**, install `github:alexey-marochkin/dsh-approval-reminder` in the client where you want reminders. The npm package with the same name is the upstream plugin, not this fork.

To install from the CLI, choose one command for your profile:

```powershell
# DSH Desktop
dsh plugin --profile desktop add alexey-marochkin/dsh-approval-reminder

# DSH Web in Edge
dsh plugin --profile web add alexey-marochkin/dsh-approval-reminder
```

Version 0.9.1 adds **Notification log** below the notification and sound settings. If it does not appear, check the selected profile and reload the DSH window or Edge tab.

## First-time permission

Browsers only grant notification permission on a **user gesture**, so there are two paths — either one is enough:

- on the **first click or key press** after the page loads, the plugin asks once (at most once per page load);
- or open **Settings → Notifications → Approval desktop notifications** and press **Enable**.

Once granted, that row reads **Enabled** and gains a **Send a test notification** button. That same gesture also unlocks the chime's audio context (browsers only allow audio after a user gesture; without it the notification keeps the system sound).

**DSH Web in Edge only:** if the site is blocked, open site permissions from the icon beside the address bar, allow notifications and reload the tab. **DSH Desktop** has no Edge address bar: check permission in DSH settings and the **DeepSeek Harness** sender in Windows.

## Using it and testing the channel

**Check the Windows channel.** In **Settings → Notifications → Approval desktop notifications**, press **Send a test notification**. The test banner confirms that the site can display notifications. It is not tied to a chat and does not test chat switching.

**Check with two chats:**

1. In chat **A**, ask the agent to offer a choice using `ask_user_question`. Keep A selected and the window focused: the question appears in the chat, with no desktop banner. If **In-page reminder chime** is on, you should hear two short tones.
2. Without answering, open chat **B** in the same DSH window. You should get one desktop notification titled “A choice is needed” with A’s name. Switching to another window instead of changing chats should give the same result.
3. If you see a banner, click it and check whether **A** is selected with the question still waiting. If another application stays in front, use **Alt+Tab** to return to DSH: the plugin requests window focus, but Windows does not have to grant it. An approval request follows the same steps, with the title “Approval needed”.

In **Settings → Notifications**:

- **Task-finished notifications** (on by default): to test, send a message in A and open B before the turn ends. Expect “Task finished” when A goes idle. Unlike a pending question or approval, a completed turn is not announced retroactively when you switch chats.
- **Global reminder chime** (off by default): when a desktop notification is sent, two short tones replace its usual sound if audio is available. Turning the chime off does not disable the banner.
- **In-page reminder chime** (on by default): controls only the chime in the chat where the event occurred, while the tab is visible and the window has focus. No notification permission is needed. Press **Play the chime** to unlock audio and check that you can hear it.
- **Too noisy?** Each `sessionId + request key` gets at most one desktop notification, even if you switch back and forth between chats. A chime in the active chat does not prevent a desktop notification later if the request is still pending.

## Notification log

1. Open **Settings → Notifications → Notification log** and press **Start recording**. Leave a question unanswered and switch to another chat or another application.
2. Return to the log in the same DSH window (the same tab in Edge). Look for **Question**, not **Test**. **Open chat: chime, no banner** means the plugin did not request a banner; **Background chat: Windows notification requested** means it selected the desktop channel.
3. **System notification created** means only that `new Notification(...)` returned an object. **Browser reported it was shown** means the platform sent a separate `show` event. Neither entry proves that a banner was visible on screen. If you saw the banner, click it and check whether it opens the chat with the question.
4. Use **Copy log** if you need to share the result. Entries contain only local time, event type and channel or delivery stage — no chat names, question text or approval reasons. **Stop and clear this log** stops recording and removes the log from this window or tab.

## Troubleshooting: no notification in fullscreen

While the browser is fullscreen (F11, web-fullscreen video, a presentation), a missing notification usually means the reminder was raised but something outside the plugin swallowed it. Check these in order:

![Windows 11 Settings → System → Notifications (Chinese UI): “Automatically turn on Do Not Disturb” lives on this page and is expanded in step 1](docs/images/windows11-notification-settings.png)

1. **Windows' automatic Do Not Disturb**: Windows 11 turns DND on by default “when using an app in full-screen mode”, and DND silently drops every notification (not just web ones). Open **Settings → System → Notifications → Automatically turn on Do Not Disturb** and clear **“When using an app in full-screen mode”**; clear “When duplicating my display”, “When playing a game” and “For the first hour after Windows updates” too if you want them out of the way.
2. **DND / Focus assist turned on manually**: check the notification centre (the moon / bell icon in the taskbar) and switch it off.
3. **Turn on Global reminder chime** (off by default) in DSH → **Settings → Notifications**. When audio is available, the desktop notification is silent and you can hear the plugin's two short tones even if Windows suppresses the banner. Press **Play the chime** to check the sound.

If you heard only sound, use the [notification log](#notification-log) to find out whether the plugin requested a desktop notification. **Play the chime** tests sound separately and should not produce a banner.

## How it works

| Concern | Approach |
| --- | --- |
| Where the state comes from | Subscribe to the client's `uiSession.sessionStatus` (a plain `getSnapshot` / `subscribe` observable): approvals are `pendingInteraction.kind === 'approval'`, questions are `'question'` / `'plan-review'` (a `review` card that only replays history is skipped), completions are the `running` `true → false` transition |
| When to announce | For each event, check three conditions: its chat is selected, the tab is visible and the window has focus. Only when all three hold is the desktop notification suppressed. Pending requests are checked again when the chat, focus or visibility changes. A desktop notification is not sent twice, and returning to its chat does not replay the chime. |
| Notification tags | Questions, approvals and completions use short tags, stable for each combination of type and chat. A new notification of the same type for the same chat can replace an old one without including a long chat ID in the system tag. The click handler uses the full chat ID, not the tag. |
| Questions and approvals | Notifications use `requireInteraction: true` while the request is pending. |
| Completions | No `requireInteraction`: Windows may dismiss the notification. Subagent turns are skipped. |
| Global reminder chime | Off by default (`localStorage`: `dsh-approval-reminder:chime`). When enabled and audio is available, the desktop notification is created with `silent`, and the plugin plays two short tones instead of the notification sound. |
| In-page chime | Events in the selected chat use the existing Web Audio chime while the tab is visible and the window has focus. The `dsh-approval-reminder:in-page-chime` switch in `localStorage` is on by default. It needs an unlocked `AudioContext`, not notification permission. |
| Click | `uiWorkspace.openSession(sessionId)` + `window.focus()` + `close()` |
| Failure handling | If the constructor throws or the platform sends an `error` event, the log records **Notification error** when recording is enabled. |
| Cleanup | Subscriptions, gesture and visibility listeners, the settings page, and open notifications are all released with the plugin |
| Host half | An empty shell (`index.js` is just `apply() {}`): no Service, no Tool, no Config, no session events |

**Why not listen to `approval/request` / `user-questions/request`?** On the client those waterfalls are forwarded to every listener; any listener that returns a result (or wraps `next()`) can claim or block the Host panel, and registration order is not under our control. Reading the pending-interaction snapshot is read-only and cannot change an outcome.

**Why no banner in the chat with the request?** The question or approval card is already visible above the composer. A desktop notification is useful when that card is off screen, for example when you are in another DSH chat or another app.

## Security and privacy

- Reads the browser's existing Session status snapshot: the approval reason text and the question text (only for the notification body) — **no message content, no command text**.
- **No network requests at all**; the notification is rendered by the local browser.
- **Never part of the decision and never answers for you**: no `approval/request` or `user-questions/request` listener, no policy, option or outcome changes.
- Zero runtime dependencies: the only `require` is the `react` the Host already provides; no `@deepseek-ai/dsh-client-*` package is imported.
- Styling uses public theme tokens (`--dsw-alias-*`) only.

## Repository layout

| Path | Purpose |
| --- | --- |
| `client.js` | Client code for notifications, chimes, settings and the notification log (`// @ts-check`) |
| `index.js` | Host-half shell (makes the package an installable Loader entry) |
| `cordis.patch.yml` | The bundle's Loader patch: inserts the `approval-reminder` row |
| `locale/en.json`, `locale/zh.json`, `locale/ru.json` | Plugin card title and description |
| `icon.svg` | Plugin card icon |
| `types/globals.d.ts` | Declarations for the loader's `require('react')` and `window.__ModuleLoader__` |
| `types/dsh-client.d.ts` | Minimal local declarations of the DSH client contract (status snapshot, pending interaction, locale, slots) |
| `jsconfig.json` | Type-check configuration (`checkJs` + `strict`) |
| `scripts/check.mjs` | Dependency-free static checks (39 of them) |
| `scripts/notifications.test.mjs` | Tests for reminders across chat, focus and preference changes |
| `.github/workflows/check.yml` | CI: `npm ci` → `npm test` |

## Development

No runtime dependencies and no build: `client.js` is the artifact the browser loads, `index.js` is the ES module the Host loads. Only two devDependencies (`typescript`, `@types/react`) exist, both for type checking.

```powershell
npm install              # dev dependencies only
npm run typecheck        # tsc -p jsconfig.json
npm test                 # type check, static checks and notification behaviour tests
```

`client.js` starts with `// @ts-check`; together with `jsconfig.json` (`checkJs`, `strict`) and `types/*.d.ts`, both `window.__ModuleLoader__` and `require('react')` are genuinely typed, and the DSH client contract is described by minimal local declarations. Editors such as VS Code therefore give completions and errors out of the box — **without importing any Harness client package**.

The static checks cover: manifest fields and `exports` targets, locale metadata, the patch row, the `// @ts-check` opt-in, local paths in the docs (only placeholder drive paths are allowed), and the syntax of both JS files (compiled through `node:vm`, never executed).

Project rules live in a local `AGENTS.md` (git-ignored, not published with the repository); read it before changing code: it lists the constraints that must not break, the fixed names, the release flow and the privacy rules.

## Verification status

Behaviour tests cover channel selection for visible and background chats, loss of focus, notification of a pending request when switching chats, deduplication, click navigation and the task-finished switch. They use stand-ins for browser notifications and audio output.

- **0.9.0, manual check in DSH Desktop.** The test button produced a visible banner. A real question from a background chat produced only sound: the user saw no banner and could not test click navigation.
- **0.9.1, tag length check.** On the test machine, the WinRT `Tag` setter rejected the previous 74-character system tag formed with a UUID and a local origin. It accepted the new tag (at most 41 characters with the same origin). This establishes tag acceptance only. [A similar issue in Electron](https://github.com/electron/electron/pull/54225).
- **0.9.1, manual check in DSH Desktop.** In the [two-chat scenario](#using-it-and-testing-the-channel), the user saw the real background question’s banner and clicked it to return to the question. With another application in focus, the banner also appeared and its click selected the right chat. DSH remained behind that application; `Alt+Tab` revealed the already selected question.

Not covered: headless / API Sessions, reminders after the page is closed, macOS / Linux desktop notifications, and multiple tabs open at the same time.

## Known limitations

- Browser Sessions only; headless / API Sessions produce no notifications.
- Chromium (Edge) on Windows does not support “allow / reject” actions on notifications, so a notification only reminds you — open the conversation to answer.
- Whether a notification is actually displayed depends on Windows notification settings and Focus assist; the plugin cannot override that.
- Edge or Windows may suppress the banner, for example during fullscreen video. **Global reminder chime** can provide an audible fallback if enabled and audio is available (see [Troubleshooting](#troubleshooting-no-notification-in-fullscreen)).
- The chime needs an audio context unlocked by a user gesture: if the page was never clicked or typed into after loading, no sound is produced (browser autoplay policy); the notification then keeps the system sound, and the in-page chime stays silent too (it sounds after the first click or key press).
- Turning off **In-page reminder chime** silences the selected chat while the tab is visible and the window has focus. A desktop banner does not replace the disabled chime in that chat; it is for events outside the visible chat and needs notification permission.
- The **In-page reminder chime** switch lives in browser `localStorage` under `dsh-approval-reminder:in-page-chime` (per origin): another port, another browser, or cleared site data falls back to the default (on).
- With several tabs open, each page notifies about the requests it received.
- After the tab is closed there are no reminders (no Service Worker / Push).
- Task-finished notifications key off the running → idle transition only; they do not distinguish a completed turn from an aborted or failed one, and subagent Sessions are skipped.
- The task-finished switch lives in browser `localStorage` (per origin): another port, another browser, or cleared site data falls back to the default (on).
- A question notification only carries the **first question** (one request may contain several); the remaining questions and the options are visible only after opening the conversation.
- Questions and approvals have no separate switches: their desktop notifications share the site's permission. **Enabled** under **Approval desktop notifications** describes that permission; it does not mean every event will produce a banner.
- Styling and copy follow the DSH version; if a contract changes, `npm run typecheck` reports it first.

## Uninstall

```powershell
dsh plugin --profile web remove dsh-approval-reminder
```

Or disable / remove it from **Settings → Plugins**. Uninstalling removes the notifications and the settings page and leaves no Session data behind.

## Market listing

The original plugin reaches dsh-market through the [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) curated list (the market repository itself does not take plugin entries). The entry file is:

```yaml
# data/plugins/In-clude__dsh-approval-reminder.yml
category: notify
```

Listing requirements: `package.json` declares `dsh.bundle`, the repository is at least one day old, it carries the `dsh-plugin` topic, and the description matches the code.

## Version and changelog

This guide describes version **0.9.1** of the fork (2026-12-01). See [CHANGELOG.md](CHANGELOG.md); the project follows semantic versioning — behaviour changes bump minor, documentation-only changes do not bump the version.

This repository is a fork of [In-clude/dsh-approval-reminder](https://github.com/In-clude/dsh-approval-reminder) with a Russian UI localization and Russian documentation (since 0.8.0).

## License

[MIT](LICENSE) © 2026 In-clude
