/**
 * Living Karachi city simulation curves:
 * - Morning rush (07:30 - 10:00)
 * - Midday commercial buzz (10:00 - 16:30)
 * - Evening peak congestion (16:30 - 21:00)
 * - Late-night Burns Road & chai dhaba nightlife (21:00 - 01:30)
 */

export type DriverPersonality = 'cautious' | 'normal' | 'karachi_fast';

export interface CityLifeState {
  rushLabel: string;
  trafficDensityFactor: number; // 0.35 .. 1.0
  pedestrianDensityFactor: number; // 0.25 .. 1.0
  shopsOpenRatio: number; // 0.15 .. 1.0
  chaiDhabasOpen: boolean;
  nightlifeActive: boolean;
}

export function evaluateCityLife(timeOfDay: number, isRaining: boolean): CityLifeState {
  const h = ((timeOfDay % 24) + 24) % 24;
  const rainPenalty = isRaining ? 0.78 : 1.0;

  let rushLabel = 'Quiet Dawn';
  let trafficDensityFactor = 0.42;
  let pedestrianDensityFactor = 0.32;
  let shopsOpenRatio = 0.22;
  let chaiDhabasOpen = true;
  let nightlifeActive = false;

  if (h >= 7.0 && h < 10.5) {
    rushLabel = 'Morning Rush';
    trafficDensityFactor = 0.94;
    pedestrianDensityFactor = 0.85;
    shopsOpenRatio = 0.68;
  } else if (h >= 10.5 && h < 16.5) {
    rushLabel = 'Busy Afternoon';
    trafficDensityFactor = 0.82;
    pedestrianDensityFactor = 0.76;
    shopsOpenRatio = 0.98;
  } else if (h >= 16.5 && h < 21.0) {
    rushLabel = 'Evening Congestion';
    trafficDensityFactor = 1.0;
    pedestrianDensityFactor = 0.96;
    shopsOpenRatio = 0.95;
    nightlifeActive = true;
  } else if (h >= 21.0 || h < 1.5) {
    rushLabel = 'Night Markets & Chai';
    trafficDensityFactor = 0.64;
    pedestrianDensityFactor = 0.74;
    shopsOpenRatio = 0.56;
    nightlifeActive = true;
  } else {
    rushLabel = 'Late Night';
    trafficDensityFactor = 0.34;
    pedestrianDensityFactor = 0.24;
    shopsOpenRatio = 0.16;
    chaiDhabasOpen = false;
  }

  return {
    rushLabel,
    trafficDensityFactor: trafficDensityFactor * rainPenalty,
    pedestrianDensityFactor: pedestrianDensityFactor * (isRaining ? 0.62 : 1.0),
    shopsOpenRatio,
    chaiDhabasOpen,
    nightlifeActive,
  };
}

export function getDriverSpeedMult(personality: DriverPersonality): number {
  switch (personality) {
    case 'cautious':
      return 0.8;
    case 'karachi_fast':
      return 1.24;
    default:
      return 1.0;
  }
}
