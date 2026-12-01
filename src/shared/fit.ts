// Layout math for tags that show as many as fit and count the rest ("+3"). Pure, so it can be tested.

export interface Fit {
  /** Indexes of the shown items, line by line. The counter goes to the end of the last line. */
  lines: number[][];
  hidden: number;
}

/** Fills the lines from the top. With `reserve`, the last line keeps that much room for the counter. */
function fill(widths: number[], lineWidths: number[], gap: number, reserve: number): { lines: number[][]; placed: number } {
  const lines: number[][] = [];
  let next = 0;
  lineWidths.forEach((max, i) => {
    const room = i === lineWidths.length - 1 ? max - reserve : max;
    const line: number[] = [];
    let used = 0;
    while (next < widths.length) {
      const width = widths[next] + (line.length ? gap : 0);
      if (used + width > room) break;
      used += width;
      line.push(next++);
    }
    lines.push(line);
  });
  return { lines, placed: next };
}

/**
 * Uses as few lines as possible. The last line shares its row with something else (a button), so it is there anyway:
 * fewer lines drop the upper ones, and tags go to the last line first so that no room next to the button is wasted.
 */
export function fitLines(widths: number[], lineWidths: number[], gap: number, moreWidth: number): Fit {
  if (!widths.length) return { lines: [], hidden: 0 };
  for (let count = 1; count <= lineWidths.length; count++) {
    const rooms = lineWidths.slice(-count);
    if (fill(widths, rooms, gap, 0).placed < widths.length) continue;
    // Filling from the end needs no more lines than filling from the start.
    const { lines } = fill([...widths].reverse(), [...rooms].reverse(), gap, 0);
    return { lines: lines.map((line) => line.map((i) => widths.length - 1 - i).reverse()).reverse(), hidden: 0 };
  }
  const { lines, placed } = fill(widths, lineWidths, gap, moreWidth + gap);
  // Nothing fits at all: one tag (cut by its container) says more than a bare "+5".
  if (!placed) return { lines: [[0]], hidden: widths.length - 1 };
  return { lines, hidden: widths.length - placed };
}
