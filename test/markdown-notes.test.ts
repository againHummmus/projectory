// Markdown that Claude writes through MCP becomes a note the editor can open.
import { getSchema } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { StarterKit } from '@tiptap/starter-kit';
import { describe, expect, it } from 'vitest';
import { markdownToNote, noteTitle, noteToMarkdown } from '../src/shared/notes';

// The same extensions as the note editor (ui/notes.tsx).
const schema = getSchema([
  StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
  TaskList,
  TaskItem.configure({ nested: true }),
]);

/** Throws if the editor would reject the document. */
const check = (body: string) => schema.nodeFromJSON(JSON.parse(body)).check();

const SAMPLE = [
  '# Launch plan',
  '',
  'Ship **before** the *holiday*, see [the board](https://example.com/board) and `pnpm build`.',
  'Second line of the same paragraph with ~~old~~ and **bold [link](https://x.dev)**.',
  '',
  '## Steps',
  '',
  '1. Freeze features',
  '2. Write the changelog',
  '   - draft',
  '   - review',
  '',
  '- [ ] Record the video',
  '- [x] Buy the domain',
  '',
  '> Keep it small',
  '',
  '```ts',
  'const a = 1;',
  '```',
  '',
  '---',
  '',
  'my_var_name stays as it is.',
].join('\n');

describe('markdownToNote', () => {
  it('builds a document the editor accepts', () => {
    expect(() => check(markdownToNote(SAMPLE))).not.toThrow();
    expect(() => check(markdownToNote(''))).not.toThrow();
    expect(() => check(markdownToNote('- \n1. \n- [ ] '))).not.toThrow();
    expect(() => check(markdownToNote('#### deep\n```\n```\n>'))).not.toThrow();
  });

  it('keeps escaped marks as plain text', () => {
    const doc = JSON.parse(markdownToNote('\\*not italic\\* and 2 * 3 * 4'));
    expect(doc.content[0].content).toEqual([{ type: 'text', text: '*not italic* and 2 * 3 * 4' }]);
  });

  it('takes the first line as the title', () => {
    expect(noteTitle(markdownToNote(SAMPLE))).toBe('Launch plan');
    expect(noteTitle(markdownToNote('Just a line\nand more'))).toBe('Just a line');
  });

  it('reads back as the same Markdown', () => {
    const md = noteToMarkdown(markdownToNote(SAMPLE));
    expect(md).toContain('# Launch plan');
    expect(md).toContain('Ship **before** the *holiday*, see [the board](https://example.com/board) and `pnpm build`.');
    expect(md).toContain('1. Freeze features');
    expect(md).toContain('- [ ] Record the video');
    expect(md).toContain('- [x] Buy the domain');
    expect(md).toContain('> Keep it small');
    expect(md).toContain('```ts\nconst a = 1;\n```');
    expect(md).toContain('my_var_name stays as it is.');
    expect(noteToMarkdown(markdownToNote(md))).toBe(md);
  });
});
