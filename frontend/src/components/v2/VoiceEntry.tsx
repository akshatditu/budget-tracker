import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { useVoiceParse } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { errorDetail } from "../../lib/api";
import type { VoiceParseResult } from "../../types/api";
import { Button, Input, Sheet } from "../ui";
import EntrySheet from "./EntrySheet";

const MAX_SECONDS = 20;

/** Prefer opus/webm (Chrome, Android); iOS Safari records mp4/AAC. */
function pickMime(): { mimeType?: string; ext: string } {
  if (typeof MediaRecorder === "undefined") return { ext: "webm" };
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return { mimeType: "audio/webm;codecs=opus", ext: "webm" };
  if (MediaRecorder.isTypeSupported("audio/mp4")) return { mimeType: "audio/mp4", ext: "mp4" };
  return { ext: "webm" };
}

/** Tap the mic, speak, tap stop. The clip is transcribed and parsed on the server, then each
 *  draft opens in the Add spending sheet, one by one, for the user to confirm. */
export default function VoiceEntry({ onClose }: { onClose: () => void }) {
  const { year } = useApp();
  const parse = useVoiceParse(year);
  const [phase, setPhase] = useState<"recording" | "thinking" | "failed">("recording");
  const [message, setMessage] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<VoiceParseResult | null>(null);
  const [step, setStep] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);

  const fail = (msg: string) => {
    setMessage(msg);
    setPhase("failed");
  };

  const handle = (r: VoiceParseResult) => {
    if (r.drafts.length) setResult(r);
    else fail(r.warnings[0] ?? "Didn't catch an amount. Try again or type it.");
  };

  const start = async () => {
    setPhase("recording");
    setSeconds(0);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      fail("Microphone access is blocked. Allow it in your browser settings, or type it below.");
      return;
    }
    if (!alive.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const { mimeType, ext } = pickMime();
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (recorder.current !== rec) return; // cancelled
      recorder.current = null;
      setPhase("thinking");
      const blob = new Blob(chunks, { type: rec.mimeType || mimeType });
      parse.audio.mutate({ blob, filename: `voice.${ext}` }, { onSuccess: handle, onError: (e) => fail(errorDetail(e) ?? "Something went wrong. Try again.") });
    };
    recorder.current = rec;
    rec.start();
  };

  const stop = () => recorder.current?.state === "recording" && recorder.current.stop();

  const cancel = () => {
    const rec = recorder.current;
    recorder.current = null;
    if (rec?.state === "recording") rec.stop();
    onClose();
  };

  useEffect(() => {
    alive.current = true;
    start();
    return () => {
      alive.current = false;
      const rec = recorder.current;
      recorder.current = null;
      if (rec?.state === "recording") rec.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Count up while recording; auto-stop at the limit.
  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);
  useEffect(() => {
    if (seconds >= MAX_SECONDS) stop();
  }, [seconds]);

  if (result) {
    const next = () => (step + 1 < result.drafts.length ? setStep(step + 1) : onClose());
    return (
      <EntrySheet
        key={step}
        voice={{
          draft: result.drafts[step],
          index: step,
          total: result.drafts.length,
          transcript: result.transcript,
          warnings: step === 0 ? result.warnings : [],
          onSkip: next,
          onCancel: onClose,
        }}
        onClose={next}
      />
    );
  }

  const submitTyped = () => {
    if (!typed.trim()) return;
    setPhase("thinking");
    parse.text.mutate(typed.trim(), { onSuccess: handle, onError: (e) => fail(errorDetail(e) ?? "Something went wrong. Try again.") });
  };

  return (
    <Sheet open onClose={cancel} title="Add by voice">
      {phase === "recording" && (
        <div className="flex flex-col items-center gap-3 py-5">
          <button
            onClick={stop}
            aria-label="Stop recording"
            className="grid h-20 w-20 animate-pulse place-items-center rounded-full text-white"
            style={{ background: "var(--accent)" }}
          >
            <Square size={26} fill="currentColor" />
          </button>
          <p className="text-[13.5px] font-semibold text-dim">Listening… tap to stop · 0:{String(seconds).padStart(2, "0")}</p>
          <p className="text-center text-[12px] font-medium text-faint">Try “300 on groceries yesterday” or “petrol 500 aur Swiggy 250”.</p>
        </div>
      )}
      {phase === "thinking" && (
        <div className="flex flex-col items-center gap-3 py-8">
          <Loader2 size={30} className="animate-spin text-dim" />
          <p className="text-[13.5px] font-semibold text-dim">Working it out…</p>
        </div>
      )}
      {phase === "failed" && (
        <div className="space-y-3 py-2">
          <p className="text-[13px] font-semibold text-neg">{message}</p>
          <div className="flex gap-2">
            <Input
              className="flex-1"
              placeholder="Or type it: 300 groceries yesterday"
              value={typed}
              maxLength={500}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitTyped()}
            />
            <Button disabled={!typed.trim()} onClick={submitTyped}>Go</Button>
          </div>
          <Button variant="outline" className="w-full justify-center" onClick={start}>
            <Mic size={16} /> Try again
          </Button>
        </div>
      )}
    </Sheet>
  );
}
