import React from 'react';
import { createRoot } from 'react-dom/client';
import { CinematicTransitionExperience } from './CinematicTransitionExperience';
import { LangCode, TransitionBridgeHooks, TransitionController, TransitionPhase } from './types';

export function mountCinematicTransition(
  mountEl: HTMLElement,
  initialLang: LangCode,
  hooks: TransitionBridgeHooks = {},
): TransitionController {
  const root = createRoot(mountEl);

  let latestLang: LangCode = initialLang;
  let pendingStart = false;
  let registeredApi: {
    startTransition: () => void;
    setLanguage: (lang: LangCode) => void;
    getPhase: () => TransitionPhase;
  } | null = null;

  root.render(
    <React.StrictMode>
      <CinematicTransitionExperience
        initialLang={initialLang}
        onPhaseChange={hooks.onPhaseChange}
        onRestoreScreen1={hooks.onRestoreScreen1}
        registerApi={(api) => {
          registeredApi = api;
          api.setLanguage(latestLang);
          if (pendingStart) {
            pendingStart = false;
            api.startTransition();
          }
        }}
      />
    </React.StrictMode>,
  );

  return {
    startTransition() {
      if (registeredApi) {
        registeredApi.startTransition();
      } else {
        pendingStart = true;
      }
    },
    setLanguage(lang: LangCode) {
      latestLang = lang;
      registeredApi?.setLanguage(lang);
    },
    getPhase() {
      return registeredApi ? registeredApi.getPhase() : 'screen1';
    },
    destroy() {
      pendingStart = false;
      root.unmount();
    },
  };
}
