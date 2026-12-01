"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { explainerSceneSeconds, type HubExplainer } from "@mcpify/contracts";

/** Start second of each scene in the video (same timing the recorder used). */
export function sceneStarts(scenes: HubExplainer["scenes"]): number[] {
  const out: number[] = [];
  let at = 0;
  for (const s of scenes) {
    out.push(at);
    at += explainerSceneSeconds(s);
  }
  return out;
}

/** The recorded explainer, with an optional spoken voice (the browser's speech synthesis, scene by scene). */
export function ExplainerPlayer({ explainer }: { explainer: HubExplainer }) {
  const video = useRef<HTMLVideoElement>(null);
  const [voice, setVoice] = useState(true);
  const [scene, setScene] = useState(-1);
  const starts = sceneStarts(explainer.scenes);
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function onTime() {
    const t = video.current?.currentTime ?? 0;
    let i = 0;
    while (i + 1 < starts.length && starts[i + 1]! <= t) i++;
    if (i === scene) return;
    setScene(i);
    if (voice && canSpeak && !video.current?.paused) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(explainer.scenes[i]!.narration));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <video
        ref={video}
        src={`/api/blobs/${explainer.videoBlobId}#t=1`}
        controls
        className="w-full rounded-lg border-[3px] border-ink bg-ink"
        onTimeUpdate={onTime}
        onPlay={() => setScene(-1)}
        onPause={() => window.speechSynthesis?.cancel()}
      />
      <label className="flex items-center gap-2 font-bold">
        <input type="checkbox" checked={voice} disabled={!canSpeak} onChange={(e) => setVoice(e.target.checked)} />
        Read it aloud (your browser&apos;s voice){canSpeak ? "" : " · not supported in this browser"}
      </label>
      <ol className="flex flex-col gap-2">
        {explainer.scenes.map((s, i) => (
          <li key={i} className={`border-2 border-ink p-2 ${i === scene ? "bg-orange" : "bg-white"}`}>
            <button
              type="button"
              className="text-left"
              onClick={() => {
                if (!video.current) return;
                video.current.currentTime = starts[i]!;
                void video.current.play();
              }}
            >
              <b>
                {Math.floor(starts[i]! / 60)}:{String(Math.floor(starts[i]! % 60)).padStart(2, "0")} · {s.title}
              </b>
              <span className="block text-sm">{s.narration}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Refreshes the server component every few seconds while something is still being made. */
export function RefreshWhile({ active, ms = 3000 }: { active: boolean; ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), ms);
    return () => clearInterval(t);
  }, [active, ms, router]);
  return null;
}
