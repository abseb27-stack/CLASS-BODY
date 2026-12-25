import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  computeShowroomFrame,
  SCREEN2_LOOKS,
  SCREEN2_NAV_LABELS,
  SCREEN2_SHOWROOM_METRICS,
} from './looks';
import { LangCode } from './types';

export interface ActiveSuitRectPayload {
  index: number;
  rect: DOMRect;
}

export interface Screen2CarouselHandle {
  resetToOpeningLook: () => void;
  getActiveSuitRect?: () => ActiveSuitRectPayload | null;
}

interface Screen2CarouselProps {
  lang: LangCode;
  isActive: boolean;
  uiRevealed: boolean;
  stageReady: boolean;
  groundingVisible: boolean;
  reducedMotion: boolean;
  /** Kept optional for handoff compatibility; Screen 2 is always strict single-suit focus. */
  soloEntryMode?: boolean;
  /** Disables interaction while Quick-View or Cart Drawer is open. */
  isOverlayOpen?: boolean;
  /** Fires on clean click on the active centered suit. */
  onSelectActiveSuit?: (payload: ActiveSuitRectPayload) => void;
}

const LOOK_COUNT = SCREEN2_LOOKS.length; // 7
const STEP_DURATION_MS = 850;
const STEP_GLIDE_PX = 26;
const SWAP_OUT_MS = 60;
const SWAP_IN_MS = 180;
const DECODE_WAIT_CAP_MS = 140;
const SWIPE_TAP_MAX_PX = 12; // < 12px movement is treated as a clean tap/click to open Order view
const SWIPE_COMMIT_PX = 48; // commit swipe when |dx| >= 48 and |dx| > |dy| * 1.35
const SWIPE_AXIS_RATIO = 1.35;
const SWIPE_CLICK_SUPPRESS_MS = 450;

type SoloRole = 'center' | 'hidden';

function wrapIndex(index: number): number {
  return ((index % LOOK_COUNT) + LOOK_COUNT) % LOOK_COUNT;
}

/** Strictly 2D GPU transform — zero 3D perspective distortion or rotation. */
function make2DTransform(xPx: number, yPx = 0, scale = 1): string {
  return `translate3d(${Math.round(xPx)}px, ${Math.round(yPx)}px, 0) scale(${scale === 1 ? '1' : scale.toFixed(4)})`;
}

function roleForSlot(slotIdx: number, centerIdx: number): SoloRole {
  return slotIdx === centerIdx ? 'center' : 'hidden';
}

interface OpaqueBounds {
  top: number;
  bottom: number;
  left: number;
  right: number;
  opaqueH: number;
  opaqueW: number;
  hFill: number;
  normScale: number;
  botPadPct: number;
  topPadPct: number;
  centerShiftPct: number;
}

/**
 * Compute exact opaque bounding box (including cane if present) and head-band center axis
 * via <canvas> alpha/luma scan so uneven padding never shrinks a suit.
 */
function scanOpaqueBounds(img: HTMLImageElement): OpaqueBounds | null {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w <= 0 || h <= 0) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, h).data;
    let top = h;
    let bottom = -1;
    let left = w;
    let right = -1;
    for (let y = 0; y < h; y += 1) {
      const rowOffset = y * w * 4;
      for (let x = 0; x < w; x += 1) {
        const idx = rowOffset + x * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (a > 18 && luma > 2) {
          if (y < top) top = y;
          if (y > bottom) bottom = y;
          if (x < left) left = x;
          if (x > right) right = x;
        }
      }
    }
    if (bottom < top || right < left) return null;
    const opaqueH = bottom - top + 1;
    const opaqueW = right - left + 1;
    const hFill = opaqueH / h;
    const normScale = hFill > 0 ? 1 / hFill : 1;
    const botPadPct = ((h - 1 - bottom) / h) * 100;
    const topPadPct = (top / h) * 100;

    // Head-band centroid X (top 13% of opaque mannequin height — free of canes/arms)
    const headEnd = Math.min(bottom, Math.round(top + opaqueH * 0.13));
    let headSumX = 0;
    let headCount = 0;
    for (let y = top; y <= headEnd; y += 1) {
      const rowOffset = y * w * 4;
      for (let x = 0; x < w; x += 1) {
        const idx = rowOffset + x * 4;
        const luma = 0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2];
        if (data[idx + 3] > 18 && luma > 2) {
          headSumX += x;
          headCount += 1;
        }
      }
    }
    const headCenterX = headCount > 0 ? headSumX / headCount : w / 2;
    const rawShiftPct = (0.5 - headCenterX / w) * 100;
    const centerShiftPct = Math.max(-10, Math.min(10, rawShiftPct));

    return {
      top,
      bottom,
      left,
      right,
      opaqueH,
      opaqueW,
      hFill: Number(hFill.toFixed(4)),
      normScale: Number(normScale.toFixed(4)),
      botPadPct: Number(botPadPct.toFixed(2)),
      topPadPct: Number(topPadPct.toFixed(2)),
      centerShiftPct: Number(centerShiftPct.toFixed(2)),
    };
  } catch {
    return null;
  }
}

const SCOPED_CSS = `
.cb-s2-root {
  --cb-s2-fig-h: clamp(360px, 50vh, 596px);
  --cb-s2-floor-bottom: clamp(138px, 22.3vh, 210px);
  --cb-s2-pager-bottom: clamp(38px, 10.6vh, 102px);
  position: absolute;
  inset: 0;
  z-index: 2;
  overflow: hidden;
  pointer-events: none;
  background: transparent;
  color: #f5efe6;
  font-family: 'Manrope', system-ui, -apple-system, sans-serif;
  contain: layout paint style;
  touch-action: pan-y;
  overscroll-behavior-x: contain;
  transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: opacity;
}

.cb-s2-root.is-active {
  pointer-events: auto;
}

.cb-s2-stage {
  position: absolute;
  inset: 0;
  z-index: 2;
  user-select: none;
  -webkit-user-select: none;
  overflow: hidden;
  touch-action: pan-y;
  overscroll-behavior-x: contain;
  transform: translate3d(0, 0, 0);
}

.cb-s2-stage[data-swiping="true"] {
  touch-action: none;
}

/* Single-suit focus stage (strictly front-facing 2D, zero side suits, zero blur/haze/fog).
   All 7 suits share one exact marble floor baseline (transform-origin: 50% 100%). */
.cb-s2-figure-slot {
  position: absolute;
  left: 50%;
  bottom: var(--cb-s2-floor-bottom);
  height: var(--cb-s2-fig-h);
  transform-origin: 50% 100%;
  margin: 0;
  pointer-events: none;
  will-change: transform, opacity;
  filter: none;
  backdrop-filter: none;
  visibility: hidden;
  opacity: 0;
  cursor: pointer;
}

.cb-s2-figure-slot[data-role="hidden"] {
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
}

/* Floor-aligned inner container: shifts transparent bottom padding directly to 0px seam */
.cb-s2-figure-inner {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}

/* Pure, unfiltered front-facing 2D suit frame — ZERO filter, ZERO backdrop-filter, ZERO 3D warping */
.cb-s2-figure-img {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 100%;
  display: block;
  object-fit: contain;
  object-position: center bottom;
  image-rendering: auto;
  filter: none;
  backdrop-filter: none;
  pointer-events: auto;
  touch-action: pan-y;
  user-select: none;
  -webkit-user-drag: none;
}

/* Tight, grounded contact pass directly beneath soles & cane tip (zero wide haze under trousers) */
.cb-s2-floor-ambient {
  position: absolute;
  left: 50%;
  width: 44%;
  height: 2.0%;
  margin-left: -22%;
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
  transform: translate3d(0, 50%, 0);
  background:
    radial-gradient(ellipse 50% 50% at 50% 50%, rgba(0, 0, 0, 0.52) 0%, rgba(0, 0, 0, 0.18) 46%, rgba(0, 0, 0, 0) 74%);
}

.cb-s2-cast-shadow {
  position: absolute;
  height: 1.3%;
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
  transform-origin: center;
  transform: translate3d(-40%, 44%, 0) skewX(-30deg);
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.52) 0%, rgba(0, 0, 0, 0.18) 52%, rgba(0, 0, 0, 0) 100%);
}

.cb-s2-contact-ao {
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
  z-index: 1;
  transform: translate3d(-50%, 48%, 0);
}

.cb-s2-contact-ao--shoe {
  height: 1.4%;
  background:
    radial-gradient(ellipse 50% 50% at 50% 50%, rgba(0, 0, 0, 0.94) 0%, rgba(0, 0, 0, 0.52) 38%, rgba(0, 0, 0, 0) 72%);
}

.cb-s2-contact-ao--cane {
  height: 1.0%;
  background:
    radial-gradient(ellipse 50% 50% at 50% 50%, rgba(0, 0, 0, 0.94) 0%, rgba(0, 0, 0, 0.48) 38%, rgba(0, 0, 0, 0) 72%);
}

.cb-s2-marble-reflection {
  position: absolute;
  height: 1.5%;
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
  transform: translate3d(-50%, 96%, 0);
  background:
    radial-gradient(ellipse 46% 38% at 50% 18%, rgba(224, 190, 128, 0.12) 0%, rgba(196, 158, 98, 0.03) 50%, rgba(0, 0, 0, 0) 76%);
}

/* Crisp sharpened under-arch plinth labels (#D6BE8A champagne-brass with dark backing shadow) */
.cb-s2-plinth-labels {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  overflow: hidden;
  transition: opacity 320ms ease;
}

.cb-s2-plinth-label {
  position: absolute;
  transform: translate(-50%, -50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 10px;
  border-radius: 2px;
  background: rgba(5, 5, 7, 0.72);
  color: #d6be8a;
  font-family: 'Cinzel', 'Playfair Display', Georgia, serif;
  font-size: clamp(9px, 0.92vw, 13.5px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.22em;
  padding-left: calc(10px + 0.22em);
  text-transform: uppercase;
  white-space: nowrap;
  text-shadow: 0 1px 6px rgba(5, 5, 7, 0.95), 0 0 14px rgba(5, 5, 7, 0.72);
  pointer-events: none;
  user-select: none;
}

/* Raised < COMMANDER N/7 > bar + concise localized sub-caption anchored closely beneath the circular pedestal */
.cb-s2-bottom-dock {
  position: absolute;
  left: 50%;
  bottom: max(calc(env(safe-area-inset-bottom, 0px) + 14px), var(--cb-s2-pager-bottom));
  transform: translateX(-50%);
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  max-width: calc(100vw - 24px);
  transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1), transform 420ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: opacity, transform;
}

.cb-s2-pager-cluster {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 3px;
  background: rgba(10, 9, 8, 0.84);
  border: 1px solid rgba(212, 175, 55, 0.48);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(235, 208, 127, 0.14);
  direction: ltr;
}

.cb-s2-subcaption {
  margin: 0;
  padding: 2px 10px;
  border-radius: 2px;
  background: rgba(5, 5, 7, 0.62);
  color: rgba(214, 190, 138, 0.92);
  font-family: 'Manrope', 'Cairo', system-ui, sans-serif;
  font-size: clamp(10.5px, 0.85vw, 12.5px);
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: 0.06em;
  text-align: center;
  white-space: nowrap;
  text-shadow: 0 1px 8px rgba(5, 5, 7, 0.96);
  pointer-events: none;
}

.cb-s2-subcaption[dir="rtl"] {
  font-family: 'Cairo', 'Manrope', sans-serif;
  font-size: clamp(11.5px, 0.95vw, 13.5px);
  letter-spacing: 0;
}

.cb-s2-nav-arrow {
  appearance: none;
  -webkit-appearance: none;
  width: 30px;
  height: 30px;
  border-radius: 2px;
  border: none;
  background: transparent;
  color: rgba(244, 241, 234, 0.82);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: color 160ms ease, background-color 160ms ease;
}

.cb-s2-nav-arrow:hover {
  color: #f6dc82;
  background: rgba(212, 175, 55, 0.14);
}

.cb-s2-nav-arrow:focus-visible {
  outline: 1px solid rgba(212, 175, 55, 0.85);
  outline-offset: 1px;
}

.cb-s2-commander-btn {
  appearance: none;
  -webkit-appearance: none;
  min-width: clamp(134px, 14vw, 184px);
  height: 32px;
  padding: 0 18px;
  border: none;
  border-left: 1px solid rgba(212, 175, 55, 0.28);
  border-right: 1px solid rgba(212, 175, 55, 0.28);
  background: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: pointer;
  font-family: 'Cinzel', 'Cairo', Georgia, serif;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.22em;
  color: #f4f1ea;
  text-transform: uppercase;
  white-space: nowrap;
  transition: color 180ms ease, background-color 180ms ease, opacity 180ms ease;
}

.cb-s2-commander-btn:hover {
  color: #f6dc82;
  background: rgba(212, 175, 55, 0.1);
}

.cb-s2-commander-btn:focus-visible {
  outline: 1px solid rgba(212, 175, 55, 0.85);
  outline-offset: 1px;
}

.cb-s2-commander-btn[data-rtl="true"] {
  font-family: 'Cairo', 'Manrope', sans-serif;
  letter-spacing: 0.02em;
  font-size: 13.5px;
}

.cb-s2-active-num {
  font-family: 'Manrope', system-ui, sans-serif;
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.06em;
  color: rgba(235, 208, 127, 0.85);
  transition-property: opacity;
  transition-timing-function: ease-out;
  will-change: opacity;
}

@media (max-width: 760px) {
  .cb-s2-bottom-dock {
    gap: 5px;
  }

  .cb-s2-pager-cluster {
    padding: 4px 6px;
    gap: 4px;
  }

  .cb-s2-nav-arrow {
    width: 28px;
    height: 28px;
  }

  .cb-s2-commander-btn {
    min-width: 122px;
    height: 28px;
    padding: 0 12px;
    font-size: 11px;
    letter-spacing: 0.18em;
    gap: 6px;
  }

  .cb-s2-active-num {
    font-size: 10px;
  }

  .cb-s2-subcaption {
    font-size: 10px;
    letter-spacing: 0.03em;
    padding: 2px 8px;
    white-space: normal;
  }

  .cb-s2-subcaption[dir="rtl"] {
    font-size: 11px;
    letter-spacing: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cb-s2-root,
  .cb-s2-bottom-dock,
  .cb-s2-plinth-labels,
  .cb-s2-active-num {
    transition: none !important;
  }
}
`;

export const Screen2Carousel = forwardRef<Screen2CarouselHandle, Screen2CarouselProps>(
  (
    {
      lang,
      isActive,
      uiRevealed,
      stageReady,
      groundingVisible,
      reducedMotion,
      isOverlayOpen = false,
      onSelectActiveSuit,
    },
    ref,
  ) => {
    const [activeIndex, setActiveIndex] = useState<number>(0);
    const [settledIndex, setSettledIndex] = useState<number>(0);
    const [swapOpacity, setSwapOpacity] = useState<number>(1);
    const [swapDurationMs, setSwapDurationMs] = useState<number>(SWAP_IN_MS);
    const [boundsMap, setBoundsMap] = useState<Record<string, OpaqueBounds>>({});
    const [metrics, setMetrics] = useState<{
      floorY: number;
      gapPx: number;
      natW: number;
      natH: number;
      normScale: number;
      opaqueHFill: number;
      standingHPx: number;
      standingHPct: number;
      floorOffsetPct: number;
      caneOffsetY: number;
      centerShiftPct: number;
    }>({
      floorY: 0,
      gapPx: 0,
      natW: SCREEN2_LOOKS[0].naturalWidth,
      natH: SCREEN2_LOOKS[0].naturalHeight,
      normScale: SCREEN2_LOOKS[0].heightCompensation,
      opaqueHFill: Number((1 / SCREEN2_LOOKS[0].heightCompensation).toFixed(4)),
      standingHPx: 0,
      standingHPct: 0,
      floorOffsetPct: SCREEN2_LOOKS[0].floorOffsetPct,
      caneOffsetY: SCREEN2_LOOKS[0].caneOffsetY,
      centerShiftPct: 0,
    });

    const currentIndexRef = useRef<number>(0);
    const targetIndexRef = useRef<number>(0);
    const boundsMapRef = useRef<Record<string, OpaqueBounds>>({});
    const isAnimatingRef = useRef<boolean>(false);
    const queuedStepRef = useRef<{ target: number; dir: 1 | -1 } | null>(null);
    const decodePromisesRef = useRef<Map<string, Promise<void>>>(new Map());
    const bitmapCacheRef = useRef<Map<string, Promise<ImageBitmap | null>>>(new Map());
    const bitmapInstancesRef = useRef<ImageBitmap[]>([]);

    const rootRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const leftPlinthRef = useRef<HTMLSpanElement | null>(null);
    const rightPlinthRef = useRef<HTMLSpanElement | null>(null);
    const slotRefs = useRef<(HTMLElement | null)[]>(Array(LOOK_COUNT).fill(null));
    const imgRefs = useRef<Record<string, HTMLImageElement | null>>({});
    const activeAnimationsRef = useRef<Animation[]>([]);
    const swapTimerRef = useRef<number | null>(null);
    const stepFallbackTimerRef = useRef<number | null>(null);
    const mountedRef = useRef<boolean>(true);
    const isOverlayOpenRef = useRef<boolean>(isOverlayOpen);
    const onSelectActiveSuitRef = useRef(onSelectActiveSuit);
    const swipeRef = useRef<{
      active: boolean;
      gestureId: number;
      pointerId: number;
      startX: number;
      startY: number;
      maxDist: number;
      lockedHorizontal: boolean;
    } | null>(null);
    const gestureSeqRef = useRef<number>(0);
    const suppressClickUntilRef = useRef<number>(0);
    isOverlayOpenRef.current = isOverlayOpen;
    onSelectActiveSuitRef.current = onSelectActiveSuit;

    // Eager preload, GPU-decode, single-flight createImageBitmap, and <canvas> alpha/luma scan all 7 front-facing PNGs
    useEffect(() => {
      mountedRef.current = true;
      SCREEN2_LOOKS.forEach((look) => {
        const key = look.id;
        const img = new Image();
        img.decoding = 'async';
        img.src = look.src;
        const p: Promise<void> = (
          typeof img.decode === 'function'
            ? img.decode().catch(() => undefined)
            : Promise.resolve()
        ).then(() => {
          if (!mountedRef.current) return;
          if (typeof createImageBitmap === 'function' && !bitmapCacheRef.current.has(key)) {
            const bmpPromise = createImageBitmap(img)
              .then((bmp) => {
                if (!mountedRef.current) {
                  bmp.close();
                  return null;
                }
                bitmapInstancesRef.current.push(bmp);
                return bmp;
              })
              .catch(() => null);
            bitmapCacheRef.current.set(key, bmpPromise);
          }
          const scanned = scanOpaqueBounds(img);
          if (scanned) {
            boundsMapRef.current = { ...boundsMapRef.current, [key]: scanned };
            setBoundsMap((prev) => (prev[key] ? prev : { ...prev, [key]: scanned }));
          }
        });
        decodePromisesRef.current.set(key, p);
      });
      return () => {
        mountedRef.current = false;
        bitmapInstancesRef.current.forEach((bmp) => {
          try {
            bmp.close();
          } catch {
            // Ignore already-closed bitmaps
          }
        });
        bitmapInstancesRef.current = [];
        bitmapCacheRef.current.clear();
      };
    }, []);

    // Measure active centered suit bottom sole/cane contact seam via getBoundingClientRect()
    const measureActiveGrounding = useCallback((idx: number) => {
      const look = SCREEN2_LOOKS[idx];
      if (!look) return;
      const slot = slotRefs.current[idx];
      const img = imgRefs.current[look.id];
      if (!slot) return;
      const slotRect = slot.getBoundingClientRect();
      if (slotRect.height <= 0) return;

      const scanned = boundsMapRef.current[look.id];
      const normScale = scanned ? scanned.normScale : look.heightCompensation;
      const opaqueHFill = scanned ? scanned.hFill : Number((1 / Math.max(look.heightCompensation, 0.01)).toFixed(4));
      const floorOffsetPct = scanned ? scanned.botPadPct : look.floorOffsetPct;
      const centerShiftPct = scanned ? scanned.centerShiftPct : 0;
      const standingHPx = Math.round(slotRect.height * opaqueHFill * normScale);
      const vh = window.innerHeight || 900;
      const standingHPct = Number(((standingHPx / vh) * 100).toFixed(1));

      const floorY = Math.round(slotRect.bottom);
      const aoNodes = Array.from(
        slot.querySelectorAll('.cb-s2-contact-ao--shoe, .cb-s2-contact-ao--cane'),
      ) as HTMLElement[];
      let gapPx = 0;
      if (aoNodes.length > 0) {
        const centers = aoNodes.map((el) => {
          const r = el.getBoundingClientRect();
          return r.top + r.height / 2;
        });
        const lowestCenter = Math.max(...centers);
        gapPx = Math.abs(Math.round(lowestCenter - slotRect.bottom));
      }
      setMetrics({
        floorY,
        gapPx,
        natW: img && img.naturalWidth > 0 ? img.naturalWidth : look.naturalWidth,
        natH: img && img.naturalHeight > 0 ? img.naturalHeight : look.naturalHeight,
        normScale,
        opaqueHFill,
        standingHPx,
        standingHPct,
        floorOffsetPct,
        caneOffsetY: look.caneOffsetY,
        centerShiftPct,
      });
    }, []);

    const clearStepTimers = useCallback(() => {
      if (swapTimerRef.current !== null) {
        window.clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
      }
      if (stepFallbackTimerRef.current !== null) {
        window.clearTimeout(stepFallbackTimerRef.current);
        stepFallbackTimerRef.current = null;
      }
    }, []);

    const cancelSuitAnimations = useCallback(() => {
      if (activeAnimationsRef.current.length > 0) {
        activeAnimationsRef.current.forEach((a) => {
          try {
            a.cancel();
          } catch {
            // Ignore completed animations
          }
        });
        activeAnimationsRef.current = [];
      }
    }, []);

    // Strict single-suit resting layout (ONLY active center suit visible at scaleLock = 1; all other 6 hidden)
    const commitRestingLayout = useCallback((centerIdx: number) => {
      for (let i = 0; i < LOOK_COUNT; i += 1) {
        const el = slotRefs.current[i];
        if (!el) continue;

        const role = roleForSlot(i, centerIdx);
        const isCenter = role === 'center';
        el.style.zIndex = isCenter ? '3' : '0';
        el.style.visibility = isCenter ? 'visible' : 'hidden';
        el.style.opacity = isCenter ? '1' : '0';
        el.style.filter = 'none';
        el.style.backdropFilter = 'none';
        el.style.transform = make2DTransform(0, 0, 1);
        el.style.pointerEvents = isCenter ? 'auto' : 'none';
        el.setAttribute('data-role', role);
        el.setAttribute('aria-hidden', isCenter ? 'false' : 'true');
      }
    }, []);

    // Re-measure grounding once runtime <canvas> opaque bounds finish scanning
    useEffect(() => {
      const raf = window.requestAnimationFrame(() => {
        if (!mountedRef.current) return;
        measureActiveGrounding(targetIndexRef.current);
      });
      return () => window.cancelAnimationFrame(raf);
    }, [boundsMap, measureActiveGrounding]);

    // Lock all 7 suits, the sharpened plinth labels, and the raised < COMMANDER N/7 > dock strictly to `showroom_cb_clean.png`
    const syncPedestalMetrics = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      const { width: iw, height: ih, leftPlinthLabel, rightPlinthLabel } = SCREEN2_SHOWROOM_METRICS;
      const frame = computeShowroomFrame(vw, vh);

      root.style.setProperty('--cb-s2-fig-h', `${frame.figHPx.toFixed(1)}px`);
      root.style.setProperty('--cb-s2-floor-bottom', `${frame.floorBottomPx.toFixed(1)}px`);
      root.style.setProperty('--cb-s2-pager-bottom', `${frame.dockBottomPx.toFixed(1)}px`);

      if (leftPlinthRef.current) {
        leftPlinthRef.current.style.left = `${(frame.offsetX + (leftPlinthLabel.cx / iw) * frame.renderedW).toFixed(1)}px`;
        leftPlinthRef.current.style.top = `${(frame.offsetY + (leftPlinthLabel.cy / ih) * frame.renderedH).toFixed(1)}px`;
        leftPlinthRef.current.style.opacity = frame.isPortraitMobile ? '0' : '1';
      }
      if (rightPlinthRef.current) {
        rightPlinthRef.current.style.left = `${(frame.offsetX + (rightPlinthLabel.cx / iw) * frame.renderedW).toFixed(1)}px`;
        rightPlinthRef.current.style.top = `${(frame.offsetY + (rightPlinthLabel.cy / ih) * frame.renderedH).toFixed(1)}px`;
        rightPlinthRef.current.style.opacity = frame.isPortraitMobile ? '0' : '1';
      }
    }, []);

    // Coalesce ResizeObserver + fullscreenchange + resize into one rAF pass (never resets index)
    useEffect(() => {
      syncPedestalMetrics();
      commitRestingLayout(currentIndexRef.current);
      measureActiveGrounding(currentIndexRef.current);

      let resizeRafId: number | null = null;
      const scheduleLayoutSync = () => {
        if (resizeRafId !== null) return;
        resizeRafId = window.requestAnimationFrame(() => {
          resizeRafId = null;
          if (!mountedRef.current) return;
          syncPedestalMetrics();
          if (!isAnimatingRef.current) {
            commitRestingLayout(currentIndexRef.current);
          }
          measureActiveGrounding(targetIndexRef.current);
        });
      };

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver === 'function') {
        ro = new ResizeObserver(scheduleLayoutSync);
        ro.observe(document.documentElement);
        if (rootRef.current) ro.observe(rootRef.current);
      }
      window.addEventListener('resize', scheduleLayoutSync);
      document.addEventListener('fullscreenchange', scheduleLayoutSync);
      document.addEventListener('webkitfullscreenchange', scheduleLayoutSync);
      return () => {
        if (ro) ro.disconnect();
        window.removeEventListener('resize', scheduleLayoutSync);
        document.removeEventListener('fullscreenchange', scheduleLayoutSync);
        document.removeEventListener('webkitfullscreenchange', scheduleLayoutSync);
        if (resizeRafId !== null) {
          window.cancelAnimationFrame(resizeRafId);
        }
      };
    }, [commitRestingLayout, measureActiveGrounding, syncPedestalMetrics]);

    // 850ms WAAPI GPU-only solo cross-settle (ONLY fromIdx and targetIdx animate at center; other 5 stay strictly hidden)
    const performStep = useCallback(
      (rawTargetIdx: number, forcedDir?: 1 | -1) => {
        const targetIdx = wrapIndex(rawTargetIdx);
        const fromIdx = currentIndexRef.current;

        if (isAnimatingRef.current) {
          const queuedDir =
            forcedDir ??
            (wrapIndex(targetIdx - targetIndexRef.current) <=
            wrapIndex(targetIndexRef.current - targetIdx)
              ? 1
              : -1);
          if (targetIdx === targetIndexRef.current) {
            queuedStepRef.current = null;
            setActiveIndex(targetIdx);
            return;
          }
          queuedStepRef.current = { target: targetIdx, dir: queuedDir };
          setActiveIndex(targetIdx);
          return;
        }

        if (targetIdx === fromIdx) {
          setActiveIndex(fromIdx);
          return;
        }

        const dir: 1 | -1 =
          forcedDir ??
          (wrapIndex(targetIdx - fromIdx) <= wrapIndex(fromIdx - targetIdx) ? 1 : -1);

        isAnimatingRef.current = true;
        targetIndexRef.current = targetIdx;
        queuedStepRef.current = null;
        clearStepTimers();
        cancelSuitAnimations();

        setActiveIndex(targetIdx);
        setSwapDurationMs(reducedMotion ? 0 : SWAP_OUT_MS);
        setSwapOpacity(0);

        const finishStep = () => {
          if (!mountedRef.current) return;
          clearStepTimers();
          cancelSuitAnimations();
          currentIndexRef.current = targetIdx;
          targetIndexRef.current = targetIdx;
          isAnimatingRef.current = false;

          commitRestingLayout(targetIdx);
          measureActiveGrounding(targetIdx);
          setSettledIndex(targetIdx);

          if (reducedMotion) {
            setSwapDurationMs(0);
            setSwapOpacity(1);
          } else {
            swapTimerRef.current = window.setTimeout(() => {
              if (!mountedRef.current) return;
              setSwapDurationMs(SWAP_IN_MS);
              setSwapOpacity(1);
            }, 16);
          }

          const queued = queuedStepRef.current;
          queuedStepRef.current = null;
          if (queued && queued.target !== currentIndexRef.current) {
            performStep(queued.target, queued.dir);
          } else {
            setActiveIndex(currentIndexRef.current);
          }
        };

        if (reducedMotion) {
          finishStep();
          return;
        }

        const launchSoloWaapi = () => {
          if (!mountedRef.current || targetIndexRef.current !== targetIdx) return;

          const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
          const runningAnims: Animation[] = [];

          for (let i = 0; i < LOOK_COUNT; i += 1) {
            const el = slotRefs.current[i];
            if (!el) continue;

            if (i !== fromIdx && i !== targetIdx) {
              el.style.zIndex = '0';
              el.style.visibility = 'hidden';
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
              el.setAttribute('data-role', 'hidden');
              el.setAttribute('aria-hidden', 'true');
              continue;
            }

            const isIncoming = i === targetIdx;
            el.style.visibility = 'visible';
            el.style.filter = 'none';
            el.style.backdropFilter = 'none';
            el.style.zIndex = isIncoming ? '4' : '3';
            el.style.pointerEvents = isIncoming ? 'auto' : 'none';
            el.setAttribute('data-role', isIncoming ? 'center' : 'hidden');
            el.setAttribute('aria-hidden', isIncoming ? 'false' : 'true');

            if (typeof el.animate === 'function') {
              const fromX = isIncoming ? (dir === 1 ? STEP_GLIDE_PX : -STEP_GLIDE_PX) : 0;
              const toX = isIncoming ? 0 : dir === 1 ? -STEP_GLIDE_PX : STEP_GLIDE_PX;
              const anim = el.animate(
                [
                  {
                    transform: make2DTransform(fromX, 0, 1),
                    opacity: isIncoming ? 0 : 1,
                  },
                  {
                    transform: make2DTransform(toX, 0, 1),
                    opacity: isIncoming ? 1 : 0,
                  },
                ],
                { duration: STEP_DURATION_MS, easing: ease, fill: 'forwards' },
              );
              runningAnims.push(anim);
            }
          }

          activeAnimationsRef.current = runningAnims;
          if (runningAnims.length === 0) {
            finishStep();
            return;
          }

          let finished = false;
          const onAllDone = () => {
            if (finished) return;
            finished = true;
            finishStep();
          };

          Promise.all(runningAnims.map((a) => a.finished.catch(() => undefined))).then(onAllDone);
          stepFallbackTimerRef.current = window.setTimeout(onAllDone, STEP_DURATION_MS + 90);
        };

        const targetLook = SCREEN2_LOOKS[targetIdx];
        const imgEl = imgRefs.current[targetLook.id];
        const pendingDecode =
          imgEl && imgEl.complete && imgEl.naturalWidth > 0
            ? Promise.resolve()
            : (decodePromisesRef.current.get(targetLook.id) ?? Promise.resolve());

        let started = false;
        const startOnce = () => {
          if (started) return;
          started = true;
          launchSoloWaapi();
        };
        pendingDecode.then(startOnce);
        swapTimerRef.current = window.setTimeout(startOnce, DECODE_WAIT_CAP_MS);
      },
      [
        cancelSuitAnimations,
        clearStepTimers,
        commitRestingLayout,
        measureActiveGrounding,
        reducedMotion,
      ],
    );

    const stepBy = useCallback(
      (delta: 1 | -1) => {
        const base = isAnimatingRef.current
          ? (queuedStepRef.current?.target ?? targetIndexRef.current)
          : currentIndexRef.current;
        performStep(wrapIndex(base + delta), delta);
      },
      [performStep],
    );

    const resetToOpeningLook = useCallback(() => {
      clearStepTimers();
      cancelSuitAnimations();
      isAnimatingRef.current = false;
      queuedStepRef.current = null;
      currentIndexRef.current = 0;
      targetIndexRef.current = 0;
      setActiveIndex(0);
      setSettledIndex(0);
      setSwapDurationMs(0);
      setSwapOpacity(1);
      commitRestingLayout(0);
      measureActiveGrounding(0);
    }, [cancelSuitAnimations, clearStepTimers, commitRestingLayout, measureActiveGrounding]);

    const getActiveSuitRect = useCallback((): ActiveSuitRectPayload | null => {
      const idx = currentIndexRef.current;
      const look = SCREEN2_LOOKS[idx];
      if (!look) return null;
      const img = imgRefs.current[look.id];
      const slot = slotRefs.current[idx];
      const target = img ?? slot;
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return { index: idx, rect };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        resetToOpeningLook,
        getActiveSuitRect,
      }),
      [getActiveSuitRect, resetToOpeningLook],
    );

    const resetSwipeState = useCallback(() => {
      const active = swipeRef.current;
      swipeRef.current = null;
      const stage = stageRef.current;
      if (stage) {
        stage.removeAttribute('data-swiping');
        stage.style.touchAction = 'pan-y';
        if (active && typeof stage.releasePointerCapture === 'function') {
          try {
            if (stage.hasPointerCapture?.(active.pointerId)) {
              stage.releasePointerCapture(active.pointerId);
            }
          } catch {
            // Ignore release edge cases
          }
        }
      }
    }, []);

    // Cancel any in-flight swipe whenever overlay opens or Screen 2 leaves active state
    useEffect(() => {
      if (!isActive || isOverlayOpen) {
        gestureSeqRef.current += 1;
        resetSwipeState();
      }
    }, [isActive, isOverlayOpen, resetSwipeState]);

    useEffect(() => {
      return () => {
        gestureSeqRef.current += 1;
        resetSwipeState();
        clearStepTimers();
        cancelSuitAnimations();
      };
    }, [cancelSuitAnimations, clearStepTimers, resetSwipeState]);

    const handleStagePointerDown = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isActive || !uiRevealed || isOverlayOpenRef.current) return;
        // Ignore mouse secondary/right clicks
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        // Ignore taps inside controls/header/buttons
        const targetEl = e.target as HTMLElement | null;
        if (targetEl && targetEl.closest('button, nav, header')) return;

        gestureSeqRef.current += 1;
        swipeRef.current = {
          active: true,
          gestureId: gestureSeqRef.current,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          maxDist: 0,
          lockedHorizontal: false,
        };
      },
      [isActive, uiRevealed],
    );

    const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
      const s = swipeRef.current;
      if (!s || !s.active || s.pointerId !== e.pointerId || s.gestureId !== gestureSeqRef.current) {
        return;
      }
      if (!isActive || !uiRevealed || isOverlayOpenRef.current) {
        resetSwipeState();
        return;
      }

      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const dist = Math.hypot(dx, dy);
      if (dist > s.maxDist) s.maxDist = dist;

      // Once user drags >= 12px along horizontal axis, lock swipe and switch touch-action to none
      if (!s.lockedHorizontal && absX >= SWIPE_TAP_MAX_PX && absX > absY * SWIPE_AXIS_RATIO) {
        s.lockedHorizontal = true;
        const stage = stageRef.current;
        if (stage) {
          stage.setAttribute('data-swiping', 'true');
          stage.style.touchAction = 'none';
          try {
            stage.setPointerCapture?.(e.pointerId);
          } catch {
            // Ignore capture errors on synthetic pointers
          }
        }
      }

      if (s.lockedHorizontal) {
        suppressClickUntilRef.current = performance.now() + SWIPE_CLICK_SUPPRESS_MS;
      }
    }, [isActive, uiRevealed, resetSwipeState]);

    const handleStagePointerUp = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        const s = swipeRef.current;
        if (!s || !s.active || s.pointerId !== e.pointerId || s.gestureId !== gestureSeqRef.current) {
          return;
        }
        const dx = e.clientX - s.startX;
        const dy = e.clientY - s.startY;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        const maxDist = Math.max(s.maxDist, Math.hypot(dx, dy));
        const shouldCommitSwipe = absX >= SWIPE_COMMIT_PX && absX > absY * SWIPE_AXIS_RATIO;

        resetSwipeState();

        // Suppress synthetic click after any drag >= 12px or committed swipe
        if (shouldCommitSwipe || maxDist >= SWIPE_TAP_MAX_PX) {
          suppressClickUntilRef.current = performance.now() + SWIPE_CLICK_SUPPRESS_MS;
        }

        if (shouldCommitSwipe && isActive && uiRevealed && !isOverlayOpenRef.current) {
          e.stopPropagation();
          stepBy(dx < 0 ? 1 : -1);
        }
      },
      [isActive, resetSwipeState, stepBy, uiRevealed],
    );

    const handleStagePointerCancel = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        const s = swipeRef.current;
        if (!s || s.pointerId !== e.pointerId) return;
        if (s.maxDist >= SWIPE_TAP_MAX_PX || s.lockedHorizontal) {
          suppressClickUntilRef.current = performance.now() + SWIPE_CLICK_SUPPRESS_MS;
        }
        gestureSeqRef.current += 1;
        resetSwipeState();
      },
      [resetSwipeState],
    );

    const handleActiveSuitClick = (e: React.MouseEvent<HTMLElement>, idx: number) => {
      e.stopPropagation();
      // Suppress synthetic click immediately after swipe / drag (>= 12px)
      if (performance.now() < suppressClickUntilRef.current) {
        e.preventDefault();
        return;
      }
      if (
        !isActive ||
        !uiRevealed ||
        isOverlayOpenRef.current ||
        isAnimatingRef.current ||
        idx !== currentIndexRef.current ||
        !onSelectActiveSuitRef.current
      ) {
        return;
      }
      const payload = getActiveSuitRect();
      if (payload) {
        onSelectActiveSuitRef.current(payload);
      }
    };

    const labels = SCREEN2_NAV_LABELS[lang] || SCREEN2_NAV_LABELS.fr;

    return (
      <div
        ref={rootRef}
        id="screen2CarouselRoot"
        className={`cb-s2-root${isActive ? ' is-active' : ''}`}
        data-mode="solo-front-2d"
        data-current-index={activeIndex}
        data-settled-index={settledIndex}
        data-look-count={LOOK_COUNT}
        data-active-nat-w={metrics.natW}
        data-active-nat-h={metrics.natH}
        data-norm-scale={metrics.normScale}
        data-opaque-h-fill={metrics.opaqueHFill}
        data-standing-h-px={metrics.standingHPx}
        data-standing-h-pct={metrics.standingHPct}
        data-floor-offset-pct={metrics.floorOffsetPct}
        data-cane-offset-y={metrics.caneOffsetY}
        data-center-shift-pct={metrics.centerShiftPct}
        data-revealed={uiRevealed ? 'true' : 'false'}
        data-grounding-floor-y={metrics.floorY}
        data-grounding-delta-px={metrics.gapPx}
        style={{
          opacity: stageReady || uiRevealed ? 1 : 0,
        }}
      >
        <style id="cb-s2-styles">{SCOPED_CSS}</style>

        {/* Sharpened champagne-brass under-arch plinth labels (#D6BE8A + dark backing shadow, zero duplicate baked text) */}
        <div
          className="cb-s2-plinth-labels"
          aria-hidden="true"
          style={{ opacity: stageReady || uiRevealed ? 1 : 0 }}
        >
          <span
            ref={leftPlinthRef}
            id="screen2PlinthLeft"
            className="cb-s2-plinth-label"
          >
            {SCREEN2_SHOWROOM_METRICS.leftPlinthLabel.text}
          </span>
          <span
            ref={rightPlinthRef}
            id="screen2PlinthRight"
            className="cb-s2-plinth-label"
          >
            {SCREEN2_SHOWROOM_METRICS.rightPlinthLabel.text}
          </span>
        </div>

        {/* Strict Single-Suit Front-Facing 2D Stage over Permanent Fixed Layer 0 Backdrop */}
        <div
          ref={stageRef}
          id="screen2StageInner"
          className="cb-s2-stage"
          data-no-screen-nav="true"
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerCancel}
        >
          {SCREEN2_LOOKS.map((look, idx) => {
            const aspect = look.naturalWidth / look.naturalHeight;
            const role = roleForSlot(idx, activeIndex);
            const scanned = boundsMap[look.id];
            const effectiveFloorOffsetPct = scanned ? scanned.botPadPct : look.floorOffsetPct;
            const effectiveNormScale = scanned ? scanned.normScale : look.heightCompensation;
            const effectiveCenterShiftPct = scanned ? scanned.centerShiftPct : 0;
            const padDeltaPct = effectiveFloorOffsetPct - look.floorOffsetPct;

            return (
              <figure
                key={look.id}
                ref={(node) => {
                  slotRefs.current[idx] = node;
                }}
                className="cb-s2-figure-slot"
                data-look-id={look.id}
                data-look-index={idx}
                data-role={role}
                data-scale-lock={look.scaleLock}
                data-norm-scale={effectiveNormScale}
                data-opaque-h-fill={scanned ? scanned.hFill : undefined}
                data-center-shift-pct={effectiveCenterShiftPct}
                aria-hidden={role === 'hidden'}
                onClick={(e) => handleActiveSuitClick(e, idx)}
                style={{
                  aspectRatio: `${look.naturalWidth} / ${look.naturalHeight}`,
                  marginLeft: `calc(var(--cb-s2-fig-h) * ${(-aspect / 2).toFixed(5)})`,
                }}
              >
                <span
                  className="cb-s2-figure-inner"
                  style={{
                    transformOrigin: `50% ${(100 - effectiveFloorOffsetPct).toFixed(2)}%`,
                    transform: `translate3d(${effectiveCenterShiftPct.toFixed(2)}%, ${effectiveFloorOffsetPct.toFixed(2)}%, 0) scale(${effectiveNormScale.toFixed(4)})`,
                  }}
                >
                  {/* Grounding pass directly beneath soles/cane (pointer-events: none, zero fog/haze) */}
                  <span
                    className="cb-s2-floor-ambient"
                    aria-hidden="true"
                    style={{
                      bottom: `${effectiveFloorOffsetPct.toFixed(2)}%`,
                      opacity: groundingVisible ? 1 : 0,
                    }}
                  />

                  {look.contactPoints.map((pt, ptIdx) => {
                    const trackedBottomPct = Math.max(0, pt.bottomPct + padDeltaPct);
                    return (
                      <React.Fragment key={`${look.id}-pt-${ptIdx}`}>
                        <span
                          className="cb-s2-cast-shadow"
                          aria-hidden="true"
                          style={{
                            left: `${pt.xPct}%`,
                            width: `${(pt.kind === 'cane' ? pt.widthPct * 1.25 : pt.widthPct * 1.15).toFixed(2)}%`,
                            bottom: `${trackedBottomPct.toFixed(2)}%`,
                            opacity: groundingVisible ? 1 : 0,
                          }}
                        />
                        <span
                          className={`cb-s2-contact-ao cb-s2-contact-ao--${pt.kind}`}
                          data-contact-kind={pt.kind}
                          aria-hidden="true"
                          style={{
                            left: `${pt.xPct}%`,
                            width: `${pt.widthPct.toFixed(2)}%`,
                            bottom: `${trackedBottomPct.toFixed(2)}%`,
                            opacity: groundingVisible ? 1 : 0,
                          }}
                        />
                        {pt.kind === 'shoe' && (
                          <span
                            className="cb-s2-marble-reflection"
                            aria-hidden="true"
                            style={{
                              left: `${pt.xPct}%`,
                              width: `${(pt.widthPct * 1.1).toFixed(2)}%`,
                              bottom: `${trackedBottomPct.toFixed(2)}%`,
                              opacity: groundingVisible ? 1 : 0,
                            }}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}

                  <img
                    ref={(node) => {
                      imgRefs.current[look.id] = node;
                    }}
                    src={look.src}
                    alt={look.alt[lang]}
                    width={look.naturalWidth}
                    height={look.naturalHeight}
                    loading="eager"
                    decoding="async"
                    draggable={false}
                    className="cb-s2-figure-img"
                  />
                </span>
              </figure>
            );
          })}
        </div>

        {/* Compact bottom-center dock: < COMMANDER N/7 > bar + localized sub-caption directly beneath it */}
        <div
          id="screen2BottomDock"
          className="cb-s2-bottom-dock"
          data-no-screen-nav="true"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            opacity: uiRevealed ? 1 : 0,
            transform: reducedMotion
              ? 'translateX(-50%)'
              : uiRevealed
                ? 'translate3d(-50%, 0, 0)'
                : 'translate3d(-50%, 8px, 0)',
            pointerEvents: uiRevealed ? 'auto' : 'none',
          }}
        >
          <nav
            id="screen2ControlsBar"
            className="cb-s2-pager-cluster"
            aria-label={labels.navAria}
            data-no-screen-nav="true"
          >
            <button
              type="button"
              id="screen2PrevBtn"
              className="cb-s2-nav-arrow"
              aria-label={labels.prevAria}
              onClick={(e) => {
                e.stopPropagation();
                stepBy(-1);
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>

            <button
              type="button"
              id="screen2OrderCtaBtn"
              className="cb-s2-commander-btn"
              data-rtl={lang === 'ar' ? 'true' : 'false'}
              aria-label={`${labels.orderAria} (${activeIndex + 1} / ${LOOK_COUNT})`}
              onClick={(e) => {
                e.stopPropagation();
                if (!isActive || !uiRevealed || isOverlayOpenRef.current || isAnimatingRef.current) {
                  return;
                }
                const payload = getActiveSuitRect();
                if (payload && onSelectActiveSuitRef.current) {
                  onSelectActiveSuitRef.current(payload);
                }
              }}
            >
              <span>{labels.orderCta}</span>
              <span
                id="screen2ActiveNum"
                className="cb-s2-active-num"
                aria-live="polite"
                aria-atomic="true"
                style={{
                  opacity: swapOpacity,
                  transitionDuration: `${swapDurationMs}ms`,
                }}
              >
                {activeIndex + 1}/{LOOK_COUNT}
              </span>
            </button>

            <button
              type="button"
              id="screen2NextBtn"
              className="cb-s2-nav-arrow"
              aria-label={labels.nextAria}
              onClick={(e) => {
                e.stopPropagation();
                stepBy(1);
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </nav>

          <p
            id="screen2SubCaption"
            className="cb-s2-subcaption"
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
          >
            {labels.subCaption}
          </p>
        </div>
      </div>
    );
  },
);

Screen2Carousel.displayName = 'Screen2Carousel';
