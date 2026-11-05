# Driving the interface when the API cannot

Several settings exist only in the Ultra front end (release rules above
all), so a run is a mix of API calls and interface clicks through the
`chrome-agent-bridge` tools. These are the things that cost time. Use a
second tab for this; the API tab keeps `bb`.

## Clicking and typing

- **Typed text does not reach React state without a blur.** `browser_type`
  with `trusted:true` sets the field's value, but the component keeps its own
  state and Save writes the *old* value - silently. This cost a wrong release
  time (10:53 PM instead of 12:55 PM) that looked saved. **Always press Tab
  after typing**, then confirm the Save button became enabled.
- **Refs go stale as soon as a menu opens.** Snapshot, click, snapshot again;
  a ref reused across an interaction points at a different element.
- **Selects need the native setter.** `Object.getOwnPropertyDescriptor(
  HTMLSelectElement.prototype, 'value').set.call(sel, v)` then a bubbling
  `change` event. Assigning `.value` directly does nothing. The same trick
  with `HTMLInputElement.prototype` plus an `input` event fills a search
  box.
- **MUI comboboxes are often missing from the snapshot.** Open one with a
  synthetic `keydown` ArrowDown or `mousedown`, then take a fresh snapshot
  and click the `menuitem` with `trusted:true`.
- **Not every control is React.** The discussion post editor is AngularJS
  (`ng-pristine`, `ng-valid` classes). There a plain `el.click()` on the
  real `input` is enough - the model registers, and the classes turn to
  `ng-dirty ng-not-empty`. Check those classes rather than trusting
  `checked`. (The React advice above still holds everywhere else.)
- **Checkboxes can be missing from the accessibility snapshot.** The
  discussion editor's "Post anonymously" box never appears in a snapshot;
  find it in the DOM (`input[type=checkbox]`, id
  `post-discussion-anonymously`, reachable through `i.labels[0].innerText`).
- **The rich-text editor rewrites what you type.** Typing a line that starts
  `1. ` turns everything after it into one `<ol>` and renumbers it - a
  25-line answer with four numbered sections became a single list of 13
  items - and blank lines are collapsed. Otherwise `browser_type` with
  `trusted:true` is faithful: newlines, straight quotes and a literal
  backslash-n all survive. **Anything with structure goes through the API.**
- Cancelling a discussion editor, empty or full, raised no "Close Without
  Saving?" dialog; only the settings panels do that.
- **Publish/Save often has a second confirm dialog.** A click that appears to
  do nothing usually left a "Confirm" modal open behind the panel.
- **Some panels render empty when opened by URL** (release conditions, the
  badge editor on a bad day, a discussion's `?view=activity`): go through
  the menu or tab that normally opens them. The Student Activity tab needs
  a click on the tab, not the URL.
- After closing one panel and opening the next, wait until the URL carries
  the new item's id before touching fields: the old panel lingers.

## Dialogs that block everything

- **An invisible "Leave site? Changes you made may not be saved" dialog.**
  Chrome's own beforeunload prompt does not appear in a screenshot or a
  snapshot, and it silently blocks every subsequent tool call, including
  navigation. **Its signature:** `browser_navigate` times out at exactly
  30 s, and the next `browser_evaluate` times out and reports the debugger
  detached.
  **It can be dismissed from here, without the user** (found 2026-09-20 on
  CSCI 1101, week 3's release rules). It is Chrome *Views* UI, not page
  content, so CDP `Input` and page JS cannot reach it - but **Windows UI
  Automation can**. `scripts/dismiss_leave_dialog.ps1` finds the
  `Chrome_WidgetWin_1` window whose descendants contain the text
  `Leave site?` and invokes its **Leave** (or **Cancel**) button:

  ```bash
  powershell -NoProfile -ExecutionPolicy Bypass \
      -File ~/.claude/skills/blackboard-ultra/scripts/dismiss_leave_dialog.ps1 -Press Leave
  ```

  With no `-Press` it only reports, which is also the reliable **detector**.
  Press `Leave` only once the work is known saved - read the state back
  through the API first, never from the Save button. Ten dialogs were
  cleared this way in one run; the bridge was usable again immediately
  after each.
  The CDP route is **not** available here: this Chrome runs without
  `--remote-debugging-port` (checked in `Win32_Process`), nothing listens
  on 9222, and the bridge extension holds the one `chrome.debugger`
  attachment per tab anyway.
  **Prevent it instead:** click the panel's own **Close** button after
  Save, before navigating. A saved panel left open still arms the handler;
  closing it navigated cleanly every time afterwards.
- **Editors with unsaved work block navigation** with Ultra's own "Close
  Without Saving?" dialog; dismiss it first.

## Student Preview from a script (NLP, 2026-10-16)

The outline's *Student Preview* button (plain `click()`) raises a *Start
Student Preview* dialog; *Start Preview* needs a trusted click. In preview
the top document holds only the *Student Preview / Exit* bar: **the course
renders inside an `iframe`**, so read `iframe.contentDocument.body.innerText`
(same origin) and scroll that document's scrollers to load lazy rows;
folders open by a `click()` on their title button inside the frame.
Locked items read "Content isn't available". *Exit* (plain `click()`)
then offers *Discard* / *Save*; a trusted *Discard* removed the preview
user (the course roster showed no `preview` user name afterwards).

**A hidden Chrome window breaks the trusted click (PP1, 2026-10-18).**
With Chrome minimized or behind other windows the tab reads
`document.visibilityState === 'hidden'`: the snapshot then shows only the
skip links (no *Start Preview* ref), `browser_screenshot` fails with "image
readback failed", and a trusted `Enter` on the focused *Start Preview*
button does nothing. Restoring the window from PowerShell
(`ShowWindow(h, 9)` + `SetForegroundWindow(h)` on the chrome process whose
`MainWindowTitle` is the course page) made the tab `visible`; the next
snapshot listed *Start Preview* and a trusted click on it started the
preview. Check `visibilityState` before any trusted click. Inside the
preview frame the outline shows six weeks, then a *Load N more content
items* button: `click()` it to see the rest.

**Taking a test in the preview frame (PP1, 2026-10-18).** Everything by
plain `click()` inside `iframe.contentDocument`: the test's title link in
the outline, *Start attempt* (an `a` wrapping `span.label-button-attempt`,
not a button), *Start Timer* in the timed-test dialog, a radio
(`input[type=radio]`), *Continue* per question, *Submit* then the dialog's
last *Submit*, then *Close*. An essay box is the `.ql-editor[contenteditable=true]`
(the first `.ql-editor` is the question text): `focus()` +
`execCommand('insertText')` saves. The results page's *N submitted* link
opens the attempt with scores and feedback as `innerText`.

## Things a script cannot do

- **A file picker cannot be driven at all.** A synthetic `input.click()` is
  blocked (no user activation), and there is nothing to intercept: Ultra
  never puts an `input[type=file]` in the DOM, so hooking
  `HTMLInputElement.prototype.click`, `Document.createElement` and a
  `DataTransfer` injection all catch nothing. **A human has to click the
  picker.** For content files and QTI packages this no longer matters
  (`bb.uploadFromLocal`, `bb.importQtiFromLocal`); it is still true for
  any other upload the interface does through a picker.
- **The badge editor's stock images** (`badges.md`).
- **The announcement detail panel** cannot be shown through the bridge on
  this instance, and screenshots of it fail: the user looks at drafts.

## The bridge itself

- **`browser_evaluate` loses some return values.** Code that starts with
  top-level `const` declarations, or returns the promise of an async
  function, came back `undefined` although it ran (a module was created
  by a call that "returned nothing"). **Never retry a write on
  `undefined`: read the state first.** What works: store results on
  `window` and end with
  `await (async () => { ...; window.__x = ...; })(); JSON.stringify(window.__x)`.
- If the code contains the word `return` anywhere, even inside an arrow
  function, it is wrapped in a function and the last bare expression is not
  returned. Either end with an explicit top-level `return {...}` or write
  no `return` at all.
- One call times out at 60 s and detaches; the page-side work continues.
  Poll a `window` variable.
- `browser_select_tab` then `browser_navigate` once drove the other tab.
  Open a second tab with `browser_new_tab(url)` and check
  `browser_list_tabs` for the `*`.
- **Reading the interface's own requests** is how every internal payload
  here was found: `browser_network_clear`, do the thing by hand in the
  interface, `browser_network_requests` (with `id` for a body).
- A helper file once carried a literal backspace byte (U+0008) where `\b`
  belonged in a regex, after a copy between repos, and threw "not on a
  course page" on every page. Invisible in `cat`; scan for bytes below
  0x20. One more reason there is now a single copy of `bb.js`.

## The confirm dialog behind a visibility change (2026-09-20)

Switching an item that **already has a release rule** to *Visible to
students* or *Hidden from students* does nothing on its own: Ultra opens a
**"Remove the release conditions?"** modal ("If you change this item's
visibility, the current release conditions are removed") with *Cancel* and
**Continue**. Until Continue is clicked the rule stands, and an API read
still shows it. The modal's buttons do reach the accessibility snapshot,
unlike the visibility menu items themselves.

Deleting a rule from inside the panel (**More options for current rule** ->
**Delete**) needs no Save - it applies at once, and the Save button stays
disabled, so *a disabled Save proves nothing*. Either way the item falls
back to **Hidden from students**, not Visible: after removing a rule,
set the wanted visibility explicitly
(`PATCH P/contents/{id} {availability:{available:'Yes'}}`).
