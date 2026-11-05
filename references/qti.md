# Question files, QTI 2.1 and question banks

The route for every bank: a plain-text question file in the course repo
(`blackboard/kc/`, `blackboard/practice/`, `blackboard/quiz/`) →
`make_qti.py` → a QTI 2.1 zip plus a `.expect.json` → `bb.importQtiFromLocal`
→ `bb.verifyBank`. No file picker, no human.

```bash
python ~/.claude/skills/blackboard-ultra/scripts/make_qti.py blackboard/kc/01-getting-started-with-c.md
```

```js
await bb.importQtiFromLocal('blackboard/kc/01-getting-started-with-c.qti.zip')   // finished task
await bb.banks()                                   // find the new bank's id by its title
await bb.verifyBank(bankId, 'blackboard/kc/01-getting-started-with-c.expect.json')   // {ok, problems:[]}
```

The generator prints every blank it found per fill-in-blank question; read
that output, a stray blank shows there. `verifyBank` also works on a
test's assessment id (after `bb.copyQuestions`).

## Question file format

```
# KC01 bank · Getting started with C

## (mc) Ambiguity
Question text. Blank lines make paragraphs. `code` becomes monospace.
A fenced code block becomes one <pre> per line.
* the correct option
- a wrong option
- a wrong option
- a wrong option
> Feedback. Students see it as soon as they submit, whatever they answered.

## (tf)
A statement to judge.
* True
- False
> Why.

## (ma, 2) Several correct, all-or-nothing
Pick every true statement.
* correct
* also correct
- wrong

## (fib)
In C, `7 / 2` evaluates to [3].

## (essay, 3) Title for the gradebook
An open question. No options.
```

- `# ` line: bank title. The courses use `KCnn bank · <title>` so the banks sort.
- `## (type, points) title`: type defaults to `mc`, points to 1, title to
  "Question N". Types: `mc` one correct; `ma` several correct; `tf` exactly
  the options True and False; `essay` no options; `fib` blanks in square
  brackets, alternatives split by `|`. The title is kept on import and
  shown in the interface's question list, so it is worth writing well.
- **No list markup (PP1, 2026-10-18).** Consecutive text lines join into
  one `<p>`, so a numbered list written one item per line (`1. ...`,
  `2. ...`) shows as one run-on paragraph. Put a blank line between the
  items: each becomes its own `<p>`, one line per item for the student.
  An imported bank is fixed in place with `bb.editQuestion(bank, q,
  {questionText:{rawText}})` (`</p> \n <p>` before each ` N. `): options,
  answer ids, points and feedback stay; a pool on the bank serves the new
  text at once (checked in Student Preview).
- `*` marks a correct option, `-` a wrong one. An option may continue on
  the next line. Blackboard ignores QTI `shuffle`, so vary the correct
  option's position by hand in the file.
- `>` lines are feedback. Blackboard has **one feedback for a right answer
  and one for a wrong answer**, not one per option; the file has one text
  and it is used for both, so write it as "why the right answer is right"
  (and, where useful, why the tempting wrong one is wrong), not "well done".
  The parser drops `>` and one space, so a fenced block on `>` lines
  (``> ```c``, the code, a closing ``> ``` ``) becomes `<pre>` lines with the indentation kept,
  as in question text (since 2026-10-18; before, every `>` line was
  stripped and code in feedback lost its indentation).
- **`essay` feedback** is written since 2026-10-18, in the same two
  `modalFeedback` blocks as the other types, with no `responseProcessing`
  (like `fib`). Blackboard's export sample had no essay with feedback, so
  this shape is not copied from an export. **Verified on import
  (PP1, 2026-10-18)**: all 12 essays of a bank came in as `essay`,
  `isAutoGraded:false`, with the feedback in both
  `correctResponseFeedback` and `incorrectResponseFeedback`, `<pre>` lines
  and their `&nbsp;` indentation intact. But students never see it on an
  ungraded attempt: an essay in a test holds back every result until it is
  graded (`assessments.md`, "A manually graded question hides every
  result").
- **A `fib` question cannot contain a literal square bracket** anywhere,
  backticks included: Blackboard reads every `[...]` as a blank (below).
  No C array syntax, regex class or Python list inside a fib; reword.
- Inline markup in question text, options and feedback: `` `x` `` becomes
  `<code>`, `**x**` becomes `<strong>` (since 2026-10-01; before that the
  asterisks reached students raw). Code spans are set aside first, so
  `` `int **p` `` keeps its asterisks; bold may contain code. Banks built
  before the fix still show `**` on Blackboard (PP1 KC01-10, practice
  01-26; left as they are, on the user's word).
- **Points are not honoured on import, for any type** (PP1, 2026-10-18):
  `mc` at 3 and 6 points and `essay` at 0 all came in at 1 point, as `fib`
  always did. `verifyBank` then flags every question's points and nothing
  else. Harmless when the test draws through a pool (the pool's
  `pointsPerQuestion` decides); for a fixed test set the points after
  `bb.copyQuestions`.
- Verified on import: `mc`, `fib`. Not yet: `tf`, `ma`, `essay` (end of
  this file).
- The language and design rules for the questions themselves (difficulty,
  pool size, wording for the audience) are the course's: its `CLAUDE.md`,
  `ASSESSMENT.md` and `blackboard/kc/README.md`.

# Findings behind the format

Findings from one export, 2026-09-07: the user exported a question bank
from a course they can edit (`examples\ExportFile_sandbox_2026_20260907102334.zip`
in the NLP repo; `examples\` is git-ignored there, so the file lives on disk
and the Drive mirror only). Question banks → the bank's menu → Export.

## What Blackboard writes

A plain IMS content package, nothing Blackboard-specific in the layout:

```
imsmanifest.xml                    manifest: schema "QTIv2.1", one resource per file
qti21/question_bank00001.xml       assessmentTest: the bank, title + ordered assessmentItemRefs
qti21/assessmentItem00001.xml …    one assessmentItem per question
csfiles/home_dir/                  empty folder (attachments would go here)
```

- The bank's title is the `assessmentTest`'s `title`. It has one
  `testPart` (`nonlinear`, `simultaneous`) and one hidden
  `assessmentSection` listing the items in bank order.
- Item identifiers are `QUE__<pk>_1`, the Blackboard primary key. Items
  have **no `title`** attribute.
- Every item declares three outcomes: `SCORE` (float, default 0),
  `MAXSCORE` (float, default = the points), `FEEDBACKBASIC` (identifier).
  `FEEDBACKBASIC` is the QTI 2.1 convention for `modalFeedback`, so
  Blackboard's importer speaks that dialect for feedback.
- Question text is the editor's HTML inside `<itemBody><div>…</div>`:
  `p`, `span`, `strong`, `a href`, `pre` (one per line of code, spaces as
  `&#xa0;`), `br`. So the body accepts more than BbML's document body
  does, or at least writes more.
- **All eight questions in the sample are essays** (`extendedTextInteraction`,
  `responseDeclaration baseType="string"`, `MAXSCORE` 0, no
  `responseProcessing`, no feedback). The sample therefore shows nothing
  about how Blackboard writes multiple choice, true/false, fill-in-blank,
  points on auto-graded questions, or feedback.

## What we build

`make_qti.py` writes the same package layout from a question file
(format above). It mirrors the export where the export
shows the shape (manifest, bank file, essay item, the three outcomes) and
uses **standard QTI 2.1** where it does not:

| Type | Interaction | Scoring |
|---|---|---|
| mc, tf | `choiceInteraction maxChoices="1"`, `correctResponse` one value | `responseCondition` match → SCORE = points, FEEDBACKBASIC = `correct_fb` / `incorrect_fb` |
| ma | `choiceInteraction maxChoices="0"`, cardinality multiple | same, all-or-nothing |
| essay | `extendedTextInteraction` | none (graded by hand); `>` feedback as two `modalFeedback` blocks (unverified) |
| fib | Blackboard's own shape, not standard QTI: the literal text `[BLANK-n]` where the gap is, one `textEntryInteraction` per blank *after* the text, response identifiers `BLANK-n`, every accepted spelling a `correctResponse` value and a `mapEntry` worth 100, case-insensitive | none written (the importer auto-grades it anyway) |

Feedback is two `modalFeedback` blocks with the same text, since the file
format has one feedback line per question. tf is a two-choice mc with
`shuffle="false"`; Blackboard may import it as Multiple Choice rather than
True/False, which is fine for scoring.

The generator checks each file is well-formed XML before zipping, and
writes `<name>.expect.json` beside the zip: per question the type, title,
points, option count and correct positions, and for a fib the visible
text with its `[BLANK-n]` markers and the spellings per blank.
`bb.verifyBank(bankId, 'blackboard/practice/01-terminal.expect.json')`
compares the imported bank with it and lists every difference. Both came
from the NLP course on 2026-09-15, where the check ran clean on twelve
banks (and failed, as it should, against the wrong file); on CSCI 1101 it
ran clean the same day on the eight re-imported practice banks and on
Practice tests 1–8 after their repair (see "The `fib` shape" below).

## What the import actually did (2026-09-08)

`kc\01-what-is-nlp.qti.zip` was imported at Question banks → Import from
QTI 2.1 package and every question read back through
`GET I/assessments/{bank}/questions`. **The generator's multiple choice is
correct as written; nothing in `make_qti.py` needed changing.**

| Checked | Result |
|---|---|
| Package accepted | yes, no warnings |
| Bank title | taken from the `assessmentTest` title, `·` and all: `KC01 bank · What is NLP` |
| Question type | all ten `multipleanswer` with `singleCorrectAnswer:true`, `answerSelectionLimit:1` — Ultra's Multiple Choice |
| Answers | four each, exactly one `correctAnswer:true`, and it is the right one (positions 1,3,2,4,4,2,3,4,4,3, i.e. the file's order is kept) |
| Points | 1 each, `isAutoGraded:true`, `extraCredit:false` |
| Feedback | both `correctResponseFeedback` and `incorrectResponseFeedback` carry the `>` line |
| Item `title` | **kept**, and shown in the interface's question list — so the `##` heading in the `kc\*.md` file is worth writing well |
| Option order | `showAnswersInRandomOrder:false`; QTI `shuffle` is ignored, which is why the file varies the correct option's position by hand |
| Body markup | text comes back wrapped as `<!-- {"bbMLEditorVersion":1} --><div><p>…</p></div>` |

**Not verified then: `tf`, `ma`, `fib`, `essay`.** `fib` was imported on
2026-09-15, found broken, fixed and verified the same day (next section).
`tf`, `ma` and `essay` are still unverified: the NLP repo's
`kc\import-test.md` was built but never imported. Import its zip before
first using one of the three.

## The `fib` shape — found on the NLP course 2026-09-15

fib was once called verified because one practice question "imported
correctly" on 2026-09-12. That question has its one blank at the very end
of the text, which is the one shape the fault leaves intact: **a gap-last
question passing proves nothing about gaps in the middle.** On the NLP
course the eight practice banks were read back after import and **the
answers came through, the gap position did not**:

1. **Blackboard throws away where the blank was.** On import every
   `textEntryInteraction` is removed from the text and a single anchor
   `<a data-bbtype="customClass" …>[BLANK-1]</a>` is appended *after* the
   text, whatever the number of blanks. The bank view shows the text with
   a hole where the gap was. So a question reads right only when its one
   gap was the last thing in the text.
2. **The generator treated every `[...]` in a fib as a blank**, backticks
   included, so a literal bracket became an extra blank. That is the
   platform's rule too, it turns out (below), so the generator keeps it
   and now says so.

**What Blackboard exports for a fib.** Two hand-made questions (a gap in
mid-word, `colo[BLANK-1]r`; two gaps) were exported from a scratch bank
and the zip read:

```xml
<responseDeclaration cardinality="single" baseType="string" identifier="BLANK-1">
  <correctResponse><value>u?</value></correctResponse>
  <mapping><mapEntry mapKey="u?" caseSensitive="false" mappedValue="100.0"/></mapping>
</responseDeclaration>
<!-- several spellings: cardinality="multiple", one <value> and one mapEntry each -->
<outcomeDeclaration identifier="SCORE" …/> <outcomeDeclaration identifier="FEEDBACKBASIC" …/> <outcomeDeclaration identifier="MAXSCORE" …/>
<itemBody>
  <div><p>The colour pattern is colo<a href="">[BLANK-1]</a>r and it matches two spellings.</p></div>
  <p><textEntryInteraction responseIdentifier="BLANK-1"/></p>
</itemBody>
```

So the gap's position is the **literal text `[BLANK-n]` in the body**, the
interactions sit after the text, and the response identifiers are the
blank names. The importer keys on the `[BLANK-n]` text alone (the
export's `<a href="">` wrapper imports as an empty anchor left beside the
blank; bare text imports clean). `make_qti.py`'s `fib_item` now writes
that: bare `[BLANK-n]` text, interactions after, no `responseProcessing`,
like the export. Four probe shapes were imported and read back on the
NLP instance: gap in mid-word, two gaps, a gap inside a `<pre>` line with
two spellings, gap at the end — all in place.

**A fill-in-blank text cannot contain a literal square bracket.** The
platform, not the generator: `bb.fib` with `[tT]he` in the text gets
`400 There is no answer for the blank tT`, and so do `&#91;tT&#93;` and
`<code>[tT]he</code>`. Blackboard reads every `[...]` as a blank,
wherever it is. So the generator does the same, rejects an unmatched
bracket or an empty answer, and prints every blank it found per fib
question so a stray one is seen at build time. All seventeen CSCI 1101 files
built clean under the new rule on 2026-09-15 (no C question uses `[]`
array syntax inside a fib; keep it that way, or reword).

**Points on a fib are not honoured**: a `(fib, 2)` probe came in as 1
point, `MAXSCORE` notwithstanding. Every drill here is 1 point.

**What this meant on CSCI 1101, and the repair (2026-09-15).** 35 of
the 51 fib questions in its `practice\` have their gap before the end of the
text, so the eight practice banks imported on 2026-09-12, and Practice
tests 1–8 that copied their questions, held them with the gap missing.
The banks were re-imported and verified and the old ones deleted. The
tests could not be rebuilt the NLP way, because students had attempts:

- **A test with attempts refuses a new question**: `POST` answers `403
  Question could not be created with existing attempt(s)`.
- **It accepts an edited one.** `bb.editQuestion(test, q, {questionText})`
  with the bank question's text: 200, and no attempt score moved. The
  accepted spellings had survived the bad import, so the text was all
  that needed changing.
- **A question that lost its second blank** (two gaps, only `BLANK-1`
  came through) takes `{questionText, answers}` with the bank's answers
  reduced to `{ident, answerValues:[{evaluationType, value,
  caseSensitive}]}`: `202`, scores unchanged then and 12 s later.

Student activity was exported before any of it (CSCI 1101 `LOG.md` phase 24;
`gradebook-and-calendar.md` has the export recipe).
`verifyBank` also works on a test's assessment id and is whitespace-blind
in the fib text check, since Blackboard puts a space between `<pre>` lines.

## Importing without a human at the file picker — solved 2026-09-15

The import is **two calls** on the internal API, and both are scriptable.
The missing field turned up in the UI's own export request
(`POST I/exports {cxAction:'CX_ACTION_EXPORT', includeItems:['pool_…'], isQTI21Package:true}`),
and the import takes the same field:

```js
// 1. upload -> a Blackboard file-store token
const fd = new FormData(); fd.append('file', blob, 'x.qti.zip');
const up = await bb.post('/learn/api/v1/files', fd);   // 201
// up.json = { fileLocation: 'BB%3FBB_…', webLocation, fileName }

// 2. import it -> 201, a scheduled task {taskId, taskStatus:'WAITING'}
await bb.post(bb.I + '/imports?fileLocation=' + encodeURIComponent(up.json.fileLocation) +
                     '&fileName=' + encodeURIComponent('x.qti.zip'),
              { cxAction: 'CX_ACTION_IMPORT', isQTI21Package: true })
// 3. poll GET /learn/api/v1/scheduledTasks/{taskId}/ until taskStatus is COMPLETE (a second or two)
```

`bb.importQti(blob, name)` and `bb.importQtiFromLocal('blackboard/practice/01-terminal.qti.zip')`
(with `serve_local.py` running from the course repo's root) do the three steps
and return the finished task; the bank's title is the package's
`assessmentTest` title, so find its id with `bb.banks()` afterwards.
Eight banks went in this way in under a minute on the NLP course. The
earlier guesses (`action`, `contentExchangeAction`, `type` …) all
answered `400 Invalid Content Exchange Action : null`; the field is
`cxAction`. The file picker, which the browser bridge cannot drive, is
no longer needed.

Export is scriptable too: `bb.exportQti(bankId)` posts the export, polls
the task and returns the zip's `openUrl` under `/bbcswebdav/…`. Fetch it
with `XMLHttpRequest` (page `fetch()` fails on that path), same-origin
cookies. On this instance the task ends `COMPLETE_ERRORS` with "Failed to
create Foundations archive" and the QTI files are still all there; the
log file inside the exported zip shows the cause, a NullPointerException
in the badge service (2026-09-15).

## A `%xx` in a question title is URL-decoded (CSCI 1101, 2026-10-17)

A question titled `L1 · Why %4d` (from the `## (mc) L1 · Why %4d` line)
came out of the import as `L1 · Why M`: `%4d` is a valid percent-escape
(0x4D = `M`). Only the **title** is hit; the same `%4d` in question text,
options and feedback survived untouched. `verifyBank` catches it as a title
mismatch. The title cannot be repaired by API either: `bb.editQuestion`
with `%4d`, `%254d` or even `%25254d` all read back `M` (the server decodes
until nothing is left to decode). What stuck was U+FF05 (fullwidth `％`):
`L1 · Why ％4d`. Avoid `%` followed by two hex digits in titles (`%d`,
`%s`, `%c` are safe; `%4d`, `%2f`, `%10` are not), or write it as
`％` in the md before `make_qti.py`. Question titles show to the instructor
(and in the gradebook's question analysis), not on the student's attempt.

## Still to verify

fib is verified (above). The three types the courses do not use yet:
import the NLP repo's `kc\import-test.qti.zip` (`bb.importQtiFromLocal`)
and record:

1. tf: imported as True/False or as Multiple Choice.
2. ma: all-or-nothing or partial credit; points 2.
3. essay: done 2026-10-18 (PP1 practice midterm): imports as `essay`,
   feedback arrives, points become 1; results stay hidden until graded.

If one comes through wrong, the fix is one export away: make a question of
that type by hand in a bank, export it (`bb.exportQti`), and copy
Blackboard's own shape into `make_qti.py`. That is cheaper than guessing.
