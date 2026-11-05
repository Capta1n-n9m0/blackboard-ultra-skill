# Announcements — the recipe (approved by the user 2026-09-12)

The order is fixed: **md file → converter → draft → the user looks →
publish → read back.** Never publish on your own.

Write the announcement in the course repo as
`blackboard/announcements/NN-<title>.md`: a header with a `**Title:** ...`
line, a `---` rule, then the body in plain markdown (paragraphs, `- `
lists, `1. ` numbered lists (become `<ol>`; added 2026-10-20, before that
the lines ran into one paragraph; stored and read back unchanged),
`**bold**`, `*italic*`, `` `code` ``, and `[text](https://...)`
links, which become `<a href>` without `target`; first used 2026-09-20 for
a Microsoft Forms link, stored and read back unchanged). The wording rules are the
course's (its `CLAUDE.md` and memory); an announcement should stand alone,
without "see the earlier announcement".

1. Convert (the `.ann.json` is git-ignored scratch; delete it afterwards):

   ```bash
   python ~/.claude/skills/blackboard-ultra/scripts/make_announcement.py blackboard/announcements/.ann.json blackboard/announcements/NN-title.md
   ```

   The script normalises CRLF, escapes HTML, and emits `p`/`strong`/`em`/
   `ul`/`ol`/`li`/`code`/`a` with the blocks joined by `<br>`. **The `<br>` is the
   point**: it is the empty line between paragraphs in Ultra; without it
   the text is one dense block (tried, rejected by the user). The json maps
   the file stem to `[title, html]`.
2. In the tab (`bb.js` loaded, `await bb.token()`):

   ```js
   window.__A = await bb.localJson('blackboard/announcements/.ann.json');
   window.__r = await bb.announce(window.__A['NN-title'][0], window.__A['NN-title'][1]);   // 201, a DRAFT
   JSON.stringify({status: window.__r.status, id: window.__r.json && window.__r.json.id})
   ```
3. The user looks at the draft in the course's Announcements page (the
   bridge cannot show the detail panel on this instance, and screenshots
   of it fail). Wait for their yes; they may also publish it themselves in
   the interface.
4. Publish with `await bb.publishAnnouncement(id, title, html)`. **Never
   `PATCH {draft:false}` alone: that empties the body** (2026-09-12, two
   announcements went out blank for a minute). The helper resends title
   and body with it.
5. Read back `GET P/announcements/{id}?fields=id,draft,body` and compare
   with the json: the stored body should be byte for byte the converter's
   output. Record the id in `blackboard/STATE.md`.

Notes:

- The interface lists posted announcements newest-created first; drafts
  sit above posted ones. Availability start is the creation instant.
- Deleting: so far only done by the user in the interface (when
  "something didn't look right"). The public API documents
  `DELETE P/announcements/{id}`; untried here.
- If the md files have CRLF line endings, anything that splits on `---`
  by hand must normalise them first; the converter does.
- The accepted markup is BbML (`api-objects.md`): no `h1`-`h3`, `b`, `i`,
  `hr`, `blockquote`, `a target`.

## Pictures in an announcement (2026-11-04, NLP announcement 11)

`<img>` is valid BbML (`api-objects.md`), and an announcement body keeps
it. Four plots went into one announcement and all four loaded after the
publish. The route is the one the gradebook feedback uses:

1. Make the PNGs (about 40-60 KB each is fine). Write the md with a
   placeholder where each goes, as its own paragraph: `![alt text](NAME)`
   with a short upper-case NAME. `make_announcement.py` has **no image
   support**: it turns that line into `<p>![alt text](NAME)</p>` text, so the
   tab swaps it in the next step.
2. In the tab (`bb.js` loaded, `await bb.token()`, `serve_local.py` running
   for `bb.localBlob`): for each picture
   `u = await bb.uploadTemp(await bb.localBlob(path), 'file.png')` (201,
   `{webLocation, fileName}`), then replace the placeholder text with
   `<img src="` + webLocation + `file.png" alt="..." />`. `webLocation`
   ends in `/`; the file name follows it.
3. Create the draft with that html (`bb.announce`), or `PATCH` an existing
   draft with `{title, body, draft:true}`.
4. **Read back.** The server rewrites each `src` to
   `.../bbcswebdav/internal/courses/<courseId>/announcements/<id>/<file>.png?<signed query>`
   and drops the closing slash; that is the proof the file was stored. Load
   each URL (an `Image()` `onload` check, `naturalWidth > 0`) before telling
   the user it works. A session URL left unrewritten would 404 for students.
5. Re-uploading on a later `PATCH` stores the new copies as `name(1).png`
   beside the old ones; the old files stay in the announcement's folder
   unseen. Not worth cleaning, but expect the `(1)` in the read-back.

Keep the pictures themselves free of names when the text is (a scatter of
a small class is fine, labelled dots are not). Student Preview was not
used for the images here; the live read-back and the `Image()` load were.

## Scheduling an announcement (2026-09-24, CSCI 1101 announcement 14)

The public API takes a future start. On the draft, `PATCH P/announcements/{id}
{title, body, draft:true, availability:{duration:{type:'Restricted', start:'2026-09-29T13:15:00.000Z', end:null}}}`
(200; read back the public `availability` and the internal
`GET I/announcements/{id}` `startDateRestriction`), then publish with the
same fields and `draft:false`. It reads back `draft:false` with the future
start, body unchanged, and **Student Preview does not list it** before the
start. Every announcement carries `type:'Restricted'` with `start` = its
creation instant anyway; a scheduled one just has a later start. Send
title and body with every PATCH (a bare `{draft:false}` empties the body).
