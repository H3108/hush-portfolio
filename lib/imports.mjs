import { createDraft, listProjects } from './project-manager.mjs';
import { githubUrl, slug } from '../scripts/scan-local.mjs';
import { readSite, validId } from './catalog.mjs';

const aiSignal = /(?:\b(?:ai|agent|llm|rag|gpt|gemini|claude|codex|embedding|machine learning|deep learning|benchmark|steward|mlops)\b|智能体|大模型|人工智能|模型评测|生成式|知识库|语义|AI[_-]|[_-]AI)/i;

export async function githubCandidates() {
  const {site} = await readSite();
  const owner = new URL(site.github).pathname.split('/').filter(Boolean)[0];
  const headers = {'User-Agent':'Hush-Portfolio','Accept':'application/vnd.github+json'};
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const repos = [];
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/users/${encodeURIComponent(owner)}/repos?per_page=100&type=owner&sort=pushed&page=${page}`, {headers, signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error(`GitHub 返回 ${response.status}。${response.status===403 ? 'API 配额可能已用尽，可稍后重试或配置 GH_TOKEN。' : '请检查网络连接。'}`);
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error('GitHub 仓库响应格式异常。');
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  const matches = repos.filter(repo => !repo.fork && !repo.archived && aiSignal.test([repo.name,repo.description,...(repo.topics||[])].join(' ').replace(/[_-]/g,' ')));
  const projects = matches.map(repo => ({ id:slug(repo.name), name:repo.name, description:repo.description||'', format:repo.homepage ? 'web' : 'engineering', category: 'agent', release:'public', status:'代码公开', repository:repo.html_url, ...(repo.homepage&&/^https?:\/\//i.test(repo.homepage)?{homepage:repo.homepage}:{}), tags:[repo.language,...(repo.topics||[])].filter(Boolean), updated:repo.pushed_at?.slice(0,10)||'', source:repo.full_name, empty:repo.size===0 }));
  return {version:1,source:'github',projects:await availableCandidates(projects),scanned:repos.length};
}

export async function availableCandidates(candidates) {
  if (!Array.isArray(candidates)) throw new Error('项目清单缺少 projects 数组。');
  const existing = await listProjects();
  const ids = new Set(existing.map(project => project.id));
  const repositories = new Set(existing.map(project => githubUrl(project.repository).toLowerCase()).filter(Boolean));
  const available = [];
  for (const candidate of candidates) {
    if (!candidate || !validId(candidate.id) || ids.has(candidate.id)) continue;
    const repository = githubUrl(candidate.repository).toLowerCase();
    if (repository && repositories.has(repository)) continue;
    ids.add(candidate.id);
    if (repository) repositories.add(repository);
    available.push(candidate);
  }
  return available;
}

export async function importDrafts(candidates) {
  const accepted = await availableCandidates(candidates);
  const created = [];
  const config = await readSite();
  for (const candidate of accepted) {
    const id = candidate.id;
    const format = config.formats.some(item => item.id === candidate.format) ? candidate.format : 'engineering';
    const category = config.categories.some(item => item.id === candidate.category) ? candidate.category : 'agent';
    try {
      const draft = await createDraft({...candidate,id,format,category,name:typeof candidate.name==='string'?candidate.name:id,repository:githubUrl(candidate.repository)||undefined});
      created.push(draft.id);
    } catch(error) { if(error.code !== 'EEXIST') throw error; }
  }
  return {created,skipped:candidates.length-created.length};
}
