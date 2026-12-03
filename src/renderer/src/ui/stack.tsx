// Stack tags. A technology looks the same in every project: its color and logo depend only on its name.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { fitTags } from '../../../shared/fit';
import { technologyTone } from '../../../shared/technologies';
import type { StackInfo } from '../../../shared/types';
import { useWidth } from '../lib/hooks';
import { BrandLogo, findBrand } from './brands';
import { Chip } from './primitives';

export const stackLabels = (stack: StackInfo[]): string[] => [
  ...new Set(stack.flatMap((s) => [s.label, ...s.details])),
];

export function StackChip({ label }: { label: string }) {
  const brand = findBrand(label);
  return (
    <Chip tone={technologyTone(label)}>
      {brand && <BrandLogo brand={brand} size={10} />}
      {label}
    </Chip>
  );
}

function MoreChip({ hidden }: { hidden: string[] }) {
  return (
    <span className="chip chip--more" title={hidden.join(', ')}>
      +{hidden.length}
    </span>
  );
}

/** Tags that wrap freely. `max` is for places with a fixed height. */
export function StackChips({ stack, max = Infinity }: { stack: StackInfo[]; max?: number }) {
  const labels = stackLabels(stack);
  if (!labels.length) return null;
  const rest = labels.slice(max);
  return (
    <span className="stack-chips">
      {labels.slice(0, max).map((label) => (
        <StackChip key={label} label={label} />
      ))}
      {rest.length > 0 && <MoreChip hidden={rest} />}
    </span>
  );
}

const MAX_TAGS = 3;
const GAP = 4;
const ASIDE_GAP = 8;

/** One line for project cards: up to three tags, fewer when they do not fit, and a counter for the rest. */
export function FittedStack({
  stack,
  lead,
  aside,
  className = '',
}: {
  stack: StackInfo[];
  /** Goes before the tags and counts as one of them. */
  lead?: ReactNode;
  /** Shares the line with the tags. */
  aside?: ReactNode;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLSpanElement>(null);
  const width = useWidth(root);
  const [fontsReady, setFontsReady] = useState(document.fonts.status === 'loaded');
  const [shown, setShown] = useState(0);

  const labels = stackLabels(stack);
  const items = [
    ...(lead ? [{ key: 'lead', node: lead }] : []),
    ...labels.map((l) => ({ key: l, node: <StackChip label={l} /> })),
  ];
  const signature = items.map((i) => i.key).join('\n');

  useEffect(() => {
    let alive = true;
    void document.fonts.ready.then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (!width || !ruler.current) return;
    const measure = (el: Element) => Math.ceil(el.getBoundingClientRect().width);
    const widths = [...ruler.current.children].map(measure);
    const more = widths.pop() ?? 0;
    const asideWidth = asideRef.current ? measure(asideRef.current) : 0;
    const room = width - (asideWidth ? asideWidth + ASIDE_GAP : 0);
    setShown(fitTags(widths, room, GAP, more, MAX_TAGS));
  }, [width, signature, fontsReady]);

  const hidden = items.slice(shown).map((i) => i.key);

  return (
    <div className={`fitted ${className}`} ref={root}>
      <div className="fitted__ruler" ref={ruler} aria-hidden>
        {items.map((i) => (
          <span key={i.key}>{i.node}</span>
        ))}
        <MoreChip hidden={items.map((i) => i.key)} />
      </div>
      <div className="fitted__tags">
        {items.slice(0, shown).map((i) => (
          <span key={i.key}>{i.node}</span>
        ))}
        {shown > 0 && hidden.length > 0 && <MoreChip hidden={hidden} />}
      </div>
      {aside && (
        <span className="fitted__aside" ref={asideRef}>
          {aside}
        </span>
      )}
    </div>
  );
}
