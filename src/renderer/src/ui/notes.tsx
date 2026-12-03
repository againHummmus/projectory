// Note tabs with a rich text editor. Everything is saved automatically.
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Plus,
  SquareCode,
  Strikethrough,
  TextQuote,
  Underline,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { noteTitle, noteToText, parseNote } from '../../../shared/notes';
import { normalizeUrl } from '../../../shared/text';
import type { Note } from '../../../shared/types';
import { api, errorMessage, modKey } from '../lib/bridge';
import { useLatest } from '../lib/hooks';
import { noteTab, NoteTabShape, noteTabsWidth } from './graphics';
import { TextDialog } from './item-dialogs';
import { Menu, useToast } from './overlay';
import { SecretWarning, Switch } from './primitives';

const SAVE_DELAY_MS = 600;

/** One tab. All of its shape is clickable, but not the corners where its neighbors are. */
function TabFrame({
  index,
  className,
  zIndex,
  button,
  children,
}: {
  index: number;
  className: string;
  zIndex: number;
  button: ButtonHTMLAttributes<HTMLButtonElement>;
  children?: ReactNode;
}) {
  const { x, width, padding, curve } = noteTab(index);
  return (
    <div className={`note-tab ${className}`} style={{ left: x, width, zIndex }}>
      <NoteTabShape index={index} />
      <button
        type="button"
        className="note-tab__title"
        style={{ padding, clipPath: `path("${curve}Z")` }}
        {...button}
      />
      {children}
    </div>
  );
}

interface Tab {
  /** Stable for the life of the screen, unlike the note id, which appears with the first save. */
  key: string;
  body: string;
  visible: boolean;
}

let drafts = 0;
const newTab = (): Tab => ({ key: `draft-${++drafts}`, body: '', visible: true });

/**
 * Saves notes one at a time, in order, so a slow save can never overwrite a newer one and a new note
 * is created once. Unsaved text is also written when the screen closes.
 */
function useNoteSaver(projectId: string, notes: Note[]) {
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
          if (id) await api.updateNote(id, body);
          else if (noteToText(body)) {
            ids.current.set(key, (await api.addNote(projectId, body, !hiddenDrafts.current.has(key))).id);
          }
        } catch (err) {
          // Keep the text for the next attempt, unless something newer is already waiting.
          if (!pending.current.has(key)) pending.current.set(key, body);
          throw err;
        }
      });
    }
  }, [enqueue, projectId]);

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
        if (id) await api.setNoteVisible(id, visible);
        else if (visible) hiddenDrafts.current.delete(key);
        else hiddenDrafts.current.add(key);
      });
      flush();
      return done;
    },
    [enqueue, flush],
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

  return { save, setVisible, remove };
}

export function Notes({
  projectId,
  notes,
  confirm,
}: {
  projectId: string;
  notes: Note[];
  confirm: (title: string, text: string, action?: string) => Promise<boolean>;
}) {
  // After the first render the tabs live here: reloading them from the database while typing would lose text.
  const [tabs, setTabs] = useState<Tab[]>(() =>
    notes.length ? notes.map((n) => ({ key: n.id, body: n.body, visible: n.visible !== false })) : [newTab()],
  );
  const [activeKey, setActiveKey] = useState(tabs[0].key);
  const { save, setVisible, remove } = useNoteSaver(projectId, notes);
  const active = tabs.find((t) => t.key === activeKey) ?? tabs[0];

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
    if (tab.key === active.key) setActiveKey(next[Math.max(0, Math.min(index, next.length) - 1)].key);
  };

  return (
    <section className="section notes">
      <div className="section__head">
        <h2 className="section__title">Notes</h2>
      </div>
      <div className="notes__scroll">
        <div className="notes__tabs" role="tablist" style={{ width: noteTabsWidth(tabs.length + 1) }}>
          {tabs.map((tab, i) => {
            const on = tab.key === active.key;
            const title = noteTitle(tab.body);
            return (
              <TabFrame
                key={tab.key}
                index={i}
                className={on ? 'note-tab--on' : ''}
                zIndex={on ? tabs.length + 2 : tabs.length - i}
                button={{
                  role: 'tab',
                  'aria-selected': on,
                  title: title || 'New note',
                  onClick: () => setActiveKey(tab.key),
                  children: <span className="note-tab__label">{title || 'New note'}</span>,
                }}
              >
                {(title || tabs.length > 1) && (
                  <button
                    type="button"
                    className="note-tab__close"
                    aria-label={`Delete note ${title}`}
                    onClick={() => void close(tab)}
                  >
                    <X size={12} />
                  </button>
                )}
              </TabFrame>
            );
          })}
          <TabFrame
            index={tabs.length}
            className="note-tab--add"
            zIndex={0}
            button={{
              'aria-label': 'New note',
              title: 'New note',
              onClick: add,
              children: (
                <span className="round-add round-add--sm">
                  <Plus size={12} />
                </span>
              ),
            }}
          />
        </div>
      </div>
      <div className="notes__card" role="tabpanel">
        <NoteEditor
          key={active.key}
          body={active.body}
          onChange={(body) => {
            patch(active.key, { body });
            save(active.key, body);
          }}
          visible={active.visible}
          onVisible={(visible) => void changeVisible(active.key, visible)}
        />
        <SecretWarning value={noteToText(active.body)} />
      </div>
    </section>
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
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, defaultProtocol: 'https' } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: 'Write down anything worth keeping.' }),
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
    <>
      <Toolbar editor={editor}>
        <span className="field__switch">
          Visible to Claude
          <Switch checked={visible} onChange={onVisible} label="Visible to Claude" />
        </span>
      </Toolbar>
      <EditorContent editor={editor} className="notes__content" />
    </>
  );
}

const HEADINGS = [1, 2, 3] as const;

function Toolbar({ editor, children }: { editor: Editor; children: ReactNode }) {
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

  const tool = (label: string, Icon: LucideIcon, on: boolean, run: () => void) => (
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
  const chain = () => editor.chain().focus();

  return (
    <div className="note-toolbar" role="toolbar" aria-label="Formatting">
      <Menu
        items={[
          {
            label: 'Paragraph',
            selected: !state.heading,
            hint: state.heading ? undefined : <Check size={14} />,
            onSelect: () => chain().setParagraph().run(),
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
      <span className="section__spacer" />
      {children}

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
