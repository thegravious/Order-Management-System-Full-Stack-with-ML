import React, { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

const STORAGE_KEY = "oms_admin_ocr_provider";

export default function AdminOcrSwitch({
  value,
  onChange,
  defaultProvider = "gemini",
  className = "",
}) {
  const { isAdmin, initializing } = useAuth();

  const [internalProvider, setInternalProvider] = useState(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "custom" || saved === "gemini") return saved;
    } catch {
      // Ignore storage read errors
    }
    return defaultProvider === "custom" ? "custom" : "gemini";
  });

  const activeProvider =
    value === "custom" || value === "gemini" ? value : internalProvider;
  const isCustom = activeProvider === "custom";

  useEffect(() => {
    if (initializing || !isAdmin) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, activeProvider);
    } catch {
      // Ignore storage write errors
    }
  }, [initializing, isAdmin, activeProvider]);

  if (initializing || !isAdmin) {
    return null;
  }

  const selectProvider = (nextProvider) => {
    if (nextProvider !== "gemini" && nextProvider !== "custom") return;
    if (nextProvider === activeProvider) return;

    setInternalProvider(nextProvider);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextProvider);
    } catch {
      // Ignore storage write errors
    }

    if (typeof onChange === "function") {
      onChange(nextProvider);
    }
  };

  const toggleProvider = () => {
    selectProvider(isCustom ? "gemini" : "custom");
  };

  return (
    <section
      aria-label="Admin OCR Engine Override"
      className={`relative overflow-hidden rounded-2xl border-2 p-4 transition-all duration-300 ${
        isCustom
          ? "border-amber-400 bg-gradient-to-r from-zinc-950 via-amber-950/50 to-orange-950/60 text-white shadow-[0_0_32px_rgba(245,158,11,0.35)]"
          : "border-indigo-400 bg-gradient-to-r from-slate-950 via-indigo-950/60 to-cyan-950/50 text-white shadow-[0_0_28px_rgba(99,102,241,0.28)]"
      } ${className}`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2.5">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex h-3 w-3 rounded-full animate-ping ${
              isCustom ? "bg-amber-400" : "bg-cyan-400"
            }`}
          />
          <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-black tracking-widest uppercase text-white">
            ADMIN OVERRIDE
          </span>
          <span className="text-xs font-semibold tracking-wide text-white/80">
            OCR Engine Selector (Staff Hidden)
          </span>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-extrabold tracking-wider uppercase ${
            isCustom
              ? "bg-amber-400 text-zinc-950 shadow-sm shadow-amber-300/60"
              : "bg-cyan-400 text-slate-950 shadow-sm shadow-cyan-300/60"
          }`}
        >
          ACTIVE: {isCustom ? "CUSTOM ML (PADDLEOCR)" : "GEMINI VISION"}
        </span>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-lg font-black tracking-tight sm:text-xl">
            {isCustom
              ? "LOCAL CUSTOM ML PIPELINE ENGAGED"
              : "GEMINI CLOUD VISION ENGAGED"}
          </div>
          <p className="mt-0.5 text-xs text-white/75 sm:text-sm">
            {isCustom
              ? "Routing slip extraction through OpenCV + PaddleOCR + RapidFuzz parser."
              : "Routing slip extraction through Gemini vision structured extraction."}
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-center">
          <button
            type="button"
            onClick={() => selectProvider("gemini")}
            className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-extrabold tracking-wider uppercase transition-all duration-200 ${
              !isCustom
                ? "scale-105 bg-cyan-400 text-slate-950 ring-2 ring-white/80"
                : "bg-white/10 text-white/60 hover:bg-white/20 hover:text-white"
            }`}
          >
            Gemini
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={isCustom}
            aria-label="Toggle between Gemini OCR and Custom ML OCR"
            onClick={toggleProvider}
            className={`group relative flex h-11 w-24 cursor-pointer items-center rounded-full border-2 p-1 transition-all duration-300 focus:outline-none focus:ring-4 ${
              isCustom
                ? "border-amber-300 bg-amber-500/30 focus:ring-amber-400/40"
                : "border-cyan-300 bg-cyan-500/25 focus:ring-cyan-400/40"
            }`}
          >
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-black transition-all duration-300 ${
                isCustom
                  ? "translate-x-12 bg-amber-400 text-zinc-950 shadow-[0_0_16px_rgba(251,191,36,0.95)]"
                  : "translate-x-0 bg-cyan-400 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.95)]"
              }`}
            >
              {isCustom ? "ML" : "AI"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => selectProvider("custom")}
            className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-extrabold tracking-wider uppercase transition-all duration-200 ${
              isCustom
                ? "scale-105 bg-amber-400 text-zinc-950 ring-2 ring-white/80"
                : "bg-white/10 text-white/60 hover:bg-white/20 hover:text-white"
            }`}
          >
            Custom ML
          </button>
        </div>
      </div>
    </section>
  );
}