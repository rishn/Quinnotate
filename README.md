
# Quinnotate

Quinnotate is an offline image annotator for YOLO-style datasets. Load images, draw/edit boxes, assign labels, and export a split dataset (train/valid/test) with `data.yaml`.
<div align="center">
<img src="Quinnotate.png" alt="Quinnotate" width="200" height="200" />

<p>
  <img alt="Electron" src="https://img.shields.io/badge/Electron-47848F?logo=electron&logoColor=white" />
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white" />
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black" />
  <img alt="YAML" src="https://img.shields.io/badge/YAML-CB171E?logo=yaml&logoColor=white" />
</p>
</div>

---

## Features
- Open single image or entire folder.
- Draw, move, resize, delete bounding boxes (drag + handles).
- Label manager: add classes, assign/change numeric IDs per box.
- Load existing YOLO txt from sibling `labels/` directory.
- Ascend parents to auto-detect `data.yaml` & preload class names.
- Export deterministic train/val/test splits (seeded) + auto-generate `data.yaml`.
- Fully offline (no network dependency).

## Quickstart
```powershell
npm install
npm start
```

## Build (Portable EXE + ZIP)
```powershell
# Run elevated or enable Developer Mode (for symlink extraction)
npm run dist
# Outputs in .\dist :
# - Quinnotate-<version>-win-<arch>.portable.exe
# - Quinnotate-<version>-win-<arch>.zip
```

## Usage
1. Open Folder (preferred) or Open Image.
   - Folder: choose an `images` directory; YOLO txt read from sibling `../labels`.
   - Single Image: quick one-off annotation.
2. Auto Classes: if `data.yaml` found above, classes appear automatically.
3. Add Labels: type class name, click Add Label (IDs auto-increment).
4. Annotate:
   - Drag to draw a box.
   - Drag inside a box to move.
   - Use corner/edge handles to resize.
   - Change class ID via Boxes panel numeric input.
   - Delete last box: Delete / Backspace.
5. Edit Existing: open original `images` folder; boxes load from `labels/*.txt`.
6. Export Dataset:
   - Set Train / Val / Test percentages (e.g. 80 / 10 / 10).
   - Click Export Dataset and pick output folder.
   - Quinnotate copies images, writes labels, generates `data.yaml`.
7. Train: point training script at export root using generated `data.yaml`.
8. Iterate: reopen folder, adjust boxes, re-export.

## YOLO Format
Each line: `class_id x_center y_center width height` (normalized to [0,1]).

## Dataset Structure
```
export_root/
  data.yaml
  train/
    images/ ...
    labels/ ...
  valid/
    images/ ...
    labels/ ...
  test/
    images/ ...
    labels/ ...
```

## Configuration (.env)
Create or modify `.env` (root or beside packaged exe):
```
DEFAULT_TRAIN_PCT=80
DEFAULT_VAL_PCT=10
DEFAULT_TEST_PCT=10
EXPORT_SEED=1234
IMAGE_EXTENSIONS=png,jpg,jpeg,bmp,gif,webp
ALLOW_LABEL_AUTODETECT=true
ELECTRON_ENABLE_LOGGING=true
ELECTRON_DEBUG_NOTIFICATIONS=true
OPEN_DEVTOOLS=false
```

## Notes
- Box edits persist immediately to YOLO txt.
- Missing label files during export are created empty.
- Shuffle order is reproducible via `EXPORT_SEED`.