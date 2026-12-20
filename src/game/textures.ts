import * as THREE from 'three';

export interface ProceduralTexturePack {
  asphalt: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  sidewalkBump: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  sandBump: THREE.CanvasTexture;
  empressStone: THREE.CanvasTexture;
  empressBump: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  containerMap: THREE.CanvasTexture;
  containerBump: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[];
  emissiveWindows: THREE.CanvasTexture[];
  shopSigns: THREE.CanvasTexture[];
  truckArt: THREE.CanvasTexture;
  billboards: THREE.CanvasTexture[];
  contactShadow: THREE.CanvasTexture;
  plateTexture: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  palmFrond: THREE.CanvasTexture;
  flagTexture: THREE.CanvasTexture;
  graffitiDecal: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltSet(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
} {
  const size = 512;
  const [dc, dctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);

  // Base aged Karachi charcoal asphalt (muted, slightly dusty warm-slate)
  dctx.fillStyle = '#33363b';
  dctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#cfcfcf';
  rctx.fillRect(0, 0, size, size);

  // Fine aggregate mineral grain
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const s = 1 + Math.random() * 2;
    const v = 38 + Math.floor(Math.random() * 44);
    dctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
    dctx.fillRect(x, y, s, s);
    const bv = 90 + Math.floor(Math.random() * 90);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, s, s);
  }

  // Polished wheel rut wear tracks (smoother roughness)
  const ruts = [96, 178, 334, 416];
  for (const rx of ruts) {
    const g = dctx.createLinearGradient(rx - 28, 0, rx + 28, 0);
    g.addColorStop(0, 'rgba(18,20,22,0)');
    g.addColorStop(0.5, 'rgba(18,20,22,0.28)');
    g.addColorStop(1, 'rgba(18,20,22,0)');
    dctx.fillStyle = g;
    dctx.fillRect(rx - 28, 0, 56, size);

    const rg = rctx.createLinearGradient(rx - 26, 0, rx + 26, 0);
    rg.addColorStop(0, 'rgba(145,145,145,0)');
    rg.addColorStop(0.5, 'rgba(130,130,130,0.65)');
    rg.addColorStop(1, 'rgba(145,145,145,0)');
    rctx.fillStyle = rg;
    rctx.fillRect(rx - 26, 0, 52, size);
  }

  // Rectangular asphalt repair patches (classic Karachi road character)
  const patches = [
    { x: 64, y: 80, w: 96, h: 72 },
    { x: 290, y: 310, w: 118, h: 86 },
    { x: 185, y: 195, w: 72, h: 52 },
  ];
  for (const p of patches) {
    dctx.fillStyle = 'rgba(26,28,31,0.52)';
    dctx.fillRect(p.x, p.y, p.w, p.h);
    dctx.strokeStyle = 'rgba(16,17,19,0.85)';
    dctx.lineWidth = 3;
    dctx.strokeRect(p.x, p.y, p.w, p.h);
    bctx.fillStyle = '#9a9a9a';
    bctx.fillRect(p.x, p.y, p.w, p.h);
    bctx.strokeStyle = '#383838';
    bctx.lineWidth = 3;
    bctx.strokeRect(p.x, p.y, p.w, p.h);
    rctx.fillStyle = '#a0a0a0';
    rctx.fillRect(p.x, p.y, p.w, p.h);
  }

  // Tar cracks & branching fissures
  dctx.strokeStyle = 'rgba(14,15,18,0.82)';
  bctx.strokeStyle = '#181818';
  for (let c = 0; c < 10; c++) {
    let cx = Math.random() * size;
    let cy = Math.random() * size;
    dctx.lineWidth = 1.4 + Math.random() * 1.4;
    bctx.lineWidth = 2.4;
    dctx.beginPath();
    bctx.beginPath();
    dctx.moveTo(cx, cy);
    bctx.moveTo(cx, cy);
    for (let s = 0; s < 12; s++) {
      cx += (Math.random() - 0.5) * 44;
      cy += (Math.random() - 0.5) * 44;
      dctx.lineTo(cx, cy);
      bctx.lineTo(cx, cy);
    }
    dctx.stroke();
    bctx.stroke();
  }

  // Small weathered pothole rings
  for (let i = 0; i < 4; i++) {
    const px = 40 + Math.random() * (size - 80);
    const py = 40 + Math.random() * (size - 80);
    const pr = 10 + Math.random() * 12;
    const pg = dctx.createRadialGradient(px, py, 2, px, py, pr);
    pg.addColorStop(0, 'rgba(15,15,17,0.75)');
    pg.addColorStop(0.75, 'rgba(42,38,34,0.45)');
    pg.addColorStop(1, 'rgba(42,38,34,0)');
    dctx.fillStyle = pg;
    dctx.beginPath();
    dctx.arc(px, py, pr, 0, Math.PI * 2);
    dctx.fill();

    const bg = bctx.createRadialGradient(px, py, 2, px, py, pr);
    bg.addColorStop(0, '#101010');
    bg.addColorStop(1, '#808080');
    bctx.fillStyle = bg;
    bctx.beginPath();
    bctx.arc(px, py, pr, 0, Math.PI * 2);
    bctx.fill();
  }

  // Subtle dusty sand accumulation along curb edges
  const dustL = dctx.createLinearGradient(0, 0, 72, 0);
  dustL.addColorStop(0, 'rgba(166,144,112,0.42)');
  dustL.addColorStop(1, 'rgba(166,144,112,0)');
  dctx.fillStyle = dustL;
  dctx.fillRect(0, 0, 72, size);

  const dustR = dctx.createLinearGradient(size, 0, size - 72, 0);
  dustR.addColorStop(0, 'rgba(166,144,112,0.42)');
  dustR.addColorStop(1, 'rgba(166,144,112,0)');
  dctx.fillStyle = dustR;
  dctx.fillRect(size - 72, 0, 72, size);

  return {
    map: finalizeTexture(dc, maxAniso, 1, 1, true),
    bump: finalizeTexture(bc, maxAniso, 1, 1, false),
    rough: finalizeTexture(rc, maxAniso, 1, 1, false),
  };
}

function createSidewalkSet(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [dc, dctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  dctx.fillStyle = '#b4a995';
  dctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#999999';
  bctx.fillRect(0, 0, size, size);

  const tile = 32;
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const shade = 166 + Math.floor((Math.sin(x * 0.4 + y * 0.7) * 0.5 + 0.5) * 26);
      dctx.fillStyle = `rgb(${shade},${shade - 9},${shade - 22})`;
      dctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      bctx.fillStyle = '#b0b0b0';
      bctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }
  // Grime & dust speckles
  for (let i = 0; i < 2400; i++) {
    dctx.fillStyle = Math.random() > 0.5 ? 'rgba(90,78,62,0.12)' : 'rgba(230,220,200,0.09)';
    dctx.fillRect(Math.random() * size, Math.random() * size, 3, 2);
  }
  // Joints
  dctx.strokeStyle = 'rgba(65,58,48,0.5)';
  dctx.lineWidth = 2;
  bctx.strokeStyle = '#303030';
  bctx.lineWidth = 3;
  for (let p = 0; p <= size; p += tile) {
    dctx.beginPath();
    dctx.moveTo(p, 0);
    dctx.lineTo(p, size);
    dctx.moveTo(0, p);
    dctx.lineTo(size, p);
    dctx.stroke();

    bctx.beginPath();
    bctx.moveTo(p, 0);
    bctx.lineTo(p, size);
    bctx.moveTo(0, p);
    bctx.lineTo(size, p);
    bctx.stroke();
  }
  return {
    map: finalizeTexture(dc, maxAniso, 3, 3, true),
    bump: finalizeTexture(bc, maxAniso, 3, 3, false),
  };
}

function createSandSet(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [dc, dctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  dctx.fillStyle = '#cdb58c';
  dctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  // Wind-blown coastal sand ripples
  for (let y = 0; y < size; y += 6) {
    const alpha = 0.08 + Math.sin(y * 0.25) * 0.05;
    dctx.fillStyle = `rgba(170,142,102,${alpha})`;
    dctx.fillRect(0, y, size, 3);
    bctx.fillStyle = y % 12 === 0 ? '#a8a8a8' : '#5f5f5f';
    bctx.fillRect(0, y, size, 3);
  }
  for (let i = 0; i < 3600; i++) {
    const v = 180 + Math.floor(Math.random() * 44);
    dctx.fillStyle = `rgba(${v},${v - 20},${v - 55},0.22)`;
    dctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  return {
    map: finalizeTexture(dc, maxAniso, 10, 3, true),
    bump: finalizeTexture(bc, maxAniso, 10, 3, false),
  };
}

function createEmpressStoneSet(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [dc, dctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  dctx.fillStyle = '#6f5038';
  dctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#363636';
  bctx.fillRect(0, 0, size, size);

  const rows = 16;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : 32;
    for (let x = -64; x < size + 64; x += 64) {
      const tone = Math.sin(r * 2.7 + x * 0.12) * 18 + (Math.random() - 0.5) * 14;
      const cr = Math.min(220, Math.max(135, 184 + tone));
      const cg = Math.min(180, Math.max(96, 138 + tone * 0.8));
      const cb = Math.min(140, Math.max(66, 98 + tone * 0.6));
      dctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      dctx.fillRect(x + offset + 2, r * rh + 2, 60, rh - 4);
      const bv = 165 + Math.floor(Math.random() * 45);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + offset + 3, r * rh + 3, 58, rh - 6);
    }
  }
  // Monsoon rain streaks & age patina
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * size;
    const w = 4 + Math.random() * 14;
    const g = dctx.createLinearGradient(0, 0, 0, 120 + Math.random() * 200);
    g.addColorStop(0, 'rgba(65,42,26,0.22)');
    g.addColorStop(1, 'rgba(65,42,26,0)');
    dctx.fillStyle = g;
    dctx.fillRect(x, 0, w, 320);
  }
  return {
    map: finalizeTexture(dc, maxAniso, 2, 2, true),
    bump: finalizeTexture(bc, maxAniso, 2, 2, false),
  };
}

function createConcreteBump(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    const v = 90 + Math.floor(Math.random() * 80);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 3, 3);
  }
  // subtle formwork lines
  ctx.strokeStyle = 'rgba(40,40,40,0.45)';
  ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  return finalizeTexture(c, maxAniso, 2, 2, false);
}

function createContainerSet(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [dc, dctx] = makeCanvas(256, 128);
  const [bc, bctx] = makeCanvas(256, 128);
  dctx.fillStyle = '#e8e8e8';
  dctx.fillRect(0, 0, 256, 128);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 8) {
    dctx.fillStyle = 'rgba(0,0,0,0.18)';
    dctx.fillRect(x, 6, 3, 116);
    bctx.fillStyle = '#404040';
    bctx.fillRect(x, 0, 4, 128);
    bctx.fillStyle = '#c8c8c8';
    bctx.fillRect(x + 4, 0, 4, 128);
  }
  // Top/bottom steel rails
  dctx.fillStyle = 'rgba(0,0,0,0.32)';
  dctx.fillRect(0, 0, 256, 6);
  dctx.fillRect(0, 122, 256, 6);
  // Subtle shipping stencil mark
  dctx.fillStyle = 'rgba(255,255,255,0.65)';
  dctx.font = 'bold 14px monospace';
  dctx.fillText('KHI-PORT · 40FT', 18, 28);
  return {
    map: finalizeTexture(dc, maxAniso, 1, 1, true),
    bump: finalizeTexture(bc, maxAniso, 1, 1, false),
  };
}

function createBuildingFacade(
  maxAniso: number,
  baseHex: string,
  trimHex: string,
  cols: number,
  rows: number,
  style: 'heritage' | 'modern' | 'lyari' | 'concrete'
): { diffuse: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const size = 512;
  const [dc, dctx] = makeCanvas(size, size);
  const [ec, ectx] = makeCanvas(size, size);

  dctx.fillStyle = baseHex;
  dctx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  // Subtle concrete/limewash weathering & monsoon water streaks
  for (let i = 0; i < 4200; i++) {
    dctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    dctx.fillRect(Math.random() * size, Math.random() * size, 5, 4);
  }
  if (style !== 'modern') {
    for (let i = 0; i < 26; i++) {
      const sx = Math.random() * size;
      const g = dctx.createLinearGradient(0, 0, 0, 180 + Math.random() * 240);
      g.addColorStop(0, 'rgba(35,30,24,0.16)');
      g.addColorStop(1, 'rgba(35,30,24,0)');
      dctx.fillStyle = g;
      dctx.fillRect(sx, 0, 6 + Math.random() * 14, 420);
    }
  }

  const cw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    const isGroundShop = r === rows - 1 && style !== 'modern';
    // Horizontal floor cornice / ledge shadow
    dctx.fillStyle = trimHex;
    dctx.fillRect(0, r * rh, size, style === 'modern' ? 4 : 10);
    dctx.fillStyle = 'rgba(0,0,0,0.22)';
    dctx.fillRect(0, r * rh + (style === 'modern' ? 4 : 10), size, 5);

    for (let col = 0; col < cols; col++) {
      if (isGroundShop) {
        // Rolled steel Karachi shop shutter
        const sx = col * cw + 8;
        const sy = r * rh + 18;
        const sw = cw - 16;
        const sh = rh - 20;
        const shutterOpen = Math.random() > 0.35;
        if (shutterOpen) {
          dctx.fillStyle = '#241c15';
          dctx.fillRect(sx, sy, sw, sh);
          // Warm interior shop lighting
          const glow = dctx.createLinearGradient(sx, sy, sx, sy + sh);
          glow.addColorStop(0, '#ffd485');
          glow.addColorStop(0.55, '#8c6239');
          glow.addColorStop(1, '#261d14');
          dctx.fillStyle = glow;
          dctx.fillRect(sx + 6, sy + 6, sw - 12, sh - 12);
          ectx.fillStyle = Math.random() > 0.3 ? '#ffb95c' : '#cdeaff';
          ectx.fillRect(sx + 8, sy + 8, sw - 16, sh - 20);
        } else {
          // Corrugated closed shutter
          dctx.fillStyle = '#4e5963';
          dctx.fillRect(sx, sy, sw, sh);
          dctx.fillStyle = 'rgba(0,0,0,0.22)';
          for (let ly = sy + 4; ly < sy + sh; ly += 6) {
            dctx.fillRect(sx, ly, sw, 2);
          }
        }
        continue;
      }

      const wx = col * cw + cw * 0.19;
      const wy = r * rh + rh * 0.22;
      const ww = cw * 0.62;
      const wh = rh * 0.56;

      // Window recess & outer frame
      dctx.fillStyle = style === 'modern' ? '#1c2f3f' : trimHex;
      dctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);

      if (style === 'heritage') {
        dctx.beginPath();
        dctx.arc(wx + ww / 2, wy + ww * 0.2, ww / 2, Math.PI, 0);
        dctx.fillStyle = '#212c36';
        dctx.fill();
        dctx.fillRect(wx, wy + ww * 0.2, ww, wh - ww * 0.2);
      } else {
        dctx.fillStyle = style === 'modern' ? '#2c4c68' : '#1f2830';
        dctx.fillRect(wx, wy, ww, wh);
      }

      // Subtle sky reflection sheen inside glass
      const rg = dctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      rg.addColorStop(0, 'rgba(180,215,240,0.22)');
      rg.addColorStop(0.5, 'rgba(120,160,190,0.06)');
      rg.addColorStop(1, 'rgba(20,30,40,0.25)');
      dctx.fillStyle = rg;
      dctx.fillRect(wx, wy, ww, wh);

      // Window mullions & security grills
      dctx.fillStyle = style === 'modern' ? 'rgba(200,225,245,0.24)' : 'rgba(20,20,20,0.45)';
      dctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      if (style !== 'modern') {
        dctx.fillRect(wx, wy + wh * 0.5, ww, 2);
        // Balcony slab & iron railing hint
        if (style === 'lyari' || (style === 'concrete' && Math.random() > 0.35)) {
          dctx.fillStyle = 'rgba(215,205,190,0.88)';
          dctx.fillRect(wx - 6, wy + wh + 2, ww + 12, 6);
          dctx.strokeStyle = 'rgba(30,34,38,0.65)';
          dctx.lineWidth = 2;
          dctx.strokeRect(wx - 5, wy + wh - 16, ww + 10, 18);
          for (let gx = wx; gx < wx + ww; gx += 10) {
            dctx.beginPath();
            dctx.moveTo(gx, wy + wh - 16);
            dctx.lineTo(gx, wy + wh + 2);
            dctx.stroke();
          }
        }
        // AC outdoor condenser unit
        if (Math.random() > 0.58) {
          dctx.fillStyle = '#cfcac0';
          dctx.fillRect(wx + ww * 0.65, wy + wh + 10, 22, 16);
          dctx.fillStyle = '#2d3136';
          dctx.beginPath();
          dctx.arc(wx + ww * 0.65 + 9, wy + wh + 18, 5, 0, Math.PI * 2);
          dctx.fill();
        }
      }

      // Warm/cool interior lit windows at night
      const litChance = style === 'modern' ? 0.52 : 0.42;
      if (Math.random() < litChance) {
        const tint = Math.random();
        ectx.fillStyle = tint > 0.3 ? '#ffca78' : tint > 0.12 ? '#ffd9a8' : '#8ed6ff';
        ectx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
      }
    }
  }

  return {
    diffuse: finalizeTexture(dc, maxAniso, 1, 1, true),
    emissive: finalizeTexture(ec, maxAniso, 1, 1, true),
  };
}

function createShopSign(
  maxAniso: number,
  bg: string,
  accent: string,
  urdu: string,
  english: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  // Subtle weathering sheen
  const g = ctx.createLinearGradient(0, 0, 0, 160);
  g.addColorStop(0, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = accent;
  ctx.fillRect(16, 128, 480, 10);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fffaf0';
  ctx.font = 'bold 52px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(urdu, 256, 58);

  ctx.fillStyle = accent;
  ctx.font = 'bold 30px "Barlow Condensed", Arial, sans-serif';
  ctx.fillText(english.toUpperCase(), 256, 106);

  return finalizeTexture(c, maxAniso, 1, 1, true);
}

function createTruckArt(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#0d6e4a');
  grad.addColorStop(0.32, '#1f5e8a');
  grad.addColorStop(0.62, '#d89618');
  grad.addColorStop(1, '#b5282b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Scalloped metallic border bands
  ctx.fillStyle = '#122646';
  ctx.fillRect(0, 0, 512, 36);
  ctx.fillRect(0, 220, 512, 36);
  ctx.fillStyle = '#e6b83c';
  ctx.fillRect(0, 36, 512, 6);
  ctx.fillRect(0, 214, 512, 6);

  for (let x = 16; x < 512; x += 28) {
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(x, 36, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e63956';
    ctx.beginPath();
    ctx.arc(x, 220, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Painted floral lotus medallions
  const colors = ['#11a87e', '#ffd166', '#e63956', '#219ebc'];
  [76, 196, 316, 436].forEach((cx, idx) => {
    ctx.save();
    ctx.translate(cx, 128);
    for (let i = 0; i < 10; i++) {
      ctx.rotate((Math.PI * 2) / 10);
      ctx.fillStyle = colors[(i + idx) % colors.length];
      ctx.beginPath();
      ctx.ellipse(26, 0, 18, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff5db';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0e6b48';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  ctx.fillStyle = '#fffaf0';
  ctx.font = 'bold 24px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('W-11 KARACHI COACH · دیکھ مگر پیار سے', 256, 24);
  ctx.fillText('MASHALLAH · SADDAR  ⇄  NORTH KARACHI  ⇄  CLIFTON', 256, 244);

  return finalizeTexture(c, maxAniso, 1, 1, true);
}

function createBillboard(
  maxAniso: number,
  bg1: string,
  bg2: string,
  title: string,
  subtitle: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, bg1);
  grad.addColorStop(1, bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 488, 232);

  ctx.fillStyle = '#fff9ee';
  ctx.textAlign = 'center';
  ctx.font = '800 58px "Barlow Condensed", sans-serif';
  ctx.fillText(title, 256, 114);

  ctx.fillStyle = '#f5c453';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 256, 174);

  return finalizeTexture(c, maxAniso, 1, 1, true);
}

function createContactShadow(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return finalizeTexture(c, maxAniso, 1, 1, true);
}

function createLicensePlate(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 40);
  ctx.fillStyle = '#f5f1e4';
  ctx.fillRect(0, 0, 128, 40);
  ctx.fillStyle = '#0c6e44';
  ctx.fillRect(0, 0, 128, 11);
  ctx.fillStyle = '#f5f1e4';
  ctx.font = 'bold 7px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SINDH', 64, 8);
  ctx.strokeStyle = '#1f2328';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 124, 36);
  ctx.fillStyle = '#111519';
  ctx.font = 'bold 19px monospace';
  ctx.fillText('KHI-786', 64, 32);
  return finalizeTexture(c, maxAniso, 1, 1, true);
}

function createGlowSprite(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,244,205,1)');
  g.addColorStop(0.22, 'rgba(255,204,115,0.68)');
  g.addColorStop(0.55, 'rgba(255,170,70,0.2)');
  g.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return finalizeTexture(c, maxAniso, 1, 1, true);
}

function createPalmFrond(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);
  // Central stem
  ctx.strokeStyle = '#4e6b2e';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(4, 64);
  ctx.quadraticCurveTo(130, 56, 252, 64);
  ctx.stroke();

  // Individual feathered leaflets
  for (let x = 22; x < 246; x += 10) {
    const t = x / 256;
    const len = 54 * Math.sin(t * Math.PI);
    ctx.fillStyle = t < 0.5 ? '#2f5f32' : '#3a6e38';
    ctx.beginPath();
    ctx.moveTo(x, 62);
    ctx.lineTo(x + 12, 62 - len);
    ctx.lineTo(x + 4, 62);
    ctx.fill();

    ctx.fillStyle = '#28522b';
    ctx.beginPath();
    ctx.moveTo(x, 66);
    ctx.lineTo(x + 12, 66 + len);
    ctx.lineTo(x + 4, 66);
    ctx.fill();
  }
  return finalizeTexture(c, maxAniso, 1, 1, true);
}

function createPakistanFlag(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 160);
  ctx.fillStyle = '#0c5c36';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#f4f4f0';
  ctx.fillRect(0, 0, 64, 160);
  // Crescent & star
  ctx.fillStyle = '#f4f4f0';
  ctx.beginPath();
  ctx.arc(162, 80, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0c5c36';
  ctx.beginPath();
  ctx.arc(174, 73, 33, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4f4f0';
  ctx.beginPath();
  ctx.arc(192, 62, 9, 0, Math.PI * 2);
  ctx.fill();
  return finalizeTexture(c, maxAniso, 1, 1, true);
}

function createGraffitiDecal(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#dfd8c8';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#185c42';
  ctx.fillRect(8, 12, 240, 34);
  ctx.fillStyle = '#fff5db';
  ctx.font = 'bold 20px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WELCOME TO KARACHI · CITY OF LIGHTS', 128, 36);
  ctx.fillStyle = '#b9382c';
  ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('روشنیوں کا شہر', 128, 86);
  ctx.fillStyle = '#255f85';
  ctx.fillRect(20, 104, 216, 10);
  return finalizeTexture(c, maxAniso, 1, 1, true);
}

export function buildProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTexturePack {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const asphaltSet = createAsphaltSet(maxAniso);
  const sidewalkSet = createSidewalkSet(maxAniso);
  const sandSet = createSandSet(maxAniso);
  const empressSet = createEmpressStoneSet(maxAniso);
  const concreteBump = createConcreteBump(maxAniso);
  const containerSet = createContainerSet(maxAniso);

  // Authentic, slightly desaturated real Karachi palettes
  const facades = [
    createBuildingFacade(maxAniso, '#c8b89b', '#8f7d61', 4, 4, 'heritage'),
    createBuildingFacade(maxAniso, '#b88f72', '#7a563d', 4, 5, 'heritage'),
    createBuildingFacade(maxAniso, '#8da0ad', '#364b5b', 5, 6, 'modern'),
    createBuildingFacade(maxAniso, '#cfc3ae', '#8d816d', 3, 4, 'concrete'),
    createBuildingFacade(maxAniso, '#4c7c76', '#2e4e4a', 3, 4, 'lyari'),
    createBuildingFacade(maxAniso, '#bd7658', '#7a452e', 3, 4, 'lyari'),
    createBuildingFacade(maxAniso, '#b89f54', '#726029', 3, 4, 'lyari'),
    createBuildingFacade(maxAniso, '#5c728e', '#324257', 4, 6, 'modern'),
  ];

  const shopSigns = [
    createShopSign(maxAniso, '#781d18', '#e5a82e', 'بنوریہ چائے ہوٹل', 'Quetta Chai & Paratha'),
    createShopSign(maxAniso, '#104934', '#f2be4d', 'صدر بازار الیکٹرانکس', 'Saddar Electronics'),
    createShopSign(maxAniso, '#1b314f', '#e89d58', 'مہران آٹو پارٹس', 'Mehran Auto Workshop'),
    createShopSign(maxAniso, '#521a2d', '#f5c24a', 'برنس روڈ تکہ ہاؤس', 'Burns Road BBQ'),
    createShopSign(maxAniso, '#104f4f', '#ecc06b', 'کراچی بیکری اینڈ سویٹس', 'Karachi Bakery'),
    createShopSign(maxAniso, '#6b3019', '#f0cf7b', 'سندھ کلاتھ مارکیٹ', 'Sindh Cloth House'),
    createShopSign(maxAniso, '#1f3246', '#72cce0', 'سٹی موبائل زون', 'Regal Mobile Market'),
    createShopSign(maxAniso, '#701e26', '#f2c04c', 'شہید ملت بریانی', 'Karachi Biryani'),
    createShopSign(maxAniso, '#1d4c3b', '#f4d35e', 'نذیر پان اینڈ کولڈ ڈرنکس', 'Nazir Paan Shop'),
    createShopSign(maxAniso, '#362e59', '#f2b84b', 'لیاری سپر جنرل سٹور', 'General Grocery Store'),
  ];

  const billboards = [
    createBillboard(maxAniso, '#0f4435', '#1d6950', 'WELCOME TO SADDAR', 'EMPRESS MARKET · EST. 1889'),
    createBillboard(maxAniso, '#162d48', '#294d78', 'SHAHRAH-E-FAISAL', 'EXPRESSWAY TO CLIFTON'),
    createBillboard(maxAniso, '#6e1f1d', '#9e3829', 'BURNS ROAD FOOD STREET', 'BIRYANI · NIHARI · BUN KEBAB'),
    createBillboard(maxAniso, '#1c3a48', '#33667d', 'SEA VIEW CLIFTON', 'ARABIAN SEA PROMENADE'),
  ];

  const truckArt = createTruckArt(maxAniso);
  const contactShadow = createContactShadow(maxAniso);
  const plateTexture = createLicensePlate(maxAniso);
  const glowSprite = createGlowSprite(maxAniso);
  const palmFrond = createPalmFrond(maxAniso);
  const flagTexture = createPakistanFlag(maxAniso);
  const graffitiDecal = createGraffitiDecal(maxAniso);

  const all: THREE.Texture[] = [
    asphaltSet.map,
    asphaltSet.bump,
    asphaltSet.rough,
    sidewalkSet.map,
    sidewalkSet.bump,
    sandSet.map,
    sandSet.bump,
    empressSet.map,
    empressSet.bump,
    concreteBump,
    containerSet.map,
    containerSet.bump,
    truckArt,
    contactShadow,
    plateTexture,
    glowSprite,
    palmFrond,
    flagTexture,
    graffitiDecal,
    ...facades.flatMap((f) => [f.diffuse, f.emissive]),
    ...shopSigns,
    ...billboards,
  ];

  return {
    asphalt: asphaltSet.map,
    asphaltBump: asphaltSet.bump,
    asphaltRough: asphaltSet.rough,
    sidewalk: sidewalkSet.map,
    sidewalkBump: sidewalkSet.bump,
    sand: sandSet.map,
    sandBump: sandSet.bump,
    empressStone: empressSet.map,
    empressBump: empressSet.bump,
    concreteBump,
    containerMap: containerSet.map,
    containerBump: containerSet.bump,
    buildingFacades: facades.map((f) => f.diffuse),
    emissiveWindows: facades.map((f) => f.emissive),
    shopSigns,
    truckArt,
    billboards,
    contactShadow,
    plateTexture,
    glowSprite,
    palmFrond,
    flagTexture,
    graffitiDecal,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
