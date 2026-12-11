// Containers, hosting configs and CI.
import { any, extension, file, folder, rule } from './rule';

const root = { rootOnly: true };

export const INFRASTRUCTURE = [
  rule('infrastructure', 'Docker', file('Dockerfile', 'Dockerfile.*', '*.Dockerfile')),
  rule(
    'infrastructure',
    'Docker Compose',
    file(
      'docker-compose*.yml',
      'docker-compose*.yaml',
      'compose.yml',
      'compose.yaml',
      'compose.*.yml',
      'compose.*.yaml',
    ),
  ),
  rule('infrastructure', 'Helm', file('Chart.yaml')),
  rule('infrastructure', 'Kubernetes', any(folder('k8s', 'kubernetes'), file('Chart.yaml'))),
  rule('infrastructure', 'Terraform', extension('tf'), root),
  rule('infrastructure', 'Vercel', any(file('vercel.json'), folder('.vercel'))),
  rule('infrastructure', 'Netlify', file('netlify.toml')),
  rule('infrastructure', 'Cloudflare', file('wrangler.toml', 'wrangler.json', 'wrangler.jsonc')),
  rule('infrastructure', 'Firebase', file('firebase.json', '.firebaserc')),
  rule('infrastructure', 'Fly.io', file('fly.toml')),
  rule('infrastructure', 'Render', file('render.yaml')),
  rule('infrastructure', 'Railway', file('railway.json', 'railway.toml')),
  rule('infrastructure', 'Expo EAS', file('eas.json')),
  rule('infrastructure', 'GitHub Actions', folder('.github/workflows'), root),
  rule('infrastructure', 'GitLab CI', file('.gitlab-ci.yml'), root),
];
