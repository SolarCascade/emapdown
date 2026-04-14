import { tileToQuadkey, toTencentY } from './tile-math.js';

const NETWORK_MODE_DIRECT = 'direct';
const NETWORK_MODE_PROXY = 'proxy';
const NETWORK_MODE_SMART = 'smart';
const FORCE_LOCAL_DIRECT_MODE = true;

const providers = [
    {
        id: 'google_satellite',
        name: 'Google \u536b\u661f',
        group: 'international',
        type: 'xyz',
        url: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 20,
        attribution: 'Google',
        projection: 'wgs84',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_SMART,
        downloadMode: NETWORK_MODE_PROXY,
        browseProbeGroup: 'google',
    },
    {
        id: 'google_hybrid',
        name: 'Google \u6df7\u5408',
        group: 'international',
        type: 'xyz',
        url: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 20,
        attribution: 'Google',
        projection: 'wgs84',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_SMART,
        downloadMode: NETWORK_MODE_PROXY,
        browseProbeGroup: 'google',
    },
    {
        id: 'google_road',
        name: 'Google \u8857\u9053',
        group: 'international',
        type: 'xyz',
        url: 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 20,
        attribution: 'Google',
        projection: 'wgs84',
        tileFormat: 'png',
        browseMode: NETWORK_MODE_SMART,
        downloadMode: NETWORK_MODE_PROXY,
        browseProbeGroup: 'google',
    },
    {
        id: 'google_terrain',
        name: 'Google \u5730\u5f62',
        group: 'international',
        type: 'xyz',
        url: 'https://mt{s}.google.com/vt/lyrs=t&x={x}&y={y}&z={z}',
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 15,
        attribution: 'Google',
        projection: 'wgs84',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_SMART,
        downloadMode: NETWORK_MODE_PROXY,
        browseProbeGroup: 'google',
    },
    {
        id: 'bing_satellite',
        name: 'Bing \u536b\u661f',
        group: 'international',
        type: 'quadkey',
        url: (x, y, z, s) => {
            const q = tileToQuadkey(x, y, z);
            return `https://ecn.t${s}.tiles.virtualearth.net/tiles/a${q}.jpeg?g=587`;
        },
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 19,
        attribution: 'Microsoft',
        projection: 'wgs84',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_SMART,
        downloadMode: NETWORK_MODE_PROXY,
        browseProbeGroup: 'bing',
    },
    {
        id: 'bing_road',
        name: 'Bing \u8857\u9053',
        group: 'international',
        type: 'quadkey',
        url: (x, y, z, s) => {
            const q = tileToQuadkey(x, y, z);
            return `https://ecn.t${s}.tiles.virtualearth.net/tiles/r${q}.jpeg?g=587&mkt=zh-cn`;
        },
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 19,
        attribution: 'Microsoft',
        projection: 'wgs84',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_SMART,
        downloadMode: NETWORK_MODE_PROXY,
        browseProbeGroup: 'bing',
    },
    {
        id: 'esri_satellite',
        name: 'Esri \u536b\u661f',
        group: 'international',
        type: 'xyz',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        subdomains: [],
        maxZoom: 19,
        attribution: 'Esri',
        projection: 'wgs84',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'esri_street',
        name: 'Esri \u8857\u9053',
        group: 'international',
        type: 'xyz',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        subdomains: [],
        maxZoom: 19,
        attribution: 'Esri',
        projection: 'wgs84',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'osm_standard',
        name: 'OpenStreetMap',
        group: 'international',
        type: 'xyz',
        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        subdomains: ['a', 'b', 'c'],
        maxZoom: 19,
        attribution: 'OpenStreetMap',
        projection: 'wgs84',
        tileFormat: 'png',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'carto_dark',
        name: 'Carto \u6697\u8272',
        group: 'international',
        type: 'xyz',
        url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        subdomains: ['a', 'b', 'c', 'd'],
        maxZoom: 20,
        attribution: 'CARTO',
        projection: 'wgs84',
        tileFormat: 'png',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'carto_light',
        name: 'Carto \u4eae\u8272',
        group: 'international',
        type: 'xyz',
        url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png',
        subdomains: ['a', 'b', 'c', 'd'],
        maxZoom: 20,
        attribution: 'CARTO',
        projection: 'wgs84',
        tileFormat: 'png',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'esri_wayback',
        name: 'Esri \u5386\u53f2\u5f71\u50cf',
        group: 'international',
        type: 'xyz',
        url: (x, y, z, s, token, extra) => {
            const vintage = extra && extra.vintage ? extra.vintage : '111';
            return `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${vintage}/${z}/${y}/${x}`;
        },
        subdomains: [],
        maxZoom: 19,
        attribution: 'Esri \u5386\u53f2\u5f71\u50cf',
        projection: 'wgs84',
        tileFormat: 'jpg',
        isWayback: true,
        browseMode: NETWORK_MODE_PROXY,
        downloadMode: NETWORK_MODE_PROXY,
    },
    {
        id: 'tianditu_satellite',
        name: '\u5929\u5730\u56fe\u536b\u661f',
        group: 'china',
        type: 'wmts',
        url: (x, y, z, s, token) =>
            `https://t${s}.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL=${x}&TILEROW=${y}&TILEMATRIX=${z}&tk=${token || ''}`,
        subdomains: ['0', '1', '2', '3', '4', '5', '6', '7'],
        maxZoom: 18,
        attribution: '\u5929\u5730\u56fe',
        projection: 'wgs84',
        tileFormat: 'jpg',
        requiresToken: true,
        tokenKey: 'tianditu',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'tianditu_label',
        name: '\u5929\u5730\u56fe\u6807\u6ce8',
        group: 'china',
        type: 'wmts',
        url: (x, y, z, s, token) =>
            `https://t${s}.tianditu.gov.cn/cia_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cia&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL=${x}&TILEROW=${y}&TILEMATRIX=${z}&tk=${token || ''}`,
        subdomains: ['0', '1', '2', '3', '4', '5', '6', '7'],
        maxZoom: 18,
        attribution: '\u5929\u5730\u56fe',
        projection: 'wgs84',
        tileFormat: 'png',
        requiresToken: true,
        tokenKey: 'tianditu',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'tianditu_road',
        name: '\u5929\u5730\u56fe\u77e2\u91cf',
        group: 'china',
        type: 'wmts',
        url: (x, y, z, s, token) =>
            `https://t${s}.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL=${x}&TILEROW=${y}&TILEMATRIX=${z}&tk=${token || ''}`,
        subdomains: ['0', '1', '2', '3', '4', '5', '6', '7'],
        maxZoom: 18,
        attribution: '\u5929\u5730\u56fe',
        projection: 'wgs84',
        tileFormat: 'png',
        requiresToken: true,
        tokenKey: 'tianditu',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'gaode_satellite',
        name: '\u9ad8\u5fb7\u536b\u661f',
        group: 'china',
        type: 'xyz',
        url: 'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}',
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        attribution: '\u9ad8\u5fb7\u5730\u56fe',
        projection: 'gcj02',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'gaode_road',
        name: '\u9ad8\u5fb7\u77e2\u91cf',
        group: 'china',
        type: 'xyz',
        url: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        attribution: '\u9ad8\u5fb7\u5730\u56fe',
        projection: 'gcj02',
        tileFormat: 'png',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'gaode_label',
        name: '\u9ad8\u5fb7\u6807\u6ce8',
        group: 'china',
        type: 'xyz',
        url: 'https://webst0{s}.is.autonavi.com/appmaptile?style=8&x={x}&y={y}&z={z}',
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        attribution: '\u9ad8\u5fb7\u5730\u56fe',
        projection: 'gcj02',
        tileFormat: 'png',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'tencent_satellite',
        name: '\u817e\u8baf\u536b\u661f',
        group: 'china',
        type: 'tms',
        url: (x, y, z, s) => {
            const ty = toTencentY(y, z);
            return `https://p${s}.map.gtimg.com/sateTiles/${z}/${Math.floor(x / 16)}/${Math.floor(ty / 16)}/${x}_${ty}.jpg`;
        },
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 18,
        attribution: '\u817e\u8baf\u5730\u56fe',
        projection: 'gcj02',
        tileFormat: 'jpg',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
    {
        id: 'tencent_road',
        name: '\u817e\u8baf\u77e2\u91cf',
        group: 'china',
        type: 'tms',
        url: (x, y, z, s) => {
            const ty = toTencentY(y, z);
            return `https://rt${s}.map.gtimg.com/tile?z=${z}&x=${x}&y=${ty}&type=vector&styleid=3`;
        },
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 18,
        attribution: '\u817e\u8baf\u5730\u56fe',
        projection: 'gcj02',
        tileFormat: 'png',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
    },
];

export const GROUP_LABELS = {
    international: '\u56fd\u9645\u56fe\u6e90',
    china: '\u56fd\u5185\u56fe\u6e90',
    custom: '\u81ea\u5b9a\u4e49\u56fe\u6e90',
};

export function getAllProviders() {
    return [...providers];
}

export function getProvidersByGroup() {
    const groups = {};
    for (const provider of providers) {
        if (!groups[provider.group]) groups[provider.group] = [];
        groups[provider.group].push(provider);
    }
    return groups;
}

export function getProviderById(id) {
    return providers.find((provider) => provider.id === id);
}

export function getProviderNetworkMode(provider, intent = 'browse', options = {}) {
    const overrideMode = options?.overrideMode;
    if (overrideMode === NETWORK_MODE_PROXY || overrideMode === NETWORK_MODE_DIRECT || overrideMode === NETWORK_MODE_SMART) {
        return overrideMode;
    }

    const mode = intent === 'download' ? provider?.downloadMode : provider?.browseMode;
    if (mode === NETWORK_MODE_PROXY || mode === NETWORK_MODE_DIRECT || mode === NETWORK_MODE_SMART) {
        return mode;
    }
    return provider?.forceProxy ? NETWORK_MODE_PROXY : NETWORK_MODE_DIRECT;
}

export function getConcreteProviderNetworkMode(provider, intent = 'browse', options = {}) {
    if (FORCE_LOCAL_DIRECT_MODE) {
        return NETWORK_MODE_DIRECT;
    }
    const mode = getProviderNetworkMode(provider, intent, options);
    return mode === NETWORK_MODE_SMART ? NETWORK_MODE_PROXY : mode;
}

export function shouldProxyProvider(provider, intent = 'browse', options = {}) {
    if (FORCE_LOCAL_DIRECT_MODE) {
        return false;
    }
    return getConcreteProviderNetworkMode(provider, intent, options) === NETWORK_MODE_PROXY;
}

export function isSmartBrowseProvider(provider) {
    if (FORCE_LOCAL_DIRECT_MODE) {
        return false;
    }
    return getProviderNetworkMode(provider, 'browse') === NETWORK_MODE_SMART;
}

export function getBrowseProbeKey(provider) {
    return provider?.browseProbeGroup || provider?.id || 'unknown';
}

export function buildTileUrl(provider, x, y, z, tokens = {}, extra = {}) {
    const subdomain =
        provider.subdomains.length > 0
            ? provider.subdomains[Math.abs(x + y) % provider.subdomains.length]
            : '';

    let finalUrl = '';
    if (typeof provider.url === 'function') {
        const token = provider.tokenKey ? tokens[provider.tokenKey] || '' : '';
        finalUrl = provider.url(x, y, z, subdomain, token, extra);
    } else {
        finalUrl = provider.url
            .replace('{x}', x)
            .replace('{y}', y)
            .replace('{z}', z)
            .replace('{s}', subdomain);
    }

    const intent = extra?.intent || 'browse';
    if (!shouldProxyProvider(provider, intent, { overrideMode: extra?.networkModeOverride })) {
        return finalUrl;
    }

    const proxyBase = String(extra.apiBase || '/api').replace(/\/+$/, '');
    if (intent === 'browse') {
        const params = new URLSearchParams({ url: finalUrl });
        return `${proxyBase}/proxy/browse-tile?${params.toString()}`;
    }

    const params = new URLSearchParams({
        url: finalUrl,
        intent
    });

    if (extra.authMode !== 'header') {
        params.set('token', localStorage.getItem('emapdown_token') || '');
    }

    return `${proxyBase}/proxy/tile?${params.toString()}`;
}

export function getLeafletUrl(provider) {
    if (typeof provider.url === 'function') {
        return null;
    }
    return provider.url;
}

const customProviders = [];

function fillCustomPlaceholders(template, values) {
    let result = String(template || '');
    for (const [key, value] of Object.entries(values)) {
        result = result.split(`{${key}}`).join(String(value));
    }
    return result;
}

function appendCustomKey(serviceUrl, key) {
    const normalizedServiceUrl = String(serviceUrl || '').trim();
    const normalizedKey = String(key || '').trim();
    if (!normalizedKey) {
        return normalizedServiceUrl;
    }
    if (normalizedServiceUrl.includes('{key}')) {
        return fillCustomPlaceholders(normalizedServiceUrl, {
            key: encodeURIComponent(normalizedKey)
        });
    }

    const separator = normalizedServiceUrl.includes('?') ? '&' : '?';
    return `${normalizedServiceUrl}${separator}key=${encodeURIComponent(normalizedKey)}`;
}

export function addCustomProvider(name, serviceUrl, key = '') {
    const normalizedServiceUrl = String(serviceUrl || '').trim();
    const normalizedKey = String(key || '').trim();
    const id = `custom_${Date.now()}`;
    const provider = {
        id,
        name,
        group: 'custom',
        type: 'xyz',
        url: (x, y, z, s) => appendCustomKey(fillCustomPlaceholders(normalizedServiceUrl, { x, y, z, s }), normalizedKey),
        subdomains: ['a', 'b', 'c'],
        maxZoom: 20,
        attribution: '\u81ea\u5b9a\u4e49\u56fe\u6e90',
        projection: 'wgs84',
        tileFormat: 'png',
        browseMode: NETWORK_MODE_DIRECT,
        downloadMode: NETWORK_MODE_DIRECT,
        customConfig: {
            serviceUrl: normalizedServiceUrl,
            key: normalizedKey
        }
    };
    customProviders.push(provider);
    providers.push(provider);
    return provider;
}

export function removeCustomProvider(id) {
    const providerIndex = providers.findIndex((provider) => provider.id === id);
    if (providerIndex >= 0) providers.splice(providerIndex, 1);
    const customIndex = customProviders.findIndex((provider) => provider.id === id);
    if (customIndex >= 0) customProviders.splice(customIndex, 1);
}
