// Load .env before importing Electron so env flags apply to Electron
const dotenv = require('dotenv');
dotenv.config();

// Allow enabling Electron logging via .env without setting console env
function envTrue(v){ return ['1','true','yes','on'].includes(String(v||'').trim().toLowerCase()); }
if (envTrue(process.env.ELECTRON_ENABLE_LOGGING)) process.env.ELECTRON_ENABLE_LOGGING = '1';
if (envTrue(process.env.ELECTRON_DEBUG_NOTIFICATIONS)) process.env.ELECTRON_DEBUG_NOTIFICATIONS = '1';

const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const fssync = require('node:fs');
const yaml = require('yaml');

let mainWindow;
let allowedExtensions = new Set(
  (process.env.IMAGE_EXTENSIONS || 'png,jpg,jpeg,bmp,gif,webp')
    .split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)
);

function createWindow() {
  try {
    mainWindow = new BrowserWindow({
      width: 1300,
      height: 900,
      icon: path.join(__dirname, 'renderer', 'assets', 'quinnotate.png'),
      webPreferences: {
        contextIsolation: true,
        preload: path.join(__dirname, 'preload.js')
      }
    });
    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
    // Auto-open DevTools only if explicitly requested via .env
    if (envTrue(process.env.OPEN_DEVTOOLS)) {
      mainWindow.webContents.openDevTools();
    }
  } catch (err) {
    console.error('Failed to create window', err);
  }
}

app.whenReady().then(() => {
  createWindow();
  console.log('[App] Ready');

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

function isImage(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  return allowedExtensions.has(ext);
}

async function listImages(folder) {
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const files = entries.filter(e => e.isFile() && isImage(e.name)).map(e => path.join(folder, e.name));
  files.sort((a,b) => a.localeCompare(b, undefined, { numeric: true }));
  return files;
}

function labelPathForImage(imgPath) {
  const dir = path.dirname(imgPath);
  const labelsDir = path.join(dir, '..', 'labels');
  const extLess = path.basename(imgPath).replace(/\.[^.]+$/, '');
  return path.join(labelsDir, `${extLess}.txt`);
}

ipcMain.handle('choose-open-path', async (evt, mode) => {
  try {
    console.log('[IPC] choose-open-path', mode);
    const props = mode === 'folder' ? ['openDirectory'] : ['openFile'];
    const filters = mode === 'image' ? [{ name: 'Images', extensions: Array.from(allowedExtensions) }] : [];
    // Try with window first
    let result = await dialog.showOpenDialog(mainWindow || undefined, { properties: props, filters });
    // Fallback without window if needed
    if (!result || (result.canceled && (!result.filePaths || !result.filePaths.length))) {
      result = await dialog.showOpenDialog({ properties: props, filters });
    }
    console.log('[IPC] choose-open-path result', result);
    if (!result || result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  } catch (e) {
    console.error('[IPC] choose-open-path error', e);
    return null;
  }
});

ipcMain.handle('list-images-in', async (evt, folderOrImage) => {
  const stat = await fs.stat(folderOrImage);
  if (stat.isDirectory()) return await listImages(folderOrImage);
  if (stat.isFile() && isImage(folderOrImage)) return [folderOrImage];
  return [];
});

ipcMain.handle('read-annotation', async (evt, imgPath) => {
  // YOLO txt alongside labels folder
  try {
    const yoloPath = labelPathForImage(imgPath);
    const txt = await fs.readFile(yoloPath, 'utf-8');
    return txt;
  } catch {
    return '';
  }
});

ipcMain.handle('write-annotation', async (evt, imgPath, content) => {
  const yoloPath = labelPathForImage(imgPath);
  await fs.mkdir(path.dirname(yoloPath), { recursive: true });
  await fs.writeFile(yoloPath, content ?? '', 'utf-8');
  return true;
});

ipcMain.handle('get-config', async () => {
  // In packaged builds, also try loading .env from app path (does not override existing values)
  try { require('dotenv').config({ path: path.join(app.getAppPath(), '.env') }); } catch {}
  allowedExtensions = new Set(
    (process.env.IMAGE_EXTENSIONS || 'png,jpg,jpeg,bmp,gif,webp')
      .split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)
  );
  return {
    defaultTrainPct: Number(process.env.DEFAULT_TRAIN_PCT || 80),
    defaultValPct: Number(process.env.DEFAULT_VAL_PCT || 10),
    defaultTestPct: Number(process.env.DEFAULT_TEST_PCT || 10),
    exportSeed: Number(process.env.EXPORT_SEED || 1234),
    imageExtensions: Array.from(allowedExtensions),
    allowLabelAutodetect: String(process.env.ALLOW_LABEL_AUTODETECT || 'true').toLowerCase() !== 'false'
  };
});

ipcMain.handle('save-data-yaml', async (evt, outDir, classes) => {
  await fs.mkdir(outDir, { recursive: true });
  const data = {
    path: outDir.replace(/\\/g, '/'),
    train: 'train/images',
    val: 'valid/images',
    test: 'test/images',
    names: classes
  };
  await fs.writeFile(path.join(outDir, 'data.yaml'), yaml.stringify(data), 'utf-8');
  return true;
});

ipcMain.handle('export-dataset', async (evt, args) => {
  // args: { sourceFolder, outDir, split: {train, val, test}, seed }
  const { sourceFolder, outDir, split, seed } = args;
  await fs.mkdir(outDir, { recursive: true });

  const all = await listImages(sourceFolder);
  // shuffle
  const rng = mulberry32(seed || 12345);
  const arr = [...all];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const n = arr.length;
  const nTrain = Math.floor((split.train ?? 0.8) * n);
  const nVal = Math.floor((split.val ?? 0.1) * n);
  const train = arr.slice(0, nTrain);
  const val = arr.slice(nTrain, nTrain + nVal);
  const test = arr.slice(nTrain + nVal);

  const plan = [
    { name: 'train', items: train },
    { name: 'valid', items: val },
    { name: 'test', items: test }
  ];

  for (const p of plan) {
    const imgDir = path.join(outDir, p.name, 'images');
    const lblDir = path.join(outDir, p.name, 'labels');
    await fs.mkdir(imgDir, { recursive: true });
    await fs.mkdir(lblDir, { recursive: true });

    for (const img of p.items) {
      const dstImg = path.join(imgDir, path.basename(img));
      await fs.copyFile(img, dstImg);

      const srcLbl = labelPathForImage(img);
      const base = path.basename(img).replace(/\.[^.]+$/, '');
      const dstLbl = path.join(lblDir, `${base}.txt`);
      if (fssync.existsSync(srcLbl)) {
        await fs.copyFile(srcLbl, dstLbl);
      } else {
        await fs.writeFile(dstLbl, '', 'utf-8');
      }
    }
  }

  return true;
});

ipcMain.handle('load-data-yaml', async (evt, startPath) => {
  // Search up to three levels up from startPath for data.yaml
  try{
    let p = startPath;
    const stat = await fs.stat(p).catch(()=>null);
    if (stat && stat.isFile()) p = path.dirname(p);
    for (let i=0;i<4;i++){
      const candidate = path.join(p, 'data.yaml');
      if (fssync.existsSync(candidate)){
        const txt = await fs.readFile(candidate, 'utf-8');
        const obj = yaml.parse(txt);
        if (obj && Array.isArray(obj.names)) return obj.names;
      }
      const parent = path.dirname(p);
      if (parent === p) break; // reached root
      p = parent;
    }
  }catch{}
  return null;
});

function mulberry32(a) {
  return function() {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
}
