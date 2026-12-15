import type { ReactNode } from "react";
import { useEffect, useId } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, Ellipse, Line, RadialGradient, Rect, Stop } from "react-native-svg";
import { useAvatarOnScreen } from "../../lib/bots/avatar-life";
import { useResolvedAppearance } from "../../lib/native/native";

const FINGERS = [
  { x: 9.5, y: 6, width: 5, height: 16 },
  { x: 15, y: 3, width: 5, height: 18 },
  { x: 20.5, y: 4, width: 5, height: 17 },
  { x: 26, y: 8, width: 4.5, height: 14 },
];
const RISE_MS = 320;
const WAVE_MS = 3400;
/** The wave's turns (degrees), each over 8% of the loop; it then holds still for the rest. */
const WAVE_TURNS = [-14, 12, -10, 8, 0];

/** The thumb, the palm and the fingers, filled with `fill`. */
function HandShape({ fill, outline }: { fill: string; outline?: string }) {
  return (
    <>
      <Ellipse cx={31.5} cy={27} rx={3.6} ry={7} fill={fill} transform="rotate(-35 31.5 27)" />
      {FINGERS.map((finger) => (
        <Rect key={finger.x} {...finger} rx={finger.width / 2} fill={fill} />
      ))}
      <Rect
        x={9}
        y={15}
        width={22}
        height={21}
        rx={8}
        fill={fill}
        stroke={outline}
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
    <View style={{ width: size, height: size }}>
      {children}
      {raised ? <Hand color={color} size={size} /> : null}
    </View>
  );
}

/**
 * The hand. Its box is twice the arm's height with the shoulder at its centre, so the wave
 * turns about the shoulder.
 */
function Hand({ color, size }: { color: string; size: number }) {
  const sheen = `hand-sheen-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const dark = useResolvedAppearance() === "dark";
  const reducedMotion = useReducedMotion();
  const onScreen = useAvatarOnScreen();
  const rise = useSharedValue(reducedMotion ? 1 : 0);
  const wave = useSharedValue(0);
  useEffect(() => {
    rise.value = reducedMotion
      ? 1
      : withTiming(1, { duration: RISE_MS, easing: Easing.bezier(0, 0, 0.58, 1) });
  }, [reducedMotion, rise]);
  useEffect(() => {
    if (reducedMotion || !onScreen) return;
    const turn = WAVE_MS * 0.08;
    const easing = Easing.bezier(0.42, 0, 0.58, 1);
    wave.value = withDelay(
      RISE_MS,
      withRepeat(
        withSequence(
          ...WAVE_TURNS.map((angle) => withTiming(angle, { duration: turn, easing })),
          withTiming(0, { duration: WAVE_MS - turn * WAVE_TURNS.length }),
        ),
        -1,
      ),
    );
    return () => {
      cancelAnimation(wave);
      wave.value = 0;
    };
  }, [reducedMotion, onScreen, wave]);
  const height = size * 1.25;
  const style = useAnimatedStyle(() => ({
    opacity: rise.value,
    transform: [
      { translateY: 0.6 * height * (1 - rise.value) },
      { rotate: `${-12 + wave.value}deg` },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          position: "absolute",
          left: -size * 0.06,
          top: -size * 0.24,
          width: size * 0.5,
          height,
        },
        style,
      ]}
    >
      <Svg width={size * 0.5} height={height} viewBox="0 0 40 100">
        <Defs>
          <RadialGradient id={sheen} cx="35%" cy="25%" r="85%">
            <Stop offset="0%" stopColor="white" stopOpacity={0.5} />
            <Stop offset="45%" stopColor="white" stopOpacity={0.06} />
            <Stop offset="100%" stopColor="black" stopOpacity={0.26} />
          </RadialGradient>
        </Defs>
        <Line
          x1={20}
          y1={50}
          x2={20}
          y2={33}
          stroke={color}
          strokeWidth={9}
          strokeLinecap="round"
        />
        <HandShape fill={color} outline={dark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)"} />
        <HandShape fill={`url(#${sheen})`} />
      </Svg>
    </Animated.View>
  );
}
