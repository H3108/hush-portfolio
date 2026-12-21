import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadCatalog, projectAssets, projectFile, readProject, readSite, validId } from '../lib/catalog.mjs';

const [command, ...args] = process.argv.slice(2);
const usage = `用法\n  npm run project:new -- <项目-id> --name "项目名称" --format web --category product\n  npm run project:publish -- <项目-id>\n  npm run project:draft -- <项目-id>\n  npm run check\n`;

try {
  if (command === 'check') {
    const { projects, drafts } = await loadCatalog();
    console.log(`校验通过：${projects.length} 个展示项目，${drafts.length} 个草稿。`);
  } else if (args.includes('--help') || !args.length) {
    console.log(usage);
  } else {
    const { values, positionals } = parseArgs({
      args, allowPositionals: true,
      options: { name: { type: 'string' }, format: { type: 'string' }, category: { type: 'string' } },
    });
    const [id] = positionals;
    if (positionals.length !== 1 || !validId(id)) throw new Error('请输入由小写字母、数字和连字符组成的项目 ID。');
    if (command === 'new') {
      const config = await readSite();
      const format = values.format || 'web';
      const category = values.category || (format === 'engineering' ? 'agent' : 'product');
      if (!config.formats.some(item => item.id === format) || !config.categories.some(item => item.id === category)) {
        throw new Error(`作品形态：${config.formats.map(item => item.id).join(', ')}\n领域：${config.categories.map(item => item.id).join(', ')}`);
      }
      const project = {
        id, visibility: 'draft', name: values.name || id, category, format, release: 'unpublished',
        tagline: '', description: '', role: '', tags: [], screenshots: [], highlights: [],
      };
      await mkdir(projectAssets(id), { recursive: true });
      await writeFile(projectFile(id), JSON.stringify(project, null, 2) + '\n', { flag: 'wx' });
      console.log(`草稿：content/projects/${id}.json\n素材：assets/projects/${id}/\n填写资料后运行 npm run project:publish -- ${id}`);
    } else if (command === 'publish' || command === 'draft') {
      const project = await readProject(id);
      project.visibility = command === 'publish' ? 'published' : 'draft';
      await loadCatalog({ replacement: project });
      await writeFile(projectFile(id), JSON.stringify(project, null, 2) + '\n');
      await import('../build.mjs');
      console.log(command === 'publish' ? `已生成项目详情：work/${id}.html` : `已将 ${id} 移回草稿。`);
    } else {
      throw new Error(usage);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
