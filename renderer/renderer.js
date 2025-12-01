;(function(){
if (window.__annotatorLoaded) { console.warn('[Renderer] Already loaded, skipping duplicate script execution'); return; }
window.__annotatorLoaded = true;

const api = window.api;
let CONFIG = {
  defaultTrainPct: 80,
  defaultValPct: 10,
  defaultTestPct: 10,
  exportSeed: 1234,
  allowLabelAutodetect: true
};

const state = {
  currentFolder: null,
  images: [],
  index: -1,
  boxes: {}, // key: imgPath -> [{x,y,w,h,labelId,color,id}]
  labels: [], // [{id,name,color}]
  nextLabelId: 0,
};

const el = (id) => document.getElementById(id);
const imageList = el('imageList');
el('openImageBtn').onclick = async () => openPath('image');
el('openFolderBtn').onclick = async () => openPath('folder');
el('exportBtn').onclick = async () => exportDataset();
el('addLabelBtn').onclick = () => addLabel();

const img = el('img');
const overlay = el('overlay');
const ctx = overlay.getContext('2d');

function info(msg){ el('status').textContent = msg; setTimeout(()=>{el('status').textContent='';}, 2000); }

function randomColor(){
  const r = Math.floor(120+Math.random()*135);
  const g = Math.floor(120+Math.random()*135);
  const b = Math.floor(120+Math.random()*135);
  return `rgb(${r},${g},${b})`;
}

async function openPath(mode){
  try{
    console.log('[UI] openPath', mode);
    const p = await api.chooseOpenPath(mode);
    console.log('[UI] chooseOpenPath returned', p);
    if (!p) return;
    const list = await api.listImagesIn(p);
    console.log('[UI] listImagesIn found', Array.isArray(list)? list.length : list);
    if (!Array.isArray(list) || list.length===0){
      info('No images found in selection');
      state.images = []; state.index = -1; imageList.innerHTML=''; draw();
      return;
    }
    state.currentFolder = (list.length>1)? p : null;
    if (CONFIG.allowLabelAutodetect) await tryLoadLabelNames(state.currentFolder || p);
    state.images = list;
    state.index = 0;
    await loadImage(state.images[0]);
    renderImageList();
    info(`${list.length} images loaded`);
  }catch(err){
    console.error(err);
    info('Failed to open selection');
  }
}

function renderImageList(){
  imageList.innerHTML = '';
  for (let i=0;i<state.images.length;i++){
    const p = state.images[i];
    const div = document.createElement('div');
    div.className = 'image-item'+(i===state.index?' active':'');
    div.textContent = p.split(/\\|\//).pop();
    div.onclick = async ()=>{ state.index=i; await loadImage(p); renderImageList(); };
    imageList.appendChild(div);
  }
}

async function loadImage(p){
  const fileUrl = 'file:///' + encodeURI(p.replace(/\\/g,'/'));
  img.src = fileUrl;
  await img.decode().catch(()=>{});
  overlay.width = img.naturalWidth; overlay.height = img.naturalHeight;
  syncOverlayCssSize();
  overlay.style.pointerEvents = 'auto';
  if (!state.boxes[p]){
    const ytxt = await api.readAnnotation(p);
    state.boxes[p] = parseYOLO(ytxt, img.naturalWidth, img.naturalHeight);
  }
  draw();
  renderBoxesPanel();
}

function syncOverlayCssSize(){
  // match the on-screen rendered image size
  const cw = img.clientWidth || img.naturalWidth;
  const ch = img.clientHeight || img.naturalHeight;
  overlay.style.width = cw+'px';
  overlay.style.height = ch+'px';
}

img.addEventListener('load', syncOverlayCssSize);
window.addEventListener('resize', syncOverlayCssSize);

function parseYOLO(txt, W, H){
  const out=[];
  if (!txt) return out;
  const lines = txt.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  for (const ln of lines){
    const parts = ln.split(/\s+/);
    if (parts.length<5) continue;
    const labelId = parseInt(parts[0],10);
    const cx = parseFloat(parts[1])*W;
    const cy = parseFloat(parts[2])*H;
    const w = parseFloat(parts[3])*W;
    const h = parseFloat(parts[4])*H;
    const x = cx - w/2; const y = cy - h/2;
    out.push({ x, y, w, h, labelId, color: colorForLabel(labelId), id: crypto.randomUUID() });
  }
  return out;
}

function toYOLO(arr, W, H){
  return arr.map(b=>{
    const cx=(b.x+b.w/2)/W, cy=(b.y+b.h/2)/H, w=b.w/W, h=b.h/H;
    return `${b.labelId} ${cx.toFixed(6)} ${cy.toFixed(6)} ${w.toFixed(6)} ${h.toFixed(6)}`;
  }).join("\n");
}

function colorForLabel(id){
  const found = state.labels.find(l=>l.id===id);
  return found? found.color : randomColor();
}

function addLabel(){
  const name = document.getElementById('newLabelName').value.trim();
  if (!name) return;
  const id = state.nextLabelId++;
  const color = randomColor();
  state.labels.push({ id, name, color });
  renderLabels();
  document.getElementById('newLabelName').value='';
}

function renderLabels(){
  const wrap = document.getElementById('labels');
  wrap.innerHTML='';
  for (const l of state.labels){
    const row = document.createElement('div');
    row.innerHTML = `<span class="box-color" style="background:${l.color}"></span> ${l.id}: ${l.name}`;
    wrap.appendChild(row);
  }
}

function renderBoxesPanel(){
  const cont = document.getElementById('boxes');
  cont.innerHTML='';
  const arr = state.boxes[state.images[state.index]]||[];
  for (const b of arr){
    const row = document.createElement('div'); row.className='box-row';
    const swatch = document.createElement('span'); swatch.className='box-color'; swatch.style.background=b.color; row.appendChild(swatch);
    const lab = document.createElement('input'); lab.type='number'; lab.value=b.labelId; lab.min=0; lab.style.width='60px';
    lab.onchange=()=>{ b.labelId=parseInt(lab.value||'0',10); b.color=colorForLabel(b.labelId); draw(); };
    const del = document.createElement('button'); del.textContent='Del'; del.onclick=()=>{ removeBox(b.id); };
    row.appendChild(document.createTextNode(`#${b.id.slice(0,6)}`));
    row.appendChild(lab); row.appendChild(del);
    cont.appendChild(row);
  }
}

function removeBox(id){
  const key = state.images[state.index];
  const arr = state.boxes[key]||[];
  const idx = arr.findIndex(b=>b.id===id);
  if (idx>=0){ arr.splice(idx,1); draw(); renderBoxesPanel(); persist(); }
}

// Mouse drawing
let drawing=false, startX=0, startY=0, activeId=null, resizeHandle=null;

overlay.addEventListener('mousedown', (e)=>{
  const {x,y} = canvasCoords(e);
  const hit = hitTest(x,y);
  if (hit && hit.handle){ resizeHandle = { id: hit.id, handle: hit.handle }; }
  else if (hit){ activeId = hit.id; }
  else { drawing=true; startX=x; startY=y; activeId=null; }
});

overlay.addEventListener('mousemove', (e)=>{
  const {x,y} = canvasCoords(e);
  const key = state.images[state.index];
  const arr = state.boxes[key]||[];
  if (resizeHandle){
    const b = arr.find(b=>b.id===resizeHandle.id); if (!b) return;
    const minW=4, minH=4;
    let x1=b.x, y1=b.y, x2=b.x+b.w, y2=b.y+b.h;
    if (resizeHandle.handle.includes('w')) x1 = x;
    if (resizeHandle.handle.includes('e')) x2 = x;
    if (resizeHandle.handle.includes('n')) y1 = y;
    if (resizeHandle.handle.includes('s')) y2 = y;
    b.x = Math.min(x1,x2); b.y = Math.min(y1,y2); b.w = Math.max(minW, Math.abs(x2-x1)); b.h = Math.max(minH, Math.abs(y2-y1));
    draw();
  } else if (activeId){
    const b = arr.find(b=>b.id===activeId); if (!b) return;
    // drag move
    b.x += e.movementX * (overlay.width/overlay.clientWidth);
    b.y += e.movementY * (overlay.height/overlay.clientHeight);
    draw();
  } else if (drawing){
    draw();
    ctx.save(); ctx.strokeStyle='#0ff'; ctx.setLineDash([6,4]); ctx.lineWidth=2; ctx.strokeRect(startX, startY, x-startX, y-startY); ctx.restore();
  }
});

overlay.addEventListener('mouseup', (e)=>{
  const {x,y} = canvasCoords(e);
  const key = state.images[state.index];
  if (resizeHandle){ resizeHandle=null; persist(); return; }
  if (activeId){ activeId=null; persist(); return; }
  if (!drawing) return;
  drawing=false;
  const w = Math.abs(x-startX), h=Math.abs(y-startY);
  if (w<4 || h<4) return;
  const nx = Math.min(x,startX); const ny = Math.min(y,startY);
  const labelId = state.labels.length? state.labels[0].id : 0;
  const color = colorForLabel(labelId);
  const b = { x:nx, y:ny, w, h, labelId, color, id: crypto.randomUUID() };
  if (!state.boxes[key]) state.boxes[key]=[];
  state.boxes[key].push(b);
  draw(); renderBoxesPanel(); persist();
});

document.addEventListener('keydown', (e)=>{
  if (e.key==='Delete' || e.key==='Backspace'){
    const key = state.images[state.index];
    const arr = state.boxes[key]||[];
    if (arr.length){ arr.pop(); draw(); renderBoxesPanel(); persist(); }
  }
});

function canvasCoords(e){
  const r = overlay.getBoundingClientRect();
  const scaleX = overlay.width / overlay.clientWidth;
  const scaleY = overlay.height / overlay.clientHeight;
  return { x:(e.clientX - r.left)*scaleX, y:(e.clientY - r.top)*scaleY };
}

function hitTest(x,y){
  const key = state.images[state.index];
  const arr = (state.boxes[key]||[]).slice().reverse();
  for (const b of arr){
    const handles = handleRects(b);
    for (const h of handles){
      if (x>=h.x && x<=h.x+h.w && y>=h.y && y<=h.y+h.h) return { id:b.id, handle:h.name };
    }
    if (x>=b.x && x<=b.x+b.w && y>=b.y && y<=b.y+b.h) return { id:b.id };
  }
  return null;
}

function handleRects(b){
  const s=6; const x2=b.x+b.w, y2=b.y+b.h; const x=b.x, y=b.y;
  return [
    {name:'nw', x:x-s, y:y-s, w:s, h:s},
    {name:'ne', x:x2, y:y-s, w:s, h:s},
    {name:'sw', x:x-s, y:y2, w:s, h:s},
    {name:'se', x:x2, y:y2, w:s, h:s},
    {name:'n', x:x+b.w/2, y:y-s, w:s, h:s},
    {name:'s', x:x+b.w/2, y:y2, w:s, h:s},
    {name:'w', x:x-s, y:y+b.h/2, w:s, h:s},
    {name:'e', x:x2, y:y+b.h/2, w:s, h:s},
  ];
}

function draw(){
  ctx.clearRect(0,0,overlay.width, overlay.height);
  const key = state.images[state.index];
  if (!key) return;
  const arr = state.boxes[key]||[];
  for (const b of arr){
    ctx.save();
    ctx.strokeStyle = b.color; ctx.lineWidth=2; ctx.strokeRect(b.x,b.y,b.w,b.h);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(b.x,b.y-18, Math.max(40,b.w*0.4), 18);
    ctx.fillStyle = '#fff'; ctx.font='12px Segoe UI'; ctx.fillText(`${b.labelId}`, b.x+4, b.y-5);
    ctx.restore();
    for (const h of handleRects(b)){
      ctx.fillStyle="#fff"; ctx.fillRect(h.x,h.y,h.w,h.h);
      ctx.strokeStyle=b.color; ctx.strokeRect(h.x,h.y,h.w,h.h);
    }
  }
}

async function persist(){
  const key = state.images[state.index]; if (!key) return;
  const y = toYOLO(state.boxes[key], overlay.width, overlay.height);
  await api.writeAnnotation(key, y);
}

async function exportDataset(){
  if (!state.currentFolder){ info('Open a folder first'); return; }
  const train = Number(el('trainPct').value||CONFIG.defaultTrainPct)/100;
  const val = Number(el('valPct').value||CONFIG.defaultValPct)/100;
  const test = Number(el('testPct').value||CONFIG.defaultTestPct)/100;
  const out = await api.chooseOpenPath('folder'); if (!out) return;
  await api.exportDataset({ sourceFolder: state.currentFolder, outDir: out, split: {train,val,test}, seed: CONFIG.exportSeed });
  // Also save data.yaml using current labels
  const classes = state.labels.sort((a,b)=>a.id-b.id).map(l=>l.name);
  await api.saveDataYaml(out, classes);
  info('Export complete and data.yaml saved');
}

// Try to load data.yaml when opening a folder or image (search upwards)
async function tryLoadLabelNames(startPath){
  try{
    const names = await api.loadDataYaml(startPath);
    if (Array.isArray(names) && names.length){
      state.labels = names.map((n,idx)=>({ id: idx, name: n, color: randomColor() }));
      state.nextLabelId = names.length;
      renderLabels();
    }
  }catch{}
}

// Initialize defaults from .env
window.addEventListener('DOMContentLoaded', async () => {
  try {
    const cfg = await api.getConfig();
    if (cfg) CONFIG = { ...CONFIG, ...cfg };
  } catch {}
  document.getElementById('trainPct').value = String(CONFIG.defaultTrainPct);
  document.getElementById('valPct').value = String(CONFIG.defaultValPct);
  document.getElementById('testPct').value = String(CONFIG.defaultTestPct);
});

})();
