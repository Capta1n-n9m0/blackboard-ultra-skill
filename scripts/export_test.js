// Export one test's full results from the instructor's tab: read-only GETs, no bb.js needed.
// Pass this whole file as browser_evaluate's `expression`, with
//   args:   {"course": "_NNNNN_1", "column": "_NNNNNN_1", "assessment": "_NNNNNNNN_1", "content": "_NNNNNNN_1"}
//   saveTo: an absolute path, e.g. <course repo>/quizzes/06/results/blackboard/<test>-raw.json
//   timeoutMs: 60000
// The ids come from the content item: GET P/contents/{content} -> contentHandler.assessmentId / gradeColumnId.
// Output: column, grades, attempts, roster (with names, student ids, e-mails), the test's questions,
// and answers[attemptId] = the internal answers route (the drawn question of every pool/block, with
// givenAnswer / givenAnswers; essays as HTML in givenAnswer.rawText -> essay_text.py).
// Personal data: save it only where the course keeps student results, never in a public place.
// Verified on CSCI 1101 Quiz 6, 2026-12-02 (24 attempts, 2.5 MB, about 10 s).
async (a) => {
  const O = location.origin, C = a.course, col = a.column;
  const g = async (p) => {
    const r = await fetch(O + p, { credentials: 'include' });
    let j = null; try { j = await r.json(); } catch (e) { /* not json */ }
    return { status: r.status, json: j };
  };
  const all = async (p) => {
    let out = [], next = p;
    while (next) {
      const r = await g(next);
      if (!r.json) return { status: r.status, results: out };
      out = out.concat(r.json.results || []);
      next = r.json.paging && r.json.paging.nextPage;
    }
    return { results: out };
  };
  const P = `/learn/api/public/v1/courses/${C}`, P2 = `/learn/api/public/v2/courses/${C}`, I = `/learn/api/v1/courses/${C}`;
  const column = (await g(`${P2}/gradebook/columns/${col}`)).json;
  const grades = await all(`${P2}/gradebook/columns/${col}/users`);
  const attempts = await all(`${P2}/gradebook/columns/${col}/attempts`);
  const roster = await all(`${P}/users?expand=user`);
  const questions = await g(`${I}/assessments/${a.assessment}/questions?expand=alignedGoals`);
  const answers = {};
  for (const at of attempts.results) answers[at.id] = await g(`${I}/gradebook/attempts/${at.id}/assessment/answers`);
  return {
    exportedAt: new Date().toISOString(), course: C, contentId: a.content, assessmentId: a.assessment,
    column, grades: grades.results, attempts: attempts.results,
    roster: roster.results.map((m) => ({
      userId: m.userId, role: m.courseRoleId, availability: m.availability, created: m.created,
      user: m.user && { userName: m.user.userName, studentId: m.user.studentId, externalId: m.user.externalId,
        name: m.user.name, email: m.user.contact && m.user.contact.email },
    })),
    questionsStatus: questions.status, questions: questions.json, answers,
  };
}
