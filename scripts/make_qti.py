r"""Build a QTI 2.1 question-bank package for Blackboard Ultra from a plain
text question file. Part of the blackboard-ultra skill.

    python ~/.claude/skills/blackboard-ultra/scripts/make_qti.py blackboard/kc/01-getting-started.md
    python ~/.claude/skills/blackboard-ultra/scripts/make_qti.py questions.md -o out.zip

The package mirrors what Blackboard's own "Export question bank" writes
(see references/qti.md): imsmanifest.xml, qti21/question_bank00001.xml
listing the items, one qti21/assessmentItemNNNNN.xml per question. It also
writes <name>.expect.json beside the zip for bb.verifyBank. Import with
bb.importQtiFromLocal('<repo-relative path to the zip>').

Question file format (references/qti.md has the full description):

    # Bank title

    ## (mc) Optional question title
    Question text. Blank lines separate paragraphs. `code` becomes <code>.
    * the correct option
    - a wrong option
    - a wrong option
    > Feedback shown after the deadline.
    > ```c
    > code in feedback keeps its indentation (one <pre> per line)
    > ```

Types: mc (one correct), ma (several correct, all-or-nothing), tf (options
True/False), essay (no options; its > feedback is written too, unverified
on import), fib (blanks written as [answer|alt]; no other square bracket
anywhere in the question, Blackboard forbids it).
Points: "(mc, 2)". Standard library only, on purpose.
"""
import argparse
import html
import json
import re
import sys
import zipfile
from pathlib import Path

QTI_NS = 'http://www.imsglobal.org/xsd/imsqti_v2p1'
ITEM_HEAD = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<assessmentItem xmlns="%s" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
    'xsi:schemaLocation="%s http://www.imsglobal.org/xsd/qti/qtiv2p1/imsqti_v2p1.xsd" '
    'adaptive="false" timeDependent="false" identifier="%%s" title="%%s">\n' % (QTI_NS, QTI_NS)
)


# ---------------------------------------------------------------- parsing

def inline(text):
    """Escape text for XML, turning `x` into <code>x</code> and **x** into
    <strong>x</strong>. Code spans are set aside first, so `int **p` keeps
    its asterisks, and bold may contain code: **the `else`**."""
    parts = re.split(r'(`[^`]*`)', text)
    out, codes = [], []
    for p in parts:
        if p.startswith('`') and p.endswith('`') and len(p) >= 2:
            codes.append('<code>' + html.escape(p[1:-1], quote=False) + '</code>')
            out.append('\x00%d\x00' % (len(codes) - 1))
        else:
            out.append(html.escape(p, quote=False))
    s = re.sub(r'\*\*(?=\S)(.+?)(?<=\S)\*\*', r'<strong>\1</strong>', ''.join(out))
    return re.sub(r'\x00(\d+)\x00', lambda m: codes[int(m.group(1))], s)


def code_line(ln):
    """One line of a fenced block -> one <pre>, the way Blackboard's own
    export writes code (see QTI.md): leading spaces as &#xa0;."""
    stripped = ln.lstrip(' ')
    lead = '&#xa0;' * (len(ln) - len(stripped))
    return '<pre>' + lead + (html.escape(stripped, quote=False) or '&#xa0;') + '</pre>'


def paragraphs(lines):
    """Lines of prose -> <p>...</p> blocks. A ``` fenced block becomes one
    <pre> per line, verbatim: no backtick handling inside it."""
    blocks, cur, code = [], [], False
    for ln in lines + ['']:
        if ln.strip().startswith('```'):
            if cur:
                blocks.append('<p>' + inline(' '.join(cur)) + '</p>')
                cur = []
            code = not code
            continue
        if code:
            blocks.append(code_line(ln.rstrip()))
        elif ln.strip():
            cur.append(ln.strip())
        elif cur:
            blocks.append('<p>' + inline(' '.join(cur)) + '</p>')
            cur = []
    return ''.join(blocks)


HEAD_RE = re.compile(r'^##\s*(?:\(\s*(\w+)\s*(?:,\s*([\d.]+))?\s*\))?\s*(.*)$')
BLANK_RE = re.compile(r'\[([^\[\]]+)\]')


def parse(text):
    lines = text.splitlines()
    title, questions, q = None, [], None
    for ln in lines:
        if ln.startswith('# ') and title is None:
            title = ln[2:].strip()
            continue
        m = HEAD_RE.match(ln)
        if ln.startswith('## ') and m:
            q = {'type': (m.group(1) or 'mc').lower(), 'points': float(m.group(2) or 1),
                 'title': m.group(3).strip(), 'text': [], 'options': [], 'feedback': []}
            questions.append(q)
            continue
        if q is None:
            continue
        s = ln.strip()
        if s.startswith('* ') or s.startswith('- '):
            q['options'].append((s.startswith('* '), s[2:].strip()))
        elif s.startswith('>'):
            # Drop '>' and one space only, so a ``` block in the feedback
            # keeps its indentation; prose lines are stripped by paragraphs().
            fb = s[1:]
            q['feedback'].append((fb[1:] if fb.startswith(' ') else fb).rstrip())
        elif q['options'] and s:
            # continuation of the last option
            correct, txt = q['options'][-1]
            q['options'][-1] = (correct, txt + ' ' + s)
        else:
            q['text'].append(ln)
    if not title:
        sys.exit('question file needs a "# Bank title" line')
    for i, q in enumerate(questions, 1):
        q['n'] = i
        check(q)
    return title, questions


def check(q):
    n, t, ncorrect = q['n'], q['type'], sum(1 for c, _ in q['options'] if c)
    if t not in ('mc', 'ma', 'tf', 'essay', 'fib'):
        sys.exit('Q%d: unknown type %r' % (n, t))
    if not ''.join(q['text']).strip():
        sys.exit('Q%d: no question text' % n)
    if t == 'mc' and (ncorrect != 1 or len(q['options']) < 2):
        sys.exit('Q%d: mc needs one "* correct" and at least one "- wrong" option' % n)
    if t == 'ma' and (ncorrect < 1 or len(q['options']) < 2):
        sys.exit('Q%d: ma needs at least one "* correct" option' % n)
    if t == 'tf':
        opts = [o.lower() for _, o in q['options']]
        if sorted(opts) != ['false', 'true'] or ncorrect != 1:
            sys.exit('Q%d: tf needs exactly the options True and False, one starred' % n)
    if t == 'essay' and q['options']:
        sys.exit('Q%d: essay takes no options' % n)
    if t == 'fib':
        check_fib(q)


def check_fib(q):
    """Blackboard treats every [...] in a fill-in-blank text as a blank: in
    prose, in <code>, even entity-encoded (verified 2026-09-15: the API
    answers 400 "There is no answer for the blank tT"). So the generator
    does the same, backticks and fenced blocks included, and a fib question
    cannot contain a literal square bracket anywhere: a regex class or a
    Python list in one has to be reworded. build() prints every blank it
    found so a stray one is seen before the import, not after."""
    n, text = q['n'], '\n'.join(q['text'])
    blanks = BLANK_RE.findall(text)
    rest = BLANK_RE.sub('', text)
    if '[' in rest or ']' in rest:
        sys.exit('Q%d: fib has an unmatched or nested bracket; Blackboard reads every [...] as a blank, reword it' % n)
    if not blanks:
        sys.exit('Q%d: fib needs at least one [blank] in the text' % n)
    for b in blanks:
        if not b.strip() or not all(a.strip() for a in b.split('|')):
            sys.exit('Q%d: fib blank [%s] has an empty answer' % (n, b))


# ------------------------------------------------------------ item writers

def outcome(identifier, base, default=None):
    s = '<outcomeDeclaration identifier="%s" cardinality="single" baseType="%s"' % (identifier, base)
    if default is None:
        return s + '/>\n'
    return s + '><defaultValue><value>%s</value></defaultValue></outcomeDeclaration>\n' % default


def feedback_block(q):
    fb = paragraphs(q['feedback']) if q['feedback'] else ''
    if not fb:
        return ''
    return ('<modalFeedback outcomeIdentifier="FEEDBACKBASIC" identifier="correct_fb" showHide="show">%s</modalFeedback>\n'
            '<modalFeedback outcomeIdentifier="FEEDBACKBASIC" identifier="incorrect_fb" showHide="show">%s</modalFeedback>\n'
            % (fb, fb))


def processing(points):
    return (
        '<responseProcessing>\n<responseCondition>\n<responseIf>\n'
        '<match><variable identifier="RESPONSE"/><correct identifier="RESPONSE"/></match>\n'
        '<setOutcomeValue identifier="SCORE"><baseValue baseType="float">%s</baseValue></setOutcomeValue>\n'
        '<setOutcomeValue identifier="FEEDBACKBASIC"><baseValue baseType="identifier">correct_fb</baseValue></setOutcomeValue>\n'
        '</responseIf>\n<responseElse>\n'
        '<setOutcomeValue identifier="SCORE"><baseValue baseType="float">0</baseValue></setOutcomeValue>\n'
        '<setOutcomeValue identifier="FEEDBACKBASIC"><baseValue baseType="identifier">incorrect_fb</baseValue></setOutcomeValue>\n'
        '</responseElse>\n</responseCondition>\n</responseProcessing>\n' % fmt(points)
    )


def fmt(x):
    return ('%g' % x)


def choice_item(q, ident, multiple):
    ids = ['choice_%d' % i for i in range(1, len(q['options']) + 1)]
    correct = [i for i, (c, _) in zip(ids, q['options']) if c]
    card = 'multiple' if multiple else 'single'
    s = ITEM_HEAD % (ident, html.escape(q['title'] or 'Question %d' % q['n'], quote=True))
    s += '<responseDeclaration identifier="RESPONSE" cardinality="%s" baseType="identifier"><correctResponse>' % card
    s += ''.join('<value>%s</value>' % c for c in correct)
    s += '</correctResponse></responseDeclaration>\n'
    s += outcome('SCORE', 'float', 0) + outcome('FEEDBACKBASIC', 'identifier') + outcome('MAXSCORE', 'float', fmt(q['points']))
    s += '<itemBody>\n<div>%s</div>\n' % paragraphs(q['text'])
    shuffle = 'false' if q['type'] == 'tf' else 'true'
    s += '<choiceInteraction responseIdentifier="RESPONSE" shuffle="%s" maxChoices="%d">\n' % (shuffle, 0 if multiple else 1)
    for i, (_, txt) in zip(ids, q['options']):
        fixed = ' fixed="true"' if q['type'] == 'tf' else ''
        s += '<simpleChoice identifier="%s"%s><p>%s</p></simpleChoice>\n' % (i, fixed, inline(txt))
    s += '</choiceInteraction>\n</itemBody>\n'
    s += processing(q['points']) + feedback_block(q)
    return s + '</assessmentItem>\n'


def essay_item(q, ident):
    # Same shape as Blackboard's own export of an essay question (which had
    # no feedback). The '>' feedback goes in the two modalFeedback blocks the
    # other types use, after the itemBody and with no responseProcessing, as
    # fib_item does. Not yet verified on import (references/qti.md).
    s = ITEM_HEAD % (ident, html.escape(q['title'] or 'Question %d' % q['n'], quote=True))
    s += '<responseDeclaration cardinality="single" baseType="string" identifier="RESPONSE"/>\n'
    s += outcome('SCORE', 'float', 0) + outcome('FEEDBACKBASIC', 'identifier') + outcome('MAXSCORE', 'float', fmt(q['points']))
    s += '<itemBody>\n<div>%s</div>\n<extendedTextInteraction responseIdentifier="RESPONSE"/>\n</itemBody>\n' % paragraphs(q['text'])
    s += feedback_block(q)
    return s + '</assessmentItem>\n'


def fib_item(q, ident):
    """Blackboard's own shape for a Fill in the Blank question, copied from
    an export of a hand-made one (QTI.md, "What Blackboard exports for a
    fib", 2026-09-15). The importer does NOT honour a QTI-standard inline
    textEntryInteraction: it strips every interaction from the text and
    appends one anchor after it, so a gap in mid-sentence is lost. What it
    keeps in place is Blackboard's own marker, the literal text [BLANK-n]
    where the gap is (the export wraps it in <a href="">, which the importer
    leaves behind as an empty anchor; bare text imports clean), with the
    interactions listed after the text and the response identifiers named
    BLANK-n. Every accepted spelling is a correctResponse value and a
    mapEntry worth 100 (percent). Verified by import and read-back."""
    blanks = []

    def sub(m):
        blanks.append([a.strip() for a in m.group(1).split('|')])
        return '[BLANK-%d]' % len(blanks)
    # The marker survives escaping untouched, in prose and in a <pre> line.
    marked = paragraphs([BLANK_RE.sub(sub, l) for l in q['text']])
    s = ITEM_HEAD % (ident, html.escape(q['title'] or 'Question %d' % q['n'], quote=True))
    for i, alts in enumerate(blanks, 1):
        card = 'single' if len(alts) == 1 else 'multiple'
        s += '<responseDeclaration identifier="BLANK-%d" cardinality="%s" baseType="string">' % (i, card)
        s += '<correctResponse>' + ''.join('<value>%s</value>' % html.escape(a, quote=False) for a in alts) + '</correctResponse>'
        s += '<mapping>' + ''.join(
            '<mapEntry mapKey="%s" caseSensitive="false" mappedValue="100.0"/>' % html.escape(a, quote=True) for a in alts)
        s += '</mapping></responseDeclaration>\n'
    s += outcome('SCORE', 'float', 0) + outcome('FEEDBACKBASIC', 'identifier') + outcome('MAXSCORE', 'float', fmt(q['points']))
    s += '<itemBody>\n<div>%s</div>\n' % marked
    s += ''.join('<p><textEntryInteraction responseIdentifier="BLANK-%d"/></p>\n' % i for i in range(1, len(blanks) + 1))
    s += '</itemBody>\n' + feedback_block(q)
    return s + '</assessmentItem>\n'


def plain(html_text):
    """HTML -> the text a reader sees, whitespace collapsed; how bb.verifyBank
    flattens Blackboard's stored text too, so the two compare equal."""
    t = re.sub(r'<[^>]+>', '', html_text).replace('&#xa0;', ' ')
    return re.sub(r'\s+', ' ', html.unescape(t)).strip()


def expectation(q):
    e = {'n': q['n'], 'type': q['type'], 'title': q['title'] or 'Question %d' % q['n'], 'points': q['points']}
    if q['type'] in ('mc', 'ma', 'tf'):
        e['options'] = len(q['options'])
        e['correct'] = [i for i, (c, _) in enumerate(q['options'], 1) if c]
    if q['type'] == 'fib':
        blanks = []
        marked = paragraphs([BLANK_RE.sub(lambda m: (blanks.append([a.strip() for a in m.group(1).split('|')]), '[BLANK-%d]' % len(blanks))[1], l) for l in q['text']])
        e['text'] = plain(marked)
        e['blanks'] = {'BLANK-%d' % i: alts for i, alts in enumerate(blanks, 1)}
    return e


def item_xml(q, ident):
    if q['type'] in ('mc', 'tf'):
        return choice_item(q, ident, multiple=False)
    if q['type'] == 'ma':
        return choice_item(q, ident, multiple=True)
    if q['type'] == 'essay':
        return essay_item(q, ident)
    return fib_item(q, ident)


# ---------------------------------------------------------------- package

def bank_xml(title, idents):
    s = ('<?xml version="1.0" encoding="UTF-8"?>\n'
         '<assessmentTest xmlns="%s" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
         'xsi:schemaLocation="%s http://www.imsglobal.org/xsd/qti/qtiv2p1/imsqti_v2p1.xsd" '
         'identifier="question_bank00001" title="%s">\n' % (QTI_NS, QTI_NS, html.escape(title, quote=True)))
    s += '<testPart identifier="question_bank00001_1" navigationMode="nonlinear" submissionMode="simultaneous">\n'
    s += '<assessmentSection identifier="question_bank00001_1_1" visible="false" title="Section 1">\n'
    s += ''.join('<assessmentItemRef identifier="%s" href="%s.xml"/>\n' % (i, i) for i in idents)
    return s + '</assessmentSection>\n</testPart>\n</assessmentTest>\n'


def manifest_xml(idents):
    s = ('<?xml version="1.0" encoding="UTF-8"?>\n'
         '<manifest identifier="man00001" xmlns="http://www.imsglobal.org/xsd/imscp_v1p1" '
         'xmlns:imsqti="http://www.imsglobal.org/xsd/imsqti_metadata_v2p1" '
         'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
         'xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 http://www.imsglobal.org/xsd/imscp_v1p2.xsd">\n'
         '<metadata><schema>QTIv2.1</schema><schemaversion>2.0</schemaversion></metadata>\n'
         '<organizations/>\n<resources>\n'
         '<resource href="qti21/question_bank00001.xml" identifier="question_bank00001" type="imsqti_test_xmlv2p1">'
         '<file href="qti21/question_bank00001.xml"/>')
    s += ''.join('<dependency identifierref="%s"/>' % i for i in idents)
    s += '</resource>\n'
    for i in idents:
        s += '<resource href="qti21/%s.xml" identifier="%s" type="imsqti_item_xmlv2p1"><file href="qti21/%s.xml"/></resource>\n' % (i, i, i)
    return s + '</resources>\n</manifest>\n'


def build(src, out):
    title, questions = parse(Path(src).read_text(encoding='utf-8'))
    idents = ['assessmentItem%05d' % q['n'] for q in questions]
    files = {'imsmanifest.xml': manifest_xml(idents), 'qti21/question_bank00001.xml': bank_xml(title, idents)}
    for q, i in zip(questions, idents):
        files['qti21/%s.xml' % i] = item_xml(q, i)
    # Every file must be well-formed XML before it goes in the zip.
    import xml.etree.ElementTree as ET
    for name, xml in files.items():
        ET.fromstring(xml.encode('utf-8'))
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, xml in files.items():
            z.writestr(name, xml)
    # What Blackboard should hold after the import, for bb.verifyBank
    # (bb.js): per question the type, title, points, option count and
    # correct positions, and for a fib the text with [BLANK-n] markers and
    # the accepted spellings. Written beside the zip.
    expect = {'title': title, 'questions': [expectation(q) for q in questions]}
    expect_path = re.sub(r'\.qti\.zip$|\.zip$', '', str(out)) + '.expect.json'
    Path(expect_path).write_text(json.dumps(expect, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    counts = {}
    for q in questions:
        counts[q['type']] = counts.get(q['type'], 0) + 1
    print('%s: %d questions (%s) -> %s' % (title, len(questions), ', '.join('%s %d' % kv for kv in sorted(counts.items())), out))
    # Every blank the generator saw, so a stray bracket shows up as an
    # extra "answer" here instead of on Blackboard.
    for q in questions:
        if q['type'] == 'fib':
            blanks = BLANK_RE.findall('\n'.join(q['text']))
            print('  Q%d fib %s: %d blank%s: %s' % (q['n'], q['title'], len(blanks), '' if len(blanks) == 1 else 's', ' | '.join(blanks)))


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(errors='replace')
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('source', help='question file (.md)')
    ap.add_argument('-o', '--out', help='output .zip (default: beside the source)')
    a = ap.parse_args()
    out = a.out or str(Path(a.source).with_suffix('.qti.zip'))
    build(a.source, out)


if __name__ == '__main__':
    main()
