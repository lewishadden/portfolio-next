import {
  AdditiveBlending,
  BackSide,
  Color,
  FrontSide,
  NormalBlending,
  ShaderMaterial,
} from 'three';

import type { WorldTheme } from './utils';

/* ------------------------------------------------------------------
   Theme switching — additive glows disappear on a light canvas,
   so light mode swaps to normal blending.
   ------------------------------------------------------------------ */
export function applyGlowTheme(material: ShaderMaterial, theme: WorldTheme) {
  if (material.uniforms.uLight) material.uniforms.uLight.value = theme === 'light' ? 1 : 0;
  if (!material.userData.glow) return;
  const blending = theme === 'light' ? NormalBlending : AdditiveBlending;
  if (material.blending !== blending) {
    material.blending = blending;
    material.needsUpdate = true;
  }
}

/**
 * Hands a station's glows its power (power.tsx): every material with a
 * `uCharge` shares the station's charge uniform, so it dims to standby and
 * surges as the station powers on
 */
export function chargeWith(material: ShaderMaterial, charge: { value: number }) {
  if (material.uniforms.uCharge) material.uniforms.uCharge = charge;
}

/** Marks a material as an additive glow so applyGlowTheme swaps its blending */
export function asGlow<T extends ShaderMaterial>(material: T) {
  material.userData.glow = true;
  return material;
}

/* ------------------------------------------------------------------
   Fresnel rim — atmospheres, holographic shells
   ------------------------------------------------------------------ */
export function createFresnelMaterial({
  color,
  power = 2.6,
  intensity = 1.6,
  backSide = false,
}: {
  color: string;
  power?: number;
  intensity?: number;
  backSide?: boolean;
}) {
  return asGlow(
    new ShaderMaterial({
      uniforms: {
        uColor: { value: new Color(color) },
        uPower: { value: power },
        uIntensity: { value: intensity },
        uLight: { value: 0 },
        uBackSide: { value: backSide ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
      fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      uniform vec3 uColor;
      uniform float uPower, uIntensity, uLight;
      uniform float uBackSide;
      void main() {
        float facing = dot(normalize(vNormal), normalize(vView));
        // Front shells glow at the rim; back shells (halos) glow near the body and fade outward.
        // Both bases are clamped: where the surface faces the camera head-on, rounding can push
        // |facing| just past 1, and pow() of a negative base is NaN, which bloom smears into a
        // black flash across the whole canvas
        float f = uBackSide > 0.5
          ? pow(clamp(-facing, 0.0, 1.0), uPower)
          : pow(clamp(1.0 - abs(facing), 0.0, 1.0), uPower);
        gl_FragColor = vec4(uColor * mix(uIntensity, 1.0, uLight), f * mix(1.0, 0.7, uLight));
      }
    `,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: backSide ? BackSide : FrontSide,
      toneMapped: false,
    })
  );
}
