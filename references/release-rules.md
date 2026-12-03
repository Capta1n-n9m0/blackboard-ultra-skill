# Release conditions: show on a date, open after a score

**Neither API can write a release rule. It is made in the interface**, by
hand or by driving the form (`driving-the-interface.md` for the general
traps). The API can read the result.

## What the APIs do

`availability.adaptiveRelease.start` on an Ultra content item is rejected
by the public API on create *and* on PATCH with `400 Ultra content item
start and end date must be empty, use adaptive releases instead.` - the
same message for `available:'Yes'`, `'PartiallyVisible'`, and for
adaptiveRelease sent alone. (`bb.js`'s `showFrom` option is therefore dead
weight.)

What Ultra actually stores is a rule list on the internal API:

```js
GET I/contents/{id}/adaptiveReleaseRules
// { results: [ { id, type:'User', title:'Rule 1',
//   criteria: [ { type:'Date_Range', id, start:'2026-09-08T08:55:00Z', negate:false } ] } ],
//   permissions: { criteria: { dates:{edit,delete,create}, performance:..., acl:... } } }
```

A performance rule ("open once the check is 4 or more") reads back as

```js
// { id:'_RULE_1', type:'User', title:'Rule 1',
//   criteria: [ { type:'Grade_Range', id:'_CRITERION_1', gradeColumnId:'_COLUMN_1', minScore:4, negate:false } ] }
```

and one rule can carry both a `Date_Range` and a `Grade_Range` criterion
(date **and** score).

It is **readable but not writable** from anything found so far: `PATCH
I/contents/{id} {adaptiveReleaseRules:...}` returns 200 and changes nothing,
`PATCH`/`PUT` on `.../adaptiveReleaseRules` is 405, and on
`.../adaptiveReleaseRules/{ruleId}` is 404.

## The form (Ultra 4000.21)

The item's visibility dropdown -> **Release conditions** -> Rule 1.
Opening `…/conditionalRelease?…` straight from its URL renders an empty
panel; go through the visibility dropdown. The panel opens from the
item's own page too: for a test
`/assessment/test/{id}?gradeitemView=details`, for a file the outline link
lands on `/file/{id}`; there the header button *Hidden from students* /
*Visible to students* → *Release conditions*.

- **Date/Time**: tick Date/Time -> tick *Access from* -> date, time, **Tab
  after each**, Save.
- **Activity** (there is no "Performance" box; the ticks are *Date/Time*
  and *Activity*) -> **Item**, a search box: click it, then type into the
  popup's own *Type to search* field (typing into the Item box itself does
  nothing) and pick the check -> **Requirement**: *Opened*, *Attempt
  submitted*, *Custom range*, *6 points or higher* … *1 point or higher*
  -> **Save**. There is no Show/Hide choice for an Activity rule.

What saving does:

- It writes `visibility:VISIBLE, isPartiallyVisible:true` on the content
  item: **listed but locked** until the rule is met. An item made hidden by
  API (`isAvailable:false`) and then given a rule comes back
  `isAvailable:true` with the rule: the form makes it
  visible-with-conditions on Save.
- **The Show/Hide choice ("When will content appear?") is back, and was
  probably never gone** (CSCI 1101, 2026-09-20). The panel's left column
  carries *When will content appear?* with **Show** ("Shown to all course
  members, but cannot be opened until conditions are met") and **Hide**
  ("Hidden until conditions are met"), **Show** selected by default. On
  2026-09-15 it was recorded as missing; what that run listed were the
  controls of the Date/Time section on the right, and the choice sits
  outside it. It is easy to miss: it renders only once a rule exists, and
  it is a pair of radios with no `conditionalRelease.*` id. Look at a
  screenshot of the panel, not at a control dump, before concluding it is
  absent.
- The seconds of whatever time was in the field when you opened it are
  carried into `start`, so a rule reads e.g. `12:55:52`. Harmless.
- Read the rule back with the GET above and record rule and criterion ids
  in `blackboard/STATE.md`.

## Scripting the form (2026-09-15, seven rules on CSCI 1101, four on NLP)

- Plain `click()` from `browser_evaluate` works on the header visibility
  button, the *Release conditions* menu item, and the
  `date-time-section-checkbox-*`, `…accessFrom.checkbox` and
  `activity-criteria-checkbox-*` boxes.
- The Item box is a read-only MUI combobox missing from the snapshot: open
  it with a synthetic `keydown` ArrowDown (on the NLP run `mousedown`
  opened the MUI comboboxes), set its `…-search-box` input with the native
  value setter plus an `input` event, then click the `menuitem` from a
  fresh snapshot with `trusted:true`.
- The date and time need trusted typing (`browser_type` with
  `trusted:true`) and **Tab after each**; *Requirement* and Save need
  trusted clicks. Typed text does not reach React state without a blur: a
  release time once saved as 10:53 PM instead of 12:55 PM and looked
  saved. Confirm the Save button became enabled.
- The outline's own *Content visibility* combobox opened for neither
  `click()` nor `mousedown`; use the item's own page.
- After closing one form and opening the next, wait until
  `location.search` carries the new `contentId` before touching the
  fields: the old panel lingers.

## The empty panel, and reaching a link item (2026-09-18, NLP sessions 5-6, ten rules)

- **The panel often opens empty**: URL `…/conditionalRelease?…contentId=…`,
  a Close button, no checkboxes. It happened when the menu item was chosen
  by a synthetic `click()` on an item page, and on the outline when the app
  had not settled after a load or after an earlier panel. What worked every
  time: on an item's own page, open the header visibility button, then
  click *Release conditions* with a **trusted** click; on the outline, a
  fresh load, **~4 s idle**, expand the module, open the row's *Content
  visibility* combobox with a synthetic `mousedown`, click the option, and
  wait up to ~30 s for `[id^=date-time-section-checkbox]`. Once a panel has
  come up empty, reload before trying again.
- **Item pages:** a file is `/ultra/courses/C/file/{id}?courseId=C` (not
  `/outline/file/…`, which is "Page Not Found"); a test is
  `/assessment/test/{id}?gradeitemView=details`. A **link item** has
  `/ultra/courses/C/link/{id}` (reached with *Next* from the item before
  it), but that page only shows the row's combobox and was no easier;
  the outline route above is the one that worked.
- **The outline loads lazily** (NLP, 2026-09-24): rows below the fold, and
  their *Content visibility* comboboxes, are not in the DOM until the
  outline's own scroller is scrolled (`scrollTop += 600` on every element
  with `overflow-y: auto` a few times). Find the row's combobox by walking
  up from the row's title button until exactly one
  `[role=combobox][aria-label="Content visibility"]` is inside.
- A test's page for the header button is
  `/ultra/courses/C/assessment/Test/{id}?gradeitemView=details`;
  `/outline/assessment/test/{id}` and `…/overview/settings` answer "We can't
  find that page" (2026-09-24).
- `browser_navigate` to an Ultra page often reports a 30 s timeout while
  the page did load; check `location.href` before retrying.

## Tests in a long folder: use the test's own page (2026-09-24, CSCI 1101 week 4, eleven rules)

- On the outline a folder lists its rows lazily: `Practice Tests` with 30
  items showed the combobox of the first ten only. For a test, go to
  `/ultra/courses/C/assessment/Test/{contentId}?courseId=C&gradeitemView=details`
  (capital `T`, no `/outline/`: `/outline/assessment/test/...` is "Page
  Not Found"), click the header button *Hidden from students* with a plain
  `click()`, take a snapshot, and click the *Release conditions* menuitem
  **trusted**. The panel came up full every time (nine tests).
- For items in a module, the outline route worked: a fresh load, 5 s idle,
  click the module's title to expand it, then the row's *Content
  visibility* combobox with a synthetic `mousedown`, snapshot, and a
  **trusted** click on *Release conditions*. The same route with a plain
  `click()` on the option gave the empty panel (only the "x").
- Per rule: tick `[id^=date-time-section-checkbox]` and
  `conditionalRelease.panel.rule.dateTime.section.accessFrom.checkbox` by
  `click()`, then trusted `browser_type` into *Access from date*
  (`10/2/26`) and *Access from time* (`3:55 PM`) with a trusted Tab after
  each, read both inputs back, trusted Save, read the rule back with the GET
  above, trusted Close. An Activity rule: tick
  `[id^=activity-criteria-checkbox]`, focus `[id^=content-item-dropdown-]`
  and dispatch a `keydown` ArrowDown, set `[id$=-search-box]` by the native
  setter plus `input`, snapshot, trusted click on the item's menuitem, then
  `mousedown` on the *Select a requirement* combobox, snapshot, trusted
  click on *4 points or higher*, trusted Save.

**Closing the panel without a snapshot (CSCI 1101 week 6, 2026-10-02,
sixteen rules).** After Save, a plain `click()` from `browser_evaluate` on
the panel's last close button closed it every time (test pages and the
outline alike; the URL drops `/conditionalRelease`). Its `innerText` is
sometimes `Close` and sometimes `×`, so match on either, or on
`aria-label="Close"`, and take the last match. The outline route for
items inside an expanded module worked for three files in a row without
reloading, with ~4 s idle before each row's combobox `mousedown`.

## File items through their own page (CSCI 1101 week 7, 2026-10-17, fourteen rules)

For a **file item** (in a module or a folder) the item's own page worked
four times out of four, no outline scrolling needed:
`/ultra/courses/C/file/{id}?courseId=C`, wait ~5 s, plain `click()` on the
header button (*Hidden from students*), snapshot, **trusted** click on the
*Release conditions* menuitem, ~3 s, then the usual `click()` on
`[id^=date-time-section-checkbox]` and the *accessFrom* checkbox, a fresh
snapshot for the date/time refs, trusted typing with a Tab after each,
trusted Save, the GET read-back, then the last *Close* button by `click()`.
The panel came up full every time. Tests went the same way through
`/assessment/Test/{id}?courseId=C&gradeitemView=details`; only the learning
module itself still needs the outline row's combobox (`mousedown`, then a
trusted click on the *Release conditions* option), which also worked first
time after a fresh load, ~6 s idle and scrolling the outline's scrollers.
The *Activity* rule for the replays: `[id^=activity-criteria-checkbox]`,
`keydown` ArrowDown on `[id^=content-item-dropdown-]`, native-setter text
into `[id$=-search-box]`, trusted click on the menuitem, then `focus()` +
`keydown` ArrowDown on the *Select a requirement* input, trusted click on
*4 points or higher*, trusted Save: two of two.

## Moving an existing date rule, and the Requirement select (NLP, 2026-10-16)

- **Editing a rule's date keeps its ids.** On a test that already had a
  rule, the header button reads *Release conditions*; its menu's *Release
  conditions* (trusted click) opens the panel with Rule 1 filled in.
  Trusted typing of the new date and time with a Tab after each, then a
  trusted Save, changed `start` and kept rule and criterion ids
  (read back unchanged). No delete-and-recreate needed.
- **The *Requirement* select of an Activity rule** opened neither for a
  `mousedown` on its MUI root nor on the `[role=combobox]` search (there is
  none): its control is a read-only `input` (id like `:r15:`) inside the
  `.MuiInputBase-root` that holds the text *Select a requirement*. `focus()`
  it and dispatch `keydown` ArrowDown; the snapshot then lists `option`s
  (*4 points or higher* …) for a trusted click. Two replays done this way.

## Date AND "Attempt submitted" in one rule (2026-11-25)

To open a test on a date only for students who have submitted another
test (whatever their score): open the existing rule, keep Date/Time, tick
*Activity*, pick the item, and choose the Requirement **Attempt
submitted** (the list is *Opened*, *Attempt submitted*, *Custom range*,
*N points or higher*). Criteria in one rule are AND'ed; separate rules
are OR'd. It reads back as a second criterion
`{type:'Grade_Completed', gradeColumnId, negate:false}` beside the
`Date_Range`, rule and date criterion ids unchanged. Not yet observed with
a real submission (the gating test required LockDown, which Student
Preview cannot take: `assessments.md`).

## Put the rule on the container (2026-09-20)

**Children inherit a parent's rules**, and the panel shows them under
*Inherited conditions*. So a learning module or folder whose items all
open at one moment needs **one** rule, on the module, and the items stay
plain *Visible*; giving each child its own copy of the same date is
redundant and leaves stale dates behind when the module's date moves.
A child that must open **later** than its parent keeps its own rule and
gets both (parent's date AND its own).

This is how CSCI 1101's week 3 is built: the module `Week 3` carries
Tue 22 Sep, class 5's four items are `available:'Yes'` with no rule, and
class 6's four carry Fri 25 Sep. Items in a *different*, already-open
folder (the course's `Practice Tests`) cannot inherit anything and still
need a rule each.

Watch the fallback: removing a child's rule makes it **Hidden**, so set
`availability.available:'Yes'` afterwards or the parent's rule will open a
module whose children are still hidden.

## The panel does not open while Chrome is hidden (CSCI 1101 week 8, 2026-10-18)

Two test rules went through as usual, then on the third test the trusted
click on *Release conditions* did nothing three times: the menu stayed
open, the URL kept no `/conditionalRelease`, the settings links were
missing from the snapshot and `browser_screenshot` failed with "image
readback failed". `document.visibilityState` was `'hidden'`: the Chrome
window had gone behind other windows. Bringing it to the front (Win32
`SetForegroundWindow` on the `chrome` process's `MainWindowHandle`, as in
`gradebook-and-calendar.md` for the message panel) made it `'visible'`,
and the next trusted click opened the panel at once. Check
`document.visibilityState` first when a trusted click in the interface
seems to do nothing.

## Specific members, and opening a locked test to the preview user (PP1, 2026-10-18)

The Rule panel now starts with **Select members**: *All members* (default)
or *Specific members or groups*, with an *Individual members* combobox
(`#course-memberships-combobox`, read-only: `focus()` + `keydown`
ArrowDown, then a trusted click on the `option` from a snapshot) and a
*Groups* one. The panel says rules are OR'd ("satisfy the conditions for at
least one rule"), and shows OR between them. A members-only rule reads back
as `{type:'ACL', userCount:1, groupCount:0}`.

That gives a clean way to take a date-locked test in Student Preview
before its date: start Student Preview once (it creates
`<Name>_PreviewUser`), exit with **Save** (keeps that user), add Rule 2 =
*Specific members* → the preview user, start preview again, take the test,
exit with **Discard**, then delete Rule 2. Deleting a rule: select the
rule's card on the left first (the *More options for current rule* `...`
acts on the **selected** rule, which is Rule 1 when the panel opens), then
`...` → *Delete* (trusted), Close; no Save needed, the GET shows it gone.
Two traps: **Discard deletes the preview user, and the ACL rule pointing
to it becomes "One or more access rules are broken"**; a new preview
user is not in it, so re-pick the user after each Discard. And while that
broken members rule existed, the next preview student did not see the
test **listed** at all (it is normally listed and locked under *Show*);
after the rule was deleted it was listed again with "Content isn't
available".
