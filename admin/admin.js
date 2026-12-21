const get = id => document.getElementById(id);
const form = get('project-form');
const field = name => form.elements.namedItem(name);
const knownFields = new Set(['id','visibility','name','alias','format','category','release','status','tagline','description','role','tags','homepage','repository','updated','order','featured','overview','highlights','screenshots','miniProgram','demoVideo']);
const textFields = ['name','alias','status','tagline','description','role','homepage','repository','updated'];
let catalog;
let selected;
let screenshots = [];
let highlights = [];
let assetFiles = [];
let candidates = [];
let listFilter = 'all';
let dirty = false;
let busy = false;
let toastTimer;

async function api(path, {method='GET',data,raw}={}) {
  const headers = {'x-hush-admin':'1'};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path,{method,headers,body:raw ?? (data === undefined ? undefined : JSON.stringify(data))});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error || `请求失败 (${response.status})`);
  return result;
}

function element(tag, className, text) {
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined)node.textContent=text;
  return node;
}

function toast(message,error=false) {
  const node=get('toast');
  node.textContent=message;
  node.classList.toggle('error',error);
  node.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{node.hidden=true;},5000);
}

function notice(message='',error=false) {
  const node=get('notice');
  node.textContent=message;
  node.classList.toggle('error',error);
  node.hidden=!message;
}

function setOptions(select, options, value, emptyLabel) {
  select.replaceChildren();
  if(emptyLabel!==undefined)select.add(new Option(emptyLabel,''));
  for(const option of options)select.add(new Option(option.name ?? option.id,option.id));
  select.value=value??'';
}

function formatName(id) { return catalog.formats.find(item=>item.id===id)?.name || id; }
function assetUrl(file) { return `/media/${encodeURIComponent(selected.id)}/${file.split('/').map(encodeURIComponent).join('/')}`; }

function renderList() {
  const list=get('project-list');
  const query=get('search').value.trim().toLowerCase();
  list.replaceChildren();
  get('published-count').textContent=catalog.projects.filter(project=>project.visibility==='published').length;
  get('draft-count').textContent=catalog.projects.filter(project=>project.visibility==='draft').length;
  const visible=catalog.projects.filter(project=>(listFilter==='all'||project.visibility===listFilter)&&[project.name,project.id,project.alias,...(project.tags||[])].join(' ').toLowerCase().includes(query));
  for(const project of visible){
    const button=element('button',`project-item${selected?.id===project.id?' active':''}`);
    button.type='button';
    const text=element('div');
    text.append(element('strong','',project.name),element('small','',formatName(project.format)));
    button.append(text,element('span',`state ${project.visibility==='draft'?'draft':''}`,project.visibility==='draft'?'草稿':'已展示'));
    button.addEventListener('click',()=>openProject(project.id).catch(error=>toast(error.message,true)));
    list.append(button);
  }
  if(!visible.length)list.append(element('p','list-empty','没有匹配的项目'));
}

function updateHeader() {
  get('editor-title').textContent=field('name').value||selected.id;
  const status=element('span',`state ${selected.visibility==='draft'?'draft':''}`,selected.visibility==='draft'?'草稿':'已展示');
  get('editor-meta').replaceChildren(status,element('span','',selected.id),element('span','',dirty?'有未保存修改':''));
  get('publish-button').textContent=selected.visibility==='draft'?'展示项目':'移回草稿';
  get('publish-button').classList.toggle('secondary',selected.visibility==='published');
  get('publish-button').classList.toggle('dark',selected.visibility==='draft');
}

function change() { dirty=true; updateHeader(); }

async function loadCatalog() {
  catalog=await api('/api/catalog');
  renderList();
}

async function openProject(id, force=false) {
  if(!force && selected?.id===id)return;
  if(!force && dirty && !confirm('当前资料尚未保存，是否切换项目？'))return;
  selected=structuredClone(catalog.projects.find(project=>project.id===id));
  if(!selected)return;
  dirty=false;
  notice();
  get('empty-editor').hidden=true;
  get('editor').hidden=false;
  for(const name of textFields)field(name).value=selected[name]??'';
  for(const [name,options] of [['format',catalog.formats],['category',catalog.categories],['release',catalog.releases]])setOptions(field(name),options,selected[name]);
  field('tags').value=(selected.tags||[]).join(', ');
  field('order').value=selected.order??'';
  setOptions(field('featuredGroup'),catalog.showcaseGroups,selected.featured?.group,'未加入首页');
  field('featuredOrder').value=selected.featured?.order??'';
  field('overview').value=(selected.overview||[]).join('\n\n');
  screenshots=structuredClone(selected.screenshots||[]);
  if(!screenshots.length&&selected.image)screenshots.push({file:selected.image,caption:'产品界面'});
  highlights=structuredClone(selected.highlights||[]);
  get('advanced').value=JSON.stringify(Object.fromEntries(Object.entries(selected).filter(([key])=>!knownFields.has(key)&&key!=='image')),null,2);
  field('searchName').value=selected.miniProgram?.searchName||'';
  field('qr').replaceChildren(); field('video').replaceChildren(); field('poster').replaceChildren();
  assetFiles=[];
  renderScreenshots();renderHighlights();updateHeader();renderList();
  const result=await api(`/api/projects/${encodeURIComponent(id)}/assets`);
  if(selected.id!==id)return;
  assetFiles=result.files;
  renderAssets({qr:selected.miniProgram?.qr,video:selected.demoVideo?.file,poster:selected.demoVideo?.poster});
}

function renderScreenshots() {
  const list=get('screenshot-list');
  list.replaceChildren();
  screenshots.forEach((shot,index)=>{
    const card=element('div','screenshot-card');
    const image=element('img');image.src=assetUrl(shot.file);image.alt=shot.caption||shot.file;
    const caption=element('input');caption.value=shot.caption||'';caption.placeholder='填写图片说明';caption.setAttribute('aria-label',`截图 ${index+1} 说明`);
    caption.addEventListener('input',()=>{shot.caption=caption.value;change();});
    const controls=element('div','screenshot-actions');
    for(const [offset,label] of [[-1,'上移'],[1,'下移']]){
      const button=element('button','',label);button.type='button';button.disabled=index+offset<0||index+offset>=screenshots.length;
      button.addEventListener('click',()=>{[screenshots[index],screenshots[index+offset]]=[screenshots[index+offset],screenshots[index]];renderScreenshots();change();});controls.append(button);
    }
    const remove=element('button','remove','移除');remove.type='button';remove.addEventListener('click',()=>{screenshots.splice(index,1);renderScreenshots();change();});controls.append(remove);
    card.append(image,caption,element('p','small-text',shot.file),controls);list.append(card);
  });
  if(!screenshots.length)list.append(element('p','gallery-empty','添加产品截图，首页和详情页会自动使用。'));
}

function renderHighlights(){
  const list=get('highlight-list');list.replaceChildren();
  highlights.forEach((highlight,index)=>{
    const row=element('div','highlight-row'),title=element('input'),body=element('textarea'),remove=element('button','','×');
    title.value=highlight[0]||'';title.placeholder='亮点标题';body.value=highlight[1]||'';body.placeholder='技术实现或具体成果';body.rows=2;
    title.addEventListener('input',()=>{highlight[0]=title.value;change();});body.addEventListener('input',()=>{highlight[1]=body.value;change();});
    remove.type='button';remove.setAttribute('aria-label','移除亮点');remove.addEventListener('click',()=>{highlights.splice(index,1);renderHighlights();change();});row.append(title,body,remove);list.append(row);
  });
}

const isVideo=name=>/\.(mp4|webm)$/i.test(name);
function renderAssets(values={qr:field('qr').value,video:field('video').value,poster:field('poster').value}){
  const images=assetFiles.filter(file=>!isVideo(file)).map(file=>({id:file,name:file}));
  const videos=assetFiles.filter(isVideo).map(file=>({id:file,name:file}));
  setOptions(field('qr'),images,values.qr,'未设置');
  setOptions(field('video'),videos,values.video,'未设置');
  setOptions(field('poster'),images,values.poster,'未设置');
  const library=get('asset-list');library.replaceChildren();
  get('asset-count').textContent=`(${assetFiles.length})`;
  for(const file of assetFiles){const link=element('a','',file);link.href=assetUrl(file);link.target='_blank';link.rel='noopener';library.append(link);}
}

function getAdvanced(){
  const value=JSON.parse(get('advanced').value.trim()||'{}');
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('高级配置请使用 JSON 对象。');
  return value;
}

function collectProject(){
  const project={...getAdvanced(),id:selected.id,visibility:selected.visibility};
  for(const name of textFields){const value=field(name).value.trim();if(value||['name','description'].includes(name))project[name]=value;else delete project[name];}
  for(const name of ['format','category','release'])project[name]=field(name).value;
  project.tags=field('tags').value.split(/[,，\n]/).map(value=>value.trim()).filter(Boolean);
  if(field('order').value!=='')project.order=Number(field('order').value);else delete project.order;
  if(field('featuredGroup').value){project.featured={group:field('featuredGroup').value};if(field('featuredOrder').value!=='')project.featured.order=Number(field('featuredOrder').value);}else delete project.featured;
  project.overview=field('overview').value.split(/\n\s*\n/).map(value=>value.trim()).filter(Boolean);
  project.highlights=highlights.filter(pair=>pair.some(value=>value.trim())).map(pair=>pair.map(value=>value.trim()));
  project.screenshots=screenshots.map(shot=>({...shot,caption:shot.caption?.trim()||''}));
  const qr=field('qr').value,searchName=field('searchName').value.trim();
  if(qr||searchName)project.miniProgram={...selected.miniProgram,...(qr?{qr}:{}),...(searchName?{searchName}:{})};else delete project.miniProgram;
  if(project.miniProgram){if(!qr)delete project.miniProgram.qr;if(!searchName)delete project.miniProgram.searchName;}
  const video=field('video').value,poster=field('poster').value;
  if(video)project.demoVideo={...selected.demoVideo,file:video,...(poster?{poster}:{})};else delete project.demoVideo;
  if(project.demoVideo&&!poster)delete project.demoVideo.poster;
  return project;
}

async function save(visibility){
  if(!selected||busy)return;
  busy=true;get('save-button').disabled=true;get('publish-button').disabled=true;notice('正在保存…');
  try{
    const project=collectProject();
    const result=await api(`/api/projects/${encodeURIComponent(selected.id)}`,{method:'PUT',data:{project,visibility}});
    await loadCatalog();await openProject(result.id,true);
    notice(visibility==='draft'?'项目已移回草稿。':result.visibility==='published'?'资料已保存，网站已更新。':'草稿已保存。');
  }catch(error){notice(error.message,true);}
  finally{busy=false;get('save-button').disabled=false;get('publish-button').disabled=false;}
}

async function uploadFiles(files,purpose){
  if(!selected)return;
  const id=selected.id;
  notice('正在上传素材…');
  try{
    for(const file of files){
      if(purpose==='video'&&!isVideo(file.name))throw new Error('请选择 MP4 或 WebM 功能录屏。');
      if(!['asset','video'].includes(purpose)&&isVideo(file.name))throw new Error('此用途请选择图片文件。');
      const result=await api(`/api/projects/${encodeURIComponent(id)}/assets?name=${encodeURIComponent(file.name)}`,{method:'POST',raw:file});
      if(selected.id!==id)return;
      assetFiles.push(result.file);assetFiles.sort();
      const values={qr:field('qr').value,video:field('video').value,poster:field('poster').value};
      if(purpose==='screenshot')screenshots.push({file:result.file,caption:''});
      if(['qr','video','poster'].includes(purpose))values[purpose]=result.file;
      if(purpose.startsWith('architecture')){
        const advanced=getAdvanced();advanced.architecture||={title:'技术架构',description:'',steps:[]};
        const picture={file:result.file,caption:'技术架构图'};
        if(purpose==='architecture')advanced.architecture.figure=picture;else (advanced.architecture.gallery||=[]).push(picture);
        get('advanced').value=JSON.stringify(advanced,null,2);
        get('advanced').closest('details').open=true;
      }
      renderAssets(values);renderScreenshots();change();
    }
    notice('素材已上传，保存资料后应用到作品集。');
  }catch(error){notice(error.message,true);}
  finally{get('asset-upload').value='';}
}

function openImport(tab){get('import-dialog').showModal();switchImport(tab);}
function switchImport(tab){
  document.querySelectorAll('[data-import-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.importTab===tab)));
  for(const id of ['github','local','manifest'])get(`${id}-pane`).hidden=id!==tab;
  candidates=[];get('candidates').replaceChildren();get('candidate-head').hidden=true;get('import-selected').disabled=true;get('import-result').textContent='';
}

function renderCandidates(manifest){
  candidates=manifest.projects||[];
  const list=get('candidates');list.replaceChildren();get('candidate-head').hidden=false;
  get('candidate-count').textContent=`发现 ${candidates.length} 个新项目${manifest.scanned!==undefined?`（共扫描 ${manifest.scanned} 个）`:''}`;
  for(const [index,project] of candidates.entries()){
    const label=element('label','candidate'),checkbox=element('input');checkbox.type='checkbox';checkbox.dataset.candidate=String(index);
    const inner=element('div');inner.append(element('strong','',project.name||project.id),element('p','',project.description||'项目简介待补充'),element('small','',[formatName(project.format),project.source||'',project.empty?'空仓库':''].filter(Boolean).join(' · ')));
    label.append(checkbox,inner);list.append(label);
    checkbox.addEventListener('change',updateSelection);
  }
  if(!candidates.length)list.append(element('p','list-empty','暂无符合条件的新项目。'));
  updateSelection();
}

function updateSelection(){
  const count=document.querySelectorAll('[data-candidate]:checked').length;
  get('import-selected').disabled=count===0;
  get('import-selected').textContent=count?`导入 ${count} 个项目`:'导入选中项目';
}

async function importRequest(request){
  const result=get('import-result');result.classList.remove('error');result.textContent='正在读取项目…';
  try{renderCandidates(await request());result.textContent='选择要创建草稿的项目。';}
  catch(error){result.textContent=error.message;result.classList.add('error');}
}

form.addEventListener('input',()=>{if(selected)change();});
form.addEventListener('submit',event=>{event.preventDefault();save();});
get('save-button').addEventListener('click',()=>save());
get('publish-button').addEventListener('click',()=>save(selected.visibility==='draft'?'published':'draft'));
get('search').addEventListener('input',renderList);
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{listFilter=button.dataset.filter;document.querySelectorAll('[data-filter]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));renderList();}));
get('add-highlight').addEventListener('click',()=>{highlights.push(['','']);renderHighlights();change();});
get('asset-upload').addEventListener('change',event=>uploadFiles([...event.target.files],get('asset-purpose').value));
get('new-project').addEventListener('click',()=>{
  if(dirty&&!confirm('当前资料尚未保存，是否开始新项目？'))return;
  const newForm=get('new-form');newForm.reset();
  setOptions(newForm.elements.format,catalog.formats,'web');setOptions(newForm.elements.category,catalog.categories,'product');get('new-error').textContent='';get('new-dialog').showModal();
});
get('new-form').addEventListener('submit',async event=>{
  event.preventDefault();const result=get('new-error');result.textContent='';
  try{const project=await api('/api/projects',{method:'POST',data:Object.fromEntries(new FormData(event.target))});get('new-dialog').close();await loadCatalog();await openProject(project.id,true);toast('已创建项目草稿。');}
  catch(error){result.textContent=error.message;result.classList.add('error');}
});
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>get(button.dataset.close).close()));
get('github-import').addEventListener('click',()=>openImport('github'));
get('local-import').addEventListener('click',()=>openImport('local'));
document.querySelectorAll('[data-import-tab]').forEach(button=>button.addEventListener('click',()=>switchImport(button.dataset.importTab)));
get('fetch-github').addEventListener('click',()=>importRequest(()=>api('/api/github')));
get('scan-local').addEventListener('click',()=>importRequest(()=>api('/api/local-scan',{method:'POST',data:{directory:get('local-directory').value.trim()}})));
get('manifest-file').addEventListener('change',event=>{const file=event.target.files[0];if(file)importRequest(async()=>api('/api/import-preview',{method:'POST',data:JSON.parse(await file.text())}));});
get('select-all').addEventListener('click',()=>{const boxes=[...document.querySelectorAll('[data-candidate]')];const checked=boxes.some(box=>!box.checked);boxes.forEach(box=>{box.checked=checked;});updateSelection();});
get('import-selected').addEventListener('click',async()=>{
  const projects=[...document.querySelectorAll('[data-candidate]:checked')].map(box=>candidates[Number(box.dataset.candidate)]);
  try{get('import-selected').disabled=true;const result=await api('/api/import',{method:'POST',data:{projects}});get('import-dialog').close();await loadCatalog();if(result.created.length&&!dirty)await openProject(result.created[0],true);toast(`已创建 ${result.created.length} 个项目草稿。`);}
  catch(error){get('import-result').textContent=error.message;get('import-result').classList.add('error');updateSelection();}
});
for(const [id,exporting] of [['build-button',false],['export-button',true]])get(id).addEventListener('click',async()=>{
  const button=get(id);button.disabled=true;
  try{await api('/api/build',{method:'POST',data:{export:exporting}});toast(exporting?'静态部署包已生成至 dist/。':'网站已重新构建。');}
  catch(error){toast(error.message,true);}finally{button.disabled=false;}
});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});

loadCatalog().then(()=>{if(catalog.projects.length)return openProject(catalog.projects[0].id,true);}).catch(error=>toast(error.message,true));
