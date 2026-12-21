import { useEffect, useRef } from 'react';
import { ARABIAN_SEA_COASTLINE_LOCAL } from '../game/geoCoords';
import { MinimapEntity, MinimapRoad } from '../game/types';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  entities: MinimapEntity[];
  roads: MinimapRoad[];
  checkpointWorld: { x: number; z: number } | null;
}

export function Minimap({ playerX, playerZ, playerHeading, entities, roads, checkpointWorld }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 136;
    const half = size / 2;
    const scale = 0.22; // zoomed out nicely for real Greater Karachi road curves

    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // Circular radar clip
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Base land fill (dark slate)
    ctx.fillStyle = '#182026';
    ctx.fillRect(0, 0, size, size);

    // Real curved Arabian Sea coastline polygon
    if (ARABIAN_SEA_COASTLINE_LOCAL.length >= 2) {
      ctx.fillStyle = '#0e495e';
      ctx.beginPath();
      ARABIAN_SEA_COASTLINE_LOCAL.forEach((p, idx) => {
        const sx = half + (p.x - playerX) * scale;
        const sy = half + (p.z - playerZ) * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      const last = ARABIAN_SEA_COASTLINE_LOCAL[ARABIAN_SEA_COASTLINE_LOCAL.length - 1];
      const first = ARABIAN_SEA_COASTLINE_LOCAL[0];
      ctx.lineTo(half + (last.x - playerX) * scale, size + 120);
      ctx.lineTo(half + (first.x - playerX) * scale, size + 120);
      ctx.closePath();
      ctx.fill();
    }

    // Real OpenStreetMap road network polylines
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const r of roads) {
      if (r.points.length < 2) continue;
      const isMajor = r.highway === 'motorway' || r.highway === 'trunk' || r.highway === 'primary';
      const isSecondary = r.highway === 'secondary' || r.highway === 'tertiary';
      ctx.strokeStyle = isMajor ? '#6d7782' : isSecondary ? '#4c5661' : '#353e47';
      ctx.lineWidth = Math.max(1.2, r.width * scale * 1.15);
      ctx.beginPath();
      r.points.forEach((p, idx) => {
        const sx = half + (p.x - playerX) * scale;
        const sy = half + (p.z - playerZ) * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // Entities
    const policeBlink = Math.floor(performance.now() / 220) % 2 === 0;
    let fareMarker: MinimapEntity | null = null;
    for (const ent of entities) {
      if (ent.kind === 'fare') {
        fareMarker = ent;
        continue;
      }
      const sx = half + (ent.x - playerX) * scale;
      const sy = half + (ent.z - playerZ) * scale;
      if (sx < -16 || sx > size + 16 || sy < -16 || sy > size + 16) continue;

      if (ent.kind === 'landmark' && ent.label) {
        ctx.fillStyle = 'rgba(244,239,230,0.75)';
        ctx.font = 'bold 6.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ent.label, sx, sy);
      } else if (ent.kind === 'vehicle') {
        ctx.fillStyle = ent.color ?? '#cbd5e1';
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      } else if (ent.kind === 'police') {
        ctx.fillStyle = policeBlink ? '#ef4444' : '#3b82f6';
        ctx.strokeStyle = '#0b0f14';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'spray') {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#0b0f14';
        ctx.lineWidth = 1;
        ctx.fillRect(-2.8, -2.8, 5.6, 5.6);
        ctx.strokeRect(-2.8, -2.8, 5.6, 5.6);
        ctx.restore();
      } else if (ent.kind === 'stunt') {
        ctx.fillStyle = '#f5b31a';
        ctx.strokeStyle = '#0b0f14';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 3.6);
        ctx.lineTo(sx + 3.2, sy + 2.6);
        ctx.lineTo(sx - 3.2, sy + 2.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'speedtrap') {
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0b0f14';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'npc') {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'pickup') {
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(sx, sy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Edge-clamped active Qingqi/Taxi fare beacon
    if (fareMarker) {
      const dx = (fareMarker.x - playerX) * scale;
      const dy = (fareMarker.z - playerZ) * scale;
      const dist = Math.hypot(dx, dy);
      const maxR = half - 10;
      const bx = dist > maxR ? half + (dx / dist) * maxR : half + dx;
      const by = dist > maxR ? half + (dy / dist) * maxR : half + dy;

      ctx.fillStyle = fareMarker.color ?? '#38bdf8';
      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(bx, by, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#f7f2e8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx, by, 2.1, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Edge-clamped active mission beacon
    if (checkpointWorld) {
      const dx = (checkpointWorld.x - playerX) * scale;
      const dy = (checkpointWorld.z - playerZ) * scale;
      const dist = Math.hypot(dx, dy);
      const maxR = half - 10;
      const bx = dist > maxR ? half + (dx / dist) * maxR : half + dx;
      const by = dist > maxR ? half + (dy / dist) * maxR : half + dy;

      ctx.fillStyle = '#f5b31a';
      ctx.strokeStyle = '#11151b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Player heading arrow
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-playerHeading + Math.PI);
    ctx.fillStyle = '#f5f2ea';
    ctx.strokeStyle = '#11151b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.8, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.8, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Brass radar rim
    ctx.strokeStyle = 'rgba(245,179,26,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, half - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // North marker
    ctx.fillStyle = '#f5b31a';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', half, 12);
  }, [playerX, playerZ, playerHeading, entities, roads, checkpointWorld]);

  return (
    <canvas
      ref={canvasRef}
      width={136}
      height={136}
      className="w-[104px] h-[104px] sm:w-[132px] sm:h-[132px] rounded-full shadow-[0_8px_22px_rgba(0,0,0,0.45)]"
      aria-label="OpenStreetMap Karachi Radar"
    />
  );
}
