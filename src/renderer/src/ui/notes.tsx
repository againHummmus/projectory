// The project's notes: a list on the left, a rich text editor on the right. Everything is saved automatically.
// Below the notes, CLAUDE.md / AGENTS.md from the project folder: shown read-only, edited in the editor.
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { Markdown } from '@tiptap/markdown';
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  EyeOff,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  PanelLeftClose,
  PanelLeftOpen,
  Pilcrow,
  SquareArrowOutUpRight,
  Plus,
  SquareCode,
  Strikethrough,
  TextQuote,
  Trash2,
  Underline,
  type IconComponent,
} from './icons';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { noteTitle, noteToText, parseNote } from '../../../shared/notes';
import { normalizeUrl } from '../../../shared/text';
import type { AgentDoc, Note } from '../../../shared/types';
import { api, errorMessage, modKey } from '../lib/bridge';
import { useLatest } from '../lib/hooks';
import { TextDialog } from './item-dialogs';
import { Menu, useToast } from './overlay';
import { Button, IconButton, SecretWarning, Switch } from './primitives';

const SAVE_DELAY_MS = 600;

interface Tab {
  /** Stable for the life of the screen, unlike the note id, which appears with the first save. */
  key: string;
  body: string;
  visible: boolean;
  /** Goes up when the text changed outside the editor (Claude edited the note): the editor opens it again. */
  rev?: number;
}

/** What the database holds for a note, as far as this screen knows: tells Claude's edits from the user's own. */
type Synced = Map<string, { body: string; visible: boolean }>;

let drafts = 0;
const newTab = (): Tab => ({ key: `draft-${++drafts}`, body: '', visible: true });

/**
 * Saves notes one at a time, in order, so a slow save can never overwrite a newer one and a new note
 * is created once. Unsaved text is also written when the screen closes.
 */
function useNoteSaver(projectId: string, notes: Note[], synced: { current: Synced }) {
  const { show } = useToast();
  const showRef = useLatest(show);
  const ids = useRef(new Map(notes.map((n) => [n.id, n.id])));
  /** Keys of drafts hidden before their first save: they must never be created as visible. */
  const hiddenDrafts = useRef(new Set<string>());
  const pending = useRef(new Map<string, string>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<number>(undefined);

  /** Resolves false when the job failed; the next jobs still run. */
  const enqueue = useCallback(
    (job: () => Promise<void>): Promise<boolean> => {
      const result = queue.current.then(job).then(
        () => true,
        (err) => {
          showRef.current(`The note was not saved: ${errorMessage(err)}`, 'danger');
          return false;
        },
      );
      queue.current = result.then(() => {});
      return result;
    },
    [showRef],
  );

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const jobs = [...pending.current];
    pending.current.clear();
    for (const [key, body] of jobs) {
      void enqueue(async () => {
        try {
          const id = ids.current.get(key);
          if (id) {
            await api.updateNote(id, body);
            const was = synced.current.get(id);
            synced.current.set(id, { body, visible: was?.visible ?? true });
          } else if (noteToText(body)) {
            const visible = !hiddenDrafts.current.has(key);
            const created = await api.addNote(projectId, body, visible);
            ids.current.set(key, created.id);
            synced.current.set(created.id, { body, visible });
          }
        } catch (err) {
          // Keep the text for the next attempt, unless something newer is already waiting.
          if (!pending.current.has(key)) pending.current.set(key, body);
          throw err;
        }
      });
    }
  }, [enqueue, projectId, synced]);

  useEffect(() => {
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [flush]);

  const save = useCallback(
    (key: string, body: string) => {
      pending.current.set(key, body);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );

  const setVisible = useCallback(
    (key: string, visible: boolean) => {
      // Goes before any waiting text, so what was just typed is never saved to a visible note.
      const done = enqueue(async () => {
        const id = ids.current.get(key);
        if (id) {
          await api.setNoteVisible(id, visible);
          const was = synced.current.get(id);
          if (was) synced.current.set(id, { ...was, visible });
        } else if (visible) hiddenDrafts.current.delete(key);
        else hiddenDrafts.current.add(key);
      });
      flush();
      return done;
    },
    [enqueue, flush, synced],
  );

  const remove = useCallback(
    (key: string) => {
      pending.current.delete(key);
      return enqueue(async () => {
        const id = ids.current.get(key);
        if (id) await api.deleteNote(id);
        ids.current.delete(key);
      });
    },
    [enqueue],
  );

  /** The tab key of a saved note, if this screen has it. */
  const keyOf = useCallback((noteId: string): string | undefined => {
    for (const [key, id] of ids.current) if (id === noteId) return key;
    return undefined;
  }, []);
  const adopt = useCallback((noteId: string) => void ids.current.set(noteId, noteId), []);
  const isPending = useCallback((key: string) => pending.current.has(key), []);
  /** Runs after the saves that are already queued, so what they saved is known by then. */
  const afterSaves = useCallback((fn: () => void) => void queue.current.then(fn), []);

  return { save, setVisible, remove, keyOf, adopt, isPending, afterSaves };
}

const DOC_KEY = 'file:';
/** Whether the list of notes is hidden: a preference of this window, the same for every project. */
const LIST_HIDDEN_KEY = 'notes.listHidden';

function useListHidden(): [boolean, (hidden: boolean) => void] {
  const [hidden, setHidden] = useState(() => localStorage.getItem(LIST_HIDDEN_KEY) === '1');
  const change = useCallback((value: boolean) => {
    setHidden(value);
    localStorage.setItem(LIST_HIDDEN_KEY, value ? '1' : '0');
  }, []);
  return [hidden, change];
}

export function Notes({
  projectId,
  notes,
  agentDocs,
  confirm,
}: {
  projectId: string;
  notes: Note[];
  /** Live from the folder: they follow every reload of the card, unlike the notes. */
  agentDocs: AgentDoc[];
  confirm: (title: string, text: string, action?: string) => Promise<boolean>;
}) {
  // After the first render the open notes live here: reloading them from the database while typing would lose text.
  const [tabs, setTabs] = useState<Tab[]>(() =>
    notes.length ? notes.map((n) => ({ key: n.id, body: n.body, visible: n.visible !== false })) : [newTab()],
  );
  const [activeKey, setActiveKey] = useState(tabs[0].key);
  const synced = useRef<Synced>(new Map(notes.map((n) => [n.id, { body: n.body, visible: n.visible !== false }])));
  const { save, setVisible, remove, keyOf, adopt, isPending, afterSaves } = useNoteSaver(projectId, notes, synced);
  const tabsRef = useLatest(tabs);

  // Claude can add and edit notes through MCP while the screen is open. A new note joins the list; an edited one
  // takes the new text only while the user has nothing unsaved in it, otherwise the user's text wins.
  useEffect(() => {
    afterSaves(() => {
      const added: Tab[] = [];
      const changed = new Map<string, Partial<Tab>>();
      for (const n of notes) {
        const visible = n.visible !== false;
        const was = synced.current.get(n.id);
        const key = keyOf(n.id);
        if (!key) {
          // The user's own draft that is being created right now: the saver links it when the save returns.
          if (tabsRef.current.some((t) => t.key.startsWith('draft-') && t.body === n.body)) continue;
          adopt(n.id);
          synced.current.set(n.id, { body: n.body, visible });
          added.push({ key: n.id, body: n.body, visible });
          continue;
        }
        if (!was || (was.body === n.body && was.visible === visible)) continue;
        synced.current.set(n.id, { body: n.body, visible });
        const tab = tabsRef.current.find((t) => t.key === key);
        if (!tab) continue;
        const change: Partial<Tab> = {};
        if (was.visible !== visible) change.visible = visible;
        if (was.body !== n.body && tab.body === was.body && !isPending(key)) {
          change.body = n.body;
          change.rev = (tab.rev ?? 0) + 1;
        }
        if (Object.keys(change).length) changed.set(key, change);
      }
      if (!added.length && !changed.size) return;
      setTabs((list) => {
        // An empty draft that was never typed in gives its place to the first note that arrives.
        const kept = added.length ? list.filter((t) => !t.key.startsWith('draft-') || noteToText(t.body)) : list;
        return [...kept.map((t) => (changed.has(t.key) ? { ...t, ...changed.get(t.key) } : t)), ...added];
      });
    });
  }, [notes, keyOf, adopt, isPending, afterSaves, tabsRef]);
  const [listHidden, setListHidden] = useListHidden();
  const hideButton = useRef<HTMLButtonElement>(null);
  const showButton = useRef<HTMLButtonElement>(null);
  /** The button pressed goes inert with its half of the sidebar: the focus moves to the one that takes its place. */
  const toggleList = (hidden: boolean) => {
    setListHidden(hidden);
    requestAnimationFrame(() => (hidden ? showButton : hideButton).current?.focus());
  };
  const active = tabs.find((t) => t.key === activeKey) ?? tabs[0];
  // A file that left the folder gives its place back to the first note.
  const activeDoc = agentDocs.find((d) => DOC_KEY + d.file === activeKey);

  const add = () => {
    const tab = newTab();
    setTabs([...tabs, tab]);
    setActiveKey(tab.key);
  };

  const patch = (key: string, change: Partial<Tab>) =>
    setTabs((list) => list.map((t) => (t.key === key ? { ...t, ...change } : t)));

  const changeVisible = async (key: string, visible: boolean) => {
    patch(key, { visible });
    // The switch must never claim that a note is hidden when it is not.
    if (!(await setVisible(key, visible))) patch(key, { visible: !visible });
  };

  const close = async (tab: Tab) => {
    const title = noteTitle(tab.body);
    if (title && !(await confirm(`Delete note “${title}”?`, 'Its text will be deleted for good.'))) return;
    void remove(tab.key);
    const index = tabs.findIndex((t) => t.key === tab.key);
    const rest = tabs.filter((t) => t.key !== tab.key);
    const next = rest.length ? rest : [newTab()];
    setTabs(next);
    if (tab.key === activeKey) setActiveKey(next[Math.max(0, Math.min(index, next.length) - 1)].key);
  };

  return (
    <div className="notes">
      {/* Both halves stay rendered, so the sidebar can slide between them; the hidden one is inert. */}
      <div className={`notes__side ${listHidden ? 'notes__side--hidden' : ''}`}>
        <div className="notes__rail" inert={!listHidden}>
          <IconButton ref={showButton} label="Show notes list" size="sm" onClick={() => toggleList(false)}>
            <PanelLeftOpen size={18} />
          </IconButton>
          <IconButton label="New note" size="sm" onClick={add}>
            <Plus size={15} />
          </IconButton>
        </div>
        <nav className="notes__list" aria-label="Notes" inert={listHidden}>
          <div className="notes__head">
            <h2 className="section__title">Notes</h2>
            <span className="notes__count">{tabs.length}</span>
            <IconButton
              ref={hideButton}
              label="Hide notes list"
              size="sm"
              className="notes__hide"
              onClick={() => toggleList(true)}
            >
              <PanelLeftClose size={18} />
            </IconButton>
          </div>
          <ul className="notes__items">
            {tabs.map((tab) => {
              const on = !activeDoc && tab.key === active.key;
              const title = noteTitle(tab.body);
              const preview = notePreview(tab.body);
              return (
                <li key={tab.key} className={`note-item ${on ? 'note-item--on' : ''}`}>
                  <button
                    type="button"
                    className="note-item__open"
                    aria-current={on || undefined}
                    onClick={() => setActiveKey(tab.key)}
                  >
                    <span className="note-item__title">
                      <span className="note-item__label">{title || 'New note'}</span>
                      {!tab.visible && (
                        <span
                          className="note-item__hidden"
                          role="img"
                          aria-label="Hidden from Claude"
                          title="Hidden from Claude"
                        >
                          <EyeOff size={12} />
                        </span>
                      )}
                    </span>
                    <span className={`note-item__preview ${preview ? '' : 'note-item__preview--empty'}`}>
                      {preview || 'No text yet'}
                    </span>
                  </button>
                  {(title || tabs.length > 1) && (
                    <button
                      type="button"
                      className="note-item__delete"
                      aria-label={`Delete note ${title || 'New note'}`}
                      title="Delete note"
                      onClick={() => void close(tab)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <button type="button" className="notes__new" onClick={add}>
            <Plus size={14} />
            New note
          </button>
          {agentDocs.length > 0 && (
            <>
              <h3 className="notes__group">In the project folder</h3>
              <ul className="notes__items">
                {agentDocs.map((doc) => {
                  const on = doc === activeDoc;
                  const preview = docPreview(doc.text);
                  return (
                    <li key={doc.file} className={`note-item ${on ? 'note-item--on' : ''}`}>
                      <button
                        type="button"
                        className="note-item__open"
                        aria-current={on || undefined}
                        onClick={() => setActiveKey(DOC_KEY + doc.file)}
                      >
                        <span className="note-item__title">
                          <FileText size={13} className="note-item__file" />
                          <span className="note-item__label mono">{doc.file}</span>
                        </span>
                        {preview && <span className="note-item__preview">{preview}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </nav>
      </div>
      <div className="notes__editor">
        {activeDoc ? (
          <AgentDocView key={activeDoc.file} projectId={projectId} doc={activeDoc} />
        ) : (
          <>
            <NoteEditor
              key={`${active.key}:${active.rev ?? 0}`}
              body={active.body}
              onChange={(body) => {
                patch(active.key, { body });
                save(active.key, body);
              }}
              visible={active.visible}
              onVisible={(visible) => void changeVisible(active.key, visible)}
            />
            <SecretWarning value={noteToText(active.body)} />
            <p className="notes__hint">Type / at the start of a line for blocks</p>
          </>
        )}
      </div>
    </div>
  );
}

/** The text after the title line, for the list. */
function notePreview(body: string): string {
  const lines = noteToText(body)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.slice(1).join(' ');
}

/** First line of a Markdown file with its markup, for the list. */
function docPreview(text: string): string {
  const line = text.split('\n').find((l) => l.trim() && !/^(---|```|<!--)/.test(l.trim())) ?? '';
  return line
    .replace(/^\s*(#+|[-*>]|\d+\.)\s*/, '')
    .replace(/[*_`]/g, '')
    .trim();
}

// ---------- A file from the project folder, read-only ----------

function AgentDocView({ projectId, doc }: { projectId: string; doc: AgentDoc }) {
  const { show } = useToast();
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ link: { openOnClick: false } }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Markdown,
      ],
      content: doc.text,
      contentType: 'markdown',
      editable: false,
      editorProps: {
        attributes: { class: 'note-body note-body--file', 'aria-label': doc.file },
        handleDOMEvents: {
          click: (_view, event) => {
            const link = (event.target as HTMLElement).closest('a');
            if (!link) return false;
            event.preventDefault();
            // Relative links point into the project: only web addresses open from here.
            if (/^https?:/i.test(link.getAttribute('href') ?? '')) void api.openUrl(link.href);
            return true;
          },
        },
      },
    },
    [doc.text],
  );

  const open = async () => {
    try {
      const res = await api.openAgentDoc(projectId, doc.file);
      if (!res.ok) show(res.error, 'danger');
    } catch (err) {
      show(errorMessage(err), 'danger');
    }
  };

  return (
    <div className="note-editor">
      <div className="note-toolbar doc-bar">
        <FileText size={15} className="doc-bar__icon" />
        <span className="doc-bar__file mono">{doc.file}</span>
        <span className="doc-bar__hint">Read from the project folder. Claude sees it too.</span>
        <Button
          size="sm"
          className="doc-bar__open"
          icon={<SquareArrowOutUpRight size={14} />}
          onClick={() => void open()}
        >
          Open in editor
        </Button>
      </div>
      <EditorContent editor={editor} className="notes__content" />
    </div>
  );
}

// ---------- Editor ----------

function NoteEditor({
  body,
  onChange,
  visible,
  onVisible,
}: {
  body: string;
  onChange: (body: string) => void;
  visible: boolean;
  onVisible: (v: boolean) => void;
}) {
  const onChangeRef = useLatest(onChange);
  /** Set by the "/" menu while it is open: it takes the arrows, Enter and Escape. */
  const slashKeys = useRef<((e: KeyboardEvent) => boolean) | null>(null);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, defaultProtocol: 'https' } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      // The first line is the note's title (it is shown in the list), so it says so while empty.
      Placeholder.configure({
        placeholder: ({ pos }) => (pos === 0 ? 'Title' : 'Write down anything worth keeping.'),
      }),
    ],
    content: parseNote(body) as JSONContent | null,
    editorProps: {
      attributes: { class: 'note-body', 'aria-label': 'Note' },
      handleDOMEvents: {
        click: (_view, event) => {
          const link = (event.target as HTMLElement).closest('a');
          if (!link || !(event.ctrlKey || event.metaKey)) return false;
          event.preventDefault();
          void api.openUrl(link.href);
          return true;
        },
        keydown: (view, event) => {
          if (slashKeys.current?.(event)) {
            event.preventDefault();
            return true;
          }
          // First Escape leaves the editor, the next one leaves the project.
          if (event.key !== 'Escape') return false;
          event.preventDefault();
          view.dom.blur();
          return true;
        },
      },
    },
    onUpdate: ({ editor: e }) => onChangeRef.current(JSON.stringify(e.getJSON())),
  });

  return (
    <div className="note-editor">
      <Toolbar editor={editor} />
      <div className="note-editor__page">
        <span className="field__switch note-editor__visible">
          Visible to Claude
          <Switch checked={visible} onChange={onVisible} label="Visible to Claude" />
        </span>
        <EditorContent editor={editor} className="notes__content" />
      </div>
      <SlashMenu editor={editor} keysRef={slashKeys} />
    </div>
  );
}

// ---------- Formatting: a toolbar always above the text ----------

const HEADINGS = [1, 2, 3] as const;

function Toolbar({ editor }: { editor: Editor }) {
  const [linking, setLinking] = useState(false);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      heading: HEADINGS.find((level) => e.isActive('heading', { level })) ?? 0,
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
      taskList: e.isActive('taskList'),
      blockquote: e.isActive('blockquote'),
      link: e.isActive('link'),
      codeBlock: e.isActive('codeBlock'),
    }),
  });
  const chain = () => editor.chain().focus();

  const tool = (label: string, Icon: IconComponent, on: boolean, run: () => void) => (
    <button
      type="button"
      className={`note-tool ${on ? 'note-tool--on' : ''}`}
      aria-label={label}
      aria-pressed={on}
      title={label}
      onMouseDown={(e) => e.preventDefault()} // keeps the selection in the editor
      onClick={run}
    >
      <Icon size={16} />
    </button>
  );

  return (
    <div className="note-toolbar" role="toolbar" aria-label="Formatting">
      <Menu
        items={[
          {
            label: 'Paragraph',
            selected: !state.heading,
            hint: state.heading ? undefined : <Check size={14} />,
            onSelect: () => void chain().setParagraph().run(),
          },
          ...HEADINGS.map((level) => ({
            label: `Heading ${level}`,
            selected: state.heading === level,
            hint: state.heading === level ? <Check size={14} /> : undefined,
            onSelect: () => void chain().setHeading({ level }).run(),
          })),
        ]}
        trigger={(t) => (
          <button type="button" className="note-style" {...t}>
            {state.heading ? `Heading ${state.heading}` : 'Paragraph'}
            <ChevronDown size={14} />
          </button>
        )}
      />
      <span className="note-toolbar__sep" />
      {tool(`Bold (${modKey}+B)`, Bold, state.bold, () => chain().toggleBold().run())}
      {tool(`Italic (${modKey}+I)`, Italic, state.italic, () => chain().toggleItalic().run())}
      {tool(`Underline (${modKey}+U)`, Underline, state.underline, () => chain().toggleUnderline().run())}
      {tool('Strikethrough', Strikethrough, state.strike, () => chain().toggleStrike().run())}
      {tool('Inline code', Code, state.code, () => chain().toggleCode().run())}
      <span className="note-toolbar__sep" />
      {tool('Bullet list', List, state.bulletList, () => chain().toggleBulletList().run())}
      {tool('Numbered list', ListOrdered, state.orderedList, () => chain().toggleOrderedList().run())}
      {tool('Task list', ListChecks, state.taskList, () => chain().toggleTaskList().run())}
      <span className="note-toolbar__sep" />
      {tool('Quote', TextQuote, state.blockquote, () => chain().toggleBlockquote().run())}
      {tool('Link', Link, state.link, () => setLinking(true))}
      {tool('Code block', SquareCode, state.codeBlock, () => chain().toggleCodeBlock().run())}

      {linking && (
        <TextDialog
          title="Link"
          label="Address"
          hint={`Leave it empty to remove the link. ${modKey}+click on a link opens it.`}
          initial={String(editor.getAttributes('link').href ?? '')}
          placeholder="https://"
          validate={(v) => !!normalizeUrl(v)}
          onClose={() => setLinking(false)}
          onSubmit={async (v) => {
            const href = normalizeUrl(v);
            if (!href) chain().extendMarkRange('link').unsetLink().run();
            else if (editor.state.selection.empty && !state.link) {
              chain()
                .insertContent({ type: 'text', text: v.trim(), marks: [{ type: 'link', attrs: { href } }] })
                .run();
            } else chain().extendMarkRange('link').setLink({ href }).run();
            return true;
          }}
        />
      )}
    </div>
  );
}

// ---------- Blocks: "/" at the start of a line ----------

interface Block {
  label: string;
  icon: IconComponent;
  run: (editor: Editor) => void;
}

const BLOCKS: Block[] = [
  { label: 'Text', icon: Pilcrow, run: (e) => e.chain().focus().setParagraph().run() },
  { label: 'Heading 1', icon: Heading1, run: (e) => e.chain().focus().setHeading({ level: 1 }).run() },
  { label: 'Heading 2', icon: Heading2, run: (e) => e.chain().focus().setHeading({ level: 2 }).run() },
  { label: 'Heading 3', icon: Heading3, run: (e) => e.chain().focus().setHeading({ level: 3 }).run() },
  { label: 'Bullet list', icon: List, run: (e) => e.chain().focus().toggleBulletList().run() },
  { label: 'Numbered list', icon: ListOrdered, run: (e) => e.chain().focus().toggleOrderedList().run() },
  { label: 'Task list', icon: ListChecks, run: (e) => e.chain().focus().toggleTaskList().run() },
  { label: 'Quote', icon: TextQuote, run: (e) => e.chain().focus().toggleBlockquote().run() },
  { label: 'Code block', icon: SquareCode, run: (e) => e.chain().focus().toggleCodeBlock().run() },
];

/** "/word" typed at the start of a line, where the menu of blocks opens. */
function slashAt(e: Editor): { from: number; to: number; query: string } | null {
  const { selection } = e.state;
  if (!e.isFocused || !selection.empty) return null;
  const { $from } = selection;
  if (!$from.parent.isTextblock || $from.parent.type.name === 'codeBlock') return null;
  const m = /^\/(\w*)$/.exec($from.parent.textBetween(0, $from.parentOffset, undefined, '￼'));
  return m ? { from: $from.pos - m[0].length, to: $from.pos, query: m[1].toLowerCase() } : null;
}

function SlashMenu({
  editor,
  keysRef,
}: {
  editor: Editor;
  keysRef: React.RefObject<((e: KeyboardEvent) => boolean) | null>;
}) {
  const slash = useEditorState({ editor, selector: ({ editor: e }) => slashAt(e), equalityFn: sameSlash });
  // The highlighted block goes back to the first one whenever the typed word changes.
  const [pick, setPick] = useState({ query: '', index: 0 });
  const active = pick.query === slash?.query ? pick.index : 0;
  const setActive = (update: (i: number) => number) => setPick({ query: slash?.query ?? '', index: update(active) });
  // Escape closes the menu for this "/", typing on reopens it only after a new one.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [, redraw] = useState(0);
  const items = slash ? BLOCKS.filter((b) => b.label.toLowerCase().includes(slash.query)) : [];
  const open = !!slash && slash.from !== dismissed && items.length > 0;

  // The menu is fixed on screen: follow the line while the page scrolls.
  useEffect(() => {
    if (!open) return;
    const onScroll = () => redraw((n) => n + 1);
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [open]);

  const choose = (block: Block) => {
    if (!slash) return;
    editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run();
    block.run(editor);
  };

  const onKey = open
    ? (e: KeyboardEvent) => {
        if (e.key === 'ArrowDown') setActive((a) => (a + 1) % items.length);
        else if (e.key === 'ArrowUp') setActive((a) => (a <= 0 ? items.length : a) - 1);
        else if (e.key === 'Enter' || e.key === 'Tab') choose(items[Math.min(active, items.length - 1)]);
        else if (e.key === 'Escape') setDismissed(slash.from);
        else return false;
        return true;
      }
    : null;
  useLayoutEffect(() => {
    keysRef.current = onKey;
  });

  if (!open) return null;
  const at = editor.view.coordsAtPos(slash.from);
  return createPortal(
    <div
      className="menu menu--bottom note-slash"
      role="listbox"
      aria-label="Blocks"
      style={{ top: at.bottom + 6, left: at.left }}
    >
      {items.map((b, i) => (
        <button
          key={b.label}
          type="button"
          role="option"
          aria-selected={i === active}
          className={`menu__item ${i === active ? 'menu__item--active' : ''}`}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()} // the editor keeps the focus and the "/"
          onMouseEnter={() => setActive(() => i)}
          onClick={() => choose(b)}
        >
          <span className="menu__icon">
            <b.icon size={16} />
          </span>
          <span className="menu__label">{b.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}

const sameSlash = (a: ReturnType<typeof slashAt>, b: ReturnType<typeof slashAt>) =>
  a === b || (!!a && !!b && a.from === b.from && a.to === b.to && a.query === b.query);
