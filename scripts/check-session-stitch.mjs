import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const TILE_SIZE = 256;

function parseTileNumber(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

async function collectExpectedTiles(tilesDir, zoom, template, minX, minY, maxX, maxY) {
  const index = new Map();

  if (template === 'flat') {
    const entries = await fsp.readdir(tilesDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const parts = path.parse(entry.name).name.split('_');
      if (parts.length !== 3) continue;
      const fileZoom = parseTileNumber(parts[0]);
      const x = parseTileNumber(parts[1]);
      const y = parseTileNumber(parts[2]);
      if (fileZoom !== zoom || x === null || y === null) continue;
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      index.set(`${x}/${y}`, path.join(tilesDir, entry.name));
    }
    return index;
  }

  const zoomDir = path.join(tilesDir, `${zoom}`);
  const firstLevel = await fsp.readdir(zoomDir, { withFileTypes: true });
  for (const dirEntry of firstLevel) {
    if (!dirEntry.isDirectory()) continue;
    const firstValue = parseTileNumber(dirEntry.name);
    if (firstValue === null) continue;

    const firstPath = path.join(zoomDir, dirEntry.name);
    const secondLevel = await fsp.readdir(firstPath, { withFileTypes: true });
    for (const fileEntry of secondLevel) {
      if (!fileEntry.isFile()) continue;
      const secondValue = parseTileNumber(path.parse(fileEntry.name).name);
      if (secondValue === null) continue;

      const x = template === 'zyx' ? secondValue : firstValue;
      const y = template === 'zyx' ? firstValue : secondValue;
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      index.set(`${x}/${y}`, path.join(firstPath, fileEntry.name));
    }
  }

  return index;
}

async function detectTemplate(providerDir) {
  const entries = await fsp.readdir(providerDir, { withFileTypes: true });
  const hasZoomDir = entries.some((entry) => entry.isDirectory());
  if (!hasZoomDir) return 'flat';

  const zoomDir = entries.find((entry) => entry.isDirectory());
  const sampleZoomPath = path.join(providerDir, zoomDir.name);
  const secondLevel = await fsp.readdir(sampleZoomPath, { withFileTypes: true });
  const sampleDir = secondLevel.find((entry) => entry.isDirectory());
  if (!sampleDir) return 'flat';

  const sampleDirPath = path.join(sampleZoomPath, sampleDir.name);
  const files = await fsp.readdir(sampleDirPath, { withFileTypes: true });
  const file = files.find((entry) => entry.isFile());
  if (!file) return 'flat';

  const firstValue = parseTileNumber(sampleDir.name);
  const secondValue = parseTileNumber(path.parse(file.name).name);
  if (firstValue === null || secondValue === null) return 'flat';

  return 'zxy';
}

function buildBBox(tileIndex) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const rowCounts = new Map();
  const colCounts = new Map();

  for (const key of tileIndex.keys()) {
    const [xStr, yStr] = key.split('/');
    const x = parseTileNumber(xStr);
    const y = parseTileNumber(yStr);
    if (x === null || y === null) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    rowCounts.set(y, (rowCounts.get(y) || 0) + 1);
    colCounts.set(x, (colCounts.get(x) || 0) + 1);
  }

  return { minX, maxX, minY, maxY, rowCounts, colCounts };
}

async function getRawRgb(filePath) {
  return sharp(filePath).removeAlpha().raw().toBuffer();
}

async function findFirstNonWhiteRow(imagePath) {
  const { data, info } = await sharp(imagePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const channels = info.channels;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const idx = (y * info.width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (!(r === 255 && g === 255 && b === 255)) {
        return y;
      }
    }
  }
  return -1;
}

async function main() {
  const sessionDir = process.argv[2];
  if (!sessionDir) {
    console.error('Usage: node scripts/check-session-stitch.mjs <sessionDir>');
    process.exit(1);
  }

  const tilesRoot = path.join(sessionDir, 'tiles');
  const providers = await fsp.readdir(tilesRoot, { withFileTypes: true });
  const providerEntry = providers.find((entry) => entry.isDirectory());
  if (!providerEntry) {
    throw new Error('No provider directory found');
  }

  const providerDir = path.join(tilesRoot, providerEntry.name);
  const template = await detectTemplate(providerDir);
  const zoomEntries = await fsp.readdir(providerDir, { withFileTypes: true });
  const zoomDirEntry = zoomEntries.find((entry) => entry.isDirectory());
  if (!zoomDirEntry) {
    throw new Error('No zoom directory found');
  }
  const zoom = parseTileNumber(zoomDirEntry.name);
  if (zoom === null) throw new Error('Invalid zoom directory');

  const tileIndex = await collectExpectedTiles(providerDir, zoom, template, 0, 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
  const bbox = buildBBox(tileIndex);

  const mergedCandidates = (await fsp.readdir(sessionDir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && /^emapdown_merged_.*\.(tif|png|jpg|jpeg|webp)$/i.test(entry.name))
    .map((entry) => path.join(sessionDir, entry.name));
  if (mergedCandidates.length === 0) {
    throw new Error('No merged output file found');
  }

  const mergedPath = mergedCandidates.sort()[mergedCandidates.length - 1];
  const topLeftKey = `${bbox.minX}/${bbox.minY}`;
  const topLeftSource = tileIndex.get(topLeftKey);
  const mergedCropPath = path.join(sessionDir, `${path.basename(mergedPath, path.extname(mergedPath))}__session_check_top_left.png`);

  await sharp(mergedPath)
    .extract({ left: 0, top: 0, width: TILE_SIZE, height: TILE_SIZE })
    .png()
    .toFile(mergedCropPath);

  let topLeftEqual = false;
  if (topLeftSource) {
    const [source, merged] = await Promise.all([
      getRawRgb(topLeftSource),
      getRawRgb(mergedCropPath),
    ]);
    topLeftEqual = source.equals(merged);
  }

  const firstNonWhiteRow = await findFirstNonWhiteRow(mergedPath);
  const mergedMeta = await sharp(mergedPath).metadata();

  console.log(JSON.stringify({
    sessionDir,
    provider: providerEntry.name,
    template,
    zoom,
    tileCount: tileIndex.size,
    bbox: {
      minX: bbox.minX,
      maxX: bbox.maxX,
      minY: bbox.minY,
      maxY: bbox.maxY,
      rows: bbox.maxY - bbox.minY + 1,
      cols: bbox.maxX - bbox.minX + 1,
    },
    mergedPath,
    mergedSize: {
      width: mergedMeta.width,
      height: mergedMeta.height,
    },
    topLeftKey,
    topLeftSource,
    mergedCropPath,
    topLeftEqual,
    firstNonWhiteRow,
    expectedTopOffsetRows: firstNonWhiteRow >= 0 ? firstNonWhiteRow / TILE_SIZE : -1,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
