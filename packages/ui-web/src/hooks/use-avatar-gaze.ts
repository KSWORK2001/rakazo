import { avatarGaze } from "@rakazo/core";
import type { RefObject } from "react";
import { useEffect } from "react";

/** Each watched avatar and the look last written to it, as "x y". */
const watched = new Map<SVGElement, string>();
let pointer: { x: number; y: number } | undefined;
let frame = 0;

function onPointerMove(event: PointerEvent) {
  // A finger or pen has no resting pointer to follow.
  if (event.pointerType !== "mouse") return;
  pointer = { x: event.clientX, y: event.clientY };
  lookSoon();
}

/** A scroll or resize moves the avatars under a still pointer, so they look again. */
function lookSoon() {
  frame ||= requestAnimationFrame(look);
}

function look() {
  frame = 0;
  if (pointer) lookAt([...watched.keys()], pointer);
}

/** Measures every avatar first, then writes, so one write does not force the next layout. */
function lookAt(elements: SVGElement[], at: { x: number; y: number }) {
  const looks = elements.flatMap((element) => {
    const box = element.getBoundingClientRect();
    if (box.width === 0) return [];
    const gaze = avatarGaze(at.x - box.left - box.width / 2, at.y - box.top - box.height / 2);
    const key = `${gaze.x} ${gaze.y}`;
    return watched.get(element) === key ? [] : [{ element, gaze, key }];
  });
  for (const { element, gaze, key } of looks) {
    watched.set(element, key);
    element.style.setProperty("--rakazo-gaze-x", String(gaze.x));
    element.style.setProperty("--rakazo-gaze-y", String(gaze.y));
  }
}

/**
 * Points an avatar's eyes toward the mouse through `--rakazo-gaze-x` and `--rakazo-gaze-y`
 * (-1 to 1) on its element. One pointer listener, read once a frame, serves every avatar, and
 * nothing re-renders.
 */
export function useAvatarGaze(ref: RefObject<SVGElement | null>, enabled: boolean) {
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) return;
    if (watched.size === 0) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("scroll", lookSoon, { capture: true, passive: true });
      window.addEventListener("resize", lookSoon, { passive: true });
    }
    watched.set(element, "");
    if (pointer) lookAt([element], pointer);
    return () => {
      watched.delete(element);
      element.style.removeProperty("--rakazo-gaze-x");
      element.style.removeProperty("--rakazo-gaze-y");
      if (watched.size > 0) return;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", lookSoon, { capture: true });
      window.removeEventListener("resize", lookSoon);
      cancelAnimationFrame(frame);
      frame = 0;
      // Where the pointer was may be stale by the next avatar: wait for a fresh move.
      pointer = undefined;
    };
  }, [ref, enabled]);
}
