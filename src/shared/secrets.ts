// Secrets are never stored. If something that looks like a key is typed into a field, the UI warns.
// Everything in a card is readable by Claude via MCP, so a key here ends up in chat history.

interface SecretPattern {
  label: string;
  re: RegExp;
}

const PATTERNS: SecretPattern[] = [
  { label: 'OpenAI / Stripe key (sk_…, sk-…)', re: /\bsk[-_](live_|test_|proj-|ant-)?[A-Za-z0-9_-]{16,}/ },
  { label: 'Stripe key (rk_… / pk_live_…)', re: /\b(rk|pk)_live_[A-Za-z0-9]{16,}/ },
  { label: 'GitHub token (ghp_…)', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}/ },
  { label: 'GitHub token (github_pat_…)', re: /\bgithub_pat_[A-Za-z0-9_]{30,}/ },
  { label: 'Slack token (xox…)', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { label: 'AWS key (AKIA…)', re: /\b(AKIA|ASIA)[A-Z0-9]{16}\b/ },
  { label: 'Google key (AIza…)', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { label: 'JWT (eyJ…)', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { label: 'private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    label: 'connection string with a password',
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
