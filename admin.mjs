import { createServer } from 'node:http';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import { readSite, projectAssets, readProject, root, validId } from './lib/catalog.mjs';
import { buildSite, createDraft, listProjects, saveProject } from './lib/project-manager.mjs';
import { availableCandidates, githubCandidates, importDrafts } from './lib/imports.mjs';
import { scanLocal } from './scripts/scan-local.mjs';

const port = Number(process.env.ADMIN_PORT || 4180);
const origin = `http://127.0.0.1:${port}`;
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.avif':'image/avif','.mp4':'video/mp4','.webm':'video/webm'};
const mediaTypes = new Set(['.png','.jpg','.jpeg','.webp','.avif','.mp4','.webm']);
let pending = Promise.resolve();
function mutate(operation) {
  const result = pending.then(operation);
  pending = result.catch(() => {});
  return result;
}

async function body(request, bytes = false) {
  const chunks=[];
  let size=0;
  const limit=bytes ? 150*1024*1024 : 3*1024*1024;
  for await (const chunk of request) {
    size+=chunk.length;
    if (size>limit) throw new Error('文件或请求内容过大。');
    chunks.push(chunk);
  }
  const result=Buffer.concat(chunks);
  return bytes ? result : JSON.parse(result.toString('utf8') || '{}');
}

function json(response, value, status=200) {
  response.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(value));
}

async function file(response, filename) {
  const content=await readFile(filename);
  response.writeHead(200,{'Content-Type':types[extname(filename).toLowerCase()]||'application/octet-stream','Content-Length':content.length,'Cache-Control':'no-store'}).end(content);
}

async function assetsFor(id) {
  if (!validId(id)) throw new Error('无效项目 ID。');
  await readProject(id);
  const directory=projectAssets(id);
  const items=[];
  async function walk(folder, prefix='') {
    const entries=await readdir(folder,{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return [];throw error;});
    for(const entry of entries) {
      const relative=prefix+entry.name;
      if(entry.isDirectory()) await walk(join(folder,entry.name),relative+'/');
      else if(entry.isFile()&&mediaTypes.has(extname(entry.name).toLowerCase())) items.push(relative);
    }
  }
  await walk(directory);
  return items.sort();
}

async function upload(id, original, data) {
  if (!validId(id)) throw new Error('无效项目 ID。');
  await readProject(id);
  if (!original || original!==basename(original) || /[\\/:*?"<>|\x00-\x1f]/.test(original) || original.length>180) throw new Error('素材文件名无效。');
  const extension=extname(original).toLowerCase();
  if (!mediaTypes.has(extension) || !data.length) throw new Error('请选择支持的图片或视频文件。');
  const directory=projectAssets(id);
  await mkdir(directory,{recursive:true});
  const stem=basename(original,extname(original));
  for(let counter=0;counter<1000;counter++) {
    const name=counter ? `${stem}-${counter}${extension}` : `${stem}${extension}`;
    try { await writeFile(join(directory,name),data,{flag:'wx'});return name; }
    catch(error){if(error.code!=='EEXIST')throw error;}
  }
  throw new Error('同名文件过多，请换一个文件名。');
}

createServer(async(request,response)=>{
  try {
    const url=new URL(request.url,origin);
    const method=request.method;
    if (![new URL(origin).host,`localhost:${port}`].includes(request.headers.host)) return json(response,{error:'仅接受本机访问。'},403);
    if (method!=='GET' && (request.headers['x-hush-admin']!=='1' || (request.headers.origin && ![origin,`http://localhost:${port}`].includes(request.headers.origin)))) return json(response,{error:'请求来源无效。'},403);
    if (method==='GET') {
      const staticFiles={'/':'admin/index.html','/admin.css':'admin/admin.css','/admin.js':'admin/admin.js','/geist.woff2':'assets/geist.woff2'};
      if (staticFiles[url.pathname]) return await file(response,join(root,staticFiles[url.pathname]));
      if (url.pathname==='/api/catalog') return json(response,{...await readSite(),projects:await listProjects()});
      if (url.pathname==='/api/github') return json(response,await githubCandidates());
      const assetMatch=url.pathname.match(/^\/api\/projects\/([^/]+)\/assets$/);
      if(assetMatch) return json(response,{files:await assetsFor(decodeURIComponent(assetMatch[1]))});
      const media=url.pathname.match(/^\/media\/([^/]+)\/(.+)$/);
      if(media){
        const id=decodeURIComponent(media[1]),relative=decodeURIComponent(media[2]);
        if(!validId(id)||relative.includes('\\')||relative.split('/').some(part=>!part||part==='.'||part==='..')||!mediaTypes.has(extname(relative).toLowerCase()))return json(response,{error:'素材路径无效。'},400);
        const directory=resolve(projectAssets(id)),filename=resolve(directory,relative);
        if(!filename.startsWith(directory+sep))return json(response,{error:'素材路径无效。'},400);
        return await file(response,filename);
      }
    }
    if(method==='POST'&&url.pathname==='/api/projects')return json(response,await mutate(async()=>createDraft(await body(request))),201);
    if(method==='POST'&&url.pathname==='/api/local-scan'){
      const data=await body(request);
      if(!data.directory||typeof data.directory!=='string')throw new Error('请填写项目目录路径。');
      const depth=Number(data.depth??2);
      if(!Number.isInteger(depth)||depth<0||depth>6)throw new Error('扫描深度为 0 到 6。');
      const manifest=await scanLocal(data.directory,{depth});
      return json(response,{...manifest,projects:await availableCandidates(manifest.projects),scanned:manifest.projects.length});
    }
    if(method==='POST'&&url.pathname==='/api/import-preview'){
      const manifest=await body(request);
      return json(response,{source:manifest.source||'manifest',projects:await availableCandidates(manifest.projects),scanned:manifest.projects?.length||0});
    }
    if(method==='POST'&&url.pathname==='/api/import')return json(response,await mutate(async()=>importDrafts((await body(request)).projects)));
    if(method==='POST'&&url.pathname==='/api/build')return json(response,{message:await mutate(async()=>buildSite(Boolean((await body(request)).export)))});
    const projectMatch=url.pathname.match(/^\/api\/projects\/([^/]+)$/);
    if(method==='PUT'&&projectMatch){
      const id=decodeURIComponent(projectMatch[1]);
      const data=await body(request);
      return json(response,await mutate(()=>saveProject(id,data.project,data.visibility)));
    }
    const uploadMatch=url.pathname.match(/^\/api\/projects\/([^/]+)\/assets$/);
    if(method==='POST'&&uploadMatch){
      const data=await body(request,true);
      const name=await mutate(()=>upload(decodeURIComponent(uploadMatch[1]),url.searchParams.get('name'),data));
      return json(response,{file:name},201);
    }
    return json(response,{error:'找不到页面或接口。'},404);
  }catch(error){
    if(!response.headersSent)json(response,{error:error.stderr?.trim()||error.message},error.code==='ENOENT'?404:400);
    else response.end();
  }
}).listen(port,'127.0.0.1',()=>console.log(`Hush 管理后台 ${origin}/`));
