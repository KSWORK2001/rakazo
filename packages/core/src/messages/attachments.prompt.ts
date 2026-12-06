/** Follows an approval card the user moved past by sending a new message instead. */
export const WITHDRAWN_ASK_MARKER = "[not answered: the user sent a new message instead]";

export function skippedImageMarker(name: string): string {
  return `[image: ${name} (skipped by the sender)]`;
}
