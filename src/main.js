import './style.css';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { saveAs } from 'file-saver';

window.__EMAPDOWN_BOOT_OK__ = true;
import {
    getAllProviders,
    getProvidersByGroup,
    GROUP_LABELS,
    buildTileUrl,
    addCustomProvider,
    shouldProxyProvider,
    isSmartBrowseProvider,
    getBrowseProbeKey
} from './core/providers.js';
import {
    estimateTileCount,
    getTilesInBounds,
    getTileRange,
    getResolution,
    tileRangeToWgs84Bounds,
    generateWorldFileWgs84,
    getProjectionWkt
} from './core/tile-math.js';
import { TileDownloader, mergeTiles } from './core/downloader.js';

// Application State
const LOCAL_ONLY_MODE = true;
const LOCAL_RUNTIME_LABEL = 'local-offline';
const LOCAL_RUNTIME_TEXT = '\u672c\u5730\u79bb\u7ebf\u6a21\u5f0f';
const LOCAL_WAYBACK_CONFIG_BASE = 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com';
const LOCAL_WAYBACK_MAPSERVER_BASE = 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer';
const SUPPORT_WECHAT_ID = 'evospatial';
const SUPPORT_WECHAT_NOTE = '\u6dfb\u52a0\u65f6\u8bf7\u5907\u6ce8\uff1aEMAPDOWN';
const SUPPORT_OFFICIAL_ACCOUNT_NAME = 'EVOS\u6613\u77e5\u65f6\u7a7a';
const SUPPORT_OFFICIAL_ACCOUNT_NOTE = '\u5173\u6ce8\u516c\u4f17\u53f7\uff0c\u83b7\u53d6\u66f4\u65b0\u3001\u4f7f\u7528\u6280\u5de7\u4e0e\u9879\u76ee\u52a8\u6001\u3002';
const SUPPORT_OFFICIAL_ACCOUNT_QR_URL = '/support/official-account-card.jpg';
const SUPPORT_OFFICIAL_ACCOUNT_DISPLAY_URL = '/support/official-account-card.jpg';
const SUPPORT_REWARD_TITLE = '\u8d5e\u8d4f';
const SUPPORT_REWARD_NOTE = '\u5982\u679c\u8fd9\u4e2a\u5de5\u5177\u5bf9\u4f60\u6709\u5e2e\u52a9\uff0c\u6b22\u8fce\u968f\u7f18\u8d5e\u8d4f\uff0c\u652f\u6301\u540e\u7eed\u6301\u7eed\u66f4\u65b0\u3002';
const SUPPORT_REWARD_QR_URL = '/support/wechat-appreciation-card.png';
const PAYMENT_FLOW_MODE = 'manual';
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
const APP_DESCRIPTION = typeof __APP_DESCRIPTION__ !== 'undefined' ? __APP_DESCRIPTION__ : '\u672c\u5730\u4f18\u5148\u7684\u684c\u9762\u5730\u56fe\u4e0b\u8f7d\u4e0e\u62fc\u63a5\u5de5\u4f5c\u53f0';
let jsZipLoader = null;
let vectorParserLoader = null;
const STARTUP_STEP_TIMEOUT_MS = 6000;
const AUTH_VERIFY_TIMEOUT_MS = 6000;

const state = {
    map: null,
    drawLayer: null,
    currentBounds: null,
    currentProvider: null,
    downloader: null,
    downloadResults: null,
    adminUsers: [],
    adminClaimKeys: [],
    adminSelectedUserId: null,
    manualPaymentOrders: [],
    manualPaymentConfig: null,
    activeManualPaymentOrder: null,
    runtimeInfo: {
        productName: 'EMAPDOWN',
        version: APP_VERSION,
        serverUrl: '',
        localMode: LOCAL_ONLY_MODE,
        platform: window.electronAPI ? 'desktop' : 'web',
        isElectron: Boolean(window.electronAPI)
    },
    bootStartedAt: Date.now(),
    tasks: [],
    activeTaskId: null,
    taskPersistTimer: null,
    browseStrategy: {
        version: 0,
        cacheLoaded: false,
        cache: new Map(),
        pending: new Map()
    },
    settings: {
        concurrency: Math.min(navigator.hardwareConcurrency || 4, 48),
        retries: 3,
        timeout: 15,
        format: 'tif',
        folderTemplate: 'zxy',
        tiandituToken: '', // Get a default or empty string
        localPath: ''
    }
};

let REMOTE_BASE = String(import.meta.env.VITE_REMOTE_BASE || '').trim().replace(/\/+$/, '');
let API_BASE = String(import.meta.env.VITE_API_BASE || (REMOTE_BASE ? `${REMOTE_BASE}/api` : '/api')).replace(/\/+$/, '');
let WAYBACK_CONFIG_BASE = String(import.meta.env.VITE_WAYBACK_CONFIG_BASE || (LOCAL_ONLY_MODE ? LOCAL_WAYBACK_CONFIG_BASE : (REMOTE_BASE ? `${REMOTE_BASE}/wayback-config` : '/wayback-config'))).replace(/\/+$/, '');
let WAYBACK_API_BASE = String(import.meta.env.VITE_WAYBACK_API_BASE || (LOCAL_ONLY_MODE ? LOCAL_WAYBACK_MAPSERVER_BASE : (REMOTE_BASE ? `${REMOTE_BASE}/wayback-api` : '/wayback-api'))).replace(/\/+$/, '');
let WAYBACK_TILE_BASE = String(import.meta.env.VITE_WAYBACK_TILE_BASE || (LOCAL_ONLY_MODE ? LOCAL_WAYBACK_MAPSERVER_BASE : (REMOTE_BASE ? `${REMOTE_BASE}/wayback-tiles` : '/wayback-tiles'))).replace(/\/+$/, '');
const TASK_STORAGE_LEGACY_KEY = 'emapdown_tasks_v1';
const TASK_STORAGE_KEY_PREFIX = 'emapdown_tasks_v2';
const SMART_BROWSE_CACHE_KEY = 'emapdown_smart_browse_v1';
const SMART_BROWSE_DIRECT_TTL_MS = 10 * 60 * 1000;
const SMART_BROWSE_PROXY_TTL_MS = 45 * 1000;
const SMART_BROWSE_PROBE_TIMEOUT_MS = 1500;
const SMART_BROWSE_FALLBACK_TILE_ERRORS = 2;
const SMART_BROWSE_MONITOR_WINDOW_MS = 5000;

function normalizeStaticCopy() {
    const setText = (selector, text) => {
        const el = document.querySelector(selector);
        if (el) el.textContent = text;
    };
    const setHtml = (selector, html) => {
        const el = document.querySelector(selector);
        if (el) el.innerHTML = html;
    };
    const setAttr = (selector, attr, value) => {
        const el = document.querySelector(selector);
        if (el) el.setAttribute(attr, value);
    };
    const setAllTexts = (selector, texts) => {
        const nodes = document.querySelectorAll(selector);
        texts.forEach((text, index) => {
            if (nodes[index]) nodes[index].textContent = text;
        });
    };

    document.documentElement.lang = 'zh-CN';
    document.title = '\u0045\u004d\u0041\u0050\u0044\u004f\u0057\u004e - \u672c\u5730\u5730\u56fe\u4e0b\u8f7d\u5de5\u5177';

    setText('.app-boot-copy p', '\u6b63\u5728\u51c6\u5907\u5730\u56fe\u5de5\u4f5c\u53f0...');
    setText('.auth-header h2', '\u0045\u004d\u0041\u0050\u0044\u004f\u0057\u004e \u5730\u56fe\u4e0b\u8f7d\u5de5\u4f5c\u53f0');
    setText('.auth-header p', '\u672c\u5730\u4f18\u5148\u7684\u5730\u56fe\u4e0b\u8f7d\u4e0e\u62fc\u63a5\u5de5\u5177\uff0c\u652f\u6301\u591a\u56fe\u6e90\u4e0e\u591a\u683c\u5f0f\u5904\u7406\u3002');
    setAttr('#auth-username', 'placeholder', '\u7528\u6237\u540d\u6216\u90ae\u7bb1');
    setAttr('#auth-email', 'placeholder', '\u6ce8\u518c\u90ae\u7bb1');
    setAttr('#auth-password', 'placeholder', '\u5bc6\u7801');
    setAttr('#auth-password-confirm', 'placeholder', '\u786e\u8ba4\u5bc6\u7801');
    setText('#btn-login', '\u767b\u5f55\u7cfb\u7edf');
    setText('#btn-show-register', '\u6ce8\u518c\u8d26\u53f7');
    setText('#btn-show-reset', '\u5fd8\u8bb0\u5bc6\u7801');
    setText('#auth-register-tip', '\u6ce8\u518c\u6210\u529f\u540e\u4f1a\u81ea\u52a8\u767b\u5f55\uff0c\u5efa\u8bae\u586b\u5199\u53ef\u7528\u90ae\u7bb1\u4ee5\u4fbf\u63a5\u6536\u9a8c\u8bc1\u7801\u548c\u627e\u56de\u5bc6\u7801\u3002');
    setText('#btn-register', '\u521b\u5efa\u8d26\u53f7');
    setText('#btn-cancel-register', '\u8fd4\u56de\u767b\u5f55');
    setText('.auth-reset-title', '\u91cd\u7f6e\u5bc6\u7801');
    setAttr('#auth-reset-code', 'placeholder', '\u91cd\u7f6e\u9a8c\u8bc1\u7801');
    setAttr('#auth-reset-password', 'placeholder', '\u65b0\u5bc6\u7801');
    setAttr('#auth-reset-password-confirm', 'placeholder', '\u786e\u8ba4\u65b0\u5bc6\u7801');
    setText('#btn-request-reset-email', '\u53d1\u9001\u91cd\u7f6e\u7801');
    setText('#btn-reset-password', '\u63d0\u4ea4\u91cd\u7f6e');
    setText('#btn-cancel-reset', '\u8fd4\u56de\u767b\u5f55');
    setText('.auth-reset-tip', '\u8f93\u5165\u7528\u6237\u540d\u6216\u5df2\u9a8c\u8bc1\u90ae\u7bb1\u540e\uff0c\u53ef\u53d1\u9001\u91cd\u7f6e\u9a8c\u8bc1\u7801\u3002');

    setHtml('.subtitle', '\u672c\u5730\u5730\u56fe\u4e0b\u8f7d\u5de5\u5177 <a href="#" id="btn-logout" class="logout-link hidden">\u9000\u51fa\u767b\u5f55 (<span id="current-username"></span>)</a>');
    setText('#btn-open-member', '\u8d26\u53f7');
    setAttr('#btn-open-about', 'aria-label', '\u5173\u4e8e EMAPDOWN');
    setAttr('#btn-open-about', 'title', '\u5173\u4e8e EMAPDOWN');
    setAttr('#btn-open-support', 'aria-label', '\u8d5e\u8d4f');
    setAttr('#btn-open-support', 'title', '\u8d5e\u8d4f');
    setAttr('#map-search-input', 'placeholder', '\u641c\u7d22\u5730\u5740\u3001\u5730\u540d\u6216\u5750\u6807...');
    setAllTexts('.section-title', ['\u5730\u56fe\u56fe\u6e90', '\u81ea\u5b9a\u4e49\u74e6\u7247\u5730\u5740', '\u4e0b\u8f7d\u4efb\u52a1']);
    setAttr('#custom-name', 'placeholder', '\u56fe\u6e90\u540d\u79f0');
    setAttr('#custom-service-url', 'placeholder', '\u670d\u52a1\u5730\u5740\uff08\u652f\u6301 {x}\u3001{y}\u3001{z}\u3001{s}\uff09');
    setAttr('#custom-key', 'placeholder', 'Key\uff08\u53ef\u9009\uff09');
    setText('.custom-url-form .upgrade-hint', '\u5730\u5740\u91cc\u53ef\u76f4\u63a5\u5199 {key} \u5360\u4f4d\u7b26\uff1b\u5982\u679c\u6ca1\u5199\u4f46\u586b\u5199\u4e86 key\uff0c\u4f1a\u81ea\u52a8\u8ffd\u52a0 key=...\u3002');
    setText('#btn-add-custom', '\u6dfb\u52a0\u56fe\u6e90');
    setText('#btn-retry-failed-tiles', '\u53ea\u8865\u6293\u5931\u8d25\u74e6\u7247');
    setText('#task-list .task-empty', '\u6682\u65e0\u4e0b\u8f7d\u4efb\u52a1');
    setAttr('#btn-toggle-sidebar', 'title', '\u5207\u6362\u4fa7\u8fb9\u680f');
    setText('#btn-draw-rect', '\u6846\u9009\u4e0b\u8f7d\u533a\u57df');
    setText('#btn-upload-vector', '\u5bfc\u5165\u77e2\u91cf\u8303\u56f4');
    setText('#btn-clear-rect', '\u6e05\u9664\u8303\u56f4');
    setAttr('#btn-fullscreen', 'title', '\u5168\u5c4f (F11)');
    setAttr('#btn-settings', 'title', '\u8bbe\u7f6e');
    setAllTexts('.info-label', ['\u4e0b\u8f7d\u7f29\u653e\u7ea7', '\u4e0b\u8f7d\u5206\u8fa8\u7387', '\u8303\u56f4\u5750\u6807', '\u74e6\u7247\u6570\u91cf', '\u4e0b\u8f7d\u9009\u9879']);
    setAttr('#btn-locate-area', 'title', '\u5b9a\u4f4d\u5230\u5f53\u524d\u8303\u56f4');
    setAttr('#btn-copy-coords', 'title', '\u590d\u5236\u5750\u6807');
    setAllTexts('.btn-action-mini', ['\u5b9a\u4f4d\u8303\u56f4', '\u590d\u5236\u5750\u6807']);
    setText('.checkbox-label', '\u81ea\u52a8\u62fc\u63a5\u5927\u56fe');
    setText('#btn-start-download', '\u5f00\u59cb\u4e0b\u8f7d');

    setText('#download-panel .download-panel-header h3', '\u4e0b\u8f7d\u8fdb\u5ea6');
    setText('#current-provider-name', '\u8bf7\u9009\u62e9\u56fe\u6e90');
    setAttr('#btn-pause', 'title', '\u6682\u505c');
    setAttr('#btn-cancel', 'title', '\u53d6\u6d88');
    setAllTexts('#download-panel .progress-label', ['\u4e0b\u8f7d\u8fdb\u5ea6', '\u62fc\u63a5\u8fdb\u5ea6']);
    setText('#download-stage-text', '\u7b49\u5f85\u5f00\u59cb...');
    setAllTexts('#download-panel .stat-label', ['\u5df2\u4e0b\u8f7d', '\u603b\u6570\u91cf', '\u5931\u8d25', '\u901f\u5ea6']);
    setText('#download-complete .status-success', '\u4e0b\u8f7d\u5b8c\u6210');
    setText('#btn-open-folder', '\u6253\u5f00\u4e0b\u8f7d\u76ee\u5f55');
    setText('#download-error .error-msg', '\u4e0b\u8f7d\u8fc7\u7a0b\u4e2d\u51fa\u73b0\u9519\u8bef\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5');
    setText('#btn-retry-download', '\u91cd\u65b0\u52a0\u8f7d');
    setText('#about-description', APP_DESCRIPTION);

    setText('#wayback-panel-left .wayback-side-label', '\u5de6\u4fa7\u5f71\u50cf');
    setText('#wayback-panel-right .wayback-side-label', '\u53f3\u4fa7\u5f71\u50cf');
    setAttr('#btn-timeline-local', 'title', '\u65f6\u95f4\u7b5b\u9009');
    setText('#btn-timeline-local span', '\u65f6\u95f4\u7b5b\u9009');
    setAttr('#btn-timeline-swipe', 'title', '\u53cc\u5c4f\u5bf9\u6bd4');
    setText('#btn-timeline-swipe span', '\u53cc\u5c4f\u5bf9\u6bd4');
    setText('#timeline-current-date', '\u52a0\u8f7d\u4e2d...');

    setText('#settings-modal .modal-header h2', '\u4e0b\u8f7d\u8bbe\u7f6e');
    setAllTexts('#settings-modal .setting-label', ['\u5e76\u53d1\u4e0b\u8f7d\u7ebf\u7a0b\u6570', '\u5931\u8d25\u91cd\u8bd5\u6b21\u6570', '\u8bf7\u6c42\u8d85\u65f6\u65f6\u95f4 (\u79d2)', '\u8f93\u51fa\u6587\u4ef6\u683c\u5f0f', '\u74e6\u7247\u4fdd\u5b58\u76ee\u5f55\u683c\u5f0f', '\u5929\u5730\u56fe Token', '\u672c\u5730\u4fdd\u5b58\u8def\u5f84']);
    setText('#btn-browse-local', '\u6d4f\u89c8...');
    setText('#btn-save-settings', '\u4fdd\u5b58\u8bbe\u7f6e');
    setText('#setting-folder option[value="flat"]', '\u5e73\u94fa\u683c\u5f0f (z_x_y)');
    setAttr('#setting-tianditu-token', 'placeholder', '\u8f93\u5165\u5929\u5730\u56fe\u5f00\u653e\u5e73\u53f0 Token');
    setAttr('#setting-local-path', 'placeholder', '\u8bf7\u9009\u62e9\u4e0b\u8f7d\u76ee\u5f55');
    setAttr('#free-claim-key', 'placeholder', '\u8f93\u5165\u9886\u53d6\u7801');
    setAttr('#security-email', 'placeholder', '\u8f93\u5165\u90ae\u7bb1\u5730\u5740');
    setAttr('#security-email-code', 'placeholder', '6 \u4f4d\u9a8c\u8bc1\u7801');
    setAttr('#security-current-password', 'placeholder', '\u5f53\u524d\u5bc6\u7801');
    setAttr('#security-new-password', 'placeholder', '\u65b0\u5bc6\u7801\uff08\u81f3\u5c11 8 \u4f4d\uff0c\u542b\u5b57\u6bcd\u548c\u6570\u5b57\uff09');
    setAttr('#security-confirm-password', 'placeholder', '\u786e\u8ba4\u65b0\u5bc6\u7801');
    setText('#btn-go-security-center', '\u8d26\u53f7\u5b89\u5168');
    setText('.security-panel-note', '\u4fee\u6539\u5bc6\u7801\u540e\u8bf7\u5237\u65b0\u5f53\u524d\u4f1a\u8bdd\u3002');

    setText('#support-modal .modal-header h2', '\u5173\u6ce8\u4e0e\u8d5e\u8d4f');
    setText('#member-modal .modal-header h2', '\u4f1a\u5458\u4e2d\u5fc3');
    setAllTexts('#member-modal .member-nav-btn', ['\u70b9\u6570\u6743\u76ca', '\u8d26\u53f7\u5b89\u5168']);
    setAttr('#close-support', 'aria-label', '\u5173\u95ed\u5173\u6ce8\u4e0e\u8d5e\u8d4f\u7a97\u53e3');
    setText('#support-modal .support-intro', '\u5173\u6ce8\u516c\u4f17\u53f7\u83b7\u53d6\u66f4\u65b0\u4e0e\u4f7f\u7528\u6280\u5de7\uff1b\u5982\u679c\u8fd9\u4e2a\u5de5\u5177\u5bf9\u4f60\u6709\u5e2e\u52a9\uff0c\u6b22\u8fce\u968f\u7f18\u8d5e\u8d4f\uff0c\u652f\u6301\u540e\u7eed\u6301\u7eed\u66f4\u65b0\u3002');
    setAllTexts('#support-modal .support-label', ['\u516c\u4f17\u53f7', '\u8d5e\u8d4f']);
    setText('#btn-copy-support-wechat', '\u590d\u5236\u5fae\u4fe1\u53f7');
    setText('#support-wechat-id', SUPPORT_WECHAT_ID);
    setText('#support-official-account-name', SUPPORT_OFFICIAL_ACCOUNT_NAME);
    setText('#support-reward-title', SUPPORT_REWARD_TITLE);
    setText('#btn-copy-official-account', '\u590d\u5236\u516c\u4f17\u53f7\u540d\u79f0');
    setText('#support-official-account-qr-placeholder', '\u6dfb\u52a0\u516c\u4f17\u53f7\u4e8c\u7ef4\u7801');
    setAttr('#support-official-account-qr-image', 'alt', '\u516c\u4f17\u53f7\u4e8c\u7ef4\u7801');
    setText('#support-reward-qr-placeholder', '\u6dfb\u52a0\u8d5e\u8d4f\u4e8c\u7ef4\u7801');
    setAttr('#support-reward-qr-image', 'alt', '\u8d5e\u8d4f\u4e8c\u7ef4\u7801');

    setText('#manual-payment-modal .modal-header h2', '\u626b\u7801\u652f\u4ed8');
    setAttr('#close-manual-payment', 'aria-label', '\u5173\u95ed\u626b\u7801\u652f\u4ed8\u7a97\u53e3');
    setText('#manual-payment-qr-placeholder', '\u8bf7\u5148\u914d\u7f6e\u6536\u6b3e\u4e8c\u7ef4\u7801');
    setAttr('#manual-payment-qr-image', 'alt', '\u6536\u6b3e\u4e8c\u7ef4\u7801');
    setText('#manual-payment-channel', '\u4e8c\u7ef4\u7801\u6536\u6b3e');
    setText('#manual-payment-package-name', '\u5145\u503c\u5957\u9910');
    setAllTexts('#manual-payment-modal .payment-order-meta-row span', ['\u8ba2\u5355\u53f7', '\u6536\u6b3e\u65b9', '\u5230\u8d26\u6743\u76ca']);
    setText('#manual-payment-note', '\u8bf7\u626b\u7801\u652f\u4ed8\uff0c\u5e76\u5728\u4ed8\u6b3e\u5907\u6ce8\u4e2d\u586b\u5199\u8ba2\u5355\u53f7\u3002');
    setText('#btn-copy-manual-order-no', '\u590d\u5236\u8ba2\u5355\u53f7');
    setText('#btn-manual-payment-paid', '\u6211\u5df2\u652f\u4ed8\uff0c\u7b49\u5f85\u5ba1\u6838');

    setText('#about-modal .modal-header h2', '\u5173\u4e8e EMAPDOWN');
    setAttr('#close-about', 'aria-label', '\u5173\u95ed\u5173\u4e8e\u7a97\u53e3');
    setText('.about-kicker', '\u672c\u5730\u684c\u9762\u7248');
    setAllTexts('#about-modal .about-stat-label', ['\u5f53\u524d\u7248\u672c', '\u8fd0\u884c\u73af\u5883']);
    setAllTexts('#about-modal .about-surface-row span', ['\u8fd0\u884c\u6a21\u5f0f', '\u516c\u4f17\u53f7', '\u5fae\u4fe1']);
    setText('#btn-about-support', '\u5173\u6ce8 / \u8d5e\u8d4f');
    setText('#about-platform', '\u684c\u9762\u7248');
    setText('#btn-about-close', '\u5173\u95ed');
    setText('#member-username', '\u672c\u5730\u7248');

    setText('#points-required-title', '\u70b9\u6570\u4e0d\u8db3');
    setText('#points-required-message', '\u70b9\u6570\u4e0d\u8db3\uff0c\u8bf7\u5148\u9886\u53d6\u6216\u5145\u503c\u3002');
    setText('#dismiss-points-required', '\u7a0d\u540e\u518d\u8bf4');
    setText('#close-points-required', '\u53bb\u9886\u53d6 / \u5145\u503c');
}

function isLocalOnlyMode() {
    return LOCAL_ONLY_MODE || Boolean(state.runtimeInfo?.localMode);
}
function createLocalDesktopUser() {
    return {
        id: 'local-desktop',
        username: '\u672c\u5730\u7248',
        role: 'desktop',
        wallet: {
            pointsBalance: 0,
            totalRecharged: 0,
            totalDownloadedTiles: 0,
            annualUntil: null,
            freeClaim: { canClaim: false, points: 0 },
            features: {
                annualSubscriber: true,
                unlimitedDownload: true,
                threadAccelerationUnlocked: true,
                concurrencyCap: 48
            },
            membership: {
                id: 'desktop',
                badge: '\u672c\u5730',
                name: '\u672c\u5730\u79bb\u7ebf\u7248'
            },
            packages: []
        },
        security: {
            email: '',
            emailVerified: true,
            lastLoginAt: null,
            passwordChangedAt: null
        }
    };
}
function setSupportQrState(imageId, placeholderId, imageUrl) {
    const imageEl = document.getElementById(imageId);
    const placeholderEl = document.getElementById(placeholderId);
    if (!imageEl || !placeholderEl) return;
    if (imageUrl) {
        imageEl.src = imageUrl;
        imageEl.classList.remove('hidden');
        placeholderEl.classList.add('hidden');
        return;
    }
    imageEl.removeAttribute('src');
    imageEl.classList.add('hidden');
    placeholderEl.classList.remove('hidden');
}
function applyRuntimeServerUrl(serverUrl) {
    if (isLocalOnlyMode()) {
        state.runtimeInfo.serverUrl = '';
        state.runtimeInfo.localMode = true;
        WAYBACK_CONFIG_BASE = LOCAL_WAYBACK_CONFIG_BASE;
        WAYBACK_API_BASE = LOCAL_WAYBACK_MAPSERVER_BASE;
        WAYBACK_TILE_BASE = LOCAL_WAYBACK_MAPSERVER_BASE;
        return;
    }
    const normalizedServerUrl = String(serverUrl || '').trim().replace(/\/+$/, '');
    if (!normalizedServerUrl) return;
    REMOTE_BASE = normalizedServerUrl;
    API_BASE = `${normalizedServerUrl}/api`;
    WAYBACK_CONFIG_BASE = `${normalizedServerUrl}/wayback-config`;
    WAYBACK_API_BASE = `${normalizedServerUrl}/wayback-api`;
    WAYBACK_TILE_BASE = `${normalizedServerUrl}/wayback-tiles`;
    state.runtimeInfo.serverUrl = normalizedServerUrl;
}

function ensureSmartBrowseCacheLoaded() {
    if (state.browseStrategy.cacheLoaded) {
        return;
    }

    state.browseStrategy.cacheLoaded = true;
    try {
        const raw = localStorage.getItem(SMART_BROWSE_CACHE_KEY);
        if (!raw) {
            return;
        }

        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
            return;
        }

        for (const [key, value] of Object.entries(parsed)) {
            if (!value || typeof value !== 'object') {
                continue;
            }
            const mode = value.mode === 'direct' ? 'direct' : (value.mode === 'proxy' ? 'proxy' : null);
            const timestamp = Number(value.ts || 0);
            if (!mode || !Number.isFinite(timestamp) || timestamp <= 0) {
                continue;
            }
            state.browseStrategy.cache.set(key, {
                mode,
                ts: timestamp,
                reason: typeof value.reason === 'string' ? value.reason : 'cache'
            });
        }
    } catch (error) {
        console.warn('[SmartBrowse] Failed to load cache:', error);
        state.browseStrategy.cache.clear();
    }
}

function persistSmartBrowseCache() {
    try {
        const payload = Object.fromEntries(state.browseStrategy.cache.entries());
        localStorage.setItem(SMART_BROWSE_CACHE_KEY, JSON.stringify(payload));
    } catch (error) {
        console.warn('[SmartBrowse] Failed to persist cache:', error);
    }
}

function getSmartBrowseCacheTtl(mode) {
    return mode === 'direct' ? SMART_BROWSE_DIRECT_TTL_MS : SMART_BROWSE_PROXY_TTL_MS;
}

function getSmartBrowseCacheEntry(provider) {
    ensureSmartBrowseCacheLoaded();
    return state.browseStrategy.cache.get(getBrowseProbeKey(provider)) || null;
}

function isSmartBrowseCacheFresh(entry) {
    if (!entry) {
        return false;
    }
    const ttl = getSmartBrowseCacheTtl(entry.mode);
    return Date.now() - Number(entry.ts || 0) < ttl;
}

function setSmartBrowseCacheEntry(provider, mode, reason = 'probe') {
    ensureSmartBrowseCacheLoaded();
    state.browseStrategy.cache.set(getBrowseProbeKey(provider), {
        mode,
        ts: Date.now(),
        reason
    });
    persistSmartBrowseCache();
}

function getInitialBrowseMode(provider) {
    if (!isSmartBrowseProvider(provider)) {
        return null;
    }

    const entry = getSmartBrowseCacheEntry(provider);
    if (isSmartBrowseCacheFresh(entry)) {
        return entry.mode;
    }

    return 'proxy';
}

function latLngToTileCoord(lat, lng, zoom) {
    const scale = 2 ** zoom;
    const safeLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
    const x = Math.floor(((lng + 180) / 360) * scale);
    const sinLat = Math.sin((safeLat * Math.PI) / 180);
    const y = Math.floor((0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale);
    return {
        x: Math.max(0, Math.min(scale - 1, x)),
        y: Math.max(0, Math.min(scale - 1, y))
    };
}

function getSmartBrowseProbeTile(provider) {
    const probeZoom = Math.min(provider?.maxZoom || 3, 3);
    if (state.map) {
        const center = state.map.getCenter();
        return {
            z: probeZoom,
            ...latLngToTileCoord(center.lat, center.lng, probeZoom)
        };
    }

    return { x: 6, y: 3, z: probeZoom };
}

function probeImageUrl(url, timeoutMs) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        let settled = false;

        const timeoutId = window.setTimeout(() => {
            if (settled) return;
            settled = true;
            image.onload = null;
            image.onerror = null;
            reject(new Error('probe timeout'));
        }, timeoutMs);

        image.onload = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timeoutId);
            image.onload = null;
            image.onerror = null;
            resolve(true);
        };

        image.onerror = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timeoutId);
            image.onload = null;
            image.onerror = null;
            reject(new Error('probe failed'));
        };

        image.decoding = 'async';
        image.src = url;
    });
}

async function probeSmartBrowseMode(provider) {
    const probeKey = getBrowseProbeKey(provider);
    const pendingProbe = state.browseStrategy.pending.get(probeKey);
    if (pendingProbe) {
        return pendingProbe;
    }

    const probePromise = (async () => {
        const probeTile = getSmartBrowseProbeTile(provider);
        const directUrl = buildTileUrl(
            provider,
            probeTile.x,
            probeTile.y,
            probeTile.z,
            { tianditu: state.settings.tiandituToken },
            {
                apiBase: API_BASE,
                intent: 'browse',
                networkModeOverride: 'direct'
            }
        );

        try {
            await probeImageUrl(directUrl, SMART_BROWSE_PROBE_TIMEOUT_MS);
            setSmartBrowseCacheEntry(provider, 'direct', 'probe-success');
            return 'direct';
        } catch (error) {
            setSmartBrowseCacheEntry(provider, 'proxy', error?.message || 'probe-failed');
            return 'proxy';
        } finally {
            state.browseStrategy.pending.delete(probeKey);
        }
    })();

    state.browseStrategy.pending.set(probeKey, probePromise);
    return probePromise;
}

function getWallet(user = state.user) {
    return user?.wallet || null;
}

async function loadJSZip() {
    if (!jsZipLoader) {
        jsZipLoader = import('jszip').then((module) => module.default);
    }
    return jsZipLoader;
}

async function loadVectorParsers() {
    if (!vectorParserLoader) {
        vectorParserLoader = Promise.all([
            import('shpjs'),
            import('@tmcw/togeojson')
        ]).then(([shpModule, toGeoJsonModule]) => ({
            shp: shpModule.default,
            kml: toGeoJsonModule.kml
        }));
    }
    return vectorParserLoader;
}


function getWalletFeatures(user = state.user) {
    return getWallet(user)?.features || {};
}

function getConcurrencyCap(user = state.user) {
    return getWalletFeatures(user).concurrencyCap || (user?.role === 'admin' ? 48 : 6);
}

function normalizeConcurrencyForUser(user = state.user) {
    const cap = getConcurrencyCap(user);
    state.settings.concurrency = Math.max(1, Math.min(state.settings.concurrency, cap));
    return cap;
}

function getBadgeClass(user = state.user) {
    const membershipId = getWallet(user)?.membership?.id || user?.role || 'free';
    if (membershipId === 'desktop') return 'desktop';
    if (membershipId === 'admin') return 'admin';
    if (membershipId === 'annual') return 'annual';
    if (membershipId === 'boost') return 'boost';
    if (membershipId === 'points') return 'points';
    if (membershipId === 'trial') return 'trial';
    return 'free';
}

function getBadgeText(user = state.user) {
    return getWallet(user)?.membership?.badge || (user?.role || 'FREE').toUpperCase();
}

function getMembershipLabel(user = state.user) {
    return getWallet(user)?.membership?.name || '\u672c\u5730\u7248';
}

function getCompactMembershipLabel(user = state.user) {
    const membershipId = getWallet(user)?.membership?.id || user?.role || 'free';
    if (membershipId === 'desktop') return 'LOCAL';
    if (membershipId === 'annual') return 'PRO';
    return getMembershipLabel(user);
}

function getAccountButtonMarkup(user = state.user) {
    const username = user?.username || '\u672c';
    const initial = username.trim().charAt(0).toUpperCase() || 'U';
    const badgeClass = user ? getBadgeClass(user) : 'free';
    const membershipLabel = user ? getCompactMembershipLabel(user) : '\u672c\u5730\u7248';

    return `
        <span class="account-entry-main">
            <span class="account-avatar">${initial}</span>
            <span class="account-entry-info">
                <span class="account-name-text">${username}</span>
                <span class="role-badge compact-role-badge ${badgeClass}">${membershipLabel}</span>
            </span>
        </span>
    `;
}

function setMemberCenterSection(section = 'points') {
    const target = section === 'security' ? 'security' : 'points';

    document.querySelectorAll('[data-member-section]').forEach((button) => {
        button.classList.toggle('is-active', button.dataset.memberSection === target);
    });

    const pointsSection = document.getElementById('member-section-points');
    const securitySection = document.getElementById('member-section-security');
    pointsSection?.classList.toggle('is-active', target === 'points');
    securitySection?.classList.toggle('is-active', target === 'security');
}

function openMemberCenter({ scrollToPackages = false, section = 'points' } = {}) {
    const memberModal = document.getElementById('member-modal');
    if (!memberModal) return;

    memberModal.classList.remove('hidden');
    requestAnimationFrame(() => {
        setMemberModalDefaultPosition(memberModal);
        setMemberCenterSection(scrollToPackages ? 'points' : section);
        if (state.user) {
            updateQuotaUI(state.user);
        }
        if (scrollToPackages) {
            document.getElementById('member-package-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });
}

function openSupportCenter({ packageName = '', price = null } = {}) {
    const supportModal = document.getElementById('support-modal');
    const supportWechatId = document.getElementById('support-wechat-id');
    const supportWechatNote = document.getElementById('support-wechat-note');
    const supportOfficialName = document.getElementById('support-official-account-name');
    const supportOfficialNote = document.getElementById('support-official-account-note');
    const supportRewardTitle = document.getElementById('support-reward-title');
    const supportRewardNote = document.getElementById('support-reward-note');
    const packageSuffix = packageName
        ? ` / Package: ${packageName}${Number.isFinite(Number(price)) ? ` (${Number(price)})` : ''}`
        : '';

    if (supportWechatId) supportWechatId.textContent = SUPPORT_WECHAT_ID;
    if (supportWechatNote) supportWechatNote.textContent = `${SUPPORT_WECHAT_NOTE}${packageSuffix}`;
    if (supportOfficialName) supportOfficialName.textContent = SUPPORT_OFFICIAL_ACCOUNT_NAME;
    if (supportOfficialNote) supportOfficialNote.textContent = SUPPORT_OFFICIAL_ACCOUNT_NOTE;
    if (supportRewardTitle) supportRewardTitle.textContent = SUPPORT_REWARD_TITLE;
    if (supportRewardNote) supportRewardNote.textContent = SUPPORT_REWARD_NOTE;

    setSupportQrState('support-official-account-qr-image', 'support-official-account-qr-placeholder', SUPPORT_OFFICIAL_ACCOUNT_QR_URL);
    setSupportQrState('support-reward-qr-image', 'support-reward-qr-placeholder', SUPPORT_REWARD_QR_URL);
    supportModal?.classList.remove('hidden');
}

function getManualPaymentSummary(order) {
    if (!order) return '--';
    if (order.packageType === 'annual') {
        return `${Number(order.annualDays || 0)} \u5929\u5e74\u5ea6\u6743\u76ca`;
    }
    return `${Number(order.totalPoints || 0).toLocaleString()} \u70b9`;
}

function getManualPaymentStatusMeta(status) {
    if (status === 'approved') {
        return { label: '\u5df2\u901a\u8fc7', className: 'is-approved' };
    }
    if (status === 'rejected') {
        return { label: '\u5df2\u62d2\u7edd', className: 'is-rejected' };
    }
    return { label: '\u5f85\u5ba1\u6838', className: 'is-pending' };
}

function renderManualPaymentOrders() {
    const container = document.getElementById('manual-payment-order-list');
    if (!container) return;

    const orders = Array.isArray(state.manualPaymentOrders) ? state.manualPaymentOrders : [];
    if (!orders.length) {
        container.innerHTML = '<div class="manual-payment-empty">\u6682\u65e0\u5f85\u5904\u7406\u7684\u626b\u7801\u8ba2\u5355</div>';
        return;
    }

    container.innerHTML = orders.map((order) => {
        const statusMeta = getManualPaymentStatusMeta(order.status);
        const createdAt = order.createdAt ? new Date(order.createdAt).toLocaleString() : '--';
        const reviewedAt = order.reviewedAt ? new Date(order.reviewedAt).toLocaleString() : '';
        const reviewText = order.status === 'approved'
            ? `锟斤拷锟酵拷锟?锟斤拷 ${reviewedAt || '--'}`
            : order.status === 'rejected'
                ? `锟窖诧拷锟斤拷 锟斤拷 ${reviewedAt || '--'}`
                : '锟饺达拷锟斤拷锟斤拷员确锟较碉拷锟斤拷';
        return `
            <article class="manual-payment-item">
                <div class="manual-payment-top">
                    <div>
                        <strong>${order.packageName}</strong>
                        <span>${order.orderNo}</span>
                    </div>
                    <span class="manual-payment-status ${statusMeta.className}">${statusMeta.label}</span>
                </div>
                <div class="manual-payment-meta">
                    <span>${Number(order.amount || 0).toLocaleString()} 元</span>
                    <span>${getManualPaymentSummary(order)}</span>
                    <span>${createdAt}</span>
                </div>
                <p class="manual-payment-note-text">${order.reviewNote || reviewText}</p>
            </article>
        `;
    }).join('');
}

function populateManualPaymentModal(order, paymentConfig = state.manualPaymentConfig) {
    state.activeManualPaymentOrder = order || null;
    if (!order) return;

    const config = paymentConfig || {};
    const qrImage = document.getElementById('manual-payment-qr-image');
    const qrPlaceholder = document.getElementById('manual-payment-qr-placeholder');
    const qrImageUrl = String(config.qrImageUrl || '').trim();

    document.getElementById('manual-payment-channel').textContent = config.channelLabel || '锟斤拷维锟斤拷锟秸匡拷';
    document.getElementById('manual-payment-package-name').textContent = order.packageName || '锟斤拷值锟阶诧拷';
    document.getElementById('manual-payment-amount').textContent = Number(order.amount || 0).toLocaleString();
    document.getElementById('manual-payment-order-no').textContent = order.orderNo || '--';
    document.getElementById('manual-payment-receiver').textContent = config.receiverName || 'EMAPDOWN';
    document.getElementById('manual-payment-summary').textContent = getManualPaymentSummary(order);
    document.getElementById('manual-payment-note').textContent = config.note || '锟斤拷扫锟斤拷支锟斤拷锟斤拷锟斤拷锟节革拷锟筋备注锟斤拷锟斤拷写锟斤拷锟斤拷锟脚★拷';

    if (qrImage && qrPlaceholder) {
        if (qrImageUrl) {
            qrImage.src = qrImageUrl;
            qrImage.classList.remove('hidden');
            qrPlaceholder.classList.add('hidden');
        } else {
            qrImage.removeAttribute('src');
            qrImage.classList.add('hidden');
            qrPlaceholder.classList.remove('hidden');
        }
    }
}

function openManualPaymentModal(order, paymentConfig = state.manualPaymentConfig) {
    populateManualPaymentModal(order, paymentConfig);
    document.getElementById('manual-payment-modal')?.classList.remove('hidden');
}

function hideManualPaymentModal() {
    document.getElementById('manual-payment-modal')?.classList.add('hidden');
}

async function syncManualPaymentOrders({ silent = false } = {}) {
    const token = localStorage.getItem('emapdown_token');
    if (!token) {
        state.manualPaymentOrders = [];
        state.manualPaymentConfig = null;
        renderManualPaymentOrders();
        return [];
    }

    try {
        const resp = await fetch(`${API_BASE}/wallet/manual-payment-orders`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const data = await resp.json();
        if (!resp.ok) {
            throw new Error(data.error || 'Failed to load payment orders');
        }
        state.manualPaymentOrders = Array.isArray(data.items) ? data.items : [];
        state.manualPaymentConfig = data.manualPayment || state.manualPaymentConfig;
        renderManualPaymentOrders();
        return state.manualPaymentOrders;
    } catch (error) {
        if (!silent) {
            alert(localizeApiMessage(error.message, '锟斤拷锟斤拷扫锟诫订锟斤拷失锟斤拷'));
        }
        return [];
    }
}

async function createManualPaymentOrder(packageId) {
    const token = localStorage.getItem('emapdown_token');
    const resp = await fetch(`${API_BASE}/wallet/manual-payment-orders`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ packageId })
    });
    const data = await resp.json();
    if (!resp.ok) {
        throw new Error(data.error || 'Failed to create payment order');
    }

    state.manualPaymentConfig = data.manualPayment || state.manualPaymentConfig;
    if (data.order) {
        state.manualPaymentOrders = [data.order, ...(state.manualPaymentOrders || []).filter((item) => item.id !== data.order.id)];
        renderManualPaymentOrders();
    }
    return data;
}

function syncManualPaymentButtonLabels(user = state.user) {
    if (PAYMENT_FLOW_MODE !== 'manual') return;

    const packages = getWallet(user)?.packages || [];
    document.querySelectorAll('.btn-purchase-package').forEach((button) => {
        const packageId = button.dataset.packageId;
        const pkg = packages.find((item) => item.id === packageId);
        if (!pkg) return;
        button.textContent = pkg.unlimitedDownload ? '\u8054\u7cfb\u652f\u6301' : '\u4eba\u5de5\u5145\u503c';
    });
}
function formatRuntimePlatformLabel(platform) {
    const normalized = String(platform || '').trim().toLowerCase();
    if (!normalized || normalized === 'desktop') return 'Desktop';
    if (normalized === 'win32') return 'Windows';
    if (normalized === 'darwin') return 'macOS';
    if (normalized === 'linux') return 'Linux';
    return normalized;
}

function updateAboutModal() {
    const runtimeInfo = state.runtimeInfo || {};
    const versionEl = document.getElementById('about-version');
    const platformEl = document.getElementById('about-platform');
    const serverUrlEl = document.getElementById('about-server-url');
    const supportWechatEl = document.getElementById('about-support-wechat');
    const officialAccountEl = document.getElementById('about-official-account');
    const descriptionEl = document.getElementById('about-description');
    const aboutOfficialPreviewName = document.getElementById('about-official-account-preview-name');
    const aboutOfficialPreview = document.getElementById('about-official-account-preview');

    if (versionEl) versionEl.textContent = runtimeInfo.version || APP_VERSION;
    if (platformEl) {
        platformEl.textContent = runtimeInfo.isElectron ? `\u684c\u9762\u7248 ${formatRuntimePlatformLabel(runtimeInfo.platform || 'desktop')}` : '\u6d4f\u89c8\u5668';
    }
    if (serverUrlEl) serverUrlEl.textContent = isLocalOnlyMode() ? LOCAL_RUNTIME_TEXT : (runtimeInfo.serverUrl || API_BASE);
    if (supportWechatEl) supportWechatEl.textContent = SUPPORT_WECHAT_ID;
    if (officialAccountEl) officialAccountEl.textContent = SUPPORT_OFFICIAL_ACCOUNT_NAME;
    if (aboutOfficialPreviewName) aboutOfficialPreviewName.textContent = SUPPORT_OFFICIAL_ACCOUNT_NAME;
    if (aboutOfficialPreview) aboutOfficialPreview.src = SUPPORT_OFFICIAL_ACCOUNT_DISPLAY_URL;
    if (descriptionEl) {
        descriptionEl.textContent = isLocalOnlyMode()
            ? '\u7eaf\u672c\u5730\u684c\u9762\u5730\u56fe\u4e0b\u8f7d\u5de5\u5177\uff0c\u652f\u6301\u76f4\u63a5\u8bbf\u95ee\u74e6\u7247\u5e76\u5728\u672c\u5730\u5b8c\u6210\u62fc\u63a5\u3002'
            : APP_DESCRIPTION;
    }
}

function openAboutModal() {
    updateAboutModal();
    document.getElementById('about-modal')?.classList.remove('hidden');
}

function hideAboutModal() {
    document.getElementById('about-modal')?.classList.add('hidden');
}

function hideBootScreen() {
    const bootScreen = document.getElementById('app-boot');
    if (!bootScreen || bootScreen.dataset.hidden === 'true') return;

    const elapsed = Date.now() - state.bootStartedAt;
    const delay = Math.max(0, 480 - elapsed);

    window.setTimeout(() => {
        bootScreen.classList.add('is-exiting');
        window.setTimeout(() => {
            bootScreen.classList.add('hidden');
            bootScreen.dataset.hidden = 'true';
        }, 280);
    }, delay);
}

function withTimeout(promise, timeoutMs, label = 'operation') {
    return new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => {
            reject(new Error(`${label} timed out after ${timeoutMs}ms`));
        }, timeoutMs);

        Promise.resolve(promise)
            .then((value) => {
                window.clearTimeout(timer);
                resolve(value);
            })
            .catch((error) => {
                window.clearTimeout(timer);
                reject(error);
            });
    });
}

async function readApiJson(response, requestUrl) {
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    const raw = await response.text();
    const text = String(raw || '').trim();

    if (!text) {
        return {};
    }

    const looksLikeJson = text.startsWith('{') || text.startsWith('[');
    if (contentType.includes('application/json') || looksLikeJson) {
        try {
            return JSON.parse(text);
        } catch {
            throw new Error(`Invalid JSON response from ${requestUrl}`);
        }
    }

    const htmlHint = text.startsWith('<!DOCTYPE') || text.startsWith('<html') || text.startsWith('<');
    if (htmlHint) {
        throw new Error(`API endpoint returned HTML instead of JSON. Check backend URL or server status: ${requestUrl}`);
    }

    throw new Error(`Unexpected response format from ${requestUrl}`);
}

async function fetchApiJson(url, options = {}) {
    const response = await fetch(url, options);
    const data = await readApiJson(response, url);
    return { response, data };
}

function showPointsRequiredPrompt(message) {
    const modal = document.getElementById('points-required-modal');
    const messageEl = document.getElementById('points-required-message');
    const closeBtn = document.getElementById('close-points-required');
    if (!modal || !messageEl) return;

    messageEl.textContent = message;
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    closeBtn?.focus();
}

function hidePointsRequiredPrompt() {
    const modal = document.getElementById('points-required-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
}

async function refreshWalletAfterDownload(result) {
    if (isLocalOnlyMode()) return;
    const downloaded = Number(result?.downloaded || 0);
    const hasUnlimitedDownload = Boolean(getWalletFeatures().unlimitedDownload);
    if (downloaded <= 0 || hasUnlimitedDownload) return;
    await new Promise((resolve) => setTimeout(resolve, 2300));
    await checkAuth();
}

async function reportDirectDownloadUsage(result, provider) {
    if (isLocalOnlyMode()) return;
    const downloaded = Number(result?.downloaded || 0);
    const hasUnlimitedDownload = Boolean(getWalletFeatures().unlimitedDownload);
    if (downloaded <= 0 || hasUnlimitedDownload || shouldProxyProvider(provider, 'download')) return;
    const token = localStorage.getItem('emapdown_token');
    if (!token) return;
    const response = await fetch(`${API_BASE}/wallet/report-download`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            tileCount: downloaded,
            providerId: provider?.id || ''
        })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(payload.error || 'Failed to settle download usage');
    }
    await checkAuth();
}

async function settleDownloadUsage(result, provider) {
    if (isLocalOnlyMode()) return;
    const downloaded = Number(result?.downloaded || 0);
    if (downloaded <= 0) return;
    try {
        if (shouldProxyProvider(provider, 'download')) {
            await refreshWalletAfterDownload(result);
        } else {
            await reportDirectDownloadUsage(result, provider);
        }
    } catch (error) {
        console.warn('[Wallet] Failed to settle download usage:', error);
    }
}

function continueToMemberCenterFromPrompt() {
    hidePointsRequiredPrompt();
    window.setTimeout(() => {
        if (isLocalOnlyMode()) {
            openSupportCenter();
            return;
        }
        openMemberCenter({ scrollToPackages: true });
    }, 140);
}

function ensureDownloadQuotaOrPrompt(tileCount) {
    if (isLocalOnlyMode()) return true;
    const wallet = getWallet(state.user);
    const hasUnlimitedDownload = Boolean(wallet?.features?.unlimitedDownload);
    if (hasUnlimitedDownload) return true;
    const pointsBalance = Number(wallet?.pointsBalance || 0);
    if (pointsBalance >= tileCount) return true;
    const shortage = Math.max(0, tileCount - pointsBalance);
    const message = pointsBalance <= 0
        ? 'Insufficient points. Please claim or recharge before downloading.'
        : 'Current balance ' + pointsBalance.toLocaleString() + ', estimated usage ' + Number(tileCount || 0).toLocaleString() + ', short by ' + shortage.toLocaleString() + '.';
    showPointsRequiredPrompt(message);
    return false;
}

function localizeApiMessage(message, fallback = '') {
    const dict = {
        'Claim key is required': '\u8bf7\u8f93\u5165\u9886\u53d6\u7801',
        'Admin account does not need free points': '\u7ba1\u7406\u5458\u8d26\u53f7\u65e0\u9700\u9886\u53d6\u514d\u8d39\u70b9\u6570',
        'Free points already claimed': '\u514d\u8d39\u70b9\u6570\u5df2\u9886\u53d6',
        'Invalid claim key': '\u9886\u53d6\u7801\u65e0\u6548\u6216\u5df2\u8fc7\u671f',
        'Free points claimed successfully': '\u5df2\u6210\u529f\u9886\u53d6 600 \u70b9',
        'Invalid package id': '\u5145\u503c\u5957\u9910\u65e0\u6548',
        'Admin account does not need recharge': '\u7ba1\u7406\u5458\u8d26\u53f7\u65e0\u9700\u5145\u503c',
        'Online payment is not enabled yet': '\u5f53\u524d\u7248\u672c\u672a\u5f00\u542f\u5728\u7ebf\u652f\u4ed8',
        'Email is required': '\u8bf7\u8f93\u5165\u90ae\u7bb1',
        'Email format is invalid': '\u90ae\u7bb1\u683c\u5f0f\u4e0d\u6b63\u786e',
        'Email is already in use': '\u8be5\u90ae\u7bb1\u5df2\u88ab\u4f7f\u7528',
        'Verification code sent': '\u9a8c\u8bc1\u7801\u5df2\u53d1\u9001',
        'Verification code is required': '\u8bf7\u8f93\u5165\u9a8c\u8bc1\u7801',
        'Verification code is invalid or expired': '\u9a8c\u8bc1\u7801\u65e0\u6548\u6216\u5df2\u8fc7\u671f',
        'Email verified successfully': '\u90ae\u7bb1\u9a8c\u8bc1\u6210\u529f',
        'Email is already verified': '\u90ae\u7bb1\u5df2\u9a8c\u8bc1',
        'Verification email is unavailable right now': '\u5f53\u524d\u6682\u65f6\u65e0\u6cd5\u53d1\u9001\u9a8c\u8bc1\u90ae\u4ef6',
        'Failed to send verification code': '\u53d1\u9001\u9a8c\u8bc1\u7801\u5931\u8d25',
        'Failed to verify email': '\u90ae\u7bb1\u9a8c\u8bc1\u5931\u8d25'
    };

    if (message in dict) return dict[message];
    return fallback || message || '';
}
function formatSecurityDate(value) {
    if (!value) return '--';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '--';
    return date.toLocaleString();
}

function getDaysSince(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const diffMs = Date.now() - date.getTime();
    if (diffMs < 0) return 0;
    return Math.floor(diffMs / (24 * 60 * 60 * 1000));
}

function renderSecurityAdvice(user = state.user) {
    const adviceEl = document.getElementById('member-security-advice');
    if (!adviceEl || !user) return;

    if (isLocalOnlyMode()) {
        adviceEl.textContent = '\u672c\u5730\u7248\u65e0\u9700\u8d26\u53f7\u767b\u5f55\u3001\u5bc6\u7801\u7ef4\u62a4\u6216\u90ae\u7bb1\u9a8c\u8bc1\u3002';
        return;
    }

    const security = user.security || {};
    const tips = [];

    if (!security.email) {
        tips.push('Add a recovery email so password reset and important notices remain available.');
    } else if (!security.emailVerified) {
        tips.push('Your email is set but not verified yet. Please finish verification soon.');
    }

    const daysSincePasswordChange = getDaysSince(security.passwordChangedAt);
    if (!security.passwordChangedAt) {
        tips.push('You have not changed your password yet. Consider setting a stronger password.');
    } else if (daysSincePasswordChange !== null && daysSincePasswordChange > 90) {
        tips.push(`\u5bc6\u7801\u5df2\u4f7f\u7528 ${daysSincePasswordChange} \u5929\uff0c\u5efa\u8bae\u53ca\u65f6\u66f4\u6362\u3002`);
    }

    if (!security.lastLoginAt) {
        tips.push('No recent login history is available yet.');
    }

    adviceEl.textContent = tips.length ? tips.join(' ') : 'Security settings look good.';
}
async function checkAuth() {
    const token = localStorage.getItem('emapdown_token');
    const authModal = document.getElementById('auth-modal');
    const appContainer = document.getElementById('app');
    const userSpan = document.getElementById('current-username');

    if (isLocalOnlyMode()) {
        state.user = createLocalDesktopUser();
        state.manualPaymentOrders = [];
        state.manualPaymentConfig = null;
        if (userSpan) userSpan.textContent = state.user.username;
        updateQuotaUI(state.user);
        updateHeaderAccountUI();
        authModal?.classList.add('hidden');
        appContainer?.classList.remove('hidden');
        document.getElementById('btn-logout')?.classList.add('hidden');
        document.getElementById('btn-open-admin')?.classList.add('hidden');
        renderManualPaymentOrders();
        return true;
    }

    if (!token) {
        state.manualPaymentOrders = [];
        state.manualPaymentConfig = null;
        authModal.classList.remove('hidden');
        appContainer.classList.add('hidden');
        renderManualPaymentOrders();
        return false;
    }

    try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), AUTH_VERIFY_TIMEOUT_MS);
        let data = {};
        try {
            const result = await fetchApiJson(`${API_BASE}/auth/verify`, {
                headers: { Authorization: `Bearer ${token}` },
                signal: controller.signal
            });
            data = result.data;
        } finally {
            window.clearTimeout(timeoutId);
        }

        if (data.valid) {
            state.user = data.user;
            if (userSpan) userSpan.textContent = data.user.username;
            await syncManualPaymentOrders({ silent: true });
            updateQuotaUI(data.user);
            updateHeaderAccountUI();

            const concurInput = document.getElementById('setting-concurrency');
            if (concurInput) {
                const cap = normalizeConcurrencyForUser(data.user);
                concurInput.max = cap;
                concurInput.value = state.settings.concurrency;
                document.getElementById('concurrency-value').textContent = state.settings.concurrency;
            }

            authModal.classList.add('hidden');
            appContainer.classList.remove('hidden');
            document.getElementById('btn-logout').classList.remove('hidden');
            document.getElementById('btn-open-admin')?.classList.toggle('hidden', data.user.role !== 'admin');
            return true;
        }

        throw new Error('\u4ee4\u724c\u65e0\u6548');
    } catch (err) {
        state.manualPaymentOrders = [];
        state.manualPaymentConfig = null;
        localStorage.removeItem('emapdown_token');
        authModal.classList.remove('hidden');
        appContainer.classList.add('hidden');
        renderManualPaymentOrders();
        return false;
    }
}
function renderPackageCards(user = state.user) {
    const packageList = document.getElementById('member-package-list');
    if (!packageList) return;

    const packages = getWallet(user)?.packages || [];
    packageList.innerHTML = packages.map((pkg) => {
        const tags = [];
        if (pkg.unlockThreadAcceleration) tags.push('<span class="package-tag">\u9ad8\u901f\u4e0b\u8f7d</span>');
        if (pkg.annualDays > 0) tags.push(`<span class="package-tag">${pkg.annualDays} \u5929</span>`);
        if (pkg.unlimitedDownload) tags.push('<span class="package-tag">\u4e0d\u9650\u91cf</span>');
        const packageValue = pkg.unlimitedDownload
            ? 'Pro plan 锟斤拷 unlimited downloads'
            : `\u70b9\u6570 ${pkg.totalPoints.toLocaleString()}`;
        const packageBreakdown = pkg.unlimitedDownload
            ? '\u5957\u9910\u6709\u6548\u671f\u5185\u4e0d\u9650\u91cf\u4e0b\u8f7d'
            : `Base ${Number(pkg.basePoints || 0).toLocaleString()} 锟斤拷 Bonus ${Number(pkg.bonusPoints || 0).toLocaleString()}`;
        const actionLabel = PAYMENT_FLOW_MODE === 'manual'
            ? (pkg.unlimitedDownload ? '\u8054\u7cfb\u652f\u6301' : '\u4eba\u5de5\u5145\u503c')
            : (pkg.unlimitedDownload ? '\u7acb\u5373\u5f00\u901a' : '\u7acb\u5373\u5145\u503c');

        return `
            <div class="package-card ${pkg.type === 'annual' ? 'annual' : ''}">
                <div class="package-card-header">
                    <div class="plan-header">${pkg.name}</div>
                </div>
                <div class="package-price-row">
                    <span class="package-price">${pkg.price}</span>
                    <span class="package-price-unit">CNY</span>
                </div>
                <div class="package-points">${packageValue}</div>
                <div class="package-breakdown">${packageBreakdown}</div>
                <div class="package-tags">${tags.join('')}</div>
                <button class="btn btn-primary btn-purchase-package" data-package-id="${pkg.id}">${actionLabel}</button>
            </div>
        `;
    }).join('');

    packageList.querySelectorAll('.btn-purchase-package').forEach((button) => {
        button.addEventListener('click', async () => {
            const packageId = button.dataset.packageId;
            const pkg = packages.find((item) => item.id === packageId);
            if (!pkg) return;

            if (PAYMENT_FLOW_MODE === 'manual') {
                openSupportCenter({ packageName: pkg.name, price: pkg.price });
                return;
            }

            const originalText = button.textContent;
            button.disabled = true;
            button.textContent = 'Processing...';
            try {
                const resp = await fetch(`${API_BASE}/wallet/purchase-mock`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${localStorage.getItem('emapdown_token')}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ packageId })
                });
                const data = await resp.json();
                if (!resp.ok) {
                    throw new Error(data.error || '\u8d2d\u4e70\u5931\u8d25');
                }
                const successText = data.unlimitedDownload
                    ? '\u4e0d\u9650\u91cf\u5957\u9910\u5df2\u5f00\u901a\u3002'
                    : `\u5145\u503c\u6210\u529f\uff0c\u5df2\u589e\u52a0 ${Number(data.pointsGranted || 0).toLocaleString()} \u70b9\u3002`;
                alert(successText);
                await checkAuth();
                document.getElementById('member-modal')?.classList.remove('hidden');
            } catch (error) {
                alert(localizeApiMessage(error.message, '\u8d2d\u4e70\u5931\u8d25'));
            } finally {
                button.disabled = false;
                button.textContent = originalText;
            }
        });
    });
}

function updateQuotaUI(user = state.user) {
    const container = document.getElementById('quota-container');
    const usedSpan = document.getElementById('quota-used');
    const totalSpan = document.getElementById('quota-total');
    const barFill = document.getElementById('quota-bar-fill');
    const quotaLabel = container?.querySelector('.quota-text');
    const wallet = getWallet(user);
    const memberEntryButton = document.getElementById('btn-open-member');

    if (!wallet) {
        if (container) container.classList.add('hidden');
        return;
    }

    if (container) container.classList.remove('hidden');
    if (memberEntryButton && user) {
        memberEntryButton.innerHTML = getAccountButtonMarkup(user);
        memberEntryButton.title = user.username;
    }

    if (isLocalOnlyMode()) {
        if (usedSpan) usedSpan.textContent = '\u4e0d\u9650\u91cf';
        if (totalSpan) totalSpan.textContent = '\u672c\u5730';
        if (quotaLabel) quotaLabel.textContent = '\u672c\u5730\u7248 \u00b7 \u4e0d\u9650\u91cf\u4e0b\u8f7d \u00b7 \u65e0\u9700\u767b\u5f55';
        if (barFill) {
            barFill.style.width = '100%';
            barFill.style.backgroundColor = 'var(--accent)';
        }
        document.getElementById('btn-logout')?.classList.add('hidden');
        document.getElementById('btn-open-admin')?.classList.add('hidden');
        return;
    }

    if (usedSpan) usedSpan.textContent = Number(wallet.pointsBalance || 0).toLocaleString();
    if (totalSpan) totalSpan.textContent = Number(wallet.totalRecharged || 0).toLocaleString();
    if (quotaLabel) {
        quotaLabel.innerHTML = `Remaining: <span id="quota-used">${Number(wallet.pointsBalance || 0).toLocaleString()}</span> 锟斤拷 Total recharge: <span id="quota-total">${Number(wallet.totalRecharged || 0).toLocaleString()}</span>`;
    }
    if (barFill) {
        const progressBase = wallet.features?.annualSubscriber ? 100 : Math.min(100, Math.round((Number(wallet.totalRecharged || 0) / 100) * 100));
        barFill.style.width = `${progressBase}%`;
        barFill.style.backgroundColor = wallet.features?.threadAccelerationUnlocked ? 'var(--accent)' : 'var(--primary)';
    }

    const memberModal = document.getElementById('member-modal');
    if (!memberModal || !user) {
        return;
    }

    document.getElementById('member-username').textContent = user.username;
    document.getElementById('member-role-badge').textContent = getBadgeText(user);
    document.getElementById('member-role-badge').className = `role-badge ${getBadgeClass(user)}`;
    document.getElementById('member-avatar').textContent = user.username[0];
    document.getElementById('member-points-balance').textContent = Number(wallet.pointsBalance || 0).toLocaleString();
    document.getElementById('member-total-recharged').textContent = Number(wallet.totalRecharged || 0).toLocaleString();
    document.getElementById('member-total-downloaded').textContent = Number(wallet.totalDownloadedTiles || 0).toLocaleString();
    document.getElementById('member-last-login').textContent = formatSecurityDate(user.security?.lastLoginAt);
    document.getElementById('member-password-updated').textContent = formatSecurityDate(user.security?.passwordChangedAt);
    document.getElementById('member-email').textContent = user.security?.email || '\u672a\u8bbe\u7f6e';

    const emailStatus = document.getElementById('member-email-status');
    if (emailStatus) {
        const isVerified = Boolean(user.security?.emailVerified);
        const hasEmail = Boolean(user.security?.email);
        emailStatus.textContent = isVerified ? '\u5df2\u9a8c\u8bc1' : hasEmail ? '\u5f85\u9a8c\u8bc1' : '\u672a\u8bbe\u7f6e';
        emailStatus.className = `status-pill ${isVerified ? 'unlocked' : 'locked'}`;
    }

    const emailInput = document.getElementById('security-email');
    if (emailInput && document.activeElement !== emailInput) {
        emailInput.value = user.security?.email || '';
    }
    renderSecurityAdvice(user);

    const accelerationStatus = document.getElementById('member-acceleration-status');
    accelerationStatus.textContent = wallet.features?.threadAccelerationUnlocked
        ? `\u5df2\u89e3\u9501 \u00b7 \u9ad8\u901f\u4e0b\u8f7d \u00b7 ${wallet.features.concurrencyCap} \u7ebf\u7a0b`
        : '\u672a\u89e3\u9501';
    accelerationStatus.className = `status-pill ${wallet.features?.threadAccelerationUnlocked ? 'unlocked' : 'locked'}`;

    const annualStatus = document.getElementById('member-annual-status');
    if (wallet.features?.annualSubscriber && wallet.annualUntil) {
        annualStatus.textContent = `\u6709\u6548\u671f\u81f3 ${new Date(wallet.annualUntil).toLocaleDateString()}`;
        annualStatus.className = 'status-pill unlocked';
    } else {
        annualStatus.textContent = '\u672a\u5f00\u901a';
        annualStatus.className = 'status-pill locked';
    }

    const claimPanel = document.getElementById('free-claim-panel');
    const claimStatus = document.getElementById('free-claim-status');
    if (claimPanel) claimPanel.classList.toggle('hidden', !wallet.freeClaim?.canClaim);
    if (claimStatus) {
        claimStatus.textContent = wallet.freeClaim?.canClaim
            ? `\u53ef\u9886\u53d6 ${Number(wallet.freeClaim.points || 0).toLocaleString()} \u70b9`
            : '\u514d\u8d39\u9886\u53d6\u5df2\u4f7f\u7528';
    }

    renderPackageCards(user);
    syncManualPaymentButtonLabels(user);
    renderManualPaymentOrders();
}
function updateHeaderAccountUI() {
    const logo = document.querySelector('.logo');
    if (!logo || !state.user) return;

    logo.classList.add('logo-account-entry');
    const badge = document.getElementById('header-role-badge');
    if (badge) {
        badge.remove();
    }
}

function getTaskStorageIdentity(user = state.user) {
    if (!user) return '';
    if (user.id !== undefined && user.id !== null) {
        return String(user.id);
    }
    return String(user.username || '').trim().toLowerCase();
}

function getTaskStorageKey(user = state.user) {
    const identity = getTaskStorageIdentity(user);
    return identity ? `${TASK_STORAGE_KEY_PREFIX}:${identity}` : '';
}

function loadPersistedTasks() {
    try {
        const accountKey = getTaskStorageKey();
        let raw = accountKey ? localStorage.getItem(accountKey) : null;

        if (!raw && accountKey) {
            const legacyRaw = localStorage.getItem(TASK_STORAGE_LEGACY_KEY);
            if (legacyRaw) {
                raw = legacyRaw;
                localStorage.setItem(accountKey, legacyRaw);
                localStorage.removeItem(TASK_STORAGE_LEGACY_KEY);
            }
        }

        state.tasks = raw ? (JSON.parse(raw) || []) : [];
        if (!Array.isArray(state.tasks)) state.tasks = [];
    } catch (err) {
        console.warn('[Tasks] Failed to load persisted tasks:', err);
        state.tasks = [];
    }
}

function schedulePersistTasks() {
    if (state.taskPersistTimer) clearTimeout(state.taskPersistTimer);
    state.taskPersistTimer = setTimeout(() => {
        try {
            const accountKey = getTaskStorageKey();
            if (!accountKey) return;
            localStorage.setItem(accountKey, JSON.stringify(state.tasks));
        } catch (err) {
            console.warn('[Tasks] Failed to persist tasks:', err);
        }
    }, 150);
}

function serializeTaskContext(context) {
    if (!context) return null;
    return {
        bounds: context.bounds,
        zMin: context.zMin,
        zMax: context.zMax,
        stitchRange: context.stitchRange,
        sessionId: context.sessionId
    };
}

function hydrateTaskContext(task) {
    if (!task?.context) return null;
    const provider = getAllProviders().find((item) => item.id === task.providerId) || state.currentProvider;
    if (!provider) return null;
    return {
        ...task.context,
        provider
    };
}

function getTaskById(taskId) {
    return state.tasks.find((task) => task.id === taskId || task.sessionId === taskId) || null;
}

function upsertTaskRecord(taskPatch) {
    const taskId = taskPatch.id || taskPatch.sessionId;
    if (!taskId) return null;

    const index = state.tasks.findIndex((task) => task.id === taskId || task.sessionId === taskId);
    const existing = index >= 0 ? state.tasks[index] : {};
    const merged = {
        ...existing,
        ...taskPatch,
        id: taskId,
        context: taskPatch.context === undefined
            ? (existing.context || null)
            : { ...(existing.context || {}), ...(taskPatch.context || {}) },
        stitch: taskPatch.stitch === undefined
            ? (existing.stitch || { status: 'idle', error: '', path: '', progress: 0 })
            : { ...(existing.stitch || { status: 'idle', error: '', path: '', progress: 0 }), ...(taskPatch.stitch || {}) },
        failedTiles: taskPatch.failedTiles === undefined
            ? (existing.failedTiles || [])
            : taskPatch.failedTiles,
        createdAt: existing.createdAt || taskPatch.createdAt || Date.now(),
        updatedAt: Date.now()
    };

    if (index >= 0) state.tasks[index] = merged;
    else state.tasks.unshift(merged);

    state.tasks.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    renderTaskList();
    schedulePersistTasks();
    return merged;
}

function formatTaskTime(timestamp) {
    if (!timestamp) return '--';
    try {
        return new Date(timestamp).toLocaleString();
    } catch {
        return '--';
    }
}

function getTaskStatusLabel(task) {
    if (task.stitch?.status === 'running') return '\u62fc\u63a5\u4e2d';
    if (task.stitch?.status === 'failed') return '\u62fc\u63a5\u5931\u8d25';
    if (task.stitch?.status === 'success') return '\u5df2\u62fc\u63a5';
    if (task.status === 'downloading') return '\u4e0b\u8f7d\u4e2d';
    if (task.status === 'download_partial') return '\u4e0b\u8f7d\u5b8c\u6210\uff0c\u4f46\u6709\u5931\u8d25';
    if (task.status === 'download_failed') return '\u4e0b\u8f7d\u5931\u8d25';
    if (task.status === 'download_complete') return '\u4e0b\u8f7d\u5b8c\u6210';
    if (task.status === 'cancelled') return '\u5df2\u53d6\u6d88';
    return '\u7b49\u5f85\u4e2d';
}

function createTaskActionButton(label, onClick, tone = '') {
    const button = document.createElement('button');
    button.className = `btn btn-xs task-action-btn${tone ? ` ${tone}` : ''}`;
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
}

const renderTaskListLegacy = function renderTaskListLegacy() {
    const list = document.getElementById('task-list');
    if (!list) return;

    list.innerHTML = '';
    if (!state.tasks.length) {
        const empty = document.createElement('div');
        empty.className = 'task-empty';
        empty.textContent = '锟斤拷锟斤拷锟斤拷锟斤拷锟斤拷锟斤拷';
        list.appendChild(empty);
        return;
    }

    for (const task of state.tasks) {
        const item = document.createElement('div');
        item.className = 'task-card';

        const header = document.createElement('div');
        header.className = 'task-card-header';

        const title = document.createElement('div');
        title.className = 'task-title';
        title.textContent = `${task.providerName || task.providerId || '未知图源'} 锟斤拷 Z${task.context?.zMin ?? '-'}-${task.context?.zMax ?? '-'}`;

        const badge = document.createElement('span');
        badge.className = 'task-status-badge';
        badge.textContent = getTaskStatusLabel(task);

        header.append(title, badge);

        const meta = document.createElement('div');
        meta.className = 'task-meta';
        meta.textContent = `${formatTaskTime(task.updatedAt)} 锟斤拷 ${task.downloaded || 0}/${task.totalTiles || 0} 锟斤拷 失锟斤拷 ${task.failed || 0}`;

        const session = document.createElement('div');
        session.className = 'task-session';
        session.textContent = task.sessionId || task.id;

        const actions = document.createElement('div');
        actions.className = 'task-actions';

        if ((task.failedTiles || []).length > 0) {
            actions.appendChild(createTaskActionButton(`锟斤拷锟斤拷失锟斤拷锟斤拷 (${task.failedTiles.length})`, () => resumeTaskFailed(task.id), 'btn-secondary'));
        }

        if (window.electronAPI && task.context?.sessionId) {
            const canRestitch = task.stitch?.status === 'failed' || task.status === 'download_complete' || task.status === 'download_partial' || task.stitch?.status === 'success';
            if (canRestitch) {
                actions.appendChild(createTaskActionButton('锟斤拷锟斤拷拼锟斤拷', () => restitchTask(task.id), 'btn-ghost'));
            }

            if (task.saveDir) {
                actions.appendChild(createTaskActionButton('锟斤拷目录', () => openTaskFolder(task.id), 'btn-ghost'));
            }
        }

        item.append(header, meta, session);
        if (actions.childElementCount > 0) item.appendChild(actions);
        list.appendChild(item);
    }
};

function createTaskStatusPill(label, tone = 'muted') {
    const pill = document.createElement('span');
    pill.className = `task-state-pill ${tone}`;
    pill.textContent = label;
    return pill;
}

function getDownloadTaskState(task) {
    if (task.status === 'downloading') {
        return { kind: 'pill', label: '\u4e0b\u8f7d\u4e2d', tone: 'info' };
    }
    if (task.status === 'download_complete' && (task.failed || 0) === 0) {
        return { kind: 'pill', label: '\u4e0b\u8f7d\u5b8c\u6210', tone: 'success' };
    }
    if (task.status === 'download_partial' || task.status === 'download_failed' || task.status === 'cancelled') {
        return { kind: 'action', label: '\u7ee7\u7eed\u4e0b\u8f7d', tone: 'btn-secondary', action: () => restartTaskDownload(task.id) };
    }
    return { kind: 'pill', label: '\u672a\u5f00\u59cb', tone: 'muted' };
}

function getStitchTaskState(task) {
    if (task.stitch?.status === 'running') {
        return { kind: 'pill', label: '\u62fc\u63a5\u4e2d', tone: 'info' };
    }
    if (task.stitch?.status === 'success') {
        return { kind: 'pill', label: '\u62fc\u63a5\u5b8c\u6210', tone: 'success' };
    }
    if (task.stitch?.status === 'failed') {
        return { kind: 'action', label: '\u91cd\u65b0\u62fc\u63a5', tone: 'btn-ghost', action: () => restitchTask(task.id) };
    }
    if (task.status === 'download_complete' || task.status === 'download_partial') {
        return { kind: 'pill', label: '\u672a\u62fc\u63a5', tone: 'muted' };
    }
    return { kind: 'pill', label: '\u5f85\u62fc\u63a5', tone: 'muted' };
}

function appendTaskState(container, stateInfo) {
    if (stateInfo.kind === 'action') {
        container.appendChild(createTaskActionButton(stateInfo.label, stateInfo.action, stateInfo.tone));
        return;
    }
    container.appendChild(createTaskStatusPill(stateInfo.label, stateInfo.tone));
}

function clampTaskPercent(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 0;
    return Math.max(0, Math.min(100, Math.round(numeric)));
}

function getDownloadTaskPercent(task) {
    const total = Number(task.totalTiles || 0);
    if (!total) return task.status === 'download_complete' ? 100 : 0;
    return clampTaskPercent(((task.downloaded || 0) / total) * 100);
}

function getStitchTaskPercent(task) {
    if (task.stitch?.status === 'success') return 100;
    return clampTaskPercent(task.stitch?.progress || 0);
}

function createTaskProgressMain(label, percent, variant) {
    const main = document.createElement('div');
    main.className = 'task-status-main';

    const top = document.createElement('div');
    top.className = 'task-status-top';

    const name = document.createElement('span');
    name.className = 'task-status-label';
    name.textContent = label;

    const percentText = document.createElement('span');
    percentText.className = 'task-progress-text';
    percentText.textContent = `${percent}%`;

    const track = document.createElement('div');
    track.className = 'task-progress-track';

    const fill = document.createElement('div');
    fill.className = `task-progress-fill ${variant}`;
    fill.style.width = `${percent}%`;

    track.appendChild(fill);
    top.append(name, percentText);
    main.append(top, track);
    return main;
}

function taskNeedsAttention(task) {
    return task.status === 'downloading'
        || task.status === 'download_partial'
        || task.status === 'download_failed'
        || task.status === 'cancelled'
        || task.stitch?.status === 'running'
        || task.stitch?.status === 'failed';
}

function createCompactTaskPill(label, tone = 'muted') {
    const pill = document.createElement('span');
    pill.className = `task-compact-pill ${tone}`;
    pill.textContent = label;
    return pill;
}

function getTaskProviderDisplayName(task) {
    const provider = getAllProviders().find((item) => item.id === task.providerId);
    return provider?.name || task.providerName || task.providerId || '\u672a\u77e5\u56fe\u6e90';
}

function buildExpandedTaskCard(task) {
    const item = document.createElement('div');
    item.className = 'task-card';

    const header = document.createElement('div');
    header.className = 'task-card-header';

    const title = document.createElement('div');
    title.className = 'task-title';
    title.textContent = `${getTaskProviderDisplayName(task)} - Z${task.context?.zMin ?? '-'}-${task.context?.zMax ?? '-'}`;

    const time = document.createElement('span');
    time.className = 'task-time';
    time.textContent = formatTaskTime(task.updatedAt);
    header.append(title, time);

    const meta = document.createElement('div');
    meta.className = 'task-meta';
    meta.textContent = `${task.downloaded || 0}/${task.totalTiles || 0} \u74e6\u7247  \u5931\u8d25 ${task.failed || 0}`;

    const session = document.createElement('div');
    session.className = 'task-session';
    session.textContent = task.sessionId || task.id;

    const statusGrid = document.createElement('div');
    statusGrid.className = 'task-status-grid';

    const downloadRow = document.createElement('div');
    downloadRow.className = 'task-status-row';
    const downloadMain = createTaskProgressMain('\u4e0b\u8f7d', getDownloadTaskPercent(task), 'download');
    const downloadValue = document.createElement('div');
    downloadValue.className = 'task-status-value';
    appendTaskState(downloadValue, getDownloadTaskState(task));
    downloadRow.append(downloadMain, downloadValue);

    const stitchRow = document.createElement('div');
    stitchRow.className = 'task-status-row';
    const stitchMain = createTaskProgressMain('\u62fc\u63a5', getStitchTaskPercent(task), 'stitch');
    const stitchValue = document.createElement('div');
    stitchValue.className = 'task-status-value';
    appendTaskState(stitchValue, getStitchTaskState(task));
    stitchRow.append(stitchMain, stitchValue);

    statusGrid.append(downloadRow, stitchRow);

    const actions = document.createElement('div');
    actions.className = 'task-actions';
    if ((task.failedTiles || []).length > 0) {
        actions.appendChild(createTaskActionButton(`\u91cd\u8bd5\u5931\u8d25\u74e6\u7247 (${task.failedTiles.length})`, () => resumeTaskFailed(task.id), 'btn-secondary'));
    }
    if (window.electronAPI && task.context?.sessionId) {
        const canRestitch = task.stitch?.status === 'failed' || task.status === 'download_complete' || task.status === 'download_partial' || task.stitch?.status === 'success';
        if (canRestitch) {
            actions.appendChild(createTaskActionButton('\u91cd\u65b0\u62fc\u63a5', () => restitchTask(task.id), 'btn-ghost'));
        }
        if (task.saveDir) {
            actions.appendChild(createTaskActionButton('\u6253\u5f00\u76ee\u5f55', () => openTaskFolder(task.id), 'btn-ghost'));
        }
    }

    item.append(header, meta, session, statusGrid);
    if (actions.childElementCount > 0) item.appendChild(actions);
    return item;
}

function buildCompactTaskCard(task) {
    const item = document.createElement('div');
    item.className = 'task-card task-card-compact';

    const header = document.createElement('div');
    header.className = 'task-card-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'task-compact-main';

    const title = document.createElement('div');
    title.className = 'task-title task-title-compact';
    title.textContent = `${getTaskProviderDisplayName(task)} - Z${task.context?.zMin ?? '-'}-${task.context?.zMax ?? '-'}`;

    const meta = document.createElement('div');
    meta.className = 'task-meta task-meta-compact';
    meta.textContent = `${task.downloaded || 0}/${task.totalTiles || 0} \u74e6\u7247  \u5931\u8d25 ${task.failed || 0}`;

    titleWrap.append(title, meta);

    const right = document.createElement('div');
    right.className = 'task-compact-side';

    const time = document.createElement('span');
    time.className = 'task-time';
    time.textContent = formatTaskTime(task.updatedAt);

    const badges = document.createElement('div');
    badges.className = 'task-compact-badges';
    badges.appendChild(createCompactTaskPill(`\u4e0b\u8f7d ${getDownloadTaskPercent(task)}%`, (task.failed || 0) === 0 ? 'success' : 'muted'));
    badges.appendChild(createCompactTaskPill(`\u62fc\u63a5 ${getStitchTaskPercent(task)}%`, task.stitch?.status === 'success' ? 'success' : 'muted'));

    right.append(time, badges);
    header.append(titleWrap, right);

    if (window.electronAPI && task.saveDir) {
        const actions = document.createElement('div');
        actions.className = 'task-actions task-actions-compact';
        actions.appendChild(createTaskActionButton('\u6253\u5f00\u76ee\u5f55', () => openTaskFolder(task.id), 'btn-ghost'));
        item.append(header, actions);
        return item;
    }

    item.appendChild(header);
    return item;
}

function renderTaskList() {
    const list = document.getElementById('task-list');
    if (!list) return;

    list.innerHTML = '';
    if (!state.tasks.length) {
        const empty = document.createElement('div');
        empty.className = 'task-empty';
        empty.textContent = '\u6682\u65e0\u4e0b\u8f7d\u4efb\u52a1';
        list.appendChild(empty);
        return;
    }

    const spotlightTasks = [];
    const historyTasks = [];

    state.tasks.forEach((task, index) => {
        if (taskNeedsAttention(task) || (index === 0 && state.tasks.every((item) => !taskNeedsAttention(item)))) {
            spotlightTasks.push(task);
        } else {
            historyTasks.push(task);
        }
    });

    if (spotlightTasks.length > 0) {
        const spotlightLabel = document.createElement('div');
        spotlightLabel.className = 'task-group-label';
        spotlightLabel.textContent = spotlightTasks.some(taskNeedsAttention) ? '\u5f53\u524d\u4efb\u52a1' : '\u6700\u65b0\u4efb\u52a1';
        list.appendChild(spotlightLabel);

        for (const task of spotlightTasks) {
            list.appendChild(buildExpandedTaskCard(task));
        }
    }

    if (historyTasks.length > 0) {
        const history = document.createElement('details');
        history.className = 'task-history-panel';

        const summary = document.createElement('summary');
        summary.className = 'task-history-summary';
        summary.textContent = `\u5386\u53f2\u4efb\u52a1 (${historyTasks.length})`;
        history.appendChild(summary);

        const body = document.createElement('div');
        body.className = 'task-history-list';
        for (const task of historyTasks) {
            body.appendChild(buildCompactTaskCard(task));
        }

        history.appendChild(body);
        list.appendChild(history);
    }
}

async function openTaskFolder(taskId) {
    const task = getTaskById(taskId);
    if (!task?.saveDir || !window.electronAPI) return;
    const res = await window.electronAPI.openDirectory(task.saveDir);
    if (res && !res.success) {
        alert(`\u65e0\u6cd5\u6253\u5f00\u4efb\u52a1\u76ee\u5f55: ${res.error}`);
    }
}

async function resumeTaskFailed(taskId) {
    const task = getTaskById(taskId);
    if (!task || !(task.failedTiles || []).length) return;

    const context = hydrateTaskContext(task);
    if (!context) {
        alert('\u65e0\u6cd5\u7ee7\u7eed\u4e0b\u8f7d\uff0c\u4efb\u52a1\u4e0a\u4e0b\u6587\u7f3a\u5931');
        return;
    }

    state.activeTaskId = task.id;
    state.lastDownloadContext = {
        ...context,
        failedTiles: task.failedTiles,
        mergedImagePath: task.stitch?.path || ''
    };

    upsertTaskRecord({
        id: task.id,
        status: 'downloading',
        failed: 0
    });

    await executeTileDownloadV2(
        task.failedTiles.map(({ x, y, z }) => ({ x, y, z })),
        context,
        { isRetryFailed: true, taskId: task.id }
    );
}

async function restartTaskDownload(taskId) {
    const task = getTaskById(taskId);
    if (!task) return;

    const context = hydrateTaskContext(task);
    if (!context) {
        alert('\u65e0\u6cd5\u91cd\u542f\u4e0b\u8f7d\uff0c\u4efb\u52a1\u4e0a\u4e0b\u6587\u7f3a\u5931');
        return;
    }

    state.activeTaskId = task.id;
    state.lastDownloadContext = {
        ...context,
        failedTiles: [],
        mergedImagePath: task.stitch?.path || ''
    };

    upsertTaskRecord({
        id: task.id,
        downloaded: 0,
        failed: 0,
        status: 'downloading',
        failedTiles: [],
        stitch: task.stitch?.status === 'running'
            ? { status: 'idle', error: '', path: task.stitch?.path || '', progress: 0 }
            : { ...(task.stitch || {}), progress: task.stitch?.status === 'success' ? 100 : 0 }
    });

    if ((task.failedTiles || []).length > 0) {
        await executeTileDownloadV2(
            task.failedTiles.map(({ x, y, z }) => ({ x, y, z })),
            context,
            { isRetryFailed: true, taskId: task.id }
        );
        return;
    }

    const projection = context.provider?.projection || 'wgs84';
    const { allTiles, stitchRange } = await collectTilesForDownloadV2(context.bounds, context.zMin, context.zMax, projection);
    if (allTiles.length === 0) return;
    context.stitchRange = stitchRange;

    upsertTaskRecord({
        id: task.id,
        totalTiles: allTiles.length,
        context: serializeTaskContext(context)
    });

    await executeTileDownloadV2(allTiles, context, { taskId: task.id });
}

async function restitchTask(taskId) {
    const task = getTaskById(taskId);
    if (!task) return;

    const context = hydrateTaskContext(task);
    if (!context) {
        alert('\u65e0\u6cd5\u91cd\u65b0\u62fc\u63a5\uff0c\u4efb\u52a1\u4e0a\u4e0b\u6587\u7f3a\u5931');
        return;
    }

    state.activeTaskId = task.id;
    state.lastDownloadContext = {
        ...context,
        failedTiles: task.failedTiles || [],
        mergedImagePath: task.stitch?.path || ''
    };

    await exportMerged({ taskId: task.id, context });
}
function enableDraggableModal(modal) {
    if (!modal || modal.dataset.dragReady === 'true') return;

    const content = modal.querySelector('.modal-content');
    const handle = modal.querySelector('.draggable-handle');
    if (!content || !handle) return;

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;

    const clampOffset = (nextX, nextY) => {
        const contentRect = content.getBoundingClientRect();
        const maxX = Math.max(0, (window.innerWidth - contentRect.width) / 2 - 20);
        const maxY = Math.max(0, (window.innerHeight - contentRect.height) / 2 - 20);
        return {
            x: Math.max(-maxX, Math.min(maxX, nextX)),
            y: Math.max(-maxY, Math.min(maxY, nextY))
        };
    };

    const applyOffset = (x, y) => {
        content.style.setProperty('--modal-offset-x', `${x}px`);
        content.style.setProperty('--modal-offset-y', `${y}px`);
        content.dataset.offsetX = String(x);
        content.dataset.offsetY = String(y);
    };

    const stopDragging = () => {
        if (!dragging) return;
        dragging = false;
        content.classList.remove('is-dragging');
    };

    handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        if (event.target.closest('button, input, textarea, select, a')) return;

        dragging = true;
        startX = event.clientX;
        startY = event.clientY;
        originX = Number(content.dataset.offsetX || 0);
        originY = Number(content.dataset.offsetY || 0);
        content.dataset.userMoved = 'true';
        content.classList.add('is-dragging');
        handle.setPointerCapture?.(event.pointerId);
    });

    handle.addEventListener('pointermove', (event) => {
        if (!dragging) return;
        const nextX = originX + (event.clientX - startX);
        const nextY = originY + (event.clientY - startY);
        const clamped = clampOffset(nextX, nextY);
        applyOffset(clamped.x, clamped.y);
    });

    handle.addEventListener('pointerup', stopDragging);
    handle.addEventListener('pointercancel', stopDragging);
    window.addEventListener('resize', () => {
        if (modal.id === 'member-modal' && content.dataset.userMoved !== 'true') {
            setMemberModalDefaultPosition(modal);
            return;
        }
        const clamped = clampOffset(Number(content.dataset.offsetX || 0), Number(content.dataset.offsetY || 0));
        applyOffset(clamped.x, clamped.y);
    });

    modal.dataset.dragReady = 'true';
}

function setMemberModalDefaultPosition(modal) {
    if (!modal) return;
    const content = modal.querySelector('.modal-content');
    if (!content) return;

    if (window.innerWidth < 1100) {
        content.style.setProperty('--modal-offset-x', '0px');
        content.style.setProperty('--modal-offset-y', '0px');
        content.dataset.offsetX = '0';
        content.dataset.offsetY = '0';
        content.dataset.userMoved = 'false';
        return;
    }

    const contentRect = content.getBoundingClientRect();
    const maxX = Math.max(0, (window.innerWidth - contentRect.width) / 2 - 28);
    const preferredX = Math.round(maxX * 0.72);
    content.style.setProperty('--modal-offset-x', `${preferredX}px`);
    content.style.setProperty('--modal-offset-y', '0px');
    content.dataset.offsetX = String(preferredX);
    content.dataset.offsetY = '0';
    content.dataset.userMoved = 'false';
}

async function handleChangePassword() {
    const statusEl = document.getElementById('security-password-status');
    const currentPasswordInput = document.getElementById('security-current-password');
    const newPasswordInput = document.getElementById('security-new-password');
    const confirmPasswordInput = document.getElementById('security-confirm-password');
    const submitButton = document.getElementById('btn-change-password');

    const currentPassword = currentPasswordInput?.value || '';
    const newPassword = newPasswordInput?.value || '';
    const confirmPassword = confirmPasswordInput?.value || '';

    if (!currentPassword || !newPassword || !confirmPassword) {
        if (statusEl) statusEl.textContent = '\u8bf7\u586b\u5199\u5f53\u524d\u5bc6\u7801\u3001\u65b0\u5bc6\u7801\u548c\u786e\u8ba4\u5bc6\u7801';
        return;
    }
    if (newPassword !== confirmPassword) {
        if (statusEl) statusEl.textContent = '\u4e24\u6b21\u8f93\u5165\u7684\u65b0\u5bc6\u7801\u4e0d\u4e00\u81f4';
        return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
        if (statusEl) statusEl.textContent = '\u65b0\u5bc6\u7801\u81f3\u5c11 8 \u4f4d\uff0c\u4e14\u9700\u5305\u542b\u5b57\u6bcd\u548c\u6570\u5b57';
        return;
    }

    if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = '\u4fdd\u5b58\u4e2d...';
    }

    try {
        const resp = await fetch(`${API_BASE}/auth/change-password`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${localStorage.getItem('emapdown_token') || ''}`
            },
            body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
        });
        const data = await resp.json();
        if (!resp.ok) {
            throw new Error(localizeApiMessage(data.error, '\u4fee\u6539\u5bc6\u7801\u5931\u8d25'));
        }

        localStorage.setItem('emapdown_token', data.token);
        if (statusEl) statusEl.textContent = localizeApiMessage(data.message, '\u5bc6\u7801\u4fee\u6539\u6210\u529f');
        currentPasswordInput.value = '';
        newPasswordInput.value = '';
        confirmPasswordInput.value = '';
        await checkAuth();
    } catch (error) {
        if (statusEl) statusEl.textContent = error.message || '\u4fee\u6539\u5bc6\u7801\u5931\u8d25';
    } finally {
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = '\u4fdd\u5b58\u5bc6\u7801';
        }
    }
}

async function handleSendEmailCode() {
    const statusEl = document.getElementById('security-email-status');
    const emailInput = document.getElementById('security-email');
    const codeInput = document.getElementById('security-email-code');
    const submitButton = document.getElementById('btn-send-email-code');
    const email = emailInput?.value.trim() || '';

    if (!email) {
        if (statusEl) statusEl.textContent = '\u8bf7\u8f93\u5165\u90ae\u7bb1\u5730\u5740';
        return;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(email)) {
        if (statusEl) statusEl.textContent = '\u90ae\u7bb1\u683c\u5f0f\u4e0d\u6b63\u786e';
        return;
    }

    if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = '\u53d1\u9001\u4e2d...';
    }

    try {
        const resp = await fetch(`${API_BASE}/auth/request-email-verification`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${localStorage.getItem('emapdown_token') || ''}`
            },
            body: JSON.stringify({ email })
        });
        const data = await resp.json();
        if (!resp.ok) {
            throw new Error(localizeApiMessage(data.error, '\u53d1\u9001\u9a8c\u8bc1\u7801\u5931\u8d25'));
        }

        const previewSuffix = data.verificationCodePreview
            ? ` \u9884\u89c8\u9a8c\u8bc1\u7801\uff1a${data.verificationCodePreview}`
            : '';
        if (statusEl) {
            statusEl.textContent = `\u5171 ${waybackVintages.length} \u4e2a\u5f71\u50cf\u7248\u672c`;
        }
        if (codeInput) codeInput.focus();
        await checkAuth();
    } catch (error) {
        if (statusEl) statusEl.textContent = error.message || '\u53d1\u9001\u9a8c\u8bc1\u7801\u5931\u8d25';
    } finally {
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = '\u53d1\u9001\u9a8c\u8bc1\u7801';
        }
    }
}

async function handleVerifyEmail() {
    const statusEl = document.getElementById('security-email-status');
    const codeInput = document.getElementById('security-email-code');
    const submitButton = document.getElementById('btn-verify-email');
    const code = codeInput?.value.trim() || '';

    if (!code) {
        if (statusEl) statusEl.textContent = '\u8bf7\u8f93\u5165\u9a8c\u8bc1\u7801';
        return;
    }

    if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = '\u9a8c\u8bc1\u4e2d...';
    }

    try {
        const resp = await fetch(`${API_BASE}/auth/verify-email`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${localStorage.getItem('emapdown_token') || ''}`
            },
            body: JSON.stringify({ code })
        });
        const data = await resp.json();
        if (!resp.ok) {
            throw new Error(localizeApiMessage(data.error, '\u90ae\u7bb1\u9a8c\u8bc1\u5931\u8d25'));
        }

        if (statusEl) statusEl.textContent = localizeApiMessage(data.message, '\u90ae\u7bb1\u9a8c\u8bc1\u6210\u529f');
        if (codeInput) codeInput.value = '';
        await checkAuth();
    } catch (error) {
        if (statusEl) statusEl.textContent = error.message || '\u90ae\u7bb1\u9a8c\u8bc1\u5931\u8d25';
    } finally {
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = '\u9a8c\u8bc1\u90ae\u7bb1';
        }
    }
}

function bindAccountEvents() {
    const memberModal = document.getElementById('member-modal');
    const memberTitle = memberModal?.querySelector('.modal-header h2');
    if (memberTitle) memberTitle.textContent = '\u672c\u5730\u7248';
    enableDraggableModal(memberModal);

    const memberButton = document.getElementById('btn-open-member');
    if (memberButton) {
        const currentName = state.user?.username || '\u672c\u5730\u7248';
        memberButton.innerHTML = getAccountButtonMarkup(state.user || createLocalDesktopUser());
        memberButton.title = currentName;
        memberButton.addEventListener('click', () => openAboutModal());
    }

    const logo = document.querySelector('.logo');
    if (logo) logo.addEventListener('click', () => openAboutModal());

    document.getElementById('btn-open-about')?.addEventListener('click', openAboutModal);
    document.getElementById('close-about')?.addEventListener('click', hideAboutModal);
    document.getElementById('btn-about-close')?.addEventListener('click', hideAboutModal);
    document.getElementById('btn-about-support')?.addEventListener('click', () => {
        hideAboutModal();
        openSupportCenter();
    });
    document.getElementById('about-modal')?.addEventListener('click', (event) => {
        if (event.target?.id === 'about-modal') {
            hideAboutModal();
        }
    });

    const supportModal = document.getElementById('support-modal');
    const supportButton = document.getElementById('btn-open-support');
    if (supportButton) supportButton.addEventListener('click', () => openSupportCenter());
    document.getElementById('close-support')?.addEventListener('click', () => {
        supportModal?.classList.add('hidden');
    });
    supportModal?.addEventListener('click', (event) => {
        if (event.target === supportModal) {
            supportModal.classList.add('hidden');
        }
    });

    document.getElementById('btn-copy-support-wechat')?.addEventListener('click', async () => {
        const button = document.getElementById('btn-copy-support-wechat');
        const originalText = '\u590d\u5236\u5fae\u4fe1\u53f7';
        try {
            await navigator.clipboard.writeText(SUPPORT_WECHAT_ID);
            if (button) button.textContent = '\u5df2\u590d\u5236';
        } catch {
            alert('\u590d\u5236\u5fae\u4fe1\u53f7\u5931\u8d25');
        } finally {
            window.setTimeout(() => {
                if (button) button.textContent = originalText;
            }, 1200);
        }
    });

    document.getElementById('btn-copy-official-account')?.addEventListener('click', async () => {
        const button = document.getElementById('btn-copy-official-account');
        const originalText = '\u590d\u5236\u516c\u4f17\u53f7\u540d\u79f0';
        try {
            await navigator.clipboard.writeText(SUPPORT_OFFICIAL_ACCOUNT_NAME);
            if (button) button.textContent = '\u5df2\u590d\u5236';
        } catch {
            alert('\u590d\u5236\u516c\u4f17\u53f7\u540d\u79f0\u5931\u8d25');
        } finally {
            window.setTimeout(() => {
                if (button) button.textContent = originalText;
            }, 1200);
        }
    });

    memberModal?.classList.add('hidden');
    document.getElementById('btn-open-admin')?.classList.add('hidden');
}
function bindAuthEventsLegacy() {
    return bindAuthEventsV2();
}

function bindAuthEventsV2() {
    const authModal = document.getElementById('auth-modal');
    const appContainer = document.getElementById('app');
    const userSpan = document.getElementById('current-username');
    const errorDiv = document.getElementById('auth-error');
    const usernameInput = document.getElementById('auth-username');
    const emailGroup = document.getElementById('auth-email-group');
    const emailInput = document.getElementById('auth-email');
    const passwordInput = document.getElementById('auth-password');
    const passwordConfirmInput = document.getElementById('auth-password-confirm');
    const loginButton = document.getElementById('btn-login');
    const showRegisterButton = document.getElementById('btn-show-register');
    const showResetButton = document.getElementById('btn-show-reset');
    const registerButton = document.getElementById('btn-register');
    const cancelRegisterButton = document.getElementById('btn-cancel-register');
    const registerFields = document.getElementById('auth-register-fields');
    const registerActions = [registerButton, cancelRegisterButton];
    const secondaryActions = authModal?.querySelector('.auth-secondary-actions');
    const resetPanel = document.getElementById('auth-reset-panel');
    const resetCodeInput = document.getElementById('auth-reset-code');
    const resetPasswordInput = document.getElementById('auth-reset-password');
    const resetPasswordConfirmInput = document.getElementById('auth-reset-password-confirm');
    const requestResetEmailButton = document.getElementById('btn-request-reset-email');
    const resetPasswordButton = document.getElementById('btn-reset-password');
    const cancelResetButton = document.getElementById('btn-cancel-reset');
    const logoutButton = document.getElementById('btn-logout');

    if (!authModal || !appContainer) return;

    let authMode = 'login';

    const showAuthMessage = (message, type = 'error') => {
        if (!errorDiv) return;
        errorDiv.removeAttribute('style');
        errorDiv.textContent = message || '';
        if (type === 'success') {
            errorDiv.style.color = '#52c41a';
            errorDiv.style.borderColor = '#b7eb8f';
            errorDiv.style.background = '#f6ffed';
        }
        errorDiv.classList.remove('hidden');
    };

    const clearAuthMessage = () => {
        if (!errorDiv) return;
        errorDiv.removeAttribute('style');
        errorDiv.textContent = '';
        errorDiv.classList.add('hidden');
    };

    const setButtonLoading = (button, loading, loadingText) => {
        if (!button) return;
        if (!button.dataset.defaultText) {
            button.dataset.defaultText = button.textContent || '';
        }
        button.disabled = loading;
        button.textContent = loading ? loadingText : button.dataset.defaultText;
    };

    const validatePassword = (password) => password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);

    const setAuthMode = (mode) => {
        authMode = mode;
        clearAuthMessage();

        const isRegister = mode === 'register';
        const isReset = mode === 'reset';
        const passwordGroup = passwordInput?.closest('.input-group');

        secondaryActions?.classList.toggle('hidden', isRegister || isReset);
        loginButton?.classList.toggle('hidden', isRegister || isReset);
        emailGroup?.classList.toggle('hidden', !isRegister);
        registerFields?.classList.toggle('hidden', !isRegister);
        registerActions.forEach((element) => element?.classList.toggle('hidden', !isRegister));
        resetPanel?.classList.toggle('hidden', !isReset);
        passwordGroup?.classList.toggle('hidden', isReset);

        if (emailInput) emailInput.required = isRegister;
        if (passwordConfirmInput) passwordConfirmInput.required = isRegister;
        if (passwordInput) passwordInput.autocomplete = isRegister ? 'new-password' : 'current-password';
        if (usernameInput) {
            usernameInput.placeholder = isRegister ? 'Username' : 'Username or email';
        }
    };

    const finishAuth = async (data, successMessage = '') => {
        localStorage.setItem('emapdown_token', data.token);
        if (userSpan) userSpan.textContent = data.username;
        clearAuthMessage();
        if (successMessage) {
            showAuthMessage(successMessage, 'success');
        }
        authModal.classList.add('hidden');
        appContainer.classList.remove('hidden');
        logoutButton?.classList.remove('hidden');
        const isVerified = await checkAuth();
        if (isVerified) {
            initAppAfterAuth();
        }
    };

    const submitAuth = async (mode) => {
        const username = usernameInput?.value.trim() || '';
        const email = emailInput?.value.trim() || '';
        const password = passwordInput?.value || '';
        const passwordConfirm = passwordConfirmInput?.value || '';
        const isRegister = mode === 'register';
        const activeButton = isRegister ? registerButton : loginButton;

        if (!username || !password) {
            showAuthMessage('Please enter username and password.');
            return;
        }
        if (isRegister) {
            if (!email) {
                showAuthMessage('Please enter a registration email.');
                return;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                showAuthMessage('Invalid email format.');
                return;
            }
            if (!passwordConfirm) {
                showAuthMessage('Please confirm your password.');
                return;
            }
            if (password !== passwordConfirm) {
                showAuthMessage('The two password entries do not match.');
                return;
            }
            if (!validatePassword(password)) {
                showAuthMessage('\u5bc6\u7801\u81f3\u5c11 8 \u4f4d\uff0c\u4e14\u9700\u5305\u542b\u5b57\u6bcd\u548c\u6570\u5b57\u3002');
                return;
            }
        }

        clearAuthMessage();
        setButtonLoading(activeButton, true, isRegister ? '\u6ce8\u518c\u4e2d...' : '\u767b\u5f55\u4e2d...');

        try {
            const { response: res, data } = await fetchApiJson(`${API_BASE}/auth/${isRegister ? 'register' : 'login'}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, email, password })
            });
            if (!res.ok) {
                throw new Error(localizeApiMessage(data.error, isRegister ? 'Registration failed' : 'Login failed'));
            }
            await finishAuth(data, isRegister ? 'Registration succeeded. Signed in automatically.' : '');
        } catch (error) {
            showAuthMessage(error.message || 'Network error, please try again later.');
        } finally {
            setButtonLoading(activeButton, false, '');
        }
    };

    const requestPasswordResetEmail = async () => {
        const account = usernameInput?.value.trim() || emailInput?.value.trim() || '';
        if (!account) {
            showAuthMessage('Please enter your username or verified email first.');
            return;
        }

        clearAuthMessage();
        setButtonLoading(requestResetEmailButton, true, '\u53d1\u9001\u4e2d...');
        try {
            const { response: res, data } = await fetchApiJson(`${API_BASE}/auth/request-password-reset-email`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ account })
            });
            if (!res.ok) {
                throw new Error(localizeApiMessage(data.error, 'Failed to request a reset code'));
            }
            showAuthMessage(localizeApiMessage(data.message, 'If the account exists and has a verified email, a reset code has been sent.'), 'success');
        } catch (error) {
            showAuthMessage(error.message || 'Failed to request a reset code');
        } finally {
            setButtonLoading(requestResetEmailButton, false, '');
        }
    };

    const submitPasswordReset = async () => {
        const username = usernameInput?.value.trim() || emailInput?.value.trim() || '';
        const resetCode = resetCodeInput?.value.trim() || '';
        const newPassword = resetPasswordInput?.value || '';
        const confirmPassword = resetPasswordConfirmInput?.value || '';

        if (!username || !resetCode || !newPassword || !confirmPassword) {
            showAuthMessage('Please enter username, reset code, and the new password twice.');
            return;
        }
        if (newPassword !== confirmPassword) {
            showAuthMessage('The new password entries do not match.');
            return;
        }
        if (!validatePassword(newPassword)) {
            showAuthMessage('The new password must be at least 8 characters and include letters and numbers.');
            return;
        }

        clearAuthMessage();
        setButtonLoading(resetPasswordButton, true, '\u91cd\u7f6e\u4e2d...');
        try {
            const { response: res, data } = await fetchApiJson(`${API_BASE}/auth/reset-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username,
                    resetCode,
                    newPassword,
                    confirmPassword
                })
            });
            if (!res.ok) {
                throw new Error(localizeApiMessage(data.error, '\u91cd\u7f6e\u5bc6\u7801\u5931\u8d25'));
            }

            resetCodeInput.value = '';
            resetPasswordInput.value = '';
            resetPasswordConfirmInput.value = '';
            if (passwordInput) passwordInput.value = '';
            setAuthMode('login');
            showAuthMessage(localizeApiMessage(data.message, '\u5bc6\u7801\u91cd\u7f6e\u6210\u529f\uff0c\u8bf7\u4f7f\u7528\u65b0\u5bc6\u7801\u767b\u5f55\u3002'), 'success');
        } catch (error) {
            showAuthMessage(error.message || '\u91cd\u7f6e\u5bc6\u7801\u5931\u8d25');
        } finally {
            setButtonLoading(resetPasswordButton, false, '');
        }
    };

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            hidePointsRequiredPrompt();
            if (!authModal.classList.contains('hidden') && authMode !== 'login') {
                setAuthMode('login');
            }
        }
    });

    [usernameInput, passwordInput].forEach((input) => {
        input?.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            if (authMode === 'login') {
                submitAuth('login');
            }
        });
    });

    [emailInput, passwordConfirmInput].forEach((input) => {
        input?.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            if (authMode === 'register') {
                submitAuth('register');
            }
        });
    });

    [resetCodeInput, resetPasswordInput, resetPasswordConfirmInput].forEach((input) => {
        input?.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            if (authMode === 'reset') {
                submitPasswordReset();
            }
        });
    });

    showRegisterButton?.addEventListener('click', () => setAuthMode('register'));
    showResetButton?.addEventListener('click', () => setAuthMode('reset'));
    cancelRegisterButton?.addEventListener('click', () => setAuthMode('login'));
    cancelResetButton?.addEventListener('click', () => setAuthMode('login'));
    loginButton?.addEventListener('click', () => submitAuth('login'));
    registerButton?.addEventListener('click', () => submitAuth('register'));
    requestResetEmailButton?.addEventListener('click', requestPasswordResetEmail);
    resetPasswordButton?.addEventListener('click', submitPasswordReset);
    logoutButton?.addEventListener('click', () => {
        localStorage.removeItem('emapdown_token');
        authModal.classList.remove('hidden');
        appContainer.classList.add('hidden');
    });

    setAuthMode('login');
}

document.addEventListener('DOMContentLoaded', async () => {
    try {
        if (!isLocalOnlyMode()) {
            bindAuthEventsV2();
        }
        bindAccountEvents();
        normalizeStaticCopy();
        state.runtimeInfo.serverUrl = isLocalOnlyMode() ? '' : (REMOTE_BASE || API_BASE);
        state.runtimeInfo.localMode = isLocalOnlyMode();

        if (window.electronAPI) {
            console.log('[Electron] Native API detected');
            document.body.classList.add('is-electron');
            document.getElementById('setting-local-path-group')?.classList.remove('hidden');

            try {
                const defaultPath = await withTimeout(window.electronAPI.getAppPath(), STARTUP_STEP_TIMEOUT_MS, 'getAppPath');
                state.settings.localPath = defaultPath;
                document.getElementById('setting-local-path').value = defaultPath;
            } catch (error) {
                console.warn('[Electron] Failed to get default path:', error);
            }

            document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
                window.electronAPI.toggleFullscreen();
            });

            try {
                const runtimeInfo = await withTimeout(window.electronAPI.getRuntimeInfo(), STARTUP_STEP_TIMEOUT_MS, 'getRuntimeInfo');
                if (runtimeInfo) {
                    state.runtimeInfo = { ...state.runtimeInfo, ...runtimeInfo };
                    applyRuntimeServerUrl(runtimeInfo.serverUrl);
                    updateAboutModal();
                }
            } catch (error) {
                console.warn('[Electron] Failed to load runtime info:', error);
            }

            window.electronAPI.onStitchProgress((data) => {
                const stitchGroup = document.getElementById('stitch-progress-group');
                const stitchFill = document.getElementById('stitch-progress-fill');
                const stitchText = document.getElementById('stitch-progress-text');
                const statusText = document.querySelector('.status-success');

                if (stitchGroup) stitchGroup.classList.remove('hidden');
                if (stitchFill) stitchFill.style.width = `${data.percent}%`;
                if (stitchText) stitchText.textContent = `${data.percent}%`;
                if (state.activeTaskId) {
                    upsertTaskRecord({
                        id: state.activeTaskId,
                        stitch: { status: 'running', progress: data.percent }
                    });
                }

                if (statusText) {
                    if (data.status === 'scanning') statusText.textContent = `Scanning tiles for stitching... (${data.percent}%)`;
                    else if (data.status === 'scanned') statusText.textContent = 'Scan complete, preparing stitched output...';
                    else if (data.status === 'saving') statusText.textContent = 'Saving stitched output...';
                }
            });
        } else {
            const fsBtn = document.getElementById('btn-fullscreen');
            if (fsBtn) fsBtn.style.display = 'none';
        }

        updateAboutModal();
        const isAuthed = await checkAuth();
        if (isAuthed) {
            initAppAfterAuth();
        }
    } catch (error) {
        console.error('[App] Initialization failed:', error);
        if (isLocalOnlyMode()) {
            document.getElementById('auth-modal')?.classList.add('hidden');
            document.getElementById('app')?.classList.remove('hidden');
        } else {
            document.getElementById('auth-modal')?.classList.remove('hidden');
            document.getElementById('app')?.classList.add('hidden');
        }
    } finally {
        hideBootScreen();
    }
});
function initMap() {
    // Center roughly on Beijing
    state.map = L.map('map', {
        zoomControl: false,
        attributionControl: false
    }).setView([39.9, 116.4], 9);

    L.control.zoom({ position: 'topleft' }).addTo(state.map);
    L.control.attribution({ position: 'bottomleft' }).addTo(state.map);

    // Layer group for drawing
    state.drawLayer = L.featureGroup().addTo(state.map);

    // Auto-update Smart Filter when map moves (if enabled)
    state.map.on('moveend', () => {
        if (state.currentProvider && state.currentProvider.isWayback && isWaybackLocalFilter) {
            if (window.waybackFilterTimeout) clearTimeout(window.waybackFilterTimeout);
            window.waybackFilterTimeout = setTimeout(() => {
                toggleWaybackLocalFilter(true); // force refresh
            }, 800);
        }
    });

    state.map.on('zoomend', () => {
        updateZoomDisplay();
    });
    updateZoomDisplay();
}

function formatResolution(res, showFullUnit = true) {
    if (res >= 1000) return `${(res / 1000).toFixed(2)}${showFullUnit ? ' km/px' : 'km'}`;
    return `${res.toFixed(2)}${showFullUnit ? ' m/px' : 'm'}`;
}

function updateZoomDisplay() {
    if (!state.map) return;
    const zoom = state.map.getZoom();
    const center = state.map.getCenter();
    const display = document.getElementById('map-zoom-display');
    if (display) {
        const res = getResolution(center.lat, Math.floor(zoom));
        display.textContent = `Lvl: ${Math.floor(zoom)} (${formatResolution(res)})`;
    }
}

function initSidebar() {
    const container = document.getElementById('provider-list');
    const groups = getProvidersByGroup();

    for (const [groupId, providers] of Object.entries(groups)) {
        const groupEl = document.createElement('div');
        groupEl.className = 'provider-group';

        const title = document.createElement('div');
        title.className = 'provider-group-title';
        title.innerHTML = `
            <span>${GROUP_LABELS[groupId] || groupId}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M6 9l6 6 6-6"/>
            </svg>
        `;
        
        title.addEventListener('click', () => {
            groupEl.classList.toggle('collapsed');
        });
        
        groupEl.appendChild(title);

        for (const p of providers) {
            const el = document.createElement('div');
            el.className = 'provider-item';
            el.id = `provider-${p.id}`;
            el.innerHTML = `
        <div class="provider-icon">${p.name.substring(0, 1)}</div>
        <span>${p.name}</span>
      `;
            el.addEventListener('click', () => setProvider(p));
            groupEl.appendChild(el);
        }
        container.appendChild(groupEl);
    }
}

// Map layer instance
let currentTileLayer = null;

// Variables for ESRI Wayback Timeline
let waybackVintages = [];
let waybackAllVintages = [];
let isWaybackLocalFilter = false;
let waybackCurrentConfig = null;
let waybackPlayInterval = null;
let isWaybackPlaying = false;
let isSwipeModeActive = false;
let hasInitializedAppShell = false;

function getDefaultProviderForBoot() {
    const providers = getAllProviders();
    const preferredIds = ['gaode_satellite', 'google_satellite', 'esri_satellite', 'osm_standard'];
    for (const id of preferredIds) {
        const match = providers.find((item) => item.id === id);
        if (match) return match;
    }
    return providers[0] || null;
}

function initAppAfterAuth() {
    loadPersistedTasks();
    renderTaskList();

    if (!hasInitializedAppShell) {
        ensureSmartBrowseCacheLoaded();
        if (!state.map) {
            initMap();
        }
        const providerList = document.getElementById('provider-list');
        if (providerList) {
            providerList.innerHTML = '';
            initSidebar();
        }
        initEventListeners();
        hasInitializedAppShell = true;
    } else if (!document.getElementById('provider-list')?.childElementCount) {
        initSidebar();
    }

    const nextProvider = state.currentProvider || getDefaultProviderForBoot();
    if (nextProvider) {
        setProvider(nextProvider);
    }

    window.setTimeout(() => {
        state.map?.invalidateSize();
    }, 0);
}


function attachSmartBrowseFallback(layer, provider, browseModeOverride, version) {
    if (!isSmartBrowseProvider(provider) || browseModeOverride !== 'direct') {
        return;
    }

    let tileLoadCount = 0;
    let tileErrorCount = 0;
    let finished = false;

    const cleanup = () => {
        layer.off('tileload', onTileLoad);
        layer.off('tileerror', onTileError);
        window.clearTimeout(timerId);
    };

    const fallbackToProxy = () => {
        if (finished) {
            return;
        }
        finished = true;
        cleanup();
        if (version !== state.browseStrategy.version || state.currentProvider?.id !== provider.id || currentTileLayer !== layer) {
            return;
        }

        setSmartBrowseCacheEntry(provider, 'proxy', 'tile-error-fallback');
        renderStandardProviderLayer(provider, version, 'proxy');
    };

    const onTileLoad = () => {
        tileLoadCount += 1;
        if (tileLoadCount > 0) {
            finished = true;
            cleanup();
        }
    };

    const onTileError = () => {
        tileErrorCount += 1;
        if (tileLoadCount === 0 && tileErrorCount >= SMART_BROWSE_FALLBACK_TILE_ERRORS) {
            fallbackToProxy();
        }
    };

    const timerId = window.setTimeout(() => {
        finished = true;
        cleanup();
    }, SMART_BROWSE_MONITOR_WINDOW_MS);

    layer.on('tileload', onTileLoad);
    layer.on('tileerror', onTileError);
}

async function maybeUpgradeSmartBrowseLayer(provider, currentMode, version) {
    if (!isSmartBrowseProvider(provider)) {
        return;
    }

    const cacheEntry = getSmartBrowseCacheEntry(provider);
    if (cacheEntry && isSmartBrowseCacheFresh(cacheEntry)) {
        return;
    }

    const resolvedMode = await probeSmartBrowseMode(provider);
    if (version !== state.browseStrategy.version || state.currentProvider?.id !== provider.id) {
        return;
    }

    if (resolvedMode !== currentMode) {
        renderStandardProviderLayer(provider, version, resolvedMode);
    }
}

function renderStandardProviderLayer(provider, version, browseModeOverride = null) {
    if (currentTileLayer) {
        state.map.removeLayer(currentTileLayer);
    }

    const CustomLayer = L.TileLayer.extend({
        getTileUrl: function (coords) {
            return buildTileUrl(
                provider,
                coords.x,
                coords.y,
                coords.z,
                { tianditu: state.settings.tiandituToken },
                {
                    apiBase: API_BASE,
                    intent: 'browse',
                    networkModeOverride: browseModeOverride
                }
            );
        }
    });

    currentTileLayer = new CustomLayer('', {
        maxZoom: provider.maxZoom,
        attribution: provider.attribution
    }).addTo(state.map);

    attachSmartBrowseFallback(currentTileLayer, provider, browseModeOverride, version);
}

function setProvider(provider) {
    state.currentProvider = provider;
    state.browseStrategy.version += 1;
    const providerVersion = state.browseStrategy.version;

    // Clear playback if leaving or switching
    if (isWaybackPlaying) {
        toggleWaybackPlay();
    }

    // Update UI
    document.querySelectorAll('.provider-item').forEach(el => el.classList.remove('active'));
    const activeEl = document.getElementById(`provider-${provider.id}`);
    if (activeEl) activeEl.classList.add('active');

    document.getElementById('current-provider-name').textContent = provider.name;

    // Handle ESRI Wayback Timeline
    const timelineEl = document.getElementById('wayback-swipe-container');
    const sourceMax = provider.maxZoom || 18;
    const zMaxInput = document.getElementById('zoom-max');
    if (zMaxInput) {
        zMaxInput.max = sourceMax;
        if (parseInt(zMaxInput.value) > sourceMax) {
            zMaxInput.value = sourceMax;
        }
    }

    if (state.map) {
        state.map.setMaxZoom(sourceMax);
        if (state.map.getZoom() > sourceMax) {
            state.map.setZoom(sourceMax);
        }
    }

    if (provider.isWayback) {
        timelineEl.classList.remove('hidden');
        if (state.map) {
            if (currentTileLayer) state.map.removeLayer(currentTileLayer);
        }

        if (waybackVintages.length === 0) {
            initWaybackTimeline();
        } else {
            if (waybackLeftLayer && !state.map.hasLayer(waybackLeftLayer)) state.map.addLayer(waybackLeftLayer);
            if (waybackRightLayer && !state.map.hasLayer(waybackRightLayer)) state.map.addLayer(waybackRightLayer);
        }
        updateSelectionInfo();
        return; // Layer creation is handled by swipe comparison
    } else {
        timelineEl.classList.add('hidden');
        if (waybackLeftLayer && state.map.hasLayer(waybackLeftLayer)) state.map.removeLayer(waybackLeftLayer);
        if (waybackRightLayer && state.map.hasLayer(waybackRightLayer)) state.map.removeLayer(waybackRightLayer);
    }

    const initialBrowseMode = getInitialBrowseMode(provider);
    renderStandardProviderLayer(provider, providerVersion, initialBrowseMode);
    void maybeUpgradeSmartBrowseLayer(provider, initialBrowseMode, providerVersion);

    updateSelectionInfo();
}
async function initWaybackTimeline() {
    const dateEl = document.getElementById('timeline-current-date');
    dateEl.textContent = '\u6b63\u5728\u52a0\u8f7d\u5386\u53f2\u5f71\u50cf...';

    try {
        const CACHE_KEY = 'wayback_config_cache';
        const CACHE_TTL = 24 * 60 * 60 * 1000;
        let config = null;

        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) {
            try {
                const parsed = JSON.parse(cached);
                if (parsed.ts && Date.now() - parsed.ts < CACHE_TTL) {
                    config = parsed.data;
                    dateEl.textContent = '\u5386\u53f2\u5f71\u50cf\uff08\u5df2\u4f7f\u7528\u672c\u5730\u7f13\u5b58\uff09';
                }
            } catch (e) {
            }
        }

        if (!config) {
            dateEl.textContent = '\u6b63\u5728\u83b7\u53d6\u5386\u53f2\u5f71\u50cf\u914d\u7f6e...';
            const res = await fetch(`${WAYBACK_CONFIG_BASE}/waybackconfig.json`);
            if (!res.ok) throw new Error('Failed to fetch wayback config');
            config = await res.json();
            try {
                localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: config }));
            } catch (e) {
            }
        }

        waybackAllVintages = Object.keys(config)
            .filter(key => !isNaN(+key))
            .map(key => {
                const releaseNum = +key;
                const item = config[releaseNum];
                if (!item || !item.itemTitle || !item.itemURL) return null;

                const match = item.itemTitle.match(/Wayback (\d{4}-\d{2}-\d{2})/);
                const dateStr = match ? match[1] : null;
                if (!dateStr) return null;

                return {
                    id: releaseNum,
                    dateStr,
                    timestamp: new Date(dateStr).getTime(),
                    itemURL: item.itemURL
                };
            })
            .filter(v => v && !isNaN(v.timestamp))
            .sort((a, b) => a.timestamp - b.timestamp);

        if (waybackAllVintages.length > 0) {
            waybackVintages = [...waybackAllVintages];
            renderDateList();

            const filterBtn = document.getElementById('btn-timeline-local');
            if (filterBtn) {
                filterBtn.disabled = false;
                filterBtn.onclick = toggleWaybackLocalFilter;
            }

            const swipeBtn = document.getElementById('btn-timeline-swipe');
            if (swipeBtn) {
                swipeBtn.onclick = toggleWaybackSwipeMode;
                if (isSwipeModeActive) {
                    swipeBtn.classList.add('active');
                    document.getElementById('wayback-swipe-container').classList.add('swipe-mode-active');
                    document.getElementById('wayback-panel-left').querySelector('.wayback-side-label').textContent = '\u53cc\u5c4f\u5bf9\u6bd4';
                } else {
                    swipeBtn.classList.remove('active');
                    document.getElementById('wayback-swipe-container').classList.remove('swipe-mode-active');
                    document.getElementById('wayback-panel-left').querySelector('.wayback-side-label').textContent = '\u5de6\u4fa7\u5f71\u50cf';
                }
            }

            initWaybackRangeSlider();
            toggleWaybackLocalFilter();
        } else {
            dateEl.textContent = '\u672a\u627e\u5230\u53ef\u7528\u7684\u5386\u53f2\u5f71\u50cf';
        }
    } catch (err) {
        console.error(err);
        dateEl.textContent = '\u5386\u53f2\u5f71\u50cf\u52a0\u8f7d\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5';
    }
}

let waybackLeftLayer = null;
let waybackRightLayer = null;
let waybackLeftId = -1;
let waybackRightId = -1;
let swipePosition = 0.5;
let swipeInitialized = false;

function initSwipeComparison() {
    if (swipeInitialized) return;

    // Create custom panes for ordering and clipping
    if (!state.map.getPane('waybackLeftPane')) {
        state.map.createPane('waybackLeftPane');
        state.map.getPane('waybackLeftPane').style.zIndex = 405;
    }
    if (!state.map.getPane('waybackRightPane')) {
        state.map.createPane('waybackRightPane');
        state.map.getPane('waybackRightPane').style.zIndex = 410;
    }

    const handle = document.getElementById('swipe-handle');
    let isDragging = false;

    // Mouse events
    handle.addEventListener('mousedown', (e) => {
        isDragging = true;
        handle.classList.add('dragging');
        state.map.dragging.disable();
        e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const mapContainer = document.getElementById('map');
        const mapRect = mapContainer.getBoundingClientRect();
        let x = e.clientX - mapRect.left;
        let pct = x / mapRect.width;
        pct = Math.max(0, Math.min(1, pct));
        setSwipePosition(pct);
    });

    document.addEventListener('mouseup', () => {
        if (isDragging) {
            isDragging = false;
            handle.classList.remove('dragging');
            state.map.dragging.enable();
        }
    });

    // Touch events
    handle.addEventListener('touchstart', (e) => {
        isDragging = true;
        handle.classList.add('dragging');
        state.map.dragging.disable();
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
        if (!isDragging) return;
        const touch = e.touches[0];
        const mapContainer = document.getElementById('map');
        const mapRect = mapContainer.getBoundingClientRect();
        let x = touch.clientX - mapRect.left;
        let pct = x / mapRect.width;
        pct = Math.max(0, Math.min(1, pct));
        setSwipePosition(pct);
    });

    document.addEventListener('touchend', () => {
        if (isDragging) {
            isDragging = false;
            handle.classList.remove('dragging');
            state.map.dragging.enable();
        }
    });

    state.map.on('move', updateSwipeClip);
    state.map.on('zoom', updateSwipeClip);

    swipeInitialized = true;
    setSwipePosition(0.5); // Start at 50%
}

function toggleWaybackSwipeMode() {
    isSwipeModeActive = !isSwipeModeActive;
    const btn = document.getElementById('btn-timeline-swipe');
    const container = document.getElementById('wayback-swipe-container');
    const leftPanelHeader = document.querySelector('#wayback-panel-left .wayback-side-label');

    if (isSwipeModeActive) {
        btn.classList.add('active');
        container.classList.add('swipe-mode-active');
        leftPanelHeader.textContent = '\u53cc\u5c4f\u5bf9\u6bd4';
    } else {
        btn.classList.remove('active');
        container.classList.remove('swipe-mode-active');
        leftPanelHeader.textContent = '\u5de6\u4fa7\u5f71\u50cf';
    }

    renderDateList(true); // Full sync of layers and UI
}

function updateSwipeClip() {
    if (!state.map) return;

    if (!isSwipeModeActive) {
        if (waybackLeftLayer && waybackLeftLayer.getContainer()) {
            waybackLeftLayer.getContainer().style.clip = '';
        }
        if (waybackRightLayer && waybackRightLayer.getContainer()) {
            waybackRightLayer.getContainer().style.clip = '';
        }
        const rightPane = state.map.getPane('waybackRightPane');
        if (rightPane) rightPane.style.clipPath = 'none'; // legacy cleanup
        return;
    }

    const nw = state.map.containerPointToLayerPoint([0, 0]);
    const se = state.map.containerPointToLayerPoint(state.map.getSize());
    const clipX = nw.x + (se.x - nw.x) * swipePosition;

    if (waybackLeftLayer && waybackLeftLayer.getContainer()) {
        waybackLeftLayer.getContainer().style.clip = `rect(${nw.y}px, ${clipX}px, ${se.y}px, ${nw.x}px)`;
    }
    if (waybackRightLayer && waybackRightLayer.getContainer()) {
        waybackRightLayer.getContainer().style.clip = `rect(${nw.y}px, ${se.x}px, ${se.y}px, ${clipX}px)`;
    }
}

function setSwipePosition(pct) {
    swipePosition = pct;
    const handle = document.getElementById('swipe-handle');
    if (handle) {
        handle.style.left = `${pct * 100}%`;
    }
    updateSwipeClip();
}

function renderDateList(updateMap = true) {
    initSwipeComparison();

    const leftList = document.getElementById('wayback-left-list');
    const rightList = document.getElementById('wayback-right-list');
    const statusEl = document.getElementById('timeline-current-date');

    leftList.innerHTML = '';
    rightList.innerHTML = '';
    statusEl.textContent = `\u5171 ${waybackVintages.length} \u4e2a\u5f71\u50cf\u7248\u672c`;

    if (waybackVintages.length === 0) return;

    // Render items in reverse chronological order (newest first)
    const reversed = [...waybackVintages].reverse();
    reversed.forEach((v, i) => {
        const origIdx = waybackVintages.length - 1 - i;

        const createBtn = (clickHandler) => {
            const btn = document.createElement('button');
            btn.className = 'wayback-date-item';
            btn.dataset.releaseId = v.id;
            btn.innerHTML = `<span class="dot"></span><span>${v.dateStr}</span>`;
            btn.addEventListener('click', () => clickHandler(v.id));
            return btn;
        };

        leftList.appendChild(createBtn(selectWaybackLeft));  // Left list controls Left map
        rightList.appendChild(createBtn(selectWaybackRight)); // Right list controls Right map
    });

    // Default: left = latest date, right = older date (Comparison revealing older version)
    if (waybackLeftId === -1 || !waybackVintages.find(v => v.id === waybackLeftId)) {
        const newest = waybackVintages[waybackVintages.length - 1];
        if (newest) waybackLeftId = newest.id;
    }
    if (waybackRightId === -1 || !waybackVintages.find(v => v.id === waybackRightId)) {
        const older = waybackVintages[Math.max(0, waybackVintages.length - 6)];
        if (older) waybackRightId = older.id;
    }

    // Force unique if possible
    if (waybackLeftId === waybackRightId && waybackVintages.length > 1) {
        // Find a different ID for the right side
        const otherVintages = waybackVintages.filter(v => v.id !== waybackLeftId);
        if (otherVintages.length > 0) {
            waybackRightId = otherVintages[0].id;
        }
    }

    if (updateMap) {
        if (isSwipeModeActive) {
            selectWaybackRight(waybackRightId);
        } else {
            // Ensure right layer is removed if swipe is off
            if (waybackRightLayer) {
                state.map.removeLayer(waybackRightLayer);
                waybackRightLayer = null;
            }
        }
        selectWaybackLeft(waybackLeftId); // Main layer (always loaded)
    } else {
        // Just update the active classes in the UI
        const panels = ['wayback-left-list', 'wayback-right-list'];
        panels.forEach(id => {
            const list = document.getElementById(id);
            const activeId = id.includes('left') ? waybackLeftId : waybackRightId;
            list.querySelectorAll('.wayback-date-item').forEach(el => {
                if (parseInt(el.dataset.releaseId) === parseInt(activeId)) el.classList.add('active');
                else el.classList.remove('active');
            });
        });
    }
}

function selectWaybackLeft(releaseId) {
    const vintageInfo = waybackAllVintages.find(v => parseInt(v.id) === parseInt(releaseId));
    if (!vintageInfo) return;

    // Guard: Don't re-create if same layer is already on map
    if (parseInt(waybackLeftId) === parseInt(releaseId) && waybackLeftLayer && state.map.hasLayer(waybackLeftLayer)) {
        return;
    }
    // This function now controls the LEFT List & Left Layer
    waybackLeftId = releaseId;

    // Update UI active state (Left List)
    const leftList = document.getElementById('wayback-left-list');
    leftList.querySelectorAll('.wayback-date-item').forEach(el => el.classList.remove('active'));
    const activeBtn = leftList.querySelector(`[data-release-id="${releaseId}"]`);
    if (activeBtn) {
        activeBtn.classList.add('active');
        activeBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    document.getElementById('wayback-left-date').textContent = `${vintageInfo.dateStr} (#${releaseId})`;

    // Update Map Layer
    if (waybackLeftLayer) {
        state.map.removeLayer(waybackLeftLayer);
    }

    // Left Layer
    waybackLeftLayer = L.tileLayer(`${WAYBACK_TILE_BASE}/tile/${releaseId}/{z}/{y}/{x}`, {
        maxZoom: 19,
        pane: 'waybackLeftPane',
        attribution: `漏 Esri Wayback (${vintageInfo.dateStr})`
    }).addTo(state.map);
    console.log(`[Wayback] Left map set to: ${releaseId}`);

    // Once added, synchronize clip
    updateSwipeClip();
}

function selectWaybackRight(releaseId) {
    const vintageInfo = waybackAllVintages.find(v => parseInt(v.id) === parseInt(releaseId));
    if (!vintageInfo) return;

    // Guard: Don't re-create if same layer is already on map
    if (parseInt(waybackRightId) === parseInt(releaseId) && waybackRightLayer && state.map.hasLayer(waybackRightLayer)) {
        return;
    }
    // This function now controls the RIGHT List & Right Layer
    waybackRightId = releaseId;

    // Update UI active state (Right List)
    const rightList = document.getElementById('wayback-right-list');
    rightList.querySelectorAll('.wayback-date-item').forEach(el => el.classList.remove('active'));
    const activeBtn = rightList.querySelector(`[data-release-id="${releaseId}"]`);
    if (activeBtn) {
        activeBtn.classList.add('active');
        activeBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    document.getElementById('wayback-right-date').textContent = `${vintageInfo.dateStr} (#${releaseId})`;

    // Update Map Layer
    if (waybackRightLayer) {
        state.map.removeLayer(waybackRightLayer);
    }

    // Right Layer
    waybackRightLayer = L.tileLayer(`${WAYBACK_TILE_BASE}/tile/${releaseId}/{z}/{y}/{x}`, {
        maxZoom: 19,
        pane: 'waybackRightPane',
        attribution: `漏 Esri Wayback (${vintageInfo.dateStr})`
    }).addTo(state.map);
    console.log(`[Wayback] Right map set to: ${releaseId}`);

    // Update config using the Left (Main) panel as primary
    waybackCurrentConfig = waybackAllVintages.find(v => parseInt(v.id) === parseInt(waybackLeftId)) || vintageInfo;
    updateSelectionInfo();

    // Once added, synchronize clip
    updateSwipeClip();
}

async function toggleWaybackLocalFilter(forceRefresh = false) {
    const btn = document.getElementById('btn-timeline-local');
    const label = btn.querySelector('span');

    if (isWaybackLocalFilter && forceRefresh !== true) {
        // Turn off
        isWaybackLocalFilter = false;
        btn.classList.remove('active');
        label.textContent = '\u65f6\u95f4\u7b5b\u9009';
        waybackVintages = [...waybackAllVintages];
        renderDateList();
        return;
    }

    if (!state.map) return;
    const center = state.map.getCenter();
    const zoom = Math.floor(Math.min(state.map.getZoom(), 16));

    btn.classList.add('loading');
    label.textContent = '锟斤拷锟斤拷筛选...';

    try {
        const col = Math.floor((center.lng + 180) / 360 * Math.pow(2, zoom));
        const row = Math.floor((1 - Math.log(Math.tan(center.lat * Math.PI / 180) + 1 / Math.cos(center.lat * Math.PI / 180)) / Math.PI) / 2 * Math.pow(2, zoom));

        // Get Time Range from UI
        const startDateStr = document.getElementById('wayback-start-date')?.value;
        const endDateStr = document.getElementById('wayback-end-date')?.value;
        const startTime = startDateStr ? new Date(startDateStr).getTime() : 0;
        const endTime = endDateStr ? new Date(endDateStr).getTime() : Infinity;

        // Step 1: Find the newest vintage WITHIN the selected range to seed the map immediately
        const inRangeVintages = waybackAllVintages.filter(v =>
            v.timestamp >= startTime && v.timestamp <= endTime
        );

        // Use newest in range as seed, or absolute latest if range is empty for fallback
        const seedVintage = inRangeVintages.length > 0 ? inRangeVintages[inRangeVintages.length - 1] : waybackAllVintages[waybackAllVintages.length - 1];

        if (seedVintage) {
            waybackVintages = [seedVintage];
            // Reset active ID to seed to immediately show valid imagery for the requested range
            waybackLeftId = seedVintage.id;
            renderDateList(true); // Loads imagery immediately
        }

        // Step 2: Always start the recursive smart-filter search from the absolute newest end of history (#64001...)
        // This ensures we jump through the entire release chain to find changes that occurred at any time.
        const globalLatestId = waybackAllVintages[waybackAllVintages.length - 1]?.id;

        await fetchTilemapRecursive(globalLatestId, zoom, row, col, (newReleaseId) => {
            // Callback triggered for every new release found
            const vintage = waybackAllVintages.find(v => parseInt(v.id) === parseInt(newReleaseId));
            if (vintage && !waybackVintages.includes(vintage)) {
                // Check time range
                if (vintage.timestamp >= startTime && vintage.timestamp <= endTime) {
                    waybackVintages.push(vintage);
                    // Standardize to oldest-to-newest internally
                    waybackVintages.sort((a, b) => a.timestamp - b.timestamp);
                    isWaybackLocalFilter = true;
                    label.textContent = `锟斤拷筛选锟斤拷 ${waybackVintages.length} 锟斤拷锟芥本...`;
                    renderDateList(false);
                }
            }
        });

        // Final sanitization to ensure ONLY entries within range are kept
        waybackVintages = waybackVintages.filter(v =>
            v.timestamp >= startTime && v.timestamp <= endTime
        );

        if (waybackVintages.length === 0) {
            waybackVintages = [...waybackAllVintages];
            isWaybackLocalFilter = false;
            // No need to throw error, just notify
            label.textContent = '锟斤拷前时锟戒范围锟斤拷没锟叫匡拷锟斤拷影锟斤拷';
            renderDateList(true);
            setTimeout(() => { if (!isWaybackLocalFilter && label) label.textContent = '\u65f6\u95f4\u7b5b\u9009'; }, 3000);
            btn.classList.remove('loading');
            return;
        }

        btn.classList.remove('loading');
        btn.classList.add('active');
        label.textContent = `锟斤拷筛选锟斤拷 ${waybackVintages.length} 锟斤拷锟芥本`;
        renderDateList(true); // Final render ensures final state is correct

    } catch (err) {
        console.error('Filter error:', err);
        btn.classList.remove('loading');
        label.textContent = '筛选失锟斤拷';
        setTimeout(() => { if (!isWaybackLocalFilter && label) label.textContent = '\u65f6\u95f4\u7b5b\u9009'; }, 3000);
    }
}

async function fetchTilemapRecursive(startRelease, zoom, row, col, onResult) {
    const results = [];
    let currentRelease = parseInt(startRelease);
    let failCount = 0;
    const MAX_ITERATIONS = 50;
    let iterations = 0;

    // Helper to get previous release ID
    const getPrevRelease = (id) => {
        const idx = waybackAllVintages.findIndex(v => parseInt(v.id) === parseInt(id));
        return idx > 0 ? parseInt(waybackAllVintages[idx - 1].id) : null;
    };

    while (currentRelease && failCount < 3 && iterations < MAX_ITERATIONS) {
        iterations++;
        try {
            const url = `${WAYBACK_API_BASE}/tilemap/${currentRelease}/${zoom}/${row}/${col}`;
            const res = await fetch(url);
            if (!res.ok || res.status === 204) {
                failCount++;
                currentRelease = getPrevRelease(currentRelease);
                continue;
            }
            failCount = 0;
            const data = await res.json();

            // The Tilemap API returns a grid (e.g., 4x4 or 8x8). 
            // 'data' array contains 1 if the tile changed in this release, 0 otherwise.
            // 'select' array contains the Release ID for each tile in the grid.
            if (data.data && Array.isArray(data.data)) {
                let foundChangeInThisRelease = false;

                for (let i = 0; i < data.data.length; i++) {
                    if (data.data[i] === 1) {
                        const relId = data.select && data.select[i] ? data.select[i] : currentRelease;
                        if (!results.includes(relId)) {
                            results.push(relId);
                            if (onResult) onResult(relId);
                        }
                        foundChangeInThisRelease = true;
                    }
                }

                if (foundChangeInThisRelease) {
                    // Find the oldest release mentioned in this response to continue back from there
                    const minReleaseInResponse = Math.min(...(data.select || [currentRelease]).filter(id => id > 0));
                    currentRelease = getPrevRelease(minReleaseInResponse);
                } else {
                    // No changes in this batch, or the 'select' points to even older ones?
                    // Usually if all data is 0, we can stop or jump way back.
                    // For Wayback, if data is all 0, it means no new imagery since the dawn of time (or start of service)
                    break;
                }
            } else {
                break;
            }
        } catch (e) {
            console.warn('Tilemap fetch error:', e.message);
            failCount++;
            currentRelease = getPrevRelease(currentRelease);
        }
    }
    return results;
}


let searchMarker = null;

async function performSearch(query) {
    const resultsContainer = document.getElementById('search-results');
    const spinner = document.getElementById('search-loading');
    
    spinner.classList.remove('hidden');
    
    try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=10&addressdetails=1`;
        const res = await fetch(url, {
            headers: { 
                'Accept-Language': 'zh-CN,zh;q=0.9',
                'User-Agent': 'EMapDown-Desktop/1.0'
            }
        });
        const data = await res.json();
        
        renderSearchResults(data);
    } catch (err) {
        console.error('Search failed:', err);
    } finally {
        spinner.classList.add('hidden');
    }
}

function renderSearchResults(data) {
    const container = document.getElementById('search-results');
    container.innerHTML = '';
    
    if (data.length === 0) {
        container.innerHTML = '<div class="search-result-item" style="cursor:default; color:var(--text-muted); font-size: 13px;">未锟揭碉拷匹锟斤拷锟斤拷</div>';
    } else {
        data.forEach(item => {
            const el = document.createElement('div');
            el.className = 'search-result-item';
            
            const displayName = item.display_name;
            const parts = displayName.split(',');
            const name = parts[0];
            const address = parts.slice(1).join(',').trim();
            
            el.innerHTML = `
                <span class="search-result-name">${name}</span>
                <span class="search-result-address">${address || '\u5730\u5740\u8be6\u60c5'}</span>
            `;
            
            el.addEventListener('click', () => {
                const lat = parseFloat(item.lat);
                const lon = parseFloat(item.lon);
                
                state.map.flyTo([lat, lon], 16);
                
                if (searchMarker) state.map.removeLayer(searchMarker);
                searchMarker = L.marker([lat, lon]).addTo(state.map);
                searchMarker.bindPopup(`<b>${name}</b><br>${address || ''}`).openPopup();
                
                container.classList.add('hidden');
                document.getElementById('map-search-input').value = name;
            });
            container.appendChild(el);
        });
    }
    
    container.classList.remove('hidden');
}

// Variables for drawing rectangle
let isDrawing = false;
let startPoint = null;
let currentRect = null;

function initEventListeners() {
    // Address Search
    const searchInput = document.getElementById('map-search-input');
    const searchResults = document.getElementById('search-results');
    let searchDebounce;

    searchInput.addEventListener('input', (e) => {
        const query = e.target.value.trim();
        clearTimeout(searchDebounce);
        
        if (query.length < 2) {
            searchResults.classList.add('hidden');
            return;
        }

        searchDebounce = setTimeout(() => {
            performSearch(query);
        }, 600);
    });

    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const query = e.target.value.trim();
            if (query.length >= 2) {
                clearTimeout(searchDebounce);
                performSearch(query);
            }
        }
    });

    // Close search results when clicking outside
    document.addEventListener('click', (e) => {
        if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
            searchResults.classList.add('hidden');
        }
    });

    // Sidebar Toggle
    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
        document.getElementById('sidebar').classList.toggle('collapsed');
        // Delay the marker update slightly so the fade transition stays smooth.
        setTimeout(() => {
            if (state.map) state.map.invalidateSize();
        }, 300);
    });

    // Custom provider add
    document.getElementById('btn-add-custom').addEventListener('click', () => {
        const name = document.getElementById('custom-name').value.trim();
        const serviceUrl = document.getElementById('custom-service-url').value.trim();
        const key = document.getElementById('custom-key').value.trim();
        if (name && serviceUrl) {
            const p = addCustomProvider(name, serviceUrl, key);
            // Re-render sidebar entirely
            document.getElementById('provider-list').innerHTML = '';
            initSidebar();
            setProvider(p);
            document.getElementById('custom-name').value = '';
            document.getElementById('custom-service-url').value = '';
            document.getElementById('custom-key').value = '';
        }
    });

    // Settings
    const settingsModal = document.getElementById('settings-modal');
    document.getElementById('btn-settings').addEventListener('click', () => {
        settingsModal.classList.remove('hidden');
        // Load values
        const concurrencyInput = document.getElementById('setting-concurrency');
        const concurrencyCap = normalizeConcurrencyForUser();
        concurrencyInput.max = concurrencyCap;
        concurrencyInput.value = state.settings.concurrency;
        document.getElementById('concurrency-value').textContent = state.settings.concurrency;
        document.getElementById('setting-retries').value = state.settings.retries;
        document.getElementById('retries-value').textContent = state.settings.retries;
        document.getElementById('setting-timeout').value = state.settings.timeout;
        document.getElementById('timeout-value').textContent = state.settings.timeout + 's';
        document.getElementById('setting-format').value = state.settings.format;
        document.getElementById('setting-folder').value = state.settings.folderTemplate;
        document.getElementById('setting-tianditu-token').value = state.settings.tiandituToken;
    });

    document.getElementById('btn-close-settings').addEventListener('click', () => {
        settingsModal.classList.add('hidden');
    });

    // Update display when sliders change
    document.getElementById('setting-concurrency').addEventListener('input', (e) => {
        document.getElementById('concurrency-value').textContent = e.target.value;
    });
    document.getElementById('setting-retries').addEventListener('input', (e) => {
        document.getElementById('retries-value').textContent = e.target.value;
    });
    document.getElementById('setting-timeout').addEventListener('input', (e) => {
        document.getElementById('timeout-value').textContent = e.target.value + 's';
    });

    document.getElementById('btn-save-settings').addEventListener('click', () => {
        state.settings.concurrency = Math.min(parseInt(document.getElementById('setting-concurrency').value, 10), getConcurrencyCap());
        state.settings.retries = parseInt(document.getElementById('setting-retries').value, 10);
        state.settings.timeout = parseInt(document.getElementById('setting-timeout').value, 10);
        state.settings.format = document.getElementById('setting-format').value;
        state.settings.folderTemplate = document.getElementById('setting-folder').value;

        const newToken = document.getElementById('setting-tianditu-token').value;
        const tokenChanged = newToken !== state.settings.tiandituToken;
        state.settings.tiandituToken = newToken;

        settingsModal.classList.add('hidden');

        // Refresh map if token changed
        if (tokenChanged && state.currentProvider && state.currentProvider.requiresToken) {
            setProvider(state.currentProvider);
        }

        if (window.electronAPI) {
            state.settings.localPath = document.getElementById('setting-local-path').value;
        }
    });

    if (window.electronAPI) {
        document.getElementById('btn-browse-local').addEventListener('click', async () => {
            const path = await window.electronAPI.selectDirectory();
            if (path) {
                document.getElementById('setting-local-path').value = path;
            }
        });
    }

    // Draw Rectangle Control
    const btnDraw = document.getElementById('btn-draw-rect');
    const btnClear = document.getElementById('btn-clear-rect');

    btnDraw.addEventListener('click', () => {
        if (isDrawing) {
            finalizeRectangleSelection(btnClear);
            return;
        }
        startDrawing();
    });

    btnClear.addEventListener('click', () => {
        clearSelection();
    });

    // Map Drawing Events
    state.map.on('mousedown', (e) => {
        if (!isDrawing) return;
        state.map.dragging.disable();
        startPoint = e.latlng;

        if (currentRect) state.drawLayer.removeLayer(currentRect);

        currentRect = L.rectangle([startPoint, startPoint], {
            color: 'var(--primary)',
            weight: 2,
            fillColor: 'var(--primary)',
            fillOpacity: 0.1
        }).addTo(state.drawLayer);
    });

    state.map.on('mousemove', (e) => {
        if (!isDrawing || !startPoint || !currentRect) return;
        currentRect.setBounds([startPoint, e.latlng]);
        state.currentBounds = currentRect.getBounds();
        btnClear.disabled = false;
        updateSelectionInfo();
    });

    state.map.on('mouseup', () => finalizeRectangleSelection(btnClear));
    document.addEventListener('mouseup', () => finalizeRectangleSelection(btnClear));

    // Zoom range inputs
    document.getElementById('zoom-min').addEventListener('change', updateSelectionInfo);
    document.getElementById('zoom-max').addEventListener('change', updateSelectionInfo);

    // Locate Area
    document.getElementById('btn-locate-area').addEventListener('click', () => {
        if (state.currentBounds) {
            state.map.fitBounds(state.currentBounds, { padding: [20, 20] });
        }
    });

    // Copy Coords
    document.getElementById('btn-copy-coords').addEventListener('click', () => {
        const coordsText = document.getElementById('area-coords').textContent;
        if (coordsText && coordsText !== '--') {
            navigator.clipboard.writeText(coordsText).then(() => {
                const btn = document.getElementById('btn-copy-coords');
                const originalHtml = btn.innerHTML;
                btn.innerHTML = '锟窖革拷锟斤拷';
                btn.style.background = '#10b981';
                btn.style.color = 'white';
                setTimeout(() => {
                    btn.innerHTML = originalHtml;
                    btn.style.background = '';
                    btn.style.color = '';
                }, 2000);
            });
        }
    });

    // Vector Upload
    const btnUpload = document.getElementById('btn-upload-vector');
    const inputUpload = document.getElementById('vector-upload');

    btnUpload.addEventListener('click', () => {
        inputUpload.click();
    });

    inputUpload.addEventListener('change', handleVectorUpload);

    // Download logic
    document.getElementById('btn-start-download').addEventListener('click', startDownloadV2);
    document.getElementById('btn-pause').addEventListener('click', togglePause);
    document.getElementById('btn-cancel').addEventListener('click', cancelDownload);
    document.getElementById('btn-export-zip').addEventListener('click', exportZip);
    document.getElementById('btn-export-merged').addEventListener('click', exportMerged);
    const btnRetryFailedTiles = document.getElementById('btn-retry-failed-tiles');
    const completeActions = document.querySelector('.complete-actions');
    if (btnRetryFailedTiles && completeActions) {
        completeActions.appendChild(btnRetryFailedTiles);
        btnRetryFailedTiles.addEventListener('click', retryFailedTiles);
    }
    
    // Open Folder
    const btnOpenFolder = document.getElementById('btn-open-folder');
    if (btnOpenFolder) {
        btnOpenFolder.addEventListener('click', openDownloadFolder);
    }
}

async function openDownloadFolder() {
    if (window.electronAPI) {
        const taskDir = state.lastDownloadContext?.sessionId
            ? `${state.settings.localPath}/${state.lastDownloadContext.sessionId}`
            : '';
        const btnOpenFolder = document.getElementById('btn-open-folder');
        const path = btnOpenFolder?.dataset.targetPath || taskDir || state.settings.localPath;
        console.log('[Frontend] Opening folder:', path);
        if (!path) {
            alert('\u672a\u68c0\u6d4b\u5230\u4e0b\u8f7d\u76ee\u5f55\uff0c\u8bf7\u5148\u5728\u8bbe\u7f6e\u4e2d\u914d\u7f6e\u672c\u5730\u4fdd\u5b58\u8def\u5f84');
            return;
        }
        const res = await window.electronAPI.openDirectory(path);
        if (res && !res.success) {
            alert('\u65e0\u6cd5\u6253\u5f00\u4e0b\u8f7d\u76ee\u5f55: ' + res.error + '\n\u8def\u5f84: ' + path);
        }
    } else {
        alert('\u5f53\u524d\u8fd0\u884c\u5728\u6d4f\u89c8\u5668\u6a21\u5f0f\uff0c\u65e0\u6cd5\u76f4\u63a5\u6253\u5f00\u672c\u5730\u6587\u4ef6\u5939');
    }
}

function startDrawing() {
    isDrawing = true;
    document.querySelector('.leaflet-container').style.cursor = 'crosshair';
    document.getElementById('btn-draw-rect').classList.add('btn-accent');
    document.getElementById('btn-draw-rect').classList.remove('btn-primary');
    document.getElementById('btn-draw-rect').textContent = '\u70b9\u51fb\u5730\u56fe\u5f00\u59cb\u6846\u9009';
}

function stopDrawing() {
    isDrawing = false;
    state.map.dragging.enable();
    startPoint = null;
    document.querySelector('.leaflet-container').style.cursor = '';
    document.getElementById('btn-draw-rect').classList.remove('btn-accent');
    document.getElementById('btn-draw-rect').classList.add('btn-primary');
    document.getElementById('btn-draw-rect').innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/></svg> \u6846\u9009\u4e0b\u8f7d\u533a\u57df';
}

function finalizeRectangleSelection(btnClear) {
    if (!isDrawing || !startPoint || !currentRect) return;

    stopDrawing();
    state.currentBounds = currentRect.getBounds();
    btnClear.disabled = false;

    const providerMax = state.currentProvider?.maxZoom || 18;
    document.getElementById('zoom-min').value = Math.min(providerMax, 18);
    document.getElementById('zoom-max').value = Math.min(providerMax, 18);

    updateSelectionInfo();
}

function clearSelection() {
    if (currentRect) {
        state.drawLayer.removeLayer(currentRect);
    }
    currentRect = null;
    state.currentBounds = null;
    document.getElementById('btn-clear-rect').disabled = true;
    document.getElementById('area-info').classList.add('hidden');
    // Clear upload input so same file can be uploaded again
    document.getElementById('vector-upload').value = '';
}

async function handleVectorUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();
    const reader = new FileReader();

    reader.onload = async (event) => {
        try {
            let geojson = null;

            if (fileName.endsWith('.zip')) {
                // Shapefile ZIP
                const { shp } = await loadVectorParsers();
                geojson = await shp(event.target.result);
            } else if (fileName.endsWith('.kml')) {
                // KML
                const { kml } = await loadVectorParsers();
                const kmlText = new TextDecoder().decode(event.target.result);
                const parser = new DOMParser();
                const kmlDom = parser.parseFromString(kmlText, 'text/xml');
                geojson = kml(kmlDom);
            } else {
                // GeoJSON / JSON
                const jsonText = new TextDecoder().decode(event.target.result);
                geojson = JSON.parse(jsonText);
            }

            if (!geojson) throw new Error('锟侥硷拷锟斤拷锟斤拷失锟斤拷');

            // Clear existing selection
            clearSelection();

            // Add to map
            const layer = L.geoJSON(geojson, {
                style: {
                    color: 'var(--primary)',
                    weight: 2,
                    fillColor: 'var(--primary)',
                    fillOpacity: 0.1
                }
            }).addTo(state.drawLayer);

            currentRect = layer; // Re-use the variable to allow clearing
            state.currentBounds = layer.getBounds();
            state.map.fitBounds(state.currentBounds, { padding: [20, 20] });

            // Enable clear button
            document.getElementById('btn-clear-rect').disabled = false;

            // Auto-set zoom levels based on current view/provider
            const providerMax = state.currentProvider?.maxZoom || 18;
            document.getElementById('zoom-min').value = Math.min(providerMax, 18);
            document.getElementById('zoom-max').value = Math.min(providerMax, 18);

            updateSelectionInfo();
        } catch (err) {
            alert('锟侥硷拷锟斤拷锟斤拷失锟斤拷: ' + err.message);
            console.error(err);
        }
    };

    if (fileName.endsWith('.zip') || fileName.endsWith('.kml') || fileName.endsWith('.geojson') || fileName.endsWith('.json')) {
        reader.readAsArrayBuffer(file);
    } else {
        alert('锟斤拷支锟街碉拷锟侥硷拷锟斤拷式锟斤拷支锟斤拷 .geojson锟斤拷.json锟斤拷.kml锟斤拷.zip (SHP)');
    }
}

function updateSelectionInfo() {
    if (!state.currentBounds) {
        document.getElementById('area-info').classList.add('hidden');
        return;
    }

    const bounds = state.currentBounds;
    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();

    // Format coordinate points display
    let coordsStr = '';
    if (currentRect) {
        if (typeof currentRect.getLatLngs === 'function') {
            const rings = currentRect.getLatLngs();
            const points = Array.isArray(rings[0]) ? rings[0] : rings;
            // Map 3 decimal places as requested
            coordsStr = points.map(p => `[${p.lng.toFixed(3)}, ${p.lat.toFixed(3)}]`).join(', ');
            
            // For rectangles, it's 4 points, but closed polygons should repeat first point
            if (points.length > 0 && (points[0].lat !== points[points.length-1].lat || points[0].lng !== points[points.length-1].lng)) {
                const p = points[0];
                coordsStr += `, [${p.lng.toFixed(3)}, ${p.lat.toFixed(3)}]`;
            }
        } else if (typeof currentRect.getBounds === 'function') {
            // Fallback for layers that only have bounds
            const b = currentRect.getBounds();
            const nw = b.getNorthWest();
            const ne = b.getNorthEast();
            const se = b.getSouthEast();
            const sw = b.getSouthWest();
            coordsStr = [nw, ne, se, sw, nw].map(p => `[${p.lng.toFixed(3)}, ${p.lat.toFixed(3)}]`).join(', ');
        }
    }

    const coordsDisplay = document.getElementById('area-coords');
    if (coordsDisplay) coordsDisplay.textContent = coordsStr || '--';

    // Validate zooms
    let zMin = parseInt(document.getElementById('zoom-min').value, 10);
    let zMax = parseInt(document.getElementById('zoom-max').value, 10);
    const providerMax = state.currentProvider.maxZoom || 18;

    if (zMin > zMax) {
        [zMin, zMax] = [zMax, zMin];
        document.getElementById('zoom-min').value = zMin;
        document.getElementById('zoom-max').value = zMax;
    }

    if (zMax > providerMax) {
        zMax = providerMax;
        document.getElementById('zoom-max').value = providerMax;
    }

    // Update resolutions display
    const centerLat = bounds.getCenter().lat;
    const resMinStr = formatResolution(getResolution(centerLat, zMin), false);
    const resMaxStr = formatResolution(getResolution(centerLat, zMax), false);
    
    document.getElementById('res-min').textContent = resMinStr;
    document.getElementById('res-max').textContent = resMaxStr;

    // Calculate tiles
    const boundsObj = {
        west: sw.lng, south: sw.lat, east: ne.lng, north: ne.lat
    };

    const estimate = estimateTileCount(boundsObj, zMin, zMax, state.currentProvider?.projection || 'wgs84');
    document.getElementById('tile-count').textContent = estimate.total.toLocaleString();

    // Show panel
    document.getElementById('area-info').classList.remove('hidden');
}

// Download flow
async function startDownload() {
    if (!state.currentBounds || !state.currentProvider) return;

    const boundsObj = {
        west: state.currentBounds.getWest(),
        south: state.currentBounds.getSouth(),
        east: state.currentBounds.getEast(),
        north: state.currentBounds.getNorth()
    };
    const zMin = parseInt(document.getElementById('zoom-min').value, 10);
    const zMax = parseInt(document.getElementById('zoom-max').value, 10);

    // Collect all tiles and track the exact ranges for the highest zoom
    let allTiles = [];
    let stitchRange = null; // To be used by exportMerged for pixel-perfect alignment
    
    for (let z = zMin; z <= zMax; z++) {
        const range = getTilesInBounds(boundsObj, z, state.currentProvider?.projection || 'wgs84');
        allTiles = allTiles.concat(range.tiles);
        // Lock the range for the highest zoom level (main stitching target)
        if (z === zMax) {
            stitchRange = {
                minX: range.minX,
                minY: range.minY,
                maxX: range.minX + range.cols - 1,
                maxY: range.minY + range.rows - 1,
                cols: range.cols,
                rows: range.rows
            };
        }
    }

    if (allTiles.length === 0) return;

    // Save context for export regardless of memory cache state
    state.lastDownloadContext = {
        bounds: boundsObj,
        zMin,
        zMax,
        stitchRange, // Locked integer range (minX, minY, cols, rows)
        provider: state.currentProvider,
        sessionId: `Task_${new Date().toISOString().replace(/[-:.TZ]/g, '_')}_${Math.random().toString(36).slice(2, 8)}`
    };
    console.log('[Download] Stitch context:', {
        provider: state.currentProvider.id,
        sessionId: state.lastDownloadContext.sessionId,
        zMin,
        zMax,
        stitchRange
    });
    // No confirmation needed per user request
    if (allTiles.length > 50000) {
        console.log(`[Download] Starting large download: ${allTiles.length} tiles`);
    }

    // Show panel
    document.getElementById('download-panel').classList.remove('hidden');
    document.getElementById('download-complete').classList.add('hidden');
    document.getElementById('btn-pause').innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';

    // Setup downloader
    const extraOptions = {
        intent: 'download',
        apiBase: API_BASE,
        threadAccelerationUnlocked: Boolean(getWalletFeatures().threadAccelerationUnlocked)
    };
    if (state.currentProvider.isWayback && waybackCurrentConfig) {
        extraOptions.vintage = waybackCurrentConfig.id;
    }
    if (shouldProxyProvider(state.currentProvider, 'download')) {
        extraOptions.authMode = 'header';
        extraOptions.authToken = localStorage.getItem('emapdown_token') || '';
    }
    // Optimization for massive datasets in Electron: skip in-memory cache and use atomic save
    if (window.electronAPI && state.settings.localPath) {
        extraOptions.skipMemoryCache = true;
        extraOptions.localSavePath = state.settings.localPath;
        extraOptions.targetExt = state.currentProvider.tileFormat || 'png';
        extraOptions.folderTemplate = state.settings.folderTemplate;
        extraOptions.providerId = state.currentProvider.id;
        extraOptions.sessionId = state.lastDownloadContext.sessionId;
    }

    state.downloader = new TileDownloader({
        concurrency: state.settings.concurrency,
        retries: state.settings.retries,
        timeout: state.settings.timeout * 1000,
        tokens: { tianditu: state.settings.tiandituToken },
        extra: extraOptions,
        onProgress: (info) => {
            document.getElementById('progress-fill').style.width = `${info.percent}%`;
            document.getElementById('progress-text').textContent = `${info.percent}%`;
            document.getElementById('stat-downloaded').textContent = info.downloaded;
            document.getElementById('stat-total').textContent = info.total;
            document.getElementById('stat-failed').textContent = info.failed;
            document.getElementById('stat-speed').textContent = info.speed;
            upsertTaskRecord({
                id: taskId,
                sessionId: context.sessionId,
                providerId: context.provider.id,
                providerName: context.provider.name,
                totalTiles: info.total,
                downloaded: info.downloaded,
                failed: info.failed,
                status: 'downloading',
                saveDir: window.electronAPI ? `${state.settings.localPath}/${context.sessionId}` : '',
                context: serializeTaskContext(context)
            });
        },
        onError: (err) => {
            console.warn('[Downloader] Tile failed:', err);
            const logContainer = document.getElementById('download-error-log');
            if (logContainer) {
                logContainer.classList.remove('hidden');
                const item = document.createElement('div');
                item.className = 'download-error-item';
                item.textContent = `[${new Date().toLocaleTimeString()}] ${err.key}: ${err.error}`;
                logContainer.prepend(item);
                // Keep only last 10
                if (logContainer.children.length > 10) logContainer.lastChild.remove();
            }

            if (err.code === 429 || err.code === 403) {
                const errorDiv = document.getElementById('download-error');
                const errorMsg = errorDiv.querySelector('.error-msg');
                errorMsg.textContent = `锟斤拷锟斤拷锟斤拷锟睫ｏ拷${err.error}`;
                errorDiv.classList.remove('hidden');
            }
        },
        onTileDownloaded: async (key, blob) => {
            // Managed atomically by downloader if localPath is set
        },
        onComplete: async (result) => {
            state.downloadResults = result;
            document.getElementById('btn-pause').disabled = true;

            if (result.cancelled) {
                // If not already shown by onError
                if (document.getElementById('download-error').classList.contains('hidden')) {
                    const errorDiv = document.getElementById('download-error');
                    errorDiv.querySelector('.error-msg').textContent = "锟斤拷锟斤拷锟斤拷取锟斤拷";
                    errorDiv.classList.remove('hidden');
                }
            } else {
                // Auto-processing based on UI checkboxes
                const shouldZip = !window.electronAPI; // Only ZIP in browser mode by default
                const shouldMerge = document.getElementById('check-merge').checked;

                                if (shouldZip || shouldMerge) {
                    const statusText = document.querySelector('.status-success');
                    statusText.textContent = '\u6b63\u5728\u5904\u7406\u4e0b\u8f7d\u7ed3\u679c\u5e76\u6267\u884c\u540e\u7eed\u64cd\u4f5c...';
                    
                    try {
                        if (shouldZip) await exportZip();
                        if (shouldMerge) await exportMerged();
                    } catch (e) {
                        console.error("Post-processing failed:", e);
                    }
                }
                
                const finalStatusText = document.querySelector('.status-success');
                finalStatusText.textContent = '\u4e0b\u8f7d\u5b8c\u6210';
                document.getElementById('download-complete').classList.remove('hidden');
                
                // Show "Open Folder" button in Electron
                if (window.electronAPI) {
                    const btnOpen = document.getElementById('btn-open-folder');
                    const btnImg = document.getElementById('btn-open-image');
                    
                    if (btnImg && state.lastDownloadContext.mergedImagePath) {
                        btnImg.classList.remove('hidden');
                        btnImg.onclick = () => window.electronAPI.openPath(state.lastDownloadContext.mergedImagePath);
                    } else if (btnImg) {
                        btnImg.classList.add('hidden');
                    }

                    if (btnOpen) {
                        btnOpen.classList.remove('hidden');
                        btnOpen.dataset.targetPath = saveDir;
                    }
                }
            }

            await settleDownloadUsage(result, context.provider);
        }
    });

    document.getElementById('download-error').classList.add('hidden');
    document.getElementById('download-complete').classList.add('hidden');
    document.getElementById('btn-open-folder').classList.add('hidden');
    const btnOpenImage = document.getElementById('btn-open-image');
    if (btnOpenImage) btnOpenImage.classList.add('hidden');
    document.getElementById('download-error-log').innerHTML = '';
    document.getElementById('download-error-log').classList.add('hidden');
    document.getElementById('stitch-progress-group').classList.add('hidden');
    document.getElementById('stitch-progress-fill').style.width = '0%';
    document.getElementById('stitch-progress-text').textContent = '0%';

    document.getElementById('btn-pause').disabled = false;

    try {
        await state.downloader.download(state.currentProvider, allTiles);
    } catch (err) {
        console.error("Download failed:", err);
    }
}

function togglePause() {
    if (!state.downloader) return;
    const btn = document.getElementById('btn-pause');

    if (state.downloader.isPaused) {
        state.downloader.resume();
        btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
    } else {
        state.downloader.pause();
        btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
    }
}

function cancelDownload() {
    if (state.downloader) {
        state.downloader.cancel();
    }
    document.getElementById('download-panel').classList.add('hidden');
}

function buildDownloadExtraOptionsV2(context) {
    state.currentProvider = context.provider;
    const extraOptions = {
        intent: 'download',
        apiBase: API_BASE,
        threadAccelerationUnlocked: Boolean(getWalletFeatures().threadAccelerationUnlocked)
    };
    if (state.currentProvider.isWayback && waybackCurrentConfig) {
        extraOptions.vintage = waybackCurrentConfig.id;
    }
    if (shouldProxyProvider(state.currentProvider, 'download')) {
        extraOptions.authMode = 'header';
        extraOptions.authToken = localStorage.getItem('emapdown_token') || '';
    }
    if (window.electronAPI && state.settings.localPath) {
        extraOptions.skipMemoryCache = true;
        extraOptions.localSavePath = state.settings.localPath;
        extraOptions.targetExt = state.currentProvider.tileFormat || 'png';
        extraOptions.folderTemplate = state.settings.folderTemplate;
        extraOptions.providerId = state.currentProvider.id;
        extraOptions.sessionId = context.sessionId;
    }
    return extraOptions;
}

function resetDownloadUiV2() {
    document.getElementById('download-panel').classList.remove('hidden');
    document.getElementById('download-complete').classList.add('hidden');
    document.getElementById('download-error').classList.add('hidden');
    document.getElementById('btn-open-folder').classList.add('hidden');
    const btnOpenImage = document.getElementById('btn-open-image');
    if (btnOpenImage) btnOpenImage.classList.add('hidden');
    const retryBtn = document.getElementById('btn-retry-failed-tiles');
    if (retryBtn) {
        retryBtn.classList.add('hidden');
        retryBtn.disabled = false;
        retryBtn.textContent = '\u53ea\u91cd\u8bd5\u5931\u8d25\u74e6\u7247';
    }
    document.getElementById('download-error-log').innerHTML = '';
    document.getElementById('download-error-log').classList.add('hidden');
    document.getElementById('stitch-progress-group').classList.add('hidden');
    const stageText = document.getElementById('download-stage-text');
    if (stageText) stageText.textContent = '\u51c6\u5907\u5f00\u59cb...';
    document.getElementById('stitch-progress-fill').style.width = '0%';
    document.getElementById('stitch-progress-text').textContent = '0%';
    document.getElementById('stat-downloaded').textContent = '0';
    document.getElementById('stat-total').textContent = '0';
    document.getElementById('stat-failed').textContent = '0';
    document.getElementById('stat-speed').textContent = '--';
    document.getElementById('btn-pause').disabled = false;
    document.getElementById('btn-pause').innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
}
function setPreparationStatus(stageLabel, detail = '', percent = 0) {
    const stageText = document.getElementById('download-stage-text');
    const progressText = document.getElementById('progress-text');
    const progressFill = document.getElementById('progress-fill');

    if (stageText) {
        stageText.innerHTML = detail
            ? `${stageLabel}<br/><small style="font-weight:normal; opacity:0.8;">${detail}</small>`
            : stageLabel;
    }
    if (progressText) progressText.textContent = `${percent}%`;
    if (progressFill) progressFill.style.width = `${percent}%`;
}

async function collectTilesForDownloadV2(boundsObj, zMin, zMax, projection) {
    const allTiles = [];
    let stitchRange = null;
    const progressText = document.getElementById('progress-text');
    const progressFill = document.getElementById('progress-fill');
    const totalZoomLevels = zMax - zMin + 1;

    for (let z = zMin; z <= zMax; z++) {
        const zoomIndex = z - zMin + 1;
        const range = getTileRange(boundsObj, z, projection);
        if (z === zMax) {
            stitchRange = { ...range };
        }

        setPreparationStatus(
            '\u6b63\u5728\u8ba1\u7b97\u5f85\u4e0b\u8f7d\u74e6\u7247...',
            `\u7f29\u653e\u7ea7 ${z} (${zoomIndex}/${totalZoomLevels}) / ${range.cols} x ${range.rows} = ${(range.cols * range.rows).toLocaleString()} tiles`,
            Math.max(5, Math.round(((zoomIndex - 1) / totalZoomLevels) * 15))
        );

        let generated = 0;
        const totalForZoom = range.cols * range.rows;
        for (let y = range.minY; y <= range.maxY; y++) {
            for (let x = range.minX; x <= range.maxX; x++) {
                allTiles.push({ x, y, z });
                generated++;
                if (generated % 1000 === 0) {
                    if (progressText) {
                        progressText.textContent = `\u8ba1\u7b97\u4e2d ${Math.round((generated / totalForZoom) * 100)}%`;
                    }
                    if (progressFill) {
                        progressFill.style.width = `${Math.min(8, Math.round((generated / totalForZoom) * 8))}%`;
                    }
                    await new Promise((resolve) => setTimeout(resolve, 0));
                }
            }
        }
    }

    if (progressText) progressText.textContent = '0%';
    if (progressFill) progressFill.style.width = '0%';

    return { allTiles, stitchRange };
}

async function executeTileDownloadV2(tiles, context, options = {}) {
    if (!tiles || tiles.length === 0) return;
    const taskId = options.taskId || context.sessionId;

    state.lastDownloadContext = {
        ...context,
        failedTiles: []
    };
    state.activeTaskId = taskId;
    resetDownloadUiV2();
    document.getElementById('stat-total').textContent = tiles.length.toLocaleString();
    document.getElementById('stat-speed').textContent = '\u51c6\u5907\u4e2d';
    setPreparationStatus('\u6b63\u5728\u51c6\u5907\u4e0b\u8f7d\u4efb\u52a1...', `\u51c6\u5907\u4e0b\u8f7d ${tiles.length.toLocaleString()} tiles`, 20);

    state.downloader = new TileDownloader({
        concurrency: state.settings.concurrency,
        retries: state.settings.retries,
        timeout: state.settings.timeout * 1000,
        tokens: { tianditu: state.settings.tiandituToken },
        extra: buildDownloadExtraOptionsV2(context),
        onProgress: (info) => {
            document.getElementById('progress-fill').style.width = `${info.percent}%`;
            document.getElementById('progress-text').textContent = `${info.percent}%`;
            document.getElementById('stat-downloaded').textContent = info.downloaded;
            document.getElementById('stat-total').textContent = info.total;
            document.getElementById('stat-failed').textContent = info.failed;
            document.getElementById('stat-speed').textContent = info.speed;
        },
        onError: (err) => {
            console.warn('[Downloader] Tile failed:', err);
            const logContainer = document.getElementById('download-error-log');
            if (logContainer) {
                logContainer.classList.remove('hidden');
                const item = document.createElement('div');
                item.className = 'download-error-item';
                item.textContent = `[${new Date().toLocaleTimeString()}] ${err.key}: ${err.error}`;
                logContainer.prepend(item);
                if (logContainer.children.length > 10) logContainer.lastChild.remove();
            }

            if (err.code === 429 || err.code === 403) {
                const errorDiv = document.getElementById('download-error');
                const errorMsg = errorDiv.querySelector('.error-msg');
                errorMsg.textContent = `\u4e0b\u8f7d\u53d7\u9650\uff1a${err.error}`;
                errorDiv.classList.remove('hidden');
            }
        },
        onTileDownloaded: async () => {
        },
        onComplete: async (result) => {
            const previousResults = state.downloadResults?.results instanceof Map ? state.downloadResults.results : null;
            if (previousResults && result.results instanceof Map && result.results.size > 0) {
                for (const [key, blob] of result.results.entries()) {
                    previousResults.set(key, blob);
                }
                result.results = previousResults;
            }

            state.downloadResults = result;
            state.lastDownloadContext.failedTiles = result.failedTiles || [];
            document.getElementById('btn-pause').disabled = true;

            if (result.cancelled) {
                upsertTaskRecord({
                    id: taskId,
                    downloaded: result.downloaded,
                    failed: result.failed,
                    status: 'cancelled',
                    failedTiles: result.failedTiles || []
                });
                if (document.getElementById('download-error').classList.contains('hidden')) {
                    const errorDiv = document.getElementById('download-error');
                    errorDiv.querySelector('.error-msg').textContent = '\u4e0b\u8f7d\u5df2\u53d6\u6d88';
                    errorDiv.classList.remove('hidden');
                }
                return;
            }

            const shouldZip = !window.electronAPI && !options.isRetryFailed;
            const shouldMerge = document.getElementById('check-merge').checked;
            const shouldAutoMerge = shouldMerge && (!options.isRetryFailed || result.failed === 0);

            if (shouldZip || shouldAutoMerge) {
                const statusText = document.querySelector('.status-success');
                statusText.textContent = options.isRetryFailed
                    ? '\u6b63\u5728\u5904\u7406\u8865\u6293\u7ed3\u679c\u5e76\u6267\u884c\u540e\u7eed\u64cd\u4f5c...'
                    : '\u6b63\u5728\u5904\u7406\u4e0b\u8f7d\u7ed3\u679c\u5e76\u6267\u884c\u540e\u7eed\u64cd\u4f5c...';
                try {
                    if (shouldZip) await exportZip();
                    if (shouldAutoMerge) await exportMerged();
                } catch (e) {
                    console.error('Post-processing failed:', e);
                }
            }

            const saveDir = (window.electronAPI && state.lastDownloadContext)
                ? `${state.settings.localPath}/${state.lastDownloadContext.sessionId}`
                : (window.electronAPI ? state.settings.localPath : '\u9ed8\u8ba4\u4e0b\u8f7d\u76ee\u5f55');

            upsertTaskRecord({
                id: taskId,
                downloaded: result.downloaded,
                failed: result.failed,
                totalTiles: result.total,
                status: result.failed > 0 ? 'download_partial' : 'download_complete',
                failedTiles: result.failedTiles || [],
                saveDir
            });

            const finalStatusText = document.querySelector('.status-success');
            if (options.isRetryFailed) {
                finalStatusText.textContent = `\u8865\u6293\u5b8c\u6210\uff0c\u6210\u529f ${tiles.length - result.failed} \u5f20\uff0c\u5269\u4f59\u5931\u8d25 ${result.failed}`;
            } else {
                finalStatusText.textContent = '\u4e0b\u8f7d\u5b8c\u6210';
            }
            document.getElementById('download-complete').classList.remove('hidden');

            if (window.electronAPI) {
                const btnOpen = document.getElementById('btn-open-folder');
                if (btnOpen) {
                    btnOpen.classList.remove('hidden');
                    btnOpen.dataset.targetPath = saveDir;
                }
            }

            const retryBtn = document.getElementById('btn-retry-failed-tiles');
            if (retryBtn) {
                if ((result.failedTiles || []).length > 0) {
                    retryBtn.classList.remove('hidden');
                    retryBtn.textContent = `\u53ea\u91cd\u8bd5\u5931\u8d25\u74e6\u7247 (${result.failedTiles.length})`;
                } else {
                    retryBtn.classList.add('hidden');
                }
            }

            await settleDownloadUsage(result, context.provider);
        }
    });

    try {
        setPreparationStatus('\u6b63\u5728\u51c6\u5907\u4e0b\u8f7d\u4efb\u52a1...', `\u51c6\u5907\u4e0b\u8f7d ${tiles.length.toLocaleString()} tiles`, 20);
        await new Promise((resolve) => setTimeout(resolve, 0));
        await state.downloader.download(state.currentProvider, tiles);
    } catch (err) {
        upsertTaskRecord({
            id: taskId,
            status: 'download_failed'
        });
        console.error('Download failed:', err);
    }
}

async function startDownloadV2() {
    if (!state.currentBounds || !state.currentProvider) return;

    const boundsObj = {
        west: state.currentBounds.getWest(),
        south: state.currentBounds.getSouth(),
        east: state.currentBounds.getEast(),
        north: state.currentBounds.getNorth()
    };
    const zMin = parseInt(document.getElementById('zoom-min').value, 10);
    const zMax = parseInt(document.getElementById('zoom-max').value, 10);
    const projection = state.currentProvider?.projection || 'wgs84';
    const estimate = estimateTileCount(boundsObj, zMin, zMax, projection);
    document.getElementById('stat-total').textContent = estimate.total.toLocaleString();
    document.getElementById('stat-speed').textContent = '\u51c6\u5907\u4e2d';
    setPreparationStatus(`\u6b63\u5728\u4f30\u7b97\u4e0b\u8f7d\u8303\u56f4...`, `\u7f29\u653e\u7ea7 ${zMin} - ${zMax}`, 1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const { allTiles, stitchRange } = await collectTilesForDownloadV2(boundsObj, zMin, zMax, projection);

    if (allTiles.length === 0) return;
    if (!ensureDownloadQuotaOrPrompt(allTiles.length)) return;

    resetDownloadUiV2();
    document.getElementById('download-panel').classList.remove('hidden');
    document.getElementById('stat-total').textContent = allTiles.length.toLocaleString();
    document.getElementById('stat-speed').textContent = 'preparing';
    setPreparationStatus(`锟斤拷锟节硷拷锟斤拷锟斤拷锟截凤拷围...`, `锟斤拷锟脚硷拷 ${zMin} - ${zMax}`, 1);

    const context = {
        bounds: boundsObj,
        zMin,
        zMax,
        stitchRange,
        provider: state.currentProvider,
        sessionId: `Task_${new Date().toISOString().replace(/[-:.TZ]/g, '_')}_${Math.random().toString(36).slice(2, 8)}`
    };

    state.activeTaskId = context.sessionId;
    upsertTaskRecord({
        id: context.sessionId,
        sessionId: context.sessionId,
        providerId: state.currentProvider.id,
        providerName: state.currentProvider.name,
        totalTiles: allTiles.length,
        downloaded: 0,
        failed: 0,
        status: 'downloading',
        saveDir: window.electronAPI ? `${state.settings.localPath}/${context.sessionId}` : '',
        context: serializeTaskContext(context),
        failedTiles: [],
        stitch: { status: 'idle', error: '', path: '', progress: 0 }
    });

    console.log('[Download] Stitch context:', {
        provider: state.currentProvider.id,
        sessionId: context.sessionId,
        zMin,
        zMax,
        stitchRange
    });

    if (allTiles.length > 50000) {
        console.log(`[Download] Starting large download: ${allTiles.length} tiles`);
    }

    await executeTileDownloadV2(allTiles, context);
}

async function retryFailedTiles() {
    const failedTiles = state.lastDownloadContext?.failedTiles || [];
    if (!state.lastDownloadContext || failedTiles.length === 0) return;

    const retryBtn = document.getElementById('btn-retry-failed-tiles');
    if (retryBtn) {
        retryBtn.disabled = true;
        retryBtn.textContent = '锟斤拷抓锟斤拷...';
    }

    try {
        await executeTileDownloadV2(
            failedTiles.map(({ x, y, z }) => ({ x, y, z })),
            state.lastDownloadContext,
            { isRetryFailed: true, taskId: state.activeTaskId || state.lastDownloadContext.sessionId }
        );
    } finally {
        if (retryBtn) {
            retryBtn.disabled = false;
        }
    }
}
async function saveFileManaged(blob, filename, subDirectory = '') {
    if (window.electronAPI) {
        try {
            const arrayBuffer = await blob.arrayBuffer();
            const dir = subDirectory ? `${state.settings.localPath}/${subDirectory}` : state.settings.localPath;
            const fullPath = `${dir}/${filename}`;
            // Pass arrayBuffer directly, Electron will handle it as a Buffer
            const res = await window.electronAPI.saveFile({ filePath: fullPath, content: arrayBuffer, encoding: 'binary' });
            if (res.success) {
                console.log(`[Electron] Saved to ${fullPath}`);
                return true;
            } else {
                throw new Error(res.error);
            }
        } catch (err) {
            console.error('[Electron] Save failed, falling back to browser download', err);
            saveAs(blob, filename);
        }
    } else {
        saveAs(blob, filename);
    }
}

function getBlobExtension(blob, fallbackExt = 'png') {
    const type = (blob?.type || '').split(';')[0].trim().toLowerCase();
    const byMime = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/tiff': 'tif'
    };
    return byMime[type] || fallbackExt;
}

// Export functions
async function exportZip() {
    if (!state.downloadResults || !state.downloadResults.results) return;

    // In 'skipMemoryCache' mode, the results map is empty. 
    // We shouldn't try to build a ZIP in the browser for massive datasets anyway.
    if (state.downloadResults.results.size === 0 && window.electronAPI && state.settings.localPath) {
        console.log('[Export] Skipping ZIP export as tiles are already saved to disk.');
        return; 
    }

    const btn = document.getElementById('btn-export-zip');
    const orgHtml = btn.innerHTML;
    btn.innerHTML = '锟斤拷锟斤拷锟?..';
    btn.disabled = true;

    try {
        const JSZip = await loadJSZip();
        const zip = new JSZip();
        const blobs = state.downloadResults.results;
        const formatStr = state.settings.folderTemplate;
        const fallbackExt = state.currentProvider?.tileFormat || 'png';

        for (const [key, blob] of blobs.entries()) {
            const [zStr, xStr, yStr] = key.split('/');
            const ext = getBlobExtension(blob, fallbackExt);
            let path = '';
            if (formatStr === 'zxy') path = `${zStr}/${xStr}/${yStr}.${ext}`;
            else if (formatStr === 'zyx') path = `${zStr}/${yStr}/${xStr}.${ext}`;
            else path = `${zStr}_${xStr}_${yStr}.${ext}`;

            zip.file(path, blob);
        }

        const content = await zip.generateAsync({ type: 'blob', compression: "STORE" });
        await saveFileManaged(content, `emapdown_${state.currentProvider.id}_${Date.now()}.zip`);
    } catch (err) {
        alert("ZIP鎵撳寘澶辫触: " + err.message);
    } finally {
        btn.innerHTML = orgHtml;
        btn.disabled = false;
    }
}

const exportMergedLegacy = async function exportMergedLegacy(options = {}) {
    const hasResults = state.downloadResults && state.downloadResults.results && state.downloadResults.results.size > 0;
    const hasContext = !!(options.context || state.lastDownloadContext);

    if (!hasResults && !hasContext) return;

    const savedContext = options.context || state.lastDownloadContext;
    if (!savedContext) return;
    const taskId = options.taskId || savedContext.sessionId;

    const mergeZoom = savedContext.zMax;
    const range = savedContext.stitchRange;
    let cols, rows, minX, minY;

    if (range) {
        cols = range.cols;
        rows = range.rows;
        minX = range.minX;
        minY = range.minY;
    } else {
        const fallback = getTilesInBounds(savedContext.bounds, mergeZoom);
        cols = fallback.cols;
        rows = fallback.rows;
        minX = fallback.minX;
        minY = fallback.minY;
    }

    const progressPanel = document.getElementById('download-panel');
    const stitchGroup = document.getElementById('stitch-progress-group');
    const stitchFill = document.getElementById('stitch-progress-fill');
    const stitchText = document.getElementById('stitch-progress-text');
    const statusText = document.querySelector('.status-success') || document.getElementById('progress-text');

    if (progressPanel && progressPanel.classList.contains('hidden')) {
        progressPanel.classList.remove('hidden');
    }
    if (stitchGroup) stitchGroup.classList.remove('hidden');

    const btn = document.getElementById('btn-export-merged');
    const orgHtml = btn ? btn.innerHTML : '拼锟接达拷图';
    if (btn) {
        btn.innerHTML = '拼锟斤拷锟斤拷...';
        btn.disabled = true;
    }

    document.getElementById('download-complete').classList.add('hidden');
    if (stitchFill) stitchFill.style.width = '0%';
    if (stitchText) stitchText.textContent = '0%';
    if (statusText) statusText.textContent = `锟斤拷锟斤拷准锟斤拷锟较成憋拷锟斤拷锟斤拷片 (${cols * rows} 锟斤拷)...`;

    try {
        const timestamp = Date.now();
        const baseName = `emapdown_merged_z${mergeZoom}_${timestamp}`;
        const fileName = `${baseName}.${state.settings.format}`;

        if (window.electronAPI && window.electronAPI.isElectron && state.settings.localPath) {
            console.log(`[Stitcher] Using native mode for ${cols * rows} tiles...`);
            const nativeParams = {
                tilesDir: `${state.settings.localPath}/${savedContext.sessionId}/tiles/${savedContext.provider.id}`,
                zoom: mergeZoom,
                minX, minY, cols, rows,
                outputFile: `${state.settings.localPath}/${savedContext.sessionId}/${fileName}`,
                format: state.settings.format,
                template: state.settings.folderTemplate
            };

            const res = await window.electronAPI.stitchTilesNative(nativeParams);
            if (!res.success) throw new Error(res.error);

            if (res.actualMinX !== undefined) {
                minX = res.actualMinX;
                minY = res.actualMinY;
            }
            if (res.actualCols !== undefined) cols = res.actualCols;
            if (res.actualRows !== undefined) rows = res.actualRows;

            if (stitchFill) stitchFill.style.width = '100%';
            if (stitchText) stitchText.textContent = '100%';
            if (statusText) {
                statusText.innerHTML = `拼锟斤拷锟斤拷锟?br/><small style="font-weight:normal; opacity:0.8;">锟斤拷锟斤拷募锟? ${res.path}</small>`;
            }
            if (state.lastDownloadContext) {
                state.lastDownloadContext.mergedImagePath = res.path;
            }
            upsertTaskRecord({
                id: taskId,
                stitch: { status: 'success', error: '', path: res.path }
            });
            console.log(`[Stitcher] Native stitch completed: ${res.path}`);
        } else {
            const blob = await mergeTiles(
                state.downloadResults.results,
                mergeZoom, minX, minY, cols, rows,
                state.settings.format,
                (percent) => {
                    if (btn) btn.innerHTML = `拼锟斤拷锟斤拷 ${percent}%`;
                    if (stitchFill) stitchFill.style.width = `${percent}%`;
                    if (stitchText) stitchText.textContent = `${percent}%`;
                }
            );
            await saveFileManaged(blob, fileName);
            upsertTaskRecord({
                id: taskId,
                stitch: { status: 'success', error: '', path: fileName }
            });
        }

        if (stitchFill) stitchFill.style.width = '100%';
        if (stitchText) stitchText.textContent = '100%';

        if (state.settings.format === 'jpg' || state.settings.format === 'png' || state.settings.format === 'tif') {
            const wgs84Bounds = tileRangeToWgs84Bounds(minX, minY, cols, rows, mergeZoom);
            const tfwContent = generateWorldFileWgs84(wgs84Bounds, cols * 256, rows * 256);
            let tfwExt = 'tfw';
            if (state.settings.format === 'jpg') tfwExt = 'jgw';
            else if (state.settings.format === 'png') tfwExt = 'pgw';

            const tfwBlob = new Blob([tfwContent], { type: 'text/plain' });
            const sidecarDir = window.electronAPI && savedContext.sessionId ? savedContext.sessionId : '';
            await saveFileManaged(tfwBlob, `${baseName}.${tfwExt}`, sidecarDir);

            const prjContent = getProjectionWkt('wgs84');
            if (prjContent) {
                const prjBlob = new Blob([prjContent], { type: 'text/plain' });
                await saveFileManaged(prjBlob, `${baseName}.prj`, sidecarDir);
            }
        }
    } catch (err) {
        alert('锟斤拷图拼锟斤拷失锟斤拷: ' + err.message);
    } finally {
        if (btn) {
            btn.innerHTML = orgHtml;
            btn.disabled = false;
        }
    }
}

async function exportMerged(options = {}) {
    const hasResults = state.downloadResults && state.downloadResults.results && state.downloadResults.results.size > 0;
    const hasContext = !!(options.context || state.lastDownloadContext);

    if (!hasResults && !hasContext) return;

    const savedContext = options.context || state.lastDownloadContext;
    if (!savedContext) return;
    const taskId = options.taskId || savedContext.sessionId;

    const mergeZoom = savedContext.zMax;
    const range = savedContext.stitchRange;
    let cols, rows, minX, minY;

    if (range) {
        cols = range.cols;
        rows = range.rows;
        minX = range.minX;
        minY = range.minY;
    } else {
        const fallback = getTilesInBounds(savedContext.bounds, mergeZoom);
        cols = fallback.cols;
        rows = fallback.rows;
        minX = fallback.minX;
        minY = fallback.minY;
    }

    const progressPanel = document.getElementById('download-panel');
    const stitchGroup = document.getElementById('stitch-progress-group');
    const stitchFill = document.getElementById('stitch-progress-fill');
    const stitchText = document.getElementById('stitch-progress-text');
    const statusText = document.querySelector('.status-success') || document.getElementById('progress-text');

    if (progressPanel && progressPanel.classList.contains('hidden')) {
        progressPanel.classList.remove('hidden');
    }
    if (stitchGroup) stitchGroup.classList.remove('hidden');

    const btn = document.getElementById('btn-export-merged');
    const orgHtml = btn ? btn.innerHTML : '拼锟接达拷图';
    if (btn) {
        btn.innerHTML = '拼锟斤拷锟斤拷...';
        btn.disabled = true;
    }

    document.getElementById('download-complete').classList.add('hidden');
    if (stitchFill) stitchFill.style.width = '0%';
    if (stitchText) stitchText.textContent = '0%';
    if (statusText) statusText.textContent = `锟斤拷锟斤拷准锟斤拷锟较成憋拷锟斤拷锟斤拷片 (${cols * rows} 锟斤拷)...`;

    upsertTaskRecord({
        id: taskId,
        stitch: { status: 'running', error: '', path: savedContext.mergedImagePath || '', progress: 0 }
    });

    try {
        const timestamp = Date.now();
        const baseName = `emapdown_merged_z${mergeZoom}_${timestamp}`;
        const fileName = `${baseName}.${state.settings.format}`;

        if (window.electronAPI && window.electronAPI.isElectron && state.settings.localPath) {
            console.log(`[Stitcher] Using native mode for ${cols * rows} tiles...`);
            const nativeParams = {
                tilesDir: `${state.settings.localPath}/${savedContext.sessionId}/tiles/${savedContext.provider.id}`,
                zoom: mergeZoom,
                minX,
                minY,
                cols,
                rows,
                outputFile: `${state.settings.localPath}/${savedContext.sessionId}/${fileName}`,
                format: state.settings.format,
                template: state.settings.folderTemplate
            };

            const res = await window.electronAPI.stitchTilesNative(nativeParams);
            if (!res.success) throw new Error(res.error);

            if (res.actualMinX !== undefined) {
                minX = res.actualMinX;
                minY = res.actualMinY;
            }
            if (res.actualCols !== undefined) cols = res.actualCols;
            if (res.actualRows !== undefined) rows = res.actualRows;

            if (stitchFill) stitchFill.style.width = '100%';
            if (stitchText) stitchText.textContent = '100%';
            if (statusText) {
                statusText.innerHTML = `拼锟斤拷锟斤拷锟?br/><small style="font-weight:normal; opacity:0.8;">锟斤拷锟斤拷募锟? ${res.path}</small>`;
            }
            if (state.lastDownloadContext) {
                state.lastDownloadContext.mergedImagePath = res.path;
            }
            upsertTaskRecord({
                id: taskId,
                stitch: { status: 'success', error: '', path: res.path, progress: 100 }
            });
            console.log(`[Stitcher] Native stitch completed: ${res.path}`);
        } else {
            const blob = await mergeTiles(
                state.downloadResults.results,
                mergeZoom,
                minX,
                minY,
                cols,
                rows,
                state.settings.format,
                (percent) => {
                    if (btn) btn.innerHTML = `拼锟斤拷锟斤拷 ${percent}%`;
                    if (stitchFill) stitchFill.style.width = `${percent}%`;
                    if (stitchText) stitchText.textContent = `${percent}%`;
                    upsertTaskRecord({
                        id: taskId,
                        stitch: { status: 'running', progress: percent }
                    });
                }
            );
            await saveFileManaged(blob, fileName);
            upsertTaskRecord({
                id: taskId,
                stitch: { status: 'success', error: '', path: fileName, progress: 100 }
            });
        }

        if (stitchFill) stitchFill.style.width = '100%';
        if (stitchText) stitchText.textContent = '100%';

        if (state.settings.format === 'jpg' || state.settings.format === 'png' || state.settings.format === 'tif') {
            const wgs84Bounds = tileRangeToWgs84Bounds(minX, minY, cols, rows, mergeZoom);
            const tfwContent = generateWorldFileWgs84(wgs84Bounds, cols * 256, rows * 256);
            let tfwExt = 'tfw';
            if (state.settings.format === 'jpg') tfwExt = 'jgw';
            else if (state.settings.format === 'png') tfwExt = 'pgw';

            const tfwBlob = new Blob([tfwContent], { type: 'text/plain' });
            const sidecarDir = window.electronAPI && savedContext.sessionId ? savedContext.sessionId : '';
            await saveFileManaged(tfwBlob, `${baseName}.${tfwExt}`, sidecarDir);

            const prjContent = getProjectionWkt('wgs84');
            if (prjContent) {
                const prjBlob = new Blob([prjContent], { type: 'text/plain' });
                await saveFileManaged(prjBlob, `${baseName}.prj`, sidecarDir);
            }
        }
    } catch (err) {
        upsertTaskRecord({
            id: taskId,
            stitch: {
                status: 'failed',
                error: err.message,
                path: savedContext.mergedImagePath || '',
                progress: getTaskById(taskId)?.stitch?.progress || 0
            }
        });
        alert('锟斤拷图拼锟斤拷失锟斤拷: ' + err.message);
    } finally {
        if (btn) {
            btn.innerHTML = orgHtml;
            btn.disabled = false;
        }
    }
};

function initWaybackRangeSlider() {
    const inputMin = document.getElementById('range-input-min');
    const inputMax = document.getElementById('range-input-max');
    const labelMin = document.getElementById('range-label-min');
    const labelMax = document.getElementById('range-label-max');
    const fill = document.getElementById('range-slider-fill');
    const startDateHidden = document.getElementById('wayback-start-date');
    const endDateHidden = document.getElementById('wayback-end-date');

    if (!inputMin || !inputMax || waybackAllVintages.length === 0) return;

    const total = waybackAllVintages.length - 1;
    inputMin.max = total;
    inputMax.max = total;
    inputMin.value = 0;
    inputMax.value = total;

    const updateSlider = (e) => {
        let minVal = parseInt(inputMin.value);
        let maxVal = parseInt(inputMax.value);

        // Clamping logic to prevent handles from crossing
        if (minVal > maxVal) {
            if (e && e.target === inputMin) {
                inputMin.value = maxVal;
                minVal = maxVal;
            } else {
                inputMax.value = minVal;
                maxVal = minVal;
            }
        }

        const vMin = waybackAllVintages[minVal];
        const vMax = waybackAllVintages[maxVal];

        if (labelMin) labelMin.textContent = vMin.dateStr;
        if (labelMax) labelMax.textContent = vMax.dateStr;

        // Update hidden inputs for existing filter logic
        if (startDateHidden) startDateHidden.value = vMin.dateStr;
        if (endDateHidden) endDateHidden.value = vMax.dateStr;

        // Visual fill sync
        const minPct = (minVal / total) * 100;
        const maxPct = (maxVal / total) * 100;
        if (fill) {
            fill.style.left = `${minPct}%`;
            fill.style.width = `${maxPct - minPct}%`;
        }
    };

    const handleRelease = () => {
        toggleWaybackLocalFilter(true);
    };

    inputMin.oninput = updateSlider;
    inputMax.oninput = updateSlider;
    inputMin.onchange = handleRelease;
    inputMax.onchange = handleRelease;

    // Initial sync
    updateSlider();
}




















