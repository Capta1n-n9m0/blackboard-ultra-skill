# blackboard-ultra

A [Claude Code](https://claude.com/claude-code) skill that runs a Blackboard
Ultra course for you: content, tests and question banks, announcements,
gradebook, release conditions, badges and calendar. It works from **your
own logged-in Chrome tab**. You ask Claude in plain words ("make a hidden
knowledge check from `kc/03.md`", "post the HW2 grades with feedback, don't
release yet"). Claude loads a small helper into the tab and calls
Blackboard's REST API as you, then reads every write back.

It was built and tested on ADA University's Blackboard
(`ada.blackboard.com`) in Fall 2026, and it comes with an ADA template.
Most of it is plain Blackboard Learn Ultra and should work on other
instances (see [Other institutions](#other-institutions)).

## Why from the tab

An instructor cannot register a Blackboard REST application: only the
institution's Learn administrator can. Without one, the only credential is
the session in your browser. That session also reaches Blackboard's
internal API, which is the only way to make tests, learning modules and
badges. So the skill runs JavaScript in your tab, through the
[chrome-agent-bridge](https://github.com/Capta1n-n9m0/chrome-agent-bridge)
extension.

- **No password is stored, typed or asked for.** If the session has
  expired, Claude stops and asks you to log in.
- **Tokens stay in the tab.** The XSRF and badge tokens are never written
  to a file, a log or the conversation.
- **Nothing goes out without you.** Content is created hidden,
  announcements and badges as drafts. Claude shows you what students would
  see and waits for your yes.
- **Student data stays out of git.** Before anything destructive, grades
  and attempts are exported to a git-ignored folder in the course repo.

## What it can do

| Area | Examples |
|---|---|
| Content | folders, learning modules, documents, links, file uploads, downloading course files |
| Tests and assignments | knowledge checks, timed or access-coded quizzes, practice tests, offline assignments, every settings field, feedback release |
| Questions | multiple choice, true/false, essay, fill-in-the-blank, pools; question banks from Markdown through QTI 2.1 (`make_qti.py`), checked after import |
| Announcements | Markdown to Blackboard HTML (`make_announcement.py`), draft first, pictures included |
| Gradebook | columns, categories, grades and feedback with a marked file attached, correcting posted grades, exporting student activity |
| Release conditions | show on a date, open after a score, specific members |
| Badges | Achievements: create, edit, publish |
| Other | calendar events, discussions, journals, goals, Student Preview checks |

`references/` explains each area: the payloads, and the traps found on live
courses, each one dated.

## What you need

- **Claude Code**: the CLI, or the desktop or VS Code app.
- **Google Chrome**, logged in to your Blackboard as an instructor.
- **[chrome-agent-bridge](https://github.com/Capta1n-n9m0/chrome-agent-bridge)**,
  the Chrome extension and MCP server through which Claude reaches the tab.
  Clone it to `~/Projects/chrome-agent-bridge` (the path the skill expects)
  and follow its quick start (`npm run setup`, then `npm run doctor`).
- **Python 3**: standard library only. **Node.js** is needed for the bridge.
- **Windows** is the tested platform. One helper script
  (`dismiss_leave_dialog.ps1`) is Windows-only.

## Install

```bash
git clone https://github.com/Capta1n-n9m0/blackboard-ultra-skill ~/.claude/skills/blackboard-ultra
```

Claude Code finds it as the user-level skill `blackboard-ultra`. Type
`/blackboard-ultra`, or just mention Blackboard in a request. Update with
`git -C ~/.claude/skills/blackboard-ultra pull`.

Then:

1. **Fill in your part of the ADA template.** `references/ada-instance.md`
   has blanks for your user id and your courses. Open a course in Chrome and
   ask Claude to run `bb.discover()` and fill them in.
2. **Set up each course repo.** Keep each course in its own folder (a git
   repo is best). It holds `blackboard/STATE.md`, which records every id the
   skill has made in that course, plus question files, announcements and
   exports. `references/course-repo.md` lists the files to create, including
   the `.claude/settings.json` permissions that let Claude work without a
   prompt on every call.

## How it fits together

```
SKILL.md                    what Claude reads first: boot sequence, standing rules, map of references
references/                 one file per kind of job; findings dated and verified on live courses
  ada-instance.md           the ADA template: shared instance constants, blanks for you
scripts/bb.js               the helper loaded into the tab (window.bb)
scripts/make_qti.py         question file (.md) -> QTI 2.1 bank package + .expect.json for checking
scripts/make_announcement.py  announcement .md -> Blackboard HTML
scripts/serve_local.py      localhost file server, used only for helpers that read local files
scripts/dismiss_leave_dialog.ps1  clears Chrome's invisible "Leave site?" prompt (Windows)
```

The skill holds what is the same for every course. Everything specific to
one course lives in that course's repo.

## Other institutions

`bb.js` takes the site from the tab's origin, so other `*.blackboard.com`
Ultra instances should mostly work. Replace the instance rows in
`references/ada-instance.md`, and set `window.BB_TENANT` to your badge
tenant if you use badges. The forms and internal API change between Learn
releases (ADA ran 4000.21). When something has moved, the references say how
to check and record it. Reports from other instances are welcome.

## Caveats

- Much of this uses Blackboard's **internal, undocumented API**. Anthology
  can change it with any release. Every finding is dated, so you can tell
  how old it is.
- The skill acts with **your** permissions in **your** session. Check your
  institution's IT and acceptable-use rules before you use it. It comes
  with no warranty: read back what matters and use Student Preview.
- It is not affiliated with or endorsed by Anthology or ADA University.

## Contributing

Found a trap or a new payload shape? Write it into the matching reference
file with the date, and send a pull request. Remove anything that
identifies a person or a course first: student names, user ids, course and
content ids, access codes, local paths. Use `_NNNNN_1` placeholders
instead.

## License

[Mozilla Public License 2.0](LICENSE). You may use the skill, change it and
build it into other work, including closed work. Changes you distribute to
*these files* (the helper, the scripts, the reference notes) must stay
under MPL-2.0 and be available in source form, so a trap someone finds
comes back to everyone.

Copyright (c) 2026 Abbas Aliyev.
