import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const projectDirectory = join(root, 'content', 'projects');
export const assetDirectory = join(root, 'assets');
export const validId = id => typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
export const projectFile = id => join(projectDirectory, `${id}.json`);
export const projectAssets = id => join(assetDirectory, 'projects', id);

const imageTypes = new Set(['.webp', '.png', '.jpg', '.jpeg', '.avif']);
const videoTypes = new Set(['.mp4', '.webm']);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const stringList = value => Array.isArray(value) && value.every(nonempty);
const pairs = value => Array.isArray(value) && value.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(nonempty));
const httpUrl = value => typeof value === 'string' && /^https?:\/\//i.test(value) && URL.canParse(value);
const orderOf = value => Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;

export async function readSite() {
  return JSON.parse(await readFile(join(root, 'content', 'site.json'), 'utf8'));
}

export async function readProject(id) {
  if (!validId(id)) throw new Error('项目 ID 请使用小写字母、数字和连字符。');
  return JSON.parse(await readFile(projectFile(id), 'utf8'));
}

export async function loadCatalog({ replacement } = {}) {
  const config = await readSite();
  const names = (await readdir(projectDirectory)).filter(name => name.endsWith('.json')).sort();
  const records = await Promise.all(names.map(async name => {
    const file = join(projectDirectory, name);
    let project;
    try { project = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { throw new Error(`${name}: ${error.message}`); }
    if (!project || !validId(project.id) || `${project.id}.json` !== name) throw new Error(`${name}: 项目 ID 必须与文件名一致。`);
    return replacement?.id === project.id ? replacement : project;
  }));
  const errors = [];
  const projects = [];
  const drafts = [];
  const ids = new Set(records.map(project => project.id));

  for (const record of records) {
    const project = structuredClone(record);
    const check = (condition, field, message) => {
      if (!condition) errors.push(`${project.id}.json · ${field}: ${message}`);
    };
    check(['draft', 'published'].includes(project.visibility), 'visibility', '使用 draft 或 published');
    if (project.visibility === 'draft') {
      drafts.push(project);
      continue;
    }
    for (const field of ['name', 'description']) check(nonempty(project[field]), field, '请填写内容');
    for (const field of ['tagline', 'role', 'status', 'alias', 'tone']) {
      if (project[field] !== undefined) check(typeof project[field] === 'string', field, '使用文本');
    }
    for (const [field, values] of [['category', config.categories], ['format', config.formats], ['release', config.releases]]) {
      check(values.some(value => value.id === project[field]), field, `可选值为 ${values.map(value => value.id).join(', ')}`);
    }
    if (project.order !== undefined) check(Number.isFinite(project.order), 'order', '使用数字');
    if (project.featured) {
      check(config.showcaseGroups.some(group => group.id === project.featured.group), 'featured.group', '推荐分组不存在');
      if (project.featured.order !== undefined) check(Number.isFinite(project.featured.order), 'featured.order', '使用数字');
    }
    for (const field of ['homepage', 'repository']) {
      if (project[field]) check(httpUrl(project[field]), field, '使用完整的 http 或 https 地址');
    }
    for (const field of ['tags', 'platforms', 'overview']) {
      if (project[field] !== undefined) check(stringList(project[field]), field, '使用字符串数组');
    }
    if (project.highlights !== undefined) check(pairs(project.highlights), 'highlights', '使用 [标题, 说明] 数组');
    if (project.updated) check(typeof project.updated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(project.updated) && !Number.isNaN(Date.parse(project.updated)) && new Date(project.updated).toISOString().slice(0, 10) === project.updated, 'updated', '使用有效的 YYYY-MM-DD 日期');
    if (project.related !== undefined) check(stringList(project.related) && project.related.every(id => ids.has(id) && id !== project.id), 'related', '关联项目必须存在，且不能指向自身');
    if (project.links !== undefined) check(Array.isArray(project.links) && project.links.every(link => nonempty(link?.label) && httpUrl(link?.url)), 'links', '使用带 label 和 url 的链接对象');

    async function asset(file, field, allowed = imageTypes) {
      const safePath = nonempty(file) && !file.includes('\\') && file.split('/').every(part => part && part !== '.' && part !== '..' && !part.includes(':'));
      if (!safePath || !allowed.has(extname(file || '').toLowerCase())) {
        check(false, field, '填写项目素材目录下的相对文件名及支持的扩展名');
        return file;
      }
      const relative = `projects/${project.id}/${file}`;
      const found = await stat(join(assetDirectory, relative)).catch(() => null);
      check(found?.isFile(), field, `找不到 assets/${relative}`);
      return relative;
    }

    async function picture(item, field, defaultCaption) {
      if (!item || typeof item !== 'object') {
        check(false, field, '使用包含 file 的图片对象');
        return item;
      }
      if (item.url) check(httpUrl(item.url), `${field}.url`, '使用完整链接');
      if (item.caption !== undefined) check(typeof item.caption === 'string', `${field}.caption`, '使用文本');
      return { ...item, caption: item.caption || defaultCaption, file: await asset(item.file, `${field}.file`) };
    }

    if (project.image) project.image = await asset(project.image, 'image');
    if (project.screenshots !== undefined) {
      check(Array.isArray(project.screenshots), 'screenshots', '使用图片对象数组');
      if (Array.isArray(project.screenshots)) project.screenshots = await Promise.all(project.screenshots.map((item, index) => picture(item, `screenshots[${index}]`)));
    }
    if (project.miniProgram) {
      check(project.format === 'miniapp' && typeof project.miniProgram === 'object', 'miniProgram', '微信小程序项目使用该字段');
      if (project.miniProgram.qr) project.miniProgram.qr = await asset(project.miniProgram.qr, 'miniProgram.qr');
    }
    if (project.demoVideo) {
      if (typeof project.demoVideo === 'object') {
        project.demoVideo.file = await asset(project.demoVideo.file, 'demoVideo.file', videoTypes);
        if (project.demoVideo.poster) project.demoVideo.poster = await asset(project.demoVideo.poster, 'demoVideo.poster');
      } else check(false, 'demoVideo', '使用包含 file 的对象');
    }
    if (project.architecture) {
      const architecture = project.architecture;
      check(nonempty(architecture.title), 'architecture.title', '请填写标题');
      check(nonempty(architecture.description), 'architecture.description', '请填写说明');
      check(pairs(architecture.steps), 'architecture.steps', '使用 [标题, 说明] 数组');
      if (architecture.source) check(Array.isArray(architecture.source) && nonempty(architecture.source[0]) && httpUrl(architecture.source[1]), 'architecture.source', '使用 [链接名称, URL]');
      if (architecture.figure) architecture.figure = await picture(architecture.figure, 'architecture.figure', architecture.title);
      if (architecture.gallery !== undefined) {
        check(Array.isArray(architecture.gallery), 'architecture.gallery', '使用图片对象数组');
        if (Array.isArray(architecture.gallery)) architecture.gallery = await Promise.all(architecture.gallery.map((item, index) => picture(item, `architecture.gallery[${index}]`, architecture.title)));
      }
    }
    project.tagline ||= project.description;
    project.tags ||= [];
    project.highlights ||= [];
    projects.push(project);
  }
  if (errors.length) throw new Error(`项目资料校验失败\n${errors.join('\n')}`);

  projects.sort((a, b) => orderOf(a.order) - orderOf(b.order) || a.id.localeCompare(b.id));
  const publishedIds = new Set(projects.map(project => project.id));
  for (const project of projects) if (project.related) project.related = project.related.filter(id => publishedIds.has(id));
  const showcases = config.showcaseGroups.map(group => ({
    ...group,
    projects: projects.filter(project => project.featured?.group === group.id)
      .sort((a, b) => orderOf(a.featured.order) - orderOf(b.featured.order) || orderOf(a.order) - orderOf(b.order) || a.id.localeCompare(b.id))
      .map(project => project.id),
  })).filter(group => group.projects.length);
  return { ...config, projects, drafts, showcases };
}

export function mediaFiles(project) {
  return [...new Set([
    project.image, ...(project.screenshots || []).map(item => item.file),
    project.miniProgram?.qr, project.demoVideo?.file, project.demoVideo?.poster,
    project.architecture?.figure?.file, ...(project.architecture?.gallery || []).map(item => item.file),
  ].filter(Boolean))];
}
