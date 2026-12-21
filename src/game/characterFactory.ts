import * as THREE from 'three';

export type CharacterPose =
  | 'none'
  | 'punch1'
  | 'punch2'
  | 'kick'
  | 'block'
  | 'dodge'
  | 'ready'
  | 'aim'
  | 'shoot'
  | 'reload'
  | 'hit'
  | 'talk'
  | 'knockdown'
  | 'recover';

export interface CharacterHandle {
  group: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  setWeaponVisible: (visible: boolean) => void;
  setPose: (pose: CharacterPose, poseProgress?: number) => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  updateAnimation: (speed: number, dt: number, isGrounded: boolean, time: number) => void;
}

const SKIN_COLORS = [0xc6906a, 0xb87e58, 0xd4a17a, 0xa86f4d, 0x9c6544];
const SHOE_MAT = new THREE.MeshStandardMaterial({ color: 0x241e1a, roughness: 0.85, metalness: 0.06 });

export function createCharacter(
  opts: {
    shirtColor: string;
    pantsColor: string;
    skinIndex?: number;
    hasCap?: boolean;
    capColor?: string;
    hasWaistcoat?: boolean;
    hasDupatta?: boolean;
    hasBackpack?: boolean;
    hasApron?: boolean;
    isPolice?: boolean;
    scale?: number;
    shadowTex?: THREE.CanvasTexture;
  }
): CharacterHandle {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const scale = opts.scale ?? 1.0;
  body.scale.setScalar(scale);
  group.add(body);

  if (opts.shadowTex) {
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95 * scale, 0.95 * scale),
      new THREE.MeshBasicMaterial({ map: opts.shadowTex, transparent: true, depthWrite: false, opacity: 0.52 })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.028;
    group.add(sh);
  }

  const skinMat = new THREE.MeshStandardMaterial({
    color: SKIN_COLORS[(opts.skinIndex ?? 0) % SKIN_COLORS.length],
    roughness: 0.68,
    metalness: 0.03,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(opts.shirtColor),
    roughness: 0.84,
    metalness: 0.03,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(opts.pantsColor),
    roughness: 0.88,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 0.88 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x151210 });

  // Rounded anatomical torso (Shalwar Kameez kurta silhouette)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.34, 6, 12), shirtMat);
  torso.scale.set(1.12, 1.0, 0.7);
  torso.position.y = 1.15;
  torso.castShadow = true;
  body.add(torso);

  // Lower kurta hem flap
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.26, 10), shirtMat);
  hem.scale.set(1.02, 1.0, 0.68);
  hem.position.y = 0.86;
  body.add(hem);

  // Optional traditional Pakistani waistcoat (basket)
  if (opts.hasWaistcoat) {
    const vest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.23, 0.42, 10),
      new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.82 })
    );
    vest.scale.set(1.05, 1.0, 0.72);
    vest.position.y = 1.19;
    body.add(vest);
  }

  // Optional draped dupatta / shawl
  if (opts.hasDupatta) {
    const shawlMat = new THREE.MeshStandardMaterial({ color: opts.capColor ?? '#b91c1c', roughness: 0.85 });
    const shawl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.34), shawlMat);
    shawl.position.set(0, 1.4, 0.01);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.08), shawlMat);
    tail.position.set(0.18, 1.08, -0.15);
    body.add(shawl, tail);
  }

  // Optional delivery / student backpack
  if (opts.hasBackpack) {
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.42, 0.2),
      new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.78 })
    );
    pack.position.set(0, 1.2, -0.22);
    body.add(pack);
  }

  // Optional chaiwala / fruit vendor apron
  if (opts.hasApron) {
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.52, 0.06),
      new THREE.MeshStandardMaterial({ color: '#e6e0d4', roughness: 0.88 })
    );
    apron.position.set(0, 0.98, 0.18);
    body.add(apron);
  }

  // Optional Karachi Police reflective belt + badge
  if (opts.isPolice) {
    const belt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.07, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
    );
    belt.scale.set(1.06, 1, 0.72);
    belt.position.y = 0.96;
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xf5b31a, metalness: 0.8, roughness: 0.25 })
    );
    badge.position.set(-0.09, 1.28, 0.16);
    body.add(belt, badge);
  }

  // Neck + rounded head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 8), skinMat);
  neck.position.y = 1.48;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), skinMat);
  head.scale.set(0.95, 1.06, 0.96);
  head.position.y = 1.65;
  head.castShadow = true;
  body.add(neck, head);

  // Subtle eyes & hair/beard
  const eyeGeo = new THREE.SphereGeometry(0.018, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.052, 1.67, 0.132);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.052;
  body.add(eyeL, eyeR);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.162, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 1.67, -0.01);
  body.add(hair);

  if (opts.hasCap) {
    const capMat = new THREE.MeshStandardMaterial({ color: opts.capColor ?? '#1b4332', roughness: 0.75 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.16, 0.095, 12), capMat);
    cap.position.y = 1.77;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.028, 0.18), capMat);
    brim.position.set(0, 1.73, 0.14);
    body.add(cap, brim);
  }

  // Natural cylindrical arms pivoted at shoulders
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 1.38, 0);
  const laUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 4, 8), shirtMat);
  laUpper.position.y = -0.2;
  laUpper.castShadow = true;
  const laHand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), skinMat);
  laHand.position.y = -0.44;
  leftArm.add(laUpper, laHand);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 1.38, 0);
  rightArm.add(laUpper.clone(), laHand.clone());

  // Stylized compact handgun mounted in right hand (hidden when unarmed).
  // Rotated +90° around X so when rightArm raises -90° to aim (+Z forward), the barrel points straight ahead (+Z) instead of up!
  const pistolGroup = new THREE.Group();
  pistolGroup.position.set(0, -0.46, 0.015);
  pistolGroup.rotation.x = Math.PI / 2;
  pistolGroup.visible = false;
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, metalness: 0.72, roughness: 0.34 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.85, roughness: 0.25 });
  const gunGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.07), gunMat);
  gunGrip.position.set(0, -0.02, -0.015);
  gunGrip.rotation.x = 0.22;
  const gunSlide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.075, 0.26), gunMat);
  gunSlide.position.set(0, 0.065, 0.075);
  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.08, 8), barrelMat);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.065, 0.22);
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.065, 0.26);
  pistolGroup.add(gunGrip, gunSlide, gunBarrel, muzzleAnchor);
  rightArm.add(pistolGroup);
  body.add(rightArm);

  // Natural rounded legs pivoted at hips
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.11, 0.78, 0);
  const llMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.5, 4, 8), pantsMat);
  llMesh.position.y = -0.34;
  llMesh.castShadow = true;
  const lShoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.26), SHOE_MAT);
  lShoe.position.set(0, -0.73, 0.04);
  leftLeg.add(llMesh, lShoe);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.11, 0.78, 0);
  rightLeg.add(llMesh.clone(), lShoe.clone());
  body.add(rightLeg);

  let phase = (opts.skinIndex ?? 0) * 1.37;
  let activePose: CharacterPose = 'none';
  let activePoseProgress = 0;

  return {
    group,
    body,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    setWeaponVisible: (visible: boolean) => {
      pistolGroup.visible = visible;
    },
    setPose: (pose: CharacterPose, poseProgress = 0.5) => {
      activePose = pose;
      activePoseProgress = poseProgress;
    },
    getMuzzleWorldPos: (out: THREE.Vector3) => {
      group.updateMatrixWorld(true);
      return muzzleAnchor.getWorldPosition(out);
    },
    updateAnimation: (speed: number, dt: number, isGrounded: boolean, time: number) => {
      if (activePose === 'knockdown') {
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, -Math.PI * 0.47, 12, dt);
        body.position.y = THREE.MathUtils.damp(body.position.y, 0.24, 10, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.8, 10, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.45, 10, dt);
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0.15, 10, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, -0.1, 10, dt);
        return;
      }
      if (activePose === 'recover') {
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.18, 8, dt);
        body.position.y = THREE.MathUtils.damp(body.position.y, 0.08, 8, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.7, 10, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.7, 10, dt);
        return;
      }
      body.rotation.x = THREE.MathUtils.damp(body.rotation.x, activePose === 'hit' ? -0.32 : activePose === 'dodge' ? 0.25 : 0, 14, dt);

      if (activePose === 'punch1') {
        const thrust = Math.sin(activePoseProgress * Math.PI);
        rightArm.rotation.x = -1.55 * thrust - 0.35;
        rightArm.rotation.y = -0.25 * thrust;
        leftArm.rotation.x = -0.95;
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0.42 * thrust, 18, dt);
        return;
      }
      if (activePose === 'punch2') {
        const thrust = Math.sin(activePoseProgress * Math.PI);
        leftArm.rotation.x = -1.62 * thrust - 0.3;
        leftArm.rotation.y = 0.28 * thrust;
        rightArm.rotation.x = -0.95;
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, -0.45 * thrust, 18, dt);
        return;
      }
      if (activePose === 'kick') {
        const thrust = Math.sin(activePoseProgress * Math.PI);
        rightLeg.rotation.x = -1.48 * thrust;
        leftLeg.rotation.x = 0.18 * thrust;
        leftArm.rotation.x = -0.9;
        rightArm.rotation.x = 0.45 * thrust;
        body.rotation.x = -0.18 * thrust;
        return;
      }
      if (activePose === 'hit') {
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.8, 16, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.5, 16, dt);
        return;
      }

      body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 14, dt);
      rightArm.rotation.y = THREE.MathUtils.damp(rightArm.rotation.y, 0, 14, dt);
      leftArm.rotation.y = THREE.MathUtils.damp(leftArm.rotation.y, 0, 14, dt);

      if (!isGrounded) {
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0.45, 10, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, -0.35, 10, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.8, 10, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.6, 10, dt);
        return;
      }
      if (speed > 0.35) {
        const freq = 5.4 + speed * 0.92;
        phase += dt * freq;
        const swing = Math.min(0.85, 0.22 + speed * 0.085);
        leftLeg.rotation.x = Math.sin(phase) * swing;
        rightLeg.rotation.x = -Math.sin(phase) * swing;
        if (activePose === 'aim' || activePose === 'shoot') {
          rightArm.rotation.x = activePose === 'shoot' ? -1.78 : -Math.PI * 0.5;
          leftArm.rotation.x = activePose === 'shoot' ? -1.42 : -1.3;
          leftArm.rotation.y = 0.36;
        } else if (activePose === 'ready') {
          rightArm.rotation.x = -0.68;
          leftArm.rotation.x = -Math.sin(phase) * swing * 0.55;
        } else if (activePose === 'reload') {
          rightArm.rotation.x = -0.92;
          leftArm.rotation.x = -0.82 + Math.sin(time * 9.0) * 0.16;
        } else if (activePose === 'block') {
          leftArm.rotation.x = -1.45;
          rightArm.rotation.x = -1.45;
        } else {
          leftArm.rotation.x = -Math.sin(phase) * swing * 0.85;
          rightArm.rotation.x = Math.sin(phase) * swing * 0.85;
        }
        body.position.y = Math.abs(Math.cos(phase)) * Math.min(0.085, speed * 0.01);
      } else {
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0, 12, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, 0, 12, dt);
        if (activePose === 'aim' || activePose === 'shoot') {
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, activePose === 'shoot' ? -1.78 : -Math.PI * 0.5, 22, dt);
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, activePose === 'shoot' ? -1.42 : -1.32, 18, dt);
          leftArm.rotation.y = THREE.MathUtils.damp(leftArm.rotation.y, 0.36, 16, dt);
        } else if (activePose === 'ready') {
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.62, 12, dt);
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, Math.sin(time * 2 + phase) * 0.04, 8, dt);
        } else if (activePose === 'reload') {
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.92, 16, dt);
          leftArm.rotation.x = -0.82 + Math.sin(time * 9.0) * 0.16;
        } else if (activePose === 'block') {
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -1.55, 18, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -1.55, 18, dt);
        } else if (activePose === 'talk') {
          leftArm.rotation.x = -0.35 + Math.sin(time * 5.2 + phase) * 0.25;
          rightArm.rotation.x = -0.45 + Math.cos(time * 4.4 + phase) * 0.28;
        } else {
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, Math.sin(time * 2 + phase) * 0.04, 8, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -Math.sin(time * 2 + phase) * 0.04, 8, dt);
        }
        body.position.y = Math.sin(time * 2.1 + phase) * 0.015;
      }
    },
  };
}
