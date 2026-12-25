import { useEffect, useRef } from 'react';
import { ARABIAN_SEA_COASTLINE_LOCAL } from '../game/geoCoords';
import { ALL_KARACHI_BRIDGES, KARACHI_ROUNDABOUTS } from '../game/karachiStructures';
import { HudSnapshot, MinimapEntity, MinimapRoad } from '../game/types';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  entities: MinimapEntity[];
  roads: MinimapRoad[];
  checkpointWorld: { x: number; z: number } | null;
  wantedSearch?: HudSnapshot['wantedSearch'];
  compact?: boolean;
}

export function Minimap({
  playerX,
  playerZ,
  playerHeading,
  entities,
  roads,
  checkpointWorld,
  wantedSearch = null,
  compact = false,
}: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 148;
    const half = size / 2;
    const scale = 0.24;

    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // Circular radar mask
    ctx.beginPath();
    ctx.arc(half, half, half - 6, 0, Math.PI * 2);
    ctx.clip();

    // Desaturated 2004 urban radar ground (gritty olive-concrete slate)
    ctx.fillStyle = '#2c2f2a';
    ctx.fillRect(0, 0, size, size);

    // Arabian Sea coastline polygon
    if (ARABIAN_SEA_COASTLINE_LOCAL.length >= 2) {
      ctx.fillStyle = '#263a47';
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

    // Road network with chunky dark casing + muted asphalt fill
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const r of roads) {
      if (r.points.length < 2) continue;
      const isMajor = r.highway === 'motorway' || r.highway === 'trunk' || r.highway === 'primary';
      ctx.strokeStyle = isMajor ? '#0e0f10' : '#1b1d1c';
      ctx.lineWidth = Math.max(2.2, r.width * scale * 1.25 + 1.4);
      ctx.beginPath();
      r.points.forEach((p, idx) => {
        const sx = half + (p.x - playerX) * scale;
        const sy = half + (p.z - playerZ) * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      ctx.strokeStyle = isMajor ? '#787872' : '#575852';
      ctx.lineWidth = Math.max(1.2, r.width * scale * 1.05);
      ctx.stroke();
    }

    // Chowrangi Roundabouts
    for (const rb of KARACHI_ROUNDABOUTS) {
      const sx = half + (rb.x - playerX) * scale;
      const sy = half + (rb.z - playerZ) * scale;
      const outR = rb.outerRadius * scale;
      if (sx < -outR - 4 || sx > size + outR + 4 || sy < -outR - 4 || sy > size + outR + 4) continue;
      ctx.fillStyle = '#787872';
      ctx.strokeStyle = '#0e0f10';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(3.2, outR), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#3d633e';
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1.6, rb.innerRadius * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Flyover Overpasses (highlighted elevated deck spans over crossroads)
    for (const f of ALL_KARACHI_BRIDGES) {
      const sx = half + (f.x - playerX) * scale;
      const sy = half + (f.z - playerZ) * scale;
      const reach = (f.deckLength * 0.5 + f.rampLength) * scale;
      if (sx < -reach - 8 || sx > size + reach + 8 || sy < -reach - 8 || sy > size + reach + 8) continue;
      const sinH = Math.sin(f.heading);
      const cosH = Math.cos(f.heading);
      const halfDeck = f.deckLength * 0.5 * scale;
      const wPx = Math.max(2.4, f.width * scale * 1.15);

      ctx.strokeStyle = '#0e0f10';
      ctx.lineWidth = wPx + 2.0;
      ctx.beginPath();
      ctx.moveTo(sx - sinH * halfDeck, sy - cosH * halfDeck);
      ctx.lineTo(sx + sinH * halfDeck, sy + cosH * halfDeck);
      ctx.stroke();

      ctx.strokeStyle = f.isWaterBridge ? '#a7b0b8' : '#969891';
      ctx.lineWidth = wPx;
      ctx.stroke();
    }

    // GTA 6 Last-Known-Position (LKP) Search Perimeter Zone
    const nowMs = performance.now();
    if (wantedSearch && wantedSearch.radius > 1) {
      const zx = half + (wantedSearch.x - playerX) * scale;
      const zy = half + (wantedSearch.z - playerZ) * scale;
      const zr = wantedSearch.radius * scale;
      const pulse = 0.5 + 0.5 * Math.sin(nowMs / 260);
      ctx.save();
      ctx.fillStyle = wantedSearch.suspectUnknown
        ? `rgba(74, 154, 232, ${0.14 + pulse * 0.08})`
        : `rgba(220, 48, 48, ${0.15 + pulse * 0.09})`;
      ctx.strokeStyle = wantedSearch.suspectUnknown
        ? `rgba(116, 192, 255, ${0.58 + pulse * 0.25})`
        : `rgba(235, 86, 86, ${0.58 + pulse * 0.25})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(zx, zy, zr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Radar blips (bold square/circle game blips with dark ink borders)
    const policeBlink = Math.floor(nowMs / 220) % 2 === 0;
    let fareMarker: MinimapEntity | null = null;
    for (const ent of entities) {
      if (ent.kind === 'fare') {
        fareMarker = ent;
        continue;
      }
      const sx = half + (ent.x - playerX) * scale;
      const sy = half + (ent.z - playerZ) * scale;
      if (sx < -42 || sx > size + 42 || sy < -42 || sy > size + 42) continue;

      if (ent.kind === 'landmark' && ent.label) {
        if (sx < -16 || sx > size + 16 || sy < -16 || sy > size + 16) continue;
        ctx.fillStyle = '#e6dcc8';
        ctx.font = 'bold 7px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ent.label.toUpperCase(), sx, sy);
      } else if (ent.kind === 'vehicle') {
        if (sx < -12 || sx > size + 12 || sy < -12 || sy > size + 12) continue;
        ctx.fillStyle = '#090b0d';
        ctx.fillRect(sx - 2.6, sy - 2.6, 5.2, 5.2);
        ctx.fillStyle = ent.color ?? '#b8c0c4';
        ctx.fillRect(sx - 1.8, sy - 1.8, 3.6, 3.6);
      } else if (ent.kind === 'police') {
        // Rotating GTA-style line-of-sight vision cone sector
        if (ent.heading !== undefined && ent.coneDist && ent.coneDist > 0) {
          const canvasAng = Math.atan2(Math.cos(ent.heading), Math.sin(ent.heading));
          const fov = ent.coneHalfFov ?? 0.72;
          const coneR = Math.min(40, ent.coneDist * scale);
          ctx.save();
          ctx.fillStyle = policeBlink ? 'rgba(217, 46, 46, 0.25)' : 'rgba(54, 128, 232, 0.25)';
          ctx.strokeStyle = policeBlink ? 'rgba(235, 86, 86, 0.48)' : 'rgba(92, 162, 248, 0.48)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.arc(sx, sy, coneR, canvasAng - fov, canvasAng + fov);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = policeBlink ? '#d92626' : '#2f72d6';
        ctx.strokeStyle = '#090b0d';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'spray') {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#38a148';
        ctx.strokeStyle = '#090b0d';
        ctx.lineWidth = 1.4;
        ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
        ctx.strokeRect(-3.2, -3.2, 6.4, 6.4);
        ctx.restore();
      } else if (ent.kind === 'stunt') {
        ctx.fillStyle = '#d9a429';
        ctx.strokeStyle = '#090b0d';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4);
        ctx.lineTo(sx + 3.6, sy + 3);
        ctx.lineTo(sx - 3.6, sy + 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'npc') {
        ctx.fillStyle = '#090b0d';
        ctx.fillRect(sx - 2.6, sy - 2.6, 5.2, 5.2);
        ctx.fillStyle = '#4ea1d6';
        ctx.fillRect(sx - 1.8, sy - 1.8, 3.6, 3.6);
      } else if (ent.kind === 'pickup') {
        ctx.fillStyle = '#2fa34a';
        ctx.strokeStyle = '#090b0d';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'player') {
        ctx.fillStyle = ent.color ?? '#22d3ee';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Edge-clamped active fare marker
    if (fareMarker) {
      const dx = (fareMarker.x - playerX) * scale;
      const dy = (fareMarker.z - playerZ) * scale;
      const dist = Math.hypot(dx, dy);
      const maxR = half - 13;
      const bx = dist > maxR ? half + (dx / dist) * maxR : half + dx;
      const by = dist > maxR ? half + (dy / dist) * maxR : half + dy;
      ctx.fillStyle = fareMarker.color ?? '#4ea1d6';
      ctx.strokeStyle = '#090b0d';
      ctx.lineWidth = 1.8;
      ctx.fillRect(bx - 4, by - 4, 8, 8);
      ctx.strokeRect(bx - 4, by - 4, 8, 8);
    }

    // Edge-clamped waypoint marker
    if (checkpointWorld) {
      const dx = (checkpointWorld.x - playerX) * scale;
      const dy = (checkpointWorld.z - playerZ) * scale;
      const dist = Math.hypot(dx, dy);
      const maxR = half - 13;
      const bx = dist > maxR ? half + (dx / dist) * maxR : half + dx;
      const by = dist > maxR ? half + (dy / dist) * maxR : half + dy;
      ctx.fillStyle = '#e0aa28';
      ctx.strokeStyle = '#090b0d';
      ctx.lineWidth = 1.8;
      ctx.fillRect(bx - 4.2, by - 4.2, 8.4, 8.4);
      ctx.strokeRect(bx - 4.2, by - 4.2, 8.4, 8.4);
    }

    // Chunky console-style player arrow
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-playerHeading + Math.PI);
    ctx.fillStyle = '#e8e2d5';
    ctx.strokeStyle = '#090b0d';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5.6, 5.8);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5.6, 5.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Heavy worn dark steel outer bezel + subtle inner metallic ring
    ctx.strokeStyle = '#08090b';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(half, half, half - 4.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#5c584e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(half, half, half - 7.5, 0, Math.PI * 2);
    ctx.stroke();

    // Chunky North tick badge on top rim
    ctx.fillStyle = '#0b0c0e';
    ctx.fillRect(half - 8, 0, 16, 14);
    ctx.strokeStyle = '#6c665a';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(half - 8, 0.5, 16, 13);
    ctx.fillStyle = '#ece6d8';
    ctx.font = 'bold 10px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', half, 7.5);
  }, [playerX, playerZ, playerHeading, entities, roads, checkpointWorld, wantedSearch]);

  return (
    <canvas
      ref={canvasRef}
      width={148}
      height={148}
      className={`${
        compact ? 'w-[86px] h-[86px] sm:w-[108px] sm:h-[108px]' : 'w-[116px] h-[116px] sm:w-[144px] sm:h-[144px]'
      } rounded-full shadow-[0_4px_10px_rgba(0,0,0,0.8)]`}
      aria-label="Karachi Radar"
    />
  );
}
