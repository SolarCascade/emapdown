import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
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
    if (!fs.existsSync(tilesDir)) return index;
    const entries = await fsp.readdir(tilesDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const parsed = path.parse(entry.name);
      const parts = parsed.name.split('_');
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
  if (!fs.existsSync(zoomDir)) return index;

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

async function ensureDir(dirPath) {
  await fsp.mkdir(dirPath, { recursive: true });
}

async function writeSyntheticTile(filePath, color) {
  await ensureDir(path.dirname(filePath));
  await sharp({
    create: {
      width: TILE_SIZE,
      height: TILE_SIZE,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toFile(filePath);
}

function getTilePath(rootDir, template, zoom, x, y) {
  if (template === 'zxy') return path.join(rootDir, `${zoom}`, `${x}`, `${y}.png`);
  if (template === 'zyx') return path.join(rootDir, `${zoom}`, `${y}`, `${x}.png`);
  return path.join(rootDir, `${zoom}_${x}_${y}.png`);
}

function getTileColor(x, y) {
  return {
    r: (x * 67) % 256,
    g: (y * 97) % 256,
    b: ((x + y) * 43) % 256,
  };
}

async function stitchLikeApp({ tilesDir, zoom, minX, minY, cols, rows, template, outputFile }) {
  const expectedMaxX = minX + cols - 1;
  const expectedMaxY = minY + rows - 1;
  const tileIndex = await collectExpectedTiles(tilesDir, zoom, template, minX, minY, expectedMaxX, expectedMaxY);
  if (tileIndex.size === 0) throw new Error('No tiles matched');

  let actualMinX = Infinity;
  let actualMaxX = -Infinity;
  let actualMinY = Infinity;
  let actualMaxY = -Infinity;

  for (const key of tileIndex.keys()) {
    const [xStr, yStr] = key.split('/');
    const x = parseTileNumber(xStr);
    const y = parseTileNumber(yStr);
    if (x === null || y === null) continue;
    actualMinX = Math.min(actualMinX, x);
    actualMaxX = Math.max(actualMaxX, x);
    actualMinY = Math.min(actualMinY, y);
    actualMaxY = Math.max(actualMaxY, y);
  }

  const finalMinX = Math.max(minX, actualMinX);
  const finalMaxX = Math.min(expectedMaxX, actualMaxX);
  const finalMinY = Math.max(minY, actualMinY);
  const finalMaxY = Math.min(expectedMaxY, actualMaxY);

  const finalCols = finalMaxX - finalMinX + 1;
  const finalRows = finalMaxY - finalMinY + 1;
  const width = finalCols * TILE_SIZE;
  const height = finalRows * TILE_SIZE;

  const composites = [];
  for (let y = finalMinY; y <= finalMaxY; y++) {
    for (let x = finalMinX; x <= finalMaxX; x++) {
      const fullPath = tileIndex.get(`${x}/${y}`);
      if (!fullPath) continue;
      composites.push({
        input: fullPath,
        top: (y - finalMinY) * TILE_SIZE,
        left: (x - finalMinX) * TILE_SIZE,
      });
    }
  }

  await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite(composites)
    .png()
    .toFile(outputFile);

  return {
    outputFile,
    topLeftSource: tileIndex.get(`${finalMinX}/${finalMinY}`),
    finalMinX,
    finalMinY,
    finalCols,
    finalRows,
  };
}

async function extractRawRegion(filePath, width = TILE_SIZE, height = TILE_SIZE) {
  return sharp(filePath)
    .removeAlpha()
    .extract({ left: 0, top: 0, width, height })
    .raw()
    .toBuffer();
}

async function assertTopLeftMatches(result, label) {
  const [source, merged] = await Promise.all([
    sharp(result.topLeftSource).removeAlpha().raw().toBuffer(),
    extractRawRegion(result.outputFile),
  ]);

  if (!source.equals(merged)) {
    throw new Error(`${label}: top-left source tile does not match stitched top-left crop`);
  }
}

async function assertNoTopWhitespace(result, label, expectedRows) {
  const meta = await sharp(result.outputFile).metadata();
  if (meta.height !== expectedRows * TILE_SIZE) {
    throw new Error(`${label}: expected height ${expectedRows * TILE_SIZE}, got ${meta.height}`);
  }
}

async function runCase(tmpRoot, { name, template, zoom, minX, minY, cols, rows, missingTopRows = 0 }) {
  const tilesDir = path.join(tmpRoot, name, 'tiles');
  const outputFile = path.join(tmpRoot, name, 'stitched.png');
  const expectedMaxX = minX + cols - 1;
  const expectedMaxY = minY + rows - 1;

  for (let y = minY + missingTopRows; y <= expectedMaxY; y++) {
    for (let x = minX; x <= expectedMaxX; x++) {
      const tilePath = getTilePath(tilesDir, template, zoom, x, y);
      await writeSyntheticTile(tilePath, getTileColor(x, y));
    }
  }

  const result = await stitchLikeApp({
    tilesDir,
    zoom,
    minX,
    minY,
    cols,
    rows,
    template,
    outputFile,
  });

  await assertTopLeftMatches(result, name);
  await assertNoTopWhitespace(result, name, rows - missingTopRows);

  return {
    name,
    outputFile,
    topLeftSource: result.topLeftSource,
    finalMinX: result.finalMinX,
    finalMinY: result.finalMinY,
    finalCols: result.finalCols,
    finalRows: result.finalRows,
  };
}

async function main() {
  const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'emapdown-stitch-test-'));
  const cases = [
    { name: 'zxy-basic', template: 'zxy', zoom: 18, minX: 100, minY: 200, cols: 3, rows: 2 },
    { name: 'zyx-basic', template: 'zyx', zoom: 18, minX: 300, minY: 400, cols: 2, rows: 3 },
    { name: 'flat-basic', template: 'flat', zoom: 18, minX: 500, minY: 600, cols: 2, rows: 2 },
    { name: 'zxy-missing-top', template: 'zxy', zoom: 18, minX: 700, minY: 800, cols: 4, rows: 3, missingTopRows: 1 },
    { name: 'zxy-large-grid', template: 'zxy', zoom: 18, minX: 900, minY: 1000, cols: 17, rows: 18 },
  ];

  const results = [];
  for (const testCase of cases) {
    results.push(await runCase(tmpRoot, testCase));
  }

  console.log('Stitch logic tests passed.');
  console.log(`Artifacts root: ${tmpRoot}`);
  for (const result of results) {
    console.log(JSON.stringify(result));
  }
}

main().catch((error) => {
  console.error('Stitch logic tests failed:', error);
  process.exitCode = 1;
});
