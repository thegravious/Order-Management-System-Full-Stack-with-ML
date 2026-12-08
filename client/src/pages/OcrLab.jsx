import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";

const STORAGE_KEY = "oms_admin_ocr_provider";
const TRANSITION_DURATION = 1900;

function getInitialOcrProvider() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "custom" || saved === "gemini") return saved;
  } catch {
    // Ignore storage read errors
  }
  return "gemini";
}

function resolveSourceBadge(row, fallbackProvider, engineName) {
  if (row?._manual) {
    return { label: "MANUAL", tone: "manual" };
  }
  const provider = String(row?.provider || fallbackProvider || "").toLowerCase();
  const engine = String(row?.ocr?.modelUsed || engineName || "").toLowerCase();
  if (provider === "custom" || engine.includes("paddle")) {
    return { label: "CUSTOM ML", tone: "custom" };
  }
  return { label: "AI · GEMINI", tone: "gemini" };
}

function normalizeRowForEditor(item = {}, fallbackProvider = "gemini", engineName = "") {
  const unitRaw = String(
    item.pieceOrBundle ?? item.unit ?? "Bundle"
  ).trim();
  const pieceOrBundle = /piece|pcs|pc/i.test(unitRaw) ? "Piece" : "Bundle";

  const dimensions = String(item.dimensions ?? item.size ?? "")
    .replace(/\s*\*\s*/g, "X")
    .replace(/\s*x\s*/g, "X")
    .replace(/"/g, "")
    .replace(/\s+mm\b/gi, "MM")
    .trim();

  const productDescription = String(
    item.productDescription ?? item.description ?? ""
  ).trim();

  const orderedQty = Number(item.orderedQty ?? item.quantity ?? 0) || 0;
  const dispatchedQty = Number(item.dispatchedQty ?? 0) || 0;
  const type = String(item.type ?? "Foam").trim();
  const density = String(item.density ?? "")
    .replace(/p$/i, "")
    .trim();

  const isManual = Boolean(item._manual);

  return {
    pieceOrBundle,
    dimensions,
    productDescription,
    orderedQty,
    dispatchedQty,
    type,
    density,
    _manual: isManual,
    sourceBadge: resolveSourceBadge(
      { ...item, _manual: isManual },
      fallbackProvider,
      engineName
    ),
  };
}

const SIDES = {
  gemini: {
    name: "GEMINI",
    sub: "VISION CLOUD AI",
    description: "Multimodal intelligence. Cloud-powered recognition.",
    number: "01",
    category: "ARTIFICIAL INTELLIGENCE",
    traits: [
      "Multimodal vision extraction",
      "Cloud-based processing",
      "Intelligent slip recognition",
    ],
    accent: "#ffffff",
    tag: "NEURAL ENGINE",
    action: "INITIALIZE AI ENGINE",
  },
  custom: {
    name: "CUSTOM ML",
    sub: "PADDLEOCR FORGE",
    description: "Local intelligence. Precision-driven extraction.",
    number: "02",
    category: "LOCAL MACHINE LEARNING",
    traits: [
      "PaddleOCR + OpenCV + RapidFuzz",
      "Local Python FastAPI service",
      "Custom slip parsing",
    ],
    accent: "#a3a3a3",
    tag: "PRECISION ENGINE",
    action: "INITIALIZE LOCAL ENGINE",
  },
};

function NeuralCore({ active = false }) {
  const particles = useMemo(
    () =>
      Array.from({ length: 32 }, (_, i) => ({
        id: i,
        angle: (i / 32) * 360,
        radius: 105 + (i % 5) * 13,
        size: 2 + (i % 3),
        delay: (i * 0.13) % 3,
      })),
    []
  );

  return (
    <div className={`ocr-neural-core ${active ? "is-active" : ""}`}>
      <div className="ocr-core-orbit orbit-one" />
      <div className="ocr-core-orbit orbit-two" />
      <div className="ocr-core-orbit orbit-three" />

      <div className="ocr-core-particles">
        {particles.map((particle) => (
          <span
            key={particle.id}
            className="ocr-core-particle"
            style={{
              "--angle": `${particle.angle}deg`,
              "--radius": `${particle.radius}px`,
              "--size": `${particle.size}px`,
              "--delay": `${particle.delay}s`,
            }}
          />
        ))}
      </div>

      <svg
        viewBox="0 0 240 240"
        className="h-full w-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="ocrCoreGradient">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="35%" stopColor="#d4d4d4" stopOpacity=".85" />
            <stop offset="100%" stopColor="#525252" stopOpacity=".05" />
          </radialGradient>

          <filter id="ocrCoreGlow">
            <feGaussianBlur stdDeviation="7" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g className="ocr-core-rotation" filter="url(#ocrCoreGlow)">
          <circle
            cx="120"
            cy="120"
            r="78"
            fill="none"
            stroke="white"
            strokeWidth=".7"
            strokeDasharray="3 8"
          />
          <circle
            cx="120"
            cy="120"
            r="63"
            fill="none"
            stroke="#a3a3a3"
            strokeWidth="1"
            strokeDasharray="20 12"
          />

          <path
            d="M120 24 L196 120 L120 216 L44 120 Z"
            fill="none"
            stroke="white"
            strokeWidth=".8"
            opacity=".5"
          />

          <path
            d="M120 42 L181 120 L120 198 L59 120 Z"
            fill="none"
            stroke="#d4d4d4"
            strokeWidth="1"
            opacity=".65"
          />

          <circle
            cx="120"
            cy="120"
            r="39"
            fill="url(#ocrCoreGradient)"
            opacity=".9"
          />

          <circle cx="120" cy="120" r="23" fill="white" opacity=".13" />
          <circle cx="120" cy="120" r="9" fill="white" />

          <path
            d="M120 8 V48 M120 192 V232 M8 120 H48 M192 120 H232"
            stroke="white"
            strokeWidth="1"
            opacity=".8"
          />
        </g>
      </svg>

      <div className="ocr-core-label">
        <span>NEURAL PROCESSOR</span>
        <span className="ocr-core-status">
          {active ? "ACTIVE" : "STANDBY"}
        </span>
      </div>
    </div>
  );
}

function IndustrialVisual({ active = false }) {
  return (
    <div className={`ocr-industrial ${active ? "is-active" : ""}`}>
      <div className="ocr-industrial-grid" />

      <div className="ocr-industrial-frame frame-one" />
      <div className="ocr-industrial-frame frame-two" />
      <div className="ocr-industrial-frame frame-three" />

      <div className="ocr-industrial-center">
        <svg viewBox="0 0 220 220" className="h-full w-full">
          <circle
            cx="110"
            cy="110"
            r="85"
            fill="none"
            stroke="white"
            strokeWidth=".8"
            strokeDasharray="2 7"
          />

          <circle
            cx="110"
            cy="110"
            r="65"
            fill="none"
            stroke="#a3a3a3"
            strokeWidth="1.2"
          />

          <circle
            cx="110"
            cy="110"
            r="43"
            fill="none"
            stroke="white"
            strokeWidth="1"
            strokeDasharray="5 4"
          />

          <path
            d="M110 15 V205 M15 110 H205"
            stroke="white"
            strokeWidth=".7"
            opacity=".7"
          />

          <path
            d="M45 45 L175 175 M175 45 L45 175"
            stroke="#737373"
            strokeWidth=".7"
          />

          <rect
            x="88"
            y="88"
            width="44"
            height="44"
            fill="none"
            stroke="white"
            strokeWidth="1.5"
            transform="rotate(45 110 110)"
          />

          <circle cx="110" cy="110" r="8" fill="white" />

          {[
            [110, 25],
            [195, 110],
            [110, 195],
            [25, 110],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3" fill="white" />
          ))}
        </svg>
      </div>

      <div className="ocr-industrial-scan" />

      <div className="ocr-industrial-coordinates">
        <span>X: 00.284</span>
        <span>Y: 01.092</span>
        <span>Z: 00.512</span>
      </div>

      <div className="ocr-industrial-label">PRECISION CONTROL SYSTEM</div>
    </div>
  );
}

function ModeVisual({ side, active }) {
  if (side === "gemini") {
    return <NeuralCore active={active} />;
  }
  return <IndustrialVisual active={active} />;
}

function EngineCard({ side, selected, onPick }) {
  const config = SIDES[side];

  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      className={`ocr-engine-card ${selected ? "ocr-engine-selected" : ""}`}
    >
      <div className="ocr-card-top">
        <div className="ocr-card-number">ENGINE / {config.number}</div>
        <div className={`ocr-card-status ${selected ? "status-active" : ""}`}>
          <span />
          {selected ? "ACTIVE ENGINE" : "STANDBY"}
        </div>
      </div>

      <div className="ocr-card-visual">
        <ModeVisual side={side} active={selected} />
      </div>

      <div className="ocr-card-content">
        <div className="ocr-card-category">{config.category}</div>
        <h2 className="ocr-engine-title">{config.name}</h2>
        <div className="ocr-engine-subtitle">{config.sub}</div>
        <p className="ocr-engine-description">{config.description}</p>

        <div className="ocr-engine-traits">
          {config.traits.map((trait, index) => (
            <div className="ocr-trait" key={trait}>
              <span>0{index + 1}</span>
              {trait}
            </div>
          ))}
        </div>
      </div>

      <div className="ocr-card-bottom">
        <span>{config.tag}</span>
        <span className="ocr-card-arrow">
          {selected ? "SELECTED" : "SELECT ENGINE ↗"}
        </span>
      </div>

      <div className="ocr-card-corner corner-tl" />
      <div className="ocr-card-corner corner-br" />
    </button>
  );
}

function TransitionOverlay({ transition }) {
  if (!transition) return null;

  const config = SIDES[transition.side];
  const isGemini = transition.side === "gemini";

  return (
    <div key={transition.id} className="ocr-transition" aria-hidden="true">
      <div className="ocr-transition-vignette" />
      <div className="ocr-transition-grid" />
      <div className="ocr-transition-flash" />
      <div className="ocr-transition-beam beam-one" />
      <div className="ocr-transition-beam beam-two" />

      <div className="ocr-transition-core">
        {isGemini ? <NeuralCore active /> : <IndustrialVisual active />}
      </div>

      <div className="ocr-transition-particles">
        {Array.from({ length: 65 }, (_, i) => (
          <span
            key={i}
            style={{
              "--particle-angle": `${(i * 137.5) % 360}deg`,
              "--particle-distance": `${150 + (i % 8) * 45}px`,
              "--particle-delay": `${(i % 15) * 0.025}s`,
              "--particle-size": `${1 + (i % 3)}px`,
            }}
          />
        ))}
      </div>

      <div className="ocr-transition-rings">
        <span />
        <span />
        <span />
      </div>

      <div className="ocr-transition-copy">
        <div className="ocr-transition-eyebrow">
          SYSTEM RECONFIGURATION // {config.number}
        </div>
        <h2>{config.name}</h2>
        <div className="ocr-transition-subtitle">{config.sub}</div>
        <div className="ocr-transition-progress">
          <span />
        </div>
        <div className="ocr-transition-footer">
          {isGemini
            ? "INITIALIZING NEURAL INTELLIGENCE"
            : "CALIBRATING PRECISION SYSTEM"}
        </div>
      </div>
    </div>
  );
}

export default function OcrLab() {
  const { isAdmin, initializing } = useAuth();

  const [ocrProvider, setOcrProvider] = useState(getInitialOcrProvider);
  const [slipFile, setSlipFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [zoom, setZoom] = useState(1);
  const [extracting, setExtracting] = useState(false);
  const [ocrResult, setOcrResult] = useState(null);
  const [editableRows, setEditableRows] = useState([]);
  const [transition, setTransition] = useState(null);

  const timer = useRef(null);

  const isCustom = ocrProvider === "custom";
  const config = SIDES[ocrProvider];

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, ocrProvider);
    } catch {
      // Ignore storage errors
    }
  }, [ocrProvider]);

  useEffect(() => {
    if (!slipFile) {
      setPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(slipFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [slipFile]);

  useEffect(() => {
    return () => clearTimeout(timer.current);
  }, []);

  function pick(next) {
    if (next !== "gemini" && next !== "custom") return;
    if (next === ocrProvider) return;

    clearTimeout(timer.current);
    setOcrProvider(next);
    setTransition({ side: next, id: Date.now() });

    timer.current = setTimeout(() => {
      setTransition(null);
    }, TRANSITION_DURATION);
  }

  function handleFileChange(event) {
    setSlipFile(event.target.files?.[0] || null);
    setOcrResult(null);
    setEditableRows([]);
    setZoom(1);
  }

  function updateRowField(rowIndex, field, value) {
    setEditableRows((prev) =>
      prev.map((row, idx) =>
        idx === rowIndex ? { ...row, [field]: value } : row
      )
    );
  }

  function addEmptyRow() {
    setEditableRows((prev) => [
      ...prev,
      {
        pieceOrBundle: "Bundle",
        dimensions: "",
        productDescription: "",
        orderedQty: 0,
        dispatchedQty: 0,
        type: "Foam",
        density: "",
        _manual: true,
        sourceBadge: { label: "MANUAL", tone: "manual" },
      },
    ]);
  }

  function removeRow(rowIndex) {
    setEditableRows((prev) => prev.filter((_, idx) => idx !== rowIndex));
  }

  async function handleExtractSlip(event) {
    event.preventDefault();

    if (!slipFile) {
      toast.error("Please select a slip image first.");
      return;
    }

    setExtracting(true);

    try {
      const formData = new FormData();
      formData.append("image", slipFile);
      formData.append("ocrProvider", ocrProvider);

      const response = await fetch("/api/ocr/extract", {
        method: "POST",
        body: formData,
        headers: {
          "x-ocr-provider": ocrProvider,
        },
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.message || "Failed to extract slip");
      }

      const sourceItems =
        Array.isArray(data?.items) && data.items.length > 0
          ? data.items
          : Array.isArray(data?.rows)
            ? data.rows
            : [];

      const activeProvider = data?.provider || ocrProvider;
      const engineName = data?.engine || "";

      setOcrResult(data);
      setEditableRows(
        sourceItems.map((item) =>
          normalizeRowForEditor(item, activeProvider, engineName)
        )
      );

      toast.success(
        `Extracted via ${
          activeProvider === "custom"
            ? "Custom ML (PaddleOCR)"
            : "Gemini Vision"
        }`
      );
    } catch (err) {
      toast.error(err?.message || "OCR extraction failed");
    } finally {
      setExtracting(false);
    }
  }

  if (initializing) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        Loading admin OCR control room...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 text-rose-200">
          Admin privileges required to access OCR Engine Control.
        </div>
      </div>
    );
  }

  return (
    <div className="ocr-lab relative isolate w-full">
      <style>{`
        .ocr-lab {
          --ocr-white: #ffffff;
          --ocr-silver: #a3a3a3;
          --ocr-muted: #737373;
          --ocr-line: rgba(255,255,255,.12);
          --ocr-background: #050505;
          min-height: 100%;
          color: white;
          background: #050505;
          overflow: hidden;
          font-family: Inter, ui-sans-serif, system-ui, sans-serif;
        }

        .ocr-lab * {
          box-sizing: border-box;
        }

        .ocr-lab button {
          -webkit-tap-highlight-color: transparent;
        }

        .ocr-lab button:focus-visible,
        .ocr-lab input:focus-visible,
        .ocr-lab select:focus-visible {
          outline: 2px solid white;
          outline-offset: 2px;
        }

        .ocr-background {
          position: absolute;
          inset: 0;
          pointer-events: none;
          background:
            radial-gradient(ellipse at 50% 0%, rgba(255,255,255,.09), transparent 55%),
            radial-gradient(ellipse at 50% 100%, rgba(255,255,255,.035), transparent 55%),
            #050505;
        }

        .ocr-background::before {
          content: "";
          position: absolute;
          inset: 0;
          opacity: .16;
          background-image:
            linear-gradient(rgba(255,255,255,.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,.04) 1px, transparent 1px);
          background-size: 60px 60px;
          mask-image: linear-gradient(to bottom, black, transparent 90%);
        }

        .ocr-background::after {
          content: "";
          position: absolute;
          inset: 0;
          opacity: .15;
          background-image: radial-gradient(#fff .5px, transparent .5px);
          background-size: 5px 5px;
          pointer-events: none;
        }

        .ocr-header {
          position: relative;
          z-index: 2;
          max-width: 1100px;
          margin: auto;
          padding: 48px 24px 25px;
          text-align: center;
        }

        .ocr-overline {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          color: #a3a3a3;
          font-family: monospace;
          font-size: 10px;
          letter-spacing: .28em;
        }

        .ocr-overline::before,
        .ocr-overline::after {
          content: "";
          width: 35px;
          height: 1px;
          background: rgba(255,255,255,.35);
        }

        .ocr-header h1 {
          margin: 20px 0 0;
          font-size: clamp(38px, 7vw, 76px);
          line-height: .94;
          font-weight: 900;
          letter-spacing: -.075em;
          text-transform: uppercase;
          background: linear-gradient(180deg, #ffffff 5%, #d4d4d4 45%, #737373 100%);
          color: transparent;
          background-clip: text;
          -webkit-background-clip: text;
        }

        .ocr-header-description {
          margin-top: 15px;
          color: #737373;
          font-size: 12px;
          letter-spacing: .12em;
        }

        .ocr-header-meta {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 22px;
          margin-top: 26px;
          color: #737373;
          font: 10px monospace;
          letter-spacing: .13em;
        }

        .ocr-live-indicator {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          color: #d4d4d4;
        }

        .ocr-live-indicator span {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: white;
          box-shadow: 0 0 10px white;
          animation: ocrLivePulse 2s infinite;
        }

        .ocr-selector-section {
          position: relative;
          z-index: 2;
          max-width: 1200px;
          margin: auto;
          padding: 15px 24px 35px;
        }

        .ocr-selector-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 17px;
        }

        .ocr-selector-heading h2 {
          font: 10px monospace;
          letter-spacing: .2em;
          color: #a3a3a3;
          text-transform: uppercase;
        }

        .ocr-selector-heading span {
          font: 10px monospace;
          color: #525252;
        }

        .ocr-engine-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 15px;
          align-items: stretch;
        }

        .ocr-engine-card {
          position: relative;
          display: flex;
          flex-direction: column;
          min-width: 0;
          min-height: 540px;
          overflow: hidden;
          padding: 24px;
          text-align: left;
          color: white;
          background: linear-gradient(150deg, rgba(255,255,255,.055), transparent 50%), #090909;
          border: 1px solid rgba(255,255,255,.12);
          cursor: pointer;
          isolation: isolate;
          transition: border-color .45s ease, background .45s ease, transform .45s cubic-bezier(.2,.8,.2,1), box-shadow .45s ease;
        }

        .ocr-engine-card:hover {
          border-color: rgba(255,255,255,.4);
          background-color: #101010;
          transform: translateY(-4px);
        }

        .ocr-engine-card.ocr-engine-selected {
          border-color: rgba(255,255,255,.85);
          background: radial-gradient(ellipse at 50% 35%, rgba(255,255,255,.09), transparent 65%), #0a0a0a;
          box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 20px 70px rgba(0,0,0,.6), inset 0 0 60px rgba(255,255,255,.025);
        }

        .ocr-engine-card::before {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 1px;
          background: linear-gradient(90deg, transparent, white, transparent);
          opacity: 0;
          transition: opacity .4s;
        }

        .ocr-engine-selected::before {
          opacity: .8;
        }

        .ocr-card-top,
        .ocr-card-bottom {
          position: relative;
          z-index: 3;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
        }

        .ocr-card-number {
          color: #737373;
          font: 10px monospace;
          letter-spacing: .18em;
        }

        .ocr-card-status {
          display: flex;
          align-items: center;
          gap: 7px;
          color: #525252;
          font: 9px monospace;
          letter-spacing: .1em;
        }

        .ocr-card-status span {
          width: 6px;
          height: 6px;
          border: 1px solid #737373;
          border-radius: 50%;
        }

        .ocr-card-status.status-active {
          color: white;
        }

        .ocr-card-status.status-active span {
          background: white;
          border-color: white;
          box-shadow: 0 0 10px white;
        }

        .ocr-card-visual {
          position: relative;
          display: flex;
          justify-content: center;
          align-items: center;
          height: 265px;
          margin: 5px 0;
          overflow: hidden;
        }

        .ocr-card-content {
          position: relative;
          z-index: 2;
          margin-top: auto;
        }

        .ocr-card-category {
          color: #737373;
          font: 9px monospace;
          letter-spacing: .22em;
        }

        .ocr-engine-title {
          margin: 9px 0 0;
          font-size: clamp(30px, 4vw, 48px);
          font-weight: 900;
          line-height: .95;
          letter-spacing: -.065em;
        }

        .ocr-engine-subtitle {
          margin-top: 7px;
          color: #a3a3a3;
          font: 10px monospace;
          letter-spacing: .2em;
        }

        .ocr-engine-description {
          margin-top: 17px;
          color: #a3a3a3;
          font-size: 12px;
          line-height: 1.6;
        }

        .ocr-engine-traits {
          display: grid;
          gap: 10px;
          margin-top: 20px;
        }

        .ocr-trait {
          display: flex;
          align-items: center;
          gap: 12px;
          color: #d4d4d4;
          font-size: 11px;
        }

        .ocr-trait span {
          color: #525252;
          font: 9px monospace;
        }

        .ocr-card-bottom {
          position: relative;
          z-index: 2;
          margin-top: 25px;
          padding-top: 15px;
          border-top: 1px solid rgba(255,255,255,.1);
          color: #737373;
          font: 9px monospace;
          letter-spacing: .1em;
        }

        .ocr-card-arrow {
          color: white;
          transition: transform .3s;
        }

        .ocr-engine-card:hover .ocr-card-arrow {
          transform: translateX(4px);
        }

        .ocr-card-corner {
          position: absolute;
          width: 12px;
          height: 12px;
          opacity: .5;
          transition: opacity .4s;
        }

        .corner-tl {
          top: 0;
          left: 0;
          border-top: 1px solid white;
          border-left: 1px solid white;
        }

        .corner-br {
          right: 0;
          bottom: 0;
          border-right: 1px solid white;
          border-bottom: 1px solid white;
        }

        .ocr-engine-selected .ocr-card-corner {
          opacity: 1;
        }

        .ocr-neural-core {
          position: relative;
          width: 215px;
          height: 215px;
          display: flex;
          align-items: center;
          justify-content: center;
          filter: drop-shadow(0 0 25px rgba(255,255,255,.12));
          transition: filter .5s;
        }

        .ocr-neural-core.is-active {
          filter: drop-shadow(0 0 35px rgba(255,255,255,.28));
        }

        .ocr-core-orbit {
          position: absolute;
          inset: 12px;
          border: 1px solid rgba(255,255,255,.3);
          border-radius: 50%;
        }

        .orbit-one {
          animation: ocrOrbit 22s linear infinite;
          border-style: dashed;
        }

        .orbit-two {
          inset: 29px;
          border-color: rgba(255,255,255,.18);
          animation: ocrOrbitReverse 16s linear infinite;
        }

        .orbit-three {
          inset: 48px;
          border-style: dotted;
          animation: ocrOrbit 12s linear infinite;
        }

        .ocr-core-particles {
          position: absolute;
          inset: 0;
          animation: ocrOrbit 20s linear infinite;
        }

        .ocr-core-particle {
          position: absolute;
          top: 50%;
          left: 50%;
          width: var(--size);
          height: var(--size);
          border-radius: 50%;
          background: white;
          box-shadow: 0 0 9px white;
          transform: rotate(var(--angle)) translateX(var(--radius));
          animation: ocrParticlePulse 2s ease-in-out infinite;
          animation-delay: var(--delay);
        }

        .ocr-core-label {
          position: absolute;
          bottom: -17px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          color: #737373;
          font: 8px monospace;
          letter-spacing: .2em;
        }

        .ocr-core-status {
          color: white;
        }

        .ocr-core-rotation {
          transform-origin: 120px 120px;
          animation: ocrCoreRotate 30s linear infinite;
        }

        .ocr-industrial {
          position: relative;
          width: 230px;
          height: 230px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .ocr-industrial-grid {
          position: absolute;
          inset: 0;
          background-image:
            linear-gradient(rgba(255,255,255,.12) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,.12) 1px, transparent 1px);
          background-size: 19px 19px;
          mask-image: radial-gradient(circle, black, transparent 75%);
        }

        .ocr-industrial-frame {
          position: absolute;
          border: 1px solid rgba(255,255,255,.35);
          transform: rotate(45deg);
        }

        .frame-one {
          width: 150px;
          height: 150px;
          animation: ocrFrameRotate 22s linear infinite;
        }

        .frame-two {
          width: 115px;
          height: 115px;
          border-style: dashed;
          animation: ocrFrameRotateReverse 16s linear infinite;
        }

        .frame-three {
          width: 80px;
          height: 80px;
          animation: ocrFrameRotate 10s linear infinite;
        }

        .ocr-industrial-center {
          position: relative;
          z-index: 2;
          width: 185px;
          height: 185px;
          filter: drop-shadow(0 0 14px rgba(255,255,255,.15));
        }

        .ocr-industrial-scan {
          position: absolute;
          z-index: 4;
          left: 5%;
          right: 5%;
          height: 1px;
          top: 15%;
          background: white;
          box-shadow: 0 0 12px white;
          opacity: .65;
          animation: ocrIndustrialScan 4s ease-in-out infinite;
        }

        .ocr-industrial-coordinates {
          position: absolute;
          top: 3px;
          left: 0;
          display: flex;
          gap: 10px;
          color: #737373;
          font: 8px monospace;
        }

        .ocr-industrial-label {
          position: absolute;
          bottom: 0;
          color: #a3a3a3;
          font: 8px monospace;
          letter-spacing: .16em;
        }

        .ocr-console {
          position: relative;
          z-index: 2;
          width: min(96%, 1360px);
          margin: 0 auto 55px;
          padding: 24px;
          border: 1px solid rgba(255,255,255,.17);
          background: linear-gradient(135deg, rgba(255,255,255,.055), rgba(255,255,255,.012));
          box-shadow: 0 25px 70px rgba(0,0,0,.4);
        }

        .ocr-console-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 15px;
          margin-bottom: 23px;
        }

        .ocr-console-title {
          font-size: 13px;
          font-weight: 800;
          letter-spacing: .08em;
          text-transform: uppercase;
        }

        .ocr-console-subtitle {
          margin-top: 5px;
          color: #737373;
          font: 9px monospace;
          letter-spacing: .12em;
        }

        .ocr-console-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .ocr-switch-group {
          display: inline-flex;
          border: 1px solid rgba(255,255,255,.22);
          background: rgba(0,0,0,.55);
        }

        .ocr-switch-btn {
          padding: 7px 12px;
          border: 0;
          background: transparent;
          color: #a3a3a3;
          font: 10px monospace;
          letter-spacing: .1em;
          cursor: pointer;
          transition: background .2s, color .2s;
        }

        .ocr-switch-btn.is-selected {
          background: #ffffff;
          color: #050505;
          font-weight: 800;
        }

        .ocr-console-engine {
          padding: 7px 11px;
          border: 1px solid rgba(255,255,255,.2);
          color: white;
          font: 9px monospace;
          letter-spacing: .1em;
        }

        .ocr-console-body {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 20px;
        }

        .ocr-file-area {
          flex: 1;
          min-width: 0;
        }

        .ocr-file-label {
          display: block;
          margin-bottom: 10px;
          color: #a3a3a3;
          font: 10px monospace;
          letter-spacing: .15em;
          text-transform: uppercase;
        }

        .ocr-file-input {
          width: 100%;
          min-height: 44px;
          padding: 8px;
          border: 1px solid rgba(255,255,255,.16);
          background: rgba(0,0,0,.5);
          color: #d4d4d4;
          font-size: 11px;
        }

        .ocr-file-input::file-selector-button {
          margin-right: 12px;
          padding: 8px 13px;
          border: 0;
          background: white;
          color: black;
          font-size: 10px;
          font-weight: 800;
          cursor: pointer;
          transition: background .2s;
        }

        .ocr-file-input::file-selector-button:hover {
          background: #d4d4d4;
        }

        .ocr-run-button {
          min-height: 44px;
          padding: 0 25px;
          border: 1px solid white;
          background: white;
          color: black;
          font-size: 10px;
          font-weight: 900;
          letter-spacing: .13em;
          cursor: pointer;
          transition: all .25s;
          white-space: nowrap;
        }

        .ocr-run-button:hover:not(:disabled) {
          background: #d4d4d4;
          transform: translateY(-2px);
          box-shadow: 0 10px 30px rgba(255,255,255,.1);
        }

        .ocr-run-button:active:not(:disabled) {
          transform: scale(.97);
        }

        .ocr-run-button:disabled {
          opacity: .35;
          cursor: not-allowed;
        }

        .ocr-workspace {
          display: flex;
          align-items: flex-start;
          gap: 20px;
          margin-top: 24px;
        }

        .ocr-slip-pane {
          flex: 0 0 auto;
          max-width: 100%;
          border: 1px solid rgba(255,255,255,.15);
          background: #090909;
          padding: 12px;
          overflow: auto;
        }

        .ocr-slip-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 10px;
          font: 10px monospace;
          color: #a3a3a3;
        }

        .ocr-zoom-btn {
          padding: 4px 9px;
          border: 1px solid rgba(255,255,255,.25);
          background: #141414;
          color: white;
          cursor: pointer;
        }

        .ocr-slip-img {
          width: calc(30vw * var(--slip-zoom, 1));
          height: auto;
          display: block;
          background: white;
        }

        .ocr-editor-pane {
          flex: 1;
          min-width: 0;
          border: 1px solid rgba(255,255,255,.15);
          background: #090909;
          padding: 14px;
          overflow-x: auto;
        }

        .ocr-editor-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 12px;
        }

        .ocr-add-btn {
          padding: 6px 12px;
          border: 1px solid rgba(255,255,255,.35);
          background: #161616;
          color: white;
          font: 10px monospace;
          cursor: pointer;
        }

        .ocr-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 12px;
        }

        .ocr-table th,
        .ocr-table td {
          border: 1px solid rgba(255,255,255,.12);
          padding: 6px;
          text-align: left;
        }

        .ocr-table th {
          color: #a3a3a3;
          font: 10px monospace;
          background: #0e0e0e;
        }

        .ocr-cell-input {
          width: 100%;
          min-width: 72px;
          padding: 5px 7px;
          border: 1px solid rgba(255,255,255,.18);
          background: #050505;
          color: white;
          font-size: 12px;
        }

        .ocr-badge {
          display: inline-block;
          padding: 2px 7px;
          border-radius: 4px;
          font: 9px monospace;
          font-weight: 700;
          letter-spacing: .06em;
          white-space: nowrap;
        }

        .ocr-badge.gemini {
          background: rgba(56,189,248,.16);
          border: 1px solid rgba(56,189,248,.4);
          color: #7dd3fc;
        }

        .ocr-badge.custom {
          background: rgba(167,139,250,.18);
          border: 1px solid rgba(167,139,250,.45);
          color: #ddd6fe;
        }

        .ocr-badge.manual {
          background: rgba(251,191,36,.16);
          border: 1px solid rgba(251,191,36,.4);
          color: #fde68a;
        }

        .ocr-del-btn {
          padding: 4px 8px;
          border: 1px solid rgba(248,113,113,.4);
          background: rgba(127,29,29,.25);
          color: #fecaca;
          font-size: 11px;
          cursor: pointer;
        }

        .ocr-footer {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          max-width: 1150px;
          margin: 0 auto;
          padding: 0 24px 25px;
          color: #525252;
          font: 9px monospace;
          letter-spacing: .13em;
        }

        .ocr-transition {
          position: fixed;
          z-index: 99999;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          isolation: isolate;
          pointer-events: none;
          background: #030303;
          animation: ocrTransitionExit 1.9s cubic-bezier(.7,0,.2,1) both;
        }

        .ocr-transition-vignette {
          position: absolute;
          inset: 0;
          background: radial-gradient(circle, transparent 5%, rgba(0,0,0,.3) 50%, #000 100%);
        }

        .ocr-transition-grid {
          position: absolute;
          inset: -50%;
          background-image:
            linear-gradient(rgba(255,255,255,.12) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,.12) 1px, transparent 1px);
          background-size: 55px 55px;
          transform: perspective(500px) rotateX(60deg) scale(1.5);
          opacity: 0;
          animation: ocrTransitionGrid 1.9s ease-out both;
        }

        .ocr-transition-flash {
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at center, white 0%, rgba(255,255,255,.35) 15%, transparent 60%);
          opacity: 0;
          animation: ocrTransitionFlash 1.9s ease-out both;
        }

        .ocr-transition-beam {
          position: absolute;
          left: -100%;
          width: 300%;
          height: 1px;
          background: white;
          box-shadow: 0 0 12px white, 0 0 35px white, 0 0 90px rgba(255,255,255,.7);
          opacity: 0;
        }

        .beam-one { animation: ocrBeamOne 1.9s ease-in-out both; }
        .beam-two { animation: ocrBeamTwo 1.9s ease-in-out both; }

        .ocr-transition-core {
          position: absolute;
          width: min(75vw, 480px);
          height: min(75vw, 480px);
          display: flex;
          align-items: center;
          justify-content: center;
          animation: ocrCoreReveal 1.9s cubic-bezier(.16,1,.3,1) both;
        }

        .ocr-transition-core .ocr-neural-core,
        .ocr-transition-core .ocr-industrial {
          transform: scale(1.3);
        }

        .ocr-transition-particles {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .ocr-transition-particles span {
          position: absolute;
          top: 50%;
          left: 50%;
          width: var(--particle-size);
          height: var(--particle-size);
          border-radius: 50%;
          background: white;
          box-shadow: 0 0 12px white;
          opacity: 0;
          animation: ocrParticleExplosion 1.9s cubic-bezier(.15,.7,.2,1) both;
          animation-delay: var(--particle-delay);
        }

        .ocr-transition-rings {
          position: absolute;
          top: 50%;
          left: 50%;
          width: 100px;
          height: 100px;
          transform: translate(-50%,-50%);
        }

        .ocr-transition-rings span {
          position: absolute;
          inset: 0;
          border: 1px solid rgba(255,255,255,.9);
          border-radius: 50%;
          animation: ocrRingExpand 1.6s cubic-bezier(.1,.7,.2,1) both;
        }

        .ocr-transition-rings span:nth-child(2) { animation-delay: .13s; }
        .ocr-transition-rings span:nth-child(3) { animation-delay: .26s; }

        .ocr-transition-copy {
          position: relative;
          z-index: 10;
          width: 100%;
          padding: 20px;
          text-align: center;
          animation: ocrCopyReveal 1.9s cubic-bezier(.16,1,.3,1) both;
        }

        .ocr-transition-eyebrow {
          color: #a3a3a3;
          font: 10px monospace;
          letter-spacing: .35em;
        }

        .ocr-transition-copy h2 {
          margin-top: 15px;
          color: white;
          font-size: clamp(38px, 9vw, 88px);
          font-weight: 950;
          line-height: .95;
          letter-spacing: -.075em;
          text-shadow: 0 0 50px rgba(255,255,255,.3);
        }

        .ocr-transition-subtitle {
          margin-top: 12px;
          color: #a3a3a3;
          font: 11px monospace;
          letter-spacing: .3em;
        }

        .ocr-transition-progress {
          width: min(240px, 65%);
          height: 1px;
          margin: 28px auto 14px;
          overflow: hidden;
          background: rgba(255,255,255,.2);
        }

        .ocr-transition-progress span {
          display: block;
          width: 100%;
          height: 100%;
          background: white;
          transform-origin: left;
          animation: ocrProgress 1.5s cubic-bezier(.6,0,.3,1) both;
        }

        .ocr-transition-footer {
          color: #737373;
          font: 9px monospace;
          letter-spacing: .22em;
        }

        @keyframes ocrLivePulse {
          0%,100% { opacity: .4; }
          50% { opacity: 1; }
        }

        @keyframes ocrOrbit {
          to { transform: rotate(360deg); }
        }

        @keyframes ocrOrbitReverse {
          to { transform: rotate(-360deg); }
        }

        @keyframes ocrCoreRotate {
          to { transform: rotate(360deg); }
        }

        @keyframes ocrParticlePulse {
          0%,100% { opacity: .25; }
          50% { opacity: 1; }
        }

        @keyframes ocrFrameRotate {
          to { transform: rotate(405deg); }
        }

        @keyframes ocrFrameRotateReverse {
          to { transform: rotate(-315deg); }
        }

        @keyframes ocrIndustrialScan {
          0%,100% { top: 15%; opacity: 0; }
          20%,80% { opacity: .7; }
          50% { top: 85%; opacity: 1; }
        }

        @keyframes ocrTransitionExit {
          0%,72% { opacity: 1; visibility: visible; }
          100% { opacity: 0; visibility: hidden; }
        }

        @keyframes ocrTransitionGrid {
          0% { opacity: 0; transform: perspective(500px) rotateX(60deg) scale(2); }
          35% { opacity: .35; }
          100% { opacity: .1; transform: perspective(500px) rotateX(60deg) scale(1); }
        }

        @keyframes ocrTransitionFlash {
          0% { opacity: 0; }
          20% { opacity: .85; }
          45% { opacity: .08; }
          100% { opacity: 0; }
        }

        @keyframes ocrBeamOne {
          0% { top: -10%; opacity: 0; }
          20% { opacity: 1; }
          55% { top: 50%; opacity: 1; }
          100% { top: 110%; opacity: 0; }
        }

        @keyframes ocrBeamTwo {
          0%,25% { opacity: 0; }
          45% { opacity: .9; }
          75% { opacity: .8; }
          100% { opacity: 0; transform: rotate(-35deg); }
        }

        @keyframes ocrCoreReveal {
          0% { opacity: 0; transform: scale(.05) rotate(-80deg); filter: blur(20px); }
          35% { opacity: 1; transform: scale(1.3) rotate(15deg); filter: blur(0); }
          65% { transform: scale(1) rotate(0); }
          100% { opacity: .8; transform: scale(.85); }
        }

        @keyframes ocrParticleExplosion {
          0% { opacity: 0; transform: translate(-50%,-50%) scale(0); }
          20% { opacity: 1; }
          75% { opacity: .8; }
          100% { opacity: 0; transform: translate(-50%,-50%) rotate(var(--particle-angle)) translateX(var(--particle-distance)) scale(.2); }
        }

        @keyframes ocrRingExpand {
          0% { opacity: .9; transform: scale(.1); }
          100% { opacity: 0; transform: scale(13); }
        }

        @keyframes ocrCopyReveal {
          0% { opacity: 0; transform: translateY(35px); filter: blur(12px); }
          38% { opacity: 0; transform: translateY(20px); }
          65% { opacity: 1; transform: translateY(0); filter: blur(0); }
          100% { opacity: 1; }
        }

        @keyframes ocrProgress {
          0% { transform: scaleX(0); }
          100% { transform: scaleX(1); }
        }

        @media (max-width: 900px) {
          .ocr-workspace {
            flex-direction: column;
          }

          .ocr-slip-img {
            width: calc(85vw * var(--slip-zoom, 1));
          }
        }

        @media (max-width: 700px) {
          .ocr-header { padding-top: 35px; }
          .ocr-header-meta { gap: 12px; flex-wrap: wrap; font-size: 8px; }
          .ocr-engine-grid { grid-template-columns: 1fr; gap: 13px; }
          .ocr-engine-card { min-height: 0; padding: 20px; }
          .ocr-card-visual { height: 220px; }
          .ocr-neural-core { transform: scale(.88); }
          .ocr-industrial { transform: scale(.9); }
          .ocr-engine-title { font-size: 39px; }
          .ocr-console { padding: 17px; margin-bottom: 35px; }
          .ocr-console-body { flex-direction: column; align-items: stretch; }
          .ocr-run-button { width: 100%; }
          .ocr-footer { flex-direction: column; align-items: flex-start; }
        }
      `}</style>

      <div className="ocr-background" />

      <header className="ocr-header">
        <div className="ocr-overline">
          ADMINISTRATOR ACCESS // CONTROL SYSTEM 01
        </div>

        <h1>OCR LAB</h1>

        <p className="ocr-header-description">
          THE INTELLIGENCE BEHIND EVERY ORDER
        </p>

        <div className="ocr-header-meta">
          <span className="ocr-live-indicator">
            <span />
            SYSTEM ONLINE
          </span>
          <span>ACTIVE: {config.name}</span>
          <span>VERSION 2.0</span>
        </div>
      </header>

      <section className="ocr-selector-section">
        <div className="ocr-selector-heading">
          <h2>Choose your intelligence</h2>
          <span>SELECT / 01 — 02</span>
        </div>

        <div className="ocr-engine-grid">
          <EngineCard
            side="gemini"
            selected={!isCustom}
            onPick={() => pick("gemini")}
          />

          <EngineCard
            side="custom"
            selected={isCustom}
            onPick={() => pick("custom")}
          />
        </div>
      </section>

      <form onSubmit={handleExtractSlip} className="ocr-console">
        <div className="ocr-console-header">
          <div>
            <div className="ocr-console-title">Extraction Test Console</div>
            <div className="ocr-console-subtitle">
              SWITCH ENGINE OR UPLOAD A TEST SLIP TO VERIFY PERFORMANCE
            </div>
          </div>

          <div className="ocr-console-actions">
            <div className="ocr-switch-group" role="group" aria-label="Switch OCR engine">
              <button
                type="button"
                onClick={() => pick("gemini")}
                className={`ocr-switch-btn ${!isCustom ? "is-selected" : ""}`}
              >
                GEMINI
              </button>
              <button
                type="button"
                onClick={() => pick("custom")}
                className={`ocr-switch-btn ${isCustom ? "is-selected" : ""}`}
              >
                CUSTOM ML
              </button>
            </div>
            <div className="ocr-console-engine">ENGINE {config.number}</div>
          </div>
        </div>

        <div className="ocr-console-body">
          <div className="ocr-file-area">
            <label htmlFor="ocr-lab-file" className="ocr-file-label">
              Test document / Image input
            </label>

            <input
              id="ocr-lab-file"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="ocr-file-input"
            />
          </div>

          <button
            type="submit"
            disabled={!slipFile || extracting}
            className="ocr-run-button"
          >
            {extracting ? (
              <span className="inline-flex items-center gap-2">
                <span className="h-3 w-3 animate-spin rounded-full border border-black/30 border-t-black" />
                PROCESSING
              </span>
            ) : (
              `RUN ${config.name} ↗`
            )}
          </button>
        </div>

        {(previewUrl || ocrResult) && (
          <div className="ocr-workspace">
            {previewUrl && (
              <div className="ocr-slip-pane">
                <div className="ocr-slip-toolbar">
                  <span>{slipFile?.name || "Uploaded Slip"}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))
                      }
                      className="ocr-zoom-btn"
                    >
                      −
                    </button>
                    <span>{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() =>
                        setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
                      }
                      className="ocr-zoom-btn"
                    >
                      +
                    </button>
                  </div>
                </div>
                <img
                  src={previewUrl}
                  alt="Uploaded slip preview"
                  className="ocr-slip-img"
                  style={{ "--slip-zoom": zoom }}
                />
              </div>
            )}

            <div className="ocr-editor-pane">
              <div className="ocr-editor-head">
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
                  Extracted Rows ({editableRows.length})
                </span>
                <button
                  type="button"
                  onClick={addEmptyRow}
                  className="ocr-add-btn"
                >
                  + Add Row
                </button>
              </div>

              <table className="ocr-table">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Piece / Bundle</th>
                    <th>Dimensions</th>
                    <th>Product Description</th>
                    <th>Ordered Qty</th>
                    <th>Dispatched Qty</th>
                    <th>Type</th>
                    <th>Density</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {editableRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center text-neutral-400">
                        No rows extracted yet. Click "+ Add Row" to enter manually.
                      </td>
                    </tr>
                  ) : (
                    editableRows.map((row, index) => (
                      <tr key={index}>
                        <td>
                          <span
                            className={`ocr-badge ${
                              row.sourceBadge?.tone || "gemini"
                            }`}
                          >
                            {row.sourceBadge?.label || "AI · GEMINI"}
                          </span>
                        </td>
                        <td>
                          <select
                            value={row.pieceOrBundle}
                            onChange={(e) =>
                              updateRowField(index, "pieceOrBundle", e.target.value)
                            }
                            className="ocr-cell-input"
                          >
                            <option value="Bundle">Bundle</option>
                            <option value="Piece">Piece</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.dimensions}
                            onChange={(e) =>
                              updateRowField(index, "dimensions", e.target.value)
                            }
                            className="ocr-cell-input"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.productDescription}
                            onChange={(e) =>
                              updateRowField(index, "productDescription", e.target.value)
                            }
                            className="ocr-cell-input"
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            value={row.orderedQty}
                            onChange={(e) =>
                              updateRowField(
                                index,
                                "orderedQty",
                                Number(e.target.value)
                              )
                            }
                            className="ocr-cell-input"
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            value={row.dispatchedQty}
                            onChange={(e) =>
                              updateRowField(
                                index,
                                "dispatchedQty",
                                Number(e.target.value)
                              )
                            }
                            className="ocr-cell-input"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.type}
                            onChange={(e) =>
                              updateRowField(index, "type", e.target.value)
                            }
                            className="ocr-cell-input"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.density}
                            onChange={(e) =>
                              updateRowField(index, "density", e.target.value)
                            }
                            className="ocr-cell-input"
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => removeRow(index)}
                            className="ocr-del-btn"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </form>

      <footer className="ocr-footer">
        <span>OCR ENGINE CONTROL SYSTEM</span>
        <span>PRECISION / INTELLIGENCE / AUTOMATION</span>
      </footer>

      <TransitionOverlay transition={transition} />
    </div>
  );
}