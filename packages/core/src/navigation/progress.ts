import type { LatLng } from "@pinpoint/core/geo/distance";
import type { Route, RouteStep, TravelMode } from "@pinpoint/core/routing/types";

/**
 * Turn-by-turn progress along a route: where you are on the line, which maneuver is next, how far
 * and how long is left. Pure functions so they can be tested without a map or GPS.
 */

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

export type PreparedRoute = {
  route: Route;
  /** Distance from the start to each coordinate, metres. */
  cumulative: number[];
  /** Geometric length of the line, metres. */
  lengthM: number;
  /** Distance along the line where each step's maneuver happens. */
  stepStarts: number[];
  /** Distance along the line where each leg ends (stops, then the destination). */
  legEnds: number[];
};

/** Local flat projection around a reference latitude; accurate to well under 1% over a few km. */
function project(p: LatLng, refLat: number): [number, number] {
  return [toRad(p.lng) * EARTH_RADIUS_M * Math.cos(toRad(refLat)), toRad(p.lat) * EARTH_RADIUS_M];
}

function segmentLength(a: [number, number], b: [number, number]): number {
  const refLat = (a[1] + b[1]) / 2;
  const [ax, ay] = project({ lng: a[0], lat: a[1] }, refLat);
  const [bx, by] = project({ lng: b[0], lat: b[1] }, refLat);
  return Math.hypot(bx - ax, by - ay);
}

/** Scales a list of piece lengths so they add up to `total`, returning where each piece starts. */
function startsScaled(lengths: number[], total: number): number[] {
  const sum = lengths.reduce((s, d) => s + d, 0);
  const scale = sum > 0 ? total / sum : 0;
  const starts: number[] = [];
  let acc = 0;
  for (const d of lengths) {
    starts.push(acc);
    acc += d * scale;
  }
  return starts;
}

export function prepareRoute(route: Route): PreparedRoute {
  const cumulative = [0];
  for (let i = 1; i < route.coordinates.length; i++) {
    cumulative.push(cumulative[i - 1] + segmentLength(route.coordinates[i - 1], route.coordinates[i]));
  }
  const lengthM = cumulative[cumulative.length - 1];
  // Step and leg distances come from the router and add up to (about) the line's length; scale them
  // onto the line so "distance to the next turn" agrees with where you are on it.
  const stepStarts = startsScaled(
    route.steps.map((s) => s.distanceM),
    lengthM,
  );
  const legStarts = startsScaled(
    route.legs.map((l) => l.distanceM),
    lengthM,
  );
  const legEnds = legStarts.map((_, i) => legStarts[i + 1] ?? lengthM);
  return { route, cumulative, lengthM, stepStarts, legEnds };
}

export type Snap = {
  /** Closest point on the line. */
  point: LatLng;
  /** Distance from the start of the line to `point`, metres. */
  alongM: number;
  /** How far the position is from the line, metres. */
  offsetM: number;
  /** Direction of travel of the line at `point` (degrees clockwise from north). */
  bearing: number;
  segment: number;
};

/**
 * Snaps a position onto the route. `hintAlongM` (where you were last time) keeps the snap from
 * jumping to a part of the route you've already passed or haven't reached yet where it loops back
 * near itself: candidates far behind the hint are penalised.
 */
export function snapToRoute(prepared: PreparedRoute, position: LatLng, hintAlongM?: number): Snap {
  const { coordinates } = prepared.route;
  let best: (Snap & { score: number }) | null = null;

  for (let i = 0; i < coordinates.length - 1; i++) {
    const a = coordinates[i];
    const b = coordinates[i + 1];
    const refLat = position.lat;
    const [ax, ay] = project({ lng: a[0], lat: a[1] }, refLat);
    const [bx, by] = project({ lng: b[0], lat: b[1] }, refLat);
    const [px, py] = project(position, refLat);
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const sx = ax + t * dx;
    const sy = ay + t * dy;
    const offsetM = Math.hypot(px - sx, py - sy);
    const segLen = prepared.cumulative[i + 1] - prepared.cumulative[i];
    const alongM = prepared.cumulative[i] + t * segLen;
    const behind = hintAlongM === undefined ? 0 : Math.max(0, hintAlongM - alongM - 30);
    const score = offsetM + behind * 0.5;
    if (!best || score < best.score) {
      best = {
        score,
        point: { lng: a[0] + t * (b[0] - a[0]), lat: a[1] + t * (b[1] - a[1]) },
        alongM,
        offsetM,
        bearing: bearingBetween({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] }),
        segment: i,
      };
    }
  }

  const { score: _score, ...snap } = best!;
  void _score;
  return snap;
}

/** Initial bearing from a to b, degrees clockwise from north. */
export function bearingBetween(a: LatLng, b: LatLng): number {
  const φ1 = toRad(a.lat);
  const φ2 = toRad(b.lat);
  const Δλ = toRad(b.lng - a.lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** The part of the line from `alongM` to the end, starting exactly at the snapped point. */
export function remainingLine(prepared: PreparedRoute, snap: Snap): [number, number][] {
  return [[snap.point.lng, snap.point.lat], ...prepared.route.coordinates.slice(snap.segment + 1)];
}

/** The part of the line already travelled. */
export function travelledLine(prepared: PreparedRoute, snap: Snap): [number, number][] {
  return [...prepared.route.coordinates.slice(0, snap.segment + 1), [snap.point.lng, snap.point.lat]];
}

export type Progress = {
  /** The maneuver to show in the banner (the next turn, or "Head north" right at the start). */
  stepIndex: number;
  step: RouteStep;
  /** Metres until that maneuver. */
  distanceToStepM: number;
  /** The maneuver after it, when it comes soon enough to mention ("Then turn left"). */
  thenStep: RouteStep | null;
  remainingM: number;
  remainingS: number;
  /** Index of the leg you're on (0 = towards the first stop, or the destination with no stops). */
  legIndex: number;
  arrived: boolean;
};

/** Within this distance of the end (metres) you've arrived. */
export const ARRIVE_RADIUS_M = 25;
/** "Then …" is shown when the following maneuver comes within this distance of the next one. */
const THEN_WITHIN_M = 150;

export function progressAt(prepared: PreparedRoute, alongM: number): Progress {
  const { route, stepStarts, lengthM, legEnds } = prepared;
  const steps = route.steps;
  const remainingM = Math.max(0, lengthM - alongM);

  // The step you're on is the last one whose maneuver you've passed.
  let current = 0;
  for (let i = 0; i < stepStarts.length; i++) {
    if (stepStarts[i] <= alongM + 1) current = i;
  }

  // Right after setting off, keep showing "Head …" briefly; after that, the next maneuver.
  const atStart = current === 0 && alongM < 20 && steps[0]?.maneuver === "depart";
  const next = atStart ? 0 : Math.min(current + 1, steps.length - 1);
  const step = steps[next];
  const distanceToStepM = Math.max(0, (atStart ? 0 : stepStarts[next] ?? lengthM) - alongM);
  const after = steps[next + 1];
  const thenStep =
    after && stepStarts[next + 1] - stepStarts[next] <= THEN_WITHIN_M && !atStart ? after : null;

  // Time left: what's left of the current step plus every step after it.
  let remainingS = 0;
  for (let i = current; i < steps.length; i++) {
    const startM = stepStarts[i];
    const endM = stepStarts[i + 1] ?? lengthM;
    const spanM = endM - startM;
    if (i === current && spanM > 0) {
      remainingS += steps[i].durationS * Math.max(0, Math.min(1, (endM - alongM) / spanM));
    } else {
      remainingS += steps[i].durationS;
    }
  }

  let legIndex = legEnds.findIndex((end) => alongM < end - ARRIVE_RADIUS_M);
  if (legIndex === -1) legIndex = legEnds.length - 1;

  return {
    stepIndex: next,
    step,
    distanceToStepM,
    thenStep,
    remainingM,
    remainingS,
    legIndex,
    arrived: remainingM <= ARRIVE_RADIUS_M,
  };
}

/** How far off the line counts as "off route", given the fix's accuracy. */
export function offRouteThreshold(accuracyM: number | null, mode: TravelMode): number {
  const base = mode === "walk" ? 30 : 45;
  return Math.max(base, Math.min(120, (accuracyM ?? 0) * 1.5));
}

/**
 * Distances (metres before a maneuver) at which voice guidance speaks, longest first. The last one
 * is the "now" prompt.
 */
export function announceDistances(mode: TravelMode): number[] {
  switch (mode) {
    case "car":
      return [1000, 300, 40];
    case "bike":
      return [300, 100, 20];
    case "walk":
      return [150, 40, 12];
  }
}

/** Short spoken form of a step, e.g. "In 300 metres, turn right onto Main Street". */
export function spokenInstruction(step: RouteStep, distanceM: number, isNow: boolean): string {
  const text = step.instruction.replace(/^Arrive at your destination/, "You'll arrive at your destination");
  if (isNow || step.maneuver === "depart") return step.instruction;
  return `In ${spokenDistance(distanceM)}, ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

function spokenDistance(m: number): string {
  if (m >= 950) {
    const km = Math.round(m / 100) / 10;
    return `${km === 1 ? "1" : km} kilometre${km === 1 ? "" : "s"}`;
  }
  const rounded = m >= 100 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10);
  return `${rounded} metres`;
}

/** Distance in the banner: "250 m", "1.2 km", rounded the way drivers read it. */
export function formatStepDistance(m: number): string {
  if (m < 10) return "Now";
  if (m < 100) return `${Math.round(m / 5) * 5} m`;
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}
