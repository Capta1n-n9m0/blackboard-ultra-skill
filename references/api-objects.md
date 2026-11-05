# What each API can make

`C` = the course id (`bb.C`). `P` = `/learn/api/public/v1/courses/C`
(`bb.P`), `P2` = the same under `v2` (`bb.P2`, gradebook), `I` =
`/learn/api/v1/courses/C` (`bb.I`, internal). Ids quoted in examples are
from the two ADA courses of Fall 2026 and are examples only.

## Two APIs

- **Public** `/learn/api/public/v1/...` (gradebook is `v2`). Documented at
  developer.anthology.com. Prefer it.
- **Internal** `/learn/api/v1/...`, what the Ultra front end itself uses.
  Same session, same XSRF header. Undocumented and version-bound, but the
  only way to make some Ultra objects. Payload shapes were read off the
  interface's own requests with the bridge's network log
  (`browser_network_clear`, do the thing in the interface,
  `browser_network_requests` with `id` for the body). **That is the method
  for anything not covered here**: do it once by hand, read the request.

## What works, by object

| Object | Call | Notes |
|---|---|---|
| Folder | `POST P/contents` or `P/contents/{parent}/children`, `contentHandler:{id:'resource/x-bb-folder'}` | nests fine; `bb.folder` |
| **Ultra Document** | folder with `contentHandler:{id:'resource/x-bb-folder', isBbPage:true}`, then **one** child `resource/x-bb-document` titled `ultraDocumentBody` with `body` | public API does it; a page may hold only one body child; edit text by `PATCH P/contents/{body} {body}`; `bb.document`, `bb.setBody` |
| Learning module | internal: `POST I/contents` with `contentHandler:'resource/x-bb-lesson'`, `contentDetail:{'resource/x-bb-lesson':{isLesson:true,isSequential:false}}` | public API rejects the handler; do **not** send `positionBefore:'end'` (400), omit position or use `positionAfter:<id>`; `bb.module` |
| Web link | `resource/x-bb-externallink` with `contentHandler.url`, **`launchInNewWindow:true`** | `bb.link`; with `false` (the API default) Ultra shows the page in an in-page frame, and a site that refuses framing (Colab, Drive) shows a broken-page icon. Fix an existing link with `PATCH P/contents/{id} {launchInNewWindow:true}` (2026-09-18) |
| File | `POST /learn/api/public/v1/uploads` (multipart, field `file`) → `resource/x-bb-file` with `contentHandler.file.uploadId` | 1.9 MB PDF: 0.55 s; `bb.uploadFromLocal` |
| Announcement | `POST P/announcements {title, body, draft}` | `draft:true` keeps it invisible; publish with `bb.publishAnnouncement(id, title, html)` - a `PATCH {draft:false}` alone **empties the body**. `announcements.md` |
| Gradebook column | `POST P2/gradebook/columns {name, score:{possible}, grading:{type:'Manual'}}` | `gradebook-and-calendar.md` |
| Grade | `PATCH P2/gradebook/columns/{col}/users/{user} {score, text, feedback}` | clear with `{score:null,text:null,feedback:null}` → status `NeedsGrading`; DELETE is 405 |
| Delete column | internal `DELETE I/gradebook/columns/{col}?onlyIfEmpty=false` | public DELETE is 409 once any grade record exists, even a cleared one |
| Calendar item | `POST /learn/api/public/v1/calendars/items {type:'Course', calendarId:C, title, start, end, location}` | delete: `DELETE .../calendars/items/Course/{id}`; limits in `gradebook-and-calendar.md` |
| Delete content | `DELETE P/contents/{id}` | deletes the subtree |
| Availability | `availability:{available:'No'}` on create | shows as "Hidden from students" |
| Timed release | **not the public API** - `availability.adaptiveRelease` is rejected outright; the rule is made in the interface | `release-rules.md`. `bb.js`'s `showFrom` option on the public-API helpers is therefore dead weight |
| QTI import | `POST /learn/api/v1/files` (multipart) then `POST I/imports?fileLocation=&fileName=` `{cxAction:'CX_ACTION_IMPORT', isQTI21Package:true}`, poll the task | `bb.importQtiFromLocal(path)`; `qti.md` |
| Test / Assignment / Form | internal `POST I/contents`, handler `x-bb-asmt-test-link` / `x-bb-asmt-survey-link` | `assessments.md`; `bb.test`, `bb.assignment` |
| Question | internal `POST I/assessments/{A}/questions?columnId=` | `bb.question`; type table in `assessments.md` |
| Question bank | internal `POST I/assessments {title,type:'Pool'}` | `bb.bank`; a test draws from it with a `questionBlock` |
| Discussion | `POST P/discussions {title, topic:{body}}` | created **visible**; hide with PATCH; `bb.discussion` |
| Journal | internal `x-bb-journallink` | `bb.journal` |
| Goal alignment | internal `PATCH I/contents/{id} {alignedGoals:[{goalId,isVisibleToStudent}]}` | goals themselves are admin-made |
| Badge | separate microservice, bearer token | `badges.md`; `bb.badge.*` |

Not creatable through either API as tried: Original-style `x-bb-blankpage`
("only supported in Original courses"), `x-bb-assignment` (Original
handler), course links to external links, `x-bb-page` / `x-bb-item`
(unknown).

What the interface's **Create** panel offers, for reference: Learning
module, Folder, Document, Link, LTI tool, SCORM package · Test, Assignment,
Form · Discussion, Journal, AI Conversation. Everything except SCORM, LTI
and AI Conversation is covered in these references.

## Getting files from disk into Blackboard

The tab cannot read the filesystem. With `serve_local.py` running from the
course repo's root (SKILL.md, boot sequence), the tab fetches
`http://127.0.0.1:8765/<repo-relative path>`, wraps the blob in `FormData`
and POSTs it to `/uploads`. `bb.uploadFromLocal('slides/pdfs/Week_01.pdf',
'Week 1 slides (PDF)', parentId, {visible:false})` does exactly that; the
file keeps its own name. Chrome only allows the local fetch because the
server answers the preflight with `Access-Control-Allow-Private-Network:
true`; without it the fetch hangs silently.

**A stale blob once (2026-09-24, CSCI 1101).** A PDF re-rendered on disk
(220 426 -> 238 557 bytes, `ls` already showed the new size) was read with
`bb.localBlob` and came back at the **old** size, although `localFetch`
sends `cache:'no-store'` and `serve_local.py` keeps no cache. The same
path with a `?v=<Date.now()>` query returned the new file. Cause not
found. So: log `blob.size` at every upload, compare it with the disk,
and when replacing a file add a `?v=` query.

After an upload read the item back and compare its size with the file on
disk: a re-rendered PDF that was not re-uploaded is the usual mistake.

**Reading the stored size (NLP, 2026-09-29).** The public attachments list
(`GET P/contents/{id}/attachments`) has no size, but the internal item has:
`GET I/contents/{id}` → `contentDetail['resource/x-bb-file'].file.fileSize`
(bytes, with `fileName`). Six PDFs/zips and a 4.26 MB zip read back
byte-exact against `ls -l`. That is the read-back to use.

**`?v=` does not go through `bb.localBlob`.** `localUrl` encodes each path
segment with `encodeURIComponent`, so `bb.localBlob('x.pdf?v=1')` asks the
server for a file literally named `x.pdf?v=1` and gets 404 (2026-09-29).
For the cache-buster above, fetch the raw URL yourself
(`fetch('http://127.0.0.1:8765/' + encodedPath + '?v=' + Date.now(), {cache:'no-store'})`)
and hand the blob to `bb.fileItem`.

**Replacing a file in place (2026-09-18).** Upload the new file to
`/uploads`, then `PATCH P/contents/{item} {contentHandler:{id:
'resource/x-bb-file', file:{uploadId}}}`: 200, and the item keeps its id,
title, description, position and visibility, with a new attachment id and
the new file's own name. It is the way to rebuild-and-repost. Deleting the
item and making a new one instead leaves the old name held, so the new file
serves as `name(1).ext`, which the PATCH also cured. The attachment's
`/download` redirects cross-origin, so the tab cannot read the bytes back;
check the attachment list and the uploaded blob's size instead.

## Getting files from Blackboard onto disk (2026-10-06, Applied Statistics, student account)

The reverse direction: pulling every slide deck, syllabus or file item of a
course to disk. Read-only, so it works from a **student** account too.

**Why the tab cannot do it.** Both download URLs of a file item redirect
cross-origin: the public `.../attachments/{att}/download` and the item's
`permanentUrl` (`/bbcswebdav/pid-…/xid-…`) go 302 → `alt-<tenant>.blackboard.com`
→ a signed S3 URL on `prod01-euc1-prod01-xythos.prod.files.blackboard.com`.
A page-side `fetch` of either ends in `TypeError: Failed to fetch` (no CORS on
the redirect); `redirect:'manual'` gives an `opaqueredirect` with no location.

**The route: list, then `browser_download`.**

1. Load `bb.js` and call `await bb.files()` (or `bb.files(folderId)`). It walks
   the outline and returns, per file item, `{id, title, folder, fileName,
   fileSize, mimeType, url, visible}`; `url` is the absolute `permanentUrl`.
   Without `bb.js`: `GET I/contents/{id}` →
   `contentDetail['resource/x-bb-file'].file.{permanentUrl, fileSize, fileName}`.
2. For each, the `chrome-agent-bridge` tool
   `browser_download({url, path: '<abs dir>/', overwrite?})`. The extension's
   service worker fetches it with the session cookie and `<all_urls>` host
   permission, so the S3 redirect is followed; the file lands under its own
   name (from S3's `content-disposition`). No tab is touched.
3. Compare each saved size with `fileSize`. Verified 2026-10-06 on two files
   (0.4 and 7.2 MB): sha256-identical to the copies the fallback below had
   fetched, and all 8 fallback files matched `fileSize`. A `text/html`
   result means a login page came back: the session expired. An `unknown
   method: downloadStart` error means Chrome runs a stale extension worker:
   reload the extension in `chrome://extensions` (a Chrome restart is not
   enough).

**Assignment and test text** is not a file:
`GET I/contents/{id}` → `contentDetail['resource/x-bb-asmt-test-link'].test.assessment.instructions.rawText`
(HTML), and the due date and points come from the gradebook column
`GET P2/gradebook/columns/{test.assessment.gradableItemId}` → `grading.due`,
`score.possible`, `grading.attemptsAllowed`.

**Fallback without `browser_download`** (older bridge build), what the first
run used: open the `permanentUrl` in a second tab with `browser_new_tab` /
`browser_navigate` (the tab ends on the S3 URL), then in that tab
`fetch(location.href)` — same-origin there — and POST the blob to a local
receiver on `127.0.0.1` that answers CORS `*` and
`Access-Control-Allow-Private-Network: true`. One navigation per file; slow
but it works.

**PDFs from these decks can be image-only.** All 7 Applied Statistics decks
had no text layer, and one had slides that were broken images inside the PDF
itself. Not a download fault: check with PyMuPDF before blaming the transfer.

## Body markup (BbML) — what a document body accepts

Tested by PATCHing one body with each fragment.

- **Accepted:** `p`, `strong`, `em`, `br`, `ul`/`ol`/`li`, `h4`, `h5`,
  `h6`, `sup`, `sub`, `del`, `img`, `code`, `pre`, `span`, `div`, `table`
  (`tr`/`th`/`td`), `a href`, `p style="text-align:center"`, `&nbsp;`,
  `&amp;`.
- **Rejected ("Invalid Blackboard Markup"):** `h1`, `h2`, `h3`, `b`, `i`,
  `u`, `s`, `blockquote`, `hr`, `a target="_blank"`, `iframe`.

So headings are `h4`+ and emphasis is `strong`/`em`. The interface's own
HTML block is stored the same way. Question text accepts more (`qti.md`).

## Discussions

Two routes, both work:

- **Public** `POST P/discussions {title, topic:{body:'<p>…</p>'}}` — no
  other fields accepted (`body`, `description`, `availability` all 400).
  **Created visible**; hide with `PATCH P/discussions/{id} {available:false}`
  (`bb.discussion` does both). It also drops a course-link item into the
  outline on its own. `DELETE P/discussions/{id}` is 405.
- **Interface route** (what Create → Discussion does): a forum item
  `POST I/contents {parentId:bb.INTERACTIVE, contentHandler:'resource/x-bb-forumlink',
  title, isAvailable:false, visibility:'HIDDEN', contentDetail:{'resource/x-bb-forumlink':{title}}}`
  under the course's hidden INTERACTIVE area, then a course link in the outline
  `POST I/contents {parentId:bb.ROOT, contentHandler:'resource/x-bb-courselink', title,
  contentDetail:{'resource/x-bb-courselink':{linkSourceId:<forumItemId>, linkSourceTable:'CONTENT'}}}`,
  then the opening post `POST I/discussionboards/default/forums/{forumId}/messages`.

### Posting messages into a discussion (2026-09-17, CSCI 1101)

A **top-level post is a reply to the opening post**, not to the forum:

```js
POST `${bb.I}/discussionboards/default/forums/${forum}/messages/${parent}/replies`
{parentId, forumId, lifecycle:'PUBLISHED', subject:null,
 body:{rawText:'<p>...</p>', displayText:''},
 postDate:new Date().toISOString(), postAsAnonymous:false}
```

201 with the new message's `id`. `parent` is the opening post for a new
thread, or another message's id for a reply under it.

- **Anonymous post** (only where the discussion allows it - the interface
  shows "Participants can create posts anonymously"): add
  `postAsAnonymous:true` **and** `postedName:'anonymous.label'`. The
  instructor can post anonymously too. A normal read of such a message
  returns `postedName:'Anonymous'` and **no `userId`**. Anonymity is not
  absolute - the editor's own tooltip: "To ensure safety and compliance,
  authorized users have the ability to identify anonymous authors."
- For a normal post omit `postedName`; the server fills the author in.
- **Send no `editDate`.** With it, the post shows "(Edited by ... )" under
  its timestamp from the moment it is created.
- **Body markup:** one `<p>` per line, a bare `<br>` for a blank line -
  what the editor itself sends. Escape `&`, `<`, `>` (`#include
  &lt;stdio.h&gt;`); `"` and a literal backslash-n survive raw.

**Trap - the rich-text editor rewrites what you type.** Typing a line that
begins `1. ` turns the rest of the post into an `<ol>` and renumbers it: a
25-line answer with four numbered sections came out as one list of 13
items. It also eats blank lines. Anything with structure goes through the
API, not through `browser_type` into the editor.

### Reading a discussion (2026-09-17)

- One message: `GET {bb.I}/discussionboards/default/forums/{forum}/messages/{id}`.
- Its children: `GET .../messages/{id}/replies?limit=20&offset=0`; the
  interface adds `&sort=draft(desc),postDate(desc)`.
- **The answer's shape varies** - sometimes `{results:[...]}`, sometimes a
  bare array. Always `const list = r.json.results || r.json;`; calling
  `.map` on the wrapper throws `.map is not a function`.
- **Threads nest deeper than the list suggests.** A reply can carry its own
  replies, and the top-level listing does not show them. Walk recursively,
  or a two-level-down post is missed.
- An anonymous message reads back as `postedName:'Anonymous'`,
  `postAsAnonymous:true` and **no `userId`**: the normal API does not name
  the author.
- **`bb.I` already ends in `/courses/{id}`** (line 5 above). Writing
  `${bb.I}/courses/${bb.C}/discussionboards/...` returns
  `404 API is not found for the specified URL`.

### What anonymity costs, measured (2026-09-17)

A discussion with "Participants can create posts anonymously" on, after 10
anonymous instructor posts and 2 real student posters, out of 35 enrolled.
**Student Activity still works** - the aggregates are all there: *Active
students 2 of 35*, *Average posts per student 1.5*, *Average word count
23*, *5% participation*, *56% opened discussion*. What is suppressed is
only the per-student identification:

- *Students who haven't participated*: "There are 18 students who have not
  participated. The details have been hidden to preserve anonymity."
- *Top participants*: "This information has been hidden to preserve
  anonymity."
- The settings sidebar's *Participation* block says the same.

Posts made **not** anonymously still appear by name (*Responses with the
most replies* named the student). And an instructor's anonymous posts
do **not** inflate the student numbers: after ten of them *Active students*
still read `2 of 35`, the two real students.

So anonymity is a per-discussion trade: keep one anonymous questions forum
and still see how many students are reading it, but give up knowing which
named student is silent.

Deleting the forum item under INTERACTIVE (`DELETE I/contents/{id}`)
removes the discussion; that is how to delete one the public API refuses.
`I/contents/INTERACTIVE` resolves the hidden parent (`bb.discover()` keeps
it as `bb.INTERACTIVE`). Replace an opening post's text with
`PATCH P/discussions/{discussion}/messages/{topic} {body}`.

## Journal

`POST I/contents {parentId:bb.ROOT, courseId:C, title, isAvailable:false, visibility:'HIDDEN',
launchInNewWindow:true, contentHandler:'resource/x-bb-journallink',
contentDetail:{'resource/x-bb-journallink':{blog:{title:'', description:{rawText:''},
commentModificationAllowed:true, entryModificationAllowed:true}}}}` (`bb.journal`). Not
gradable by default (the interface adds a column when you switch grading
on; not captured).

## Goals (learning outcomes)

Goals are **institution-level**: goal sets and goals are created by the Learn
administrator, never by an instructor. ADA has ~200 of them
(`GET /learn/api/public/v1/goals`, `.../goals/sets`; `bb.goals()`),
including a "SITE Course Goals" set where other courses' learning outcomes
live as `goalTitle` = course code (`DBSYS`, `BSIT`, `ASP` …). Getting a
syllabus's outcomes in there means asking whoever maintains that set.

What an instructor can do is *align* content, tests, questions and rubric
rows to existing goals. The interface does it through a legacy picker
(`/webapps/goal/execute/contentalign/ultrapicker`, an iframe, server-side
selection drawer, then a PATCH). The PATCH alone is enough:

```js
bb.align(contentId, ['_401_1'])
// = bb.patch(bb.I + '/contents/' + id, { alignedGoals: [{ goalId: '_401_1', isVisibleToStudent: true }] })
// read back: GET I/contents/{id}?expand=alignedGoals&fields=alignedGoals
```

Verified on an assignment: shows as "Aligned with 1 goal" in Settings.
Sending `{id:…}` instead of `goalId` throws a server error.

## Not automatable / not tried

- SCORM package, LTI tool, AI Conversation: interface only, not tried.
- Rubrics: `GET I/rubrics` lists (empty) with `permissions.create:true`; the
  create payload is not captured.
- Course goals as such do not exist in Ultra; see Goals above.

## Interface URLs worth knowing

- Course outline: `/ultra/courses/C/outline`
- Create panel: `/ultra/courses/C/outline/create?parentId=<ROOT>&positionBefore=start`
- A document: `/ultra/courses/C/document/{id}?view=content`
- A test or assignment: `/ultra/courses/C/assessment/Test/{contentId}?gradeitemView=details`
- A file: the outline link lands on a `…/file/{id}` page
- Question banks: `/ultra/courses/C/outline/banks`
- Achievements (badges): `/ultra/courses/C/achievements`
- Gradebook: `/ultra/courses/C/grades`
