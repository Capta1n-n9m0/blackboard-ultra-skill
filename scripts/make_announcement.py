"""Announcement md -> Blackboard HTML (BbML), as JSON for bb.js. Part of the
blackboard-ultra skill; the recipe is in references/announcements.md.

    python ~/.claude/skills/blackboard-ultra/scripts/make_announcement.py OUT.json FILE.md [FILE.md ...]

Each md file has a header with a "**Title:** ..." line, a "---" rule, and
the body in markdown: paragraphs, "- " lists, "1. " numbered lists (-> ol,
2026-10-20), **bold**, *italic*, `code`, [text](https://...) links.
OUT.json maps the file stem to [title, html].

The html is p/strong/em/ul/ol/li/code/a, blocks joined with <br>: that is how
Ultra shows an empty line between paragraphs, and it is the spacing the
user approved on 2026-09-12 (without the <br> the text looked too dense).
Post with bb.announce(title, html) (draft) and bb.publishAnnouncement(id,
title, html): a PATCH {draft:false} on its own empties the body.
"""
import html
import json
import pathlib
import re
import sys


def inline(t):
    t = html.escape(t, quote=False)
    # [text](https://...) -> a; BbML takes <a href> without target. First, so the url is left alone.
    t = re.sub(r'\[([^\]]+)\]\((https?://[^)\s]+)\)', r'<a href="\2">\1</a>', t)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'(?<![\w*])\*([^*]+?)\*(?![\w*])', r'<em>\1</em>', t)
    return t


def convert(path):
    s = pathlib.Path(path).read_text(encoding='utf-8').replace('\r\n', '\n')
    head, body = s.split('\n---\n', 1)
    title = re.search(r'\*\*Title:\*\*\s*(.+)', head).group(1).strip()
    out, para, items = [], [], []
    kind = ['ul']

    def flush():
        if para:
            out.append('<p>' + inline(' '.join(x.strip() for x in para)) + '</p>')
            para.clear()
        if items:
            k = kind[0]
            out.append(f'<{k}>' + ''.join('<li>' + inline(x) + '</li>' for x in items) + f'</{k}>')
            items.clear()

    for line in body.strip().split('\n'):
        num = re.match(r'\d+\.\s+', line)
        if not line.strip():
            flush()
        elif line.startswith('- ') or num:
            k = 'ol' if num else 'ul'
            if para or (items and kind[0] != k):
                flush()
            kind[0] = k
            items.append(line[num.end():].strip() if num else line[2:].strip())
        else:
            if items:
                flush()
            para.append(line)
    flush()
    return title, '<br>'.join(out)


def main():
    out_path, files = sys.argv[1], sys.argv[2:]
    result = {pathlib.Path(f).stem: convert(f) for f in files}
    pathlib.Path(out_path).write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding='utf-8')
    for stem, (title, h) in result.items():
        print(stem, '->', title, f'({len(h)} chars)')


if __name__ == '__main__':
    main()
