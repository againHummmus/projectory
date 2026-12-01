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
