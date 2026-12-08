import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Search, X } from 'lucide-react';
import type { GeoLocation } from '../types';
import {
  CHINA_PRESET_LOCATIONS,
  findNearestPresetLocation,
  wgs84ToGcj02,
} from '../utils/geo';

interface GeoTagModalProps {
  subjectTitle: string;
  initialLocation: GeoLocation | null;
  onSave: (location: GeoLocation | null) => void;
  onClose: () => void;
}

export function GeoTagModal({
  subjectTitle,
  initialLocation,
  onSave,
  onClose,
}: GeoTagModalProps) {
  const miniMapRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  const [name, setName] = useState(initialLocation?.name ?? '');
  const [province, setProvince] = useState(initialLocation?.province ?? '');
  const [city, setCity] = useState(initialLocation?.city ?? '');
  const [latInput, setLatInput] = useState(
    initialLocation ? String(initialLocation.lat) : '30.2564'
  );
  const [lngInput, setLngInput] = useState(
    initialLocation ? String(initialLocation.lng) : '120.1558'
  );
  const [inputCoordSystem, setInputCoordSystem] = useState<'GCJ02' | 'WGS84'>('GCJ02');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CHINA_PRESET_LOCATIONS.slice(0, 8);
    return CHINA_PRESET_LOCATIONS.filter(
      (loc) =>
        loc.name.toLowerCase().includes(q) ||
        loc.province.toLowerCase().includes(q) ||
        loc.city.toLowerCase().includes(q) ||
        loc.keywords.some((k) => k.toLowerCase().includes(q))
    ).slice(0, 8);
  }, [searchQuery]);

  useEffect(() => {
    if (!miniMapRef.current || mapInstanceRef.current) return;

    const startLat = initialLocation?.lat ?? 34.5;
    const startLng = initialLocation?.lng ?? 108.9;
    const startZoom = initialLocation ? 10 : 4;

    const map = L.map(miniMapRef.current, {
      center: [startLat, startLng],
      zoom: startZoom,
      minZoom: 3,
      maxZoom: 18,
    });

    L.tileLayer(
      'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
      {
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        attribution: '高德地图',
      }
    ).addTo(map);

    const marker = L.circleMarker([startLat, startLng], {
      radius: 9,
      color: '#050505',
      weight: 2,
      fillColor: '#F2B705',
      fillOpacity: 1,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      marker.setLatLng([lat, lng]);
      setLatInput(String(lat));
      setLngInput(String(lng));
      setInputCoordSystem('GCJ02');
      const guessed = findNearestPresetLocation(lat, lng);
      setName((prev) => prev || guessed.name);
      setProvince((prev) => prev || guessed.province);
      setCity((prev) => prev || guessed.city);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    const timer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, [initialLocation]);

  const applyPreset = (preset: (typeof CHINA_PRESET_LOCATIONS)[number]) => {
    setName(preset.name);
    setProvince(preset.province);
    setCity(preset.city);
    setLatInput(String(preset.lat));
    setLngInput(String(preset.lng));
    setInputCoordSystem('GCJ02');
    markerRef.current?.setLatLng([preset.lat, preset.lng]);
    mapInstanceRef.current?.flyTo([preset.lat, preset.lng], 11, { duration: 0.65 });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawLat = Number.parseFloat(latInput);
    const rawLng = Number.parseFloat(lngInput);
    if (Number.isNaN(rawLat) || Number.isNaN(rawLng)) return;

    const finalCoords =
      inputCoordSystem === 'WGS84' ? wgs84ToGcj02(rawLat, rawLng) : { lat: rawLat, lng: rawLng };
    const fallback = findNearestPresetLocation(finalCoords.lat, finalCoords.lng);

    onSave({
      name: name.trim() || fallback.name,
      province: province.trim() || fallback.province,
      city: city.trim() || fallback.city,
      lat: finalCoords.lat,
      lng: finalCoords.lng,
      coordSystem: 'GCJ02',
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="标记地理位置"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-[#0e0e12] border border-white/12 rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">标记地理位置</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              正在为「{subjectTitle}」设置高德地图落点坐标
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Quick China Landmark Search */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search
                className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="快捷检索中国城市与摄影地标（如：西湖、稻城、外滩、拉萨、喀纳斯）..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-[#16161c] border border-white/10 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#F2B705]"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {filteredPresets.map((loc) => (
                <button
                  key={loc.name}
                  type="button"
                  onClick={() => applyPreset(loc)}
                  className="px-2.5 py-1.5 text-xs text-left text-zinc-300 hover:text-[#F2B705] bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] rounded-lg transition-colors truncate cursor-pointer"
                >
                  {loc.name}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Amap Picker */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>直接点击下方高德地图拾取坐标</span>
              <span className="font-mono-data text-zinc-500">支持缩放与拖拽</span>
            </div>
            <div
              ref={miniMapRef}
              className="amap-dark-map w-full h-56 rounded-xl overflow-hidden border border-white/10 cursor-crosshair"
            />
          </div>

          {/* Editable Location Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3 space-y-1">
              <label htmlFor="geo-name" className="text-xs text-zinc-400">
                地点名称
              </label>
              <input
                id="geo-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：杭州 · 西湖集贤亭"
                className="w-full px-3.5 py-2 text-sm bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="geo-province" className="text-xs text-zinc-400">
                省份 / 区域
              </label>
              <input
                id="geo-province"
                type="text"
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                placeholder="例如：浙江"
                className="w-full px-3.5 py-2 text-sm bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="geo-city" className="text-xs text-zinc-400">
                城市
              </label>
              <input
                id="geo-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="例如：杭州"
                className="w-full px-3.5 py-2 text-sm bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="geo-sys" className="text-xs text-zinc-400">
                输入坐标系
              </label>
              <select
                id="geo-sys"
                value={inputCoordSystem}
                onChange={(e) => setInputCoordSystem(e.target.value as 'GCJ02' | 'WGS84')}
                className="w-full px-3 py-2 text-sm bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
              >
                <option value="GCJ02">GCJ-02 (高德地图)</option>
                <option value="WGS84">WGS-84 (自动纠偏)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="geo-lat" className="text-xs text-zinc-400">
                纬度 Latitude
              </label>
              <input
                id="geo-lat"
                type="text"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono-data bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="geo-lng" className="text-xs text-zinc-400">
                经度 Longitude
              </label>
              <input
                id="geo-lng"
                type="text"
                value={lngInput}
                onChange={(e) => setLngInput(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono-data bg-[#16161c] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#F2B705]"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between gap-3">
            {initialLocation ? (
              <button
                type="button"
                onClick={() => onSave(null)}
                className="px-3.5 py-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
              >
                清除位置标记
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white bg-white/5 rounded-lg transition-colors cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-[#050505] bg-[#F2B705] hover:bg-[#ffca28] rounded-lg transition-colors cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>保存坐标并落点地图</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
