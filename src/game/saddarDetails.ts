import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';
import { CityCollider } from './types';

function addBoxCol(colliders: CityCollider[], x: number, z: number, w: number, d: number, h: number, tag: string): void {
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, height: h, isSolid: true, tag });
}

export interface SaddarDetailsResult {
  group: THREE.Group;
  shutterMats: THREE.MeshStandardMaterial[];
  lampMats: THREE.MeshStandardMaterial[];
}

export function buildSaddarStreetDetails(
  textures: ProceduralTexturePack,
  colliders: CityCollider[],
  glowSprites: THREE.Sprite[]
): SaddarDetailsResult {
  const group = new THREE.Group();
  const shutterMats: THREE.MeshStandardMaterial[] = [];
  const lampMats: THREE.MeshStandardMaterial[] = [];

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x383e44, roughness: 0.58, metalness: 0.72 });
  const rustRoofMat = new THREE.MeshStandardMaterial({ color: 0x695a4e, roughness: 0.8, metalness: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.92, metalness: 0.05 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6d4c33, roughness: 0.88 });
  const shutterMat = new THREE.MeshStandardMaterial({
    color: 0x6b7c82,
    roughness: 0.58,
    metalness: 0.62,
    bumpMap: textures.containerBump,
    bumpScale: 0.14,
  });
  shutterMats.push(shutterMat);

  const warmBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c8,
    emissive: 0xffb347,
    emissiveIntensity: 0.85,
  });
  lampMats.push(warmBulbMat);

  const makeGlow = (x: number, y: number, z: number, colorHex: number, size = 2.6): THREE.Sprite => {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glowSprite,
        color: colorHex,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    sp.position.set(x, y, z);
    sp.scale.set(size, size, 1);
    glowSprites.push(sp);
    return sp;
  };

  // 1. Authentic SADDAR QINGQI RICKSHAW STAND (east side opposite Empress Market plaza)
  {
    const rx = 14.5;
    const rz = 2.5;
    const stand = new THREE.Group();
    stand.position.set(rx, 0.2, rz);

    // Steel truss roof canopy
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 9.2), new THREE.MeshStandardMaterial({ color: 0x195e47, roughness: 0.72, metalness: 0.25 }));
    roof.position.y = 3.15;
    roof.rotation.z = 0.08;
    roof.castShadow = true;
    stand.add(roof);

    // Yellow/black curb edge markers
    for (let i = -3.8; i <= 3.8; i += 1.5) {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.24, 1.15),
        new THREE.MeshStandardMaterial({ color: Math.round(i) % 2 === 0 ? 0xd9a120 : 0x202429, roughness: 0.82 })
      );
      curb.position.set(-2.35, 0.08, i);
      stand.add(curb);
    }

    // 4 galvanized steel support posts
    [
      [-1.9, -4.1],
      [1.9, -4.1],
      [-1.9, 4.1],
      [1.9, 4.1],
    ].forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 3.15, 8), steelMat);
      post.position.set(px, 1.58, pz);
      post.castShadow = true;
      stand.add(post);
    });

    // Driver waiting bench & drinking water cooler drum
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.5, 3.4), woodMat);
    bench.position.set(1.2, 0.25, 0.5);
    const cooler = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.3, 0.82, 10),
      new THREE.MeshStandardMaterial({ color: 0x1f6b9e, roughness: 0.42 })
    );
    cooler.position.set(1.25, 0.41, -2.5);
    const standBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), warmBulbMat);
    standBulb.position.set(0, 2.95, 0);
    stand.add(bench, cooler, standBulb, makeGlow(0, 2.9, 0, 0xffcc70, 3.2));

    group.add(stand);
    addBoxCol(colliders, rx + 1.2, rz, 1.5, 8.8, 3.2, 'rickshaw_stand');
  }

  // 2. ROADSIDE MECHANIC & TYRE PUNCTURE SHOP (west Saddar edge)
  {
    const mx = -14.2;
    const mz = 2.5;
    const shop = new THREE.Group();
    shop.position.set(mx, 0.2, mz);

    // Corrugated shutter backplate (uses real photographic shutter texture once loaded!)
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.4, 7.2), shutterMat);
    back.position.set(-1.9, 1.7, 0);
    back.castShadow = true;
    shop.add(back);

    // Weathered sloped tin shade awning
    const shade = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.12, 7.6), rustRoofMat);
    shade.position.set(0.0, 3.25, 0);
    shade.rotation.z = -0.14;
    shade.castShadow = true;
    shop.add(shade);

    // Red pressurized air compressor tank
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 1.25, 12),
      new THREE.MeshStandardMaterial({ color: 0xa62a21, roughness: 0.45, metalness: 0.45 })
    );
    tank.rotation.x = Math.PI / 2;
    tank.position.set(-1.1, 0.45, -2.2);
    shop.add(tank);

    // Stacked rubber tires
    const tireGeo = new THREE.TorusGeometry(0.32, 0.12, 8, 14);
    for (let s = 0; s < 4; s++) {
      const t = new THREE.Mesh(tireGeo, tireMat);
      t.rotation.x = Math.PI / 2;
      t.position.set(-0.9, 0.14 + s * 0.23, 2.2);
      t.castShadow = true;
      shop.add(t);
    }
    const leaningTire = new THREE.Mesh(tireGeo, tireMat);
    leaningTire.rotation.y = Math.PI / 2;
    leaningTire.position.set(-0.35, 0.42, 1.2);
    shop.add(leaningTire);

    // Grease-stained concrete apron
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.06, 7.2),
      new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.85 })
    );
    pad.position.set(-0.1, 0.02, 0);
    shop.add(pad);

    // Overhead warm mechanic bulb
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), warmBulbMat);
    bulb.position.set(0.4, 2.95, 0);
    shop.add(bulb, makeGlow(0.4, 2.9, 0, 0xffd082, 2.8));

    group.add(shop);
    addBoxCol(colliders, mx - 0.8, mz, 2.6, 7.2, 3.2, 'mechanic_shop');
  }

  // 3. CHAI HOTEL & BUN KEBAB DHABA (near Ustad Rasheed NPC in Saddar)
  {
    const cx = 13.8;
    const cz = 11.8;
    const dhaba = new THREE.Group();
    dhaba.position.set(cx, 0.2, cz);

    // Stainless chai counter + simmering samovar kettle
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.05, 3.4),
      new THREE.MeshStandardMaterial({ color: 0xb7bdc2, roughness: 0.32, metalness: 0.78 })
    );
    counter.position.set(-0.3, 0.52, 0);
    counter.castShadow = true;
    const samovar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 0.78, 12),
      new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.24, metalness: 0.88 })
    );
    samovar.position.set(-0.3, 1.44, -0.7);
    const lpg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.62, 10),
      new THREE.MeshStandardMaterial({ color: 0x1e5c8f, roughness: 0.5 })
    );
    lpg.position.set(-0.3, 0.31, 2.1);

    // Low wooden stools / seating
    [
      [0.9, -0.9],
      [0.9, 0.0],
      [0.9, 0.9],
    ].forEach(([sx, sz]) => {
      const stool = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.42), woodMat);
      stool.position.set(sx, 0.22, sz);
      dhaba.add(stool);
    });

    // Hanging canopy & glowing dhaba bulbs
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.12, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x8a2c22, roughness: 0.82 })
    );
    awning.position.set(0.1, 2.85, 0);
    awning.castShadow = true;
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), warmBulbMat);
    b1.position.set(0.1, 2.65, -1.1);
    const b2 = b1.clone();
    b2.position.z = 1.1;
    dhaba.add(counter, samovar, lpg, awning, b1, b2, makeGlow(0.1, 2.55, 0, 0xffc668, 3.4));

    group.add(dhaba);
  }

  // 4. Street Drainage Grates & Asphalt Repair Patches along Saddar main road
  const grateMat = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.65, metalness: 0.72 });
  const patchMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d30,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (let z = -42; z <= 42; z += 14) {
    [-7.4, 7.4].forEach((x) => {
      const grate = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.3), grateMat);
      grate.rotation.x = -Math.PI / 2;
      grate.position.set(x, 0.045, z);
      group.add(grate);
    });
    if (z % 28 === 0) {
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.9), patchMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(z > 0 ? 3.2 : -3.4, 0.042, z + 5.5);
      group.add(patch);
    }
  }

  // 5. Dense Saddar Overhead Tangled Electricity Cables crisscrossing boulevard
  const cableMat = new THREE.LineBasicMaterial({ color: 0x16181c });
  for (let z = -34; z <= 34; z += 17) {
    for (let strand = 0; strand < 3; strand++) {
      const sag = 0.75 + strand * 0.32;
      const zOff = (strand - 1) * 0.45;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const x = THREE.MathUtils.lerp(-9.6, 9.6, t);
        const y = 7.4 - Math.sin(t * Math.PI) * sag;
        pts.push(new THREE.Vector3(x, y, z + zOff));
      }
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
    }
  }

  return { group, shutterMats, lampMats };
}
