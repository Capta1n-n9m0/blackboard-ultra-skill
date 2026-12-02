"""Blackboard essay answers (HTML) -> plain text with the student's own lines; per-student answer files.

Import:  from essay_text import h2t      h2t(answer["givenAnswer"]["rawText"]) -> str
CLI:     python -I essay_text.py <export.json from export_test.js> <out dir>
         writes <out dir>/<Given-Family-StudentId>.md: every question of the attempt in order,
         choices vs correct, fill-ins vs accepted, essays as text in ``` blocks.

Why a parser: the Ultra editor stores a pasted program as one <pre> (or <p>) per line, sometimes
with <br> or real newlines inside one <pre>, leading spaces as &nbsp; (pasting often halves the
indentation: 4 spaces arrive as 2 &nbsp;), and a line starting "1." may become <ol><li>. Stripping
tags without ending a line at </pre> glues a whole program onto one line (seen 2026-12-02).
Verified on CSCI 1101 Quiz 6: 37 program answers reproduce the code-page source line for line.
Standard library only.
"""
import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path


class _Text(HTMLParser):
    BLOCK = {"p", "pre", "div", "li", "ol", "ul", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "tr", "table"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lines, self.cur, self.pre, self.ol, self.starts = [], [], 0, [], []

    def _end_line(self, force=False):
        if self.cur or force:
            self.lines.append("".join(self.cur))
        self.cur = []

    def handle_starttag(self, tag, attrs):
        if tag == "br":
            self._end_line(force=True)
        elif tag in self.BLOCK:
            self._end_line()
            self.starts.append(len(self.lines))
            if tag == "pre":
                self.pre += 1
            elif tag == "ol":
                self.ol.append(0)
            elif tag == "li":   # a line the editor turned into a list item: keep its number
                if self.ol:
                    self.ol[-1] += 1
                    self.cur.append(f"{self.ol[-1]}. ")
                else:
                    self.cur.append("- ")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if tag in self.BLOCK:
            if tag == "pre":
                self.pre = max(0, self.pre - 1)
            elif tag == "ol" and self.ol:
                self.ol.pop()
            # an empty block (<pre> </pre>, <p></p>) is a blank line; one that already
            # produced lines (<p>x<br></p>) adds none
            start = self.starts.pop() if self.starts else len(self.lines)
            self._end_line(force=tag in ("p", "pre", "li") and len(self.lines) == start)

    def handle_data(self, data):
        data = data.replace("\xa0", " ")
        if self.pre:   # inside <pre> newlines are the student's
            for i, part in enumerate(data.split("\n")):
                if i:
                    self._end_line(force=True)
                self.cur.append(part)
        else:          # outside <pre> source newlines are layout only
            self.cur.append(data.replace("\r", "").replace("\n", ""))


def h2t(raw):
    """Blackboard rich text -> plain text; trailing spaces trimmed, outer blank lines dropped."""
    if not raw:
        return ""
    p = _Text()
    p.feed(re.sub(r"<!--.*?-->", "", raw, flags=re.S))
    p.close()
    p._end_line()
    lines = [ln.rstrip() if ln.strip() else "" for ln in p.lines]
    while lines and not lines[-1]:
        lines.pop()
    while lines and not lines[0]:
        lines.pop(0)
    return "\n".join(lines)


def _slug(m):
    u = m.get("user") or {}
    n = u.get("name") or {}
    s = f'{(n.get("given") or "").strip()}-{(n.get("family") or "").strip()}'.replace(" ", "-")
    return re.sub(r"[^A-Za-z0-9-]", "", s) + "-" + (u.get("studentId") or u.get("userName") or m["userId"])


def write_answers(export, out):
    out.mkdir(parents=True, exist_ok=True)
    who = {m["userId"]: m for m in export["roster"]}
    n = 0
    for a in export["attempts"]:
        m = who.get(a["userId"], {"userId": a["userId"], "user": {}})
        res = (export["answers"].get(a["id"]) or {}).get("json") or {}
        lines = [f"# {export.get('column', {}).get('name', 'Test')} · {_slug(m)}", "",
                 f"Attempt `{a['id']}` · {a.get('status')} · started {a.get('created')} · submitted {a.get('attemptDate')} (UTC)", ""]
        for r in res.get("results", []):
            q = r.get("question") or {}
            t = q.get("questionType")
            if t == "presentation":
                continue
            lines += [f"## {q.get('title') or r.get('questionId')} · {q.get('points')} points · {t}", ""]
            if t == "essay":
                lines += ["```", h2t((r.get("givenAnswer") or {}).get("rawText")), "```", ""]
            elif t in ("multipleanswer", "multiplechoice", "either_or", "eitherOr"):
                opts = [h2t((o.get("answerText") or {}).get("rawText")) for o in q.get("answers") or []]
                ga = r.get("givenAnswer") or []
                chosen = [opts[i] if i < len(opts) else str(i) for i, v in enumerate(ga) if v] if isinstance(ga, list) else [str(ga)]
                right = [opts[i] for i, o in enumerate(q.get("answers") or []) if o.get("correctAnswer")]
                lines += [f"- Chosen: {' | '.join(chosen) or '(none)'}", f"- Correct: {' | '.join(right)}",
                          f"- Result: {'correct' if r.get('correct') else 'wrong'}", ""]
            elif t == "fimb":
                acc = {x.get("ident"): [v.get("value") for v in x.get("answerValues") or []] for x in q.get("answers") or []}
                lines += [f"- Given: `{json.dumps(r.get('givenAnswers') or {}, ensure_ascii=False)}`",
                          f"- Accepted: `{json.dumps(acc, ensure_ascii=False)}`",
                          f"- Result: {'correct' if r.get('correct') else ('partly' if r.get('partiallyCorrect') else 'wrong')}", ""]
            else:
                ga = {k: v for k, v in r.items() if k not in ("question", "permissions")}
                lines += [f"`{json.dumps(ga, ensure_ascii=False)[:600]}`", ""]
        (out / f"{_slug(m)}.md").write_text("\n".join(lines), encoding="utf-8")
        n += 1
    return n


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    print(write_answers(data, Path(sys.argv[2])), "answer files written")
