"use client";
import { useCallback, useEffect, useRef, useState } from "react";

interface Recognition extends EventTarget { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
type Ctor = new () => Recognition;
const ctor = () => (typeof window === "undefined" ? undefined : ((window as unknown as { SpeechRecognition?: Ctor }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: Ctor }).webkitSpeechRecognition));

/** Speech to text with the browser's own engine. Nothing is recorded or kept by Twiggy. */
export function useListening(lang: string, onText: (text: string, final: boolean) => void, onError: (message: string) => void) {
  const [supported, setSupported] = useState(false), [listening, setListening] = useState(false);
  const active = useRef<Recognition | null>(null);
  useEffect(() => { setSupported(!!ctor()); return () => active.current?.abort(); }, []);
  const toggle = useCallback(() => {
    if (active.current) return active.current.stop();
    const C = ctor(); if (!C) return;
    const r = new C(); r.lang = lang; r.interimResults = true; r.continuous = false;
    r.onresult = (e) => { const all = Array.from(e.results); onText(all.map((x) => x[0]!.transcript).join(""), all.at(-1)!.isFinal); };
    r.onerror = (e) => { if (e.error === "not-allowed") onError("The microphone is blocked. Allow it in your browser, or type instead."); else if (e.error === "no-speech") onError("I didn't hear anything. Tap the microphone and try again."); else if (e.error !== "aborted") onError("Voice isn't working right now. Type instead."); };
    r.onend = () => { active.current = null; setListening(false); };
    active.current = r; setListening(true); r.start();
  }, [lang, onText, onError]);
  return { supported, listening, toggle };
}
export function speak(text: string, lang: string) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replaceAll("₹", " rupees ").replace(/TWG-\w+/g, "")); u.lang = lang;
  const voice = speechSynthesis.getVoices().find((v) => v.lang === lang) ?? speechSynthesis.getVoices().find((v) => v.lang.startsWith(lang.slice(0, 2)));
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}
