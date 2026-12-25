import React, { useCallback, useEffect, useRef, useState } from 'react';
import { computeShowroomFrame, SCREEN2_SHOWROOM_BG_SRC, SCREEN2_SHOWROOM_METRICS } from './looks';
import { ActiveSuitRectPayload, Screen2Carousel, Screen2CarouselHandle } from './Screen2Carousel';
import { Screen3PurchaseOverlay } from './Screen3PurchaseOverlay';
import { LangCode, TransitionPhase } from './types';

interface CinematicTransitionExperienceProps {
  initialLang: LangCode;
  registerApi: (api: {
    startTransition: () => void;
    setLanguage: (lang: LangCode) => void;
    getPhase: () => TransitionPhase;
  }) => void;
  onPhaseChange?: (phase: TransitionPhase) => void;
  onRestoreScreen1?: () => void;
}

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: () => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

const TRANSITION_VIDEO_SRC = '/assets/aistudio/step_1477_media_0_581b7e13.mp4';
const SCREEN2_OPENING_CUTOUT_SRC = '/assets/suits/suit1.png';

const VEIL_RAISE_MS = 350; // 0–350ms: luminous white-gold veil rises to full viewport coverage
const KICKOFF_LEAD_MS = 250; // start video.play() slightly before veil fully finishes so frame 0 is already advancing
const SHADOW_TURN_END_S = 0.55; // 0.00–0.55s: soft diffused shadow/silhouette turn inside white veil
const FULL_REVEAL_PEAK_S = 1.32; // 0.55–1.32s: ghost-to-full clarity ramp peaking on button-close beat
const PULLBACK_START_S = 2.6; // 2.60–5.40s: controlled darken vignette + pull-back (scale 1.0 -> 0.95)
const PULLBACK_END_S = 5.4; // 5.40–6.15s: ramp overlay to true pitch-black #050507
const BLACKOUT_LOCK_S = 6.15; // 6.15–6.40s: hold solid #050507 through final frames of video_1.mp4
const VIDEO_TARGET_DURATION_S = 6.4; // exact duration of step_1477_media_0_581b7e13.mp4 (video_1.mp4)
const PULLBACK_SCALE_END = 0.95; // subtle pull-back matching Suit 1 baseline
const VIGNETTE_PEAK_ALPHA = 0.72; // vignette alpha at 5.40s prior to pitch-black ramp
const PULLBACK_FALLBACK_MS = 260; // quick blackout fallback if `ended` fires early before 6.15s
const END_FALLBACK_PAD_MS = 900; // guarded fallback pad cancelled by runIdRef / clearScheduledWork
const ROOM_REVEAL_DELAY_MS = 80; // fade in Layer 0 around crisp Suit 1 after 80ms
const ROOM_REVEAL_MS = 300; // pure opacity-only Layer 0 fade-in (300ms ease)
const EMBLEM_REVEAL_DELAY_MS = 220; // settle center brand hotspot & compact < 1 > pager
const SETTLE_TOTAL_MS = 400; // total post-handoff settle duration
const WARM_TIMEOUT_MS = 180; // short timeout fallback when rVFC is unavailable or slow
const KICKOFF_TIMEOUT_MS = 260; // safety fallback so playback reveal never stalls
const REDUCED_MOTION_FADE_MS = 200;
const OBSIDIAN_BLACK = '#050507';
const LUX_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

type HandoffStage =
  | 'idle'
  | 'blackoutSettle'
  | 'pullBack'
  | 'silhouetteLock'
  | 'backdropLock'
  | 'suitIlluminate'
  | 'settled';

const BACK_LABELS: Record<LangCode, { aria: string; title: string }> = {
  fr: {
    aria: "Retour à l'accueil Class Body",
    title: "Retour à l'accueil",
  },
  en: {
    aria: 'Return to Class Body entrance',
    title: 'Return to entrance',
  },
  ar: {
    aria: 'العودة إلى واجهة Class Body',
    title: 'العودة إلى البداية',
  },
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smootherstep(t: number): number {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function enforceMutedVideo(video: HTMLVideoElement | null): void {
  if (!video) return;
  video.muted = true;
  video.defaultMuted = true;
  try {
    video.volume = 0;
  } catch {
    // Ignore read-only volume environments (e.g. iOS Safari)
  }
  video.playbackRate = 1;
}

export const CinematicTransitionExperience: React.FC<CinematicTransitionExperienceProps> = ({
  initialLang,
  registerApi,
  onPhaseChange,
  onRestoreScreen1,
}) => {
  const [phase, setPhase] = useState<TransitionPhase>('screen1');
  const [lang, setLang] = useState<LangCode>(initialLang);
  const [shellOpacity, setShellOpacity] = useState<number>(0);

  // Decoupled layer states — persistent <video> is NEVER unmounted or swapped mid-session
  const [veilOpacity, setVeilOpacity] = useState<number>(0);
  const [veilTransitionMs, setVeilTransitionMs] = useState<number>(VEIL_RAISE_MS);
  const [bridgeVisible, setBridgeVisible] = useState<boolean>(false);
  const [bridgeTransitionMs, setBridgeTransitionMs] = useState<number>(0);
  const [bridgeScale, setBridgeScale] = useState<number>(1);
  const [bridgeBackdrop, setBridgeBackdrop] = useState<string>('#FFFFFF');
  const [blackoutOpacity, setBlackoutOpacity] = useState<number>(0);
  const [blackoutTransitionMs, setBlackoutTransitionMs] = useState<number>(0);
  const [handoffStage, setHandoffStage] = useState<HandoffStage>('idle');
  const [screen2Visible, setScreen2Visible] = useState<boolean>(false);
  const [backdropRevealStage, setBackdropRevealStage] = useState<'dark' | 'blurReveal' | 'settled'>('dark');
  const [suitRevealStage, setSuitRevealStage] = useState<'silhouette' | 'illuminating' | 'lit'>('lit');
  const [soloEntryMode, setSoloEntryMode] = useState<boolean>(false);
  const [emblemVisible, setEmblemVisible] = useState<boolean>(false);
  const [reducedMotionActive, setReducedMotionActive] = useState<boolean>(false);
  const [quickViewOpen, setQuickViewOpen] = useState<boolean>(false);
  const [quickViewPayload, setQuickViewPayload] = useState<ActiveSuitRectPayload | null>(null);

  const handleSelectActiveSuit = useCallback((payload: ActiveSuitRectPayload) => {
    setQuickViewPayload(payload);
    setQuickViewOpen(true);
  }, []);

  const handleCloseQuickView = useCallback(() => {
    setQuickViewOpen(false);
  }, []);

  const mountedRef = useRef<boolean>(true);
  const phaseRef = useRef<TransitionPhase>('screen1');
  const handoffStageRef = useRef<HandoffStage>('idle');
  const isTransitioningRef = useRef<boolean>(false);
  const runIdRef = useRef<number>(0);
  const bridgeVideoRef = useRef<HTMLVideoElement | null>(null);
  const bridgeLayerRef = useRef<HTMLDivElement | null>(null);
  const blackoutLayerRef = useRef<HTMLDivElement | null>(null);
  const veilLayerRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const backdropImgRef = useRef<HTMLImageElement | null>(null);
  const centerBrandBtnRef = useRef<HTMLButtonElement | null>(null);
  const carouselRef = useRef<Screen2CarouselHandle | null>(null);
  const returnRafRef = useRef<number | null>(null);
  const emergenceRafRef = useRef<number | null>(null);
  const viewportSyncRafRef = useRef<number | null>(null);
  const rvfcHandleRef = useRef<number | null>(null);
  const warmListenerCleanupRef = useRef<(() => void) | null>(null);
  const timersRef = useRef<number[]>([]);
  const hasCompletedBridgeRef = useRef<boolean>(false);
  const hasPreStagedScreen2Ref = useRef<boolean>(false);
  const hasRevealedBridgeRef = useRef<boolean>(false);
  const hasLockedFullClarityRef = useRef<boolean>(false);
  const endFallbackTimerRef = useRef<number | null>(null);
  const blackoutAlphaRef = useRef<number>(0);
  const isWarmReadyRef = useRef<boolean>(false);
  const onPhaseChangeRef = useRef(onPhaseChange);
  const onRestoreRef = useRef(onRestoreScreen1);

  onPhaseChangeRef.current = onPhaseChange;
  onRestoreRef.current = onRestoreScreen1;

  const scheduleTimer = useCallback((fn: () => void, delayMs: number): number => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      if (mountedRef.current) {
        fn();
      }
    }, delayMs);
    timersRef.current.push(id);
    return id;
  }, []);

  const updatePhase = useCallback((next: TransitionPhase) => {
    phaseRef.current = next;
    if (mountedRef.current) {
      setPhase(next);
    }
    onPhaseChangeRef.current?.(next);
  }, []);

  const cancelRvfc = useCallback(() => {
    const video = bridgeVideoRef.current as VideoWithRVFC | null;
    if (
      video &&
      rvfcHandleRef.current !== null &&
      typeof video.cancelVideoFrameCallback === 'function'
    ) {
      try {
        video.cancelVideoFrameCallback(rvfcHandleRef.current);
      } catch {
        // Ignore stale handle cancellation errors
      }
    }
    rvfcHandleRef.current = null;
  }, []);

  const clearWarmListener = useCallback(() => {
    if (warmListenerCleanupRef.current) {
      warmListenerCleanupRef.current();
      warmListenerCleanupRef.current = null;
    }
  }, []);

  const clearScheduledWork = useCallback(() => {
    cancelRvfc();
    clearWarmListener();
    if (returnRafRef.current !== null) {
      window.cancelAnimationFrame(returnRafRef.current);
      returnRafRef.current = null;
    }
    if (emergenceRafRef.current !== null) {
      window.cancelAnimationFrame(emergenceRafRef.current);
      emergenceRafRef.current = null;
    }
    if (viewportSyncRafRef.current !== null) {
      window.cancelAnimationFrame(viewportSyncRafRef.current);
      viewportSyncRafRef.current = null;
    }
    if (timersRef.current.length > 0) {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    }
    if (endFallbackTimerRef.current !== null) {
      window.clearTimeout(endFallbackTimerRef.current);
      endFallbackTimerRef.current = null;
    }
  }, [cancelRvfc, clearWarmListener]);

  const setHandoffStageSync = useCallback((next: HandoffStage) => {
    handoffStageRef.current = next;
    if (mountedRef.current) {
      setHandoffStage(next);
    }
    if (shellRef.current) {
      shellRef.current.setAttribute('data-handoff-stage', next);
    }
  }, []);

  const applyBlackoutAlpha = useCallback((alpha: number, transitionMs = 0, forceSolid = false) => {
    const clamped = clamp01(alpha);
    blackoutAlphaRef.current = clamped;
    const el = blackoutLayerRef.current;
    if (el) {
      el.style.transition = transitionMs > 0 ? `opacity ${transitionMs}ms ease` : 'none';
      el.style.opacity = clamped.toFixed(4);
      el.setAttribute('data-blackout-opacity', clamped.toFixed(3));
      if (forceSolid || clamped >= 0.995) {
        el.style.background = OBSIDIAN_BLACK;
      } else if (clamped <= 0.001) {
        el.style.background = 'transparent';
      } else {
        // Controlled vignette darken (2.60s–5.40s) tightening smoothly into solid #050507 (5.40s–6.15s)
        const vNorm = clamp01(clamped / VIGNETTE_PEAK_ALPHA);
        const rampNorm = clamp01((clamped - VIGNETTE_PEAK_ALPHA) / (1 - VIGNETTE_PEAK_ALPHA));
        const innerAlpha = rampNorm > 0 ? 0.24 + 0.76 * rampNorm : 0.24 * vNorm;
        const innerStop = Math.round(Math.max(0, (1 - vNorm) * 56) * (1 - rampNorm));
        const midStop = Math.round(Math.max(24, (1 - vNorm) * 86) * (1 - rampNorm));
        el.style.background = `radial-gradient(ellipse 68% 76% at 50% 48%, rgba(5, 5, 7, ${innerAlpha.toFixed(3)}) ${innerStop}%, rgba(5, 5, 7, ${Math.min(1, clamped * 1.15).toFixed(3)}) ${midStop}%, ${OBSIDIAN_BLACK} 100%)`;
      }
    }
  }, []);

  // Direct DOM write helper — GPU-composited opacity & translate3d transform only (zero React re-renders)
  const applyEmergenceStyles = useCallback(
    (videoOpacity: number, videoScale: number, veilAlpha: number, stageLabel: string) => {
      const video = bridgeVideoRef.current;
      const veil = veilLayerRef.current;
      const layer = bridgeLayerRef.current;
      if (video) {
        video.style.opacity = String(videoOpacity);
        video.style.transform = `translate3d(0, 0, 0) scale(${videoScale.toFixed(4)})`;
      }
      if (veil) {
        veil.style.opacity = String(veilAlpha);
        veil.setAttribute('data-veil-opacity', veilAlpha.toFixed(3));
      }
      if (layer) {
        layer.setAttribute('data-emergence-stage', stageLabel);
      }
    },
    [],
  );

  // Warm/decode frame 0 directly into GPU memory without unmounting <video> or swapping src
  const warmFrameZero = useCallback(() => {
    const video = bridgeVideoRef.current as VideoWithRVFC | null;
    if (!video || !mountedRef.current) return;

    enforceMutedVideo(video);
    clearWarmListener();
    cancelRvfc();
    isWarmReadyRef.current = false;

    const finalizeWarm = () => {
      if (!mountedRef.current) return;
      isWarmReadyRef.current = true;
      if (phaseRef.current === 'screen1' && bridgeLayerRef.current) {
        bridgeLayerRef.current.setAttribute('data-frame-warmed', 'true');
      }
    };

    const runSeekWarm = () => {
      if (!mountedRef.current || !bridgeVideoRef.current) return;
      if (phaseRef.current !== 'screen1' && phaseRef.current !== 'returningToScreen1') return;

      const v = bridgeVideoRef.current as VideoWithRVFC;
      enforceMutedVideo(v);
      try {
        v.pause();
        // Tiny non-zero seek forces decoder rasterization of frame 0 into GPU memory
        v.currentTime = v.currentTime === 0.001 ? 0 : 0.001;
      } catch {
        finalizeWarm();
        return;
      }

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        cancelRvfc();
        finalizeWarm();
      };

      const timeoutId = window.setTimeout(finish, WARM_TIMEOUT_MS);
      timersRef.current.push(timeoutId);

      if (typeof v.requestVideoFrameCallback === 'function') {
        try {
          rvfcHandleRef.current = v.requestVideoFrameCallback(() => {
            window.clearTimeout(timeoutId);
            timersRef.current = timersRef.current.filter((t) => t !== timeoutId);
            finish();
          });
        } catch {
          // Fallback timeout handles completion cleanly
        }
      }
    };

    if (video.readyState >= 2) {
      runSeekWarm();
      return;
    }

    const onReady = () => {
      clearWarmListener();
      runSeekWarm();
    };
    video.addEventListener('loadeddata', onReady, { once: true });
    video.addEventListener('canplay', onReady, { once: true });
    warmListenerCleanupRef.current = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
    };
  }, [cancelRvfc, clearWarmListener]);

  const resetPersistentVideo = useCallback(() => {
    const video = bridgeVideoRef.current;
    if (!video) return;
    enforceMutedVideo(video);
    try {
      video.pause();
      if (video.readyState >= 1) {
        video.currentTime = 0;
      }
      video.style.opacity = '1';
      video.style.transform = 'translate3d(0, 0, 0) scale(1)';
    } catch {
      // Ignore reset edge cases before metadata arrives
    }
  }, []);

  // Preload & GPU-decode the architectural showroom backdrop + opening cutout upfront + warm frame 0
  useEffect(() => {
    mountedRef.current = true;

    [SCREEN2_SHOWROOM_BG_SRC, SCREEN2_OPENING_CUTOUT_SRC].forEach((src) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {
          // Ignore decode rejection if cancelled or unsupported
        });
      }
    });

    const video = bridgeVideoRef.current;
    if (video) {
      enforceMutedVideo(video);
    }
    warmFrameZero();

    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      isTransitioningRef.current = false;
      clearScheduledWork();
      resetPersistentVideo();
    };
  }, [clearScheduledWork, resetPersistentVideo, warmFrameZero]);

  const syncShowroomLayout = useCallback(() => {
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    const frame = computeShowroomFrame(vw, vh);
    const { width: iw, height: ih, centerBrandHotspot } = SCREEN2_SHOWROOM_METRICS;

    const bg = backdropImgRef.current;
    if (bg) {
      if (frame.isPortraitMobile) {
        bg.style.position = 'fixed';
        bg.style.inset = 'auto';
        bg.style.left = `${frame.offsetX.toFixed(1)}px`;
        bg.style.top = `${frame.offsetY.toFixed(1)}px`;
        bg.style.width = `${frame.renderedW.toFixed(1)}px`;
        bg.style.height = `${frame.renderedH.toFixed(1)}px`;
        bg.style.maxWidth = 'none';
        bg.style.maxHeight = 'none';
        bg.style.objectFit = 'fill';
        bg.style.webkitMaskImage =
          'linear-gradient(to bottom, transparent 0%, #000 5%, #000 90%, transparent 100%)';
        bg.style.maskImage =
          'linear-gradient(to bottom, transparent 0%, #000 5%, #000 90%, transparent 100%)';
      } else {
        bg.style.position = 'fixed';
        bg.style.left = `${frame.offsetX.toFixed(1)}px`;
        bg.style.top = `${frame.offsetY.toFixed(1)}px`;
        bg.style.width = `${frame.renderedW.toFixed(1)}px`;
        bg.style.height = `${frame.renderedH.toFixed(1)}px`;
        bg.style.maxWidth = 'none';
        bg.style.maxHeight = 'none';
        bg.style.objectFit = 'fill';
        bg.style.webkitMaskImage = 'none';
        bg.style.maskImage = 'none';
      }
    }

    const btn = centerBrandBtnRef.current;
    if (btn) {
      const leftPx =
        frame.offsetX + ((centerBrandHotspot.cx - centerBrandHotspot.width / 2) / iw) * frame.renderedW;
      const topPx = Math.max(
        frame.safeTopPx - 8,
        frame.offsetY + (centerBrandHotspot.topY / ih) * frame.renderedH,
      );
      const widthPx = (centerBrandHotspot.width / iw) * frame.renderedW;
      const heightPx = (centerBrandHotspot.height / ih) * frame.renderedH;

      btn.style.left = `${leftPx.toFixed(1)}px`;
      btn.style.top = `${topPx.toFixed(1)}px`;
      btn.style.width = `${widthPx.toFixed(1)}px`;
      btn.style.height = `${heightPx.toFixed(1)}px`;
    }
  }, []);

  // Re-sync showroom backdrop & brand hotspot whenever Screen 2 enters or viewport changes
  useEffect(() => {
    syncShowroomLayout();
  }, [phase, syncShowroomLayout]);

  // Coalesced ResizeObserver + fullscreenchange sync into one rAF pass (prevents white freeze & NEVER re-triggers entry)
  useEffect(() => {
    const syncViewportParity = () => {
      if (viewportSyncRafRef.current !== null) return;
      viewportSyncRafRef.current = window.requestAnimationFrame(() => {
        viewportSyncRafRef.current = null;
        if (!mountedRef.current) return;
        syncShowroomLayout();

        // Enforce dark shell ground & cleared overlays whenever Screen 2 is already settled
        if (phaseRef.current === 'screen2') {
          if (shellRef.current) {
            shellRef.current.style.backgroundColor = OBSIDIAN_BLACK;
          }
          if (handoffStageRef.current === 'settled') {
            if (veilLayerRef.current) {
              veilLayerRef.current.style.transition = 'none';
              veilLayerRef.current.style.opacity = '0';
              veilLayerRef.current.setAttribute('data-veil-opacity', '0');
            }
            if (blackoutLayerRef.current) {
              blackoutLayerRef.current.style.transition = 'none';
              blackoutLayerRef.current.style.opacity = '0';
              blackoutLayerRef.current.setAttribute('data-blackout-opacity', '0');
              blackoutAlphaRef.current = 0;
            }
            if (bridgeLayerRef.current) {
              bridgeLayerRef.current.style.transition = 'none';
              bridgeLayerRef.current.style.opacity = '0';
              bridgeLayerRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
            }
          }
        }
      });
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(syncViewportParity);
      ro.observe(document.documentElement);
    }
    window.addEventListener('resize', syncViewportParity);
    document.addEventListener('fullscreenchange', syncViewportParity);
    document.addEventListener('webkitfullscreenchange', syncViewportParity);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', syncViewportParity);
      document.removeEventListener('fullscreenchange', syncViewportParity);
      document.removeEventListener('webkitfullscreenchange', syncViewportParity);
      if (viewportSyncRafRef.current !== null) {
        window.cancelAnimationFrame(viewportSyncRafRef.current);
        viewportSyncRafRef.current = null;
      }
    };
  }, []);

  const completeBridgeToScreen2 = useCallback(
    (activeRunId: number, isReducedMotion = false) => {
      if (hasCompletedBridgeRef.current) return;
      if (runIdRef.current !== activeRunId) return;
      if (phaseRef.current === 'screen1' || phaseRef.current === 'returningToScreen1') return;

      hasCompletedBridgeRef.current = true;
      clearScheduledWork();

      const video = bridgeVideoRef.current;
      if (video) {
        try {
          video.pause();
        } catch {
          // Ignore pause edge cases
        }
      }

      // Ensure luminous veil is completely cleared and bridge is framed in obsidian before Phase B
      applyEmergenceStyles(1, 1, 0, 'settled');
      setBridgeBackdrop(OBSIDIAN_BLACK);
      setVeilTransitionMs(0);
      setVeilOpacity(0);
      setScreen2Visible(true);
      hasPreStagedScreen2Ref.current = true;
      updatePhase('screen2');

      if (isReducedMotion) {
        applyBlackoutAlpha(0, 0);
        setBlackoutTransitionMs(0);
        setBlackoutOpacity(0);
        setBridgeScale(1);
        setBridgeTransitionMs(0);
        setBridgeVisible(false);
        setSuitRevealStage('lit');
        setSoloEntryMode(false);
        setBackdropRevealStage('settled');
        setHandoffStageSync('settled');
        scheduleTimer(() => {
          if (runIdRef.current === activeRunId && phaseRef.current === 'screen2') {
            setEmblemVisible(true);
          }
        }, 60);
        return;
      }

      const startPitchBlackHandoff = () => {
        if (!mountedRef.current || runIdRef.current !== activeRunId || phaseRef.current !== 'screen2') {
          return;
        }

        // Exact 6.4s handoff: hide video bridge & clear blackout IMMEDIATELY so Suit 1 appears at
        // opacity: 1, filter: none, ZERO post-reveal dimming dip over Suit 1, surrounded by #050507.
        setHandoffStageSync('suitIlluminate');
        setBackdropRevealStage('dark');
        setSuitRevealStage('lit');
        setSoloEntryMode(false);
        setBridgeBackdrop(OBSIDIAN_BLACK);
        setBridgeTransitionMs(0);
        setBridgeScale(PULLBACK_SCALE_END);
        setBridgeVisible(false);

        if (bridgeVideoRef.current) {
          bridgeVideoRef.current.style.opacity = '0';
          bridgeVideoRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
        }
        if (bridgeLayerRef.current) {
          bridgeLayerRef.current.style.transition = 'none';
          bridgeLayerRef.current.style.backgroundColor = OBSIDIAN_BLACK;
          bridgeLayerRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
          bridgeLayerRef.current.style.opacity = '0';
          bridgeLayerRef.current.setAttribute('data-pullback-scale', PULLBACK_SCALE_END.toFixed(4));
        }

        // Clear blackout instantly — Layer 0 starts dark (#050507) BEHIND crisp un-dimmed Suit 1
        applyBlackoutAlpha(0, 0);
        setBlackoutTransitionMs(0);
        setBlackoutOpacity(0);

        // Fade in Layer 0 (walls, frames, marble floor) around Suit 1 — opacity-only, 80ms delay, 300ms ease
        scheduleTimer(() => {
          if (!mountedRef.current || runIdRef.current !== activeRunId || phaseRef.current !== 'screen2') {
            return;
          }
          setHandoffStageSync('backdropLock');
          setBackdropRevealStage('settled');
        }, ROOM_REVEAL_DELAY_MS);

        scheduleTimer(() => {
          if (!mountedRef.current || runIdRef.current !== activeRunId || phaseRef.current !== 'screen2') {
            return;
          }
          setEmblemVisible(true);
        }, EMBLEM_REVEAL_DELAY_MS);

        scheduleTimer(() => {
          if (!mountedRef.current || runIdRef.current !== activeRunId || phaseRef.current !== 'screen2') {
            return;
          }
          setHandoffStageSync('settled');
          setBackdropRevealStage('settled');
          setSuitRevealStage('lit');
          setSoloEntryMode(false);
        }, SETTLE_TOTAL_MS);
      };

      if (blackoutAlphaRef.current < 0.98) {
        // Fallback when `ended` fires before blackout reached 1 (e.g. seek/stall): pull back + darken to #050507 first
        setHandoffStageSync('blackoutSettle');
        if (bridgeLayerRef.current) {
          bridgeLayerRef.current.style.transition = `transform ${PULLBACK_FALLBACK_MS}ms ease-in`;
          bridgeLayerRef.current.style.transform = `translate3d(0, 0, 0) scale(${PULLBACK_SCALE_END})`;
          bridgeLayerRef.current.setAttribute('data-pullback-scale', PULLBACK_SCALE_END.toFixed(4));
        }
        setBridgeScale(PULLBACK_SCALE_END);
        setBlackoutTransitionMs(PULLBACK_FALLBACK_MS);
        setBlackoutOpacity(1);
        applyBlackoutAlpha(1, PULLBACK_FALLBACK_MS, true);
        scheduleTimer(startPitchBlackHandoff, PULLBACK_FALLBACK_MS);
      } else {
        applyBlackoutAlpha(1, 0, true);
        setBlackoutOpacity(1);
        startPitchBlackHandoff();
      }
    },
    [applyBlackoutAlpha, applyEmergenceStyles, clearScheduledWork, scheduleTimer, setHandoffStageSync, updatePhase],
  );

  // Exact 6.4s timeline envelope driven directly by video.currentTime:
  //   0.00–2.50s: normal playback (scale 1.0, overlay opacity 0)
  //   2.60–5.40s: controlled darken vignette + pull-back (scale 1.0 -> 0.95)
  //   5.40–6.15s: ramp overlay to true pitch-black #050507
  //   6.15–6.40s: hold solid #050507 through final frames of video_1.mp4
  const startEmergenceLoop = useCallback(
    (activeRunId: number) => {
      if (emergenceRafRef.current !== null) {
        window.cancelAnimationFrame(emergenceRafRef.current);
        emergenceRafRef.current = null;
      }

      const tick = () => {
        if (
          !mountedRef.current ||
          runIdRef.current !== activeRunId ||
          phaseRef.current !== 'figureReveal'
        ) {
          emergenceRafRef.current = null;
          return;
        }

        const video = bridgeVideoRef.current;
        if (!video) {
          emergenceRafRef.current = null;
          return;
        }

        enforceMutedVideo(video);
        const vt = Math.max(0, video.currentTime || 0);
        const layer = bridgeLayerRef.current;
        if (layer) {
          layer.setAttribute('data-video-time', vt.toFixed(3));
          layer.setAttribute('data-video-duration', VIDEO_TARGET_DURATION_S.toFixed(1));
        }

        if (vt < SHADOW_TURN_END_S) {
          const p = smootherstep(vt / SHADOW_TURN_END_S);
          const videoOp = 0.24 + 0.34 * p; // 0.24 -> 0.58
          const veilOp = 0.78 - 0.36 * p; // 0.78 -> 0.42
          const scale = 1.022 - 0.011 * p; // 1.022 -> 1.011
          applyEmergenceStyles(videoOp, scale, veilOp, 'shadowTurn');
          if (layer) layer.setAttribute('data-pullback-scale', '1.0000');
          applyBlackoutAlpha(0, 0);
        } else if (vt < FULL_REVEAL_PEAK_S) {
          const p = smootherstep(
            (vt - SHADOW_TURN_END_S) / (FULL_REVEAL_PEAK_S - SHADOW_TURN_END_S),
          );
          const videoOp = 0.58 + 0.42 * p; // 0.58 -> 1.00
          const veilOp = 0.42 * (1 - p); // 0.42 -> 0.00
          const scale = 1.011 * (1 - p) + p; // 1.011 -> 1.000
          applyEmergenceStyles(videoOp, scale, veilOp, 'ghostToFull');
          if (layer) layer.setAttribute('data-pullback-scale', '1.0000');
          applyBlackoutAlpha(0, 0);
        } else {
          // Pre-stage Screen 2 (Suit 1 ready at opacity 1, Layer 0 dark #050507) once clarity locks
          if (!hasLockedFullClarityRef.current) {
            hasLockedFullClarityRef.current = true;
            applyEmergenceStyles(1, 1, 0, 'fullClarity');
            setVeilOpacity(0);
            setBridgeBackdrop(OBSIDIAN_BLACK);
            if (!hasPreStagedScreen2Ref.current) {
              hasPreStagedScreen2Ref.current = true;
              setScreen2Visible(true);
            }
          }

          if (vt < PULLBACK_START_S) {
            if (layer) {
              layer.style.transition = 'none';
              layer.style.transform = 'translate3d(0, 0, 0) scale(1)';
              layer.setAttribute('data-pullback-scale', '1.0000');
              layer.setAttribute('data-emergence-stage', 'normalPlay');
            }
            applyBlackoutAlpha(0, 0);
          } else if (vt < PULLBACK_END_S) {
            const p = smootherstep((vt - PULLBACK_START_S) / (PULLBACK_END_S - PULLBACK_START_S));
            const pullScale = 1 - (1 - PULLBACK_SCALE_END) * p; // 1.00 -> 0.95
            const vigAlpha = VIGNETTE_PEAK_ALPHA * p; // 0.00 -> 0.72
            if (handoffStageRef.current !== 'pullBack') {
              setHandoffStageSync('pullBack');
            }
            if (layer) {
              layer.style.transition = 'none';
              layer.style.transform = `translate3d(0, 0, 0) scale(${pullScale.toFixed(4)})`;
              layer.setAttribute('data-pullback-scale', pullScale.toFixed(4));
              layer.setAttribute('data-emergence-stage', 'vignettePullBack');
            }
            applyBlackoutAlpha(vigAlpha, 0);
          } else if (vt < BLACKOUT_LOCK_S) {
            const p = smootherstep((vt - PULLBACK_END_S) / (BLACKOUT_LOCK_S - PULLBACK_END_S));
            const blackoutP = VIGNETTE_PEAK_ALPHA + (1 - VIGNETTE_PEAK_ALPHA) * p; // 0.72 -> 1.00
            if (handoffStageRef.current !== 'blackoutSettle') {
              setHandoffStageSync('blackoutSettle');
            }
            if (layer) {
              layer.style.transition = 'none';
              layer.style.transform = `translate3d(0, 0, 0) scale(${PULLBACK_SCALE_END})`;
              layer.setAttribute('data-pullback-scale', PULLBACK_SCALE_END.toFixed(4));
              layer.setAttribute('data-emergence-stage', 'blackoutRamp');
            }
            applyBlackoutAlpha(blackoutP, 0, blackoutP >= 0.995);
          } else {
            // 6.15–6.40s: hold solid #050507 through final frames directly into Suit 1
            if (handoffStageRef.current !== 'blackoutSettle') {
              setHandoffStageSync('blackoutSettle');
            }
            if (layer) {
              layer.style.transition = 'none';
              layer.style.transform = `translate3d(0, 0, 0) scale(${PULLBACK_SCALE_END})`;
              layer.setAttribute('data-pullback-scale', PULLBACK_SCALE_END.toFixed(4));
              layer.setAttribute('data-emergence-stage', 'pitchBlackHold');
            }
            applyBlackoutAlpha(1, 0, true);
          }
        }

        emergenceRafRef.current = window.requestAnimationFrame(tick);
      };

      emergenceRafRef.current = window.requestAnimationFrame(tick);
    },
    [applyBlackoutAlpha, applyEmergenceStyles, setHandoffStageSync],
  );

  const armEndFallbackTimer = useCallback(
    (activeRunId: number) => {
      if (endFallbackTimerRef.current !== null) {
        window.clearTimeout(endFallbackTimerRef.current);
        endFallbackTimerRef.current = null;
      }
      const video = bridgeVideoRef.current;
      const elapsedMs = Math.max(0, (video?.currentTime || 0) * 1000);
      const totalMs = Math.round(VIDEO_TARGET_DURATION_S * 1000 + END_FALLBACK_PAD_MS);
      const remainingMs = Math.max(320, totalMs - elapsedMs);
      endFallbackTimerRef.current = window.setTimeout(() => {
        endFallbackTimerRef.current = null;
        if (mountedRef.current && runIdRef.current === activeRunId && !hasCompletedBridgeRef.current) {
          completeBridgeToScreen2(activeRunId, false);
        }
      }, remainingMs);
    },
    [completeBridgeToScreen2],
  );

  // Reveal bridge layer ONLY once playback is truly advancing past frame 0 behind the luminous veil
  const revealBridgeWhenAdvancing = useCallback(
    (activeRunId: number) => {
      if (hasRevealedBridgeRef.current) return;
      if (!mountedRef.current || runIdRef.current !== activeRunId) return;
      if (phaseRef.current !== 'whiteWash') return;

      hasRevealedBridgeRef.current = true;
      hasLockedFullClarityRef.current = false;
      cancelRvfc();
      hasPreStagedScreen2Ref.current = false;
      setScreen2Visible(false);
      setBridgeBackdrop(OBSIDIAN_BLACK);
      setBridgeTransitionMs(0);
      setBridgeScale(1);
      setBlackoutTransitionMs(0);
      setBlackoutOpacity(0);
      applyBlackoutAlpha(0, 0);
      setVeilTransitionMs(0);
      if (veilLayerRef.current) {
        veilLayerRef.current.style.transition = 'none';
      }
      if (bridgeLayerRef.current) {
        bridgeLayerRef.current.style.transition = 'none';
        bridgeLayerRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
        bridgeLayerRef.current.style.opacity = '1';
      }
      applyEmergenceStyles(0.24, 1.022, 0.78, 'shadowTurn');
      setBridgeVisible(true);
      updatePhase('figureReveal');
      startEmergenceLoop(activeRunId);
      // Guarded dynamic fallback timer cancelled by runIdRef / clearScheduledWork on `ended`, `error`, or return
      armEndFallbackTimer(activeRunId);
    },
    [
      applyBlackoutAlpha,
      applyEmergenceStyles,
      armEndFallbackTimer,
      cancelRvfc,
      startEmergenceLoop,
      updatePhase,
    ],
  );

  // Kick off muted playback silently while still masked behind the luminous white-gold veil
  const kickoffPlaybackBehindVeil = useCallback(
    (activeRunId: number) => {
      const video = bridgeVideoRef.current as VideoWithRVFC | null;
      if (!video) {
        completeBridgeToScreen2(activeRunId, false);
        return;
      }

      clearWarmListener();
      enforceMutedVideo(video);

      try {
        if (video.currentTime > 0.02) {
          video.currentTime = 0;
        }
      } catch {
        // Ignore seek edge cases prior to metadata
      }

      const waitAndReveal = () => {
        if (!mountedRef.current || runIdRef.current !== activeRunId) return;
        // Safety fallback so transition never hangs if browser defers rVFC / playing events
        scheduleTimer(() => {
          if (runIdRef.current === activeRunId && !hasRevealedBridgeRef.current) {
            revealBridgeWhenAdvancing(activeRunId);
          }
        }, KICKOFF_TIMEOUT_MS);

        if (typeof video.requestVideoFrameCallback === 'function') {
          try {
            rvfcHandleRef.current = video.requestVideoFrameCallback(() => {
              if (!mountedRef.current || runIdRef.current !== activeRunId) return;
              if (video.currentTime > 0 || !video.paused) {
                revealBridgeWhenAdvancing(activeRunId);
              }
            });
          } catch {
            // Fall through to playing/timeout check
          }
        }
      };

      const playPromise = video.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            waitAndReveal();
          })
          .catch(() => {
            if (!mountedRef.current || runIdRef.current !== activeRunId) return;
            if (phaseRef.current === 'screen1' || phaseRef.current === 'returningToScreen1') return;
            // Playback strictly blocked -> clean fallback to Screen 2
            completeBridgeToScreen2(activeRunId, false);
          });
      } else {
        waitAndReveal();
      }
    },
    [clearWarmListener, completeBridgeToScreen2, revealBridgeWhenAdvancing, scheduleTimer],
  );

  const startTransition = useCallback(() => {
    if (isTransitioningRef.current || phaseRef.current !== 'screen1') return;

    isTransitioningRef.current = true;
    const activeRunId = runIdRef.current + 1;
    runIdRef.current = activeRunId;
    clearScheduledWork();
    hasCompletedBridgeRef.current = false;
    hasPreStagedScreen2Ref.current = false;
    hasRevealedBridgeRef.current = false;
    hasLockedFullClarityRef.current = false;

    const reduceMotion = prefersReducedMotion();
    setReducedMotionActive(reduceMotion);
    setShellOpacity(1);
    setEmblemVisible(false);
    setBackdropRevealStage('dark');
    setSuitRevealStage('lit');
    setSoloEntryMode(false);
    setHandoffStageSync('idle');
    setBridgeTransitionMs(0);
    setBridgeScale(1);
    setBridgeVisible(false);
    setBlackoutTransitionMs(0);
    setBlackoutOpacity(0);
    applyBlackoutAlpha(0, 0);
    setScreen2Visible(false);

    if (reduceMotion) {
      // Fast accessible cross-fade directly to Screen 2 with no heavy veil or video delay
      setVeilTransitionMs(0);
      setVeilOpacity(0);
      if (veilLayerRef.current) {
        veilLayerRef.current.style.transition = 'none';
        veilLayerRef.current.style.opacity = '0';
      }
      resetPersistentVideo();
      updatePhase('figureReveal');
      completeBridgeToScreen2(activeRunId, true);
      return;
    }

    // Step 1 (0–350ms): Raise bright luminous white-gold veil to full viewport coverage over Screen 1
    if (veilLayerRef.current) {
      veilLayerRef.current.style.transition = `opacity ${VEIL_RAISE_MS}ms ${LUX_EASE}`;
      veilLayerRef.current.style.opacity = '0';
    }
    setVeilTransitionMs(VEIL_RAISE_MS);
    setVeilOpacity(0);
    updatePhase('whiteWash');

    const raiseRaf = window.requestAnimationFrame(() => {
      if (!mountedRef.current || runIdRef.current !== activeRunId) return;
      if (veilLayerRef.current) {
        veilLayerRef.current.style.opacity = '1';
      }
      setVeilOpacity(1);
    });
    returnRafRef.current = raiseRaf;

    // Step 2: Kick off muted video.play() slightly BEFORE veil finishes raising so frame 0 is already advancing
    scheduleTimer(() => {
      if (runIdRef.current !== activeRunId || phaseRef.current !== 'whiteWash') return;
      kickoffPlaybackBehindVeil(activeRunId);
    }, KICKOFF_LEAD_MS);

    // Step 3: Reveal bridge once veil completes if playback has already begun advancing
    scheduleTimer(() => {
      if (runIdRef.current !== activeRunId || phaseRef.current !== 'whiteWash') return;
      const v = bridgeVideoRef.current;
      if (v && !v.paused && v.currentTime > 0) {
        revealBridgeWhenAdvancing(activeRunId);
      }
    }, VEIL_RAISE_MS);
  }, [
    applyBlackoutAlpha,
    clearScheduledWork,
    completeBridgeToScreen2,
    kickoffPlaybackBehindVeil,
    resetPersistentVideo,
    revealBridgeWhenAdvancing,
    scheduleTimer,
    setHandoffStageSync,
    updatePhase,
  ]);

  const handleBridgePlaying = useCallback(() => {
    if (phaseRef.current !== 'whiteWash' || hasRevealedBridgeRef.current) return;
    const v = bridgeVideoRef.current;
    // Wait until currentTime advances past 0 (or veil hits near-full coverage) before lifting video opacity
    if (v && v.currentTime > 0) {
      revealBridgeWhenAdvancing(runIdRef.current);
    }
  }, [revealBridgeWhenAdvancing]);

  const handleBridgeTimeUpdate = useCallback(() => {
    if (phaseRef.current !== 'whiteWash' || hasRevealedBridgeRef.current) return;
    const v = bridgeVideoRef.current;
    if (v && v.currentTime > 0) {
      revealBridgeWhenAdvancing(runIdRef.current);
    }
  }, [revealBridgeWhenAdvancing]);

  const handleBridgeLoadedMetadata = useCallback(() => {
    enforceMutedVideo(bridgeVideoRef.current);
    if (phaseRef.current === 'figureReveal' && !hasCompletedBridgeRef.current) {
      armEndFallbackTimer(runIdRef.current);
    }
  }, [armEndFallbackTimer]);

  const handleBridgeVolumeChange = useCallback(() => {
    enforceMutedVideo(bridgeVideoRef.current);
  }, []);

  const handleBridgeEnded = useCallback(() => {
    if (phaseRef.current !== 'figureReveal' && phaseRef.current !== 'whiteWash') return;
    completeBridgeToScreen2(runIdRef.current, false);
  }, [completeBridgeToScreen2]);

  const handleBridgeError = useCallback(() => {
    if (phaseRef.current !== 'figureReveal' && phaseRef.current !== 'whiteWash') return;
    completeBridgeToScreen2(runIdRef.current, false);
  }, [completeBridgeToScreen2]);

  const handleBackToScreen1 = useCallback(() => {
    if (
      phaseRef.current !== 'screen2' &&
      phaseRef.current !== 'whiteWash' &&
      phaseRef.current !== 'figureReveal'
    ) {
      return;
    }

    runIdRef.current += 1;
    clearScheduledWork();
    updatePhase('returningToScreen1');
    setHandoffStageSync('idle');
    setEmblemVisible(false);
    setQuickViewOpen(false);
    setVeilTransitionMs(0);
    setVeilOpacity(0);
    setBlackoutTransitionMs(0);
    setBlackoutOpacity(0);
    applyBlackoutAlpha(0, 0);
    setBridgeTransitionMs(0);
    setBridgeScale(1);
    setBridgeVisible(false);
    setBridgeBackdrop(OBSIDIAN_BLACK);
    if (veilLayerRef.current) {
      veilLayerRef.current.style.transition = 'none';
      veilLayerRef.current.style.opacity = '0';
      veilLayerRef.current.setAttribute('data-veil-opacity', '0');
    }
    if (bridgeLayerRef.current) {
      bridgeLayerRef.current.style.transition = 'none';
      bridgeLayerRef.current.style.opacity = '0';
      bridgeLayerRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
      bridgeLayerRef.current.setAttribute('data-emergence-stage', 'idle');
    }

    // Pause, reset currentTime = 0, and re-warm frame 0 into GPU memory for zero-stutter replay
    resetPersistentVideo();

    onRestoreRef.current?.();

    const durationMs = prefersReducedMotion() ? REDUCED_MOTION_FADE_MS : 540;
    const startNow = performance.now();

    const stepReturn = () => {
      if (!mountedRef.current) return;
      const p = clamp01((performance.now() - startNow) / durationMs);
      setShellOpacity(1 - smootherstep(p));

      if (p < 1) {
        returnRafRef.current = window.requestAnimationFrame(stepReturn);
      } else {
        returnRafRef.current = null;
        hasCompletedBridgeRef.current = false;
        hasPreStagedScreen2Ref.current = false;
        hasRevealedBridgeRef.current = false;
        hasLockedFullClarityRef.current = false;
        isTransitioningRef.current = false;
        setScreen2Visible(false);
        setBackdropRevealStage('dark');
        setSuitRevealStage('lit');
        setSoloEntryMode(false);
        setHandoffStageSync('idle');
        setShellOpacity(0);
        updatePhase('screen1');
        // Re-warm frame 0 once back on Screen 1 without unmounting or swapping src
        warmFrameZero();
      }
    };

    stepReturn();
  }, [applyBlackoutAlpha, clearScheduledWork, resetPersistentVideo, setHandoffStageSync, updatePhase, warmFrameZero]);

  useEffect(() => {
    registerApi({
      startTransition,
      setLanguage: (nextLang: LangCode) => {
        if (mountedRef.current) {
          setLang(nextLang);
        }
      },
      getPhase: () => phaseRef.current,
    });
  }, [registerApi, startTransition]);

  const isOverlayActive = phase !== 'screen1';
  const showDarkShellBackdrop = phase === 'screen2' || phase === 'returningToScreen1';
  const backLabel = BACK_LABELS[lang] || BACK_LABELS.fr;

  return (
    <div
      ref={shellRef}
      className="cb-transition-shell"
      data-phase={phase}
      data-handoff-stage={handoffStage}
      aria-hidden={!isOverlayActive}
      style={{
        position: 'fixed',
        inset: 0,
        height: '100dvh',
        zIndex: isOverlayActive ? 35 : -1,
        pointerEvents: isOverlayActive ? 'auto' : 'none',
        opacity: isOverlayActive ? shellOpacity : 0,
        backgroundColor: showDarkShellBackdrop ? OBSIDIAN_BLACK : 'transparent',
        contain: 'layout paint',
      }}
    >
      <style id="cb-s2-page-shift-styles">{`
        .cb-s2-page {
          position: absolute;
          inset: 0;
          z-index: 2;
          pointer-events: none;
        }
        .cb-s2-center-brand-btn {
          position: absolute;
          z-index: 6;
          appearance: none;
          -webkit-appearance: none;
          background: transparent;
          border: 1px solid transparent;
          border-radius: 6px;
          padding: 0;
          margin: 0;
          cursor: pointer;
          pointer-events: auto;
          transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1), background-color 220ms ease, border-color 220ms ease, box-shadow 220ms ease;
        }
        .cb-s2-center-brand-btn:hover {
          background-color: rgba(214, 190, 138, 0.05);
          border-color: rgba(214, 190, 138, 0.24);
          box-shadow: 0 0 28px rgba(214, 190, 138, 0.14);
        }
        .cb-s2-center-brand-btn:focus-visible {
          outline: 1px solid rgba(214, 190, 138, 0.85);
          outline-offset: 2px;
          background-color: rgba(214, 190, 138, 0.08);
        }
        @media (prefers-reduced-motion: reduce) {
          .cb-s2-center-brand-btn {
            transition: none !important;
          }
        }
      `}</style>
      {/* Screen 2 deterministic stack:
          Layer 0: Permanent fixed 2D gallery backdrop (image_457a1929.png, zero movement during swaps)
          Layer 1: Enlarged Crisp 2D 3-Suit Trio + 360° Turntable (zero blur/haze/filters at rest)
          Layer 2: Grounding pass beneath soles/cane (tight rgba(0,0,0,0.92) AO, cast shadow & faint marble reflection)
          Layer 3: Transition Handoff (0.00s–2.20s 4-beat radial obsidian flood, silhouette lock, gold-frame ignition, suit lift) */}
      <section
        id="screen2Stage"
        aria-label="Class Body Showcase"
        aria-hidden={phase !== 'screen2'}
        data-backdrop-reveal-stage={backdropRevealStage}
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 1,
          backgroundColor: OBSIDIAN_BLACK,
          opacity: screen2Visible ? 1 : 0,
          transform: 'none',
          transition: reducedMotionActive
            ? `opacity ${REDUCED_MOTION_FADE_MS}ms ease-out`
            : 'none',
          overflow: 'hidden',
          pointerEvents: phase === 'screen2' ? 'auto' : 'none',
          contain: 'layout paint',
          willChange: isOverlayActive ? 'opacity' : 'auto',
        }}
      >
        {/* Layer 0 — Permanent Fixed Architectural Showroom Backdrop (`showroom_cb_clean.png` / `image_2a6dd6.jpg`, mannequin stripped) */}
        <div
          id="screen2ShowroomLayer"
          aria-hidden="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 0,
            backgroundColor: '#050507',
            overflow: 'hidden',
            pointerEvents: 'none',
            transform: 'none',
          }}
        >
          <img
            ref={backdropImgRef}
            id="screen2ShowroomBackdrop"
            src={SCREEN2_SHOWROOM_BG_SRC}
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="async"
            draggable={false}
            style={{
              position: 'fixed',
              left: 0,
              top: 0,
              width: '100%',
              height: '100%',
              maxWidth: 'none',
              maxHeight: 'none',
              objectFit: 'cover',
              objectPosition: 'center 22%',
              display: 'block',
              opacity:
                reducedMotionActive || backdropRevealStage !== 'dark' ? 1 : 0,
              filter: 'none',
              transform: 'none',
              transition: reducedMotionActive
                ? 'none'
                : `opacity ${ROOM_REVEAL_MS}ms ease`,
              willChange: backdropRevealStage === 'settled' ? 'auto' : 'opacity',
              pointerEvents: 'none',
              userSelect: 'none',
            }}
          />

          <div
            id="screen2DepthVignette"
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background:
                'radial-gradient(ellipse 72% 84% at 50% 52%, rgba(5, 5, 7, 0) 58%, rgba(5, 5, 7, 0.34) 100%)',
              opacity: reducedMotionActive || backdropRevealStage !== 'dark' ? 1 : 0,
              transition: reducedMotionActive ? 'none' : `opacity ${ROOM_REVEAL_MS}ms ease`,
            }}
          />

          <div
            id="screen2EntryVignette"
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background:
                'radial-gradient(ellipse 52% 68% at 50% 44%, rgba(10, 9, 8, 0.04) 0%, rgba(8, 8, 10, 0.62) 48%, rgba(5, 5, 7, 0.96) 80%, #050507 100%)',
              opacity:
                reducedMotionActive || backdropRevealStage !== 'dark' ? 0 : 1,
              transition: reducedMotionActive
                ? 'none'
                : `opacity ${ROOM_REVEAL_MS}ms ease`,
            }}
          />
        </div>

        <div className="page cb-s2-page">
          <div
            id="screen2SilhouetteWrapper"
            data-suit-reveal-stage={suitRevealStage}
            data-qv-blurred="false"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 2,
              pointerEvents: quickViewOpen ? 'none' : 'auto',
              opacity: 1,
              filter: 'none',
              transition: 'none',
            }}
          >
            <Screen2Carousel
              ref={carouselRef}
              lang={lang}
              isActive={phase === 'screen2'}
              uiRevealed={phase === 'screen2' && emblemVisible}
              stageReady={screen2Visible}
              groundingVisible={reducedMotionActive || screen2Visible}
              reducedMotion={reducedMotionActive}
              soloEntryMode={soloEntryMode}
              isOverlayOpen={quickViewOpen}
              onSelectActiveSuit={handleSelectActiveSuit}
            />
          </div>
        </div>
      </section>

      {/* Layer 3 — Persistent Preloaded Transition Video Overlay (pulls back 1 -> 0.955 during Phase B, never unmounted) */}
      <div
        ref={bridgeLayerRef}
        id="transitionBridgeLayer"
        data-transition-bridge="true"
        data-active={bridgeVisible ? 'true' : 'false'}
        data-emergence-stage="idle"
        data-frame-warmed={isWarmReadyRef.current ? 'true' : 'false'}
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 2,
          opacity: bridgeVisible ? 1 : 0,
          transform: `translate3d(0, 0, 0) scale(${bridgeScale.toFixed(4)})`,
          transformOrigin: '50% 100%',
          transition:
            bridgeTransitionMs > 0
              ? `opacity ${bridgeTransitionMs}ms ${LUX_EASE}, transform ${bridgeTransitionMs}ms ${LUX_EASE}`
              : 'none',
          backgroundColor: bridgeBackdrop,
          pointerEvents: 'none',
          contain: 'layout paint',
          willChange: isOverlayActive ? 'opacity, transform' : 'auto',
        }}
      >
        <video
          ref={bridgeVideoRef}
          id="transitionVideo"
          src={TRANSITION_VIDEO_SRC}
          preload="auto"
          playsInline
          muted
          disablePictureInPicture
          onLoadedMetadata={handleBridgeLoadedMetadata}
          onVolumeChange={handleBridgeVolumeChange}
          onPlaying={handleBridgePlaying}
          onTimeUpdate={handleBridgeTimeUpdate}
          onEnded={handleBridgeEnded}
          onError={handleBridgeError}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: '50% 50%',
            display: 'block',
            filter: 'none',
            opacity: 1,
            transform: 'translate3d(0, 0, 0) scale(1)',
            transformOrigin: '50% 100%',
            backfaceVisibility: 'hidden',
            willChange: 'opacity, transform',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Obsidian Blackout Veil (#050507) — Phase A settles final ~350ms of video, Phase B unveils locked Look 0 */}
      <div
        ref={blackoutLayerRef}
        id="obsidianBlackoutLayer"
        data-blackout-opacity={blackoutOpacity}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 3,
          backgroundColor: OBSIDIAN_BLACK,
          opacity: blackoutOpacity,
          transition:
            blackoutTransitionMs > 0
              ? `opacity ${blackoutTransitionMs}ms ${LUX_EASE}`
              : 'none',
          pointerEvents: 'none',
          transform: 'translate3d(0, 0, 0)',
          willChange: isOverlayActive ? 'opacity' : 'auto',
        }}
      />

      {/* Luminous White / Warm-Gold Veil (0–350ms raise, then video-synced shadow-turn -> full reveal clear) */}
      <div
        ref={veilLayerRef}
        id="luminousVeilLayer"
        data-veil-opacity={veilOpacity}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 4,
          pointerEvents: 'none',
          opacity: veilOpacity,
          transition:
            veilTransitionMs > 0
              ? `opacity ${veilTransitionMs}ms ${LUX_EASE}`
              : 'none',
          background:
            'radial-gradient(ellipse 88% 88% at 50% 48%, #FFFFFF 0%, #FFFDF4 34%, #FFF3CE 64%, rgba(246, 224, 162, 0.98) 84%, #FFFBF0 100%)',
          transform: 'translate3d(0, 0, 0)',
          willChange: isOverlayActive ? 'opacity' : 'auto',
        }}
      />

      {/* Centered CLASS BODY / MAISON DE COSTUMES / CB Crest Return Hotspot (top corners kept completely clean & uncluttered) */}
      {phase === 'screen2' && (
        <button
          ref={centerBrandBtnRef}
          type="button"
          id="screen2CenterBrandBackBtn"
          className="cb-s2-center-brand-btn"
          data-no-screen-nav="true"
          data-revealed={emblemVisible ? 'true' : 'false'}
          aria-label={backLabel.aria}
          title={backLabel.title}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            handleBackToScreen1();
          }}
          style={{
            opacity: emblemVisible ? 1 : 0,
            pointerEvents: emblemVisible && !quickViewOpen ? 'auto' : 'none',
          }}
        />
      )}

      {/* Valet-Stand Direct Order Overlay (ZERO cart / bag system) */}
      {phase === 'screen2' && (
        <Screen3PurchaseOverlay
          lang={lang}
          visible={emblemVisible}
          reducedMotion={reducedMotionActive}
          quickViewOpen={quickViewOpen}
          quickViewPayload={quickViewPayload}
          onCloseQuickView={handleCloseQuickView}
        />
      )}
    </div>
  );
};
