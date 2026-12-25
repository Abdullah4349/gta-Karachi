import * as THREE from 'three';

export interface ProceduralTexturePack {
  asphalt: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  sidewalkBump: THREE.CanvasTexture;
  sidewalkNormal: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  sandBump: THREE.CanvasTexture;
  sandNormal: THREE.CanvasTexture;
  empressStone: THREE.CanvasTexture;
  empressBump: THREE.CanvasTexture;
  empressNormal: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  containerMap: THREE.CanvasTexture;
  containerBump: THREE.CanvasTexture;
  containerNormal: THREE.CanvasTexture;
  colonialPlaster: THREE.CanvasTexture;
  colonialBump: THREE.CanvasTexture;
  colonialNormal: THREE.CanvasTexture;
  metalShutter: THREE.CanvasTexture;
  shutterBump: THREE.CanvasTexture;
  shutterNormal: THREE.CanvasTexture;
  concreteAlbedo: THREE.CanvasTexture;
  bazaarFacade: THREE.CanvasTexture;
  bazaarBump: THREE.CanvasTexture;
  bazaarNormal: THREE.CanvasTexture;
  shopfrontAtlas: THREE.CanvasTexture;
  shopfrontBump: THREE.CanvasTexture;
  lyariFacade: THREE.CanvasTexture;
  lyariBump: THREE.CanvasTexture;
  lyariNormal: THREE.CanvasTexture;
  cliftonVilla: THREE.CanvasTexture;
  cliftonBump: THREE.CanvasTexture;
  cliftonNormal: THREE.CanvasTexture;
  charAtlas: THREE.CanvasTexture;
  tireTread: THREE.CanvasTexture;
  tireBump: THREE.CanvasTexture;
  palmBark: THREE.CanvasTexture;
  palmBarkBump: THREE.CanvasTexture;
  curbPainted: THREE.CanvasTexture;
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
  shopCells: THREE.CanvasTexture[];
  proceduralShopBays: THREE.CanvasTexture[];
  windowBayTexs: THREE.CanvasTexture[];
  windowBayEmissive: THREE.CanvasTexture[];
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
  tex.anisotropy = Math.min(16, maxAnisotropy);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height/bump CanvasTexture into a true linear-space
 * tangent-space RGB normal map using a tile-wrapping Sobel operator.
 */
function bumpToNormalTexture(
  bumpTex: THREE.CanvasTexture,
  strength: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const src = bumpTex.image as HTMLCanvasElement;
  const w = Math.min(256, src.width || 128);
  const h = Math.min(256, src.height || 128);
  const [sampleC, sampleCtx] = makeCanvas(w, h);
  sampleCtx.drawImage(src, 0, 0, w, h);
  const srcData = sampleCtx.getImageData(0, 0, w, h).data;

  const [nc, nctx] = makeCanvas(w, h);
  const out = nctx.createImageData(w, h);
  const dst = out.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const i = (y * w + x) * 4;
      dst[i] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[i + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[i + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[i + 3] = 255;
    }
  }
  nctx.putImageData(out, 0, 0);

  const normTex = finalizeTexture(nc, maxAnisotropy, bumpTex.repeat.x, bumpTex.repeat.y, false);
  normTex.wrapS = THREE.RepeatWrapping;
  normTex.wrapT = THREE.RepeatWrapping;
  normTex.needsUpdate = true;
  return normTex;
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

function createTireTreadSet(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const w = 256;
  const h = 128;
  const [dc, dctx] = makeCanvas(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  dctx.fillStyle = '#1b1d20';
  dctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#303030';
  bctx.fillRect(0, 0, w, h);

  // Subtle dusty sidewall grime
  for (let i = 0; i < 1800; i++) {
    const v = 22 + Math.floor(Math.random() * 24);
    dctx.fillStyle = `rgba(${v + 4},${v + 2},${v},0.45)`;
    dctx.fillRect(Math.random() * w, Math.random() * h, 3, 2);
  }
  // Circumferential grooves
  dctx.fillStyle = '#0e0f11';
  bctx.fillStyle = '#101010';
  [30, 56, 72, 98].forEach((y) => {
    dctx.fillRect(0, y, w, 5);
    bctx.fillRect(0, y, w, 6);
  });
  // Chevron tread blocks
  for (let x = 0; x < w; x += 16) {
    dctx.fillStyle = '#25282c';
    bctx.fillStyle = '#d4d4d4';
    dctx.fillRect(x + 2, 6, 10, 20);
    bctx.fillRect(x + 2, 6, 10, 20);
    dctx.fillRect(x + 6, 37, 8, 17);
    bctx.fillRect(x + 6, 37, 8, 17);
    dctx.fillRect(x + 2, 79, 8, 17);
    bctx.fillRect(x + 2, 79, 8, 17);
    dctx.fillRect(x + 6, 105, 10, 18);
    bctx.fillRect(x + 6, 105, 10, 18);
  }
  return {
    map: finalizeTexture(dc, maxAniso, 2, 1, true),
    bump: finalizeTexture(bc, maxAniso, 2, 1, false),
  };
}

function createPalmBarkSet(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const [dc, dctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  dctx.fillStyle = '#5c4b37';
  dctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 16) {
    const shade = Math.floor(Math.random() * 18);
    dctx.fillStyle = `rgb(${84 + shade},${67 + shade},${48 + shade})`;
    dctx.fillRect(0, y, size, 12);
    dctx.fillStyle = 'rgba(32,24,16,0.55)';
    dctx.fillRect(0, y + 12, size, 4);
    bctx.fillStyle = '#b4b4b4';
    bctx.fillRect(0, y, size, 10);
    bctx.fillStyle = '#282828';
    bctx.fillRect(0, y + 10, size, 6);
    for (let x = 0; x < size; x += 24) {
      dctx.fillStyle = 'rgba(42,30,18,0.28)';
      dctx.beginPath();
      dctx.moveTo(x, y + 12);
      dctx.lineTo(x + 12, y + 4);
      dctx.lineTo(x + 24, y + 12);
      dctx.fill();
    }
  }
  return {
    map: finalizeTexture(dc, maxAniso, 1, 4, true),
    bump: finalizeTexture(bc, maxAniso, 1, 4, false),
  };
}

function createCurbPainted(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#242320';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#c8a33a';
  ctx.fillRect(128, 0, 128, 64);
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(95,82,64,0.22)' : 'rgba(20,18,16,0.18)';
    ctx.fillRect(Math.random() * 256, Math.random() * 64, 4, 3);
  }
  ctx.fillStyle = 'rgba(130,115,92,0.35)';
  ctx.fillRect(0, 44, 256, 20);
  return finalizeTexture(c, maxAniso, 8, 1, true);
}

function createCharAtlasFallback(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  // Top half: warm South Asian skin matte tones with subtle facial shading
  ctx.fillStyle = '#a87450';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 4; i++) {
    const ox = i * 128;
    for (let r = 0; r < 2; r++) {
      const oy = r * 128;
      ctx.fillStyle = r === 0 ? '#a97452' : '#9c6848';
      ctx.fillRect(ox, oy, 128, 128);
      // Eyes
      ctx.fillStyle = '#f2ede6';
      ctx.fillRect(ox + 32, oy + 46, 20, 8);
      ctx.fillRect(ox + 76, oy + 46, 20, 8);
      ctx.fillStyle = '#241812';
      ctx.fillRect(ox + 39, oy + 47, 7, 6);
      ctx.fillRect(ox + 83, oy + 47, 7, 6);
      // Brows
      ctx.fillStyle = '#1f1713';
      ctx.fillRect(ox + 28, oy + 38, 26, 4);
      ctx.fillRect(ox + 74, oy + 38, 26, 4);
      // Lips
      ctx.fillStyle = '#7c4c40';
      ctx.fillRect(ox + 48, oy + 86, 32, 7);
    }
  }
  // Bottom half: 4 fabric swatches (cream, khaki, denim, dupatta terracotta)
  const swatches = ['#d4ccb8', '#8a7f5e', '#3c536d', '#9c5a4a'];
  swatches.forEach((hex, idx) => {
    const ox = idx * 128;
    ctx.fillStyle = hex;
    ctx.fillRect(ox, 256, 128, 256);
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let y = 256; y < 512; y += 6) ctx.fillRect(ox, y, 128, 1);
  });
  const tex = finalizeTexture(c, maxAniso, 1, 1, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function hydrateCanvasFromPhoto(
  url: string,
  targetTex: THREE.CanvasTexture,
  bumpTex?: THREE.CanvasTexture,
  roughTex?: THREE.CanvasTexture,
  size = 512,
  bumpContrast = 1.6,
  invertRough = false
): void {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const canvas = targetTex.image as HTMLCanvasElement;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, size, size);
    targetTex.needsUpdate = true;

    if (bumpTex || roughTex) {
      const imgData = ctx.getImageData(0, 0, size, size);
      const data = imgData.data;

      if (bumpTex) {
        const bCanvas = bumpTex.image as HTMLCanvasElement;
        if (bCanvas && typeof bCanvas.getContext === 'function') {
          bCanvas.width = size;
          bCanvas.height = size;
          const bctx = bCanvas.getContext('2d');
          if (bctx) {
            const out = bctx.createImageData(size, size);
            for (let i = 0; i < data.length; i += 4) {
              const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              const v = Math.max(0, Math.min(255, (lum - 128) * bumpContrast + 128));
              out.data[i] = v;
              out.data[i + 1] = v;
              out.data[i + 2] = v;
              out.data[i + 3] = 255;
            }
            bctx.putImageData(out, 0, 0);
            bumpTex.needsUpdate = true;
          }
        }
      }

      if (roughTex) {
        const rCanvas = roughTex.image as HTMLCanvasElement;
        if (rCanvas && typeof rCanvas.getContext === 'function') {
          rCanvas.width = size;
          rCanvas.height = size;
          const rctx = rCanvas.getContext('2d');
          if (rctx) {
            const out = rctx.createImageData(size, size);
            for (let i = 0; i < data.length; i += 4) {
              const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              let v = invertRough ? 255 - lum * 0.65 : 155 + (lum / 255) * 85;
              v = Math.max(85, Math.min(245, v));
              out.data[i] = v;
              out.data[i + 1] = v;
              out.data[i + 2] = v;
              out.data[i + 3] = 255;
            }
            rctx.putImageData(out, 0, 0);
            roughTex.needsUpdate = true;
          }
        }
      }
    }
  };
  img.src = url;
}

/**
 * Clean seamless plaster/stucco fallback (no windows baked onto wall masses).
 */
function createSeamlessPlaster(maxAniso: number, baseHex: string, grainStrength = 14): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4200; i++) {
    const a = (Math.random() - 0.5) * 0.09;
    ctx.fillStyle = a > 0 ? `rgba(255,250,240,${a})` : `rgba(38,30,22,${-a})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 4 + Math.random() * 6, 3 + Math.random() * 5);
  }
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * size;
    const w = 6 + Math.random() * 14;
    const g = ctx.createLinearGradient(0, 0, 0, 120 + Math.random() * 110);
    g.addColorStop(0, `rgba(42,35,28,${0.06 + (grainStrength / 255)})`);
    g.addColorStop(1, 'rgba(42,35,28,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, 240);
  }
  const tex = finalizeTexture(c, maxAniso, 1, 1, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Single 1-bay x 1-floor seamless repeating upper window texture (zero sky, zero perspective distortion).
 * Repeats cleanly at ~4.0m horizontally x ~3.2m vertically per floor.
 */
function createWindowBayTexture(
  maxAniso: number,
  wallHex: string,
  trimHex: string,
  style: 'colonial' | 'bazaar' | 'clifton' | 'concrete' | 'lyari' | 'modern',
  seed: number
): { diffuse: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const size = 256;
  const [dc, dctx] = makeCanvas(size, size);
  const [ec, ectx] = makeCanvas(size, size);

  let s = seed >>> 0 || 71;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  dctx.fillStyle = wallHex;
  dctx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  // Seamless plaster grain & subtle dampness
  for (let i = 0; i < 2400; i++) {
    dctx.fillStyle = rnd() > 0.5 ? 'rgba(255,250,240,0.04)' : 'rgba(30,24,18,0.05)';
    dctx.fillRect(rnd() * size, rnd() * size, 4, 3);
  }
  if (style !== 'modern') {
    for (let i = 0; i < 12; i++) {
      const sx = rnd() * size;
      const g = dctx.createLinearGradient(0, 0, 0, 90 + rnd() * 140);
      g.addColorStop(0, 'rgba(36,30,22,0.14)');
      g.addColorStop(1, 'rgba(36,30,22,0)');
      dctx.fillStyle = g;
      dctx.fillRect(sx, 0, 5 + rnd() * 10, 210);
    }
  }

  // Horizontal floor slab / cornice band along top and shadow underneath
  const ledgeH = style === 'modern' ? 8 : style === 'colonial' ? 20 : 14;
  dctx.fillStyle = trimHex;
  dctx.fillRect(0, 0, size, ledgeH);
  dctx.fillStyle = 'rgba(0,0,0,0.22)';
  dctx.fillRect(0, ledgeH, size, 6);
  // Subtle lower sill line at floor bottom
  dctx.fillStyle = 'rgba(255,248,236,0.14)';
  dctx.fillRect(0, size - 6, size, 6);

  // Window geometry (centered in single 4.0m x 3.2m bay)
  const wx = style === 'modern' ? 18 : style === 'clifton' ? 42 : 66;
  const wy = style === 'modern' ? 32 : 52;
  const ww = size - wx * 2;
  const wh = style === 'modern' ? 190 : style === 'clifton' ? 148 : 122;

  // Outer recessed trim frame
  dctx.fillStyle = style === 'modern' ? '#1e2c38' : trimHex;
  dctx.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
  dctx.fillStyle = 'rgba(0,0,0,0.28)';
  dctx.fillRect(wx - 3, wy - 3, ww + 6, 6);

  // Dark glass recess (arched top on colonial Saddar bays)
  if (style === 'colonial') {
    dctx.fillStyle = '#1d262e';
    dctx.beginPath();
    dctx.arc(size / 2, wy + ww * 0.24, ww / 2, Math.PI, 0);
    dctx.fill();
    dctx.fillRect(wx, wy + ww * 0.24, ww, wh - ww * 0.24);
  } else {
    dctx.fillStyle = style === 'modern' ? '#233b4f' : '#1b232a';
    dctx.fillRect(wx, wy, ww, wh);
  }

  // Faint sky sheen & dusty glass reflection (no blue box!)
  const rg = dctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
  rg.addColorStop(0, style === 'modern' ? 'rgba(175,205,224,0.28)' : 'rgba(170,185,195,0.16)');
  rg.addColorStop(0.5, 'rgba(90,105,118,0.04)');
  rg.addColorStop(1, 'rgba(18,22,26,0.22)');
  dctx.fillStyle = rg;
  dctx.fillRect(wx, wy, ww, wh);

  // Mullions & Karachi iron security grilles
  dctx.fillStyle = style === 'modern' ? '#18242f' : '#26211c';
  dctx.fillRect(size / 2 - 2, wy, 4, wh);
  dctx.fillRect(wx, wy + wh * 0.48, ww, 4);
  if (style !== 'modern') {
    dctx.fillStyle = 'rgba(18,18,18,0.52)';
    for (let gx = wx + 18; gx < wx + ww - 8; gx += 18) {
      dctx.fillRect(gx, wy, 2, wh);
    }
  }

  // Wooden shutter leaves on colonial / lyari / bazaar windows
  if (style === 'colonial' || style === 'lyari') {
    const shColor = style === 'colonial' ? '#4a5c4b' : '#4a5a68';
    dctx.fillStyle = shColor;
    dctx.fillRect(wx - 22, wy + 2, 18, wh - 2);
    dctx.fillRect(wx + ww + 4, wy + 2, 18, wh - 2);
    dctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let ly = wy + 8; ly < wy + wh - 4; ly += 9) {
      dctx.fillRect(wx - 20, ly, 14, 2);
      dctx.fillRect(wx + ww + 6, ly, 14, 2);
    }
  }

  // Balcony slab & rusted wrought-iron railing for bazaar, lyari, and clifton bays
  if (style === 'bazaar' || style === 'lyari' || style === 'clifton') {
    const balY = wy + wh + 6;
    dctx.fillStyle = style === 'clifton' ? '#d4cbb8' : '#8d8373';
    dctx.fillRect(wx - 24, balY, ww + 48, 14);
    dctx.fillStyle = 'rgba(0,0,0,0.28)';
    dctx.fillRect(wx - 24, balY + 14, ww + 48, 7);
    dctx.strokeStyle = style === 'clifton' ? '#2c2f33' : '#2f2924';
    dctx.lineWidth = 3;
    dctx.strokeRect(wx - 20, balY - 34, ww + 40, 34);
    for (let rx = wx - 12; rx < wx + ww + 18; rx += 14) {
      dctx.beginPath();
      dctx.moveTo(rx, balY - 34);
      dctx.lineTo(rx, balY);
      dctx.stroke();
    }
  }

  // Small concrete chajja sunshade over window on concrete/bazaar/lyari
  if (style === 'concrete' || style === 'bazaar' || style === 'lyari') {
    dctx.fillStyle = trimHex;
    dctx.fillRect(wx - 16, wy - 16, ww + 32, 9);
    dctx.fillStyle = 'rgba(0,0,0,0.28)';
    dctx.fillRect(wx - 14, wy - 7, ww + 28, 7);
  }

  // Night emissive window mask (warm/cool tungsten interior glow)
  if (style === 'modern') {
    ectx.fillStyle = '#d4e9ff';
    ectx.fillRect(wx + 4, wy + 4, ww * 0.44, wh * 0.4);
    ectx.fillStyle = '#ffcf88';
    ectx.fillRect(wx + ww * 0.54, wy + wh * 0.54, ww * 0.4, wh * 0.38);
  } else {
    ectx.fillStyle = style === 'clifton' ? '#ffda98' : '#ffb85c';
    ectx.fillRect(wx + 6, wy + 8, ww - 12, wh - 16);
  }

  const diffuse = finalizeTexture(dc, maxAniso, 1, 1, true);
  diffuse.wrapS = THREE.RepeatWrapping;
  diffuse.wrapT = THREE.RepeatWrapping;
  const emissive = finalizeTexture(ec, maxAniso, 1, 1, true);
  emissive.wrapS = THREE.RepeatWrapping;
  emissive.wrapT = THREE.RepeatWrapping;
  return { diffuse, emissive };
}

/**
 * Fallback single-shop ground-floor bay (one rolled shutter / door + fascia sign).
 * Immediately replaced by its cropped cell from /assets/textures/karachi_shopfront_atlas.jpg on load.
 */
function createShopCellFallback(
  maxAniso: number,
  shutterHex: string,
  fasciaHex: string,
  label: string
): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#9a9080';
  ctx.fillRect(0, 0, size, size);
  // Subtle grime
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,250,240,0.05)' : 'rgba(24,20,16,0.08)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 4, 3);
  }
  // Pilaster columns on left/right edges
  ctx.fillStyle = '#7e7567';
  ctx.fillRect(0, 0, 14, size);
  ctx.fillRect(size - 14, 0, 14, size);
  // Fascia board
  ctx.fillStyle = fasciaHex;
  ctx.fillRect(14, 18, size - 28, 34);
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 17px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, size / 2, 41);
  // Rolled steel shutter
  ctx.fillStyle = shutterHex;
  ctx.fillRect(18, 56, size - 36, 178);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  for (let y = 62; y < 232; y += 7) ctx.fillRect(18, y, size - 36, 2);
  // Concrete stoop
  ctx.fillStyle = '#70685c';
  ctx.fillRect(8, 234, size - 16, 22);

  const tex = finalizeTexture(c, maxAniso, 1, 1, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Slices 6 individual single-shop-bay cells out of /assets/textures/karachi_shopfront_atlas.jpg
 * (never wrapping the full contact sheet around a building).
 */
function hydrateShopCellsFromAtlas(
  url: string,
  cells: THREE.CanvasTexture[],
  rects: Array<[number, number, number, number]>,
  bumpTex?: THREE.CanvasTexture
): void {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    rects.forEach(([u0, v0, u1, v1], idx) => {
      const tex = cells[idx];
      if (!tex) return;
      const canvas = tex.image as HTMLCanvasElement;
      if (!canvas || typeof canvas.getContext !== 'function') return;
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const sx = Math.floor(u0 * iw);
      const sy = Math.floor(v0 * ih);
      const sw = Math.max(16, Math.floor((u1 - u0) * iw));
      const sh = Math.max(16, Math.floor((v1 - v0) * ih));
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 256, 256);
      tex.needsUpdate = true;

      if (idx === 0 && bumpTex) {
        const bCanvas = bumpTex.image as HTMLCanvasElement;
        if (bCanvas && typeof bCanvas.getContext === 'function') {
          bCanvas.width = 256;
          bCanvas.height = 256;
          const bctx = bCanvas.getContext('2d');
          if (bctx) {
            const imgData = ctx.getImageData(0, 0, 256, 256).data;
            const out = bctx.createImageData(256, 256);
            for (let i = 0; i < imgData.length; i += 4) {
              const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
              const v = Math.max(0, Math.min(255, (lum - 128) * 1.55 + 128));
              out.data[i] = v;
              out.data[i + 1] = v;
              out.data[i + 2] = v;
              out.data[i + 3] = 255;
            }
            bctx.putImageData(out, 0, 0);
            bumpTex.needsUpdate = true;
          }
        }
      }
    });
  };
  img.src = url;
}

export function buildProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTexturePack {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const asphaltSet = createAsphaltSet(maxAniso);
  const sidewalkSet = createSidewalkSet(maxAniso);
  const sandSet = createSandSet(maxAniso);
  const empressSet = createEmpressStoneSet(maxAniso);
  const concreteBump = createConcreteBump(maxAniso);
  const containerSet = createContainerSet(maxAniso);
  const tireSet = createTireTreadSet(maxAniso);
  const palmBarkSet = createPalmBarkSet(maxAniso);
  const curbPainted = createCurbPainted(maxAniso);
  const charAtlas = createCharAtlasFallback(maxAniso);

  // Seamless plaster / concrete / stone wall textures (NO windows baked onto wall masses!)
  const colonialPlaster = createSeamlessPlaster(maxAniso, '#c8b89b', 16);
  const colonialBump = createConcreteBump(maxAniso);

  const metalShutter = createShopCellFallback(maxAniso, '#5b6670', '#383d42', 'KARACHI STORE');
  metalShutter.wrapS = THREE.RepeatWrapping;
  metalShutter.wrapT = THREE.RepeatWrapping;
  const shutterBump = createConcreteBump(maxAniso);

  const concreteAlbedo = createSeamlessPlaster(maxAniso, '#bdb4a4', 18);

  // Kept for interface compatibility — clean seamless single-bay tiles (no sky/perspective photos!)
  const bazaarSet = createWindowBayTexture(maxAniso, '#c9b798', '#7d6e58', 'bazaar', 11);
  const bazaarBump = createConcreteBump(maxAniso);

  const shopfrontBump = createConcreteBump(maxAniso);

  const lyariSet = createWindowBayTexture(maxAniso, '#ba886b', '#6d4b3a', 'lyari', 37);
  const lyariBump = createConcreteBump(maxAniso);

  const cliftonSet = createWindowBayTexture(maxAniso, '#dfd6c4', '#9e8f7b', 'clifton', 53);
  const cliftonBump = createConcreteBump(maxAniso);

  // 6 individual single-shop-bay textures sliced directly from /assets/textures/karachi_shopfront_atlas.jpg
  const shopCells: THREE.CanvasTexture[] = [
    createShopCellFallback(maxAniso, '#4a6b82', '#9c8f78', 'GENERAL STORE'),
    createShopCellFallback(maxAniso, '#4f7a5e', '#8f8470', 'PROVISION STORE'),
    createShopCellFallback(maxAniso, '#4a7b7c', '#9c9282', 'ELECTRONICS'),
    createShopCellFallback(maxAniso, '#5c4636', '#a89c88', 'CHAI KHANA'),
    createShopCellFallback(maxAniso, '#4c657c', '#988c79', 'KHAN BROTHERS'),
    createShopCellFallback(maxAniso, '#6b533d', '#9e927f', 'HARDWARE'),
  ];
  // Pure procedural single-bay shop textures (NEVER overwritten by perspective photo crops)
  // Safe for horizontal world-tiling (1 bay per 4.5 m of frontage) without skew or distortion.
  const proceduralShopBays: THREE.CanvasTexture[] = [
    createShopCellFallback(maxAniso, '#475c6c', '#6e2c22', 'GENERAL STORE'),
    createShopCellFallback(maxAniso, '#496352', '#174835', 'MEDICAL STORE'),
    createShopCellFallback(maxAniso, '#525b63', '#1f364d', 'AUTO PARTS'),
    createShopCellFallback(maxAniso, '#615141', '#8a5a1d', 'CHAI HOTEL'),
    createShopCellFallback(maxAniso, '#4c5761', '#5a2434', 'CLOTH HOUSE'),
    createShopCellFallback(maxAniso, '#5c544a', '#2d4a52', 'HARDWARE MART'),
  ];
  const shopAtlasRects: Array<[number, number, number, number]> = [
    [0.032, 0.055, 0.288, 0.282], // Pahalwan General Store
    [0.722, 0.055, 0.952, 0.282], // Mohammadia Provision Store
    [0.318, 0.340, 0.505, 0.585], // Iqbal Electronics
    [0.540, 0.340, 0.755, 0.585], // Chai Khana
    [0.782, 0.340, 0.968, 0.585], // Khan Brothers
    [0.502, 0.695, 0.658, 0.962], // Shamshad Hardware
  ];

  // Hydrate ONLY seamless PBR textures & atlas sprites from /assets/textures/
  // (Never project perspective photos with sky onto building boxes or shipping containers!)
  hydrateCanvasFromPhoto('/assets/textures/asphalt_albedo.jpg', asphaltSet.map, asphaltSet.bump, asphaltSet.rough, 512, 1.8, false);
  hydrateCanvasFromPhoto('/assets/textures/sidewalk_paver_albedo.jpg', sidewalkSet.map, sidewalkSet.bump, undefined, 512, 1.5);
  hydrateCanvasFromPhoto('/assets/textures/empress_stone_albedo.jpg', empressSet.map, empressSet.bump, undefined, 512, 1.5);
  hydrateCanvasFromPhoto('/assets/textures/colonial_plaster_albedo.jpg', colonialPlaster, colonialBump, undefined, 512, 1.3);
  hydrateCanvasFromPhoto('/assets/textures/metal_shutter_albedo.jpg', metalShutter, shutterBump, undefined, 512, 1.7);
  hydrateCanvasFromPhoto('/assets/textures/concrete_albedo.jpg', concreteAlbedo, concreteBump, undefined, 512, 1.4);
  hydrateCanvasFromPhoto('/assets/textures/karachi_char_atlas.jpg', charAtlas, undefined, undefined, 512);
  hydrateShopCellsFromAtlas('/assets/textures/karachi_shopfront_atlas.jpg', shopCells, shopAtlasRects, shopfrontBump);

  // Seamless 1-bay x 1-floor repeating window facade textures for street-facing front planes ONLY
  const winColonial = createWindowBayTexture(maxAniso, '#cbb899', '#8a7659', 'colonial', 101);
  const winBazaar = createWindowBayTexture(maxAniso, '#bcae96', '#766852', 'bazaar', 202);
  const winClifton = createWindowBayTexture(maxAniso, '#dbd2c1', '#a09380', 'clifton', 303);
  const winConcrete = createWindowBayTexture(maxAniso, '#b8b0a1', '#7d7569', 'concrete', 404);
  const winLyari = createWindowBayTexture(maxAniso, '#b78a6e', '#6f4f3d', 'lyari', 505);
  const winModern = createWindowBayTexture(maxAniso, '#526370', '#2b3944', 'modern', 606);

  const windowBays = [winColonial, winBazaar, winClifton, winConcrete, winLyari, winModern];

  // Wall mass materials remain pure seamless plaster/concrete/stone (zero baked sky/perspective photos)
  const facades = [
    { diffuse: colonialPlaster, emissive: winColonial.emissive },
    { diffuse: concreteAlbedo, emissive: winBazaar.emissive },
    { diffuse: empressSet.map, emissive: winColonial.emissive },
    { diffuse: colonialPlaster, emissive: winClifton.emissive },
    { diffuse: concreteAlbedo, emissive: winLyari.emissive },
    { diffuse: concreteAlbedo, emissive: winConcrete.emissive },
    { diffuse: colonialPlaster, emissive: winBazaar.emissive },
    { diffuse: concreteAlbedo, emissive: winModern.emissive },
  ];

  const shopSigns = [
    createShopSign(maxAniso, '#5c1814', '#d89b2b', 'بنوریہ چائے ہوٹل', 'Quetta Chai & Paratha'),
    createShopSign(maxAniso, '#0d3b2b', '#e2b046', 'صدر بازار الیکٹرانکس', 'Saddar Electronics'),
    createShopSign(maxAniso, '#172a42', '#d88f4c', 'صدر آٹو پارٹس', 'Saddar Auto Workshop'),
    createShopSign(maxAniso, '#461727', '#e3b242', 'برنس روڈ تکہ ہاؤس', 'Burns Road BBQ'),
    createShopSign(maxAniso, '#0e4141', '#d9b162', 'کراچی بیکری اینڈ سویٹس', 'Karachi Bakery'),
    createShopSign(maxAniso, '#5a2815', '#dfc172', 'سندھ کلاتھ مارکیٹ', 'Sindh Cloth House'),
    createShopSign(maxAniso, '#192a3b', '#6cb2c4', 'سٹی موبائل زون', 'Regal Mobile Market'),
    createShopSign(maxAniso, '#5e1a20', '#deb044', 'شہید ملت بریانی', 'Karachi Biryani'),
    createShopSign(maxAniso, '#183f31', '#dfbe52', 'نذیر پان اینڈ کولڈ ڈرنکس', 'Nazir Paan Shop'),
    createShopSign(maxAniso, '#2c2648', '#d9a444', 'لیاری سپر جنرل سٹور', 'General Grocery Store'),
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
    colonialPlaster,
    colonialBump,
    metalShutter,
    shutterBump,
    concreteAlbedo,
    bazaarSet.diffuse,
    bazaarSet.emissive,
    bazaarBump,
    shopfrontBump,
    lyariSet.diffuse,
    lyariSet.emissive,
    lyariBump,
    cliftonSet.diffuse,
    cliftonSet.emissive,
    cliftonBump,
    charAtlas,
    tireSet.map,
    tireSet.bump,
    palmBarkSet.map,
    palmBarkSet.bump,
    curbPainted,
    truckArt,
    contactShadow,
    plateTexture,
    glowSprite,
    palmFrond,
    flagTexture,
    graffitiDecal,
    ...shopCells,
    ...proceduralShopBays,
    ...windowBays.map((w) => w.diffuse),
    ...windowBays.map((w) => w.emissive),
    ...shopSigns,
    ...billboards,
  ];

  // Generate true tangent-space RGB normal maps for crisp PBR light grazing relief
  const asphaltNormal = bumpToNormalTexture(asphaltSet.bump, 2.3, maxAniso);
  const sidewalkNormal = bumpToNormalTexture(sidewalkSet.bump, 2.8, maxAniso);
  const sandNormal = bumpToNormalTexture(sandSet.bump, 1.8, maxAniso);
  const empressNormal = bumpToNormalTexture(empressSet.bump, 3.0, maxAniso);
  const concreteNormal = bumpToNormalTexture(concreteBump, 2.4, maxAniso);
  const containerNormal = bumpToNormalTexture(containerSet.bump, 3.2, maxAniso);
  const colonialNormal = bumpToNormalTexture(colonialBump, 2.2, maxAniso);
  const shutterNormal = bumpToNormalTexture(shutterBump, 3.4, maxAniso);
  const bazaarNormal = bumpToNormalTexture(bazaarBump, 2.8, maxAniso);
  const lyariNormal = bumpToNormalTexture(lyariBump, 2.6, maxAniso);
  const cliftonNormal = bumpToNormalTexture(cliftonBump, 2.4, maxAniso);

  all.push(
    asphaltNormal,
    sidewalkNormal,
    sandNormal,
    empressNormal,
    concreteNormal,
    containerNormal,
    colonialNormal,
    shutterNormal,
    bazaarNormal,
    lyariNormal,
    cliftonNormal
  );

  return {
    asphalt: asphaltSet.map,
    asphaltBump: asphaltSet.bump,
    asphaltNormal,
    asphaltRough: asphaltSet.rough,
    sidewalk: sidewalkSet.map,
    sidewalkBump: sidewalkSet.bump,
    sidewalkNormal,
    sand: sandSet.map,
    sandBump: sandSet.bump,
    sandNormal,
    empressStone: empressSet.map,
    empressBump: empressSet.bump,
    empressNormal,
    concreteBump,
    concreteNormal,
    containerMap: containerSet.map,
    containerBump: containerSet.bump,
    containerNormal,
    colonialPlaster,
    colonialBump,
    colonialNormal,
    metalShutter,
    shutterBump,
    shutterNormal,
    concreteAlbedo,
    bazaarFacade: bazaarSet.diffuse,
    bazaarBump,
    bazaarNormal,
    shopfrontAtlas: shopCells[0],
    shopfrontBump,
    lyariFacade: lyariSet.diffuse,
    lyariBump,
    lyariNormal,
    cliftonVilla: cliftonSet.diffuse,
    cliftonBump,
    cliftonNormal,
    charAtlas,
    tireTread: tireSet.map,
    tireBump: tireSet.bump,
    palmBark: palmBarkSet.map,
    palmBarkBump: palmBarkSet.bump,
    curbPainted,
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
    shopCells,
    proceduralShopBays,
    windowBayTexs: windowBays.map((w) => w.diffuse),
    windowBayEmissive: windowBays.map((w) => w.emissive),
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
