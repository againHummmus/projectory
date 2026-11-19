// Secrets are never stored. If something that looks like a key is typed into a field, the UI warns.
// Everything in a card is readable by Claude via MCP, so a key here ends up in chat history.

interface SecretPattern {
  label: string;
  re: RegExp;
}

const PATTERNS: SecretPattern[] = [
  { label: 'ключ OpenAI / Stripe (sk_…, sk-…)', re: /\bsk[-_](live_|test_|proj-|ant-)?[A-Za-z0-9_-]{16,}/ },
  { label: 'ключ Stripe (rk_… / pk_live_…)', re: /\b(rk|pk)_live_[A-Za-z0-9]{16,}/ },
  { label: 'токен GitHub (ghp_…)', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}/ },
  { label: 'токен GitHub (github_pat_…)', re: /\bgithub_pat_[A-Za-z0-9_]{30,}/ },
  { label: 'токен Slack (xox…)', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { label: 'ключ AWS (AKIA…)', re: /\b(AKIA|ASIA)[A-Z0-9]{16}\b/ },
  { label: 'ключ Google (AIza…)', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { label: 'JWT-токен (eyJ…)', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { label: 'приватный ключ', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    label: 'строка подключения с паролем',
    re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]+@[^\s]+/i,
  },
];

/** Returns a human label of the first secret-like fragment, or null. */
export function detectSecret(value: string): string | null {
  if (!value) return null;
  for (const p of PATTERNS) {
    if (p.re.test(value)) return p.label;
  }
  return null;
}
