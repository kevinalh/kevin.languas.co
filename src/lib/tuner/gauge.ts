/** Geometry of the needle gauge, shared by the page markup and the script. */

/** Cents shown at either end of the scale. */
export const RANGE = 50;
/** Needle angle from vertical at either end, in degrees. */
const MAX_ANGLE = 60;

export function centsToAngle(cents: number): number {
  return (Math.max(-RANGE, Math.min(RANGE, cents)) / RANGE) * MAX_ANGLE;
}

const cx = 120;
const cy = 120;

export const GAUGE = {
  cx,
  cy,
  radius: 100,
  /** Point at `cents` on a circle of radius `r` around the pivot. */
  point(cents: number, r: number): [number, number] {
    const theta = (centsToAngle(cents) * Math.PI) / 180;
    const round = (n: number) => Math.round(n * 100) / 100;
    return [round(cx + r * Math.sin(theta)), round(cy - r * Math.cos(theta))];
  },
};
