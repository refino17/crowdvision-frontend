import { ACESFilmicToneMapping, NeutralToneMapping } from 'three';

export function wantsCinematicDaylight(comparison) {
  return comparison == null || comparison === '1';
}

export const LEGACY_RENDERER = Object.freeze({
  antialias: false, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1,
});

export const DAYLIGHT_RENDERER = Object.freeze({
  antialias: false, toneMapping: NeutralToneMapping, toneMappingExposure: 1,
});

export const DAYLIGHT = Object.freeze({
  sunPosition: Object.freeze([-24, 42, 29]),
  sunColor: '#fff4e5',
  sunIntensity: 2.6,
  skyLight: '#e1efff',
  groundLight: '#b6ada0',
  hemisphereIntensity: 1.32,
  horizon: '#dde9ee',
  zenith: '#75a9d4',
  nadir: '#c8d6d9',
  fogNear: 68,
  fogFar: 155,
  shadowExtent: 39,
  shadowNear: 1,
  shadowFar: 112,
  shadowBias: -0.00012,
  shadowNormalBias: 0.024,
});

export const daylightShadowRadius = Object.freeze({ low: 1, standard: 1.2, high: 1.65, ultra: 2.25 });
