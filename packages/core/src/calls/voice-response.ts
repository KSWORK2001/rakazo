import { readJsonObjectWithin, readResponseWithin } from "../primitives/response-bytes.js";

/** How long a client waits for `/api/voice/*` to answer. */
export const VOICE_RESPONSE_TIMEOUT_MS = 70_000;
/** A dictated message stops recording here, well inside the server's transcription size limit. */
export const MAX_DICTATION_MS = 5 * 60_000;
/** The most a transcription response may be; a transcript is far smaller. */
export const MAX_TRANSCRIPTION_RESPONSE_BYTES = 64 * 1024;
/**
 * The most synthesized audio a server sends and a client reads. A 2,000-character utterance stays
 * far below this, even at high MP3 bitrates.
 */
export const MAX_VOICE_AUDIO_BYTES = 16 * 1024 * 1024;
const MAX_VOICE_ERROR_BYTES = 64 * 1024;
const VOICE_TOO_LARGE = "Voice response is too large.";

export type VoiceErrorBody = { error?: string; code?: string };

/** How long dictation uses the device's own recognizer after the connected transcriber failed. */
export const TRANSCRIBER_RETRY_AFTER_MS = 2 * 60_000;

/** True when a failed transcription means the transcriber is down: no response, or a server error. */
export function transcriberDown(status: number | undefined) {
  return status === undefined || status >= 500;
}

/** Remembers a failed transcriber, so dictation falls back to the device's recognizer for a while. */
export function transcriberFallback(now: () => number = Date.now) {
  let failedAt: number | undefined;
  return {
    fail() {
      failedAt = now();
    },
    get active() {
      return failedAt !== undefined && now() - failedAt < TRANSCRIBER_RETRY_AFTER_MS;
    },
  };
}

export function readVoiceAudio(response: Response, signal: AbortSignal): Promise<Uint8Array> {
  return readResponseWithin(response, {
    maxBytes: MAX_VOICE_AUDIO_BYTES,
    tooLargeMessage: VOICE_TOO_LARGE,
    signal,
  });
}

/** The `{ error, code }` body of a failed voice response; any other body reads as `{}`. */
export function readVoiceError(response: Response, signal: AbortSignal): Promise<VoiceErrorBody> {
  return readJsonObjectWithin<VoiceErrorBody>(response, {
    maxBytes: MAX_VOICE_ERROR_BYTES,
    tooLargeMessage: VOICE_TOO_LARGE,
    signal,
  });
}
