/**
 * The shape in which the new theme spreads over the screen: a drop that grows
 * out of the theme button with a slow wave along its edge (DESIGN 8).
 */
export interface Point {
  x: number;
  y: number;
}

const STEPS = 24;
const POINTS = 72;

/** Radius of the wave at one angle, as a share of the drop's radius: 0.73 to 1.27. */
const wave = (angle: number, progress: number) =>
  1 + 0.17 * Math.sin(3 * angle + progress * 5) + 0.1 * Math.sin(2 * angle - progress * 4 + 1);

/** `clip-path` frames from nothing to a drop that covers the whole viewport. Every frame has the same number of points. */
export function blobFrames(origin: Point, viewport: { width: number; height: number }): string[] {
  const farthest = Math.hypot(
    Math.max(origin.x, viewport.width - origin.x),
    Math.max(origin.y, viewport.height - origin.y),
  );
  const full = farthest / 0.7;
  return Array.from({ length: STEPS + 1 }, (_, step) => {
    const progress = step / STEPS;
    const points = Array.from({ length: POINTS }, (_, index) => {
      const angle = (index / POINTS) * Math.PI * 2;
      const radius = full * progress * wave(angle, progress);
      return `${(origin.x + Math.cos(angle) * radius).toFixed(1)}px ${(origin.y + Math.sin(angle) * radius).toFixed(1)}px`;
    });
    return `polygon(${points.join(",")})`;
  });
}
