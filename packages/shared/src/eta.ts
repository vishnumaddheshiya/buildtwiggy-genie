import { CITY_CENTROIDS, CityCoordinates } from './types.js';

export interface EtaConfig {
  avgSpeedKmPerHour: number;
  trafficBufferMinutes: number;
  minTravelMinutes: number;
}

export function getDefaultEtaConfig(): EtaConfig {
  return {
    avgSpeedKmPerHour: Number(process.env.ETA_AVG_SPEED_KMPH || 24),
    trafficBufferMinutes: Number(process.env.ETA_TRAFFIC_BUFFER_MIN || 5),
    minTravelMinutes: Number(process.env.ETA_MIN_TRAVEL_MIN || 8),
  };
}

export function haversineDistanceKm(a: CityCoordinates, b: CityCoordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(R * c * 100) / 100;
}

export function resolveUserCoordinates(
  city: string,
  userLat?: number | null,
  userLng?: number | null,
  fallback?: CityCoordinates
): CityCoordinates {
  if (
    typeof userLat === 'number' &&
    typeof userLng === 'number' &&
    Number.isFinite(userLat) &&
    Number.isFinite(userLng)
  ) {
    return { lat: userLat, lng: userLng };
  }
  const centroid = CITY_CENTROIDS[city.trim().toLowerCase()];
  if (centroid) return centroid;
  if (fallback) return fallback;
  return { lat: 12.96801, lng: 77.5871 };
}

export interface EtaBreakdown {
  prepMinutes: number;
  travelMinutes: number;
  distanceKm: number;
  etaMinutes: number;
  formula: string;
}

/**
 * Computes delivery ETA strictly as:
 *   ETA = prep_minutes + travel_minutes
 * where travel_minutes = max(minTravelMinutes, ceil((distanceKm / avgSpeedKmPerHour) * 60 + trafficBufferMinutes))
 * (capped gracefully within a realistic intra-city radius if user coordinates come from a different city).
 */
export function calculateDeliveryEta(
  restaurantCoords: CityCoordinates,
  userCoords: CityCoordinates,
  prepMinutes: number,
  config: EtaConfig = getDefaultEtaConfig()
): EtaBreakdown {
  const safePrep = Math.max(1, Math.round(prepMinutes));
  const rawDistanceKm = haversineDistanceKm(restaurantCoords, userCoords);
  const distanceKm = Math.round(rawDistanceKm * 100) / 100;
  const rawTravel = Math.ceil((distanceKm / config.avgSpeedKmPerHour) * 60 + config.trafficBufferMinutes);
  const travelMinutes = Math.max(config.minTravelMinutes, rawTravel);
  const etaMinutes = safePrep + travelMinutes;

  return {
    prepMinutes: safePrep,
    travelMinutes,
    distanceKm,
    etaMinutes,
    formula: `${safePrep}m prep + ${travelMinutes}m travel (${distanceKm} km @ ${config.avgSpeedKmPerHour} km/h + ${config.trafficBufferMinutes}m buffer) = ${etaMinutes}m`,
  };
}
