import type { ReactNode } from "react";
import { useId } from "react";

const FINGERS = [
  { x: 9.5, y: 6, width: 5, height: 16 },
  { x: 15, y: 3, width: 5, height: 18 },
  { x: 20.5, y: 4, width: 5, height: 17 },
  { x: 26, y: 8, width: 4.5, height: 14 },
];

/** The thumb, the palm and the fingers, filled with `fill`. */
function HandShape({ fill, outline }: { fill: string; outline?: boolean }) {
  return (
    <>
      <ellipse cx={31.5} cy={27} rx={3.6} ry={7} fill={fill} transform="rotate(-35 31.5 27)" />
      {FINGERS.map((finger) => (
        <rect key={finger.x} {...finger} rx={finger.width / 2} fill={fill} />
      ))}
      <rect
        x={9}
        y={15}
        width={22}
        height={21}
        rx={8}
        fill={fill}
        className={outline ? "stroke-black/15 dark:stroke-white/20" : undefined}
        strokeWidth={outline ? 1 : undefined}
      />
    </>
  );
}

/**
 * Holds `children` (the avatar) and, while `raised`, a hand in the bot's colour raised from
 * its shoulder, waving now and then. The avatar stays mounted as the hand comes and goes.
 */
export function RaisedHand({
  raised,
  color,
  size,
  children,
}: {
  raised: boolean;
  color: string;
  size: number;
  children: ReactNode;
}) {
  return (
    <span
      className="rakazo-raised-hand-anchor relative inline-flex shrink-0"
      style={{ width: size, height: size }}
    >
      {children}
      {raised ? <Hand color={color} size={size} /> : null}
    </span>
  );
}

/**
 * The hand. Its box is twice the arm's height with the shoulder at its centre, so the wave
 * turns about the shoulder.
 */
function Hand({ color, size }: { color: string; size: number }) {
  const sheen = `rakazo-hand-sheen-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <span
      className="rakazo-raised-hand pointer-events-none absolute"
      data-testid="raised-hand"
      aria-hidden="true"
      style={{ left: -size * 0.06, top: -size * 0.24, width: size * 0.5, height: size * 1.25 }}
    >
      <svg className="rakazo-raised-hand-wave block size-full" viewBox="0 0 40 100">
        <defs>
          <radialGradient id={sheen} cx="35%" cy="25%" r="85%">
            <stop offset="0%" stopColor="white" stopOpacity={0.5} />
            <stop offset="45%" stopColor="white" stopOpacity={0.06} />
            <stop offset="100%" stopColor="black" stopOpacity={0.26} />
          </radialGradient>
        </defs>
        <line
          x1={20}
          y1={50}
          x2={20}
          y2={33}
          stroke={color}
          strokeWidth={9}
          strokeLinecap="round"
        />
        <HandShape fill={color} outline />
        <HandShape fill={`url(#${sheen})`} />
      </svg>
    </span>
  );
}
