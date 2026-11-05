// Blackboard Ultra helper, part of the blackboard-ultra skill (SKILL.md has the
// boot sequence, references/ the API notes this file's comments point to).
// Load it with browser_evaluate into a logged-in Blackboard tab that is ON THE
// COURSE (/ultra/courses/<id>/...):
//   window.BB_COURSE='_NNNNN_1'; (0, eval)(await (await fetch('http://127.0.0.1:8765/_skill/bb.js',{cache:'no-store'})).text())
// then `await bb.discover()` once and `await bb.token()` before any write.
// Idempotent: defines window.bb once and installs the XSRF hook once.
// The course id is read from the tab's URL (or window.BB_COURSE if set
// before loading); ROOT, INTERACTIVE, gradebook categories and grading
// schemas come from bb.discover(). Nothing course-specific is hard-coded.
// Optional overrides, set on window before loading: BB_BASE (site origin),
// BB_LOCAL (serve_local.py address), BB_TENANT (badge service tenant).
// SKILL.md says why URLs are absolute and where the XSRF token comes from.
(() => {
  if (window.bb) return 'bb already loaded (' + window.bb.VERSION + ')';
  const VERSION = '2026-10-18';
  const B = window.BB_BASE || (/(^|\.)blackboard\.com$/.test(location.hostname) ? location.origin : 'https://ada.blackboard.com');
  const L = window.BB_LOCAL || 'http://127.0.0.1:8765';
  // A path under the folder serve_local.py serves -> its URL, each segment encoded.
  const localUrl = (path) => L + '/' + String(path).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
  const localFetch = async (path) => {
    const r = await fetch(localUrl(path), { cache: 'no-store' });
    if (!r.ok) throw new Error('local fetch ' + r.status + ' for ' + path);
    return r;
  };
  if (!window.__xsrfHook) {
    const orig = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
      if (/xsrf/i.test(k)) window.__bbXsrf = v;
      return orig.call(this, k, v);
    };
    window.__xsrfHook = true;
  }
  const call = async (method, path, body) => {
    const headers = {};
    if (method !== 'GET') {
      if (!window.__bbXsrf) throw new Error('no XSRF token yet: await bb.token() first');
      headers['X-Blackboard-XSRF'] = window.__bbXsrf;
    }
    let payload = body;
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const r = await fetch(B + path, { method, credentials: 'include', headers, body: payload });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch (e) {}
    return { status: r.status, ok: r.ok, json, text: json ? undefined : text.slice(0, 500) };
  };
  const m = /\/ultra\/courses\/(_\d+_1)\b/.exec(location.pathname);
  const C = window.BB_COURSE || (m && m[1]);
  if (!C) throw new Error('bb: not on a course page and window.BB_COURSE not set');
  const P = '/learn/api/public/v1/courses/' + C;
  const P2 = '/learn/api/public/v2/courses/' + C;
  const I = '/learn/api/v1/courses/' + C;
  // Availability for the public API. opts.showFrom is an ISO instant: the item
  // is available but Ultra shows it only from that moment ("Show on date").
  const avail = (opts) => {
    const a = { available: opts && (opts.visible || opts.showFrom) ? 'Yes' : 'No' };
    if (opts && opts.showFrom) a.adaptiveRelease = { start: opts.showFrom };
    return a;
  };
  window.bb = {
    VERSION, B, L, C, P, P2, I,
    // Filled by bb.discover(): ROOT, INTERACTIVE, ME, CAT {test, assignment, survey}, SCHEMA {test, survey}.
    ROOT: null, INTERACTIVE: null, ME: null, CAT: {}, SCHEMA: {},
    // Read the ids this course uses. Returns them, and keeps them on bb.
    // Look at the returned lists once: the schema choice is by title.
    discover: async () => {
      const [me, top, inter, cats, schemas] = await Promise.all([
        call('GET', '/learn/api/public/v1/users/me?fields=id,userName'),
        call('GET', P + '/contents?limit=5&fields=id,parentId,title'),
        call('GET', I + '/contents/INTERACTIVE'),
        call('GET', P + '/gradebook/categories?limit=100'),
        call('GET', P + '/gradebook/schemas?limit=100'),
      ]);
      if (me.ok) bb.ME = me.json.id;
      const first = top.ok && top.json.results && top.json.results[0];
      if (first && first.parentId) bb.ROOT = first.parentId;
      else { const r = await call('GET', I + '/contents/ROOT'); if (r.ok) bb.ROOT = r.json.id; }
      if (inter.ok) bb.INTERACTIVE = inter.json.id;
      const byTitle = (list, re) => { const x = (list || []).find((c) => re.test(c.title || '')); return x && x.id; };
      const cl = cats.ok ? cats.json.results : [];
      bb.CAT = { test: byTitle(cl, /^test$/i), assignment: byTitle(cl, /^assignment$/i), survey: byTitle(cl, /^survey$/i) };
      const sl = schemas.ok ? schemas.json.results : [];
      bb.SCHEMA = { test: byTitle(sl, /score|points|numeric/i) || (sl[0] && sl[0].id), survey: byTitle(sl, /complete/i) };
      return { C, ME: bb.ME, ROOT: bb.ROOT, INTERACTIVE: bb.INTERACTIVE, CAT: bb.CAT, SCHEMA: bb.SCHEMA,
               categories: cl.map((c) => [c.id, c.title]), schemas: sl.map((c) => [c.id, c.title, c.scaleType]) };
    },
    need: (k) => { if (!bb[k]) throw new Error('bb.' + k + ' unknown: await bb.discover() first'); return bb[k]; },
    get: (p) => call('GET', p),
    post: (p, b) => call('POST', p, b),
    patch: (p, b) => call('PATCH', p, b),
    put: (p, b) => call('PUT', p, b),
    del: (p) => call('DELETE', p),
    // Page through a public-API list endpoint (follows paging.nextPage).
    all: async (p) => {
      let out = [], next = p;
      while (next) {
        const r = await call('GET', next);
        if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(r.json || r.text));
        out = out.concat(r.json.results || []);
        next = r.json.paging && r.json.paging.nextPage;
      }
      return out;
    },
    // Make the Ultra app fire one XHR so the hook can capture the token.
    token: async () => {
      if (window.__bbXsrf) return window.__bbXsrf;
      // Any in-course nav tab fires an XHR without reloading the Ultra app, so
      // `bb` survives the click. The base-navigation links (Activity, Courses)
      // do not exist on a course page -- hence the long list.
      const a = [...document.querySelectorAll('a')].find((x) =>
        /^\s*(Announcements|Gradebook|Discussions|Calendar|Messages|Activity|Courses)\s*$/.test(x.textContent));
      if (a) a.click();
      for (let i = 0; i < 20 && !window.__bbXsrf; i++) await new Promise((r) => setTimeout(r, 250));
      return window.__bbXsrf || null;
    },
    // ---- content -------------------------------------------------------
    // parent: omit for top level, else a content id.
    childrenPath: (parent) => (parent ? P + '/contents/' + parent + '/children' : P + '/contents'),
    folder: (title, parent, opts) =>
      call('POST', bb.childrenPath(parent), { title, description: opts && opts.description, contentHandler: { id: 'resource/x-bb-folder' }, availability: avail(opts) }),
    // Ultra Document = page folder + exactly one body child. Returns {page, body}.
    document: async (title, html, parent, opts) => {
      const page = await call('POST', bb.childrenPath(parent), { title, contentHandler: { id: 'resource/x-bb-folder', isBbPage: true }, availability: avail(opts) });
      if (!page.ok) return { page };
      const body = await call('POST', P + '/contents/' + page.json.id + '/children', { title: 'ultraDocumentBody', body: html, contentHandler: { id: 'resource/x-bb-document' } });
      return { page, body };
    },
    setBody: (bodyId, html) => call('PATCH', P + '/contents/' + bodyId, { body: html }),
    // Learning module: internal API only. parent defaults to the course root.
    module: (title, opts) => {
      opts = opts || {};
      const payload = { courseId: C, parentId: opts.parent || bb.need('ROOT'), title, contentHandler: 'resource/x-bb-lesson', isAvailable: !!opts.visible, launchInNewWindow: true, body: { rawText: '', displayText: '' }, contentDetail: { 'resource/x-bb-lesson': { isLesson: true, isSequential: !!opts.sequential } } };
      if (opts.after) payload.positionAfter = opts.after;
      return call('POST', I + '/contents', payload);
    },
    // launchInNewWindow defaults to true: with false, Ultra opens the link in an in-page frame, and sites that
    // refuse framing (Google Colab, Drive) show a broken-page icon there. Found in Student Preview 2026-09-18.
    // Pass {inline:true} to keep the frame for a site that allows it.
    link: (title, url, parent, opts) =>
      call('POST', bb.childrenPath(parent), { title, contentHandler: { id: 'resource/x-bb-externallink', url }, launchInNewWindow: !(opts && opts.inline), availability: avail(opts) }),
    // Upload a Blob and attach it as a file item.
    fileItem: async (title, blob, filename, parent, opts) => {
      const fd = new FormData(); fd.append('file', blob, filename);
      const up = await call('POST', '/learn/api/public/v1/uploads', fd);
      if (!up.ok) return { up };
      const item = await call('POST', bb.childrenPath(parent), { title, contentHandler: { id: 'resource/x-bb-file', file: { uploadId: up.json.id } }, availability: avail(opts) });
      return { up, item };
    },
    // ---- local files (serve_local.py running from the course repo's root) --
    // Paths are relative to the served folder, e.g. 'slides/pdfs/Week_01.pdf'.
    localText: async (path) => (await localFetch(path)).text(),
    localJson: async (path) => (await localFetch(path)).json(),
    localBlob: async (path) => (await localFetch(path)).blob(),
    // Write text or an object (as JSON) to disk through serve_local.py's
    // POST /_save route. The server accepts only paths under blackboard/exports/.
    saveLocal: async (path, data) => {
      const body = typeof data === 'string' || data instanceof Blob ? data : JSON.stringify(data, null, 1);
      const r = await fetch(localUrl('_save/' + path), { method: 'POST', body });
      return { status: r.status, text: await r.text() };
    },
    // Upload a file from disk and attach it as a file item; the file keeps its own name.
    uploadFromLocal: async (path, title, parent, opts) => {
      const name = String(path).split('/').pop();
      return bb.fileItem(title || name, await bb.localBlob(path), name, parent, opts);
    },
    // Every file item under `parent` (whole course if omitted), walking folders and modules:
    // [{id, title, folder, fileName, fileSize, mimeType, url, visible}]. `url` is the absolute
    // permanentUrl (/bbcswebdav/...): it 302s cross-origin to S3, so a page-side fetch of it fails;
    // hand it to the bridge's browser_download, which follows the redirect with the session cookie.
    // Read-only: works from a student account too. `folder` is the title path, ' / '-joined.
    files: async (parent) => {
      const out = [];
      const walk = async (pid, trail) => {
        for (const c of await bb.all(bb.childrenPath(pid) + '?limit=200')) {
          const h = c.contentHandler && c.contentHandler.id;
          if (h === 'resource/x-bb-file') {
            const r = await call('GET', I + '/contents/' + c.id);
            const f = r.ok && r.json.contentDetail && r.json.contentDetail['resource/x-bb-file'] && r.json.contentDetail['resource/x-bb-file'].file;
            out.push({ id: c.id, title: c.title, folder: trail.join(' / '), fileName: f && f.fileName, fileSize: f && f.fileSize,
                       mimeType: f && f.mimeType, url: f && f.permanentUrl ? B + f.permanentUrl : null,
                       visible: !c.availability || c.availability.available === 'Yes' });
          }
          if (c.hasChildren) await walk(c.id, trail.concat(c.title));
        }
      };
      await walk(parent, []);
      return out;
    },
    // ---- other objects ---------------------------------------------------
    announce: (title, html, opts) => call('POST', P + '/announcements', { title, body: html, draft: !(opts && opts.publish) }),
    // Publishing a draft: PATCH {draft:false} ALONE WIPES THE BODY (seen 2026-09-12). Always resend title and body with it.
    publishAnnouncement: (id, title, html) => call('PATCH', P + '/announcements/' + id, { title, body: html, draft: false }),
    column: (name, possible, opts) => {
      opts = opts || {};
      return call('POST', P2 + '/gradebook/columns', { name, description: opts.description, score: { possible }, grading: { type: 'Manual', due: opts.due }, availability: avail(opts) });
    },
    grade: (col, user, score, opts) => call('PATCH', P2 + '/gradebook/columns/' + col + '/users/' + user, { score, text: opts && opts.text, feedback: opts && opts.feedback }),
    clearGrade: (col, user) => call('PATCH', P2 + '/gradebook/columns/' + col + '/users/' + user, { score: null, text: null, feedback: null }),
    // One student's grade record on a column, with its id and the feedback already there.
    gradeRecord: (col, user) => call('GET', I + '/gradebook/columns/' + col + '/users/' + user),
    // Upload a file to the session area the content editors upload to.
    // -> {fileLocation, webLocation, fileName}: webLocation + the name is the
    // URL an editor's attachment must carry until the server rewrites it.
    uploadTemp: async (blob, name) => {
      const fd = new FormData(); fd.append('file', blob, name);
      return call('POST', '/learn/api/v1/files?expand=mimeType,isMedia&courseId=' + C, fd);
    },
    // Overall Feedback on a manual gradebook column ("Add Feedback" in the
    // grade pill), with an optional file attachment - a marked paper, say.
    // opts: {score, paras:[text], file:'path/under/the/served/folder.pdf'}.
    // A score is set first, because the feedback goes on the grade RECORD and
    // the record exists only once the student has a grade. NOTE the public API
    // posts a score at once (hasGradeBeenPosted:true), where a score typed in
    // the interface waits for Post; a hidden column shows neither.
    // THE TRAP (2026-09-22): the anchor must carry the session URL that
    // uploadTemp returned, and the PATCH must repeat that upload's
    // webLocation/fileLocation. The server then stores the file and rewrites
    // the href to /bbcswebdav/internal/courses/<course>/gradebook/
    // notesAndFeedback/gradeDetail/<gradeId>/<name>. Writing that final URL
    // yourself is accepted and reads back perfectly - and the file is never
    // stored, so the student's link 404s.
    gradeFeedback: async (col, user, opts) => {
      opts = opts || {};
      if (opts.score !== undefined && opts.score !== null) {
        const g = await call('PATCH', P2 + '/gradebook/columns/' + col + '/users/' + user, { score: opts.score });
        if (!g.ok) return { step: 'score', g };
      }
      const rec = await bb.gradeRecord(col, user);
      if (!rec.ok || !rec.json || !rec.json.id) return { step: 'record', rec };
      const gid = rec.json.id;
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      let html = (opts.paras || []).map((p) => '<p>' + esc(p) + '</p>').join('');
      const body = { instructorFeedback: { rawText: html } };
      if (opts.file) {
        const name = String(opts.file).split('/').pop();
        const blob = await bb.localBlob(opts.file);
        const up = await bb.uploadTemp(blob, name);
        if (!up.ok) return { step: 'upload', up };
        const url = up.json.webLocation + name;
        const meta = { alternativeText: name, displayName: name, fileName: name, fileSize: blob.size, mimeType: up.json.mimeType || 'application/octet-stream', render: 'attachment', resourceUrl: url, linkName: name };
        const attr = JSON.stringify(meta).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
        body.instructorFeedback.rawText = html + '<p><a href="' + url + '" data-bbtype="attachment" data-bbfile="' + attr + '">' + esc(name) + '</a></p>';
        body.instructorFeedback.webLocation = up.json.webLocation;
        body.instructorFeedback.fileLocation = up.json.fileLocation;
      }
      const r = await call('PATCH', I + '/gradebook/columns/' + col + '/grades/' + gid +
        '?clearCommentsIfRevertOverrides=false&expand=lastFeedbackAuthor&includeUnpostedGrade=true', body);
      return { step: 'done', gid, status: r.status, ok: r.ok, json: r.json };
    },
    deleteColumn: (col) => call('DELETE', I + '/gradebook/columns/' + col + '?onlyIfEmpty=false'),
    event: (title, startIso, endIso, opts) => {
      opts = opts || {};
      return call('POST', '/learn/api/public/v1/calendars/items', { type: 'Course', calendarId: C, title, description: opts.description, location: opts.location, start: startIso, end: endIso });
    },
    // Course calendar between two ISO instants. The API refuses a window
    // longer than 16 weeks, so ask in 12-week slices and concatenate.
    calendar: async (sinceIso, untilIso) => {
      const out = [], end = new Date(untilIso), SLICE = 12 * 7 * 864e5;
      for (let t = new Date(sinceIso); t < end; t = new Date(+t + SLICE)) {
        const stop = new Date(Math.min(+t + SLICE, +end));
        out.push(...await bb.all('/learn/api/public/v1/calendars/items?calendarId=' + C +
          '&since=' + t.toISOString() + '&until=' + stop.toISOString()));
      }
      // The API ignores calendarId and returns every calendar the user sees,
      // and adjacent windows can both return an item on their boundary day.
      const seen = new Set();
      return out.filter((i) => i.calendarId === C && !seen.has(i.id) && seen.add(i.id));
    },
    // Many calendar items at once: [[title, startIso, endIso, opts], ...].
    events: async (list) => {
      const out = [];
      for (const [title, start, end, opts] of list) out.push(await bb.event(title, start, end, opts));
      return out;
    },
    // ---- assessments (internal API; references/assessments.md) ----------
    // Test or Assignment. Returns the content response; the assessment id is
    // r.json.contentDetail['resource/x-bb-asmt-test-link'].test.assessment.id
    // and the column id is ...test.gradingColumn.id. Hidden unless opts.visible.
    assessment: (title, opts) => {
      opts = opts || {};
      const isAsg = opts.kind === 'assignment';
      const assessment = { title, type: 'Test' };
      if (isAsg) assessment.subtype = 'Assignment';
      bb.need('ROOT');
      const cat = isAsg ? bb.CAT.assignment : bb.CAT.test, schema = bb.SCHEMA.test;
      if (!cat || !schema) throw new Error('gradebook category/schema unknown: await bb.discover() and look at bb.CAT, bb.SCHEMA');
      const payload = {
        parentId: opts.parent || bb.ROOT, courseId: C, title, isAvailable: !!opts.visible, isPartiallyVisible: false,
        visibility: opts.visible ? 'VISIBLE' : 'HIDDEN', launchInNewWindow: true, body: {},
        contentHandler: 'resource/x-bb-asmt-test-link',
        contentDetail: { 'resource/x-bb-asmt-test-link': { test: {
          deployedAssessmentType: 'test', assessment,
          // Everything in the `as` (after submission) bucket: with All attempts + Highest the individual grade
          // is posted only after the last attempt, so anything in `aiag`/`aag` stays hidden until then (2026-09-15).
          deploymentSettings: { feedbackSettings: { as: { options: ['INSTRUCTOR_FEEDBACK', 'USER_ANSWERS', 'ALL_ANSWERS', 'SCORE', 'CORRECT_ANSWERS'] } } },
          // visible:true = the gradebook column is shown to students. A hidden column (visible:false, the old
          // default) hides the student's own attempt, grade and results page entirely - found in Student Preview
          // on 2026-09-15 on Practice 1-11 and check 3. Fix an existing one: bb.patch(bb.I + '/gradebook/columns/' + id, {visible:true}).
          gradingColumn: { columnName: title, possible: opts.possible || 0, visible: true,
            gradebookCategoryId: cat, gradingSchemaId: schema, courseId: C,
            dueDate: opts.due, scorable: true, autoPostGrades: true } } } } };
      if (opts.after) payload.positionAfter = opts.after;
      return call('POST', I + '/contents?expand=gradebookCategory', payload);
    },
    // Release every result (score, correct answers, question feedback, answers) right after submission:
    // folds the other feedback buckets (aiag, aag, add, osd) into `as`. Reads the item, PATCHes the whole
    // contentDetail back, reads it again. Used on all 21 tests on 2026-09-15 after students could not see
    // correct answers: with All attempts + Highest, "after individual grade is posted" means after the last attempt.
    releaseResultsOnSubmit: async (contentId) => {
      const path = I + '/contents/' + contentId + '?expand=gradebookCategory';
      const cd = (await call('GET', path)).json;
      const fs = cd.contentDetail['resource/x-bb-asmt-test-link'].test.deploymentSettings.feedbackSettings;
      const before = JSON.stringify(fs);
      const opts = new Set((fs.as && fs.as.options) || []);
      for (const bucket of Object.keys(fs)) {
        if (bucket === 'as') continue;
        for (const o of fs[bucket].options || []) opts.add(o);
        delete fs[bucket];
      }
      fs.as = { associatedDate: null, options: [...opts] };
      const r = await call('PATCH', path, cd);
      const back = (await call('GET', path)).json;
      const after = JSON.stringify(back.contentDetail['resource/x-bb-asmt-test-link'].test.deploymentSettings.feedbackSettings);
      return { id: contentId, title: cd.title, status: r.status, before, after };
    },
    test: (title, opts) => bb.assessment(title, Object.assign({}, opts, { kind: 'test' })),
    assignment: (title, opts) => bb.assessment(title, Object.assign({}, opts, { kind: 'assignment' })),
    // Pull {content, assessment, column} ids out of an assessment response.
    assessmentIds: (r) => { const t = r.json.contentDetail['resource/x-bb-asmt-test-link'].test; return { content: r.json.id, assessment: t.assessment.id, column: t.gradingColumn && t.gradingColumn.id }; },
    // Question bank (assessment of type Pool). Add questions with bb.question(bankId, ...).
    bank: (title) => call('POST', I + '/assessments', { title, type: 'Pool' }),
    banks: () => call('GET', I + '/assessments?limit=100&types=Pool&fields=id,title'),
    // One question. `q` is the type-specific part (references/assessments.md, Questions); columnId
    // is the test's column (omit for a bank). Position defaults to the end.
    question: (assessmentId, q, columnId) => {
      const base = { courseId: C, assessmentId, positionAfter: 'end', points: 1, correctResponseFeedback: { rawText: '' }, incorrectResponseFeedback: { rawText: '' }, isAutoGraded: true, extraCredit: false };
      return call('POST', I + '/assessments/' + assessmentId + '/questions' + (columnId ? '?columnId=' + columnId : ''), Object.assign(base, q));
    },
    // Shorthands for the verified question types. `choices` = [[text, correct], ...].
    mc: (text, choices, points) => ({ questionType: 'multipleanswer', points: points || 1, questionText: { rawText: '<p>' + text + '</p>' },
      answers: choices.map((c) => ({ answerText: { rawText: '<p>' + c[0] + '</p>' }, correctAnswer: !!c[1] })),
      answersCount: choices.length, singleCorrectAnswer: choices.filter((c) => c[1]).length === 1, answerSelectionLimit: 1 }),
    tf: (text, answer, points) => ({ questionType: 'eitherOr', points: points || 1, questionText: { rawText: '<p>' + text + '</p>' }, answer: !!answer }),
    essay: (text, points) => ({ questionType: 'essay', points: points || 1, questionText: { rawText: '<p>' + text + '</p>' }, isAutoGraded: false }),
    text: (html) => ({ questionType: 'presentation', points: 0, questionText: { rawText: html } }),
    // Fill in the blank: `text` contains [BLANK-1], [BLANK-2], ...; blanks = {'BLANK-1': ['token', ...]}.
    fib: (text, blanks, points) => {
      const raw = text.replace(/\[(BLANK-\d+)\]/g, (m, id) => '<a data-bbtype="customClass" data-bbfile="{&quot;className&quot;:&quot;fimb-answer-value&quot;}">[' + id + ']</a>');
      return { questionType: 'fimb', points: points || 1, questionText: { rawText: '<p>' + raw + '</p>' }, setPointsOnAnswers: false,
        answers: Object.keys(blanks).map((id) => ({ ident: id, answerValues: blanks[id].map((v) => ({ evaluationType: 'EXACT', value: v, caseSensitive: false })) })) };
    },
    // Random draw of n questions from one or more banks, p points each (0 allowed; default 1).
    // q filters the bank's questions by text: q:'P5a' draws only the questions titled P5a ...
    // (verified 2026-10-18: the block then lists only those). Set numOfAvailableQuestions after.
    pool: (bankIds, n, p, testAssessmentId, q) => ({ questionType: 'questionBlock', numOfQuestionsToChoose: n, numOfAvailableQuestions: n, pointsPerQuestion: p == null ? 1 : p,
      questionSelectionDetails: { selectAll: true, searchCriteria: { assessmentIds: bankIds, categoryIds: [], questionTypes: ['calculated', 'numeric', 'eitherOr', 'essay', 'fimb', 'hotspot', 'matching', 'multipleanswer', 'jumbledSentence'], assessmentTypes: ['Pool'], excludeSubtypes: ['KnowledgeCheck'], q: q || '', excludeAssessmentIds: testAssessmentId ? [testAssessmentId] : [] } } }),
    questions: (assessmentId) => call('GET', I + '/assessments/' + assessmentId + '/questions?expand=alignedGoals'),
    // Poll a content-exchange task (import/export) until it finishes.
    task: async (taskId, tries) => {
      let t;
      for (let i = 0; i < (tries || 40); i++) {
        t = await call('GET', '/learn/api/v1/scheduledTasks/' + taskId + '/');
        if (!t.ok || /COMPLETE/.test(t.json.taskStatus)) break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      return t;
    },
    // Import a QTI 2.1 package (a Blob) as a question bank. Found 2026-09-15:
    // the body the importer wants is {cxAction:'CX_ACTION_IMPORT',
    // isQTI21Package:true} (the same cxAction field the UI's export sends);
    // no file picker needed. Returns the finished task; the bank's title is
    // the package's assessmentTest title, find its id with bb.banks().
    importQti: async (blob, fileName) => {
      const fd = new FormData(); fd.append('file', blob, fileName);
      const up = await call('POST', '/learn/api/v1/files', fd);
      if (!up.ok) return { up };
      const r = await call('POST', I + '/imports?fileLocation=' + encodeURIComponent(up.json.fileLocation) + '&fileName=' + encodeURIComponent(fileName),
        { cxAction: 'CX_ACTION_IMPORT', isQTI21Package: true });
      if (!r.ok) return { up, r };
      return bb.task(r.json.taskId);
    },
    // Needs serve_local.py running from the course repo's root; path is repo-relative.
    importQtiFromLocal: async (path) => bb.importQti(await bb.localBlob(path), path.split('/').pop()),
    // Compare an imported bank with the .expect.json make_qti.py wrote beside
    // the zip (repo-relative path, served by serve_local). Checks count,
    // order, type, title, points, option count and correct positions, and
    // for a fib the visible text with its [BLANK-n] markers and the accepted
    // spellings per blank. Returns {ok, problems:[...]}.
    verifyBank: async (bankId, expectPath) => {
      const exp = await bb.localJson(expectPath);
      const qs = (await bb.questions(bankId)).json.results.slice().sort((a, b) => a.position - b.position);
      const flat = (h) => { const d = document.createElement('div'); d.innerHTML = (h || '').replace(/<!--[\s\S]*?-->/g, ''); return d.textContent.replace(/ /g, ' ').replace(/\s+/g, ' ').trim(); };
      const problems = [];
      if (qs.length !== exp.questions.length) problems.push('count: bank ' + qs.length + ', file ' + exp.questions.length);
      exp.questions.forEach((e, i) => {
        const q = qs[i]; const tag = 'Q' + e.n + ' ' + e.title + ': ';
        if (!q) { problems.push(tag + 'missing'); return; }
        const want = { mc: 'multipleanswer', ma: 'multipleanswer', tf: 'multipleanswer', essay: 'essay', fib: 'fimb' }[e.type];
        if (q.questionType !== want) problems.push(tag + 'type ' + q.questionType + ', wanted ' + want);
        if ((q.title || '') !== e.title) problems.push(tag + 'title ' + JSON.stringify(q.title));
        if (q.points !== e.points) problems.push(tag + 'points ' + q.points + ', file ' + e.points);
        if (e.options !== undefined) {
          const got = (q.answers || []).map((a, k) => a.correctAnswer ? k + 1 : 0).filter(Boolean);
          if ((q.answers || []).length !== e.options) problems.push(tag + 'options ' + (q.answers || []).length + ', file ' + e.options);
          if (got.join(',') !== e.correct.join(',')) problems.push(tag + 'correct ' + got.join(',') + ', file ' + e.correct.join(','));
        }
        if (e.type === 'fib') {
          // Whitespace is ignored: Blackboard keeps a space between the <pre>
          // lines of a code block, the file joins them with none (2026-09-15).
          const text = flat(q.questionText.rawText);
          if (text.replace(/\s/g, '') !== e.text.replace(/\s/g, '')) problems.push(tag + 'text\n    bank: ' + text + '\n    file: ' + e.text);
          const got = {}; (q.answers || []).forEach((a) => { got[a.ident || '?'] = (a.answerValues || []).map((v) => v.value); });
          for (const id of Object.keys(e.blanks)) {
            if (!got[id]) problems.push(tag + id + ' missing');
            else if (got[id].join('|') !== e.blanks[id].join('|')) problems.push(tag + id + ' answers ' + got[id].join('|') + ', file ' + e.blanks[id].join('|'));
          }
          for (const id of Object.keys(got)) if (!e.blanks[id]) problems.push(tag + 'extra blank ' + id + '=' + got[id].join('|'));
          for (const id of Object.keys(e.blanks)) if (!text.includes('[' + id + ']')) problems.push(tag + id + ' not in the text');
        }
      });
      return { ok: problems.length === 0, bank: bankId, title: exp.title, questions: qs.length, problems };
    },
    // Export a bank as a QTI 2.1 package. Returns the finished task plus the
    // zip's URL (same-origin, fetch it with XMLHttpRequest: fetch() fails on
    // /bbcswebdav). The task reports COMPLETE_ERRORS ("Failed to create
    // Foundations archive") on this instance and the zip is still written.
    exportQti: async (bankId) => {
      const r = await call('POST', I + '/exports', { cxAction: 'CX_ACTION_EXPORT', includeItems: ['pool' + bankId], isQTI21Package: true });
      if (!r.ok) return { r };
      const t = await bb.task(r.json.taskId);
      const name = (t.json.queueTaskData.packageName || '').split('/').pop();
      const list = await call('GET', I + '/exports');
      const hit = list.ok && list.json.results.find((e) => e.fileName.endsWith('/' + name));
      return { task: t, url: hit && hit.openUrl };
    },
    // Copy a bank's questions, in bank order, to the end of a test
    // (references/assessments.md). opts.replace deletes the
    // test's previous questions afterwards. Only for a test with no attempts:
    // once a student has an attempt, adding a question answers `403 Question
    // could not be created with existing attempt(s)` (2026-09-15).
    copyQuestions: async (bankId, testId, columnId, opts) => {
      const DROP = new Set(['webLocation', 'fileLocation', 'displayText', 'permissions', 'answerFeedback', '@id', 'created', 'modified', 'createdDate', 'modifiedDate']);
      const clean = (q) => { const c = JSON.parse(JSON.stringify(q, (k, v) => DROP.has(k) ? undefined : v)); delete c.id; delete c.assessmentId; delete c.position; (c.answers || []).forEach((a) => delete a.id); c.positionAfter = 'end'; return c; };
      const old = (await bb.questions(testId)).json.results.map((q) => q.id);
      const src = (await bb.questions(bankId)).json.results.sort((a, b) => a.position - b.position);
      const added = [];
      for (const q of src) {
        const r = await call('POST', I + '/assessments/' + testId + '/questions?columnId=' + columnId, clean(q));
        if (!r.ok) return { ok: false, added, failed: q.title, r };
        added.push(r.json.id);
      }
      const deleted = [];
      if (opts && opts.replace) for (const id of old) deleted.push((await call('DELETE', I + '/assessments/' + testId + '/questions/' + id)).status);
      return { ok: deleted.every((s) => s === 200 || s === 204), added, deleted };
    },
    // Edit a question: GET the whole object, change fields, PATCH it back whole.
    // Each answer's empty answerFeedback is dropped first: a multiple-choice
    // question sent back as read answers `400 Answer-level feedback cannot be
    // provided when optionFeedback is not enabled` (2026-10-04).
    editQuestion: async (assessmentId, questionId, changes) => {
      const cur = await call('GET', I + '/assessments/' + assessmentId + '/questions/' + questionId);
      if (!cur.ok) return cur;
      const body = Object.assign({}, cur.json, changes);
      if (Array.isArray(body.answers)) body.answers = body.answers.map((a) => { if (a && a.answerFeedback && !a.answerFeedback.rawText) { const c = Object.assign({}, a); delete c.answerFeedback; return c; } return a; });
      return call('PATCH', I + '/assessments/' + assessmentId + '/questions/' + questionId, body);
    },
    // ---- other Ultra items ------------------------------------------------
    // Public discussion: created VISIBLE, so it is hidden right after unless opts.visible.
    discussion: async (title, html, opts) => {
      const r = await call('POST', P + '/discussions', { title, topic: { body: html } });
      if (r.ok && !(opts && opts.visible)) await call('PATCH', P + '/discussions/' + r.json.id, { available: false });
      return r;
    },
    journal: (title, opts) => call('POST', I + '/contents', { parentId: (opts && opts.parent) || bb.need('ROOT'), courseId: C, title, isAvailable: !!(opts && opts.visible), isPartiallyVisible: false, visibility: opts && opts.visible ? 'VISIBLE' : 'HIDDEN', launchInNewWindow: true, contentHandler: 'resource/x-bb-journallink', contentDetail: { 'resource/x-bb-journallink': { blog: { title: '', description: { rawText: '' }, commentModificationAllowed: true, entryModificationAllowed: true } } } }),
    goals: () => bb.all('/learn/api/public/v1/goals?limit=200&fields=id,goalSetId,text,type'),
    align: (contentId, goalIds) => call('PATCH', I + '/contents/' + contentId, { alignedGoals: goalIds.map((g) => ({ goalId: g, isVisibleToStudent: true })) }),
    // ---- badges (Achievements) --------------------------------------------
    // The badge service is a separate Anthology "foundations" microservice,
    // reached same-origin under /foundations/... with a bearer token, not the
    // session cookie. Ultra keeps that token as base64 JSON in
    // sessionStorage['fnds.token.normal'] ({accessToken, refreshToken, expiresAt});
    // POST /learn/api/v1/foundationsToken (XSRF header, body {}) mints a fresh
    // one. The course id in the path is GET I -> foundationsId (NOT the
    // course uuid, which is a different, dashless id).
    // Verified 2026-09-12 on CSCI 1101: list, count, POST (201, draft), PATCH (200).
    // Publishing is irreversible (a published badge cannot be edited), so
    // bb.badge.publish is a separate, explicit call (verified 2026-09-12; references/badges.md).
    badge: {
      TENANT: window.BB_TENANT || '61c11f31-399c-4e95-8750-68d22d6c6a44',   // ADA's tenant; references/badges.md
      IMG: { check: './static/images/achievements/check.svg' },
      uuid: null,
      token: async () => {
        try {
          const st = JSON.parse(atob(sessionStorage.getItem('fnds.token.normal')));
          if (st && st.accessToken && st.expiresAt * 1000 > Date.now() + 60000) return st.accessToken;
        } catch (e) {}
        const r = await call('POST', '/learn/api/v1/foundationsToken', {});
        if (!r.ok) throw new Error('foundationsToken: ' + r.status);
        return r.json.accessToken;
      },
      base: async () => {
        if (!bb.badge.uuid) { const c = await call('GET', I); bb.badge.uuid = c.json.foundationsId; }
        return B + '/foundations/eu.prod/prod/lms-achievements/api/v1/tenants/' + bb.badge.TENANT + '/courses/' + bb.badge.uuid + '/achievements';
      },
      call: async (method, suffix, body) => {
        const url = (await bb.badge.base()) + (suffix || '');
        const headers = { Authorization: 'Bearer ' + (await bb.badge.token()) };
        if (body) headers['Content-Type'] = 'application/json';
        const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
        const text = await r.text();
        let json = null; try { json = JSON.parse(text); } catch (e) {}
        return { status: r.status, ok: r.ok, json, text: json ? undefined : text.slice(0, 500) };
      },
      list: () => bb.badge.call('GET'),
      counts: () => bb.badge.call('GET', '/memberships/count'),
      // Draft badge: name, description (<= 500 chars), gradebook column id, minimum points.
      create: (name, description, columnId, minGrade, opts) => bb.badge.call('POST', '', {
        name, description, image: (opts && opts.image) || bb.badge.IMG.check, published: false,
        ltiPlacement: null, ltiBadgeUrl: null, customBadge: null, customBadgeUnsplashPhotoId: null,
        customBadgeImageSource: null, customBadgeAlt: null,
        rules: [{ name: 'r' + Math.random().toString(36).slice(2, 7), criteria: [{ type: 'Grade', columnId, minGrade, maxGrade: null, gradingSchema: 'Points' }] }],
      }),
      patch: (id, fields) => bb.badge.call('PATCH', '/' + id, fields),
      publish: (id) => bb.badge.call('PATCH', '/' + id, { published: true }),
      remove: (id) => bb.badge.call('DELETE', '/' + id),
    },
    // ---- overview --------------------------------------------------------
    // Everything in the course at a glance. The calendar window defaults to
    // 120 days back and 240 days ahead; pass ISO instants to change it.
    state: async (sinceIso, untilIso) => {
      const since = sinceIso || new Date(Date.now() - 120 * 864e5).toISOString();
      const until = untilIso || new Date(Date.now() + 240 * 864e5).toISOString();
      const [c, cols, anns, cal] = await Promise.all([
        bb.all(P + '/contents?recursive=true&fields=id,parentId,title,contentHandler.id,availability.available'),
        bb.all(P2 + '/gradebook/columns?fields=id,name,score.possible'),
        bb.all(P + '/announcements?fields=id,title,created'),
        bb.calendar(since, until),
      ]);
      return { contents: c, columns: cols, announcements: anns, calendar: cal };
    },
  };
  return 'bb loaded';
})();
