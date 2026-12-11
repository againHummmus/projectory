// The "Git" tab of a project: uncommitted files with their line counts, and the commits of a branch.
import { ArrowDown, BookMarked, Check, ChevronDown, CircleAlert, GitBranch } from '../ui/icons';
import { useEffect, useRef, useState } from 'react';
import { normalizeUrl, prettyUrl } from '../../../shared/text';
import type { GitChange, GitChangeKind, GitCommit, GitInfo, ProjectDetail } from '../../../shared/types';
import { api } from '../lib/bridge';
import { plural, relativeTime } from '../lib/format';
import { TextDialog } from '../ui/item-dialogs';
import { Menu } from '../ui/overlay';
import { Button } from '../ui/primitives';
import type { Runner } from './ProjectCard';

const COLLAPSED = 5;
/** Collapsed rows from this index on are a faded hint, repeated in full when the list expands. */
const FADED_FROM = 3;
const EXPANDED = 50;
/** Uncommitted files shown before "Show all". */
const CHANGES_SHOWN = 5;

export function GitPanel({ project: p, run, onRelink }: { project: ProjectDetail; run: Runner; onRelink: () => void }) {
  const [editingRepo, setEditingRepo] = useState(false);
  const [branch, setBranch] = useState<string | null>(null);
  const git = p.git;
  const repoUrl = git?.webUrl ?? normalizeUrl(p.record.repoUrl);
  // The picked branch may be deleted while the card is open.
  const shown = branch && git?.branches.includes(branch) ? branch : (git?.branch ?? null);

  return (
    <div className="git-panel">
      <div className="git-panel__head">
        <h2 className="section__title">Repository</h2>
        {git && <Pending git={git} />}
        <span className="section__spacer" />
        {repoUrl && (
          <button className="git-chip" title={repoUrl} onClick={() => void api.openUrl(repoUrl)}>
            <BookMarked size={14} />
            <span className="git-chip__label">{prettyUrl(repoUrl)}</span>
            <span aria-hidden>↗</span>
          </button>
        )}
        {git && shown && (
          <Menu
            align="end"
            className="menu--branches"
            items={git.branches.map((b) => ({
              label: b,
              selected: b === shown,
              hint: b === shown ? <Check size={14} /> : undefined,
              onSelect: () => setBranch(b),
            }))}
            trigger={(t) => (
              <button
                className="git-chip"
                title="Show commits of another branch"
                disabled={!git.branches.length}
                {...t}
              >
                <GitBranch size={14} />
                <span className="git-chip__label">{shown}</span>
                <ChevronDown size={12} />
              </button>
            )}
          />
        )}
      </div>

      {git ? (
        <>
          {git.changedFiles > 0 && (
            <>
              <h3 className="section__title">Uncommitted changes</h3>
              <Changes git={git} />
            </>
          )}
          <h3 className="section__title">Commits</h3>
          <Timeline key={shown ?? ''} projectId={p.id} git={git} branch={shown} />
        </>
      ) : (
        <NoRepository project={p} hasUrl={!!repoUrl} onPaste={() => setEditingRepo(true)} onRelink={onRelink} />
      )}

      {editingRepo && (
        <TextDialog
          title="Repository"
          label="Repository URL"
          hint="A shortcut to the repository. Commits are read from the local folder."
          initial={p.record.repoUrl}
          placeholder="https://github.com/me/project"
          validate={(v) => !!normalizeUrl(v)}
          onClose={() => setEditingRepo(false)}
          onSubmit={(v) => run(() => api.updateProject(p.id, { repoUrl: v }))}
        />
      )}
    </div>
  );
}

/** "12 uncommitted · 1 unpushed" next to the title. Nothing when everything is committed and pushed. */
function Pending({ git }: { git: GitInfo }) {
  const parts = [
    git.changedFiles > 0 && `${git.changedFiles} uncommitted`,
    !!git.ahead && `${git.ahead} unpushed`,
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <span className="pending tone--orange">
      <CircleAlert size={16} />
      {parts.join(' · ')}
    </span>
  );
}

function NoRepository({
  project: p,
  hasUrl,
  onPaste,
  onRelink,
}: {
  project: ProjectDetail;
  hasUrl: boolean;
  onPaste: () => void;
  onRelink: () => void;
}) {
  const unreadable = p.folderState === 'ok' && p.activity?.hasGit;
  return (
    <div className="empty-card">
      <span className="empty-icon">
        <GitBranch size={20} />
      </span>
      <div className="empty-row__title">{unreadable ? 'Could not read the repository' : 'No repository connected'}</div>
      <div className="empty-row__sub empty-card__text">
        {unreadable
          ? 'Make sure git is installed and works in this folder.'
          : p.folderState === 'ok'
            ? 'This folder is not a git repository. Commits show up here after “git init”.'
            : 'Link the project folder to see its commits for the selected branch.'}
      </div>
      <div className="empty-row__actions">
        <Button onClick={onPaste}>{hasUrl ? 'Edit repository URL' : 'Paste repository URL'}</Button>
        {p.folderState !== 'ok' && (
          <Button variant="primary" onClick={onRelink}>
            Choose project folder
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------- Uncommitted files ----------

/** The letters git and editors use. */
const CHANGE_LETTER: Record<GitChangeKind, string> = {
  modified: 'M',
  added: 'A',
  untracked: 'U',
  deleted: 'D',
  renamed: 'R',
  conflict: '!',
};

const CHANGE_LABEL: Record<GitChangeKind, string> = {
  modified: 'Modified',
  added: 'Added',
  untracked: 'New, not tracked yet',
  deleted: 'Deleted',
  renamed: 'Renamed',
  conflict: 'Conflict',
};

/** "+42 −8"; a side with no lines is left out. */
function lineCounts(c: GitChange): string {
  return [c.added ? `+${c.added}` : '', c.removed ? `−${c.removed}` : ''].filter(Boolean).join(' ');
}

function Changes({ git }: { git: GitInfo }) {
  const [all, setAll] = useState(false);
  const list = all ? git.changes : git.changes.slice(0, CHANGES_SHOWN);
  const rest = git.changedFiles - list.length;
  return (
    <div className="changes">
      <ul>
        {list.map((c) => (
          <li key={c.path} className="change">
            <span
              className={`change__kind change__kind--${c.kind}`}
              role="img"
              aria-label={CHANGE_LABEL[c.kind]}
              title={CHANGE_LABEL[c.kind]}
            >
              {CHANGE_LETTER[c.kind]}
            </span>
            <span className="mono change__path" title={c.path}>
              {c.path}
            </span>
            <span className="mono change__lines">{lineCounts(c)}</span>
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <div className="change change--more">
          <span>
            …and {rest} more {plural(rest, 'file', 'files')}
          </span>
          {!all && git.changes.length > CHANGES_SHOWN && (
            <button type="button" className="text-button" onClick={() => setAll(true)}>
              Show all
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Commits ----------

function Timeline({ projectId, git, branch }: { projectId: string; git: GitInfo; branch: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const isCurrent = branch === git.branch;
  // The card already carries the latest commits of the checked out branch.
  const [loaded, setLoaded] = useState<GitCommit[] | null>(null);
  const head = git.commits[0]?.hash;
  const needsLoad = !!branch && (expanded || !isCurrent);

  useEffect(() => {
    if (!needsLoad || !branch) return;
    let alive = true;
    void api.getCommits(projectId, branch, EXPANDED).then(
      (list) => alive && setLoaded(list),
      () => alive && setLoaded([]),
    );
    return () => {
      alive = false;
    };
  }, [projectId, branch, needsLoad, head]);

  const all = loaded ?? (isCurrent ? git.commits : null);
  if (!all) return <div className="timeline timeline--empty">Loading…</div>;
  if (!all.length) return <div className="timeline timeline--empty">No commits yet.</div>;

  const commits = expanded ? all : all.slice(0, COLLAPSED);
  const canExpand = !!branch && (loaded ? loaded.length > COLLAPSED : git.moreCommits);
  return (
    <div className={`timeline ${canExpand && !expanded ? 'timeline--faded' : ''}`}>
      <ol>
        {commits.map((c, i) => (
          // Collapsed, the last rows fade out as a hint that there are more; the button shows them in full.
          <li
            key={c.hash}
            className="commit"
            aria-hidden={canExpand && !expanded && i >= FADED_FROM ? true : undefined}
          >
            <span className="commit__rail" aria-hidden />
            <span className="commit__kind" title={c.hash}>
              commit
            </span>
            <span className="commit__subject" title={`${c.subject} — ${c.author}`}>
              {c.subject}
            </span>
            <time className="commit__date" dateTime={c.date} title={new Date(c.date).toLocaleString('en')}>
              {relativeTime(c.date)}
            </time>
          </li>
        ))}
      </ol>
      {canExpand && <ScrollHint expanded={expanded} onClick={() => setExpanded((e) => !e)} />}
    </div>
  );
}

function ScrollHint({ expanded, onClick }: { expanded: boolean; onClick: () => void }) {
  const [bob, setBob] = useState(false);
  const hovered = useRef(false);
  const label = expanded ? 'Show fewer commits' : 'Show more commits';
  return (
    <button
      className={`scroll-hint ${expanded ? 'scroll-hint--up' : ''} ${bob ? 'scroll-hint--bob' : ''}`}
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      onClick={onClick}
      onMouseEnter={() => {
        hovered.current = true;
        setBob(true);
      }}
      onMouseLeave={() => {
        hovered.current = false;
      }}
      // The end of a round: the arrow is in the center, so stopping here does not make it jump.
      onAnimationIteration={() => !hovered.current && setBob(false)}
    >
      <ArrowDown size={20} strokeWidth={1.5} />
    </button>
  );
}
