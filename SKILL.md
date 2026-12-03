---
name: blackboard-ultra
description: Administer a Blackboard Ultra course (ADA University, ada.blackboard.com) from the instructor's own logged-in Chrome tab - the bb.js helper over Blackboard's public and internal REST APIs, plus the recipes and traps found on the live courses. Use for anything on Blackboard - course content, folders, learning modules, files, documents, links; tests, knowledge checks, practice tests, assignments, questions, question banks and QTI import/export (make_qti.py); announcements (make_announcement.py); gradebook columns, grades and categories; release conditions and timed release; badges (Achievements); calendar events; discussions and journals; reading or exporting student attempts; Student Preview checks. Triggers on "Blackboard", "bb.js", "bb.", "knowledge check", "question bank", "QTI", "announcement", "gradebook", "badge", "release condition", "post to the course", "upload to the course".
---

# Blackboard Ultra from the instructor's tab

ADA's Blackboard (`https://ada.blackboard.com`, Learn 4000.x, Ultra course
view) is driven through its REST API **from the instructor's own logged-in
Chrome tab**: JavaScript run in that tab by the `chrome-agent-bridge` MCP's
`browser_evaluate`, authenticated by the tab's session cookie. There is no
registered REST application and no stored credential, and there cannot be
(`references/ada-instance.md` says why). Everything here was verified on
two live courses by creating each object, looking at it in the interface,
and reading it back.

This skill holds what is the same for every course: the helper, the
converters, the API notes. **What differs per course lives in the course's
repo**, in `blackboard/STATE.md` (every id made so far and its state),
beside the question files, announcements and exports.
`references/course-repo.md` lists what a course repo needs.

## Before anything

1. Read the course repo's `blackboard/STATE.md`. Ids come from there or from
   a read of the live course, never from memory or from an example in this
   skill (ids in the examples are placeholders or another course's).
2. Read the reference file for the job (map below). Most jobs have a trap
   that cost an hour once.

## Boot sequence

Read `references/chrome-agent-bridge.md` before live work. It is the current
tab-ownership, evaluate, file-transfer and harness-setup contract, verified
against the bridge's Steps 1-14 on 2026-10-30. Older course briefs may still
show the old local-server boot or evaluate workarounds; follow this route.

1. Check `browser_status`: daemon and extension must be connected, with the
   required safety capabilities available. Use the bridge checkout's
   documented setup/doctor if needed; an MCP entry alone is not a connection.
2. From the course repository root, run the read-only boot recipe:

   ```bash
   npm --prefix ~/Projects/chrome-agent-bridge run recipe -- recipes/blackboard/boot-bb.ts <courseId|course URL|course key> --keep-open
   ```

   In PowerShell resolve the prefix with `Join-Path $env:USERPROFILE
   'Projects/chrome-agent-bridge'`; Bash's tilde spelling is specific to
   Claude's Bash permission rules. (The checkout was renamed from an older
   folder name by 2026-11-13.) The recipe opens its own background tab,
   verifies the origin/course, loads this skill's bb.js and checks VERSION.
   A login redirect is a refusal: ask the user to log in, never type credentials.
3. After the recipe exits, claim its printed `T<n>` with
   `browser_select_tab`. It releases the lease on exit while `--keep-open`
   leaves the tab open. Use explicit `tab` handles for subsequent calls.
4. Run `await bb.discover()` once per helper load and compare the course
   facts with `STATE.md`. Before a write, obtain the XSRF token inside the
   tab: use `Boolean(await bb.token())` as a readiness result, never output
   the token itself. If false, click an in-course tab and check again.

### Local-file helpers only

Recipe boot does not start a local file server. Ordinary API work, bridge
downloads/uploads and evaluate `saveTo` exports do not need it. Helpers
such as `bb.localJson`, `bb.uploadFromLocal`, local-path QTI imports and
`bb.saveLocal` still do. When using them, start from the course repo root:

```bash
python ~/.claude/skills/blackboard-ultra/scripts/serve_local.py 8765 .
```

Use the available harness's background-process facility. In PowerShell,
resolve the script under `$env:USERPROFILE`; if using `Start-Process`, use
`-WindowStyle Hidden`. In Claude's Bash keep the spelling above for its
permission rules. `/_skill/` serves this skill's scripts, while normal paths
are relative to the course repository.

**Port 8765 busy.** VS Code (a `Code.exe` utility process, likely a port
forward) has held 8765: `serve_local.py` then fails with WinError 10013 and
`bb.localJson` with "Failed to fetch" / `net::ERR_FAILED`. Find the owner
(`Get-NetTCPConnection -LocalPort 8765`), and if it is not your own server,
run on another port (`serve_local.py 8766 .`) and point the helper at it
with `window.BB_LOCAL='http://127.0.0.1:8766'`. bb.js reads `BB_LOCAL` only
while it loads, and a second load returns early when `window.bb` exists, so
on a tab that already has the helper run `delete window.bb` first, then load
bb.js again (the XSRF hook stays installed). Stop the extra server after.
(2026-11-09.)

Chrome can ask whether ada.blackboard.com may access other apps/services
on this device (Local Network Access). The user grants that site permission;
until then a localhost fetch can hang. Do not repeatedly retry the fetch.
Prefer recipe boot over loading bb.js through a localhost fetch. Reload and
boot again when the helper changes or the course tab navigates.

## Standing rules

- **Hidden or draft first; visible only on the user's word.** Content is
  created hidden, announcements as drafts, badges as drafts. Publishing a
  badge cannot be undone; an announcement e-mails nobody but is seen at
  once. Show the user what will go out, wait for yes.
- **Export before anything destructive.** Before deleting or rebuilding a
  test, a column, or a bank a test draws from, save the student activity
  (grades, attempts, each attempt's answers, roster) to
  `blackboard/exports/<date>-<what>/` using evaluate `saveTo` or the local
  server's `bb.saveLocal` (`references/gradebook-and-calendar.md`). That folder is git-ignored:
  personal data never goes into git. Prefer a repair that keeps the item;
  a test with attempts refuses new questions but accepts `bb.editQuestion`.
- **Read back after every write**, and compare with what was sent. A
  settings panel that reads right is not the test: **Student Preview is**,
  for anything students see (a hidden gradebook column once hid every
  result for three days while all settings read correctly).
- **Never retry a write because the reply was `undefined` or timed out.**
  A timeout or interrupted reply does not establish that the write
  failed. Read the state first.
- **Tokens stay in the tab.** Never write the XSRF or badge token to a
  file, a log or the conversation, and never write inline token code in
  `browser_evaluate`: go through `bb.badge.*`. Each harness has its own
  permission configuration; Claude's
  `.claude/settings.json` classifier descriptions are not Codex settings.
- **Student-facing text follows the course repo's writing rules** (its
  `AGENTS.md`, or `CLAUDE.md` on older course clones), not this skill's tone.
- **Record what you made**: every new id into the course's
  `blackboard/STATE.md`, the phase into its `LOG.md`.

## Traps of the route

- **Absolute URLs only.** The Ultra page has a `<base href>` on a CDN, so
  `fetch('/learn/api/...')` fails with `TypeError: Failed to fetch`.
  `bb.get/post/patch/put/del(path)` prefix the site origin for you.
- **Writes need `X-Blackboard-XSRF`**; without it every non-GET is `403
  This request is not associated with a valid session`. The token is in no
  readable cookie or storage: `bb.js` hooks
  `XMLHttpRequest.prototype.setRequestHeader` and copies it from the app's
  own next request, which `bb.token()` provokes by clicking a nav link.
  On a course page the base-navigation links (Activity, Courses) are
  absent, so it clicks an in-course tab (Announcements, Gradebook,
  Discussions, Calendar, Messages): that fires an XHR without reloading
  the app, so `bb` survives (2026-09-12).
  The hook lives in `window`: a reloaded or navigated tab needs the helper
  loaded again.
- **Use the current evaluate contract.** Last-expression values, top-level
  await and return are supported. Pass structured input through `args`;
  save bulk results with `saveTo` instead of paging evaluate output.
  Default page timeout: 10 s; maximum `timeoutMs`: 60 s. For an ambiguous
  write, read back before any retry. See `references/chrome-agent-bridge.md`.
- **The course id from the URL can miss**: the recipe verifies the page and
  sets `window.BB_COURSE` before loading the helper.
- **Two owned tabs.** Keep the API tab loaded with bb.js and use a second
  owned tab for interface verification. Target their explicit handles;
  `browser_select_tab` changes the MCP cursor, while explicit `tab` does
  not. A `TAB_HELD` refusal is ownership, not a reason to navigate another
  actor's tab. Navigation/reload loses the helper and needs another boot.
- **Unsaved editors block navigation** with "Close Without Saving?", and
  Chrome's own invisible "Leave site?" prompt blocks every tool call. Close
  a panel with its **Close** button before navigating; if the prompt is
  already up (`browser_navigate` times out at 30 s), clear it with
  `scripts/dismiss_leave_dialog.ps1 -Press Leave`, which reaches it through
  Windows UI Automation (`references/driving-the-interface.md`).

## `bb.js` at a glance

`bb.C` course id · `bb.P` public v1 course path · `bb.P2` public v2 ·
`bb.I` internal v1 · `bb.VERSION`. Every call resolves to
`{status, ok, json, text}`.

| Group | Calls |
|---|---|
| Raw | `get post patch put del` (path, body) · `all(path)` follows paging |
| Set-up | `discover()` · `token()` · `state()` whole-course overview |
| Content | `folder` · `document` + `setBody` · `module` · `link` · `fileItem` · `uploadFromLocal(path, title, parent, opts)` · `files(parent)` lists file items with download URLs |
| Local files (serve_local.py required) | `localText/localJson/localBlob(path)` · `saveLocal(path, data)` (only under `blackboard/exports/`) |
| Announcements | `announce(title, html)` draft · `publishAnnouncement(id, title, html)` |
| Gradebook | `column` · `grade` · `gradeRecord` · `gradeFeedback` (feedback + attachment) · `uploadTemp` · `clearGrade` · `deleteColumn` |
| Calendar | `event` · `events(list)` · `calendar(since, until)` |
| Tests | `test` / `assignment` (title, opts) · `assessmentIds(r)` · `releaseResultsOnSubmit(contentId)` |
| Questions | `question(assessment, q, column)` with `mc tf essay text fib pool` builders · `questions(id)` · `editQuestion` · `copyQuestions(bank, test, column, {replace})` |
| Banks, QTI | `bank` · `banks()` · `importQtiFromLocal(path)` · `verifyBank(id, expectPath)` · `exportQti(id)` · `task(id)` |
| Other items | `discussion` · `journal` · `goals()` · `align(contentId, goalIds)` |
| Badges | `badge.list counts create patch publish remove` |
| Beside bb.js | `scripts/export_test.js` (one test's full results: evaluate + saveTo, no helper needed) · `scripts/essay_text.py` (essay HTML -> the student's lines; per-student answer files) |

Read the function's comment in `scripts/bb.js` before first use; most
carry the trap that shaped them.

## Which reference for which job

| Job | Read |
|---|---|
| Current bridge setup, Codex/Claude permissions, tab ownership, evaluate args/saveTo, uploads/downloads and refusals | `references/chrome-agent-bridge.md` |
| Folders, modules, documents, links, files, journals, goals; **downloading course files to disk** (`bb.files` + the bridge's `browser_download`, works from a student account); **discussions** - making one, posting and reading messages, anonymous posts and what they cost; what each API can and cannot make; body markup (BbML); interface URLs | `references/api-objects.md` |
| Tests, knowledge checks, practice tests, assignments: creating, every settings field, feedback release, questions by type, pools, copying and repairing questions, the text students see | `references/assessments.md` |
| Question files, `make_qti.py`, QTI import/export, `verifyBank`, the fill-in-blank rules | `references/qti.md` |
| Announcements: md file, `make_announcement.py`, draft, the user's look, publish | `references/announcements.md` |
| Gradebook columns, categories, grades, hidden columns, **feedback with a file attached** (a marked paper back to each student), **correcting grades already posted**, exporting student activity, **pulling a test's results with readable essay and code answers**; calendar limits | `references/gradebook-and-calendar.md` |
| Release conditions: show on a date, open after a score; scripting the form | `references/release-rules.md` |
| Badges (Achievements): the token route, the runbook, the form | `references/badges.md` |
| Anything only the interface can do: clicking, typing, selects, dialogs, file pickers | `references/driving-the-interface.md` |
| Instance constants (tenant, term, user and course ids), why no REST app or Composio | `references/ada-instance.md` |
| Setting up or checking a course repo: STATE.md, permissions, CLAUDE.md lines | `references/course-repo.md` |

## Keeping this skill current

This folder is a clone of `Capta1n-n9m0/blackboard-ultra-skill` and the
only copy of the helper and the notes on this machine; course repos hold no
copy. When a session finds something new about Blackboard (a payload shape,
a trap, a changed form), write it into the matching reference file with its
date, bump `VERSION` in `bb.js` if the helper changed, run
`node --check scripts/bb.js`, commit here, and say so in the course's
`LOG.md`. Course-specific facts (ids, dates, what was posted) go to the
course repo, not here.

Before proposing a finding upstream (a pull request), take out everything
that names a person or a course: student names, user ids and usernames,
course, content and column ids, access codes, local paths. Write
`_NNNNN_1`-style placeholders instead. Personal data never goes into git.
