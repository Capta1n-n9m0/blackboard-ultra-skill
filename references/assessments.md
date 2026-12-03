# Tests, assignments, questions, banks

`C`, `P`, `P2`, `I` as in `api-objects.md`; `A` = an assessment id. Every
object here was created, looked at in the interface, and read back. Ids in
examples are examples; the course's own are in its `blackboard/STATE.md`.

## Test, Assignment, Form (Survey)

All three are one content item, `POST I/contents`, and the interface
creates it the instant you click the type — no form, the defaults are the
form. Test and Assignment share a handler and differ only in `subtype`;
Form is the Survey handler. Each creates its gradebook column at the same
time. Delete the content item and the assessment goes with it; **the
column does not** — remove it with `bb.deleteColumn`.

```js
// Test (quiz). Category and schema ids come from bb.discover() (bb.CAT, bb.SCHEMA).
{ parentId: bb.ROOT, courseId: C, title, isAvailable:false, visibility:'HIDDEN',
  launchInNewWindow:true, body:{},
  contentHandler:'resource/x-bb-asmt-test-link',
  contentDetail:{'resource/x-bb-asmt-test-link':{ test:{
    deployedAssessmentType:'test',
    assessment:{ title, type:'Test' },              // Assignment: add subtype:'Assignment'
    deploymentSettings:{ feedbackSettings:{ as:{options:['INSTRUCTOR_FEEDBACK','USER_ANSWERS','ALL_ANSWERS','SCORE','CORRECT_ANSWERS']} } },
    gradingColumn:{ columnName:title, possible:0, visible:true, gradebookCategoryId:bb.CAT.test,
                    gradingSchemaId:bb.SCHEMA.test, courseId:C, dueDate:'2026-10-02T19:59:59.999Z',
                    scorable:true, autoPostGrades:true } } } } }
// Form: contentHandler 'resource/x-bb-asmt-survey-link', contentDetail key the same,
//   inner key 'survey', deployedAssessmentType:'survey', assessment.type:'Survey',
//   the Complete/Incomplete schema, the Survey category, no scorable/autoPostGrades.
```

`bb.test(title, {parent, possible, due, after, visible})` and
`bb.assignment(...)` send this; `bb.assessmentIds(r)` pulls
`{content, assessment, column}` out of the response
(`contentDetail[...].test.assessment.id` = `A`, `.gradingColumn.id` = the
column). `deployedAssessmentType` accepts only `test` and `survey`;
`'assignment'` is rejected — that is what `subtype` is for. The interface
opens the new item at
`/ultra/courses/C/assessment/Test/{contentId}?gradeitemView=details`.

**A Form is not anonymous (probed 2026-09-20, CSCI 1101).** A Form made
with the payload above (`POST I/contents` answered 201; the inner key is
`survey`, the ids sit at `contentDetail[...].survey.assessment.id` and
`.gradingColumn.id`) has no anonymity field in `deploymentSettings`, its
settings summary offers only due date, category and attempts, and its page
has a *Student Submissions* tab by student. The column's
`anonymousGrading` hides names while grading a test; it is not a secret
ballot. For an anonymous vote or survey use Microsoft Forms (ADA accounts
only, *Record name* off, one response per person) and link it. Two reading
traps from the same probe: the internal object says `visibility:'VISIBLE'`
even when the item was created with `isAvailable:false` and the public API
reads `availability.available:'No'` - trust the public field; and the Form
opens at the same `/assessment/Test/{contentId}` address as a test. Delete
the content item, then the column with `bb.deleteColumn` (both read 404
after).

## Test settings, field by field

The whole settings panel is one `PATCH I/contents/{id}?expand=gradebookCategory`
sending the entire `contentDetail` back: `GET` the item, change fields,
`PATCH` the whole thing, `GET` again and compare. **Verified 2026-09-10:**
the whole panel goes in by script; the interface is only needed for the
release rule. Add the pool first, so the column re-totals.

A graded check (3 attempts, best kept, timed, randomized), read off a
configured one:

```js
contentDetail['resource/x-bb-asmt-test-link'].test.deploymentSettings = {
  attemptCount: 3,
  isDueDateEnforced: true,                  // "Prohibit late submissions"
  isLateAttemptCreationDisallowed: true,    // "Prohibit new attempts after due date"
  deliveryType: 'Item',                     // one question at a time
  isRandomizationOfQuestionsRequired: true,
  isRandomizationOfAnswersRequired: 'ALWAYS',
  timeLimit: 60, timerCompletion: 'HARDSTOP',    // 60 min, auto-submit
  feedbackSettings: {                            // bucket -> what is released then
    as: { options: ['ALL_ANSWERS','INSTRUCTOR_FEEDBACK','USER_ANSWERS','SCORE','CORRECT_ANSWERS'] } } }
test.gradingColumn.aggregationModel = 'HIGHEST'
test.gradingColumn.formativeIndicator = 'FORMATIVE_VISIBLE_TO_STUDENTS'   // if the course marks it formative
```

A practice test (unlimited, untimed, fixed order):

```js
deploymentSettings = {
  attemptCount: -1,                          // Unlimited (the select's option value is number:-1)
  isDueDateEnforced: false, isLateAttemptCreationDisallowed: false,
  deliveryType: 'Item',
  isRandomizationOfQuestionsRequired: false, // true on a check replay
  isRandomizationOfAnswersRequired: 'PER_QUESTION',  // off: each question's own order
  timeLimit: undefined, timerCompletion: 'CONTINUAL',  // no time limit
  feedbackSettings: { as: { options: ['INSTRUCTOR_FEEDBACK','ALL_ANSWERS','USER_ANSWERS','SCORE','CORRECT_ANSWERS'] } } }
gradingColumn.aggregationModel = 'HIGHEST'   // All attempts + Highest grade
// read back on the column: multipleAttempts: 0, isAttemptBased: true
```

The cheapest way to make test N+1 is to copy `deploymentSettings`,
`gradingColumn.aggregationModel` and `gradingColumn.formativeIndicator`
from a test that is known good, then read back and diff field by field.

A new test defaults to `attemptCount:1`, `deliveryType:'Assessment'`,
`isRandomizationOfAnswersRequired:'PER_QUESTION'`, feedback `as` +
`aag:['SCORE']`; choosing *All attempts* in the panel preselects
*Highest grade*.

### Feedback release: put everything in `as`

Feedback buckets are `as` (after submission), `aiag` (after the individual
grade is posted), `add` (after due date), `aag` (after all grades posted),
`osd` (on a specific date). The panel's rows map as: *Submission View* =
`USER_ANSWERS` + `ALL_ANSWERS`, *Question Feedback* =
`INSTRUCTOR_FEEDBACK` (the question's own correct/incorrect feedback, not
per-attempt instructor text), *Question Scores* = `SCORE`, *Correct
Answers* = `CORRECT_ANSWERS`.

**`aiag` is not immediate with multiple attempts (CSCI 1101,
2026-09-15).** With *All attempts* + *Highest grade* Ultra can post the
individual grade only after the **last** attempt, so score and correct
answers in `aiag` stayed hidden on attempts 1 and 2; students reported
seeing neither their mistakes nor the correct answers. Student Preview had
shown "Available now" on a first attempt. `bb.releaseResultsOnSubmit(contentId)`
folds every other bucket into `as` and reads the item back, and
`bb.assessment` creates tests that way. On the NLP course the same `aiag`
setting did **not** bite (checked in Student Preview 2026-09-16: every
column `autoPostGrades:true`, all questions auto-graded, so each attempt's
grade is posted on submit) and was left alone. A test with a manually
graded question would behave like CSCI 1101's. For new tests: all in `as`.

### A hidden gradebook column hides the student's whole results page

Found in Student Preview, 2026-09-15. `bb.assessment` used to create its
columns with `gradingColumn.visible:false`, the gradebook's *hidden from
students* state (the crossed-out icon in the Gradebook list). For such a
test the student submits, then sees no attempt, no grade and no
*Assessment Results* rows at all, just "Start attempt 1" again; the
instructor's public API answers `403 You do not have permission to access
grade column` and lists only the preview user's attempt. Fix:
`PATCH I/gradebook/columns/{id} {visible:true}` (200; the same via
`PATCH P2/gradebook/columns/{id} {availability:{available:'Yes'}}`).
`bb.assessment` now creates columns visible. Flipping `visible` inside the
content item's `contentDetail` PATCH is refused (`403 not authorized to
modify the GradableItem's visible to students flag`). Verified after the
fix: the preview student saw `1 / 9`, all four result rows "Available
now", and the attempt with the correct answer marked and the feedback
text under each question. A column for marks not yet released (a paper
quiz) stays hidden on purpose.

### "Formative assessment" is a column field, not a deployment setting

Copying `deploymentSettings` from one check to the next carried every row
of the panel except this one: a configured check's column has
`formativeIndicator:'FORMATIVE_VISIBLE_TO_STUDENTS'` (`isFormative:true`,
the panel's *Formative assessment* plus *Display formative label to
students*), a new test has `'NOT_FORMATIVE'`. Copy
`gradingColumn.formativeIndicator` along with `aggregationModel`. It is a
label only (the panel says so: "This is not automatically excluded from
any grade calculations"). Rule on both courses (the user, 2026-09-15):
every knowledge check, practice drill and replay is
`FORMATIVE_VISIBLE_TO_STUDENTS`.

### Attempts and the kept grade

**Attempts to grade** offers only First / Last / **All attempts** - there is
no "Highest" in that list. Choosing *All attempts* reveals a second select,
*Final grade calculation*, whose options are Average / **Highest** / Lowest
grade. That pair is how "three attempts and the best one is kept" is
expressed; it lands in the gradebook column as
`grading.scoringModel:'Highest'` and `gradingColumn.aggregationModel:'HIGHEST'`.

### The text students read on a test's page

- **It is the content item's `description`** (public API
  `GET P/contents/{id}?fields=description`), shown under *Description* on
  the details page before *Start attempt*. Found in Student Preview on
  2026-09-12: a check showed an older text from its `description`, while
  the `body` set by `PATCH I/contents/{id} {body}` did not appear there.
  **`PATCH P/contents/{id} {description:'plain text'}` (public API)
  persists on a test item.**
- **The assessment `description`** - `PATCH I/assessments/{A}` is refused
  for a test (`Only question pool assessments or ultra assignments can be
  modified`), PATCHing it inside the content item's `contentDetail`
  returns 200 but does not persist, and typing it in the settings panel
  did not stick either.
- `PATCH I/contents/{id} {body:{rawText:'<p>...</p>'}}` persists (it was
  the route used first), but the details page does not show it. Use
  `description`.

### Two fields that resisted every route

- **`includeInCalculations`** - `PATCH P2/gradebook/columns/{id}` answers
  `400 Specification of whether or not to include columns in calculation is
  not currently supported for Ultra courses`. A 0%-weight check therefore
  still counts its points unless the course's Overall Grade is set up to
  exclude it (put such columns in a category weighted 0%).
- The assessment `description`, above.

## Assignments (`bb.assignment`, first live run 2026-09-10)

`bb.assignment(title, {parent, possible:20, due, after})` returned 201 with
the same shape as a test: `assessment.subtype:'Assignment'`, column in the
Assignment category at the given points, `aggregationModel:'LAST'`
(= "Last attempt"). Defaults in `deploymentSettings`: `attemptCount:1`,
`isDueDateEnforced:false` (late work accepted), `allowFileSubmission:true`,
**`allowTextSubmission:true`**. Setting `allowTextSubmission:false` by the
same whole-`contentDetail` PATCH persists, which makes it file-upload only.
Unlimited attempts is `attemptCount: -1` (the interface's *Attempts allowed*
select offers 1-10 and `number:-1` Unlimited); with it the *Grade using*
select becomes First / Last / All attempts, default Last. Set in the
interface on 2026-09-10; `-1` by PATCH is verified on tests, untried on an
assignment.

**The student-facing text of an assignment is `assessment.instructions`**,
the page's *Instructions* editor, not the content item's `body`.
`PATCH I/assessments/{A} {instructions:{rawText:'<p>...</p>'}}` works for
an Ultra assignment (200, reads back in full) - the refusal quoted above is
for tests only.

## Questions

`POST I/assessments/{A}/questions?columnId={col}` — the `columnId` query
matters for tests (it re-totals the column); omit it for a bank.
`bb.question(A, q, col)` adds the shared fields. `GET .../questions/{q}`
then `PATCH` with the whole object edits (a partial PATCH 400s; PUT is
405): `bb.editQuestion(A, q, changes)`. The server's list of types:

`aiChat, calculated, eitherOr, essay, fib, fileResponse, fimb, hotspot,
jumbledSentence, matching, multipleChoice, multipleanswer, numeric,
opinionScale, ordering, pageBreak, presentation, questionBlock, quizBowl,
randomBlock`

`fib`, `ordering`, `randomBlock` answer "Read only question type" — the
Ultra front end uses `fimb` and `questionBlock` instead. Verified payloads
(all share `courseId, assessmentId, positionAfter:'end'|<questionId>|'start',
points, correctResponseFeedback:{rawText:''}, incorrectResponseFeedback:{rawText:''},
isAutoGraded:true, extraCredit:false`):

| Type | Builder | Extra fields |
|---|---|---|
| Multiple choice / answer | `bb.mc(text, [[opt, correct], …], points)` | `questionType:'multipleanswer'`, `questionText:{rawText:'<p>…</p>'}`, `answers:[{answerText:{rawText:'<p>…</p>'}, correctAnswer:true}, …]`, `singleCorrectAnswer:true`, `answerSelectionLimit:1`, `answersCount:N` |
| True/False | `bb.tf(text, answer)` | `questionType:'eitherOr'`, `questionText`, **`answer:true|false`** — the `answers` array is ignored; the type is always created with `answer:true` unless you send the field |
| Essay | `bb.essay(text, points)` | `questionType:'essay'`, `questionText`, `isAutoGraded:false` |
| Fill in the blank | `bb.fib(text, {'BLANK-1': ['x', …]})` | `questionType:'fimb'`, `questionText.rawText` with `<a data-bbtype="customClass" data-bbfile="{&quot;className&quot;:&quot;fimb-answer-value&quot;}">[BLANK-1]</a>` where the blank goes, `answers:[{ident:'BLANK-1', answerValues:[{evaluationType:'EXACT'|'CONTAINS', value, caseSensitive:false}, …]}]`, `setPointsOnAnswers:false`. **No literal `[` `]` anywhere in the text** (`qti.md`) |
| Text block | `bb.text(html)` | `questionType:'presentation'`, `questionText`, `points:0` |
| Question pool | `bb.pool([bankId], n, pointsEach, A)` | `questionType:'questionBlock'`, `numOfQuestionsToChoose:N`, `numOfAvailableQuestions:M`, `pointsPerQuestion:P`, `questionSelectionDetails:{selectAll:true, searchCriteria:{assessmentIds:[bankId,…], categoryIds:[], questionTypes:[…], assessmentTypes:['Pool'], excludeSubtypes:['KnowledgeCheck'], q:'', excludeAssessmentIds:[A]}}` — draws N random questions from the bank(s) per attempt |

Matching and numeric were tried and rejected with hints ("must contain at
least 1 prompt", "answer value must be provided") — shapes not captured;
capture them from the interface when needed. `pageBreak` and `hotspot` not
tried. A test with API-made questions renders and re-totals correctly in
the interface.

## A timed, one-way, access-coded quiz (NLP Quiz 1, 2026-09-23)

Everything below was set on a live test, read back, and taken in Student
Preview.

- **Access code**: `deploymentSettings.isPasswordRequired:true` +
  `password`. **A code written by API is refused when a student starts**:
  `password:'ABC123'` read back unchanged, `POST .../assessments/{A}/checkpassword`
  answered 200, then `POST .../gradebook/columns/{col}/attempts` (whose body
  carries a hashed `toolAttemptDetail.password`) answered 401, "Incorrect
  code". Generate the code in the settings panel instead (*Access code* →
  *Refresh Code*, then the panel's **Save**; the sub-panel's own Save sends
  nothing): it stored `password:'111111'` and that code worked. Read the
  code back from `password`.
  **The switch generates a code by itself** (NLP Quiz 2, 2026-09-24): turning
  *Access code required* on showed a masked six-digit code at once; the
  sub-panel's Save, then the main panel's Save, stored it
  (`password:'222222'`, read back). No *Refresh Code* click was needed.
  The switch is `#access-code-switch`, missing from the snapshot; a plain
  `click()` on it works.
  **NLP Quiz 3, 2026-10-02:** after that `click()` the panel showed only an
  *Add access code* link; a trusted click on it opened the sub-panel with
  the switch already on and a masked code, then trusted *Refresh Code*,
  the sub-panel's Save and the main panel's Save stored it
  (a six-digit `password`, `isPasswordRequired:true`, read back). Saving the
  main panel closed it by itself; no Close click was needed.
  **NLP Quiz 3, 2026-10-16 (code already on):** the details page's
  *Access code required* link (trusted click) opens the sub-panel directly
  (`…/assessmentSettings?…&subpanelId=accessCode`); trusted *Refresh Code*,
  the sub-panel's Save, then the main panel's Save (which then shows)
  stored a new six-digit `password`. A test copied by a whole-`contentDetail`
  PATCH (Quiz 4) showed only *Add access code*; after the trusted click on
  it the switch was off, a plain `click()` on `#access-code-switch` turned
  it on, then Refresh Code and both Saves as above. The code was
  regenerated on a quiz whose settings had since been PATCHed by API,
  since a code that went through an API write is not known to work.
- **No backtracking**: `isBacktrackingProhibited:true` with
  `deliveryType:'Item'` - the attempt shows Continue and no Previous.
- **Timer**: `timeLimit:20, timerCompletion:'HARDSTOP'` ("Automatic
  submission"; a *Start the Timer?* dialog opens the attempt).
- **Late start blocked, late submit allowed**: `isLateAttemptCreationDisallowed:true`,
  `isDueDateEnforced:false`, so a timer running past the due date still
  submits.
- **Score now, answers later is not possible in `as`**: `as:{options:['SCORE']}`
  is refused (`bb-assessment-feedback-settings-cannot-change`: "Feedback
  option USER_ANSWERS must be enabled in order to save other feedback
  options"), and `feedbackSettings:{}` is ignored. Put every option in
  `add` (after due date): the grade still shows on submit ("1 / 18" in
  preview, from the auto-posted column) and the page says "Submission
  hidden - visible after due date".
- **Partial and negative credit on multiple answer** is per question, on the
  bank's questions, and a pool keeps it: `allowPartialCredit:true`,
  `allowNegativeScoreForIncorrectAnswers:true`, `allowNegativeOverallScore:false`,
  and on each answer `partialCredit`: correct ones positive and adding up
  to at least 100 (33.33 × 3 = 99.99 is refused: make one 33.34), wrong
  ones negative (refused unless `allowNegativeScoreForIncorrectAnswers` is
  true). PATCH the whole question with every text object reduced to
  `{rawText}` and each answer's `answerFeedback` removed (else 400 "Answer-level
  feedback cannot be provided..."). Students see "This assessment contains
  questions that allow partial and negative credit" at the start.
- **A pool block does not say which bank it draws from on read-back**
  (NLP, 2026-09-29): `GET I/assessments/{A}/questions/{blockId}` returns
  `questionType, pointsPerQuestion, numOfQuestionsToChoose,
  numOfAvailableQuestions` and tags, no `questionSelectionDetails`. Check
  the draw and the total on the test's page ("Questions 1-6, pool") or by
  taking it in Student Preview; the bank id is only what you sent.
  **But the block's questions can be listed** (PP1, 2026-10-04):
  `GET I/assessments/{A}/questions/{blockId}/questions` returns the
  questions the pool draws from, under **the bank's own question ids**
  (not copies). An in-place edit of a bank question (`bb.editQuestion` on
  the bank) shows there at once, so a pool test needs no edit of its own;
  a fixed test built by `bb.copyQuestions` holds copies and does.
- **`bb.pool` writes `numOfAvailableQuestions: n`** (the draw); the
  reference above says it is the bank size. Set it to the bank size after
  building (`pl.numOfAvailableQuestions = M`); the interface then reads
  "10 of 30 questions in this pool".

- **Pointing a pool at a new bank** (NLP midterm practice, 2026-10-17, a
  test with no attempts): there is no field for it (the block does not
  even read back its bank), so add a second block with
  `bb.question(A, bb.pool([newBank], n, 1, A), col)`, then
  `DELETE I/assessments/{A}/questions/{oldBlock}?columnId={col}` (200), and
  PATCH the new block's `numOfAvailableQuestions` to the bank size. The
  column's `possible` stays right, every other setting and the release
  rule are untouched, and `GET .../questions/{newBlock}/questions` lists
  exactly the new bank's ids.
- **Is a bank still used?** Scan every test: for each `questionBlock` in
  `GET I/assessments/{A}/questions`, list `.../questions/{block}/questions`
  and look for the bank's question ids (51 tests in one 60 s call). Fixed
  tests made by `bb.copyQuestions` hold copies and never match, so a bank
  behind only those can go. `DELETE I/assessments/{bank}` → 200, then 404.

- **One bank, two pools by title** (PP1 practice midterm, 2026-10-18): the
  pool's `searchCriteria.q` is a text filter that sticks.
  `bb.pool([bank], 1, 0, A, 'P5a')` (the fifth argument, since bb.js
  2026-10-18) made a block whose `.../questions/{block}/questions` listed
  exactly the six questions titled `P5a · …`, and `'P5b'` the other six;
  the block read back `numOfAvailableQuestions:6` by itself. So "one P5a
  and one P5b" needs no second bank. Before 2026-10-18 `bb.pool` turned
  0 points into 1 (`p || 1`); a block PATCHed to `pointsPerQuestion:0`
  takes it (202) and the column re-totals.

### Respondus LockDown Browser on a test (2026-11-25)

LockDown is a proctoring service (with its own service id on the
instance, `<svc>` below), not an LTI tool, and no API turns it on: it is
set in Respondus's own dashboard.

- **Route:** test page → *Settings* → *Assessment security* → **LockDown
  Browser Dashboard**. Ultra shows it in a panel whose frames are
  cross-origin (a Respondus `respondus2.com` host), so neither snapshot nor
  evaluate reaches it. Instead navigate an own tab straight to
  `https://<host>/webapps/assessment/controller/proctoring/launchProctoringSettings?proctoring_svc_id=<svc>&course_id=<C>&content_id=<contentId>`:
  it redirects top-level to the Respondus dashboard, which is then
  same-origin with its frames. The list lives in the iframe
  `dashboard_async_task.do`: each test is `tr#ex_<key>` with the title in a
  `td`; `td.popup a` (the chevron) opens `#popup`, whose *Settings* link
  loads the settings form into one of that iframe's ~190 nested frames
  (`examsettings.do`; find the frame whose document has
  `#ldbEnabledTrue_<key>`). Plain `click()`s work throughout.
- **Form ids:** `ldbEnabledTrue_<key>` / `ldbEnabledFalse_<key>`;
  `#ldbAdvancedSettingsToggle`; `ldbRequiredForFeedback_<key>`,
  `#lockIntoLDB`, `#allowExternalDomains`, `#enableCalc` with
  `#basicCalc` / `#scientificCalc`, `#enablePrint`; buttons *Save + Close*,
  *Cancel*. **Choosing Require ticks "Require LockDown Browser to view
  post-exam feedback and results" by itself**: untick it unless wanted.
  No exam-password field appeared on this instance.
- **Read-back:** the row then reads "Required"; the content item reads
  `deploymentSettings.isSecureBrowserRequiredToTake:true` (+ `…ToReview`),
  `proctoringServiceHandle:'rs-lockdown'`, `proctoringServiceVendor:
  'Respondus'`, `proctoringDownloadUrl`; public
  `contentHandler.proctoring.secureBrowserRequiredToTake:true`. Nothing
  else in `deploymentSettings` changed, and `isPasswordRequired` stayed
  false. The outline shows "Proctored".
- **Student Preview in Chrome cannot take it:** *Start attempt* opens
  "Secure Assessment: You need LockDown Browser to open this assessment"
  and no attempt is created. So a release rule that depends on an attempt
  at a LockDown test cannot be exercised in preview.
- Respondus **Monitor** (webcam) needs a licensed seat; the instructor
  had none (2026-11-25).

### A manually graded question hides every result (PP1, 2026-10-18)

A test with one essay in it, **even at 0 points**, is "Not graded" after
every attempt until someone grades it: Student Preview showed *Not
graded*, `Grade: undefined out of 32`, every question *Not graded*, no
question feedback at all (the essays' model answers included) and no
score, although `as` held every option. The attempt page says so itself:
"If a manually graded question has been added to your assessment,
results won't be released until grades are posted." (Correct-answer marks
did show.) Unlimited practice attempts cannot be graded by hand, so for
a self-marked writing task use an **auto-graded 0-point question**
instead: a multiple choice whose text is the task and whose
correct/incorrect feedback is the model answer, with two options
("I have written my answer, on paper or in VS Code." correct, "I skipped
this question." wrong). One option is refused (`400 ... at least two
items`). After that swap the same attempt read `13 / 32` at once, Part 5
`CORRECT 0/0` with the model answer, code indented, under *Feedback*.
The trade-off: no answer box in Blackboard.

## Question banks

A bank is an assessment of type `Pool`: `POST I/assessments {title, type:'Pool'}`
(`bb.bank`). Questions go in with the same call as above, no `columnId`.
List: `GET I/assessments?types=Pool` (`bb.banks()`); delete:
`DELETE I/assessments/{bank}` (200). The interface manages them at
`/ultra/courses/C/outline/banks`, where it also imports from QTI 2.1 or
from a file and can auto-generate questions (2026-09-07). Nothing about
banks is in the public API.

The normal route is a question file → `make_qti.py` → `bb.importQtiFromLocal`
→ `bb.verifyBank` (`qti.md`); `bb.question` stays as the fallback and for
edits.

## Copying a bank's questions into a test

For a fixed-order test (not a pool): `bb.copyQuestions(bank, testAssessment,
column, {replace:true})`. What it does, and why: `GET I/assessments/{bank}/questions`,
sort by `position`, `POST` each to the test with `?columnId=`. Two things
the GET returns make the POST fail: every text object carries the bank's
`webLocation`/`fileLocation` (`409 Failed processing embedded links in
question text`), so every `{rawText, displayText, webLocation,
fileLocation}` is reduced to `{rawText}`; and each multiple-choice answer
carries an empty `answerFeedback` while `showAnswerOptionFeedback` is false
(`400 Answer-level feedback cannot be provided when optionFeedback is not
enabled`), so it and the answer `id` are dropped, with `id`,
`assessmentId`, `position`, `permissions`, dates. Code survives as one
`<pre>` per line. Afterwards run `bb.verifyBank(testAssessmentId,
expectPath)` on the test.

## A test that already has attempts

- **Adding a question is refused**: `403 Question could not be created
  with existing attempt(s)`. So "copy the new questions in, delete the old
  ones" cannot work once any student has started. Confirmed again on
  2026-09-29 (NLP Practice 2, 20 attempts): growing a fixed-question
  practice test in place is impossible once it has attempts. The bank
  behind it grows fine (POST the new questions into the bank, no
  `columnId`); the test needs a new test, or a test built from the start
  as a pool of the bank (a pool should follow the bank as it grows; not
  yet tested on a test with attempts).
- **Editing a question is accepted** and leaves the scores alone:
  `bb.editQuestion(test, q, {questionText})` → 200, no attempt score moved.
- A fill-in-blank that lost a blank takes `{questionText, answers}` with
  the answers reduced to `{ident, answerValues:[{evaluationType, value,
  caseSensitive}]}`: `202`, scores unchanged then and 12 s later.
- **A pool's draw can be changed in place**, attempts or not (PP1
  replays 1-10, 2026-10-01, three with attempts):
  `PATCH I/assessments/{A}/questions/{pool}?columnId={col}` with
  `{questionType:'questionBlock', pointsPerQuestion:1,
  numOfQuestionsToChoose:10, numOfAvailableQuestions:10}` → 200. The
  column's `possible` re-totals at once (6 → 10); old attempt scores do
  not move, so an old 6/6 now reads 6/10.
- **Feedback on a fill-in-blank** can be set in place with
  `bb.editQuestion` (correct and incorrect feedback): read back equal.
  The save strips Blackboard's `<!-- bbMLEditorVersion -->` comment from
  the question text; students see no difference.
- **Feedback on a multiple-choice question** (2026-10-04, PP1, 28
  questions): sent back as read, the PATCH answers `400 Answer-level
  feedback cannot be provided when optionFeedback is not enabled`, because
  every answer carries an empty `answerFeedback`. Drop it (answer `id`s
  kept) and the PATCH is 200, answers and correct positions unchanged.
  `bb.editQuestion` does this since `2026-10-04`. `**bold**` in questions
  imported before make_qti's `<strong>` change (0090b0e) shows literally;
  the same PATCH fixes it, and `verifyBank` against a rebuilt expect file
  flags the fib texts until it is done.
- Export the student activity first (`gradebook-and-calendar.md`).
