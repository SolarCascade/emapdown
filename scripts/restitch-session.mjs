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

async function detectProviderAndTemplate(sessionDir) {
  const tilesRoot = path.join(sessionDir, 'tiles');
  const providerEntries = await fsp.readdir(tilesRoot, { withFileTypes: true });
  const providerEntry = providerEntries.find((entry) => entry.isDirectory());
  if (!providerEntry) throw new Error('No provider directory found in session');

  const providerDir = path.join(tilesRoot, providerEntry.name);
  const firstEntries = await fsp.readdir(providerDir, { withFileTypes: true });
  const zoomDirEntry = firstEntries.find((entry) => entry.isDirectory());

  if (!zoomDirEntry) {
    return { providerId: providerEntry.name, providerDir, template: 'flat', zoom: null };
  }

  const sampleZoomDir = path.join(providerDir, zoomDirEntry.name);
  const secondEntries = await fsp.readdir(sampleZoomDir, { withFileTypes: true });
  const dirEntry = secondEntries.find((entry) => entry.isDirectory());
  if (!dirEntry) {
    return { providerId: providerEntry.name, providerDir, template: 'flat', zoom: parseTileNumber(zoomDirEntry.name) };
  }

  return { providerId: providerEntry.name, providerDir, template: 'zxy', zoom: parseTileNumber(zoomDirEntry.name) };
}

function buildBBox(tileIndex) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const key of tileIndex.keys()) {
    const [xStr, yStr] = key.split('/');
    const x = parseTileNumber(xStr);
    const y = parseTileNumber(yStr);
    if (x === null || y === null) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }

  return { minX, maxX, minY, maxY };
}

async function findLatestMergedOutput(sessionDir) {
  const entries = await fsp.readdir(sessionDir, { withFileTypes: true });
  const candidates = entries
    .filter((entry) => entry.isFile() && /^emapdown_merged_.*\.(tif|png|jpg|jpeg|webp)$/i.test(entry.name))
    .map((entry) => path.join(sessionDir, entry.name));

  return candidates.sort().at(-1) || null;
}

async function main() {
  const sessionDir = process.argv[2];
  const outputFile = process.argv[3];

  if (!sessionDir || !outputFile) {
    console.error('Usage: node scripts/restitch-session.mjs <sessionDir> <outputFile>');
    process.exit(1);
  }

  const { providerId, providerDir, template, zoom } = await detectProviderAndTemplate(sessionDir);
  if (zoom === null) throw new Error('Could not determine zoom level');

  const tileIndex = await collectExpectedTiles(providerDir, zoom, template, 0, 0, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
  if (tileIndex.size === 0) throw new Error('No tiles found in session');

  const bbox = buildBBox(tileIndex);
  const finalCols = bbox.maxX - bbox.minX + 1;
  const finalRows = bbox.maxY - bbox.minY + 1;
  const width = finalCols * TILE_SIZE;
  const height = finalRows * TILE_SIZE;

  const composites = [];
  for (let y = bbox.minY; y <= bbox.maxY; y++) {
    for (let x = bbox.minX; x <= bbox.maxX; x++) {
      const fullPath = tileIndex.get(`${x}/${y}`);
      if (!fullPath) continue;
      composites.push({
        input: fullPath,
        left: (x - bbox.minX) * TILE_SIZE,
        top: (y - bbox.minY) * TILE_SIZE,
      });
    }
  }

  await fsp.mkdir(path.dirname(outputFile), { recursive: true });
  const format = path.extname(outputFile).toLowerCase();

  let pipeline = sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  }).composite(composites);

  if (format === '.tif' || format === '.tiff') {
    await pipeline.tiff({ compression: 'lzw', predictor: 'horizontal', bigtiff: true }).toFile(outputFile);
  } else if (format === '.jpg' || format === '.jpeg') {
    await pipeline.jpeg({ quality: 90 }).toFile(outputFile);
  } else if (format === '.webp') {
    await pipeline.webp({ quality: 90 }).toFile(outputFile);
  } else {
    await pipeline.png().toFile(outputFile);
  }

  const latestMerged = await findLatestMergedOutput(sessionDir);
  const latestMeta = latestMerged ? await sharp(latestMerged).metadata() : null;
  const newMeta = await sharp(outputFile).metadata();

  console.log(JSON.stringify({
    sessionDir,
    providerId,
    template,
    zoom,
    tileCount: tileIndex.size,
    bbox: {
      minX: bbox.minX,
      maxX: bbox.maxX,
      minY: bbox.minY,
      maxY: bbox.maxY,
      cols: finalCols,
      rows: finalRows,
    },
    latestMerged,
    latestMergedSize: latestMeta ? { width: latestMeta.width, height: latestMeta.height } : null,
    outputFile,
    outputSize: { width: newMeta.width, height: newMeta.height },
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
