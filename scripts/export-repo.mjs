import { copyFile, lstat, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { loadCatalog, mediaFiles, readProject, root } from '../lib/catalog.mjs';

const destination = resolve(root, 'public-repo');
const sourceFiles = [
  'README.md', 'package.json', 'build.mjs', 'content.mjs', 'serve.mjs', 'admin.mjs',
  'admin/index.html', 'admin/admin.css', 'admin/admin.js', 'css/style.css', 'js/main.js',
  'lib/catalog.mjs', 'lib/imports.mjs', 'lib/project-manager.mjs',
  'scripts/project.mjs', 'scripts/import-projects.mjs', 'scripts/scan-local.mjs', 'scripts/export-repo.mjs',
  'content/site.json', 'assets/geist.woff2', 'assets/geist-OFL.txt',
];

const gitignore = `# Local preview and work files
/public-repo/
/.public-repo-*/
/index.html
/projects.html
/contact.html
/work/
/node_modules/
/projects.json
.env
.env.*
*.log
*.tmp
.DS_Store
Thumbs.db
`;

async function exists(path) {
  return lstat(path).then(() => true, error => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
}

async function copy(relative, staging) {
  const output = join(staging, relative);
  await mkdir(dirname(output), { recursive: true });
  await copyFile(join(root, relative), output);
}

const { projects } = await loadCatalog();
const publishedIds = new Set(projects.map(project => project.id));
const staging = await mkdtemp(join(root, '.public-repo-'));
const backup = resolve(root, `.public-repo-previous-${randomUUID()}`);
if ([destination, staging, backup].some(path => dirname(resolve(path)) !== resolve(root))) {
  throw new Error('导出目录必须位于当前作品集目录下。');
}

try {
  const files = new Set([...sourceFiles, ...projects.flatMap(project => mediaFiles(project).map(file => `assets/${file}`))]);
  await Promise.all([...files].map(file => copy(file, staging)));
  await mkdir(join(staging, 'content/projects'), { recursive: true });
  for (const { id } of projects) {
    const record = await readProject(id);
    if (record.related) record.related = record.related.filter(related => publishedIds.has(related));
    await writeFile(join(staging, 'content/projects', `${id}.json`), JSON.stringify(record, null, 2) + '\n');
  }
  await writeFile(join(staging, '.gitignore'), gitignore);
  execFileSync(process.execPath, ['build.mjs', '--export'], { cwd: staging, stdio: 'inherit' });

  // Keep Git history and remotes when regenerating the public working tree.
  const hasPrevious = await exists(destination);
  let movedGit = false;
  if (hasPrevious) await rename(destination, backup);
  try {
    if (hasPrevious && await exists(join(backup, '.git'))) {
      await rename(join(backup, '.git'), join(staging, '.git'));
      movedGit = true;
    }
    await rename(staging, destination);
  } catch (error) {
    if (movedGit) await rename(join(staging, '.git'), join(backup, '.git'));
    if (hasPrevious) await rename(backup, destination);
    throw error;
  }
  if (hasPrevious) await rm(backup, { recursive: true, force: true });
  console.log(`公开仓库目录：${destination}（${projects.length} 个展示项目，含 dist/）。`);
} finally {
  // If recovery failed after moving Git metadata, retain it for manual recovery.
  if (!await exists(join(staging, '.git'))) await rm(staging, { recursive: true, force: true });
}
