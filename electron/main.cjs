const isBenignPipeError = (error) => {
  const message = String(error?.message || '').toLowerCase();
  return error?.code === 'EPIPE' || message.includes('epipe') || message.includes('broken pipe');
};

const safeConsoleWrite = (method, original) => (...args) => {
  try {
    return original(...args);
  } catch (error) {
    if (isBenignPipeError(error)) {
      return undefined;
    }
    throw error;
  }
};

process.stdout?.on?.('error', (error) => {
  if (!isBenignPipeError(error)) throw error;
});

process.stderr?.on?.('error', (error) => {
  if (!isBenignPipeError(error)) throw error;
});

console.log = safeConsoleWrite('log', console.log.bind(console));
console.warn = safeConsoleWrite('warn', console.warn.bind(console));
console.error = safeConsoleWrite('error', console.error.bind(console));
console.log('[Electron] Main process starting...');
const { app, BrowserWindow, ipcMain, dialog, shell, net, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

// Global Sharp Tuning for Large Geodata
const sharp = require('sharp');
sharp.cache(false); // Disable cache to save memory during mass processing
sharp.concurrency(1); // Reduce thread count to lower peak memory during large stitches

const DEBUG_ARTIFACT_PIXEL_THRESHOLD = 200_000_000;
const TILED_OUTPUT_PIXEL_THRESHOLD = 150_000_000;
const LOCAL_ONLY_MODE = true;
const DEFAULT_BACKEND_BASE_URL = '';
const RUNTIME_CONFIG_NAME = 'runtime-config.json';

function tryReadRuntimeConfig(configPath) {
  try {
    if (!configPath || !fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    console.warn(`[Electron] Failed to read runtime config from ${configPath}: ${error.message}`);
    return null;
  }
}

function loadRuntimeConfig() {
  const candidates = [
    path.join(process.cwd(), RUNTIME_CONFIG_NAME),
    path.join(__dirname, RUNTIME_CONFIG_NAME),
    path.join(path.dirname(process.execPath), RUNTIME_CONFIG_NAME),
    path.join(process.resourcesPath || '', RUNTIME_CONFIG_NAME)
  ];

  for (const candidate of candidates) {
    const config = tryReadRuntimeConfig(candidate);
    if (config) {
      console.log(`[Electron] Loaded runtime config from ${candidate}`);
      return config;
    }
  }

  return {};
}

const runtimeConfig = loadRuntimeConfig();
const BACKEND_BASE_URL = LOCAL_ONLY_MODE
  ? ''
  : String(
      process.env.EMAPDOWN_SERVER_URL ||
      (!app.isPackaged ? DEFAULT_BACKEND_BASE_URL : runtimeConfig.serverUrl) ||
      DEFAULT_BACKEND_BASE_URL
    ).replace(/\/+$/, '');
const WINDOW_ICON_PATH = path.join(__dirname, 'icons', 'icon.png');
let tray = null;
const isDev = !app.isPackaged;

app.setName('EMAPDOWN');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.evospatial.emapdown');
}

const ensuredDirs = new Map();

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

async function ensureDirCached(dirPath) {
  let pending = ensuredDirs.get(dirPath);
  if (!pending) {
    pending = fsp.mkdir(dirPath, { recursive: true });
    ensuredDirs.set(dirPath, pending);
  }
  await pending;
}

function revealWindow(window) {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function createTray(window) {
  if (tray || !fs.existsSync(WINDOW_ICON_PATH)) return;

  const trayIcon = nativeImage.createFromPath(WINDOW_ICON_PATH).resize({ width: 18, height: 18 });
  if (trayIcon.isEmpty()) return;

  const buildMenu = () => Menu.buildFromTemplate([
    {
      label: '打开 EMAPDOWN',
      click: () => revealWindow(window)
    },
    {
      label: window.isVisible() ? '隐藏窗口' : '显示窗口',
      click: () => {
        if (window.isVisible()) {
          window.hide();
        } else {
          revealWindow(window);
        }
      }
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        tray?.destroy();
        tray = null;
        app.quit();
      }
    }
  ]);

  tray = new Tray(trayIcon);
  tray.setToolTip('EMAPDOWN');
  tray.setContextMenu(buildMenu());
  tray.on('click', () => {
    if (window.isVisible()) {
      window.hide();
    } else {
      revealWindow(window);
    }
    tray?.setContextMenu(buildMenu());
  });

  window.on('show', () => tray?.setContextMenu(buildMenu()));
  window.on('hide', () => tray?.setContextMenu(buildMenu()));
}

function resolveBackendUrl(url) {
  if (typeof url !== 'string') return url;
  if (LOCAL_ONLY_MODE || !BACKEND_BASE_URL) return url;
  return url.startsWith('/') ? `${BACKEND_BASE_URL}${url}` : url;
}

ipcMain.handle('get-runtime-info', () => ({
  productName: app.getName(),
  version: app.getVersion(),
  serverUrl: '',
  localMode: LOCAL_ONLY_MODE,
  platform: process.platform,
  isElectron: true
}));

async function stitchTilesNativePrecise(event, params) {
  const {
    tilesDir: rawTilesDir,
    zoom,
    minX,
    minY,
    cols,
    rows,
    outputFile: rawOutputFile,
    format,
    template
  } = params;

  const tilesDir = path.resolve(rawTilesDir);
  const outputFile = path.resolve(rawOutputFile);

  console.log(`[Stitcher] Target Tiles Directory: ${tilesDir}`);
  console.log(`[Stitcher] Expected Range: X(${minX} to ${minX + cols - 1}), Y(${minY} to ${minY + rows - 1})`);

  try {
    const expectedMaxX = minX + cols - 1;
    const expectedMaxY = minY + rows - 1;
    const tileIndex = await collectExpectedTiles(tilesDir, zoom, template, minX, minY, expectedMaxX, expectedMaxY);

    if (tileIndex.size === 0) {
      throw new Error(`No tiles matched the current task range under ${tilesDir}`);
    }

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

    let finalMinX = Math.max(minX, actualMinX);
    let finalMaxX = Math.min(expectedMaxX, actualMaxX);
    let finalMinY = Math.max(minY, actualMinY);
    let finalMaxY = Math.min(expectedMaxY, actualMaxY);

    console.log(`[Stitcher] Matched Tile BBox: X(${actualMinX} to ${actualMaxX}), Y(${actualMinY} to ${actualMaxY})`);

    if (finalMinX > finalMaxX || finalMinY > finalMaxY) {
      throw new Error('Matched tiles do not form a valid stitching area');
    }

    const finalCols = finalMaxX - finalMinX + 1;
    const finalRows = finalMaxY - finalMinY + 1;
    const tileSize = 256;
    const width = finalCols * tileSize;
    const height = finalRows * tileSize;
    const totalPixels = width * height;
    const skipDebugArtifacts = totalPixels > DEBUG_ARTIFACT_PIXEL_THRESHOLD;
    const useTiledOutputMode = format === 'tif' && totalPixels > TILED_OUTPUT_PIXEL_THRESHOLD;
    const topLeftKey = `${finalMinX}/${finalMinY}`;
    const topLeftSourcePath = tileIndex.get(topLeftKey) || null;
    const outputDir = path.dirname(outputFile);
    const outputBaseName = path.basename(outputFile, path.extname(outputFile));

    console.log(`[Stitcher] Effective Range: X(${finalMinX} to ${finalMaxX}), Y(${finalMinY} to ${finalMaxY}), matched tiles: ${tileIndex.size}`);
    console.log(`[Stitcher] Top-left tile key: ${topLeftKey}, source: ${topLeftSourcePath || 'missing'}`);
    console.log(`[Stitcher] Final Canvas Size: ${width}x${height}`);
    if (skipDebugArtifacts) {
      console.log(`[Stitcher] Debug artifacts disabled for large output (${totalPixels.toLocaleString()} pixels).`);
    }
    if (useTiledOutputMode) {
      console.log(`[Stitcher] Switching to tiled BigTIFF output mode (${totalPixels.toLocaleString()} pixels).`);
    }

    if (format !== 'tif' && (width > 65535 || height > 65535)) {
      throw new Error(`Non-TIFF output exceeds the safe image limit: ${width}x${height}`);
    }

    const channels = format === 'png' ? 4 : 3;
    const background = format === 'png'
      ? { r: 0, g: 0, b: 0, alpha: 0 }
      : { r: 255, g: 255, b: 255 };
    const memBytes = width * height * channels;
    const memGB = (memBytes / (1024 * 1024 * 1024)).toFixed(2);
    console.log(`[Stitcher] Projected memory usage: ${memGB} GB. Attempting allocation...`);

    if (memBytes > 8 * 1024 * 1024 * 1024) {
      console.warn('[Stitcher] WARNING: Memory usage > 8GB. This may fail on many systems.');
    }

    let base = sharp({
      create: { width, height, channels, background },
      limitInputPixels: false
    });

    const composites = [];
    let foundCount = 0;
    let missingCount = 0;
    const totalExpected = finalCols * finalRows;

    for (let y = finalMinY; y <= finalMaxY; y++) {
      for (let x = finalMinX; x <= finalMaxX; x++) {
        const fullPath = tileIndex.get(`${x}/${y}`);
        if (fullPath) {
          composites.push({
            input: fullPath,
            top: (y - finalMinY) * tileSize,
            left: (x - finalMinX) * tileSize
          });
          foundCount++;
        } else {
          missingCount++;
        }

        const processed = (y - finalMinY) * finalCols + (x - finalMinX) + 1;
        if (processed % 500 === 0 || processed === totalExpected) {
          const scanPercent = Math.min(45, Math.floor((processed / totalExpected) * 45));
          event.sender.send('stitch-progress', { percent: scanPercent, status: 'scanning' });
        }
      }
    }

    console.log(`[Stitcher] Found ${foundCount} tiles, Missing ${missingCount} tiles. Total expected: ${totalExpected}`);
    event.sender.send('stitch-progress', { percent: 50, status: 'scanned' });

    if (foundCount === 0) {
      throw new Error(`No usable tiles were found under ${tilesDir}`);
    }

    const debugArtifacts = {};
    if (!skipDebugArtifacts && topLeftSourcePath) {
      const debugSourcePath = path.join(outputDir, `${outputBaseName}__debug_top_left_source${path.extname(topLeftSourcePath)}`);
      await fsp.copyFile(topLeftSourcePath, debugSourcePath);
      debugArtifacts.topLeftSource = debugSourcePath;
    }

    // Sharp does not accumulate successive composite() calls the way we need here.
    // Passing the full list once ensures earlier tile batches are not overwritten.
    const pipeline = base.composite(composites);
    const exportPipeline = format === 'png'
      ? pipeline
      : pipeline.removeAlpha().toColourspace('srgb');

    event.sender.send('stitch-progress', { percent: 85, status: useTiledOutputMode ? 'saving-tiled' : 'saving' });

    if (format === 'tif') {
      const tiffOptions = {
        compression: 'lzw',
        predictor: 'horizontal',
        bigtiff: true
      };

      if (useTiledOutputMode) {
        Object.assign(tiffOptions, {
          tile: true,
          tileWidth: 512,
          tileHeight: 512
        });
      }

      await exportPipeline
        .tiff(tiffOptions)
        .toFile(outputFile);
    } else {
      await exportPipeline
        .toFormat(format === 'jpg' ? 'jpeg' : format, { quality: 90 })
        .toFile(outputFile);
    }

    base = null;
    composites.length = 0;

    if (!skipDebugArtifacts) {
      const debugMergedTopLeft = path.join(outputDir, `${outputBaseName}__debug_top_left_merged.png`);
      try {
        await sharp(outputFile, { limitInputPixels: false })
          .extract({
            left: 0,
            top: 0,
            width: Math.min(tileSize, width),
            height: Math.min(tileSize, height)
          })
          .png()
          .toFile(debugMergedTopLeft);
        debugArtifacts.topLeftMerged = debugMergedTopLeft;
      } catch (debugErr) {
        console.warn('[Stitcher] Skipped merged debug crop:', debugErr.message);
      }
    }

    console.log(`[Stitcher] Successfully saved to ${outputFile}`);
    return {
      success: true,
      path: outputFile,
      actualMinX: finalMinX,
      actualMinY: finalMinY,
      actualCols: finalCols,
      actualRows: finalRows,
      topLeftKey,
      debugArtifacts
    };
  } catch (err) {
    console.error('[Stitcher] Native stitch failed:', err);
    return { success: false, error: err.message };
  }
}

// 5. Native High-Speed Downloader (bypasses browser connection limits)
ipcMain.handle('download-tile-native', async (event, url, options = {}) => {
  try {
    // Use global fetch for maximum Node.js stability
    const controller = new AbortController();
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 20000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const finalUrl = resolveBackendUrl(url);
    const response = await globalThis.fetch(finalUrl, {
      method: 'GET',
      signal: controller.signal,
      keepalive: true, // Use persistent connections for high speed
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': options.referer || 'https://www.google.com/',
        'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        ...options.headers
      }
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const buffer = await response.arrayBuffer();
    return { 
      success: true, 
      data: buffer, 
      contentType: response.headers.get('content-type')
    };
  } catch (err) {
    console.error(`[NativeDownloader] Error fetching ${url}:`, err);
    return { success: false, error: err.message };
  }
});

// 6. High-Speed Atomic Downloader (Download + Save in one Node process)
ipcMain.handle('download-and-save-tile', async (event, { url, filePath, options = {} }) => {
  try {
    const controller = new AbortController();
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 20000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const finalUrl = resolveBackendUrl(url);
    const response = await globalThis.fetch(finalUrl, {
      method: 'GET',
      signal: controller.signal,
      keepalive: true, // Added keepalive as per instruction
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': options.referer || 'https://www.google.com/',
        'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        ...options.headers
      }
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const buffer = await response.arrayBuffer();

    let resolvedPath = filePath;
    const contentType = response.headers.get('content-type') || '';
    const extMap = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/tiff': '.tif'
    };
    const detectedExt = extMap[contentType.split(';')[0].trim().toLowerCase()];
    if (detectedExt && path.extname(resolvedPath).toLowerCase() !== detectedExt) {
      resolvedPath = `${resolvedPath.slice(0, resolvedPath.length - path.extname(resolvedPath).length)}${detectedExt}`;
    }

    await ensureDirCached(path.dirname(resolvedPath));
    await fsp.writeFile(resolvedPath, Buffer.from(buffer));

    return { success: true, filePath: resolvedPath, contentType };
  } catch (err) {
    console.error(`[AtomicDownloader] Error downloading to ${filePath}:`, err);
    return { success: false, error: err.message };
  }
});

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1000,
    minHeight: 600,
    show: false,
    title: 'EMAPDOWN',
    icon: fs.existsSync(WINDOW_ICON_PATH) ? WINDOW_ICON_PATH : undefined,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#181b21',
      symbolColor: '#94a3b8',
      height: 40
    },
    backgroundColor: '#0f1115',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false, // Bypass security filters for high-speed local throughput
      allowRunningInsecureContent: true
    },
  });

  // Handle window states
  ipcMain.on('window-minimize', () => mainWindow.minimize());
  ipcMain.on('window-maximize', () => {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });
  ipcMain.on('window-close', () => mainWindow.close());
  ipcMain.on('toggle-fullscreen', () => {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
  });

  // In development, use the Vite dev server
  if (isDev) {
    mainWindow.loadURL('http://127.0.0.1:5174');
    // Open DevTools
    mainWindow.webContents.openDevTools();
  } else {
    // In production, load the built files
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  createTray(mainWindow);
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

// --- IPC Handlers for Local Features ---

// 1. Select directory
ipcMain.handle('select-directory', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ['openDirectory']
  });
  if (canceled) {
    return null;
  } else {
    return filePaths[0];
  }
});

// 2. Save file (bypass browser blob limit)
ipcMain.handle('save-file', async (event, { filePath, content, encoding = 'utf8' }) => {
  try {
    let buffer;
    if (encoding === 'binary' || Buffer.isBuffer(content) || content instanceof Uint8Array) {
      buffer = Buffer.from(content);
    } else {
      buffer = Buffer.from(content, encoding === 'base64' ? 'base64' : 'utf8');
    }
    await ensureDirCached(path.dirname(filePath));
    await fsp.writeFile(filePath, buffer);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// 3. Get User Home Directory (for default paths)
ipcMain.handle('get-app-path', () => {
  return app.getPath('downloads');
});

// 4. Native Tile Stitcher (using Sharp for large-scale processing)
ipcMain.handle('stitch-tiles-native', async (event, params) => {
  return stitchTilesNativePrecise(event, params);
  const { 
    tilesDir: rawTilesDir, 
    zoom, 
    minX, minY, 
    cols, rows, 
    outputFile: rawOutputFile, 
    format, 
    template 
  } = params;

  const tilesDir = path.resolve(rawTilesDir);
  const outputFile = path.resolve(rawOutputFile);

  console.log(`[Stitcher] Target Tiles Directory: ${tilesDir}`);
  console.log(`[Stitcher] Expected Range: X(${minX} to ${minX + cols - 1}), Y(${minY} to ${minY + rows - 1})`);
  
  try {
    // AUTO-SCAN: Find the true min/max from files actually on disk
    let trueMinX = Infinity, trueMaxX = -Infinity;
    let trueMinY = Infinity, trueMaxY = -Infinity;
    let anyFound = false;

    // First pass: Scan directory to find bounds, but STAY LOCAL to the expected range
    // A buffer of 50 tiles is more than enough to fix boundary rounding "shifts"
    const buffer = 50;
    const limitMinX = minX - buffer;
    const limitMaxX = minX + cols + buffer;
    const limitMinY = minY - buffer;
    const limitMaxY = minY + rows + buffer;

    const zoomDir = path.join(tilesDir, `${zoom}`);
    if (fs.existsSync(zoomDir)) {
      const xDirs = fs.readdirSync(zoomDir);
      for (const xStr of xDirs) {
        const xNum = parseInt(xStr);
        if (isNaN(xNum) || xNum < limitMinX || xNum > limitMaxX) continue;
        
        const xPath = path.join(zoomDir, xStr);
        if (!fs.statSync(xPath).isDirectory()) continue;
        
        const yFiles = fs.readdirSync(xPath);
        for (const yFile of yFiles) {
          const yNum = parseInt(yFile.split('.')[0]);
          if (isNaN(yNum) || yNum < limitMinY || yNum > limitMaxY) continue;
          
          trueMinX = Math.min(trueMinX, xNum);
          trueMaxX = Math.max(trueMaxX, xNum);
          trueMinY = Math.min(trueMinY, yNum);
          trueMaxY = Math.max(trueMaxY, yNum);
          anyFound = true;
        }
      }
    }

    if (!anyFound) {
      throw new Error(`在目录 ${tilesDir}/${zoom} 中未找到任何瓦片文件，请确认下载是否成功。`);
    }

    console.log(`[Stitcher] Detected True Range: X(${trueMinX} to ${trueMaxX}), Y(${trueMinY} to ${trueMaxY})`);

    // Override with True Range to ensure perfect alignment
    const finalMinX = trueMinX;
    const finalMinY = trueMinY;
    const finalCols = trueMaxX - trueMinX + 1;
    const finalRows = trueMaxY - trueMinY + 1;
    
    console.log(`[Stitcher] Starting native stitch for ${finalCols}x${finalRows} tiles...`);
    const tileSize = 256;
    const width = finalCols * tileSize;
    const height = finalRows * tileSize;
    
    console.log(`[Stitcher] Final Canvas Size: ${width}x${height}`);

    // Safety check for absolute extremes (Relaxed for TIFF/BigTIFF)
    if (format !== 'tif' && (width > 65535 || height > 65535)) {
      throw new Error(`非 TIFF 格式的图片像素 (${width}x${height}) 超过了系统极限(65k)。请改用 TIF 格式导出以支持超大图。`);
    }

    // Create a blank base (Use 3 channels for TIFF to save memory unless alpha is needed)
    const channels = (format === 'png') ? 4 : 3;
    const background = (format === 'png') ? { r: 0, g: 0, b: 0, alpha: 0 } : { r: 255, g: 255, b: 255 };

    const memBytes = width * height * channels;
    const memGB = (memBytes / (1024 * 1024 * 1024)).toFixed(2);
    console.log(`[Stitcher] Projected memory usage: ${memGB} GB. Attempting allocation...`);
    
    if (memBytes > 8 * 1024 * 1024 * 1024) {
      console.warn(`[Stitcher] WARNING: Memory usage > 8GB. This may fail on many systems.`);
    }

    let base = sharp({
      create: { width, height, channels, background },
      limitInputPixels: false
    });

    const composites = [];
    let foundCount = 0;
    let missingCount = 0;

    for (let r = 0; r < finalRows; r++) {
      for (let c = 0; c < finalCols; c++) {
        const x = finalMinX + c;
        const y = finalMinY + r;
        
        let found = false;
        // Try multiple extensions to be robust against format changes
        const extToTry = ['png', 'jpg', 'jpeg', 'webp'];
        // const uniqueExts = [...new Set(extToTry)]; // No longer needed as extToTry is simplified

        for (const inputExt of extToTry) {
          let relPath = '';
          if (template === 'zxy') relPath = path.join(`${zoom}`, `${x}`, `${y}.${inputExt}`);
          else if (template === 'zyx') relPath = path.join(`${zoom}`, `${y}`, `${x}.${inputExt}`);
          else relPath = path.join(`${zoom}_${x}_${y}.${inputExt}`);

          const fullPath = path.join(tilesDir, relPath);
        if (fs.existsSync(fullPath)) {
            composites.push({
              input: fullPath,
              top: r * tileSize,
              left: c * tileSize
            });
            foundCount++;
            found = true;
            break;
          }
        }
        if (!found) missingCount++;
        
        // Report incremental progress during scanning
        if ((r * cols + c) % 500 === 0) {
          const scanPercent = Math.min(45, Math.floor(((r * cols + c) / (cols * rows)) * 45));
          event.sender.send('stitch-progress', { percent: scanPercent, status: 'scanning' });
        }
      }
    }

    console.log(`[Stitcher] Found ${foundCount} tiles, Missing ${missingCount} tiles. Total expected: ${cols * rows}`);

    // Send discovery progress (scan phase)
    event.sender.send('stitch-progress', { percent: 50, status: 'scanned' });

    if (foundCount === 0) {
      throw new Error(`在目录 ${tilesDir} 中未找到任何瓦片文件，请确认下载是否成功。 (预期 ID: ${params.tilesDir})`);
    }

    const CHUNK_SIZE = 200; // Smaller chunks to avoid "Too many open files" on Windows/Mac
    let pipeline = base;
    
    for (let i = 0; i < composites.length; i += CHUNK_SIZE) {
      const chunk = composites.slice(i, i + CHUNK_SIZE);
      pipeline = pipeline.composite(chunk);
    }

    event.sender.send('stitch-progress', { percent: 85, status: 'saving' });

    const exportPipeline = format === 'png'
      ? pipeline
      : pipeline.removeAlpha().toColourspace('srgb');

    if (format === 'tif') {
      await exportPipeline
        .tiff({
          compression: 'lzw',
          predictor: 'horizontal',
          bigtiff: true
        })
        .toFile(outputFile);
    } else {
      await exportPipeline
        .toFormat(format === 'jpg' ? 'jpeg' : format, { quality: 90 })
        .toFile(outputFile);
    }

    // Free up large memory structures
    base = null;
    composites.length = 0;

    console.log(`[Stitcher] Successfully saved to ${outputFile}`);
    return { 
      success: true, 
      path: outputFile, 
      actualMinX: finalMinX, 
      actualMinY: finalMinY,
      actualCols: finalCols,
      actualRows: finalRows
    };

  } catch (err) {
    console.error('[Stitcher] Native stitch failed:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('open-path', async (event, targetPath) => {
  try {
    if (!targetPath) throw new Error('路径为空');
    const cleanPath = path.normalize(targetPath);
    console.log('[Electron] Request to open path:', cleanPath);
    
    const result = await shell.openPath(cleanPath);
    if (result) throw new Error(result);
    return { success: true };
  } catch (err) {
    console.error('[Electron] Error in open-path:', err.message);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('show-item-in-folder', async (event, fullPath) => {
  try {
    if (!fullPath) throw new Error('路径为空');
    const cleanPath = path.normalize(fullPath);
    shell.showItemInFolder(cleanPath);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});
