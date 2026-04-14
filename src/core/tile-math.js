/**
 * 瓦片坐标计算工具
 * 支持 WGS84 ↔ XYZ 瓦片坐标互转
 * 支持 GCJ-02 偏移（高德/腾讯）
 * 支持百度 BD-09 坐标系
 */

const PI = Math.PI;
const X_PI = PI * 3000.0 / 180.0;
const EARTH_RADIUS = 6378137.0;
const ORIGIN_SHIFT = PI * EARTH_RADIUS;

/**
 * 获取指定纬度和缩放级别的分辨率（米/像素）
 * @param {number} lat - 纬度
 * @param {number} zoom - 缩放级别
 * @returns {number}
 */
export function getResolution(lat, zoom) {
  return (Math.cos(lat * PI / 180) * 2 * PI * EARTH_RADIUS) / (256 * Math.pow(2, zoom));
}

// --- WGS84 ↔ Tile Coordinate Conversion ---

/**
 * 经纬度转瓦片坐标
 * @param {number} lng - 经度
 * @param {number} lat - 纬度
 * @param {number} zoom - 缩放级别
 * @returns {{x: number, y: number}}
 */
export function lngLatToTile(lng, lat, zoom) {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / PI) / 2) * n
  );
  return { x: Math.max(0, Math.min(n - 1, x)), y: Math.max(0, Math.min(n - 1, y)) };
}

/**
 * 瓦片坐标转经纬度（瓦片左上角）
 * @param {number} x
 * @param {number} y
 * @param {number} zoom
 * @returns {{lng: number, lat: number}}
 */
export function tileToLngLat(x, y, zoom) {
  const n = Math.pow(2, zoom);
  const lng = (x / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(PI * (1 - (2 * y) / n)));
  const lat = (latRad * 180) / PI;
  return { lng, lat };
}

export function tileRangeToWgs84Bounds(minX, minY, cols, rows, zoom) {
  const topLeft = tileToLngLat(minX, minY, zoom);
  const bottomRight = tileToLngLat(minX + cols, minY + rows, zoom);
  return {
    west: topLeft.lng,
    north: topLeft.lat,
    east: bottomRight.lng,
    south: bottomRight.lat,
  };
}

/**
 * 计算矩形区域内所有瓦片
 * @param {{south: number, west: number, north: number, east: number}} bounds
 * @param {number} zoom
 * @param {string} projection
 * @returns {{tiles: Array<{x:number, y:number, z:number}>, cols: number, rows: number}}
 */
export function getTilesInBounds(bounds, zoom, projection = 'wgs84') {
  const range = getTileRange(bounds, zoom, projection);

  const tiles = [];
  for (let y = range.minY; y <= range.maxY; y++) {
    for (let x = range.minX; x <= range.maxX; x++) {
      tiles.push({ x, y, z: zoom });
    }
  }
  return {
    tiles,
    cols: range.cols,
    rows: range.rows,
    minX: range.minX,
    minY: range.minY,
  };
}

export function getTileRange(bounds, zoom, projection = 'wgs84') {
  const northWest = normalizeForProjection(bounds.west, bounds.north, projection);
  const southEast = normalizeForProjection(bounds.east, bounds.south, projection);
  const min = lngLatToTile(northWest.lng, northWest.lat, zoom);
  const max = lngLatToTile(southEast.lng, southEast.lat, zoom);

  return {
    minX: min.x,
    minY: min.y,
    maxX: max.x,
    maxY: max.y,
    cols: max.x - min.x + 1,
    rows: max.y - min.y + 1,
  };
}

/**
 * 估算多个zoom级别的瓦片总数
 * @param {{south: number, west: number, north: number, east: number}} bounds
 * @param {number} zoomMin
 * @param {number} zoomMax
 * @returns {{total: number, perZoom: Array<{zoom: number, count: number}>}}
 */
export function estimateTileCount(bounds, zoomMin, zoomMax, projection = 'wgs84') {
  let total = 0;
  const perZoom = [];
  for (let z = zoomMin; z <= zoomMax; z++) {
    const { tiles } = getTilesInBounds(bounds, z, projection);
    perZoom.push({ zoom: z, count: tiles.length });
    total += tiles.length;
  }
  return { total, perZoom };
}

// --- GCJ-02 偏移 (中国国测局坐标系，高德/腾讯使用) ---

function isInChina(lng, lat) {
  return lng >= 72.004 && lng <= 137.8347 && lat >= 0.8293 && lat <= 55.8271;
}

function transformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320.0 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
  return ret;
}

const EE = 0.00669342162296594323;
const A = 6378245.0;

/**
 * WGS84 → GCJ-02
 */
export function wgs84ToGcj02(lng, lat) {
  if (!isInChina(lng, lat)) return { lng, lat };
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return { lng: lng + dLng, lat: lat + dLat };
}

/**
 * GCJ-02 → BD-09 (百度坐标系)
 */
export function gcj02ToBd09(lng, lat) {
  const z = Math.sqrt(lng * lng + lat * lat) + 0.00002 * Math.sin(lat * X_PI);
  const theta = Math.atan2(lat, lng) + 0.000003 * Math.cos(lng * X_PI);
  return {
    lng: z * Math.cos(theta) + 0.0065,
    lat: z * Math.sin(theta) + 0.006,
  };
}

/**
 * WGS84 → BD-09
 */
export function wgs84ToBd09(lng, lat) {
  const gcj = wgs84ToGcj02(lng, lat);
  return gcj02ToBd09(gcj.lng, gcj.lat);
}

function normalizeForProjection(lng, lat, projection = 'wgs84') {
  if (projection === 'gcj02') return wgs84ToGcj02(lng, lat);
  if (projection === 'bd09') return wgs84ToBd09(lng, lat);
  return { lng, lat };
}

// --- Bing Maps Quadkey ---

/**
 * 瓦片坐标转 Bing Quadkey
 */
export function tileToQuadkey(x, y, z) {
  let quadkey = '';
  for (let i = z; i > 0; i--) {
    let digit = 0;
    const mask = 1 << (i - 1);
    if ((x & mask) !== 0) digit += 1;
    if ((y & mask) !== 0) digit += 2;
    quadkey += digit.toString();
  }
  return quadkey;
}

// --- 腾讯地图 Y 坐标翻转 ---

/**
 * 腾讯地图 Y 坐标翻转
 */
export function toTencentY(y, zoom) {
  return Math.pow(2, zoom) - 1 - y;
}

/**
 * 生成 TFW (World File) 参数
 * @param {number} minX 
 * @param {number} minY 
 * @param {number} zoom 
 * @returns {string} 6行参数文本
 */
export function generateWorldFileMercator(minX, minY, zoom) {
  const tl = tileToMercatorMeters(minX, minY, zoom);
  const nextX = tileToMercatorMeters(minX + 1, minY, zoom);
  const nextY = tileToMercatorMeters(minX, minY + 1, zoom);

  const pixelSizeX = (nextX.x - tl.x) / 256;
  const pixelSizeY = (nextY.y - tl.y) / 256;

  // Center of the top-left pixel
  const centerX = tl.x + (pixelSizeX / 2);
  const centerY = tl.y + (pixelSizeY / 2);

  return [
    pixelSizeX.toFixed(12),
    "0.000000000000",
    "0.000000000000",
    pixelSizeY.toFixed(12),
    centerX.toFixed(12),
    centerY.toFixed(12)
  ].join('\n');
}

export function generateWorldFileWgs84(bounds, widthPx, heightPx) {
  const pixelSizeX = (bounds.east - bounds.west) / widthPx;
  const pixelSizeY = (bounds.north - bounds.south) / heightPx;
  const centerX = bounds.west + (pixelSizeX / 2);
  const centerY = bounds.north - (pixelSizeY / 2);

  return [
    pixelSizeX.toFixed(12),
    "0.000000000000",
    "0.000000000000",
    (-pixelSizeY).toFixed(12),
    centerX.toFixed(12),
    centerY.toFixed(12)
  ].join('\n');
}

export function getProjectionWkt(projection = 'wgs84') {
  if (projection !== 'wgs84') return '';
  return 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AXIS["Longitude",EAST],AXIS["Latitude",NORTH],AUTHORITY["EPSG","4326"]]';
}

function tileToMercatorMeters(x, y, zoom) {
  const n = Math.pow(2, zoom);
  return {
    x: (x / n) * 2 * ORIGIN_SHIFT - ORIGIN_SHIFT,
    y: ORIGIN_SHIFT - (y / n) * 2 * ORIGIN_SHIFT,
  };
}
