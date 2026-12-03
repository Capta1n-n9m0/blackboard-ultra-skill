# Gradebook, student activity, calendar

`C`, `P`, `P2`, `I` as in `api-objects.md`.

## Columns and grades

| Thing | Call | Notes |
|---|---|---|
| Manual column | `bb.column(name, possible, {due, description, visible})` = `POST P2/gradebook/columns {name, score:{possible}, grading:{type:'Manual', due}, availability}` | created hidden unless `visible`. **The create ignores the category**: follow with `PATCH P2/gradebook/columns/{id} {gradebookCategoryId}` (200) and read back |
| Grade | `bb.grade(col, user, score, {text, feedback})` | `PATCH P2/gradebook/columns/{col}/users/{user}`. **The public API posts the grade at once** (`hasGradeBeenPosted:true`); a score typed in the interface waits for *Post* **only if the column has `autoPostGrades:false`** (next section) |
| One student's grade record | `bb.gradeRecord(col, user)` = `GET I/gradebook/columns/{col}/users/{user}` | its `id` (`_NNNNNNN_1`, the *grade detail* id), `manualGrade`, `instructorFeedback`, `hasGradeBeenPosted`, `manualStatus` |
| Overall Feedback, with a file | `bb.gradeFeedback(col, user, {score, paras, file})` | the "Add Feedback" box of a manual column, attachment and all: below |
| Clear a grade | `bb.clearGrade(col, user)` | status becomes `NeedsGrading`; DELETE is 405 |
| Delete a column | `bb.deleteColumn(col)` | internal `DELETE I/gradebook/columns/{col}?onlyIfEmpty=false`; the public DELETE is 409 once any grade record exists, even a cleared one. **Export first** (below) |
| Show / hide a column to students | `PATCH I/gradebook/columns/{id} {visible:true}` or `PATCH P2/gradebook/columns/{id} {availability:{available:'Yes'}}` | a hidden column on a test hides the student's whole results page (`assessments.md`). A column for marks not yet released stays hidden on purpose |
| New category | `POST I/gradebook/categories {courseId, title, description}` | 201. Standard categories and their ids come from `bb.discover()` |
| Move a test's column into a category | set `gradingColumn.gradebookCategoryId` in the test's whole-`contentDetail` PATCH | done for twelve columns 2026-09-12 |
| Due date of a test | `gradingColumn.dueDate` in the same PATCH | appears in the calendar on its own |

A test, assignment or form makes its own column; deleting the content item
leaves the column behind (`bb.deleteColumn`).

**`includeInCalculations` cannot be set** (`400 ... not currently supported
for Ultra courses`), and the *Formative* label excludes nothing. Columns
that must not count go into a category weighted 0% when the Overall Grade
is set up. Until an Overall Grade exists every column is a plain
`NON_CALCULATED` item and nothing counts (the Gradebook shows "Set up the
overall grade!"); gradebook settings carry `countUnsubmittedWorkAsZero`.
Setting up the Overall Grade by API has not been tried.

## Grading a submission without posting it (2026-09-27)

**Check the column's `autoPostGrades` first.** A test or assignment column
made with `autoPostGrades:true` (the right setting for auto-graded tests,
so results open at submission) posts **every** grade the moment it is
saved - also a score typed by hand into the grading page of a
hand-graded assignment. The interface gives no sign: *Post Grades* stays
greyed out and nothing says "posted". Happened on CSCI 4702's HW1: one
student's grade was visible at once, and Blackboard has no unpost.

- Read it: `GET I/gradebook/columns/{col}` -> `autoPostGrades`,
  `gradesReleased`, `visible`.
- Turn it off: `PATCH I/gradebook/columns/{col} {autoPostGrades:false}` ->
  200; the column stays visible. Grades already posted stay posted.
- Then the interface's attempt grade (the *Attempt 1* box on
  `.../flexible-attempt-grading`) saves through
  `PATCH I/gradebook/attempts/{attemptId}` and stays unposted: the grade
  record reads `hasGradeBeenPosted:false`, the attempt `NEEDS_GRADING`
  with its `score`, and *Post Grades* lights up.
- **Attempt Feedback** (the second editor in the feedback panel, below
  *Overall Feedback*) is stored on the attempt as `feedbackToUser.rawText`
  (`GET I/gradebook/attempts/{id}?columnId={col}&expand=feedbackToUser`)
  and goes out with the grade when it is posted. Typed newlines become
  `<p>` paragraphs.
- `bb.token()` finds no in-course tab on the grading page; clicking a
  student in its left-hand list fires an app XHR that the hook catches.
  On an assignment's own page (e.g. an offline Midterm Grade item) the
  same failure; clicking the page's "Grades" tab (`gradeitemView=students`)
  fires the XHR without a reload (NLP, 2026-11-05).

**By API, a whole class at once (NLP HW1, 2026-10-02).** `PATCH I/gradebook/attempts/{attemptId}?columnId={col}`
with `{score, feedbackToUser:{rawText:'<p>…</p>'}}` -> 200, empty body.
With `autoPostGrades:false` the attempt stays `NEEDS_GRADING`, the grade
record `hasGradeBeenPosted:false`, and the feedback reads back
byte-identical. Grade the attempt the column counts (`aggregationModel`
on `GET I/gradebook/columns/{col}`, e.g. `LAST`; the record's
`lastAttemptId`). One difference from the interface: an API-graded attempt
has `readyToPost:false`, an interface-graded one `true`; a
`PATCH {readyToPost:true}` matches them and still leaves them unposted.
**This step is not optional (NLP HW2, 2026-10-12):** with `readyToPost:false`
the assignment's grading page counts every API-graded attempt as **"To
grade"** and shows an empty grade cell ("/ 200"), although the score and
feedback are stored and read back exact. The instructor sees nothing graded.
After the PATCH of score and feedback, PATCH `{readyToPost:true}` on each
attempt whose grade record has `hasGradeBeenPosted:false` (the trap below),
then check the page: "0 to grade, N to post" and the grades in the cells.

**THE TRAP: `readyToPost:true` posts at once when the student's grade is
already posted.** A student whose earlier attempt was posted (grade record
`hasGradeBeenPosted:true`) gets the new attempt posted the moment it is
marked ready: status `COMPLETED`, visible to the student with its
feedback, although the column has `autoPostGrades:false`. Happened to one
student on NLP HW1 (her attempt 1 had been posted by the autopost trap
above). Before touching `readyToPost`, read `hasGradeBeenPosted` and skip
the posted ones. Blackboard has no unpost.

## Offline assignments: attempts and overrides (2026-11-04)

**`bb.grade` / `bb.gradeFeedback` write a manual override on an assignment.**
They are appropriate for a manual column. For an offline assignment, create
the instructor's offline attempt first and grade the attempt. Creating an
attempt later does not remove an existing override; its score still wins.
Check `displayGrade.isOverride` and `effectiveScore` on the internal grade
record, not just the displayed numeric grade.

Verified against the Ultra interface on CSCI 1101's released midterm:

- Read/export the roster, column, all grade records and attempts first.
  Reuse existing attempts; do not create a duplicate. Preserve feedback,
  posting state, existing attempt dates and the current effective scores.
  Match users against the full column attempts list: a `userId` filter on
  the internal attempts route returned an empty list despite an existing
  attempt on this instance. An empty filtered result is not proof of absence.
- **Create Attempt** uses
  `POST I/gradebook/columns/{col}/attempts?userId={uid}` with
  `{stagedAttemptGrades:[], attemptDate:isoTimestamp, status:'NEEDS_GRADING'}`
  (201). This is an instructor-created offline record. For an absent
  student's zero, preserve their factual absence/make-up feedback; the
  administrative record does not establish attendance.
- Grade through `PATCH I/gradebook/attempts/{attemptId}?columnId={col}`
  with `{score, readyToPost:true}` for this previously posted repair, then
  read back the attempt's stored score. Follow the posting cautions above
  when the original grade was unposted.
- **Remove Override** uses
  `PATCH I/gradebook/columns/{col}/grades/{gradeId}?clearCommentsIfRevertOverrides=false&expand=lastFeedbackAuthor&includeUnpostedGrade=true`
  with `{manualScore:null}`. The payload was confirmed in Ultra's current
  application implementation and the interface request; use the grade
  detail `id`, not the student id. The false query parameter preserves
  overall feedback and its existing attachments.
- **Removing an override can unpost the grade.** For a previously posted
  grade, the interface's per-student Post action is
  `POST I/gradebook/columns/{col}/grades/{gradeId}/postReadyGrades` with `{}`
  (200). Read back `hasGradeBeenPosted:true`, the same `effectiveScore`,
  `displayGrade.isOverride:false`, and preserved feedback contents (below).
  Do not post an originally unposted grade without authorization.

Override removal can regenerate `instructorFeedback.webLocation`, a session
staging URL. Compare all other feedback fields exactly, especially
`rawText`, `displayText`, `fileLocation` and the permanent attachment URLs.

Do one complete record first, including removal and repost, before the
batch. Verify all records afterward and look at the instructor interface
and Student Preview. Do not reupload the marked PDFs when correcting the
grade's storage: keep the existing feedback and stored attachment URLs.

## Course messages (2026-09-27)

Sent through the interface: `/ultra/courses/{C}/messages/create?courseId={C}&allowReplies=1`.
Type the student's username (e.g. `fakhundlu23139`) into *To:*, then
**ArrowDown + Enter** (trusted keys) to pick them: a trusted click on the
dropdown entry closed the whole panel instead. There is no subject line.
The recipient also gets it as an e-mail. The message API was not
looked at.

More (NLP, 2026-10-02):
- **The panel does not open while the tab is hidden.** With Chrome
  covered by other windows (`document.visibilityState === 'hidden'`,
  `browser_screenshot` fails with "image readback failed"), clicking *New
  Message* changes the URL to `/messages/create` but no panel renders.
  Bringing the Chrome window to the front (Win32 `ShowWindow(h,5)` +
  `SetForegroundWindow(h)` on the `chrome` process's `MainWindowHandle`)
  and using the tab Chrome actually shows fixed it. A tab chosen with
  `browser_select_tab` is not the visible one; it stays hidden.
- The *To:* list lags the typed text: right after typing, the snapshot
  still lists every member, and ArrowDown would pick the first (the
  instructor). Wait about 2 s and check that the only `[role=menuitem]`
  is the student before ArrowDown + Enter. The chosen recipient shows as a
  "Remove Participant <name>" button.
- Typed newlines in the body become `<p>` paragraphs. **No subject field**:
  a subject goes in as the first line of the body.
- Reading back (internal, GET): `GET I/conversations` (`/learn/api/v1/courses/{C}/conversations`)
  lists every conversation with `participantIds`, `includesAllMembers`;
  `GET .../conversations/{id}/messages` gives each message with
  `totalNumOfTo/Cc/Bcc`, `postDate`, `body.rawText`. Sending was done in
  the interface; no POST was tried.

More (2026-11-13, five one-recipient messages):
- **The bridge's own tab works** after `browser_focus_tab`: the page reads
  as visible and the compose panel renders, with no Win32 window juggling.
- The body is a **Quill editor** (`#message-reply.ql-editor`), not
  TinyMCE. Trusted typing works: a single newline starts a new `<p>`, a
  blank line becomes `<p><br></p>`. The stored body shows each blank line
  as a bare `<br>` between paragraphs; it still displays as a blank line.
- **The new conversation id is in the URL** right after *Send*: the tab
  moves to `/messages/edit/{conversationId}`.
- One message per student keeps recipients from seeing each other; a
  surname search can list several students, so pick by exact username.

## Overall Feedback on a manual column, with a file attached (2026-09-22)

A marked paper can be given back **inside the gradebook**: the "Add Feedback"
box of a manual column takes rich text and an attachment, one per student,
visible to nobody else. The interface uploads it through a file picker,
which cannot be driven (`driving-the-interface.md`) - but the whole thing is
three API calls, and `bb.gradeFeedback(col, user, {score, paras, file})` is
them:

1. **`POST /learn/api/v1/files?expand=mimeType,isMedia&courseId={C}`**,
   multipart, field `file` (`bb.uploadTemp`) -> 201
   `{fileLocation, webLocation, fileName, mimeType}`. `webLocation` is a
   session folder, `https://<site>/sessions/79/<session>/<uuid>/`;
   `fileLocation` an opaque encrypted token. This is **not**
   `/learn/api/public/v1/uploads`, which content items use.
2. The feedback lives on the **grade record**, which exists only once the
   student has a grade, so set the score first and read the record's `id`
   (`bb.gradeRecord`).
3. **`PATCH I/gradebook/columns/{col}/grades/{gradeId}?clearCommentsIfRevertOverrides=false&expand=lastFeedbackAuthor&includeUnpostedGrade=true`**
   with `{instructorFeedback:{rawText, webLocation, fileLocation}}`, the last
   two copied from the upload. `rawText` is `<p>` paragraphs plus the
   attachment anchor:

```html
<p><a href="{webLocation}{name}" data-bbtype="attachment"
   data-bbfile="{&quot;alternativeText&quot;:…,&quot;displayName&quot;:…,&quot;fileName&quot;:…,
   &quot;fileSize&quot;:…,&quot;mimeType&quot;:…,&quot;render&quot;:&quot;attachment&quot;,
   &quot;resourceUrl&quot;:&quot;{webLocation}{name}&quot;,&quot;linkName&quot;:…}">{name}</a></p>
```

**THE TRAP.** The href must be the **session URL** from step 1. The server
then stores the file and rewrites the href in what it returns to
`/bbcswebdav/internal/courses/{course}/gradebook/notesAndFeedback/gradeDetail/{gradeId}/{name}`.
Writing that final URL yourself is accepted, reads back perfectly, renders
as a file card in the interface - **and the file is never stored**, so the
student's link 404s. A rewritten href in the response is the proof it
worked. Re-uploading the same name to the same record makes `name(1).pdf`,
and the href follows, so the old copy is only orphaned, never served.

**Checking a link without downloading it**: `fetch` the final URL in the
tab. The file store redirects to another host, so a stored file throws
`TypeError: Failed to fetch` (CORS on the redirect) while a missing one
returns a readable **404** page. `browser_network_requests` shows which:
302 -> 302 -> a signed `xythos` URL means the file is there.

Done for 30 marked quiz papers on CSCI 1101, 2026-09-22 (upload + three
calls, about 1.4 s a student), and checked in Student Preview: grade a
saved preview user, look at the row as the student, download the file, then
exit and **Discard** the preview user.

**A hidden column cannot be checked in Student Preview, and it still leaks
(CSCI 1101 Quiz 2, 2026-10-04).** With the column hidden (`visible:false`,
`available:'No'`) and the preview user graded through `bb.gradeFeedback`,
the preview student's Gradebook lists **no row** for the column, so the
grade, the feedback and the PDF card cannot be seen there. But the header's
**Current Grade read `20 / 100`**: the preview user's only grade, from the
hidden column. Posted grades on a hidden column are counted in the
student's Current Grade, so the score can be worked out before the column
is shown. Plan the order with that in mind: check the student view in the
preview only once the column is visible, or accept the leak for the short
time between the push and showing the column.

**`bb.gradeFeedback` does not throw on a failed step (2026-10-21).** A
refused score PATCH, a missing record or a failed upload comes back as
`{step:'score'|'record'|'upload', ...}`, and the last PATCH as
`{step:'done', status, ok}`. A push loop that only `catch`es exceptions
counts those as successes: test `r.step === 'done' && r.ok` for each
student. On CSCI 1101 Quiz 3 (35 records, 29 with a PDF) the loop ran in
the page with progress on `window` and was polled, about 1.6 s a student;
then the column was shown, and the preview (saved user graded, re-entered,
*View* -> *Show more* -> file card -> *More options* -> *Download*) all read
right. Note the Download in the preview lands in the user's Downloads
folder.

Reading a column: `bb.I` and `bb.P2` already end in `/courses/{C}`, so the
path is `bb.I + '/gradebook/columns/{col}'` (internal: `visible`,
`autoPostGrades`) or `bb.P2 + '/gradebook/columns/{col}'` (`availability`).
Adding `'/courses/' + bb.C` again gives a 404.

## Exporting student activity before a destructive change

Blackboard deletion removes attempts for good. Before deleting or
rebuilding a test, a column, or a bank a test draws from, save to the
course repo's `blackboard/exports/<date>-<what>/` (git-ignored: personal
data, never committed; say so if the folder is missing from `.gitignore`):

- per test one `<name>.json` holding the column, the grades, every attempt
  and every attempt's answers per question;
- `roster.json`;
- two readable files, `grades.csv` (student × test, the kept score) and
  `attempts.csv` (one row per attempt).

Where the data comes from: the column and grades from
`GET P2/gradebook/columns/{col}` and `.../{col}/users`; attempts from
`GET P2/gradebook/columns/{col}/attempts`; **each attempt's answers from
the internal `GET I/gradebook/attempts/{attemptId}/assessment/answers`**
(the public API has no answers); the roster from `GET P/users?expand=user`.
Only the answers route was written down on 2026-09-15; the others are the
documented public endpoints, so check the first response's shape before
looping. Use `bb.all(path)` for the paged lists. A student who has left the course
still has attempts but is missing from the roster: add them by hand. An
attempt can be open (in progress) for days; note it, do not wait for it.

The current bridge can save an evaluation result directly with
`browser_evaluate` + an absolute `saveTo` path under the ignored export
directory (create its parent first). Prefer that route for bulk data;
return the export object, not credentials. Read and verify the saved file
locally. See `chrome-agent-bridge.md` for caps and overwrite behavior.

When keeping the local-server route, the tab itself cannot write files: `bb.saveLocal('blackboard/exports/2026-09-15-practice-1-8/practice-01.json', data)`
posts to `serve_local.py`'s `/_save/` route, which writes under the served
folder and accepts nothing outside `blackboard/exports/`. Build the csv
files from the saved json with Python afterwards. Then read one file back
from disk before touching Blackboard.

(First done 2026-09-15 on CSCI 1101 with an ad-hoc receiver; 32 attempts
from 10 students. `bb.saveLocal` replaced the receiver on 2026-09-17.)

## Pulling a test's results for grading (2026-12-02)

`scripts/export_test.js` does the whole export above in one
`browser_evaluate`: pass the file's text as `expression`, `args`
`{course, column, assessment, content}`, an absolute `saveTo` and
`timeoutMs: 60000`. Plain GETs with the tab's cookie, so neither bb.js nor
the XSRF token is needed, and it works in the user's own active tab
(`browser_use_active_tab`, only when the user asks for it). The ids come
from the content item (`contentHandler.assessmentId`, `gradeColumnId`).

What the answers route gives: one result per question **as the student
saw it**, pools and question blocks already resolved to the drawn
question (its `title`, `points`, `questionText`, `answers`). Choice
questions: `givenAnswer` is a list of booleans in the stored option order,
with `correct` / `partiallyCorrect`. Fill-in: `givenAnswers` by blank. Essays:
`givenAnswer.rawText` (HTML) and `displayText`. Essay-only tests leave every
attempt `NeedsGrading` with `score` 0, and the export carries no
per-question score.

**Essay text needs a parser.** The Ultra editor stores a pasted program as
one `<pre>` or `<p>` per line, sometimes with `<br>` or newlines inside one
`<pre>`. Leading spaces become `&nbsp;`, and pasting often halves the
indentation. A line that starts "1." may turn into `<ol><li>`. Stripping
tags without ending a line at `</pre>` glued whole programs onto one line.
`scripts/essay_text.py` (`h2t`, standard library only) keeps the student's
lines. Checked against the source the students ran: 37 programs line for
line. Its CLI writes one Markdown file per student with every answer:
`python -I essay_text.py <export.json> <out dir>`.

## Grading a test per question, with feedback, unposted (2026-12-04)

The route Ultra's grading panel uses (its `updateGradedQuestionAttempt`):
`PATCH I/gradebook/attempts/{attemptId}/assessment/answers/{questionAttemptId}/grades`
with `{manualPoints, manualFeedback:{rawText:'<p>…</p>'}}` -> 200, empty
body. The `questionAttemptId` is the `id` of the result on the answers
route (match the drawn question by its title, never by question id). Read
it back with `GET` on the same path, or all at once with
`GET I/gradebook/attempts/{attemptId}/assessment/answers/grades`:
`points`, `autoPoints`, `manualPoints`, `manualFeedback.rawText` (stored
byte-identical). Sending only `{manualFeedback}` on an auto-graded question
keeps its auto score; `manualPoints` there is an override of that question.
The attempt-level feedback (the panel's **Attempt Feedback**, not its
**Overall Feedback** box, which is the grade record's) is
`PATCH I/gradebook/attempts/{attemptId}?columnId={col}` with
`{feedbackToUser:{rawText}}` only; the score is left alone.

With the column's `autoPostGrades:false`, once every question has a score
Blackboard itself sets the attempt `score` (sum), `readyToPost:true`, keeps
it `NEEDS_GRADING`, and the grade record reads `hasGradeBeenPosted:false`,
`effectiveScore` = the sum, no override. The test's page reads "0 to grade,
N to post". No `readyToPost` PATCH was sent. Rich text: `<code>` in
feedback is stored, but the grading panel shows it as plain text.
Worked on a whole class's quiz (10 questions each), all read back equal.

## Student Preview

The real test for anything students see. Enter Student Preview from the
course page (usually the user does this, or drive the interface), do the
thing as the preview user (open the item, submit an attempt, look at the
results page), then leave and **discard the preview user**, or its
attempts stay in the gradebook. With a
hidden column the instructor's API lists only the preview user's attempt,
which is itself a symptom (`assessments.md`).

**Driving the preview by script (2026-09-23).** In Student Preview the
course runs inside an iframe (`…/outline/?inPreviewMode=true`); the top
document holds only the preview bar, so read and click through
`document.querySelector('iframe').contentDocument`. Folders and *Load N
more* buttons respond to a plain `.click()` there. The access code was
typed with `browser_type` `trusted:true`; a value set by script was only
tried while the code itself was broken, so it is untested. Deep links to a test page answer "We can't find that page"
in preview: open it from the outline. Leaving: *Exit* → *Discard*.
*Student Preview* first opens a confirmation with *Cancel* and **Start
Preview** (2026-09-24): a plain `click()` on the header button only opens
it; click *Start Preview* trusted. The preview iframe is the one whose
`src` has `inPreviewMode`; another iframe (`developer.blackboard.com/ltiStorage`)
is on the page too, so do not take the first one. Afterwards count the
roster (`bb.all(P + '/users')`): after *Discard* it is back to its size.

**Preview in one tab breaks writes in the other** (2026-09-18). While a
second tab is in Student Preview, the API tab's writes come back `403`
although its XSRF token was good a minute before: the session is the
preview user's now. Exit the preview (Discard), call `bb.token()` again in
the API tab, then write. Links in the preview open for real, so a
`launchInNewWindow` link opens a new tab; close it before going on.

## Calendar limits

- `since`/`until` on `GET /learn/api/public/v1/calendars/items` **may not span
  more than 16 weeks** (`400`). `bb.calendar(since, until)` slices the range
  into 12-week windows; `bb.state()` uses it.
- **`calendarId` is not a filter.** `GET .../calendars/items?calendarId=C`
  returns every calendar the user sees (another course's 35 sessions came
  back). `bb.calendar()` filters on each item's `calendarId` client-side
  and drops repeated ids: two adjacent windows both returned a class on
  their boundary day, so a count read 30 for 29 events.
- There is **no all-day flag**: `isAllDayEvent` is rejected as an
  unrecognized field. The closest thing is a full-day span in local time,
  e.g. `new Date('2026-09-16T00:00:00+04:00')` to `...T23:59:00+04:00`.
- A gradable item's due date appears in the calendar on its own as a
  `type:'GradebookColumn'` entry, so the item count is higher than the
  number of events you created, and rises with every test added.
- Many events at once: `bb.events([[title, startIso, endIso, {location}], …])`.
  Baku is UTC+4 with no daylight saving: a 16:00 class is `12:00:00Z`.
- Delete: `DELETE /learn/api/public/v1/calendars/items/Course/{id}`.

## Downloading students' submitted files (NLP, 2026-10-01)

- **Listing:** `GET I/gradebook/attempts/{attemptId}?columnId={col}&expand=studentSubmission`
  returns `studentSubmissionFiles[]`, and each entry has `id`,
  `file.fileName` and `file.permanentUrl` (`/bbcswebdav/xid-...`). The
  public `GET P/gradebook/attempts/{id}/files` gives only ids. The v2
  `.../columns/{col}/attempts/{id}/files` returns 404.
- **The tab cannot read the bytes.** Every download URL (`permanentUrl`
  or the public `.../files/{fileId}/download`) redirects through
  `alt-*.blackboard.com` to a signed S3 URL, so `fetch` fails with
  `TypeError: Failed to fetch`.
- **What works:** click an `<a href=".../attempts/{id}/files/{fileId}/download">`
  in the tab. Chrome saves the file into its download folder; read
  `default_directory` in Chrome's `Preferences` (on the NLP machine that
  is `D:\Downloads`, not `~/Downloads`). After the first file, Chrome asks
  "download multiple files": until the user clicks Allow, it holds the
  rest, and some are lost. Space the clicks about 5 s apart and keep a
  list of what was clicked. Files that share a name (`mycorpus.txt`) are
  then numbered `name (N).ext` in click order, starting from the first
  free N. Move the files out of the download folder once they arrive.

## Offline midterm release, NLP 2026-11-04 (27 students, worked)

- `GET I/gradebook/columns/{col}/attempts?limit=500` returns `lookup` as `{userId: [attempt, ...]}`: flatten the arrays before grouping by user.
- A fresh offline attempt graded with `{score, readyToPost:true}` on an `autoPostGrades:false` column reads `hasGradeBeenPosted:false`, `NEEDS_GRADING`, `isOverride:false`. Publish in this order: verify all, **post** each grade (`POST I/gradebook/columns/{col}/grades/{gradeId}/postReadyGrades` `{}` -> 200, read back `hasGradeBeenPosted:true`, same `effectiveScore`), then show the column. Showing alone does not post.
- Feedback attachments (`/bbcswebdav/internal/.../gradeDetail/{id}/file.pdf`) redirect to a signed cross-origin store: in-page `fetch` throws `Failed to fetch`. Use `fetch(..., {redirect:'manual'})` (`opaqueredirect` = exists, 404 = missing) or `browser_download` and compare the SHA-256.
- Bridge `browser_evaluate` with no `args`: use a bare statement list ending in `return ...`; a function or IIFE expression came back `undefined`.

## Correcting released grades, NLP 2026-11-05 (16 of 27 students, worked)

A ruling changed 16 midterm marks after the offline column was posted and
visible (one COMPLETED instructor attempt per student, `readyToPost:true`,
`hasGradeBeenPosted:true`, no override, stamped PDF linked in the grade
record's `instructorFeedback.rawText`). Worked recipe, per student:

- **Score:** `PATCH I/gradebook/attempts/{attemptId}?columnId={col}` with
  `{score}` -> 200. The attempt stays COMPLETED and `readyToPost:true`, the
  record stays `hasGradeBeenPosted:true`: the student sees the new score at
  once. No Post step, no Override, no second attempt. Keep a
  `postReadyGrades` call only as a fallback if a read-back shows unposted.
- **Feedback and PDF:** `bb.gradeFeedback(col, uid, {paras, file})` with no
  score (upload to `POST /learn/api/v1/files`, then `PATCH
  I/gradebook/columns/{col}/grades/{gradeId}`) -> 200; the grade stays
  posted. It replaces the whole `rawText`, so only the new PDF is linked.
- **Same file name:** the upload is stored as `Name(1).pdf` and the link
  reads `/gradeDetail/{gradeId}/Name%281%29.pdf`. The old file stays stored
  and reachable by its old URL (`redirect:'manual'` fetch -> `opaqueredirect`);
  no API to delete it was found. Students reach only the new one from the
  grade.
- **Guard rails that paid off:** export the whole column first (records,
  feedback, attempts, attempt details); pass the expected set of changed
  students and refuse to write anyone else; one student first with a full
  read-back; afterwards compare the non-targets with the pre-state on score,
  posted, override, `rawText`, record `version` and the attempt's score,
  status and `modifiedDate`.
- **PDF check end to end:** `browser_download` of the feedback link follows
  the redirect to the signed store, so the downloaded file's SHA-256 can be
  compared with the local stamped file (16 of 16 matched).

NLP's script: `scripts/bb-push/update_feedback_page.js` (`check` / `update`
/ `verify`, argument `expect`).

## Online assignment graded on its attempts, 2026-11-09 (a whole class, worked)

- **Check `autoPostGrades` on assignment columns too:** a file-upload
  assignment made earlier read `autoPostGrades:true` while visible. Turned
  off with `PATCH I/gradebook/columns/{col} {autoPostGrades:false}` (only
  that field and `dateModified` changed) before any grade was written.
- Recipe per student: `PATCH I/gradebook/attempts/{lastAttemptId}?columnId={col}`
  `{score}`, re-read the record (`hasGradeBeenPosted:false`), `PATCH
  {readyToPost:true}`, then `bb.gradeFeedback(col, uid, {paras, file})` with
  **no score** (overall feedback + PDF on the grade record, no override).
  Result: "0 to grade, N to post", `isOverride:false`, attempt
  `NEEDS_GRADING`, attempt `feedbackToUser` empty.
- **Scores keep 5 decimal places:** 594/7 read back as `84.85714`. Compare
  stored scores with a tolerance, and do not promise students more places.
- **A never-graded attempt reads `score:0`** with `grade:''` and an empty
  `displayGrade`: test `grade`, `displayGrade` or the record's
  `effectiveScore` to decide whether a grade exists, never `score`.
- The assignment's grading page is
  `/ultra/courses/{C}/assessment/Test/{contentId}?courseId={C}&gradeitemView=students`
  (also for an assignment); `/grades/assessment/{id}/overview` is "We can't
  find that page". The list draws only its first rows, so a DOM read is not
  a full check; the summary counts are.
- In a background tab a long in-page wait (`setTimeout` polling ~50 s) hit
  the bridge's debugger timeout (timers throttled in hidden tabs); the loop
  itself finished. Start the loop, return at once, and poll `window`
  progress with short evaluates.

**Re-push after a curve, 2026-11-21 (one quiz, worked).**
On a visible, posted manual column, `bb.gradeFeedback(col, uid, {score,
paras, file})` again: score PATCH + new feedback + new PDF, every student
`step:'done'`; status, `isOverride` and `IS_POSTED` unchanged; every href
rewritten to `gradeDetail/{gradeId}/Name%281%29.pdf` and stored
(`opaqueredirect`); the old file stays reachable by its old URL but is no
longer linked. Export the records first. In the recipe's **background**
tab each student took about 17 s (hidden-tab throttling), not 1.6 s:
budget accordingly (minutes for a class), or focus the tab.
