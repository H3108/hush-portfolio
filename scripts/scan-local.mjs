import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const skipped = new Set(['node_modules', 'dist', 'build', 'target', 'vendor', 'venv', 'coverage', 'Pods']);
const markers = ['.git', 'package.json', 'pyproject.toml', 'requirements.txt', 'go.mod', 'Cargo.toml', 'pubspec.yaml', 'project.config.json', 'app.json', 'Package.swift', 'build.gradle', 'composer.json'];
export const slug = name => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function smallText(file) {
  try {
    if ((await stat(file)).size > 256 * 1024) return '';
    return await readFile(file, 'utf8');
  } catch { return ''; }
}

export function githubUrl(value) {
  if (typeof value !== 'string') return '';
  const ssh = value.match(/^(?:git@github\.com:|ssh:\/\/git@github\.com\/)([^\s]+)$/i);
  if (ssh) value = `https://github.com/${ssh[1]}`;
  try {
    const url = new URL(value);
    if (url.hostname.toLowerCase() !== 'github.com') return '';
    const parts = url.pathname.replace(/\.git$/, '').split('/').filter(Boolean);
    if (parts.length !== 2 || parts.some(part => !/^[\w.-]+$/.test(part))) return '';
    return `https://github.com/${parts.join('/')}`;
  } catch { return ''; }
}

function readmeIntro(text) {
  return text.split(/\r?\n/).map(line => line.trim()).find(line =>
    line.length >= 18 && !/^(#|\[!?\[|!\[|<|```|[-*]|\|)/.test(line) && !/^https?:\/\//i.test(line))?.slice(0, 450) || '';
}

export async function scanLocal(directory, { depth = 2 } = {}) {
  const root = resolve(directory);
  const candidates = [];
  async function visit(folder, level) {
    const entries = await readdir(folder, { withFileTypes: true });
    const names = new Set(entries.map(entry => entry.name));
    const readme = entries.find(entry => entry.isFile() && /^readme(?:\.(md|txt|rst))?$/i.test(entry.name));
    const hasMarker = markers.some(marker => names.has(marker)) || entries.some(entry => entry.name.endsWith('.xcodeproj'));
    if (hasMarker || (level > 0 && readme && !entries.some(entry => entry.isDirectory() && !entry.name.startsWith('.')))) {
      const rawPackage = await smallText(join(folder, 'package.json'));
      let pkg = {};
      try { pkg = JSON.parse(rawPackage); } catch {}
      const readmeText = readme ? await smallText(join(folder, readme.name)) : '';
      const config = await smallText(join(folder, '.git', 'config'));
      const origin = config.match(/\[remote "origin"\][^\[]*?\burl\s*=\s*([^\r\n]+)/i)?.[1]?.trim();
      const repository = githubUrl(origin);
      const packageName = typeof pkg.name === 'string' ? pkg.name.replace(/^@[^/]+\//, '') : '';
      const title = packageName || readmeText.match(/^#\s+(.+)$/m)?.[1]?.trim() || basename(folder);
      const id = slug(repository?.split('/').pop() || basename(folder)) || `local-project-${candidates.length + 1}`;
      const dependencies = { ...pkg.dependencies, ...pkg.devDependencies };
      const tags = [];
      if (names.has('pyproject.toml') || names.has('requirements.txt')) tags.push('Python');
      if (names.has('go.mod')) tags.push('Go');
      if (names.has('Cargo.toml')) tags.push('Rust');
      for (const [key, label] of [['react','React'],['vue','Vue'],['next','Next.js'],['typescript','TypeScript'],['electron','Electron'],['react-native','React Native'],['expo','Expo']]) if (dependencies[key]) tags.push(label);
      let format = 'engineering';
      if (names.has('project.config.json') || (names.has('app.json') && names.has('app.wxss'))) format = 'miniapp';
      else if (dependencies['react-native'] || dependencies.expo || names.has('pubspec.yaml') || entries.some(e => e.name.endsWith('.xcodeproj'))) format = 'app';
      else if (dependencies.electron || names.has('src-tauri')) format = 'desktop';
      else if (dependencies.react || dependencies.vue || dependencies.next || names.has('index.html')) format = 'web';
      const description = typeof pkg.description === 'string' && pkg.description.trim() ? pkg.description.trim().slice(0,450) : readmeIntro(readmeText);
      candidates.push({ id, name: String(title).slice(0,120), description, format, category: format === 'engineering' ? 'agent' : 'product', tags, ...(repository ? {repository} : {}), source: relative(root, folder).split('\\').join('/') || '.', release: 'unpublished' });
      return;
    }
    if (level >= depth) return;
    for (const entry of entries) if (entry.isDirectory() && !entry.name.startsWith('.') && !skipped.has(entry.name)) {
      try { await visit(join(folder, entry.name), level + 1); } catch (error) { if (error.code !== 'EACCES' && error.code !== 'EPERM') throw error; }
    }
  }
  await visit(root, 0);
  return { version: 1, source: 'local', projects: candidates };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { output: { type: 'string' }, depth: { type: 'string' } } });
    if (positionals.length !== 1) throw new Error('用法: node scan-local.mjs <项目目录> --output projects.json [--depth 2]');
    const depth = values.depth === undefined ? 2 : Number(values.depth);
    if (!Number.isInteger(depth) || depth < 0 || depth > 6) throw new Error('depth 请使用 0 到 6 的整数。');
    const manifest = await scanLocal(positionals[0], { depth });
    const json = JSON.stringify(manifest, null, 2) + '\n';
    if (values.output) { await writeFile(values.output, json); console.log(`已收集 ${manifest.projects.length} 个项目，清单保存至 ${values.output}`); }
    else console.log(json);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
