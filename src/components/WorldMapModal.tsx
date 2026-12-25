import { useEffect, useRef, useState } from 'react';
import { Crosshair, MapPin, Minus, Plus, X } from 'lucide-react';
import { DISTRICT_ORDER, DISTRICTS } from '../game/cityConfig';
import { ARABIAN_SEA_COASTLINE_LOCAL, KARACHI_NEIGHBORHOODS } from '../game/geoCoords';
import { ALL_KARACHI_BRIDGES, KARACHI_ROUNDABOUTS } from '../game/karachiStructures';
import { DistrictId, HudSnapshot, MinimapRoad } from '../game/types';

interface WorldMapModalProps {
  hud: HudSnapshot;
  roads: MinimapRoad[];
  onTeleportDistrict: (id: DistrictId) => void;
  onTeleportCoords: (x: number, z: number, label?: string) => void;
  onClose: () => void;
}

export function WorldMapModal({
  hud,
  roads,
  onTeleportDistrict,
  onTeleportCoords,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [center, setCenter] = useState({ x: hud.playerX, z: hud.playerZ });
  const [zoom, setZoom] = useState(0.28); // px per metre
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(260, container.clientHeight);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const toScreen = (wx: number, wz: number) => ({
      sx: cx + (wx - center.x) * zoom,
      sy: cy + (wz - center.z) * zoom,
    });

    // Background slate
    ctx.fillStyle = '#10171d';
    ctx.fillRect(0, 0, width, height);

    // Subtle metric grid
    const gridStep = zoom < 0.14 ? 1000 : zoom < 0.35 ? 500 : 200;
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    const startX = Math.floor((center.x - width / zoom) / gridStep) * gridStep;
    const endX = center.x + width / zoom;
    for (let gx = startX; gx <= endX; gx += gridStep) {
      const { sx } = toScreen(gx, 0);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
    }
    const startZ = Math.floor((center.z - height / zoom) / gridStep) * gridStep;
    const endZ = center.z + height / zoom;
    for (let gz = startZ; gz <= endZ; gz += gridStep) {
      const { sy } = toScreen(0, gz);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
    }

    // Real curved Arabian Sea polygon
    if (ARABIAN_SEA_COASTLINE_LOCAL.length >= 2) {
      ctx.fillStyle = '#0c4357';
      ctx.beginPath();
      ARABIAN_SEA_COASTLINE_LOCAL.forEach((p, idx) => {
        const { sx, sy } = toScreen(p.x, p.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      const last = ARABIAN_SEA_COASTLINE_LOCAL[ARABIAN_SEA_COASTLINE_LOCAL.length - 1];
      const first = ARABIAN_SEA_COASTLINE_LOCAL[0];
      ctx.lineTo(toScreen(last.x, last.z).sx + 2000, height + 2000);
      ctx.lineTo(toScreen(first.x, first.z).sx - 2000, height + 2000);
      ctx.closePath();
      ctx.fill();

      // Coastal sandy edge stroke
      ctx.strokeStyle = '#c8b38a';
      ctx.lineWidth = Math.max(1.5, 4 * zoom);
      ctx.beginPath();
      ARABIAN_SEA_COASTLINE_LOCAL.forEach((p, idx) => {
        const { sx, sy } = toScreen(p.x, p.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // Real OpenStreetMap road network
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const r of roads) {
      if (r.points.length < 2) continue;
      const isMajor = r.highway === 'motorway' || r.highway === 'trunk';
      const isPrimary = r.highway === 'primary';
      const isSecondary = r.highway === 'secondary' || r.highway === 'tertiary';
      if (!isMajor && !isPrimary && !isSecondary && zoom < 0.22) continue;

      ctx.strokeStyle = isMajor ? '#9aa5b1' : isPrimary ? '#7b8794' : isSecondary ? '#52606d' : '#38434d';
      ctx.lineWidth = Math.max(isMajor ? 2.4 : 1.2, r.width * zoom * 0.9);
      ctx.beginPath();
      r.points.forEach((p, idx) => {
        const { sx, sy } = toScreen(p.x, p.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // Greater Karachi Roundabouts (Chowrangis)
    for (const rb of KARACHI_ROUNDABOUTS) {
      const { sx, sy } = toScreen(rb.x, rb.z);
      const outR = rb.outerRadius * zoom;
      if (sx < -outR - 20 || sx > width + outR + 20 || sy < -outR - 20 || sy > height + outR + 20) continue;
      ctx.fillStyle = '#8b97a4';
      ctx.strokeStyle = '#0e141a';
      ctx.lineWidth = Math.max(1, 1.5 * zoom);
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(3, outR), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#2d6a4f';
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1.4, rb.innerRadius * zoom), 0, Math.PI * 2);
      ctx.fill();
      if (zoom > 0.36) {
        ctx.fillStyle = 'rgba(216, 232, 212, 0.86)';
        ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(rb.name, sx, sy - Math.max(6, outR + 4));
      }
    }

    // Greater Karachi Flyovers & Bridges
    for (const f of ALL_KARACHI_BRIDGES) {
      const { sx, sy } = toScreen(f.x, f.z);
      const totalHalf = (f.deckLength * 0.5 + f.rampLength) * zoom;
      if (sx < -totalHalf - 20 || sx > width + totalHalf + 20 || sy < -totalHalf - 20 || sy > height + totalHalf + 20) {
        continue;
      }
      const sinH = Math.sin(f.heading);
      const cosH = Math.cos(f.heading);
      const deckHalf = f.deckLength * 0.5 * zoom;
      const wPx = Math.max(2.6, f.width * zoom);

      ctx.strokeStyle = '#0b1015';
      ctx.lineWidth = wPx + 2.2;
      ctx.beginPath();
      ctx.moveTo(sx - sinH * deckHalf, sy - cosH * deckHalf);
      ctx.lineTo(sx + sinH * deckHalf, sy + cosH * deckHalf);
      ctx.stroke();

      ctx.strokeStyle = f.isWaterBridge ? '#c8d6e5' : '#b7c2cd';
      ctx.lineWidth = wPx;
      ctx.stroke();

      if (zoom > 0.38) {
        ctx.fillStyle = 'rgba(253, 230, 138, 0.85)';
        ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(f.name, sx, sy + 12);
      }
    }

    // Neighborhood names across Greater Karachi
    ctx.textAlign = 'center';
    for (const n of KARACHI_NEIGHBORHOODS) {
      const { sx, sy } = toScreen(n.x, n.z);
      if (sx < -60 || sx > width + 60 || sy < -30 || sy > height + 30) continue;
      ctx.fillStyle = n.id === 'empress_market' || n.id === 'mazar_e_quaid' ? '#fde68a' : 'rgba(244,239,230,0.82)';
      ctx.font = zoom > 0.25 ? '600 11px "Plus Jakarta Sans", sans-serif' : '600 9.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(n.name, sx, sy - 4);
      if (zoom > 0.34) {
        ctx.fillStyle = 'rgba(245,179,26,0.75)';
        ctx.font = '10px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(n.urdu, sx, sy + 9);
      }
    }

    // Police LKP Search Perimeter when wanted
    if (hud.wantedSearch && hud.wantedSearch.radius > 1) {
      const { sx, sy } = toScreen(hud.wantedSearch.x, hud.wantedSearch.z);
      const sr = hud.wantedSearch.radius * zoom;
      ctx.save();
      ctx.fillStyle = hud.wantedSearch.suspectUnknown
        ? 'rgba(56, 152, 236, 0.16)'
        : 'rgba(220, 48, 48, 0.18)';
      ctx.strokeStyle = hud.wantedSearch.suspectUnknown ? '#60a5fa' : '#ef4444';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      const label = hud.wantedSearch.apbLabel
        ? `15 APB: ${hud.wantedSearch.apbLabel.toUpperCase()}`
        : 'POLICE SEARCH PERIMETER';
      ctx.fillText(label, sx, sy - sr - 6);
      ctx.restore();
    }

    // Entities: vehicles, police, NPCs, cash pickups
    for (const ent of hud.minimapEntities) {
      if (ent.kind === 'landmark') continue;
      const { sx, sy } = toScreen(ent.x, ent.z);
      if (sx < -16 || sx > width + 16 || sy < -16 || sy > height + 16) continue;
      if (ent.kind === 'vehicle') {
        ctx.fillStyle = ent.color ?? '#cbd5e1';
        ctx.fillRect(sx - 3, sy - 3, 6, 6);
      } else if (ent.kind === 'police') {
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#1e3a8a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'npc') {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(sx, sy, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'pickup') {
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(sx, sy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Active mission checkpoint
    if (hud.checkpointWorld) {
      const { sx, sy } = toScreen(hud.checkpointWorld.x, hud.checkpointWorld.z);
      ctx.strokeStyle = '#f5b31a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(245,179,26,0.35)';
      ctx.fill();
    }

    // Player marker arrow
    const pScreen = toScreen(hud.playerX, hud.playerZ);
    ctx.save();
    ctx.translate(pScreen.sx, pScreen.sy);
    ctx.rotate(-hud.playerHeading + Math.PI);
    ctx.fillStyle = '#f5b31a';
    ctx.strokeStyle = '#0b0f14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [center, zoom, roads, hud.minimapEntities, hud.checkpointWorld, hud.wantedSearch, hud.playerX, hud.playerZ, hud.playerHeading]);

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const wx = center.x + (e.clientX - rect.left - rect.width * 0.5) / zoom;
    const wz = center.z + (e.clientY - rect.top - rect.height * 0.5) / zoom;
    onTeleportCoords(wx, wz);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-6 bg-black/65">
      <div
        className="w-full max-w-5xl h-[86vh] flex flex-col rounded-lg border border-white/15 overflow-hidden shadow-2xl"
        style={{ backgroundColor: 'rgba(13, 18, 24, 0.97)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f7f2e8]">
              Karachi OpenStreetMap
            </h2>
            <p className="text-xs text-[#cbbda4]">
              Drag to pan · Scroll to zoom · Double-click any street to fast travel ·{' '}
              <span className="font-mono tabular-nums text-[#f5b31a]">
                {hud.lat.toFixed(4)}°N, {hud.lng.toFixed(4)}°E
              </span>
            </p>
          </div>
          <button onClick={onClose} aria-label="Close Map" className="p-2 text-[#cbbda4] hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Map Canvas + Fast Travel Sidebar */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0">
          <div ref={containerRef} className="relative flex-1 min-h-[260px] overflow-hidden cursor-grab active:cursor-grabbing">
            <canvas
              ref={canvasRef}
              className="block w-full h-full"
              onPointerDown={(e) => {
                dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return;
                const dx = e.clientX - dragRef.current.lastX;
                const dy = e.clientY - dragRef.current.lastY;
                dragRef.current.lastX = e.clientX;
                dragRef.current.lastY = e.clientY;
                setCenter((c) => ({ x: c.x - dx / zoom, z: c.z - dy / zoom }));
              }}
              onPointerUp={() => {
                dragRef.current.active = false;
              }}
              onPointerCancel={() => {
                dragRef.current.active = false;
              }}
              onWheel={(e) => {
                e.preventDefault();
                setZoom((z) => Math.max(0.08, Math.min(1.8, z * (e.deltaY > 0 ? 0.88 : 1.14))));
              }}
              onDoubleClick={handleDoubleClick}
            />

            {/* Zoom & Center controls */}
            <div
              className="absolute bottom-3 right-3 flex flex-col gap-1 p-1 rounded-md border border-white/15"
              style={{ backgroundColor: 'rgba(11,15,20,0.9)' }}
            >
              <button
                onClick={() => setZoom((z) => Math.min(1.8, z * 1.25))}
                title="Zoom In"
                className="p-2 text-[#f4efe6] hover:text-[#f5b31a] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                onClick={() => setZoom((z) => Math.max(0.08, z * 0.8))}
                title="Zoom Out"
                className="p-2 text-[#f4efe6] hover:text-[#f5b31a] cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setCenter({ x: hud.playerX, z: hud.playerZ });
                  setZoom(0.35);
                }}
                title="Center on Player"
                className="p-2 text-[#f5b31a] hover:text-white cursor-pointer border-t border-white/10"
              >
                <Crosshair className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right sidebar: Fast travel districts + legend */}
          <div className="md:w-64 border-t md:border-t-0 md:border-l border-white/10 p-3.5 overflow-y-auto gk-scroll flex flex-col gap-3">
            <div>
              <div className="text-xs font-semibold text-[#f5b31a] mb-2">Fast Travel Districts</div>
              <div className="flex flex-col gap-1.5">
                {DISTRICT_ORDER.map((id) => {
                  const d = DISTRICTS[id];
                  return (
                    <button
                      key={id}
                      onClick={() => {
                        onTeleportDistrict(id);
                        onClose();
                      }}
                      className="w-full text-left px-3 py-2 rounded-md border border-white/10 bg-white/[0.03] hover:bg-[#f5a623]/15 hover:border-[#f5a623]/55 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f7f2e8]">
                        <MapPin className="w-3 h-3 text-[#f5b31a] shrink-0" />
                        <span className="truncate">{d.name}</span>
                      </div>
                      <div className="text-[11px] text-[#afa38d] pl-[18px]">{d.urdu}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-1.5 text-[11px] text-[#cbbda4]">
              <div className="text-xs font-semibold text-[#f4efe6]">Map Legend</div>
              <div>Amber Arrow · You</div>
              <div>Gold Ring · Active Mission</div>
              <div>Cyan Dot · Contact NPC</div>
              <div>Green Dot · Cash Pickup</div>
              <div>Gray Lines · OpenStreetMap Roads ({roads.length})</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
