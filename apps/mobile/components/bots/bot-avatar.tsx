import { useLingui } from "@lingui/react/macro";
import type { BotAvatarSet } from "@rakazo/contracts";
import type { AvatarEyes, AvatarMotionMode, LogoAvatarActivity } from "@rakazo/core";
import {
  AVATAR_LID_CLOSE,
  AVATAR_MOTION_UNITS,
  AVATAR_TYPING_DOTS,
  avatarClip,
  avatarClock,
  avatarFrame,
  avatarIdentitySeed,
  avatarLifeState,
  avatarPokeFrame,
  avatarRestingBlink,
  avatarSchedulePose,
  avatarThinkingDot,
  avatarWorkingDot,
  botAvatarActivity,
  botEyeInk,
  botEyeTone,
  isRunWorking,
  ORGANIC_AVATAR_EYES,
  ORGANIC_AVATAR_VIEWBOX,
  organicAvatarEyeTilt,
  organicAvatarPath,
  SHIPPED_BOT_AVATAR_EYES,
  SHIPPED_BOT_AVATAR_VIEWBOX,
  usesLogoAvatar,
} from "@rakazo/core";
import { memo, useId, useSyncExternalStore } from "react";
import { Image, Pressable, View } from "react-native";
import type { DerivedValue } from "react-native-reanimated";
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
} from "react-native-reanimated";
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import type { AvatarLife } from "../../lib/bots/avatar-life";
import {
  RESTING_BREATH,
  useAvatarOnScreen,
  useLife,
  usePoke,
  useSettling,
} from "../../lib/bots/avatar-life";
import { mobileBotAvatarPresentation } from "../../lib/bots/bot-avatar";
import { mobileLogoAvatarActivity } from "../../lib/bots/logo-avatar-activity";
import { useMobileTokens } from "../../lib/native/native";
import { NativeSymbol } from "../native/native-symbol";
import { LogoAvatar } from "./logo-avatar";
import { RaisedHand } from "./raised-hand";

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** How far (0–1) the face has turned into the typing dots, for a morph of 0–1. */
function morphGrow(morph: number): number {
  "worklet";
  const t = Math.min(Math.max(morph, 0), 1);
  return t * t * (3 - 2 * t);
}
/** The face shrinks until it is the size of the middle typing dot. */
const MORPH_SHRINK = 1 - (2 * AVATAR_TYPING_DOTS.radius) / AVATAR_MOTION_UNITS;
/** How many units wide a view box is. */
function viewBoxUnits(viewBox: string): number {
  return Number(viewBox.split(" ")[2]);
}

/** The avatar's flat frame right now, a tap poke included; a worklet. */
function liveFrame(life: AvatarLife) {
  "worklet";
  const now = life.seconds.value;
  const segments = life.schedule.value;
  const pose = avatarSchedulePose(segments, now);
  const frame = avatarFrame(pose, life.awake.value);
  if (life.awake.value < 1) {
    // Resting and Reduce Motion blinks: the authored blink times, with the resting blink.
    let shut = 0;
    for (const segment of segments) {
      if (!segment.clip || segment.start > now) continue;
      const clip = avatarClip(segment.clip);
      for (const blink of clip.blinks ?? [])
        shut = Math.max(
          shut,
          avatarRestingBlink(now - segment.start + (segment.offset ?? 0) - blink),
        );
    }
    frame.lid = Math.min(frame.lid, 1 - AVATAR_LID_CLOSE * shut);
  }
  const poke = life.poke.value;
  if (poke) {
    const extra = avatarPokeFrame(poke, life.pokeProgress.value);
    frame.rotate += extra.rotate;
    frame.translateY += extra.translateY;
    frame.scaleY *= extra.scaleY;
    frame.eyeY += extra.eyeY;
  }
  // At rest the body breathes about a point low in it, each bot on its own beat.
  const breath =
    (life.breath.value *
      (1 - Math.cos((2 * Math.PI * (now + life.breathPhase)) / RESTING_BREATH.seconds))) /
    2;
  const breathY = 1 + RESTING_BREATH.y * breath;
  frame.scaleX *= 1 + RESTING_BREATH.x * breath;
  frame.scaleY *= breathY;
  frame.translateY += (1 - breathY) * 0.2;
  // The face shrinks into the middle typing dot while the bot writes.
  const grow = morphGrow(life.morph.value);
  frame.scaleX *= 1 - MORPH_SHRINK * grow;
  frame.scaleY *= 1 - MORPH_SHRINK * grow;
  return { frame, grow };
}

/** The frame, worked out once each frame for the body, the eyes and the catchlights. */
type LiveFrame = DerivedValue<ReturnType<typeof liveFrame>>;

/** The body transform for an avatar `size` points wide. */
function useBodyStyle(live: LiveFrame, size: number) {
  return useAnimatedStyle(() => {
    const { frame, grow } = live.value;
    return {
      opacity: 1 - grow,
      transform: [
        { translateX: frame.translateX * size },
        { translateY: frame.translateY * size },
        { rotate: `${frame.rotate}deg` },
        { scaleX: frame.scaleX },
        { scaleY: frame.scaleY },
      ],
    };
  });
}

/** An eye's offset (motion units), its height and whether it shows. */
function eyeState(live: LiveFrame) {
  "worklet";
  const { frame, grow } = live.value;
  return { x: frame.eyeX, y: frame.eyeY, lid: frame.lid, hidden: grow >= 0.5 };
}

export interface BotAvatarProps {
  color: string;
  size?: number;
  status?: string;
  identity?: string;
  avatarSet?: BotAvatarSet;
  activity?: LogoAvatarActivity;
  muted?: boolean;
  motion?: AvatarMotionMode;
  composing?: boolean;
  pokeable?: boolean;
  /**
   * The bot wants the person (see `avatarRaisesHand`): a drawn avatar raises a hand. Pass it,
   * even false, wherever it can change, so the avatar keeps its place when the hand moves.
   */
  raised?: boolean;
}

const DEFAULT_SIZE = 54;

/** Missing set metadata deliberately preserves every existing avatar. */
export const BotAvatar = memo(function BotAvatar({ raised, ...props }: BotAvatarProps) {
  const avatar = usesLogoAvatar(props) ? (
    <RakazoBotAvatar {...props} />
  ) : (
    <LegacyBotAvatar {...props} />
  );
  const parsed = mobileBotAvatarPresentation(props.color);
  if (raised === undefined) return avatar;
  return (
    <RaisedHand
      raised={raised && parsed.kind !== "image"}
      color={"color" in parsed ? parsed.color : props.color}
      size={props.size ?? DEFAULT_SIZE}
    >
      {avatar}
    </RaisedHand>
  );
});

function RakazoBotAvatar({
  color,
  identity,
  size = DEFAULT_SIZE,
  status,
  activity,
  composing = false,
  muted = false,
  motion = "static",
  pokeable = false,
}: BotAvatarProps) {
  const liveActivity = useSyncExternalStore(
    mobileLogoAvatarActivity.subscribe,
    () => mobileLogoAvatarActivity.getActivity(identity ?? "", status),
    (): LogoAvatarActivity => "idle",
  );
  const resolved = botAvatarActivity(
    { color, avatarSet: "rakazo" },
    activity ??
      (composing && (liveActivity === "working" || liveActivity === "idle")
        ? "writing"
        : liveActivity),
  );
  const working = isRunWorking(status) && resolved !== "writing" && motion !== "running";
  return (
    <View style={{ width: size, height: size }}>
      <LogoAvatar
        color={color}
        identity={identity}
        size={size}
        activity={resolved}
        motion={motion}
        pokeable={pokeable}
      />
      {working ? <WorkingDot size={size} muted={muted} /> : null}
      {muted ? <MutedBadge size={size} /> : null}
    </View>
  );
}

function WorkingDot({ size, muted }: { size: number; muted: boolean }) {
  const tokens = useMobileTokens();
  const { t } = useLingui();
  const dot = avatarWorkingDot(size);
  return (
    <View
      accessibilityLabel={t`Working`}
      style={{
        position: "absolute",
        right: muted ? undefined : dot.inset - dot.ring,
        left: muted ? dot.inset - dot.ring : undefined,
        bottom: dot.inset - dot.ring,
        width: dot.diameter + dot.ring * 2,
        height: dot.diameter + dot.ring * 2,
        borderRadius: size,
        borderWidth: dot.ring,
        borderColor: tokens.background,
        backgroundColor: tokens.workingDot,
      }}
    />
  );
}

function MutedBadge({ size }: { size: number }) {
  const tokens = useMobileTokens();
  const { t } = useLingui();
  return (
    <View
      accessible
      accessibilityLabel={t`Notifications silenced`}
      style={{
        position: "absolute",
        right: -2,
        bottom: -2,
        width: Math.max(14, Math.round(size * 0.34)),
        height: Math.max(14, Math.round(size * 0.34)),
        borderRadius: size,
        borderWidth: 2,
        borderColor: tokens.background,
        // Opaque under the translucent fill, so the avatar does not show through the bell.
        backgroundColor: tokens.background,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          borderRadius: size,
          backgroundColor: tokens.secondary,
        }}
      />
      <NativeSymbol
        ios="bell.slash.fill"
        android="notifications-off"
        size={Math.max(8, Math.round(size * 0.17))}
        color={tokens.foreground}
      />
    </View>
  );
}

function LegacyBotAvatar({
  color,
  size = DEFAULT_SIZE,
  status,
  identity,
  muted = false,
  motion = "static",
  composing = false,
  pokeable = false,
}: {
  color: string;
  size?: number;
  status?: string;
  identity?: string;
  muted?: boolean;
  /**
   * How the avatar may move: still (the default), lazy (still at rest, moving while the bot is
   * busy), live (inbox rows, pinned chats, the chat header, the profile and the call card: also
   * blinks and breathes at rest) or running (the activity mark in a chat).
   */
  motion?: AvatarMotionMode;
  /**
   * The bot is writing its reply: a moving avatar turns into the typing dots, and no avatar
   * shows the working dot.
   */
  composing?: boolean;
  /** A tap plays a little reaction (the activity mark). */
  pokeable?: boolean;
}) {
  const tokens = useMobileTokens();
  const state = avatarLifeState(status, composing);
  // The working dot marks a bot at work, not one writing its reply; a running avatar is
  // itself that sign, so it carries none.
  const isWorking = isRunWorking(status) && !composing && motion !== "running";
  const parsed = mobileBotAvatarPresentation(color);
  const fillColor = parsed.kind === "shape" || parsed.kind === "color" ? parsed.color : color;
  const eyeColor = botEyeInk(fillColor, tokens);
  const onScreen = useAvatarOnScreen();
  const reducedMotion = useReducedMotion();
  const settling = useSettling(state);
  const clock = avatarClock({
    mode: motion,
    onScreen,
    hasEyes: parsed.kind !== "image",
    size,
    state,
    settling,
    reducedMotion,
  });
  const life = useLife(state, clock, size, motion, identity || color, reducedMotion);
  const poke = usePoke(life, pokeable && clock === "running");
  const live = useDerivedValue(() => liveFrame(life));
  const bodyStyle = useBodyStyle(live, size);
  const picture =
    parsed.kind === "image" && parsed.imageUrl ? (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: "hidden",
          // A plain circle holds the photo's place while it loads, or if it fails to.
          backgroundColor: tokens.secondary,
        }}
      >
        <Image source={{ uri: parsed.imageUrl }} style={{ width: size, height: size }} />
      </View>
    ) : parsed.kind === "shape" ? (
      <ShippedShapeAvatar
        color={parsed.color}
        eyeColor={eyeColor}
        shapePath={parsed.shapePath}
        size={size}
        live={live}
        bodyStyle={bodyStyle}
      />
    ) : (
      <OrganicAvatar
        color={fillColor}
        eyeColor={eyeColor}
        identity={identity}
        size={size}
        live={live}
        bodyStyle={bodyStyle}
      />
    );
  const avatar = (
    <View style={{ width: size, height: size }}>
      {picture}
      {parsed.kind !== "image" && clock !== "still" ? (
        <ThinkingDots color={fillColor} size={size} life={life} />
      ) : null}
      {isWorking ? <WorkingDot size={size} muted={muted} /> : null}
      {muted ? <MutedBadge size={size} /> : null}
    </View>
  );
  // A tap is a little toy, not an action, so it stays out of the accessibility tree.
  return pokeable ? (
    <Pressable accessible={false} onPress={poke}>
      {avatar}
    </Pressable>
  ) : (
    avatar
  );
}

/** The three typing dots a writing bot's avatar turns into; the middle one is its body. */
function ThinkingDots({ color, size, life }: { color: string; size: number; life: AvatarLife }) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: size, height: size }}>
      <Dot slot={0} color={color} size={size} life={life} />
      <Dot slot={1} color={color} size={size} life={life} />
      <Dot slot={2} color={color} size={size} life={life} />
    </View>
  );
}

function Dot({
  slot,
  color,
  size,
  life,
}: {
  slot: 0 | 1 | 2;
  color: string;
  size: number;
  life: AvatarLife;
}) {
  const style = useAnimatedStyle(() => {
    const dot = avatarThinkingDot(slot, life.seconds.value, life.morph.value);
    const unit = size / AVATAR_MOTION_UNITS;
    const radius = dot.radius * unit;
    return {
      opacity: dot.opacity,
      width: radius * 2,
      height: radius * 2,
      borderRadius: radius,
      left: size / 2 + dot.x * unit - radius,
      top: size / 2 + dot.y * unit - radius,
    };
  });
  return <Animated.View style={[{ position: "absolute", backgroundColor: color }, style]} />;
}

type BodyStyle = ReturnType<typeof useAnimatedStyle>;

/** Bar eyes' live props: motion offsets scaled to the view box, closing about their centre. */
function useBarEyes(eyes: AvatarEyes, viewBox: string, live: LiveFrame) {
  const scale = viewBoxUnits(viewBox) / AVATAR_MOTION_UNITS;
  const eyeProps = (cx: number) => () => {
    "worklet";
    const state = eyeState(live);
    const height = state.hidden ? 0 : eyes.height * state.lid;
    return {
      x: cx - eyes.width / 2 + state.x * scale,
      y: eyes.cy - height / 2 + state.y * scale,
      height,
    };
  };
  // A catchlight near the top of each eye reads as a rounded eyeball; it closes with the lid.
  const catchlightProps = (cx: number) => () => {
    "worklet";
    const state = eyeState(live);
    const lid = state.hidden ? 0 : state.lid;
    return {
      cx: cx - eyes.width * 0.16 + state.x * scale,
      cy: eyes.cy + (eyes.width * 0.55 - eyes.height / 2) * lid + state.y * scale,
      r: eyes.width * 0.2 * lid,
    };
  };
  return {
    eyes: [useAnimatedProps(eyeProps(eyes.leftCx)), useAnimatedProps(eyeProps(eyes.rightCx))],
    catchlights: [
      useAnimatedProps(catchlightProps(eyes.leftCx)),
      useAnimatedProps(catchlightProps(eyes.rightCx)),
    ],
  };
}

/** The body lit from above: a soft highlight up and to the left, shade toward the far edge. */
function Sheen({ id }: { id: string }) {
  return (
    <Defs>
      <RadialGradient id={id} cx="34%" cy="26%" r="80%">
        <Stop offset="0%" stopColor="white" stopOpacity={0.5} />
        <Stop offset="38%" stopColor="white" stopOpacity={0.08} />
        <Stop offset="72%" stopColor="black" stopOpacity={0} />
        <Stop offset="100%" stopColor="black" stopOpacity={0.28} />
      </RadialGradient>
    </Defs>
  );
}

/** A unique gradient id for one avatar's sheen. */
function useSheenId(): string {
  return `sheen-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/** Each bar eye's catchlight, left off a light eye, where white would not show. */
function Catchlights({
  color,
  props,
  width,
}: {
  color: string;
  props: ReturnType<typeof useBarEyes>["catchlights"];
  width: number;
}) {
  if (botEyeTone(color) === "light") return null;
  return props.map((animatedProps, index) => (
    <AnimatedCircle
      key={index}
      animatedProps={animatedProps}
      r={width * 0.2}
      fill="white"
      fillOpacity={0.85}
    />
  ));
}

function ShippedShapeAvatar({
  color,
  eyeColor,
  shapePath,
  size,
  live,
  bodyStyle,
}: {
  color: string;
  eyeColor: string;
  shapePath: string;
  size: number;
  live: LiveFrame;
  bodyStyle: BodyStyle;
}) {
  const eyes = SHIPPED_BOT_AVATAR_EYES;
  const sheen = useSheenId();
  const bar = useBarEyes(eyes, SHIPPED_BOT_AVATAR_VIEWBOX, live);
  const [leftEye, rightEye] = bar.eyes;
  return (
    <Animated.View style={[{ width: size, height: size }, bodyStyle]}>
      <Svg width={size} height={size} viewBox={SHIPPED_BOT_AVATAR_VIEWBOX}>
        <Sheen id={sheen} />
        <Path d={shapePath} fill={color} />
        <Path d={shapePath} fill={`url(#${sheen})`} />
        <G fill={eyeColor}>
          <AnimatedRect animatedProps={leftEye} width={eyes.width} rx={eyes.width / 2} />
          <AnimatedRect animatedProps={rightEye} width={eyes.width} rx={eyes.width / 2} />
        </G>
        <Catchlights color={color} props={bar.catchlights} width={eyes.width} />
      </Svg>
    </Animated.View>
  );
}

function OrganicAvatar({
  color,
  eyeColor,
  identity,
  size,
  live,
  bodyStyle,
}: {
  color: string;
  eyeColor: string;
  identity?: string;
  size: number;
  live: LiveFrame;
  bodyStyle: BodyStyle;
}) {
  const seed = avatarIdentitySeed(identity || color || "#8B5CF6");
  const eyes = ORGANIC_AVATAR_EYES;
  const sheen = useSheenId();
  const body = organicAvatarPath(seed);
  const bar = useBarEyes(eyes, ORGANIC_AVATAR_VIEWBOX, live);
  return (
    <Animated.View style={[{ width: size, height: size }, bodyStyle]}>
      <Svg width={size} height={size} viewBox={ORGANIC_AVATAR_VIEWBOX}>
        <Sheen id={sheen} />
        <Path d={body} fill={color} />
        <Path d={body} fill={`url(#${sheen})`} />
        <G transform={`rotate(${organicAvatarEyeTilt(seed)})`}>
          {bar.eyes.map((props, index) => (
            <AnimatedRect
              key={index}
              animatedProps={props}
              width={eyes.width}
              rx={eyes.width / 2}
              fill={eyeColor}
            />
          ))}
          <Catchlights color={color} props={bar.catchlights} width={eyes.width} />
        </G>
      </Svg>
    </Animated.View>
  );
}
