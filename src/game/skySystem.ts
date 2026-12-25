import * as THREE from 'three';

export interface SkySystem {
  mesh: THREE.Mesh;
  update: (
    time: number,
    sunDir: THREE.Vector3,
    dayFactor: number,
    goldenFactor: number,
    nightFactor: number,
    rainFactor: number,
    hazeFactor: number
  ) => void;
  dispose: () => void;
}

export function createKarachiSky(): SkySystem {
  const geo = new THREE.SphereGeometry(460, 32, 20);
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.35, -0.8).normalize() },
    uZenithColor: { value: new THREE.Color(0x2a5a8c) },
    uHorizonColor: { value: new THREE.Color(0xd9b38c) },
    uSunGlowColor: { value: new THREE.Color(0xffd28a) },
    uCloudCover: { value: 0.35 },
    uCloudDarkness: { value: 0.0 },
    uNightFactor: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunGlowColor;
      uniform float uCloudCover;
      uniform float uCloudDarkness;
      uniform float uNightFactor;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, 0.0, 1.0);

        // Smooth atmospheric Rayleigh gradient
        float grad = pow(elev, 0.58);
        vec3 sky = mix(uHorizonColor, uZenithColor, grad);

        // Subtle warm coastal horizon band
        float band = exp(-elev * 9.0);
        sky = mix(sky, uSunGlowColor * 0.85, band * 0.28 * (1.0 - uNightFactor * 0.8));

        // Hard crisp Karachi sun disc & dusty Mie scattering halo
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        float mie = pow(sunAmt, 10.0) * 0.34 + pow(sunAmt, 72.0) * 0.52;
        float disc = smoothstep(0.9990, 0.9995, sunAmt) * 1.9;
        sky += uSunGlowColor * (mie + disc) * (1.0 - uNightFactor * 0.95) * (1.0 - uCloudDarkness * 0.65);

        // Subtle night stars & moon disc
        if (uNightFactor > 0.1) {
          vec2 starUv = floor(dir.xz / (elev + 0.15) * 120.0);
          float star = step(0.9965, hash(starUv)) * smoothstep(0.08, 0.45, elev);
          float twinkle = 0.7 + 0.3 * sin(uTime * 2.2 + starUv.x * 7.1 + starUv.y * 3.7);
          sky += vec3(0.85, 0.91, 1.0) * star * twinkle * uNightFactor * 0.85 * (1.0 - uCloudDarkness);

          vec3 moonDir = normalize(vec3(-uSunDir.x, max(0.28, -uSunDir.y * 0.8 + 0.32), -uSunDir.z));
          float mDot = max(dot(dir, moonDir), 0.0);
          float moonDisc = smoothstep(0.9982, 0.999, mDot);
          float moonHalo = pow(mDot, 24.0) * 0.22;
          sky += vec3(0.76, 0.84, 0.98) * (moonDisc + moonHalo) * uNightFactor;
        }

        // Drifting Karachi coastal cumulus / monsoon clouds
        if (dir.y > 0.02) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.65 + vec2(uTime * 0.012, uTime * 0.005);
          float c = fbm(cloudUv);
          float threshold = mix(0.56, 0.32, uCloudCover);
          float mask = smoothstep(threshold, threshold + 0.28, c) * smoothstep(0.02, 0.22, dir.y);
          vec3 cloudLight = mix(vec3(0.96, 0.94, 0.90), uSunGlowColor, 0.28 * (1.0 - uNightFactor));
          vec3 cloudShadow = mix(vec3(0.58, 0.62, 0.68), vec3(0.18, 0.22, 0.28), max(uCloudDarkness, uNightFactor * 0.85));
          vec3 cloudCol = mix(cloudLight, cloudShadow, smoothstep(0.45, 0.82, c) * 0.65 + uCloudDarkness * 0.45);
          sky = mix(sky, cloudCol, mask * (0.45 + uCloudCover * 0.42) * (1.0 - uNightFactor * 0.45));
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  const _zenith = new THREE.Color();
  const _horizon = new THREE.Color();
  const _glow = new THREE.Color();

  return {
    mesh,
    update: (time, sunDir, dayFactor, goldenFactor, nightFactor, rainFactor, hazeFactor) => {
      uniforms.uTime.value = time;
      uniforms.uSunDir.value.copy(sunDir).normalize();

      // Grounded 2004 Karachi atmosphere: slightly hazy blue zenith (never cyan), dusty warm horizon, deep blue night (never purple)
      _zenith
        .setHex(0x091423)
        .lerp(new THREE.Color(0x3f6e96), dayFactor)
        .lerp(new THREE.Color(0x526170), rainFactor * 0.68)
        .lerp(new THREE.Color(0x7c8a96), hazeFactor * 0.38);

      _horizon
        .setHex(0x132032)
        .lerp(new THREE.Color(0xd2c4ae), dayFactor)
        .lerp(new THREE.Color(0xd89658), Math.min(1, goldenFactor) * 0.76 * (1 - rainFactor * 0.75))
        .lerp(new THREE.Color(0xc2b298), hazeFactor * 0.46)
        .lerp(new THREE.Color(0x4a5764), rainFactor * 0.72);

      _glow
        .setHex(0x6684ad)
        .lerp(new THREE.Color(0xfff0cc), dayFactor)
        .lerp(new THREE.Color(0xf09c50), Math.min(1, goldenFactor) * 0.8);

      uniforms.uZenithColor.value.copy(_zenith);
      uniforms.uHorizonColor.value.copy(_horizon);
      uniforms.uSunGlowColor.value.copy(_glow);
      uniforms.uCloudCover.value = THREE.MathUtils.clamp(0.24 + rainFactor * 0.66 + hazeFactor * 0.14, 0.18, 0.92);
      uniforms.uCloudDarkness.value = rainFactor * 0.85;
      uniforms.uNightFactor.value = nightFactor;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
