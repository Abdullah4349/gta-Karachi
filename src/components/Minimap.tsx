import { useEffect, useRef } from 'react';
import { EW_ROADS, NS_ROADS, OCEAN_START_Z, ROAD_WIDTH } from '../game/cityConfig';
import { MinimapEntity } from '../game/types';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  entities: MinimapEntity[];
  checkpointWorld: { x: number; z: number } | null;
}

export function Minimap({ playerX, playerZ, playerHeading, entities, checkpointWorld }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 136;
    const half = size / 2;
    const scale = 0.58; // px per meter

    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // Circular clip
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Base map fill (warm dark Karachi slate)
    ctx.fillStyle = '#182026';
    ctx.fillRect(0, 0, size, size);

    // Arabian Sea strip
    const oceanY = half + (OCEAN_START_Z - playerZ) * scale;
    if (oceanY < size) {
      ctx.fillStyle = '#0e495e';
      ctx.fillRect(0, Math.max(0, oceanY), size, size - Math.max(0, oceanY));
    }

    // Roads
    ctx.fillStyle = '#3c454e';
    for (const rx of NS_ROADS) {
      const sx = half + (rx - playerX) * scale;
      ctx.fillRect(sx - (ROAD_WIDTH * scale) / 2, 0, ROAD_WIDTH * scale, size);
    }
    for (const rz of EW_ROADS) {
      const sy = half + (rz - playerZ) * scale;
      ctx.fillRect(0, sy - (ROAD_WIDTH * scale) / 2, size, ROAD_WIDTH * scale);
    }

    // Entities
    for (const ent of entities) {
      const sx = half + (ent.x - playerX) * scale;
      const sy = half + (ent.z - playerZ) * scale;
      if (sx < -10 || sx > size + 10 || sy < -10 || sy > size + 10) continue;

      if (ent.kind === 'landmark' && ent.label) {
        ctx.fillStyle = 'rgba(244,239,230,0.68)';
        ctx.font = 'bold 7px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ent.label, sx, sy);
      } else if (ent.kind === 'vehicle') {
        ctx.fillStyle = ent.color ?? '#cbd5e1';
        ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5);
      } else if (ent.kind === 'npc') {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'pickup') {
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(sx, sy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Active Mission checkpoint beacon (edge-clamped so player always sees direction!)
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

    // Outer subtle brass ring
    ctx.strokeStyle = 'rgba(245,179,26,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, half - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // North indicator
    ctx.fillStyle = '#f5b31a';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', half, 12);
  }, [playerX, playerZ, playerHeading, entities, checkpointWorld]);

  return (
    <canvas
      ref={canvasRef}
      width={136}
      height={136}
      className="w-[104px] h-[104px] sm:w-[132px] sm:h-[132px] rounded-full shadow-[0_8px_22px_rgba(0,0,0,0.45)]"
      aria-label="Karachi Radar Map"
    />
  );
}
