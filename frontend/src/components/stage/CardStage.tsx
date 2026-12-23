// The hero of the app: the card as a lit 3D object in a display case (docs/DESIGN.md).
// md/lg use a lazy-loaded WebGL foil card (three.js is its own chunk); sm, no-WebGL and failures
// use the CSS-3D card below, which has the same look.
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { VerdictCode } from "../../api/types";
import { cardLabel, hasWebGL, prefersReducedMotion } from "./cardMeta";
import { CARD_BOX, LABEL_BOX, PSA_LOGO_URL, SLAB_ASPECT } from "./slabGeometry";
import { drawSlabLabel } from "./slabLabelCanvas";
import type { SlabLabelText, SlabPlay, SlabSpec } from "./slabLabel";
import "./stage.css";

export interface CardStageProps {
  imageUrl: string | null;
  name: string;
  setName?: string | null;
  number?: string | null;
  /** en / ja: picks the printed card back */
  language?: string | null;
  verdict?: VerdictCode;
  size?: "sm" | "md" | "lg";
  /** Called once the card is showing (3D ready, or the flat card in CSS mode). */
  onCardReady?: () => void;
  /** Graded: the slab built around the card (decision 28). */
  slab?: SlabSpec | null;
  /** How the slab enters: full, short, or none (shown finished). */
  slabPlay?: SlabPlay;
}

const loadHoloCanvas = () => import("./HoloCanvas");
const HoloCanvas = lazy(loadHoloCanvas);

/** Start downloading the 3D code early (e.g. while the AI reads a listing), so results show the
 *  3D card without waiting. Safe to call many times; failures are ignored (CSS fallback covers it). */
export function preloadCardStage(): void {
  if (typeof window !== "undefined" && hasWebGL())
    void loadHoloCanvas().catch(() => {});
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);
  useEffect(() => {
    const mq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

class ChunkBoundary extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function CardStage({
  imageUrl,
  name,
  setName,
  number,
  language = null,
  verdict,
  size = "md",
  onCardReady,
  slab = null,
  slabPlay = "full",
}: CardStageProps) {
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const wantsWebGL = size !== "sm" && hasWebGL();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  // A new card gets a fresh chance at WebGL (state adjusted during render, React's recommended pattern).
  const [shownUrl, setShownUrl] = useState(imageUrl);
  if (shownUrl !== imageUrl) {
    setShownUrl(imageUrl);
    setFailed(false);
    setReady(false);
  }

  const onReady = useCallback(() => setReady(true), []);
  // Tell the page when the card is on screen, so the verdict can wait for it (critique F1).
  const notified = useRef(false);
  useEffect(() => {
    const showing = ready || failed || !wantsWebGL;
    if (showing && !notified.current) {
      notified.current = true;
      onCardReady?.();
    }
  }, [ready, failed, wantsWebGL, onCardReady]);
  const onFail = useCallback(() => setFailed(true), []);

  const mode = wantsWebGL && !failed ? "webgl" : "css";
  const label =
    cardLabel(name, setName, number) +
    (slab
      ? `, in a ${slab.company} slab${slab.label ? `, ${slab.label.right.slice(1).filter(Boolean).join(" ")}` : ""}`
      : "") +
    (imageUrl ? "" : " (image not available yet)");
  const box = (children: ReactNode) =>
    slab ? (
      <CssSlab label={slab.label} play={reduced ? "none" : slabPlay}>
        {children}
      </CssSlab>
    ) : (
      children
    );

  return (
    <div
      ref={stageRef}
      className={`cs cs--${size}`}
      role="img"
      aria-label={label}
      data-verdict={verdict}
      data-mode={mode}
      data-motion={reduced ? "reduced" : "full"}
      data-slab={slab ? slab.company : undefined}
      style={
        slab
          ? ({ "--slab-aspect": SLAB_ASPECT } as React.CSSProperties)
          : undefined
      }
    >
      <div className="cs-box">
        {mode === "css" ? (
          box(
            <CssCard
              stageRef={stageRef}
              imageUrl={imageUrl}
              name={name}
              setName={setName}
              number={number}
              size={size}
              reduced={reduced}
            />,
          )
        ) : (
          <>
            {!ready && <div className="cs-skeleton" aria-hidden="true" />}
            <ChunkBoundary onError={onFail}>
              <Suspense fallback={null}>
                <div
                  className={`cs-gl${ready ? " is-ready" : ""}`}
                  aria-hidden="true"
                >
                  <HoloCanvas
                    imageUrl={imageUrl}
                    name={name}
                    setName={setName}
                    number={number}
                    language={language}
                    verdict={verdict}
                    reducedMotion={reduced}
                    slab={slab}
                    slabPlay={slabPlay}
                    onReady={onReady}
                    onFail={onFail}
                  />
                </div>
              </Suspense>
            </ChunkBoundary>
          </>
        )}
      </div>
    </div>
  );
}

interface CssCardProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  imageUrl: string | null;
  name: string;
  setName?: string | null;
  number?: string | null;
  size: "sm" | "md" | "lg";
  reduced: boolean;
}

/** CSS-3D card: transform tilt + gradient foil with blend modes. Cheap enough for grids. */
function CssCard({
  stageRef,
  imageUrl,
  name,
  setName,
  number,
  size,
  reduced,
}: CssCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const broken = brokenUrl !== null && brokenUrl === imageUrl;

  useEffect(() => {
    const stage = stageRef.current;
    const card = cardRef.current;
    if (!stage || !card || reduced) return;
    // Springy tilt, written straight to CSS variables (no React re-render per frame).
    const s = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      tx: 0,
      ty: 0,
      mx: 0.5,
      my: 0.5,
      tmx: 0.5,
      tmy: 0.5,
      on: 0,
      ton: 0,
    };
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = Math.min((now - (last || now)) / 1000, 1 / 30);
      last = now;
      const k = 170,
        c = 15;
      s.vx += (k * (s.tx - s.x) - c * s.vx) * dt;
      s.x += s.vx * dt;
      s.vy += (k * (s.ty - s.y) - c * s.vy) * dt;
      s.y += s.vy * dt;
      const f = 1 - Math.exp(-dt * 10);
      s.mx += (s.tmx - s.mx) * f;
      s.my += (s.tmy - s.my) * f;
      s.on += (s.ton - s.on) * f;
      card.style.setProperty("--rx", `${(-s.y * 14).toFixed(2)}deg`);
      card.style.setProperty("--ry", `${(s.x * 16).toFixed(2)}deg`);
      card.style.setProperty("--mx", `${(s.mx * 100).toFixed(1)}%`);
      card.style.setProperty("--my", `${(s.my * 100).toFixed(1)}%`);
      card.style.setProperty("--hover", s.on.toFixed(3));
      const settled =
        Math.abs(s.tx - s.x) +
          Math.abs(s.ty - s.y) +
          Math.abs(s.vx) +
          Math.abs(s.vy) +
          Math.abs(s.ton - s.on) <
        0.002;
      raf = settled ? 0 : requestAnimationFrame(tick);
      if (!raf) last = 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const move = (e: PointerEvent) => {
      if (size === "sm" && e.pointerType !== "mouse") return; // grids: hover only, never fight scrolling
      const b = card.getBoundingClientRect();
      const u = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
      const v = Math.max(0, Math.min(1, (e.clientY - b.top) / b.height));
      s.tx = (u - 0.5) * 2;
      s.ty = (v - 0.5) * 2;
      s.tmx = u;
      s.tmy = v;
      s.ton = 1;
      kick();
    };
    const end = (e: PointerEvent) => {
      if (e.type === "pointerup" && e.pointerType === "mouse") return;
      s.tx = 0;
      s.ty = 0;
      s.tmx = 0.5;
      s.tmy = 0.5;
      s.ton = 0;
      kick();
    };
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerdown", move);
    stage.addEventListener("pointerleave", end);
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
    return () => {
      cancelAnimationFrame(raf);
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerdown", move);
      stage.removeEventListener("pointerleave", end);
      stage.removeEventListener("pointerup", end);
      stage.removeEventListener("pointercancel", end);
    };
  }, [stageRef, reduced, size]);

  const showImage = imageUrl && !broken;
  return (
    <div ref={cardRef} className="cs-css" aria-hidden="true">
      <div className="cs-css-inner">
        {showImage ? (
          <img
            className="cs-face"
            src={imageUrl}
            alt=""
            crossOrigin="anonymous"
            draggable={false}
            decoding="async"
            onError={() => setBrokenUrl(imageUrl)}
          />
        ) : (
          <div className="cs-face cs-ph">
            <div className="cs-ph-emblem" />
            <div className="cs-ph-name">{name}</div>
            <div className="cs-ph-rule" />
            {(setName || number) && (
              <div className="cs-ph-meta">
                {[setName, number ? `#${number}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            )}
            <div className="cs-ph-note">Image not available yet</div>
          </div>
        )}
        <div className="cs-foil" />
        <div className="cs-sparkle" />
        <div className="cs-glare" />
      </div>
    </div>
  );
}

const pctStyle = (b: {
  left: number;
  top: number;
  width: number;
  height: number;
}): React.CSSProperties => ({
  left: `${b.left}%`,
  top: `${b.top}%`,
  width: `${b.width}%`,
  height: `${b.height}%`,
});

/** The slab drawn in CSS (no WebGL, or WebGL failed): same proportions and label as the 3D one, still. */
function CssSlab({
  label,
  play,
  children,
}: {
  label: SlabLabelText | null;
  play: SlabPlay;
  children: ReactNode;
}) {
  return (
    <div className="cs-slab" data-play={play}>
      <div className="cs-slab-insert" />
      {label && <SlabLabelHtml label={label} style={pctStyle(LABEL_BOX)} />}
      <div className="cs-slab-card" style={pctStyle(CARD_BOX)}>
        {children}
      </div>
      <div className="cs-slab-shell" />
    </div>
  );
}

/** The CSS slab's label: the same drawing as the 3D texture, on a canvas. */
export function SlabLabelHtml({ label, style }: { label: SlabLabelText; style?: React.CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    drawSlabLabel(label, null, canvas)
    const logo = new Image()
    logo.onload = () => drawSlabLabel(label, logo, canvas)
    logo.src = PSA_LOGO_URL
    return () => {
      logo.onload = null
    }
  }, [label])
  return <canvas ref={ref} className="cs-slab-label" style={style} aria-hidden="true" />
}
