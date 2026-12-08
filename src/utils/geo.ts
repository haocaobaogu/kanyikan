import type { ChinaPresetLocation, GeoLocation } from '../types';

const EARTH_A = 6378245.0;
const EARTH_EE = 0.006693421622965943;

function isOutsideChina(lat: number, lng: number): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function deltaLat(x: number, y: number): number {
  let ret =
    -100.0 +
    2.0 * x +
    3.0 * y +
    0.2 * y * y +
    0.1 * x * y +
    0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function deltaLng(x: number, y: number): number {
  let ret =
    300.0 +
    x +
    2.0 * y +
    0.1 * x * x +
    0.1 * x * y +
    0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

/**
 * Convert raw camera EXIF WGS-84 GPS coordinates to GCJ-02 for accurate placement on Amap.
 */
export function wgs84ToGcj02(lat: number, lng: number): { lat: number; lng: number } {
  if (isOutsideChina(lat, lng)) {
    return { lat, lng };
  }
  const dLat = deltaLat(lng - 105.0, lat - 35.0);
  const dLng = deltaLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  const sinLat = Math.sin(radLat);
  const magic = 1 - EARTH_EE * sinLat * sinLat;
  const sqrtMagic = Math.sqrt(magic);
  const adjLat = (dLat * 180.0) / (((EARTH_A * (1 - EARTH_EE)) / (magic * sqrtMagic)) * Math.PI);
  const adjLng = (dLng * 180.0) / ((EARTH_A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return {
    lat: Number((lat + adjLat).toFixed(6)),
    lng: Number((lng + adjLng).toFixed(6)),
  };
}

/**
 * Approximate inverse transform from GCJ-02 back to WGS-84 for EXIF export.
 */
export function gcj02ToWgs84(lat: number, lng: number): { lat: number; lng: number } {
  if (isOutsideChina(lat, lng)) {
    return { lat, lng };
  }
  const shifted = wgs84ToGcj02(lat, lng);
  return {
    lat: Number((lat * 2 - shifted.lat).toFixed(6)),
    lng: Number((lng * 2 - shifted.lng).toFixed(6)),
  };
}

export function formatCoordinates(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}°${latDir}, ${Math.abs(lng).toFixed(4)}°${lngDir}`;
}

export function haversineDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function calculateJourneyDistanceKm(points: { lat: number; lng: number }[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineDistanceKm(points[i - 1], points[i]);
  }
  return Math.round(total);
}

export const CHINA_PRESET_LOCATIONS: ChinaPresetLocation[] = [
  { name: '杭州 · 西湖集贤亭', province: '浙江', city: '杭州', lat: 30.2564, lng: 120.1558, keywords: ['hangzhou', 'xihu', '西湖', '浙江'] },
  { name: '川西 · 稻城亚丁牛奶海', province: '四川', city: '甘孜', lat: 28.4148, lng: 100.3412, keywords: ['daocheng', 'yading', 'sichuan', '川西', '稻城', '亚丁'] },
  { name: '上海 · 外滩万国建筑群', province: '上海', city: '上海', lat: 31.2397, lng: 121.4908, keywords: ['shanghai', 'waitan', 'bund', '陆家嘴', '外滩'] },
  { name: '云南 · 丽江大研古城', province: '云南', city: '丽江', lat: 26.8721, lng: 100.233, keywords: ['lijiang', 'yunnan', '古城', '纳西'] },
  { name: '新疆 · 喀纳斯月亮湾', province: '新疆', city: '阿勒泰', lat: 48.6512, lng: 87.0185, keywords: ['kanas', 'xinjiang', '喀纳斯', '阿勒泰', '北疆'] },
  { name: '北京 · 故宫西北角楼', province: '北京', city: '北京', lat: 39.9228, lng: 116.3913, keywords: ['beijing', 'gugong', '角楼', '紫禁城'] },
  { name: '西藏 · 拉萨布达拉宫', province: '西藏', city: '拉萨', lat: 29.6555, lng: 91.1185, keywords: ['lhasa', 'tibet', '拉萨', '布达拉宫'] },
  { name: '四川 · 九寨沟五花海', province: '四川', city: '阿坝', lat: 33.1603, lng: 103.8886, keywords: ['jiuzhaigou', '九寨沟', '阿坝'] },
  { name: '青海 · 茶卡盐湖', province: '青海', city: '海西', lat: 36.6889, lng: 99.0836, keywords: ['chaka', 'qinghai', '茶卡', '盐湖'] },
  { name: '重庆 · 洪崖洞与千厮门大桥', province: '重庆', city: '重庆', lat: 29.5623, lng: 106.5794, keywords: ['chongqing', '洪崖洞', '山城'] },
  { name: '陕西 · 西安大雁塔', province: '陕西', city: '西安', lat: 34.2191, lng: 108.9641, keywords: ['xian', '长安', '大雁塔'] },
  { name: '云南 · 大理洱海龙龛码头', province: '云南', city: '大理', lat: 25.7204, lng: 100.1932, keywords: ['dali', 'erhai', '大理', '洱海'] },
  { name: '广西 · 桂林阳朔漓江', province: '广西', city: '桂林', lat: 24.7784, lng: 110.4966, keywords: ['guilin', 'yangshuo', '桂林', '阳朔', '漓江'] },
  { name: '安徽 · 黄山光明顶', province: '安徽', city: '黄山', lat: 30.1322, lng: 118.1704, keywords: ['huangshan', '黄山', '云海'] },
  { name: '甘肃 · 敦煌鸣沙山月牙泉', province: '甘肃', city: '酒泉', lat: 40.0879, lng: 94.6685, keywords: ['dunhuang', '敦煌', '沙漠', '月牙泉'] },
  { name: '福建 · 厦门鼓浪屿', province: '福建', city: '厦门', lat: 24.4472, lng: 118.0672, keywords: ['xiamen', 'gulangyu', '厦门', '鼓浪屿'] },
  { name: '湖南 · 张家界武陵源', province: '湖南', city: '张家界', lat: 29.3459, lng: 110.4342, keywords: ['zhangjiajie', '张家界', '武陵源'] },
  { name: '江苏 · 苏州拙政园', province: '江苏', city: '苏州', lat: 31.3242, lng: 120.6295, keywords: ['suzhou', '苏州', '园林', '江南'] },
  { name: '广东 · 深圳湾公园', province: '广东', city: '深圳', lat: 22.5176, lng: 113.9499, keywords: ['shenzhen', '深圳', '大湾区'] },
  { name: '山东 · 青岛栈桥海岸', province: '山东', city: '青岛', lat: 36.0609, lng: 120.3189, keywords: ['qingdao', '青岛', '海岸'] },
  { name: '内蒙古 · 呼伦贝尔莫尔格勒河', province: '内蒙古', city: '呼伦贝尔', lat: 49.4614, lng: 119.9367, keywords: ['hulunbuir', '草原', '呼伦贝尔'] },
  { name: '黑龙江 · 哈尔滨圣索菲亚教堂', province: '黑龙江', city: '哈尔滨', lat: 45.7704, lng: 126.6272, keywords: ['harbin', '哈尔滨', '冰雪'] },
  { name: '四川 · 成都锦里古街', province: '四川', city: '成都', lat: 30.6468, lng: 104.0499, keywords: ['chengdu', '成都', '锦里'] },
  { name: '海南 · 三亚亚龙湾', province: '海南', city: '三亚', lat: 18.2022, lng: 109.6391, keywords: ['sanya', '三亚', '海南'] },
];

export function findNearestPresetLocation(lat: number, lng: number): GeoLocation {
  let nearest = CHINA_PRESET_LOCATIONS[0];
  let bestDist = Infinity;
  for (const item of CHINA_PRESET_LOCATIONS) {
    const d = haversineDistanceKm({ lat, lng }, { lat: item.lat, lng: item.lng });
    if (d < bestDist) {
      bestDist = d;
      nearest = item;
    }
  }
  if (bestDist <= 65) {
    return {
      name: nearest.name,
      province: nearest.province,
      city: nearest.city,
      lat,
      lng,
      coordSystem: 'GCJ02',
    };
  }
  return {
    name: `自定义坐标 (${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E)`,
    province: '中国',
    city: nearest.city + '附近',
    lat,
    lng,
    coordSystem: 'GCJ02',
  };
}
