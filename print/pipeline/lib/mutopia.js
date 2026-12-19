// Mutopia Project scores (https://www.mutopiaproject.org), from a sparse git checkout of
// github.com/MutopiaProject/MutopiaProject. Only the folders a deck asks for are checked out.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const REPO = 'https://github.com/MutopiaProject/MutopiaProject';
export const checkoutDir = () => process.env.MUTOPIA_DIR || path.join(os.homedir(), '.cache', 'qr-coda', 'mutopia');
const git = (args, cwd) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).toString();

export function ensure(paths, commit) {
  const dir = checkoutDir();
  if (!fs.existsSync(path.join(dir, '.git'))) {
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    git(['clone', '-q', '--filter=blob:none', '--no-checkout', REPO, dir]);
    git(['sparse-checkout', 'set', '--no-cone', 'ftp/README'], dir);
  }
  const have = new Set(git(['sparse-checkout', 'list'], dir).split('\n').filter(Boolean));
  const want = paths.map(p => 'ftp/' + p.replace(/\/$/, '') + '/').filter(p => !have.has(p));
  if (want.length) git(['sparse-checkout', 'add', ...want], dir);
  git(['checkout', '-q', commit || 'HEAD'], dir);
  return { dir, commit: git(['rev-parse', '--short', 'HEAD'], dir).trim() };
}

const field = (txt, k) => (new RegExp(`\\b${k}\\s*=\\s*"([^"]*)"`).exec(txt) || [])[1] || '';

// Header fields of every .ly under ftp/<sub>/ (checked out on demand). For choosing pieces.
export function list(sub) {
  const { dir } = ensure([sub]); const out = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.ly')) {
      const t = fs.readFileSync(p, 'utf8'); const title = field(t, 'mutopiatitle'); if (!title) continue;
      out.push({ path: path.relative(path.join(dir, 'ftp'), p), title, composer: field(t, 'mutopiacomposer'), instrument: field(t, 'mutopiainstrument'),
        license: field(t, 'license'), maintainer: field(t, 'maintainer'), source: field(t, 'source'), id: field(t, 'footer'), hasMidi: /\\midi/.test(t) });
    } } };
  walk(path.join(dir, 'ftp', sub));
  return out;
}

export function header(relPath) {
  const { dir } = ensure([path.dirname(relPath)]);
  const folder = path.join(dir, 'ftp', path.dirname(relPath));
  const txt = fs.readdirSync(folder).filter(f => f.endsWith('.ly')).map(f => fs.readFileSync(path.join(folder, f), 'utf8')).join('\n');
  return { title: field(txt, 'mutopiatitle'), license: field(txt, 'license'), maintainer: field(txt, 'maintainer'), edition: field(txt, 'source'), id: field(txt, 'footer') };
}
