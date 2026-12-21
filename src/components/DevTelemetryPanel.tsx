import { useRef } from 'react';
import { RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { GEOSPATIAL_ATTRIBUTION } from '../game/geoCoords';
import { HudSnapshot } from '../game/types';

interface DevTelemetryPanelProps {
  hud: HudSnapshot;
  onImportGeoJson: (file: File) => void;
  onFetchLiveOsm: () => void;
  onClearOsmCache: () => void;
  onClose: () => void;
}

const OSM_STATE_LABELS: Record<HudSnapshot['osmState'], { label: string; color: string }> = {
  baseline: { label: 'Baseline Arterial', color: 'text-[#cbd5e1]' },
  fetching: { label: 'Fetching Overpass...', color: 'text-[#f5b31a]' },
  live: { label: 'Live OSM', color: 'text-[#22c55e]' },
  cached: { label: 'Cached OSM', color: 'text-[#38bdf8]' },
  rate_limited: { label: 'Rate Limited (429)', color: 'text-[#f5b31a]' },
  offline: { label: 'Offline Baseline', color: 'text-[#f87171]' },
};

export function DevTelemetryPanel({
  hud,
  onImportGeoJson,
  onFetchLiveOsm,
  onClearOsmCache,
  onClose,
}: DevTelemetryPanelProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const vt = hud.vehicleTelemetry;
  const osmBadge = OSM_STATE_LABELS[hud.osmState] ?? OSM_STATE_LABELS.baseline;

  return (
    <div
      className="fixed top-20 left-3 sm:left-5 z-20 w-[290px] sm:w-[320px] max-h-[75vh] overflow-y-auto gk-scroll rounded-md border border-[#f5b31a]/40 p-3 text-[11px] font-mono text-[#e8e1d3] pointer-events-auto shadow-2xl"
      style={{ backgroundColor: 'rgba(10, 14, 19, 0.92)' }}
    >
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
        <span className="font-semibold text-[#f5b31a] tracking-wide">Telemetry · [P]</span>
        <button onClick={onClose} aria-label="Close Telemetry" className="text-[#cbbda4] hover:text-white cursor-pointer">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Render & Physics */}
      <div className="space-y-1 mb-2.5 pb-2 border-b border-white/10">
        <div className="flex justify-between">
          <span className="text-[#9e9482]">FPS / Frame</span>
          <span className={hud.fps >= 45 ? 'text-[#22c55e]' : hud.fps >= 25 ? 'text-[#f5b31a]' : 'text-[#ef4444]'}>
            {hud.fps} FPS · {hud.frameMs.toFixed(1)} ms
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9e9482]">Est. Memory</span>
          <span>{hud.memoryMb.toFixed(1)} MB</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9e9482]">Rapier 3D (60 Hz)</span>
          <span className={hud.physicsReady ? 'text-[#22c55e]' : 'text-[#f87171]'}>
            {hud.physicsReady ? 'Active' : 'Fallback'}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9e9482]">Bodies / Colliders</span>
          <span>
            {hud.physicsBodies} / {hud.physicsColliders}
          </span>
        </div>
      </div>

      {/* World Partition & Geography */}
      <div className="space-y-1 mb-2.5 pb-2 border-b border-white/10">
        <div className="text-[10px] font-semibold text-[#f5b31a]">Karachi World Partition (500 m)</div>
        <div className="flex justify-between">
          <span className="text-[#9e9482]">Sector</span>
          <span>[{hud.sectorKey}] · {hud.neighborhoodName}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9e9482]">WGS84</span>
          <span>{hud.lat.toFixed(4)}°N, {hud.lng.toFixed(4)}°E</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9e9482]">Near / Mid / Far</span>
          <span>
            {hud.nearSectors} / {hud.midSectors} / {hud.farSectors} (unl {hud.unloadedSectors})
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9e9482]">City Life</span>
          <span>{hud.rushLabel}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9e9482]">Traffic / Peds / Shops</span>
          <span>
            {hud.trafficCount} / {hud.pedestrianCount} / {Math.round(hud.shopsOpenRatio * 100)}%
          </span>
        </div>
      </div>

      {/* Vehicle Physics Telemetry */}
      {hud.inVehicle && vt && (
        <div className="space-y-1.5 mb-2.5 pb-2 border-b border-white/10">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[#f5b31a]">{hud.vehicleName} Physics</span>
            <span className="text-[#fff] font-bold">G{vt.gearLabel}</span>
          </div>
          <div>
            <div className="flex justify-between text-[10px] mb-0.5">
              <span>{vt.rpm} RPM</span>
              <span>{hud.speedKmh} km/h</span>
            </div>
            <div className="h-1.5 bg-white/10 rounded overflow-hidden">
              <div
                className="h-full transition-all"
                style={{
                  width: `${Math.min(100, (vt.rpm / vt.redlineRpm) * 100)}%`,
                  backgroundColor: vt.rpm / vt.redlineRpm > 0.85 ? '#ef4444' : '#f5b31a',
                }}
              />
            </div>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e9482]">Slip / Roll / Pitch</span>
            <span>{vt.driftAngleDeg}° / {vt.rollDeg}° / {vt.pitchDeg}°</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e9482]">Assists</span>
            <span>
              <span className={vt.absActive ? 'text-[#f5b31a]' : 'text-[#555]'}>ABS</span>{' '}
              <span className={vt.tcActive ? 'text-[#38bdf8]' : 'text-[#555]'}>TC</span>{' '}
              <span className={vt.handbrakeActive ? 'text-[#ef4444]' : 'text-[#555]'}>HB</span>
            </span>
          </div>
          <div className="flex items-center gap-1 pt-0.5">
            {vt.wheelCompressions.map((c, idx) => (
              <div key={idx} className="flex-1 h-4 bg-white/10 rounded-sm overflow-hidden flex items-end" title={`Wheel ${idx + 1} compression`}>
                <div
                  className="w-full"
                  style={{
                    height: `${Math.round(c * 100)}%`,
                    backgroundColor: c > 0.82 ? '#ef4444' : '#22c55e',
                  }}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e9482]">Damage / Impulse</span>
            <span className={vt.damage > 0.5 ? 'text-[#ef4444]' : 'text-[#e8e1d3]'}>
              {Math.round(vt.damage * 100)}% · {vt.lastImpactImpulse} kNs
            </span>
          </div>
          {vt.isFlipped && (
            <div className="text-[#f87171] font-semibold">Vehicle Flipped — Press [R] to Recover</div>
          )}
        </div>
      )}

      {/* OpenStreetMap Live Streaming & GeoJSON Import */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold text-[#f5b31a]">OpenStreetMap Data</span>
          <span className={`text-[10px] font-semibold ${osmBadge.color}`}>{osmBadge.label}</span>
        </div>
        <div className="flex justify-between text-[10px]">
          <span className="text-[#9e9482]">Tiles / Live R / B</span>
          <span>
            {hud.osmCachedTiles} · {hud.osmLiveRoads}R / {hud.osmLiveBuildings}B
          </span>
        </div>
        <div className="flex justify-between text-[10px]">
          <span className="text-[#9e9482]">Baseline / GeoJSON</span>
          <span>
            {hud.osmBaselineRoads}R · {hud.importedRoads}R / {hud.importedBuildings}B
          </span>
        </div>
        {hud.osmLastError && (
          <div className="text-[9.5px] text-[#f5b31a] leading-snug">{hud.osmLastError}</div>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={onFetchLiveOsm}
            disabled={hud.osmState === 'fetching'}
            className="py-1.5 px-2 rounded border border-[#22c55e]/45 bg-[#22c55e]/10 hover:bg-[#22c55e]/20 disabled:opacity-50 text-[#bbf7d0] flex items-center justify-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Fetch Live OSM
          </button>
          <button
            onClick={onClearOsmCache}
            className="py-1.5 px-2 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-[#d9cfb8] flex items-center justify-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear Cache
          </button>
        </div>
        <button
          onClick={() => fileRef.current?.click()}
          className="w-full py-1.5 px-2 rounded border border-[#f5b31a]/45 bg-[#f5b31a]/10 hover:bg-[#f5b31a]/20 text-[#fde68a] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3 h-3" />
          Import OSM / Overture GeoJSON
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".geojson,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportGeoJson(f);
            e.target.value = '';
          }}
        />
        <div className="text-[9px] leading-snug text-[#9e9482]">
          {GEOSPATIAL_ATTRIBUTION.roadNetwork}. {GEOSPATIAL_ATTRIBUTION.buildingFootprints}.
        </div>
      </div>
    </div>
  );
}
