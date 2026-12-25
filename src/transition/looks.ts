import { LangCode } from './types';

export interface LocalizedText {
  fr: string;
  en: string;
  ar: string;
}

export interface ContactShadowPoint {
  /** Horizontal center inside the native 1024x1536 frame (%) */
  xPct: number;
  /** Elliptical AO shadow width relative to frame width (%) */
  widthPct: number;
  /** Exact vertical distance from image bottom to visible sole/cane-tip pixel (%) */
  bottomPct: number;
  kind: 'shoe' | 'cane';
}

export interface Screen2Look {
  id: string;
  /** 1-based display slot in compact bottom-center pager (`1..7`) */
  slotNumber: number;
  /** Lossless 4-channel RGBA front-facing 2D PNG at full native 1024x1536 resolution */
  src: string;
  /** Matching custom valet-stand / mannequin-stand artwork for Quick-View Size View */
  valetStandSrc: string;
  valetWidth: number;
  valetHeight: number;
  valetFloorOffsetPct: number;
  isOpeningLook: boolean;
  naturalWidth: number;
  naturalHeight: number;
  scaleLock: 1;
  /** Exact bottom transparent padding (%) measured from alpha bbox so lowest sole sits flush (`gapPx <= 2px`) */
  floorOffsetPct: number;
  /** Vertical offset of lowest cane tip relative to lowest sole baseline in image % */
  caneOffsetY: number;
  /** Static framing ratio normalizing head-to-sole mannequin height across all 7 suits */
  heightCompensation: number;
  contactPoints: ContactShadowPoint[];
  name: LocalizedText;
  price: number;
  alt: LocalizedText;
}

/**
 * Final architectural showroom Layer 0 backdrop (derived deterministically from `image_2a6dd6.jpg` / `image_5d881487.png`
 * with the baked-in blue suit mannequin, bottom COMMANDER box, and unclickable side nav text cleanly stripped).
 * Never rotates, pans, scales, or swaps during suit transitions.
 */
export const SCREEN2_SHOWROOM_BG_SRC = '/assets/showroom/showroom_cb_clean.png';

/** Exact architectural geometry of `showroom_cb_clean.png` (1024×640) for pedestal-flush grounding across all viewports. */
export const SCREEN2_SHOWROOM_METRICS = {
  width: 1024,
  height: 640,
  /** `object-position: center 22%` preserves the top CLASS BODY frieze on 16:9 screens without cropping the pedestal. */
  posY: 0.22,
  /** Pedestal top center Y coordinate where shoes rest flush (px in native 1024×640 frame). */
  pedestalTopY: 497,
  /** Pedestal bottom front brass rim Y coordinate (px in native 1024×640 frame). */
  pedestalRimBottomY: 525,
  /** Target suit standing height inside the center arch (clears top spotlight bulb comfortably). */
  suitHeightPx: 318,
  /** Interactive centered brand return hotspot covering CLASS BODY, MAISON DE COSTUMES, and the CB crest. */
  centerBrandHotspot: {
    cx: 512,
    topY: 18,
    width: 304,
    height: 106,
  },
  /** Under-arch plinth label anchors (baked-in dim text cleanly stripped from `showroom_cb_clean.png`). */
  leftPlinthLabel: {
    cx: 184,
    cy: 499.5,
    width: 176,
    text: 'SUR MESURE',
  },
  rightPlinthLabel: {
    cx: 840,
    cy: 499.5,
    width: 176,
    text: 'ACCESSOIRES',
  },
} as const;

export interface ShowroomFrameMetrics {
  isPortraitMobile: boolean;
  scale: number;
  renderedW: number;
  renderedH: number;
  offsetX: number;
  offsetY: number;
  safeTopPx: number;
  pedestalTopY: number;
  pedestalRimBottomY: number;
  figHPx: number;
  floorBottomPx: number;
  dockBottomPx: number;
}

export function getSafeTopInsetPx(): number {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') {
    return 28;
  }
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--cb-safe-top').trim();
  const parsed = Number.parseFloat(raw);
  const envTop = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  return Math.max(16, envTop) + 12;
}

/**
 * Single deterministic frame geometry shared by Layer 0 backdrop, center brand hotspot,
 * all 7 grounded 2D suits, plinth labels, and the bottom < ORDER N/7 > dock.
 * On desktop/landscape, preserves edge-to-edge `cover` framing (`posY = 0.22`).
 * On portrait mobile (`vw < 761 && vw / vh < 0.95`), scales the architectural center bay
 * (`CLASS BODY` + twin marble columns + pedestal) to fit inside `vw` with zero top or side clipping.
 */
export function computeShowroomFrame(vw: number, vh: number, safeTopOverride?: number): ShowroomFrameMetrics {
  const { width: iw, height: ih, posY, pedestalTopY: natPedTop, pedestalRimBottomY: natRimBot, suitHeightPx } =
    SCREEN2_SHOWROOM_METRICS;
  const safeTopPx = safeTopOverride ?? getSafeTopInsetPx();
  const isPortraitMobile = vw <= 760 && vw / Math.max(1, vh) < 0.95;

  let scale: number;
  let offsetY: number;

  if (isPortraitMobile) {
    // Fit the center bay (CLASS BODY x=372..651 + twin columns x=352..672 + margins) cleanly inside vw
    const widthFitScale = vw / 380;
    const availH = Math.max(360, vh - safeTopPx - 88);
    const heightFitScale = availH / 590;
    scale = Math.min(widthFitScale, heightFitScale);
    const renderedH = ih * scale;
    // Keep CLASS BODY comfortably below safe-area top inset without oversized empty top band
    const desiredTop = (vh - renderedH) * 0.34;
    const maxAllowedTop = Math.max(safeTopPx, vh - (natRimBot / ih) * renderedH - 96);
    offsetY = Math.min(maxAllowedTop, Math.max(safeTopPx, desiredTop));
  } else {
    scale = Math.max(vw / iw, vh / ih);
    const renderedH = ih * scale;
    offsetY = (vh - renderedH) * posY;
    // Ensure CLASS BODY top (y=18 native) never clips beneath safe-area top on short screens
    const brandTopPx = offsetY + (18 / ih) * renderedH;
    if (brandTopPx < safeTopPx) {
      offsetY = Math.min(0, offsetY + (safeTopPx - brandTopPx));
    }
  }

  const renderedW = iw * scale;
  const renderedH = ih * scale;
  const offsetX = (vw - renderedW) * 0.5;
  const pedestalTopY = offsetY + (natPedTop / ih) * renderedH;
  const pedestalRimBottomY = offsetY + (natRimBot / ih) * renderedH;
  const figHPx = (suitHeightPx / ih) * renderedH;
  const floorBottomPx = Math.max(0, vh - pedestalTopY);
  const gapUnderRim = Math.round(Math.max(10, Math.min(18, (isPortraitMobile ? 12 : 14) * scale)));
  const dockHeight = vw <= 760 ? 64 : 68;
  const dockBottomPx = Math.max(16, vh - (pedestalRimBottomY + gapUnderRim + dockHeight));

  return {
    isPortraitMobile,
    scale,
    renderedW,
    renderedH,
    offsetX,
    offsetY,
    safeTopPx,
    pedestalTopY,
    pedestalRimBottomY,
    figHPx,
    floorBottomPx,
    dockBottomPx,
  };
}

/**
 * 7 front-facing 2D suit silhouettes extracted losslessly at full native 1024x1536 RGBA resolution
 * directly from the user's attached images:
 *   1. image_1084d7aa.png -> /assets/suits/suit1.png
 *   2. image_5337e4b2.png -> /assets/suits/suit2.png
 *   3. image_94052879.png -> /assets/suits/suit3.png
 *   4. image_adf5e38e.png -> /assets/suits/suit4.png
 *   5. image_659fe6b4.png -> /assets/suits/suit5.png
 *   6. image_b1db27c4.png -> /assets/suits/suit6.png
 *   7. image_077e9177.png -> /assets/suits/suit7.png
 */
export const SCREEN2_LOOKS: Screen2Look[] = [
  {
    id: 'charcoal-waistcoat-tie',
    slotNumber: 1,
    src: '/assets/suits/suit1.png',
    valetStandSrc: '/assets/valet/valet1.png',
    valetWidth: 1086,
    valetHeight: 1448,
    valetFloorOffsetPct: 0,
    isOpeningLook: true,
    naturalWidth: 1024,
    naturalHeight: 1536,
    scaleLock: 1,
    floorOffsetPct: 1.76,
    caneOffsetY: 0,
    heightCompensation: 1.0206,
    contactPoints: [
      { xPct: 44.8, widthPct: 14.7, bottomPct: 2.08, kind: 'shoe' },
      { xPct: 66.9, widthPct: 14.8, bottomPct: 1.76, kind: 'shoe' },
    ],
    name: {
      fr: 'Gilet Charbon & Cravate Bordeaux',
      en: 'Charcoal Waistcoat & Burgundy Tie',
      ar: 'صدرية فحمية وربطة عنق عنابية',
    },
    price: 690,
    alt: {
      fr: 'Class Body — Gilet charbon & cravate bordeaux',
      en: 'Class Body — Charcoal Waistcoat & Burgundy Tie',
      ar: 'كلاس بودي — صدرية فحمية وربطة عنق عنابية',
    },
  },
  {
    id: 'ivory-shawl-tux',
    slotNumber: 2,
    src: '/assets/suits/suit2.png',
    valetStandSrc: '/assets/valet/valet2.png',
    valetWidth: 1084,
    valetHeight: 1451,
    valetFloorOffsetPct: 1.31,
    isOpeningLook: false,
    naturalWidth: 1024,
    naturalHeight: 1536,
    scaleLock: 1,
    floorOffsetPct: 0,
    caneOffsetY: -0.78,
    heightCompensation: 1,
    contactPoints: [
      { xPct: 32, widthPct: 2.6, bottomPct: 0.78, kind: 'cane' },
      { xPct: 45.2, widthPct: 18, bottomPct: 0.52, kind: 'shoe' },
      { xPct: 68.4, widthPct: 11.1, bottomPct: 0, kind: 'shoe' },
    ],
    name: {
      fr: 'Smoking Ivoire Col Châle',
      en: 'Ivory Shawl Lapel Tuxedo',
      ar: 'توكسيدو عاجي بياقة شال',
    },
    price: 890,
    alt: {
      fr: 'Class Body — Smoking ivoire à col velours',
      en: 'Class Body — Ivory Shawl Tuxedo',
      ar: 'كلاس بودي — توكسيدو عاجي بياقة مخملية',
    },
  },
  {
    id: 'emerald-gold-db',
    slotNumber: 3,
    src: '/assets/suits/suit3.png',
    valetStandSrc: '/assets/valet/valet3.png',
    valetWidth: 800,
    valetHeight: 1070,
    valetFloorOffsetPct: 0,
    isOpeningLook: false,
    naturalWidth: 1024,
    naturalHeight: 1536,
    scaleLock: 1,
    floorOffsetPct: 0.33,
    caneOffsetY: -1.04,
    heightCompensation: 1.0052,
    contactPoints: [
      { xPct: 31.3, widthPct: 2.6, bottomPct: 1.37, kind: 'cane' },
      { xPct: 42, widthPct: 14, bottomPct: 0.33, kind: 'shoe' },
      { xPct: 58.3, widthPct: 11.7, bottomPct: 1.43, kind: 'shoe' },
    ],
    name: {
      fr: 'Croisé Émeraude & Or',
      en: 'Emerald Gold Double-Breasted',
      ar: 'بدلة زمردية مزدوجة بالذهب',
    },
    price: 940,
    alt: {
      fr: 'Class Body — Croisé émeraude & or',
      en: 'Class Body — Emerald Gold Double-Breasted',
      ar: 'كلاس بودي — بدلة زمردية مزدوجة بالذهب',
    },
  },
  {
    id: 'royal-blue-gala-tux',
    slotNumber: 4,
    src: '/assets/suits/suit4.png',
    valetStandSrc: '/assets/valet/valet4.png',
    valetWidth: 1084,
    valetHeight: 1451,
    valetFloorOffsetPct: 2.14,
    isOpeningLook: false,
    naturalWidth: 1024,
    naturalHeight: 1536,
    scaleLock: 1,
    floorOffsetPct: 0.13,
    caneOffsetY: -1.56,
    heightCompensation: 1.0026,
    contactPoints: [
      { xPct: 33.5, widthPct: 3.1, bottomPct: 1.69, kind: 'cane' },
      { xPct: 44.7, widthPct: 15.9, bottomPct: 0.85, kind: 'shoe' },
      { xPct: 71.2, widthPct: 13.8, bottomPct: 0.13, kind: 'shoe' },
    ],
    name: {
      fr: 'Smoking Gala Bleu Royal',
      en: 'Royal Blue Gala Tuxedo',
      ar: 'توكسيدو غالا أزرق ملكي',
    },
    price: 920,
    alt: {
      fr: 'Class Body — Smoking gala bleu royal',
      en: 'Class Body — Royal Blue Gala Tuxedo',
      ar: 'كلاس بودي — توكسيدو غالا أزرق ملكي',
    },
  },
  {
    id: 'obsidian-shawl-tux',
    slotNumber: 5,
    src: '/assets/suits/suit5.png',
    valetStandSrc: '/assets/valet/valet5.png',
    valetWidth: 1084,
    valetHeight: 1451,
    valetFloorOffsetPct: 1.24,
    isOpeningLook: false,
    naturalWidth: 1024,
    naturalHeight: 1536,
    scaleLock: 1,
    floorOffsetPct: 0.33,
    caneOffsetY: -1.36,
    heightCompensation: 1.0033,
    contactPoints: [
      { xPct: 32, widthPct: 2.9, bottomPct: 1.69, kind: 'cane' },
      { xPct: 43.7, widthPct: 17, bottomPct: 1.11, kind: 'shoe' },
      { xPct: 65.1, widthPct: 13.3, bottomPct: 0.33, kind: 'shoe' },
    ],
    name: {
      fr: 'Smoking Obsidienne Col Châle',
      en: 'Obsidian Shawl Tuxedo',
      ar: 'توكسيدو أسود بياقة شال',
    },
    price: 860,
    alt: {
      fr: 'Class Body — Smoking obsidienne à col châle',
      en: 'Class Body — Obsidian Shawl Tuxedo',
      ar: 'كلاس بودي — توكسيدو أسود بياقة شال',
    },
  },
  {
    id: 'midnight-chain-3pc',
    slotNumber: 6,
    src: '/assets/suits/suit6.png',
    valetStandSrc: '/assets/valet/valet6.png',
    valetWidth: 800,
    valetHeight: 1070,
    valetFloorOffsetPct: 0.47,
    isOpeningLook: false,
    naturalWidth: 1024,
    naturalHeight: 1536,
    scaleLock: 1,
    floorOffsetPct: 1.17,
    caneOffsetY: -1.5,
    heightCompensation: 1.0119,
    contactPoints: [
      { xPct: 33.5, widthPct: 3, bottomPct: 2.67, kind: 'cane' },
      { xPct: 44.3, widthPct: 16.1, bottomPct: 2.21, kind: 'shoe' },
      { xPct: 63.7, widthPct: 12.2, bottomPct: 1.17, kind: 'shoe' },
    ],
    name: {
      fr: 'Trois-Pièces Bleu Nuit à Chaîne',
      en: 'Midnight Chain 3-Piece',
      ar: 'ثلاث قطع كحلي داكن بسلسلة',
    },
    price: 880,
    alt: {
      fr: 'Class Body — Trois-pièces bleu nuit à chaîne',
      en: 'Class Body — Midnight Chain 3-Piece',
      ar: 'كلاس بودي — ثلاث قطع كحلي داكن بسلسلة',
    },
  },
  {
    id: 'noir-gold-db',
    slotNumber: 7,
    src: '/assets/suits/suit7.png',
    valetStandSrc: '/assets/valet/valet7.png',
    valetWidth: 1084,
    valetHeight: 1451,
    valetFloorOffsetPct: 0.69,
    isOpeningLook: false,
    naturalWidth: 1024,
    naturalHeight: 1536,
    scaleLock: 1,
    floorOffsetPct: 0.46,
    caneOffsetY: -0.19,
    heightCompensation: 1.0046,
    contactPoints: [
      { xPct: 29.4, widthPct: 3.7, bottomPct: 0.65, kind: 'cane' },
      { xPct: 54, widthPct: 11.3, bottomPct: 0.46, kind: 'shoe' },
      { xPct: 65.5, widthPct: 7.6, bottomPct: 1.11, kind: 'shoe' },
    ],
    name: {
      fr: 'Croisé Noir & Or Royal',
      en: 'Noir Gold Double-Breasted',
      ar: 'بدلة سوداء مزدوجة بالذهب',
    },
    price: 980,
    alt: {
      fr: 'Class Body — Croisé noir & or',
      en: 'Class Body — Noir Gold Double-Breasted',
      ar: 'كلاس بودي — بدلة سوداء مزدوجة بالذهب',
    },
  },
];

export const SCREEN2_NAV_LABELS: Record<
  LangCode,
  {
    prevAria: string;
    nextAria: string;
    navAria: string;
    orderCta: string;
    orderAria: string;
    subCaption: string;
  }
> = {
  fr: {
    prevAria: 'Silhouette précédente',
    nextAria: 'Silhouette suivante',
    navAria: 'Sélecteur de silhouettes',
    orderCta: 'COMMANDER',
    orderAria: 'Commander la silhouette affichée',
    subCaption: 'Glissez pour explorer · Cliquez pour commander',
  },
  en: {
    prevAria: 'Previous look',
    nextAria: 'Next look',
    navAria: 'Look selector',
    orderCta: 'ORDER',
    orderAria: 'Order the active look',
    subCaption: 'Swipe to explore · Click to order',
  },
  ar: {
    prevAria: 'الإطلالة السابقة',
    nextAria: 'الإطلالة التالية',
    navAria: 'محدد الإطلالات',
    orderCta: 'اطلب الآن',
    orderAria: 'اطلب الإطلالة المعروضة',
    subCaption: 'اسحب للاستكشاف · اضغط للطلب',
  },
};
