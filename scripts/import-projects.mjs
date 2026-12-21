import { readFile } from 'node:fs/promises';
import { githubCandidates, availableCandidates, importDrafts } from '../lib/imports.mjs';

try {
  const [source,...args]=process.argv.slice(2);
  let manifest;
  if(source==='github')manifest=await githubCandidates();
  else if(source==='local'&&args[0]){
    manifest=JSON.parse(await readFile(args[0],'utf8'));
    manifest.projects=await availableCandidates(manifest.projects);
  }else throw new Error('用法：npm run import:github -- --apply 或 npm run import:local -- <projects.json> --apply');
  if(args.includes('--apply')){
    const result=await importDrafts(manifest.projects);
    console.log(`已创建 ${result.created.length} 个草稿。${result.created.join(', ')}`);
  }else{
    console.table(manifest.projects.map(({id,name,format,source})=>({id,name,format,source})));
    console.log(`共 ${manifest.projects.length} 个待导入项目。加 --apply 创建草稿，或在管理后台选择。`);
  }
}catch(error){console.error(error.message);process.exitCode=1;}
