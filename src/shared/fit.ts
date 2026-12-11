// Layout math for a line of tags that counts the ones it does not show ("+3"). Pure, so it can be tested.

/** How many tags to show: no more than `max`, and only what fits together with the counter. At least one. */
export function fitTags(widths: number[], room: number, gap: number, moreWidth: number, max: number): number {
  const lineWidth = (count: number) => widths.slice(0, count).reduce((sum, w) => sum + w + gap, -gap);
  if (widths.length <= max && lineWidth(widths.length) <= room) return widths.length;
  let shown = Math.min(max, widths.length - 1);
  while (shown > 1 && lineWidth(shown) + gap + moreWidth > room) shown--;
  return Math.max(shown, Math.min(1, widths.length));
}
