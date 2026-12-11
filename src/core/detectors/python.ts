import type { ProjectFiles, StackDetector } from './types';

const MANIFESTS = ['pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile'];

/** Only what you'd name when describing the project. Display order = this order. */
const NOTABLE: [pkg: string, label: string][] = [
  ['django', 'Django'],
  ['fastapi', 'FastAPI'],
  ['flask', 'Flask'],
  ['streamlit', 'Streamlit'],
  ['sqlalchemy', 'SQLAlchemy'],
  ['celery', 'Celery'],
  ['torch', 'PyTorch'],
  ['tensorflow', 'TensorFlow'],
  ['scikit-learn', 'scikit-learn'],
  ['langchain', 'LangChain'],
  ['pandas', 'pandas'],
  ['numpy', 'NumPy'],
  ['pygame', 'Pygame'],
];

/** As pip does it: "Scikit_Learn" and "scikit-learn" are one package. */
const normalize = (name: string) => name.toLowerCase().replace(/[-_.]+/g, '-');

/** Package names from all manifests. A light parser: it only has to find the names listed above. */
function packages(files: ProjectFiles): Set<string> {
  const found = new Set<string>();
  for (const name of files.glob('requirements*.txt')) {
    for (const line of (files.text(name) ?? '').split(/\r?\n/)) {
      const pkg = /^\s*([A-Za-z0-9][\w.-]*)/.exec(line)?.[1];
      if (pkg) found.add(normalize(pkg));
    }
  }
  for (const name of ['pyproject.toml', 'Pipfile', 'setup.py']) {
    if (!files.has(name)) continue;
    const source = (files.text(name) ?? '')
      .replace(/#.*$/gm, '')
      // The project's own name, description and tags are not dependencies.
      .replace(/\b(name|description|keywords|classifiers|authors|readme)\s*=\s*(\[[\s\S]*?\]|"""[\s\S]*?"""|.*)/g, '');
    // "fastapi[standard]>=0.110"
    for (const m of source.matchAll(/["']([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*(?:[<>=!~;@ ][^"']*)?["']/g))
      found.add(normalize(m[1]));
    // Poetry and Pipfile tables: flask = "^3.0"
    if (name !== 'setup.py')
      for (const m of source.matchAll(/^([A-Za-z0-9][\w.-]*)\s*=\s*["'{]/gm)) found.add(normalize(m[1]));
  }
  return found;
}

export const pythonDetector: StackDetector = {
  id: 'python',
  detect(files) {
    const isDjango = files.has('manage.py') && /django/i.test(files.text('manage.py') ?? '');
    // Looked for once, from the top: a folder of notebooks often has no manifest at all.
    const hasNotebooks = !files.rel && files.find(/\.ipynb$/i).length > 0;
    if (!isDjango && !hasNotebooks && !MANIFESTS.some((m) => files.has(m))) return null;
    const used = packages(files);
    if (isDjango) used.add('django');
    const details = NOTABLE.filter(([pkg]) => used.has(pkg)).map(([, label]) => label);
    if (hasNotebooks) details.push('Jupyter');
    return { id: 'python', label: 'Python', details, category: 'platform' };
  },
};
