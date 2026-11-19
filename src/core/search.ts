// Full-text search over everything Claude might ask about. Used by the MCP "search" tool.

export interface SearchDoc {
  projectId: string;
  projectName: string;
  fields: { field: string; text: string; weight: number }[];
}

export interface SearchHit {
  projectId: string;
  projectName: string;
  score: number;
  matches: { field: string; snippet: string }[];
}

export function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((t) => t.replace(/^["'«(]+|["'»)?.!]+$/g, ''))
    .filter((t) => t.length >= 2);
}

export function snippet(text: string, term: string, radius = 70): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const i = flat.toLowerCase().indexOf(term);
  if (i < 0) return flat.slice(0, radius * 2);
  const start = Math.max(0, i - radius);
  const end = Math.min(flat.length, i + term.length + radius);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}

/**
 * A project matches when every term occurs in at least one of its fields.
 * Score favours matches in names and service/decision fields over README text.
 */
export function searchDocs(docs: SearchDoc[], query: string, limit = 20): SearchHit[] {
  const terms = tokenize(query);
  if (!terms.length) return [];
  const hits: SearchHit[] = [];

  for (const doc of docs) {
    let score = 0;
    let allTermsFound = true;
    const matches: SearchHit['matches'] = [];
    const lowered = doc.fields.map((f) => ({ ...f, lower: f.text.toLowerCase() }));

    for (const term of terms) {
      let found = false;
      for (const f of lowered) {
        if (!f.lower.includes(term)) continue;
        found = true;
        score += f.weight;
        if (matches.length < 4 && !matches.some((m) => m.field === f.field)) {
          matches.push({ field: f.field, snippet: snippet(f.text, term) });
        }
      }
      if (!found) {
        allTermsFound = false;
        break;
      }
    }
    if (allTermsFound) hits.push({ projectId: doc.projectId, projectName: doc.projectName, score, matches });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
