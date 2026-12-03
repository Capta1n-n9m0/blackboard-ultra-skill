# Current Chrome Agent Bridge contract

Updated 2026-10-30 against the maintained bridge checkout (Steps 1-14).
This applies to Claude Code, Codex and any other configured MCP client.
The browser integration is the user's custom bridge, not Claude in Chrome.
Read the installed tool schemas when a parameter differs from an example.

## Connection and ownership

The MCP entry is `<bridge checkout>/mcp/dist/index.js`, launched with Node.
The daemon and extension use protocol 2. The SDK finds the checkout's ignored
`bridge.token` (or the `BRIDGE_TOKEN` environment variable); never copy or
print it. The default port is 9234. A capability list alone does not prove
the extension is connected: check `browser_status`.

Codex registers the complete transport in its local user configuration:
`codex mcp add chrome-agent-bridge -- node <absolute bridge path>/mcp/dist/index.js`.
Do not create a policy-only `[mcp_servers.chrome-agent-bridge]` table before
the transport exists: it can prevent Codex from starting (`invalid transport`).
Configure that harness's permissions separately; `.claude/settings.json`
only configures Claude. Reconnect or start a new session after MCP changes.

Tabs have daemon handles such as `T3`, not Chrome's numeric IDs. Each client
holds its tabs exclusively. `browser_select_tab` claims a free handle and
moves that MCP session's cursor. An explicit `tab` targets that handle
without moving the cursor. Most tab tools accept it. Prefer explicit handles
for a course workflow. `TAB_HELD` means another client owns the tab: use your
own tab or coordinate a release, never steal or force it.

The cursor does not follow the human. Use `browser_use_active_tab` only when
the user asks to work in their active tab. Own background tabs are the
default. `browser_focus_tab` brings one forward; trusted input also focuses
the target first. Keep only one uploader acting on a course at a time even
though the bridge supports multiple clients.

## Loading bb.js

Run the bridge's read-only boot recipe with the course from `STATE.md`:

```powershell
$bridgeRoot = Join-Path $env:USERPROFILE 'Projects/chrome-agent-bridge'
npm --prefix $bridgeRoot run recipe -- recipes/blackboard/boot-bb.ts <courseId> --keep-open
```

In Bash, use `~/Projects/chrome-agent-bridge` as the prefix instead. (The
checkout had an older folder name until it was renamed; verified on
2026-11-13 that only the new folder exists and the recipe runs there.
**Not on every machine:** on 2026-11-21 one machine still had only the old
folder name (npm: ENOENT package.json for the new name), and the recipe
ran from there. Use whichever folder exists.)
The recipe opens an owned background course tab, verifies the origin and
course, loads the maintained `bb.js`, checks its VERSION and prints a handle.
On exit it releases the lease but leaves the tab open with `--keep-open`.
Claim the reported handle with `browser_select_tab`, then keep using it.
A login redirect is a refusal; the user logs in, the agent does not type
credentials. Reload/reboot after editing the helper or navigating the tab.

This boot does **not** start `serve_local.py`. Ordinary API work and direct
file exports need no localhost server. However `bb.localText/localJson/
localBlob`, `uploadFromLocal`, QTI helpers that fetch local paths, and
`bb.saveLocal` still depend on that server. Start it from the course root
only when using those helpers, and follow the Local Network Access notes
in `SKILL.md`. Do not assume recipe boot made local files available.
If 8765 is taken (VS Code has held it), use another port and `BB_LOCAL`
as `SKILL.md` describes; changing `BB_LOCAL` needs `delete window.bb` and a
fresh load of bb.js, since the helper reads it only once.

An SDK script may instead read bb.js from disk and pass its source through
`evaluate`; the bridge recipe is the maintained example. Local scripts and
MCP are clients of the same bridge; they must release ownership before
handing a tab to each other.

## Evaluate: return values, input and exports

The current `browser_evaluate` returns the last expression; top-level await
and explicit return are supported. Earlier notes about any word `return`
breaking the result, forced JSON.stringify or global `window.__r` handbacks
are obsolete for this version. Evaluate output is capped (about 20k chars,
100 items per array, depth 6). Select only fields needed for a read-back.
The default page timeout is 10 seconds; `timeoutMs` supports up to 60000.

For structured input use `args`, at most 1 MiB of JSON, and a single function
expression with no trailing semicolon. Example tool arguments:

```json
{
  "tab": "T3",
  "expression": "async (a) => ({course: bb.C, expected: a.course})",
  "args": {"course": "_NNNNN_1"}
}
```

Two traps (2026-11-06): a function expression such as `async () => {...}` is only *called*
when `args` is passed; without `args` the tool returns `undefined` and nothing ran, so pass
`args: {}`. And top-level code runs in the page's global scope: `const top = ...` (or `name`,
`status`, `parent`...) fails with `SyntaxError: Identifier 'top' has already been declared`;
use the function form or other names.

To run a long repo script without pasting it, keep the file as one
function expression and load it from disk (needs `serve_local.py`):
`async (a) => { const f = (0, eval)(await bb.localText('scripts/x.js')); return await f(a); }`
with the script's input in `args`. The code that runs is then exactly the
file in the repo (NLP midterm correction, 2026-11-05).

Do not paste data or local paths into JavaScript strings by shell quoting.
For a large export use `browser_evaluate` with an absolute `saveTo` path
under the course's ignored `blackboard/exports/<date>-<what>/` directory.
Create its parent first. The result is saved as JSON (strings as text), and
the tool returns only path, bytes, kind and sha256. Existing files require
`overwrite:true`; exports support up to 256 MiB. Use an explicit return for
large values. Read the saved file locally and verify it before any deletion.
Do not page a bulk export through repeated evaluate calls.

For authenticated downloads use `browser_download` with an absolute
destination. For a page's actual file input or native chooser use
`browser_upload_file`, with the input ref/locator or the pending chooser
handle from the tool response. The extension enforces its Upload folders.
Do not click a file input and then try to automate an unseen native dialog.
Existing SDK-based release scripts retain their own transfer implementation.

## Failures and safety

After an ambiguous write reply or timeout, read the record before retrying.
Successful return-value handling does not make an interrupted write safe to
repeat. A failure with a screenshot can be returned without MCP `isError`
for Claude compatibility: read the error text and final failed-call line.

Respect `DISARMED`, `JS_DISABLED`, `DOMAIN_BLOCKED`, `VERSION`, and Upload
folder refusals. Do not disable gates or change browser safety settings to
work around them. The user controls those switches. On a stale extension,
follow the bridge's documented update/reload procedure; do not rebuild or
restart the user's browser merely because a task read failed.

Tokens stay inside the Blackboard tab. Do not export a token in a saved
evaluation result, screenshot, log or conversation. Use `bb.token()` and
`bb.badge.*`; test readiness with a boolean rather than returning a token.
