export type TransitionPhase =
  | 'screen1'
  | 'whiteWash'
  | 'figureReveal'
  | 'torsoTurn'
  | 'figureAnimation'
  | 'lightFadeOut'
  | 'screen2'
  | 'returningToScreen1';

export type LangCode = 'fr' | 'ar' | 'en';

export interface TransitionBridgeHooks {
  onPhaseChange?: (phase: TransitionPhase) => void;
  onRestoreScreen1?: () => void;
}

export interface TransitionController {
  startTransition: () => void;
  setLanguage: (lang: LangCode) => void;
  getPhase: () => TransitionPhase;
  destroy: () => void;
}

export interface Screen1HandoffGuards {
  muted: true;
  volume: 0;
  handoffDurationMs: 6400;
  endOverlayColor: '#050507';
  isolateNav: true;
}

export function bindIsolatedControl(el: HTMLElement | null, onActivate: () => void): void {
  if (!el) return;
  el.setAttribute('data-no-screen-nav', 'true');
  el.addEventListener('click', (event) => {
    event.stopPropagation();
    onActivate();
  });
}
