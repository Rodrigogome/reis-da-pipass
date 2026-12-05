import * as THREE from 'three';

export const SUN_SKY_CONSTANTS = {
  horizonHex: 0xc2d8ea,
  midHex: 0x5c96d4,
  zenithHex: 0x225eb3,
  fogDensity: 0.00043,
};

/**
 * Procedural sunlit afternoon Brazilian sky dome with Rayleigh horizon scattering and natural cumulus/cirrus clouds.
 * When `applyInlineOutput` is false (when EffectComposer + OutputPass handles ACESFilmic & sRGB),
 * the sky outputs linear HDR color so tone-mapping and gamma are never applied twice.
 */
export function createSunnyBlueSkyDome(
  sunDirection: THREE.Vector3,
  applyInlineOutput = true,
): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  dispose: () => void;
} {
  const geo = new THREE.SphereGeometry(2350, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uZenithColor: { value: new THREE.Color(SUN_SKY_CONSTANTS.zenithHex) },
      uMidColor: { value: new THREE.Color(SUN_SKY_CONSTANTS.midHex) },
      uHorizonColor: { value: new THREE.Color(SUN_SKY_CONSTANTS.horizonHex) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm4(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise2D(p);
          p = rot * p * 2.04 + vec2(13.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Natural sunlit afternoon sky gradient: hazy horizon -> atmospheric blue -> deep cobalt zenith
        float midMix = smoothstep(0.0, 0.30, h);
        float zenMix = smoothstep(0.20, 0.84, h);
        vec3 skyCol = mix(uHorizonColor, uMidColor, midMix);
        skyCol = mix(skyCol, uZenithColor, zenMix);

        // Warm Mie atmospheric scatter around sun & crisp solar disc
        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float scatter = pow(sunCos, 5.0) * (1.0 - smoothstep(0.0, 0.48, h)) * 0.16;
        float halo = pow(sunCos, 16.0) * 0.20 + pow(sunCos, 200.0) * 0.55;
        float disc = smoothstep(0.99935, 0.99975, sunCos) * 1.45;
        skyCol += vec3(1.0, 0.93, 0.82) * (halo + scatter) + vec3(1.0, 0.98, 0.92) * disc;

        // Dual-layer sunlit cumulus & wispy high clouds
        if (dir.y > 0.025) {
          vec2 uv = dir.xz / (dir.y + 0.16);
          vec2 drift = vec2(uTime * 0.0032, uTime * 0.0016);

          float warp = fbm4(uv * 0.58 + drift * 0.65);
          float raw = fbm4(uv * 1.08 + vec2(warp * 0.55, -warp * 0.42) + drift);
          float detail = fbm4(uv * 2.95 - drift * 1.15);
          float wispy = raw * 0.74 + detail * 0.26;

          float horizonFade = smoothstep(0.025, 0.18, dir.y);
          float cloudMask = smoothstep(0.60, 0.80, wispy) * horizonFade;
          float wispEdge = smoothstep(0.54, 0.69, wispy) * 0.25 * horizonFade;
          float totalCloud = clamp(cloudMask + wispEdge * (1.0 - cloudMask), 0.0, 0.92);

          // Self-shadowing light from sun angle + silver-lined cloud tops
          float shade = clamp(0.68 + 0.30 * detail + sunCos * 0.14, 0.66, 1.04);
          vec3 cloudShadow = vec3(0.76, 0.84, 0.94);
          vec3 cloudBright = vec3(1.01, 0.99, 0.95);
          vec3 cloudCol = mix(cloudShadow, cloudBright, clamp(shade, 0.0, 1.0));
          skyCol = mix(skyCol, cloudCol, totalCloud);
        }

        gl_FragColor = vec4(skyCol, 1.0);
        ${applyInlineOutput ? '#include <tonemapping_fragment>\n#include <colorspace_fragment>' : ''}
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    mesh,
    material: mat,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
