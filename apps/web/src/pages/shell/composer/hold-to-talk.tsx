import { useLingui } from "@lingui/react/macro";
import { useNow, useTimeout } from "@rakazo/chat-ui/hooks";
import { Button, cn } from "@rakazo/ui-web";
import { Mic, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconTooltip } from "../../../components/IconTooltip";
import { dictation } from "../../../lib/calls/dictation";

const HINT_MS = 2_500;

type Recording = { startedAt: number } | null;

/** Dictation: click the microphone to start, click it again to send the text, or discard. */
export function useHoldToTalk({
  transcribe,
  disabled,
  onText,
}: {
  transcribe?: boolean;
  disabled?: boolean;
  onText: (text: string) => void;
}) {
  const [recording, setRecording] = useState<Recording>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState("");
  // A new object shows the notice for another HINT_MS.
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  useTimeout(() => setNotice(null), notice ? HINT_MS : null, notice);
  const recordingRef = useRef(recording);
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);
  /** Dictation reported listening for this recording, so a later idle means it ended. */
  const started = useRef(false);

  useEffect(
    () =>
      dictation.subscribe((snapshot) => {
        if (!recordingRef.current) return;
        if (snapshot.status === "listening") started.current = true;
        setTranscript(snapshot.transcript);
        setTranscribing(snapshot.status === "transcribing");
        if (snapshot.status !== "idle" || !started.current) return;
        started.current = false;
        recordingRef.current = null;
        setRecording(null);
        setTranscribing(false);
        if (snapshot.error) setNotice({ text: snapshot.error });
      }),
    [],
  );

  useEffect(
    () => () => {
      // Words already on their way to the server were meant to be kept, so only a recording
      // still listening is cancelled; `onText` decides where late words go.
      if (recordingRef.current && dictation.state.status !== "transcribing")
        dictation.stop("cancel");
    },
    [],
  );

  const start = useCallback(() => {
    if (disabled || recordingRef.current) return;
    started.current = false;
    setNotice(null);
    setTranscript("");
    const next = { startedAt: Date.now() };
    recordingRef.current = next;
    setRecording(next);
    void dictation.listen({
      mode: "hold",
      transcribe,
      preferServer: true,
      onFinal: (text) => onTextRef.current(text),
    });
  }, [disabled, transcribe]);

  const submit = useCallback(() => {
    if (!recordingRef.current) return;
    dictation.submitHold();
  }, []);

  const cancel = useCallback(() => {
    started.current = false;
    recordingRef.current = null;
    setRecording(null);
    setTranscribing(false);
    dictation.stop("cancel");
  }, []);

  return {
    recording,
    transcribing,
    transcript,
    notice: notice?.text ?? null,
    start,
    submit,
    cancel,
  };
}

function useSeconds(since: number): number {
  const now = useNow(500);
  return Math.max(0, Math.floor((now - since) / 1000));
}

/** Takes the text field's place while recording: a live dot, the time, and what was heard. */
export function HoldToTalkStrip({ talk }: { talk: ReturnType<typeof useHoldToTalk> }) {
  const { t } = useLingui();
  const startedAt = talk.recording?.startedAt ?? Date.now();
  const seconds = useSeconds(startedAt);
  if (!talk.recording) return null;
  const hint = talk.transcribing ? t`Transcribing…` : t`Listening…`;
  return (
    <div
      data-testid="hold-to-talk-strip"
      className="flex min-h-6 min-w-0 flex-1 items-center gap-2.5 py-0.5 text-body"
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 animate-pulse rounded-full bg-destructive"
      />
      <span className="shrink-0 tabular-nums text-foreground/80">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>
      <span
        className={cn("truncate", talk.transcript ? "text-foreground" : "text-muted-foreground")}
        dir="auto"
        aria-live="polite"
      >
        {talk.transcript || hint}
      </span>
    </div>
  );
}

/** The microphone button: click to record, click again to send; Discard sits beside it. */
export function HoldToTalkControls({
  talk,
  disabled,
}: {
  talk: ReturnType<typeof useHoldToTalk>;
  disabled?: boolean;
}) {
  const { t } = useLingui();
  const { recording } = talk;
  const label = recording ? t`Send recording` : t`Dictate`;
  return (
    <>
      {recording ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t`Discard recording`}
          onClick={talk.cancel}
          className="shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        >
          <Trash2 size={16} strokeWidth={1.8} />
        </Button>
      ) : null}
      <span className="relative inline-flex">
        {talk.notice && !recording ? (
          <span
            role="status"
            className="pointer-events-none absolute bottom-full end-0 mb-2 w-max max-w-64 rounded-lg border border-border bg-card px-2.5 py-1.5 text-label text-foreground shadow-md"
          >
            {talk.notice}
          </span>
        ) : null}
        <IconTooltip label={label}>
          <Button
            variant="outline"
            size="icon"
            aria-label={label}
            disabled={recording ? talk.transcribing : disabled}
            onClick={recording ? talk.submit : talk.start}
            className={cn(
              "shrink-0 rounded-full text-foreground/75",
              // The pointer is still over the button after the click, so the outline variant's
              // hover colours (a grey fill in dark, dark text) must not win over the recording red.
              recording &&
                "border-destructive-fill bg-destructive-fill text-destructive-foreground hover:bg-destructive-fill hover:text-destructive-foreground dark:hover:bg-destructive-fill",
            )}
          >
            <Mic size={16} strokeWidth={1.8} />
          </Button>
        </IconTooltip>
      </span>
    </>
  );
}
