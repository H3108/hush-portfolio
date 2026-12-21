import { mkdir, readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { loadCatalog, projectAssets, projectDirectory, projectFile, readProject, readSite, root, validId } from './catalog.mjs';

const run = promisify(execFile);

export async function listProjects() {
  const names = (await readdir(projectDirectory)).filter(name => name.endsWith('.json'));
  const projects = await Promise.all(names.map(name => readProject(name.slice(0, -5))));
  return projects.sort((a,b) => (a.order ?? 9999) - (b.order ?? 9999) || a.id.localeCompare(b.id));
}

export async function buildSite(exporting = false) {
  const { stdout } = await run(process.execPath, [join(root,'build.mjs'), ...(exporting ? ['--export'] : [])], { cwd: root, timeout: 60000 });
  return stdout.trim();
}

export async function createDraft(input) {
  const {id} = input;
  if (!validId(id)) throw new Error('项目 ID 请使用小写字母、数字和连字符。');
  const config = await readSite();
  const format = input.format || 'web';
  const category = input.category || (format === 'engineering' ? 'agent' : 'product');
  if (!config.formats.some(item => item.id === format) || !config.categories.some(item => item.id === category)) throw new Error('请选择有效的项目形态与领域。');
  const draft = { id, visibility:'draft', name: input.name || id, category, format, release: 'unpublished', tagline:'', description:'', role:'', tags:[], screenshots:[], highlights:[] };
  for (const field of ['description','homepage','repository','updated','status','release']) if (typeof input[field] === 'string' && input[field].trim()) draft[field] = input[field];
  if (Array.isArray(input.tags)) draft.tags = input.tags.filter(tag => typeof tag === 'string' && tag.trim());
  await mkdir(projectAssets(id), {recursive:true});
  await writeFile(projectFile(id), JSON.stringify(draft,null,2)+'\n', {flag:'wx'});
  return draft;
}

export async function saveProject(id, candidate, visibility) {
  const previous = await readProject(id);
  if (!candidate || typeof candidate !== 'object' || candidate.id !== id) throw new Error('项目 ID 与当前资料不一致。');
  const project = { ...candidate, id, visibility: visibility || previous.visibility };
  await loadCatalog({ replacement: project });
  const path = projectFile(id);
  const previousText = await readFile(path, 'utf8');
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(project,null,2)+'\n');
  await rename(temporary,path);
  if (project.visibility === 'published' || previous.visibility === 'published') {
    try { await buildSite(); }
    catch (error) {
      await writeFile(path, previousText);
      await buildSite().catch(() => {});
      throw new Error(error.stderr?.trim() || error.message);
    }
  }
  return project;
}
