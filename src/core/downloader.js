/**
 * 瓦片下载引擎
 * 支持并发控制、失败重试、暂停/恢复/取消
 */

import { buildTileUrl, shouldProxyProvider } from './providers.js';

const DEFAULT_PROXY_CONCURRENCY = 12;
const SENSITIVE_PROXY_CONCURRENCY = 16;
const DEFAULT_RETRY_BASE_MS = 700;

/**
 * @typedef {Object} DownloadOptions
 * @property {number} concurrency - 并发下载数
 * @property {number} retries - 重试次数
 * @property {number} timeout - 超时时间(ms)
 * @property {function} onProgress - 进度回调
 * @property {function} onComplete - 完成回调
 * @property {function} onError - 错误回调
 * @property {Object} tokens - API tokens
 */

export class TileDownloader {
    constructor(options = {}) {
        this.concurrency = options.concurrency || 6;
        this.retries = options.retries || 3;
        this.timeout = options.timeout || 15000;
        this.tokens = options.tokens || {};
        this.extra = options.extra || {};
        this.onProgress = options.onProgress || (() => { });
        this.onTileDownloaded = options.onTileDownloaded || null;
        this.onComplete = options.onComplete || (() => { });
        this.onError = options.onError || (() => { });

        this._queue = [];
        this._active = 0;
        this._downloaded = 0;
        this._failed = 0;
        this._total = 0;
        this._paused = false;
        this._cancelled = false;
        this._results = new Map();
        this._failedTiles = [];
        this._controllers = new Set();
        this._startTime = 0;
        this._resolve = null;
        this._effectiveConcurrency = this.concurrency;
        this._pendingRecovery = 0;
    }

    /**
     * 下载瓦片列表
     * @param {MapProvider} provider
     * @param {Array<{x:number, y:number, z:number}>} tiles
     * @returns {Promise<Map<string, Blob>>}
     */
    download(provider, tiles) {
        return new Promise((resolve) => {
            this._resolve = resolve;
            this._queue = [...tiles];
            this._total = tiles.length;
            this._downloaded = 0;
            this._failed = 0;
            this._active = 0;
            this._paused = false;
            this._cancelled = false;
            this._results = new Map();
            this._failedTiles = [];
            this._controllers = new Set();
            this._startTime = Date.now();
            this._provider = provider;
            this._effectiveConcurrency = this._getEffectiveConcurrency(provider);
            this._pendingRecovery = 0;

            this._reportProgress();
            this._processQueue();
        });
    }

    _processQueue() {
        if (this._cancelled || this._paused) {
            if (this._active === 0 && (this._cancelled || this._queue.length === 0)) {
                this._finish();
            }
            return;
        }

        while (this._active < this._effectiveConcurrency && this._queue.length > 0) {
            const tile = this._queue.shift();
            this._active++;
            this._downloadTile(tile, 0);
        }

        if (this._active === 0 && this._queue.length === 0) {
            this._finish();
        }
    }

    async _downloadTile(tile, attempt) {
        if (this._cancelled) {
            this._active--;
            this._processQueue();
            return;
        }

        const url = buildTileUrl(this._provider, tile.x, tile.y, tile.z, this.tokens, this.extra);
        const key = `${tile.z}/${tile.x}/${tile.y}`;
        const requestHeaders = this._buildRequestHeaders(url);

        try {
            let blob = null;
            let responseStatus = 200;

            if (window.electronAPI && window.electronAPI.downloadAndSaveTile && this.extra.localSavePath) {
                const ext = this.extra.targetExt || 'png';
                const template = this.extra.folderTemplate || 'zxy';
                let relPath = '';

                if (template === 'zxy') relPath = `tiles/${this.extra.providerId}/${tile.z}/${tile.x}/${tile.y}.${ext}`;
                else if (template === 'zyx') relPath = `tiles/${this.extra.providerId}/${tile.z}/${tile.y}/${tile.x}.${ext}`;
                else relPath = `tiles/${this.extra.providerId}/${tile.z}_${tile.x}_${tile.y}.${ext}`;

                const subFolder = this.extra.sessionId ? `${this.extra.sessionId}/` : '';
                const fullPath = `${this.extra.localSavePath}/${subFolder}${relPath}`;

                const res = await window.electronAPI.downloadAndSaveTile({
                    url,
                    filePath: fullPath,
                    options: {
                        referer: this._provider.attribution ? 'https://www.google.com/' : undefined,
                        headers: requestHeaders,
                        timeoutMs: this.timeout
                    }
                });

                if (!res.success) {
                    if (res.error.includes('429')) responseStatus = 429;
                    else if (res.error.includes('403')) responseStatus = 403;
                    throw new Error(res.error);
                }
            } else if (window.electronAPI && window.electronAPI.downloadTileNative) {
                const res = await window.electronAPI.downloadTileNative(url, {
                    referer: this._provider.attribution ? 'https://www.google.com/' : undefined,
                    headers: requestHeaders,
                    timeoutMs: this.timeout
                });

                if (!res.success) {
                    if (res.error.includes('429')) responseStatus = 429;
                    else if (res.error.includes('403')) responseStatus = 403;
                    throw new Error(res.error);
                }

                blob = new Blob([res.data], { type: res.contentType || 'image/png' });
            } else {
                const controller = new AbortController();
                this._controllers.add(controller);
                const timeoutId = setTimeout(() => controller.abort(), this.timeout);

                let response;
                try {
                    response = await fetch(url, {
                        signal: controller.signal,
                        mode: 'cors',
                        headers: requestHeaders,
                    });
                } finally {
                    clearTimeout(timeoutId);
                    this._controllers.delete(controller);
                }

                if (!response.ok) {
                    responseStatus = response.status;
                    throw new Error(`HTTP ${response.status}`);
                }
                blob = await response.blob();
            }

            if (responseStatus === 429) {
                this.cancel();
                this.onError({ tile, error: '点数余额不足，请先领取或充值点数', key, code: 429 });
                this._active--;
                this._reportProgress();
                return;
            }
            if (responseStatus === 403) {
                this.cancel();
                this.onError({ tile, error: '权限不足，该图源或缩放级别仅限会员使用', key, code: 403 });
                this._active--;
                this._reportProgress();
                return;
            }

            if (this.onTileDownloaded && blob) {
                this.onTileDownloaded(key, blob);
            }
            if (!this.extra.skipMemoryCache && blob) {
                this._results.set(key, blob);
            }
            this._downloaded++;
        } catch (err) {
            if (this._cancelled) {
                this._active--;
                this._reportProgress();
                this._processQueue();
                return;
            }

            const normalizedError = this._normalizeError(err);
            if (attempt < this.retries) {
                await new Promise((r) => setTimeout(r, this._getRetryDelay(attempt, normalizedError)));
                await this._downloadTile(tile, attempt + 1);
                return;
            }

            if (!tile._recoveryPass && this._shouldQueueRecoveryPass(normalizedError)) {
                this._pendingRecovery++;
                await new Promise((r) => setTimeout(r, this._getRecoveryDelay(normalizedError)));
                this._queue.push({ ...tile, _recoveryPass: true });
                this._pendingRecovery--;
                return;
            }

            this._failed++;
            this._failedTiles.push({
                x: tile.x,
                y: tile.y,
                z: tile.z,
                key,
                error: normalizedError.message,
            });
            this.onError({ tile, error: normalizedError.message, key });
        }

        this._active--;
        this._reportProgress();
        this._processQueue();
    }

    _reportProgress() {
        const elapsed = (Date.now() - this._startTime) / 1000;
        const done = this._downloaded + this._failed;
        const speed = elapsed > 0 ? (this._downloaded / elapsed).toFixed(1) : '0';
        const percent = this._total > 0 ? Math.round((done / this._total) * 100) : 0;

        this.onProgress({
            downloaded: this._downloaded,
            failed: this._failed,
            total: this._total,
            percent,
            speed: `${speed} tiles/s`,
            active: this._active,
            concurrency: this._effectiveConcurrency,
            recoveryPending: this._pendingRecovery,
        });
    }

    _finish() {
        this._controllers.clear();
        this._reportProgress();
        this.onComplete({
            results: this._results,
            failedTiles: [...this._failedTiles],
            downloaded: this._downloaded,
            failed: this._failed,
            total: this._total,
            cancelled: this._cancelled
        });
        if (this._resolve) this._resolve(this._results);
    }

    pause() {
        this._paused = true;
    }

    resume() {
        if (!this._paused) return;
        this._paused = false;
        this._processQueue();
    }

    cancel() {
        this._cancelled = true;
        for (const controller of this._controllers) {
            try {
                controller.abort();
            } catch {
                // Ignore controllers that are already settled.
            }
        }
        this._controllers.clear();
    }

    get isPaused() {
        return this._paused;
    }

    get isRunning() {
        return this._active > 0 || this._queue.length > 0;
    }

    _buildRequestHeaders(url) {
        const headers = {};
        const isProxyRequest = typeof url === 'string'
            && (
                url.startsWith('/api/')
                || url.includes('/api/proxy/tile?')
            );

        if (isProxyRequest && this.extra.authToken) {
            headers.Authorization = `Bearer ${this.extra.authToken}`;
        }
        return headers;
    }

    _getEffectiveConcurrency(provider) {
        if (!shouldProxyProvider(provider, 'download')) {
            return this.concurrency;
        }

        const accelerationUnlocked = Boolean(this.extra?.threadAccelerationUnlocked);

        const sensitiveProxyIds = new Set([
            'google_satellite',
            'google_hybrid',
            'google_road',
            'google_terrain',
            'bing_satellite',
            'bing_road',
            'esri_wayback'
        ]);
        const cap = sensitiveProxyIds.has(provider.id)
            ? (accelerationUnlocked ? 32 : SENSITIVE_PROXY_CONCURRENCY)
            : (accelerationUnlocked ? 24 : DEFAULT_PROXY_CONCURRENCY);

        return Math.max(1, Math.min(this.concurrency, cap));
    }

    _getRetryDelay(attempt, normalizedError) {
        const baseDelay = normalizedError.isTimeout ? 1200 : DEFAULT_RETRY_BASE_MS;
        const jitter = Math.floor(Math.random() * 250);
        return baseDelay * (attempt + 1) + jitter;
    }

    _getRecoveryDelay(normalizedError) {
        const baseDelay = normalizedError.isTimeout ? 1800 : 1300;
        return baseDelay + Math.floor(Math.random() * 400);
    }

    _shouldQueueRecoveryPass(normalizedError) {
        if (this.extra.disableRecoveryPass) {
            return false;
        }
        return normalizedError.isTimeout || normalizedError.message === 'upstream connection failed';
    }

    _normalizeError(err) {
        const rawMessage = typeof err?.message === 'string' ? err.message : String(err || 'Unknown error');
        const lowerMessage = rawMessage.toLowerCase();

        if (lowerMessage.includes('abort') || lowerMessage.includes('timeout') || lowerMessage.includes('timed out')) {
            return { message: 'request timed out', isTimeout: true };
        }

        if (lowerMessage.includes('fetch failed') || lowerMessage.includes('networkerror') || lowerMessage.includes('econnreset') || lowerMessage.includes('socket hang up')) {
            return { message: 'upstream connection failed', isTimeout: false };
        }

        return { message: rawMessage, isTimeout: false };
    }
}

/**
 * 将下载的瓦片拼接为大图
 * @param {Map<string, Blob>} results
 * @param {number} zoom - 拼接的zoom级别
 * @param {number} minX - 最小瓦片X
 * @param {number} minY - 最小瓦片Y
 * @param {number} cols - 列数
 * @param {number} rows - 行数
 * @param {string} format - 输出格式 png|jpg|webp
 * @returns {Promise<Blob>}
 */
export async function mergeTiles(results, zoom, minX, minY, cols, rows, format = 'png', onProgress = null) {
    const tileSize = 256;
    const canvas = document.createElement('canvas');
    const width = cols * tileSize;
    const height = rows * tileSize;

    if (width > 65536 || height > 65536) {
        throw new Error(`图片尺寸过大 (${width}x${height})，请分块下载。`);
    }

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: format === 'png' });

    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const total = cols * rows;
    let processed = 0;

    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const x = minX + col;
            const y = minY + row;
            const key = `${zoom}/${x}/${y}`;
            const blob = results.get(key);

            if (blob) {
                await new Promise((resolve) => {
                    const img = new Image();
                    img.onload = () => {
                        ctx.drawImage(img, col * tileSize, row * tileSize, tileSize, tileSize);
                        URL.revokeObjectURL(img.src);
                        img.onload = null;
                        img.onerror = null;
                        resolve();
                    };
                    img.onerror = () => {
                        console.warn(`Failed to load tile: ${key}`);
                        URL.revokeObjectURL(img.src);
                        resolve();
                    };
                    img.src = URL.createObjectURL(blob);
                });
            }

            processed++;
            if (onProgress) {
                onProgress(Math.round((processed / total) * 100));
            }
        }
    }

    const mimeTypes = {
        png: 'image/png',
        jpg: 'image/jpeg',
        webp: 'image/webp',
    };

    return new Promise((resolve, reject) => {
        try {
            canvas.toBlob(
                (blob) => {
                    if (!blob) reject(new Error('Canvas 导出失败'));
                    else resolve(blob);
                    canvas.width = 1;
                    canvas.height = 1;
                },
                mimeTypes[format] || 'image/png',
                format === 'jpg' ? 0.92 : undefined
            );
        } catch (e) {
            reject(e);
        }
    });
}
