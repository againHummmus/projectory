// Notes are stored as the editor's JSON document. Everything else (tab title, search text, what Claude reads)
// is derived from it here, so the renderer, main and MCP always agree.

interface DocNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type?: string; attrs?: Record<string, unknown> }[];
  content?: DocNode[];
}

export function parseNote(body: string): DocNode | null {
  if (!body) return null;
  try {
    const doc = JSON.parse(body) as DocNode;
    return doc && typeof doc === 'object' && doc.type === 'doc' ? doc : null;
  } catch {
    return null;
  }
}

function inline(node: DocNode): string {
  if (node.type === 'hardBreak') return '\n';
  if (typeof node.text !== 'string') return (node.content ?? []).map(inline).join('');
  return (node.marks ?? []).reduce((text, mark) => {
    switch (mark.type) {
      case 'bold':
        return `**${text}**`;
      case 'italic':
        return `*${text}*`;
      case 'strike':
        return `~~${text}~~`;
      case 'code':
        return `\`${text}\``;
      case 'link':
        return `[${text}](${String(mark.attrs?.href ?? '')})`;
      default:
        return text; // underline has no Markdown form
    }
  }, node.text);
}

const plain = (node: DocNode): string =>
  node.type === 'hardBreak' ? '\n' : (node.text ?? (node.content ?? []).map(plain).join(''));

const indent = (text: string, by: string) => text.split('\n').join(`\n${by}`);

function blocks(nodes: DocNode[] | undefined, separator = '\n\n'): string {
  return (nodes ?? []).map(block).join(separator);
}

function list(node: DocNode, marker: (item: DocNode, index: number) => string): string {
  return (node.content ?? [])
    .map((item, i) => {
      const m = marker(item, i);
      return m + indent(blocks(item.content, '\n'), ' '.repeat(m.length));
    })
    .join('\n');
}

function block(node: DocNode): string {
  switch (node.type) {
    case 'heading':
      return `${'#'.repeat(Math.min(6, Math.max(1, Number(node.attrs?.level) || 1)))} ${inline(node)}`;
    case 'bulletList':
      return list(node, () => '- ');
    case 'orderedList':
      return list(node, (_item, i) => `${(Number(node.attrs?.start) || 1) + i}. `);
    case 'taskList':
      return list(node, (item) => (item.attrs?.checked ? '- [x] ' : '- [ ] '));
    case 'blockquote':
      return `> ${indent(blocks(node.content), '> ')}`;
    case 'codeBlock':
      return `\`\`\`${String(node.attrs?.language ?? '')}\n${plain(node)}\n\`\`\``;
    case 'horizontalRule':
      return '---';
    default:
      return inline(node);
  }
}

export function noteToMarkdown(body: string): string {
  const doc = parseNote(body);
  return doc ? blocks(doc.content).trim() : '';
}

function lines(node: DocNode, out: string[]): void {
  const isTextBlock = node.type === 'paragraph' || node.type === 'heading' || node.type === 'codeBlock';
  if (isTextBlock) out.push(...plain(node).split('\n'));
  else for (const child of node.content ?? []) lines(child, out);
}

/** Note text without any formatting. */
export function noteToText(body: string): string {
  const doc = parseNote(body);
  if (!doc) return '';
  const out: string[] = [];
  lines(doc, out);
  return out
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

/** First non-empty line; '' for an empty note. */
export function noteTitle(body: string): string {
  return noteToText(body).split('\n', 1)[0].slice(0, 80);
}

// ---------- Markdown → note (what Claude writes through MCP) ----------

/** The order of marks in the editor's schema: a text node must list its marks in it. */
const MARK_ORDER = ['link', 'bold', 'code', 'italic', 'strike', 'underline'];
type Mark = NonNullable<DocNode['marks']>[number];

function textNode(text: string, marks: Mark[]): DocNode {
  if (!marks.length) return { type: 'text', text };
  const sorted = [...marks].sort((a, b) => MARK_ORDER.indexOf(a.type ?? '') - MARK_ORDER.indexOf(b.type ?? ''));
  return { type: 'text', text, marks: sorted };
}

const INLINE_RULES: [RegExp, (m: RegExpExecArray) => { text: string; mark: Mark }][] = [
  [/^\[([^\]\n]+)\]\(([^)\s]+)\)/, (m) => ({ text: m[1], mark: { type: 'link', attrs: { href: m[2] } } })],
  [/^\*\*(?!\s)([^\n]+?)\*\*/, (m) => ({ text: m[1], mark: { type: 'bold' } })],
  [/^__(?!\s)([^\n]+?)__(?![A-Za-z0-9])/, (m) => ({ text: m[1], mark: { type: 'bold' } })],
  [/^~~(?!\s)([^\n]+?)~~/, (m) => ({ text: m[1], mark: { type: 'strike' } })],
  [/^\*(?![\s*])([^\n*]+?)\*/, (m) => ({ text: m[1], mark: { type: 'italic' } })],
  [/^_(?![\s_])([^\n_]+?)_(?![A-Za-z0-9])/, (m) => ({ text: m[1], mark: { type: 'italic' } })],
];

function parseInline(source: string, marks: Mark[] = []): DocNode[] {
  const out: DocNode[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer) out.push(textNode(buffer, marks));
    buffer = '';
  };
  let i = 0;
  outer: while (i < source.length) {
    const rest = source.slice(i);
    const ch = rest[0];
    if (ch === '\\' && /^\\[\\`*_~[\]()#>!+.-]/.test(rest)) {
      buffer += rest[1];
      i += 2;
      continue;
    }
    if (ch === '\n') {
      flush();
      out.push({ type: 'hardBreak' });
      i++;
      continue;
    }
    // Code takes no other marks in the editor.
    const code = /^`([^`\n]+)`/.exec(rest);
    if (code) {
      flush();
      out.push(textNode(code[1], [{ type: 'code' }]));
      i += code[0].length;
      continue;
    }
    // _ opens italic only at the start of a word: snake_case stays as it is.
    const wordStart = i === 0 || !/[A-Za-z0-9]/.test(source[i - 1]);
    for (const [re, make] of INLINE_RULES) {
      if (ch === '_' && !wordStart) break;
      const m = re.exec(rest);
      if (!m) continue;
      const { text, mark } = make(m);
      if (marks.some((x) => x.type === mark.type)) continue;
      flush();
      out.push(...parseInline(text, [...marks, mark]));
      i += m[0].length;
      continue outer;
    }
    buffer += ch;
    i++;
  }
  flush();
  return out;
}

const paragraph = (text: string): DocNode => {
  const content = parseInline(text);
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
};

const FENCE = /^\s*(```|~~~)\s*([\w+#.-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TASK = /^\[([ xX])\]\s+(.*)$/;

type ListKind = 'bulletList' | 'orderedList' | 'taskList';

function itemKind(marker: string, text: string): ListKind {
  if (/\d/.test(marker)) return 'orderedList';
  return TASK.test(text) ? 'taskList' : 'bulletList';
}

const startsBlock = (line: string) =>
  FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);

function parseBlocks(lines: string[]): DocNode[] {
  const out: DocNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
      i++; // the closing fence
      const text = body.join('\n');
      out.push({
        type: 'codeBlock',
        attrs: { language: fence[2] || null },
        ...(text ? { content: [{ type: 'text', text }] } : {}),
      });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const content = parseInline(heading[2]);
      out.push({
        type: 'heading',
        attrs: { level: Math.min(3, heading[1].length) },
        ...(content.length ? { content } : {}),
      });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push({ type: 'horizontalRule' });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) inner.push(QUOTE.exec(lines[i++])![1]);
      const content = parseBlocks(inner);
      out.push({ type: 'blockquote', content: content.length ? content : [{ type: 'paragraph' }] });
      continue;
    }
    const first = ITEM.exec(line);
    if (first) {
      const indent = first[1].length;
      const kind = itemKind(first[2], first[3]);
      const items: DocNode[] = [];
      while (i < lines.length) {
        const m = ITEM.exec(lines[i]);
        if (!m || m[1].length !== indent || itemKind(m[2], m[3]) !== kind) break;
        // The item's own lines: everything indented deeper than its marker, blank lines included.
        const offset = m[1].length + m[2].length + 1;
        const own = [m[3]];
        i++;
        while (i < lines.length) {
          const next = lines[i];
          const depth = next.length - next.trimStart().length;
          if (next.trim() && depth <= indent) break;
          if (!next.trim() && !(lines[i + 1] ?? '').trim()) break;
          own.push(next.slice(Math.min(depth, offset)));
          i++;
        }
        while (own.length && !own[own.length - 1].trim()) own.pop();
        let checked = false;
        if (kind === 'taskList') {
          const task = TASK.exec(own[0])!;
          checked = task[1] !== ' ';
          own[0] = task[2];
        }
        const content = parseBlocks(own);
        if (content[0]?.type !== 'paragraph') content.unshift({ type: 'paragraph' });
        items.push(
          kind === 'taskList' ? { type: 'taskItem', attrs: { checked }, content } : { type: 'listItem', content },
        );
      }
      const start = kind === 'orderedList' ? parseInt(first[2], 10) : 1;
      out.push({ type: kind, ...(start !== 1 ? { attrs: { start } } : {}), content: items });
      continue;
    }
    // A paragraph runs until a blank line or another block; its line breaks are kept.
    const text: string[] = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) text.push(lines[i++].trim());
    out.push(paragraph(text.join('\n')));
  }
  return out;
}

/** A note body from Markdown. The first line becomes the note's title, as in the editor. */
export function markdownToNote(markdown: string): string {
  const content = parseBlocks(markdown.replace(/\r\n?/g, '\n').split('\n'));
  return JSON.stringify({ type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] });
}
