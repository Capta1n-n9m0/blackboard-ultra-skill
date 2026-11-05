# ADA's Blackboard: constants, and why this route

`https://ada.blackboard.com`, Learn 4000.21 (2026-09), Ultra course view.
No tokens or passwords belong in this file or anywhere in this repo.

This file is the **ADA template**. The instance rows hold for every ADA
instructor. The rows marked *yours* are blanks: fill them in your own clone
(they are read back by `bb.discover()`), and keep your filled-in copy out of
any public fork. At another institution, replace the instance rows too:
`bb.js` takes the site from the tab's origin, and the badge tenant from
`window.BB_TENANT` when it is set.

## Instance (shared by every ADA instructor)

| Thing | Value | Notes |
|---|---|---|
| Site | `https://ada.blackboard.com` | `bb.B` takes the tab's origin |
| Badge-service tenant | `61c11f31-399c-4e95-8750-68d22d6c6a44` | `bb.badge.TENANT` (the default in `bb.js`); override with `window.BB_TENANT` |
| Badge-service base | `/foundations/eu.prod/prod/lms-achievements/api/v1` | same origin |
| Term Fall 2026 | `_296_1` | 2026-09-05T20:00Z → 2026-12-18T19:59Z; a new term has a new id (`GET /learn/api/public/v1/terms`) |
| Time zone | Baku, UTC+4, no daylight saving | 16:00 class = `12:00:00Z`; "end of day" due dates are `19:59:59.999Z` |

## You (*yours*)

| Thing | Value | Notes |
|---|---|---|
| The instructor | user id `_NNNNN_1`, userName `<your username>` | `bb.discover()` → `bb.ME` |

## Your courses (*yours*)

| Course | Course id | Other ids | Repo (state in `blackboard/STATE.md`) |
|---|---|---|---|
| `<CODE Title>` | `_NNNNN_1` | courseId `<NNNNN.YYYYTT>`; `foundationsId` `<uuid>`; ROOT `_NNNNNNN_1`; INTERACTIVE `_NNNNNNN_1` | `<path to the course repo>` |

All of these come from `bb.discover()` on the course. Gradebook category and
grading-schema ids differ per course; `bb.discover()` reads them too. Add a
course here when a new one starts; everything else about it goes in its own
repo.

## Why not Composio or a registered REST app

Composio's Blackboard toolkit wraps the same public API but has no managed
login: it wants a Client ID and Secret from an application registered at
developer.anthology.com, and that application is inert until ADA's Learn
administrator adds it under System Admin → Integrations → REST API
Integrations. Instructors cannot do that step. (The Composio MCP server may
still be registered at user scope, `claude mcp list`, unused.) A
stand-alone MCP server has the same problem: the only credential there is
lives in the logged-in tab (session cookie plus an XSRF header the page
itself computes), and the internal API that makes tests, modules and
badges is reachable only that way. Hence: JavaScript in the instructor's
tab, packaged as this skill. Decided 2026-09-07, confirmed 2026-09-17.

## Instance quirks seen so far

- The Date/Time release form lost its Show/Hide choice by 2026-09-15
  (`release-rules.md`).
- The badge editor can render empty; the badge API works (`badges.md`).
- QTI export tasks end `COMPLETE_ERRORS` ("Failed to create Foundations
  archive") and the zip is still written (`qti.md`).
- Forms change between Learn releases. When a recorded label or control is
  gone, list the panel's controls, write down what is there now with the
  date, and update the reference.
