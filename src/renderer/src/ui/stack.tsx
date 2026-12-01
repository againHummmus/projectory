// Stack tags. A technology looks the same in every project: its color and logo depend only on its name.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { fitLines, type Fit } from '../../../shared/fit';
import { technologyTone } from '../../../shared/technologies';
import type { StackInfo } from '../../../shared/types';
import { useWidth } from '../lib/hooks';
import { BrandLogo, findBrand } from './brands';
import { Chip } from './primitives';

export const stackLabels = (stack: StackInfo[]): string[] => [...new Set(stack.flatMap((s) => [s.label, ...s.details]))];

export function StackChip({ label }: { label: string }) {
  const brand = findBrand(label);
  return (
    <Chip tone={technologyTone(label)}>
      {brand && <BrandLogo brand={brand} size={10} />}
      {label}
    </Chip>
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
      {rest.length > 0 && <Chip title={rest.join(', ')}>+{rest.length}</Chip>}
    </span>
  );
}

const GAP = 4;
const ASIDE_GAP = 8;

/**
 * Shows every tag that fits in `lines` lines and counts the rest. `aside` shares the last line;
 * `lead` goes before the tags.
 */
export function FittedStack({
  stack,
  lines,
  lead,
  aside,
  className = '',
}: {
  stack: StackInfo[];
  lines: number;
  lead?: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLSpanElement>(null);
  const width = useWidth(root);
  const [fontsReady, setFontsReady] = useState(document.fonts.status === 'loaded');
  const [fit, setFit] = useState<Fit>({ lines: [], hidden: 0 });

  const labels = stackLabels(stack);
  const items = [...(lead ? [{ key: 'lead', node: lead }] : []), ...labels.map((l) => ({ key: l, node: <StackChip label={l} /> }))];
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
    const last = width - (asideWidth ? asideWidth + ASIDE_GAP : 0);
    setFit(fitLines(widths, [...Array<number>(lines - 1).fill(width), last], GAP, more));
  }, [width, signature, lines, fontsReady]);

  const line = (indexes: number[]) => indexes.map((i) => items[i] && <span key={items[i].key}>{items[i].node}</span>);
  const shown = new Set(fit.lines.flat().map((i) => items[i]?.key));
  const hiddenNames = labels.filter((l) => !shown.has(l));

  return (
    <div className={`fitted ${className}`} data-lines={fit.lines.length} ref={root}>
      <div className="fitted__ruler" ref={ruler} aria-hidden>
        {items.map((i) => (
          <span key={i.key}>{i.node}</span>
        ))}
        <span>
          <Chip>+{Math.max(10, items.length)}</Chip>
        </span>
      </div>
      {fit.lines.slice(0, -1).map((indexes) => (
        <div key={indexes.join()} className="fitted__line">
          {line(indexes)}
        </div>
      ))}
      <div className="fitted__line fitted__line--last">
        <div className="fitted__line fitted__tail">
          {line(fit.lines.at(-1) ?? [])}
          {fit.hidden > 0 && <Chip title={hiddenNames.join(', ')}>+{fit.hidden}</Chip>}
        </div>
        {aside && (
          <span className="fitted__aside" ref={asideRef}>
            {aside}
          </span>
        )}
      </div>
    </div>
  );
}
