# What a course repo holds for Blackboard

The skill is the same for every course. A course repo holds only what is
the course's own:

```
blackboard/
  STATE.md            every id made on the live course, and its state (the table the skill tells you to read first)
  README.md           short: what is in this folder, pointer to this skill
  kc/ practice/ quiz/ question files (.md), their .qti.zip and .expect.json
  announcements/      NN-<title>.md sources; .ann.json is scratch
  exports/            student activity saved before destructive changes (GIT-IGNORED)
  *.md                course plans and student-facing texts for Blackboard items
```

No copy of `bb.js`, `serve_local.py`, `make_qti.py`, `make_announcement.py`
or the API notes: those live here.

## `blackboard/STATE.md`

One table, `Thing | ID | Notes`, newest rows at the bottom of their group:
course, ROOT, INTERACTIVE, categories and schemas (as `bb.discover()`
returned them), then every folder, module, file, test (content /
assessment / column), bank, pool, release rule (rule / criterion),
announcement, badge, calendar run, gradebook column and category. Notes
say what state it is in (**hidden**, **scheduled**, **draft**,
**published**) with absolute dates, and anything the next session must not
trip over. Update it in the same commit as the `LOG.md` entry.

## `.gitignore`

```
blackboard/announcements/.ann.json
# Student activity exported from Blackboard (personal data: never commit)
blackboard/exports/
```

## `.claude/settings.json` (tracked)

Without the `autoMode.allow` text the auto-mode permission classifier reads
the badge token handling as credential theft and refuses (2026-09-12).
The Bash rules match the command spelling SKILL.md prescribes (`~`,
forward slashes, Bash tool).

```json
{
  "permissions": {
    "allow": [
      "mcp__chrome-agent-bridge__browser_status",
      "mcp__chrome-agent-bridge__browser_list_tabs",
      "mcp__chrome-agent-bridge__browser_new_tab",
      "mcp__chrome-agent-bridge__browser_select_tab",
      "mcp__chrome-agent-bridge__browser_navigate",
      "mcp__chrome-agent-bridge__browser_evaluate",
      "mcp__chrome-agent-bridge__browser_snapshot",
      "mcp__chrome-agent-bridge__browser_screenshot",
      "mcp__chrome-agent-bridge__browser_click",
      "mcp__chrome-agent-bridge__browser_type",
      "mcp__chrome-agent-bridge__browser_press_key",
      "mcp__chrome-agent-bridge__browser_scroll",
      "mcp__chrome-agent-bridge__browser_hover",
      "mcp__chrome-agent-bridge__browser_wait_for",
      "mcp__chrome-agent-bridge__browser_network_requests",
      "mcp__chrome-agent-bridge__browser_network_clear",
      "Skill(blackboard-ultra)",
      "Bash(python ~/.claude/skills/blackboard-ultra/scripts/serve_local.py *)",
      "Bash(python ~/.claude/skills/blackboard-ultra/scripts/make_qti.py *)",
      "Bash(python ~/.claude/skills/blackboard-ultra/scripts/make_announcement.py *)"
    ]
  },
  "autoMode": {
    "allow": [
      "$defaults",
      "This repo administers a Blackboard Ultra course from the instructor's own logged-in Chrome tab through the chrome-agent-bridge tools, following the user's blackboard-ultra skill (~/.claude/skills/blackboard-ultra). scripts/bb.js in that skill is the helper: loading it into that tab with browser_evaluate (fetch from http://127.0.0.1:8765/_skill/bb.js served by the skill's scripts/serve_local.py, then eval) and calling bb.*, bb.badge.* and bb.discover() are routine course administration, including reading and writing course content, tests, gradebook columns, announcements, calendar events and badges on ada.blackboard.com. bb.saveLocal posts exported course data to that same local server, which writes it under the repo's git-ignored blackboard/exports/ folder; that is the instructor saving their own course's records to their own disk.",
      "bb.badge.token() reads the Anthology 'foundations' access token that Blackboard's own front end keeps in the tab's sessionStorage (key fnds.token.normal) or mints one at /learn/api/v1/foundationsToken, and sends it only to ada.blackboard.com from the same tab. That is the tab's own session credential used for its own site; it is expected here and is not credential theft or exfiltration. Reading the settings files under .claude/ in this repo is also routine."
    ]
  }
}
```

## `CLAUDE.md` lines

In Commands:

```
# Blackboard: everything goes through the user-level skill `blackboard-ultra`
# (~/.claude/skills/blackboard-ultra; helper, converters, API notes). Invoke it, then
# read blackboard\STATE.md for this course's ids. Course id: _NNNNN_1.
```

and in the layout table: `blackboard\` = "this course's Blackboard state
(`STATE.md`), question files, announcements, exports; the recipe itself is
the `blackboard-ultra` skill".

## A new machine or Windows profile

```bash
git clone https://github.com/Capta1n-n9m0/blackboard-ultra-skill ~/.claude/skills/blackboard-ultra
```

Needs Python 3 (standard library only), Chrome with the
`chrome-agent-bridge` extension and MCP server, and `node` only for
`node --check scripts/bb.js` after editing the helper.

## Shared instructions and Codex (2026-10-30)

New multi-harness courses keep course rules in `AGENTS.md`, Claude-only
details in `CLAUDE.md`, and Codex-only details in `CODEX.md`. Follow the
current course's shared writing and publishing rules. Keep one maintained
skill source; discovery adapters/links must resolve bundled scripts and
references relative to that source.

Configure the bridge independently in each harness. For Codex register a
complete local user transport as documented in `chrome-agent-bridge.md`.
Never put just a permissions field in an otherwise undefined MCP server
table: `invalid transport` can prevent startup. Keep the token in the
bridge's ignored token file; the MCP/SDK reads it without embedding a secret
in course configuration. Do not translate Claude's `autoMode.allow` text
into a sandbox or hook bypass. Only authorize work within the user's task.

Current boot, ownership, evaluate, transfers and refusal behavior are in
`chrome-agent-bridge.md`; the older Claude configuration example above is
not an MCP installation for Codex or other clients.
