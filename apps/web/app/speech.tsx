"use client";
import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, Square } from "lucide-react";

export function usePlayback(thread: string) {
  const [available, enable] = useState(false),
    [muted, mute] = useState(false),
    [language, select] = useState("auto"),
    [playing, set] = useState<number>(),
    [error, fail] = useState("");
  const ref = useRef<SpeechSynthesisUtterance | null>(null);
  function stop() {
    if (ref.current) {
      ref.current = null;
      window.speechSynthesis.cancel();
    }
    set(undefined);
  }
  useEffect(() => {
    enable(
      typeof window.speechSynthesis?.speak === "function" &&
        typeof window.SpeechSynthesisUtterance === "function",
    );
    set(undefined);
    fail("");
    return () => {
      if (ref.current) {
        ref.current = null;
        window.speechSynthesis.cancel();
      }
    };
  }, [thread]);
  function play(index: number, text: string) {
    stop();
    fail("");
    if (!available || muted || index === playing) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang =
      language === "auto"
        ? /[\u0900-\u097f]|\b(aap|hai|hain|kya|nahi|chahiye|rupaye)\b/i.test(
            text,
          )
          ? "hi-IN"
          : "en-IN"
        : language;
    u.onend = () => {
      if (ref.current === u) {
        ref.current = null;
        set(undefined);
      }
    };
    u.onerror = () => {
      if (ref.current === u) {
        fail("Audio unavailable. Try another voice or read the reply.");
        stop();
      }
    };
    ref.current = u;
    set(index);
    try {
      window.speechSynthesis.speak(u);
    } catch {
      stop();
      fail("Speech unavailable on this device.");
    }
  }
  function controls(index: number, text: string, latest: boolean) {
    if (!available) return null;
    const active = playing === index;
    return (
      <div className="audio">
        <button
          type="button"
          aria-label={active ? "Stop speech" : "Read aloud"}
          disabled={muted}
          onClick={() => play(index, text)}
        >
          {active ? <Square /> : <Volume2 />}
          {active ? "Stop" : "Listen"}
        </button>
        {latest && (
          <>
            <select
              aria-label="Playback language"
              value={language}
              onChange={(e) => {
                stop();
                select(e.target.value);
              }}
            >
              <option value="auto">Auto</option>
              <option value="en-IN">English</option>
              <option value="hi-IN">हिन्दी</option>
            </select>
            <button
              type="button"
              aria-label={muted ? "Enable speech" : "Mute speech"}
              onClick={() => {
                stop();
                mute(!muted);
              }}
            >
              <VolumeX />
              {muted ? "Unmute" : "Mute"}
            </button>
            {error && <small role="alert">{error}</small>}
          </>
        )}
      </div>
    );
  }
  return { stop, controls };
}
