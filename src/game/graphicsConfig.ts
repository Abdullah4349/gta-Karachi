import { GraphicsQuality, GraphicsScalabilitySettings } from './types';

export const SCALABILITY_PRESETS: Record<GraphicsQuality, GraphicsScalabilitySettings> = {
  low: {
    shadows: 'off',
    viewDistance: 'near',
    antiAliasing: false,
    postProcessing: false,
    effects: 'low',
    resolutionScale: 0.65,
    targetFps: 30,
  },
  medium: {
    shadows: 'low',
    viewDistance: 'medium',
    antiAliasing: false,
    postProcessing: false,
    effects: 'medium',
    resolutionScale: 0.85,
    targetFps: 60,
  },
  high: {
    shadows: 'medium',
    viewDistance: 'far',
    antiAliasing: true,
    postProcessing: true,
    effects: 'high',
    resolutionScale: 1.0,
    targetFps: 60,
  },
  ultra: {
    shadows: 'high',
    viewDistance: 'ultra',
    antiAliasing: true,
    postProcessing: true,
    effects: 'high',
    resolutionScale: 1.0,
    targetFps: 0,
  },
};

export function getPresetScalability(quality: GraphicsQuality): GraphicsScalabilitySettings {
  return { ...SCALABILITY_PRESETS[quality] };
}

export function sanitizeScalabilitySettings(
  raw: unknown,
  fallbackQuality: GraphicsQuality
): GraphicsScalabilitySettings {
  const base = SCALABILITY_PRESETS[fallbackQuality];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...base };
  }
  const r = raw as Record<string, unknown>;
  const shadows =
    r.shadows === 'off' || r.shadows === 'low' || r.shadows === 'medium' || r.shadows === 'high'
      ? r.shadows
      : base.shadows;
  const viewDistance =
    r.viewDistance === 'near' || r.viewDistance === 'medium' || r.viewDistance === 'far' || r.viewDistance === 'ultra'
      ? r.viewDistance
      : base.viewDistance;
  const effects =
    r.effects === 'low' || r.effects === 'medium' || r.effects === 'high' ? r.effects : base.effects;
  const resolutionScale =
    r.resolutionScale === 0.65 || r.resolutionScale === 0.85 || r.resolutionScale === 1.0 || r.resolutionScale === 1.25
      ? r.resolutionScale
      : base.resolutionScale;
  const targetFps =
    r.targetFps === 30 || r.targetFps === 45 || r.targetFps === 60 || r.targetFps === 0
      ? r.targetFps
      : base.targetFps;

  return {
    shadows,
    viewDistance,
    antiAliasing: typeof r.antiAliasing === 'boolean' ? r.antiAliasing : base.antiAliasing,
    postProcessing: typeof r.postProcessing === 'boolean' ? r.postProcessing : base.postProcessing,
    effects,
    resolutionScale,
    targetFps,
  };
}
