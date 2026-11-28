import type { Geofence } from '@fleetpulse/shared';

const EARTH_RADIUS_M = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Great-circle distance in meters using the Haversine formula. */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/** Compass bearing in degrees [0, 360) from point 1 to point 2. */
export function computeBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Ray-casting point-in-polygon check for [lat, lng] polygons. */
export function isPointInPolygon(
  lat: number,
  lng: number,
  polygon: [number, number][],
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [yi, xi] = polygon[i];
    const [yj, xj] = polygon[j];
    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Evaluates whether a coordinate lies inside an enabled polygon or circle geofence. */
export function isPointInGeofence(
  lat: number,
  lng: number,
  geofence: Geofence,
): boolean {
  if (!geofence.enabled) return false;
  if (geofence.shape === 'polygon' && geofence.polygon) {
    return isPointInPolygon(lat, lng, geofence.polygon);
  }
  if (
    geofence.shape === 'circle' &&
    geofence.center &&
    typeof geofence.radiusMeters === 'number'
  ) {
    const dist = haversineMeters(
      lat,
      lng,
      geofence.center[0],
      geofence.center[1],
    );
    return dist <= geofence.radiusMeters;
  }
  return false;
}
