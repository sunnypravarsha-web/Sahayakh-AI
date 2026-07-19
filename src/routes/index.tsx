import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ClipboardCopy,
  HelpCircle,
  Loader2,
  Mic,
  MicVocal,
  Send,
  Share2,
  Sparkles,
  Square,
  Stethoscope,
} from "lucide-react";

import { generateHandoff, type HandoffResult } from "@/lib/handoff.functions";
import { DEMO_CASES } from "@/lib/demo-cases";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sahaayak — Voice Note to Emergency Handoff" },
      {
        name: "description",
        content:
          "Community health workers record a patient voice note in Hindi, Telugu or English. Sahaayak turns it into a structured SBAR emergency handoff — with red flags and missing questions — in seconds.",
      },
    ],
  }),
  component: SahaayakPage,
});

type Lang = "en" | "hi" | "te";

const LANG_META: Record<Lang, { label: string; native: string; speech: string }> = {
  en: { label: "English", native: "English", speech: "en-IN" },
  hi: { label: "Hindi", native: "हिन्दी", speech: "hi-IN" },
  te: { label: "Telugu", native: "తెలుగు", speech: "te-IN" },
};

const URGENCY_STYLE: Record<
  HandoffResult["urgency_level"],
  { label: string; className: string; dot: string }
> = {
  critical: {
    label: "CRITICAL",
    className: "bg-urgent text-urgent-foreground",
    dot: "bg-urgent-foreground",
  },
  urgent: {
    label: "URGENT",
    className: "bg-warning text-warning-foreground",
    dot: "bg-warning-foreground",
  },
  moderate: {
    label: "MODERATE",
    className: "bg-secondary text-secondary-foreground",
    dot: "bg-primary",
  },
  low: {
    label: "LOW",
    className: "bg-success text-success-foreground",
    dot: "bg-success-foreground",
  },
};

// Minimal browser SpeechRecognition typing
interface SR extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onend: (() => void) | null;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }> & { isFinal: boolean }>;
}

function SahaayakPage() {
  const [lang, setLang] = useState<Lang>("en");
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HandoffResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [tapRecording, setTapRecording] = useState(false);
  const [tapProcessing, setTapProcessing] = useState(false);

  const recognitionRef = useRef<SR | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const runFn = useServerFn(generateHandoff);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === "undefined") return false;
    return Boolean(
      (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
    );
  }, []);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      mediaRecorderRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (typingTimerRef.current) clearInterval(typingTimerRef.current);
    };
  }, []);

  // Simulate manual typing: append text char-by-char to the transcript.
  const typeIntoTranscript = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (typingTimerRef.current) clearInterval(typingTimerRef.current);
    setTranscript((prev) => (prev && !/\s$/.test(prev) ? prev + " " : prev));
    let i = 0;
    typingTimerRef.current = setInterval(() => {
      const ch = clean.charAt(i);
      setTranscript((prev) => prev + ch);
      i++;
      if (i >= clean.length) {
        if (typingTimerRef.current) clearInterval(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    }, 18);
  };

  const startTapToSpeak = async () => {
    setError(null);
    if (recording) stopRecording();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      // Pick the best supported mime type for accuracy
      const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/mpeg",
      ];
      const mimeType =
        candidates.find((c) =>
          typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.(c),
        ) || "";
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) mediaChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const type = rec.mimeType || "audio/webm";
        const blob = new Blob(mediaChunksRef.current, { type });
        mediaChunksRef.current = [];
        if (blob.size < 1500) {
          setError("Recording was too short — hold and speak clearly.");
          setTapProcessing(false);
          return;
        }
        try {
          const fd = new FormData();
          const ext = type.includes("mp4")
            ? "mp4"
            : type.includes("mpeg")
              ? "mp3"
              : type.includes("wav")
                ? "wav"
                : "webm";
          fd.append("file", blob, `recording.${ext}`);
          fd.append("language", lang);
          const res = await fetch("/api/public/transcribe", {
            method: "POST",
            body: fd,
          });
          const json = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
          const text = (json.text || "").trim();
          if (!text) {
            setError("Couldn't hear anything — please try again.");
          } else {
            typeIntoTranscript(text);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : "Transcription failed");
        } finally {
          setTapProcessing(false);
        }
      };
      mediaRecorderRef.current = rec;
      rec.start(); // single segment => complete file on stop
      setTapRecording(true);
    } catch {
      setError("Microphone access denied. Please allow the mic and try again.");
    }
  };

  const stopTapToSpeak = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      setTapRecording(false);
      setTapProcessing(true);
      rec.stop();
    }
  };

  const toggleTapToSpeak = () => {
    if (tapRecording) stopTapToSpeak();
    else void startTapToSpeak();
  };


  const startRecording = () => {
    setError(null);
    const w = window as unknown as {
      SpeechRecognition?: new () => SR;
      webkitSpeechRecognition?: new () => SR;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice input isn't supported in this browser. Please type or paste the note.");
      return;
    }
    const rec = new Ctor();
    rec.lang = LANG_META[lang].speech;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let finalText = "";
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const t = r[0].transcript;
        if (r.isFinal) finalText += t + " ";
        else interimText += t;
      }
      if (finalText) setTranscript((prev) => (prev + " " + finalText).trim());
      setInterim(interimText);
    };
    rec.onerror = () => {
      setRecording(false);
    };
    rec.onend = () => {
      setRecording(false);
      setInterim("");
    };
    recognitionRef.current = rec;
    rec.start();
    setRecording(true);
  };

  const stopRecording = () => {
    recognitionRef.current?.stop();
    setRecording(false);
  };

  const loadDemo = (id: string) => {
    const d = DEMO_CASES.find((x) => x.id === id);
    if (!d) return;
    stopRecording();
    setLang(d.language);
    setTranscript(d.transcript);
    setInterim("");
    setResult(null);
    setError(null);
  };

  const submit = async () => {
    const text = (transcript + " " + interim).trim();
    if (text.length < 3) {
      setError("Please record or type a patient note first.");
      return;
    }
    stopRecording();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await runFn({ data: { transcript: text, language: lang } });
      setResult(r);
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const copyCard = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.shareable_card);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy to clipboard.");
    }
  };

  const shareCard = async () => {
    if (!result) return;
    if (navigator.share) {
      try {
        await navigator.share({ text: result.shareable_card, title: "Sahaayak handoff" });
      } catch {
        /* user cancelled */
      }
    } else {
      copyCard();
    }
  };

  const reset = () => {
    stopRecording();
    setTranscript("");
    setInterim("");
    setResult(null);
    setError(null);
  };

  return (
    <div className="min-h-screen grain-bg">
      {/* Header */}
      <header className="border-b border-border/60 bg-background/70 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Stethoscope className="h-5 w-5" strokeWidth={2.2} />
            </div>
            <div className="leading-tight">
              <div className="font-display text-xl">Sahaayak</div>
              <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
                Voice → Emergency Handoff
              </div>
            </div>
          </div>
          <a
            href="#demo"
            className="hidden text-sm text-muted-foreground hover:text-foreground sm:inline-flex sm:items-center sm:gap-1.5"
          >
            Try a demo case <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-5 pt-12 pb-8 sm:pt-16">
        <div className="max-w-3xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
            </span>
            For community health workers · Hindi · Telugu · English
          </div>
          <h1 className="font-display text-4xl leading-[1.05] text-foreground sm:text-6xl">
            Turn a rushed voice note into a{" "}
            <span className="italic text-primary">clean emergency handoff</span> — in seconds.
          </h1>
          <p className="mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">
            Sahaayak listens to a patient note in the field, then produces a structured SBAR brief a doctor
            or ambulance team can act on — with red flags flagged and missing questions surfaced.
          </p>
        </div>
      </section>

      {/* Recorder card */}
      <section className="mx-auto max-w-6xl px-5 pb-12">
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {/* Language tabs */}
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
              {(Object.keys(LANG_META) as Lang[]).map((l) => (
                <button
                  key={l}
                  onClick={() => setLang(l)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    lang === l
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="mr-1.5">{LANG_META[l].native}</span>
                  <span className="text-[11px] text-muted-foreground">{LANG_META[l].label}</span>
                </button>
              ))}
            </div>
            {(transcript || result) && (
              <button
                onClick={reset}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            )}
          </div>

          {/* Textarea + interim */}
          <div className="relative">
            <textarea
              value={transcript + (interim ? (transcript ? " " : "") + interim : "")}
              onChange={(e) => {
                setTranscript(e.target.value);
                setInterim("");
              }}
              placeholder={
                lang === "hi"
                  ? "मरीज़ के बारे में बोलें या यहाँ लिखें — उम्र, लक्षण, कब से, दवाइयाँ, गाँव की स्थिति…"
                  : lang === "te"
                    ? "రోగి గురించి మాట్లాడండి లేదా టైప్ చేయండి — వయస్సు, లక్షణాలు, ఎంతకాలం, మందులు, గ్రామ పరిస్థితి…"
                    : "Speak or type the patient note — age, symptoms, duration, medications, situation on the ground…"
              }
              rows={6}
              className="w-full resize-none bg-transparent px-5 py-5 text-base leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
            />
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse gap-3 border-t border-border bg-muted/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              {!recording ? (
                <button
                  onClick={startRecording}
                  disabled={loading || !speechSupported}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-foreground shadow-sm transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                  title={speechSupported ? "Record voice" : "Voice input not supported in this browser"}
                >
                  <Mic className="h-4 w-4" />
                  Record voice
                </button>
              ) : (
                <button
                  onClick={stopRecording}
                  className="inline-flex items-center gap-2 rounded-full bg-urgent px-4 py-2 text-sm font-medium text-urgent-foreground shadow-sm"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-urgent-foreground opacity-70" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-urgent-foreground" />
                  </span>
                  <Square className="h-3.5 w-3.5" />
                  Stop recording
                </button>
              )}

              {/* Tap to speak (high-accuracy AI transcription) */}
              {!tapRecording ? (
                <button
                  onClick={toggleTapToSpeak}
                  disabled={loading || tapProcessing}
                  className="inline-flex items-center gap-2 rounded-full bg-primary/10 border border-primary/30 px-4 py-2 text-sm font-medium text-primary shadow-sm transition hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50"
                  title="Tap to speak — high-accuracy AI transcription"
                >
                  {tapProcessing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Transcribing…
                    </>
                  ) : (
                    <>
                      <MicVocal className="h-4 w-4" />
                      Tap to speak
                    </>
                  )}
                </button>
              ) : (
                <button
                  onClick={toggleTapToSpeak}
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-foreground opacity-70" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-primary-foreground" />
                  </span>
                  <Square className="h-3.5 w-3.5" />
                  Tap to stop
                </button>
              )}

              {!speechSupported && (
                <span className="text-xs text-muted-foreground">
                  Live dictation unavailable — use Tap to speak
                </span>
              )}
            </div>
            <button
              onClick={submit}
              disabled={loading || !(transcript + interim).trim()}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Sparkles className="h-4 w-4 animate-pulse" />
                  Generating handoff…
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Generate emergency handoff
                </>
              )}
            </button>
          </div>
        </div>

        {/* Demo cases */}
        <div id="demo" className="mt-8">
          <div className="mb-3 flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5" />
            Try a demo case
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {DEMO_CASES.map((d) => (
              <button
                key={d.id}
                onClick={() => loadDemo(d.id)}
                className="group rounded-xl border border-border bg-card p-4 text-left transition hover:border-primary/40 hover:shadow-sm"
              >
                <div className="mb-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
                  {d.languageLabel}
                </div>
                <div className="mb-2 font-medium text-foreground">{d.title}</div>
                <div className="line-clamp-2 text-xs text-muted-foreground">{d.transcript}</div>
                <div className="mt-3 inline-flex items-center gap-1 text-xs text-primary opacity-0 transition group-hover:opacity-100">
                  Load note <ArrowRight className="h-3 w-3" />
                </div>
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mt-6 rounded-lg border border-urgent/30 bg-urgent/10 px-4 py-3 text-sm text-urgent">
            {error}
          </div>
        )}
      </section>

      {/* Result */}
      <section ref={resultRef} className="mx-auto max-w-6xl px-5 pb-24">
        {result && <HandoffView result={result} onCopy={copyCard} onShare={shareCard} copied={copied} />}
      </section>

      <footer className="border-t border-border bg-card/40">
        <div className="mx-auto max-w-6xl px-5 py-6 text-xs text-muted-foreground">
          Sahaayak organizes information for clinical handoff. It does not diagnose or replace a qualified
          medical professional. Do not use as the sole basis for treatment decisions.
        </div>
      </footer>
    </div>
  );
}

function HandoffView({
  result,
  onCopy,
  onShare,
  copied,
}: {
  result: HandoffResult;
  onCopy: () => void;
  onShare: () => void;
  copied: boolean;
}) {
  const u = URGENCY_STYLE[result.urgency_level];
  return (
    <div className="space-y-6">
      {/* Emergency card */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className={cn("flex items-center justify-between px-5 py-3", u.className)}>
          <div className="flex items-center gap-2">
            <span className={cn("h-2 w-2 rounded-full", u.dot)} />
            <span className="text-xs font-bold uppercase tracking-widest">{u.label}</span>
            <span className="text-xs opacity-80">· {result.urgency_reason}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onCopy}
              className="inline-flex items-center gap-1.5 rounded-md bg-black/15 px-2.5 py-1 text-xs font-medium hover:bg-black/25"
            >
              <ClipboardCopy className="h-3.5 w-3.5" />
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              onClick={onShare}
              className="inline-flex items-center gap-1.5 rounded-md bg-black/15 px-2.5 py-1 text-xs font-medium hover:bg-black/25"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
          </div>
        </div>

        <div className="grid gap-6 p-6 sm:grid-cols-3">
          <div className="sm:col-span-2 space-y-4">
            <div>
              <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
                Chief complaint
              </div>
              <div className="mt-1 font-display text-2xl leading-tight text-foreground">
                {result.chief_complaint}
              </div>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <MetaItem label="Age" value={result.patient_age} />
              <MetaItem label="Sex" value={result.patient_sex} />
              <MetaItem label="Duration" value={result.duration} />
              <MetaItem label="Location" value={result.location_context} />
            </div>
            <div>
              <div className="mb-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
                Symptoms
              </div>
              <div className="flex flex-wrap gap-1.5">
                {result.symptoms.map((s, i) => (
                  <span
                    key={i}
                    className="rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
            {(result.medical_history.length > 0 || result.medications.length > 0) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {result.medical_history.length > 0 && (
                  <ListBlock label="Medical history" items={result.medical_history} />
                )}
                {result.medications.length > 0 && (
                  <ListBlock label="Medications" items={result.medications} />
                )}
              </div>
            )}
          </div>

          {/* Shareable card preview */}
          <div className="rounded-xl bg-primary/95 p-4 text-primary-foreground shadow-inner">
            <div className="mb-2 flex items-center gap-1.5 text-[10px] uppercase tracking-widest opacity-80">
              <Share2 className="h-3 w-3" /> Shareable message
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
              {result.shareable_card}
            </pre>
          </div>
        </div>
      </div>

      {/* Red flags + missing */}
      <div className="grid gap-4 sm:grid-cols-2">
        <FlagList
          icon={<AlertTriangle className="h-4 w-4" />}
          title="Red flags detected"
          empty="No preset red flags identified — clinician review still required."
          items={result.red_flags}
          tone="urgent"
        />
        <FlagList
          icon={<HelpCircle className="h-4 w-4" />}
          title="Missing critical info"
          empty="Note appears reasonably complete."
          items={result.missing_questions}
          tone="warning"
        />
      </div>

      {/* SBAR */}
      <div className="rounded-2xl border border-border bg-card p-6">
        <div className="mb-4 flex items-center gap-2">
          <Activity className="h-4 w-4 text-primary" />
          <div className="text-sm font-semibold text-foreground">SBAR handoff</div>
          <div className="text-xs text-muted-foreground">for doctor / ambulance team</div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SbarBlock letter="S" title="Situation" text={result.sbar.situation} />
          <SbarBlock letter="B" title="Background" text={result.sbar.background} />
          <SbarBlock letter="A" title="Assessment" text={result.sbar.assessment} />
          <SbarBlock letter="R" title="Recommendation" text={result.sbar.recommendation} />
        </div>
      </div>

      <div className="rounded-lg border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        {result.disclaimer}
      </div>
    </div>
  );
}

function MetaItem({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="text-sm text-foreground">{value || "—"}</div>
    </div>
  );
}

function ListBlock({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <ul className="space-y-1 text-sm text-foreground">
        {items.map((i, idx) => (
          <li key={idx} className="flex gap-2">
            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-muted-foreground" />
            {i}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FlagList({
  icon,
  title,
  items,
  empty,
  tone,
}: {
  icon: React.ReactNode;
  title: string;
  items: string[];
  empty: string;
  tone: "urgent" | "warning";
}) {
  const toneCls =
    tone === "urgent"
      ? "border-urgent/30 bg-urgent/5 text-urgent"
      : "border-warning/40 bg-warning/10 text-warning-foreground";
  return (
    <div className={cn("rounded-2xl border p-5", toneCls)}>
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
        {icon}
        {title}
      </div>
      {items.length === 0 ? (
        <div className="text-sm opacity-80">{empty}</div>
      ) : (
        <ul className="space-y-2 text-sm">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2">
              <span
                className={cn(
                  "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                  tone === "urgent" ? "bg-urgent" : "bg-warning",
                )}
              />
              <span className="text-foreground">{it}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SbarBlock({ letter, title, text }: { letter: string; title: string; text: string }) {
  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <div className="mb-1.5 flex items-center gap-2">
        <div className="grid h-6 w-6 place-items-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
          {letter}
        </div>
        <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {title}
        </div>
      </div>
      <div className="text-sm leading-relaxed text-foreground">{text}</div>
    </div>
  );
}
