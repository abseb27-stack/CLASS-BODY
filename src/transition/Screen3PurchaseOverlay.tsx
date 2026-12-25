import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SCREEN2_LOOKS, Screen2Look } from './looks';
import { LangCode } from './types';

export type SuitSize = 'S' | 'M' | 'L' | 'XL';

export const SUIT_SIZES: readonly SuitSize[] = ['S', 'M', 'L', 'XL'];

export interface ActiveSuitRectPayload {
  index: number;
  rect: DOMRect;
}

export interface DirectOrderPayload {
  ref: string;
  lookId: string;
  title: string;
  price: number;
  fullName: string;
  phone: string;
  country: string;
  wilaya: string;
  size: SuitSize;
  submittedAt: string;
}

export function formatUsd(price: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);
}

function formatRef(index: number, total: number): string {
  const num = index + 1;
  const tot = String(total).padStart(2, '0');
  return `${num} / ${tot}`;
}

interface CopyPack {
  refPrefix: string;
  fullNameLabel: string;
  fullNamePlaceholder: string;
  phoneLabel: string;
  phonePlaceholder: string;
  countryLabel: string;
  countryPlaceholder: string;
  wilayaLabel: string;
  wilayaPlaceholder: string;
  sizeLabel: string;
  submitOrder: string;
  close: string;
  closeQvAria: string;
  errRequired: string;
  errPhone: string;
  errSize: string;
  confirmTitle: string;
  confirmSubtitle: string;
  confirmRefLabel: string;
  confirmCustomerLabel: string;
  confirmPhoneLabel: string;
  confirmLocationLabel: string;
  confirmSizeLabel: string;
  confirmEditBtn: string;
  deliverySummaryLabel: string;
  deliverySummaryEmpty: string;
  deliveryEditLabel: string;
  guaranteesAria: string;
  footWarranty: [string, string];
  footFast: [string, string];
  footReturns: [string, string];
  footAfterSales: [string, string];
}

const COPY: Record<LangCode, CopyPack> = {
  fr: {
    refPrefix: 'Réf.',
    fullNameLabel: 'Nom et prénom',
    fullNamePlaceholder: 'Ex. Mohamed Benali',
    phoneLabel: 'Téléphone',
    phonePlaceholder: '+213 555 12 34 56',
    countryLabel: 'Pays',
    countryPlaceholder: 'Ex. Algérie',
    wilayaLabel: 'Wilaya',
    wilayaPlaceholder: 'Ex. Oran',
    sizeLabel: 'Taille',
    submitOrder: 'Envoyer la commande',
    close: 'Fermer',
    closeQvAria: 'Fermer la vue de commande',
    errRequired: 'Ce champ est requis.',
    errPhone: 'Veuillez saisir un numéro valide.',
    errSize: 'Veuillez choisir une taille.',
    confirmTitle: 'Commande envoyée',
    confirmSubtitle: 'Notre atelier vous contactera très rapidement pour confirmer votre livraison.',
    confirmRefLabel: 'Référence',
    confirmCustomerLabel: 'Client',
    confirmPhoneLabel: 'Téléphone',
    confirmLocationLabel: 'Localisation',
    confirmSizeLabel: 'Taille',
    confirmEditBtn: 'Modifier les informations',
    deliverySummaryLabel: 'Adresse de Livraison',
    deliverySummaryEmpty: 'Renseignez votre wilaya et votre pays',
    deliveryEditLabel: 'Modifier',
    guaranteesAria: 'Garanties de service',
    footWarranty: ['Garantie', 'Qualité'],
    footFast: ['Livraison', 'Rapide'],
    footReturns: ['Retour', 'Facile'],
    footAfterSales: ['Service', 'Après-Vente'],
  },
  en: {
    refPrefix: 'Ref.',
    fullNameLabel: 'Full name',
    fullNamePlaceholder: 'e.g. Mohamed Benali',
    phoneLabel: 'Phone',
    phonePlaceholder: '+213 555 12 34 56',
    countryLabel: 'Country',
    countryPlaceholder: 'e.g. Algeria',
    wilayaLabel: 'Wilaya / State',
    wilayaPlaceholder: 'e.g. Oran',
    sizeLabel: 'Size',
    submitOrder: 'Send order',
    close: 'Close',
    closeQvAria: 'Close order view',
    errRequired: 'This field is required.',
    errPhone: 'Please enter a valid phone number.',
    errSize: 'Please select a size.',
    confirmTitle: 'Order submitted',
    confirmSubtitle: 'Our atelier will reach out shortly to confirm your delivery details.',
    confirmRefLabel: 'Reference',
    confirmCustomerLabel: 'Customer',
    confirmPhoneLabel: 'Phone',
    confirmLocationLabel: 'Location',
    confirmSizeLabel: 'Size',
    confirmEditBtn: 'Edit order details',
    deliverySummaryLabel: 'Delivery Address',
    deliverySummaryEmpty: 'Enter your wilaya and country',
    deliveryEditLabel: 'Edit',
    guaranteesAria: 'Service guarantees',
    footWarranty: ['Quality', 'Guarantee'],
    footFast: ['Fast', 'Delivery'],
    footReturns: ['Easy', 'Returns'],
    footAfterSales: ['After-Sales', 'Service'],
  },
  ar: {
    refPrefix: 'مرجع',
    fullNameLabel: 'الاسم واللقب',
    fullNamePlaceholder: 'مثال: محمد بن علي',
    phoneLabel: 'الهاتف',
    phonePlaceholder: '+213 555 12 34 56',
    countryLabel: 'الدولة',
    countryPlaceholder: 'مثال: الجزائر',
    wilayaLabel: 'الولاية',
    wilayaPlaceholder: 'مثال: وهران',
    sizeLabel: 'المقاس',
    submitOrder: 'إرسال الطلب',
    close: 'إغلاق',
    closeQvAria: 'إغلاق صفحة الطلب',
    errRequired: 'هذا الحقل مطلوب.',
    errPhone: 'يرجى إدخال رقم هاتف صحيح.',
    errSize: 'يرجى اختيار المقاس.',
    confirmTitle: 'تم إرسال الطلب',
    confirmSubtitle: 'سيتواصل معك فريقنا قريباً لتأكيد الطلب وتفاصيل التوصيل.',
    confirmRefLabel: 'المرجع',
    confirmCustomerLabel: 'العميل',
    confirmPhoneLabel: 'الهاتف',
    confirmLocationLabel: 'العنوان',
    confirmSizeLabel: 'المقاس',
    confirmEditBtn: 'تعديل المعلومات',
    deliverySummaryLabel: 'عنوان التوصيل',
    deliverySummaryEmpty: 'أدخل الولاية والدولة',
    deliveryEditLabel: 'تعديل',
    guaranteesAria: 'ضمانات الخدمة',
    footWarranty: ['ضمان', 'الجودة'],
    footFast: ['توصيل', 'سريع'],
    footReturns: ['إرجاع', 'سهل'],
    footAfterSales: ['خدمة', 'ما بعد البيع'],
  },
};

const QV_OPEN_MS = 680;
const QV_CLOSE_MS = 320;
const QV_OPEN_EASE = 'cubic-bezier(.22,1,.36,1)';
const QV_CLOSE_EASE = 'cubic-bezier(.32,0,.22,1)';
const ORDER_BACKDROP_SRC = '/assets/aistudio/image_a2f5c843.png';

const SCOPED_CSS = `
/* Fully isolate Screen 2 while Order / Quick-View is open (ZERO bleed behind Valet-Stand) */
body.qv-open #screen2Stage {
  visibility: hidden !important;
}

body.qv-open #screen2EmblemHeader {
  opacity: 0 !important;
  pointer-events: none !important;
}

/* Full-Screen 100% Opaque Isolated Backdrop Layer (#050507 + image_2ae9db.jpg / image_a2f5c843.png) */
.cb-order-backdrop {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  background-color: #050507;
  opacity: 0;
  pointer-events: none;
  overflow: hidden;
  transition: opacity 320ms cubic-bezier(.22,1,.36,1);
}

.cb-order-backdrop.is-open {
  opacity: 1;
  pointer-events: auto;
}

.cb-order-bg-layer {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  background-color: #050507;
}

/* Frame out the baked-in top-left emblem (y <= 16.6%) and bottom caption (y >= 92.1%) while preserving the walnut paneling, brass rack, glass vitrine & dark marble floor */
.cb-order-bg-img {
  position: absolute;
  left: 0;
  top: -24%;
  width: 100%;
  height: 136%;
  object-fit: cover;
  object-position: 50% 80%;
  display: block;
  filter: none;
  opacity: 0.94;
  transform: translate3d(0, 0, 0);
  user-select: none;
  -webkit-user-drag: none;
  pointer-events: none;
}

/* Subtle dark obsidian edge vignette (#050507) suppressing corner emblem & bottom caption at every aspect ratio while keeping marble floor & brass rack luminous */
.cb-order-bg-vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 28% 22% at 10% 6%, #050507 0%, rgba(5, 5, 7, 0.94) 44%, rgba(5, 5, 7, 0.36) 76%, rgba(5, 5, 7, 0) 100%),
    linear-gradient(0deg, #050507 0%, rgba(5, 5, 7, 0.88) 4%, rgba(5, 5, 7, 0.34) 11%, rgba(5, 5, 7, 0) 24%),
    linear-gradient(180deg, #050507 0%, rgba(5, 5, 7, 0.8) 5%, rgba(5, 5, 7, 0.24) 14%, rgba(5, 5, 7, 0) 26%),
    linear-gradient(90deg, rgba(5, 5, 7, 0.26) 0%, rgba(5, 5, 7, 0.04) 24%, rgba(5, 5, 7, 0.04) 44%, rgba(5, 5, 7, 0.4) 72%, rgba(5, 5, 7, 0.66) 100%),
    radial-gradient(ellipse 76% 80% at 32% 56%, rgba(5, 5, 7, 0) 46%, rgba(5, 5, 7, 0.46) 100%);
}

/* RTL keeps the top-left emblem mask fixed on the unmirrored photo while balancing the warm light behind the right-side Valet-Stand */
.cb-order-backdrop[dir="rtl"] .cb-order-bg-vignette {
  background:
    radial-gradient(ellipse 28% 22% at 10% 6%, #050507 0%, rgba(5, 5, 7, 0.94) 44%, rgba(5, 5, 7, 0.36) 76%, rgba(5, 5, 7, 0) 100%),
    linear-gradient(0deg, #050507 0%, rgba(5, 5, 7, 0.88) 4%, rgba(5, 5, 7, 0.34) 11%, rgba(5, 5, 7, 0) 24%),
    linear-gradient(180deg, #050507 0%, rgba(5, 5, 7, 0.8) 5%, rgba(5, 5, 7, 0.24) 14%, rgba(5, 5, 7, 0) 26%),
    linear-gradient(270deg, rgba(5, 5, 7, 0.26) 0%, rgba(5, 5, 7, 0.04) 24%, rgba(5, 5, 7, 0.04) 44%, rgba(5, 5, 7, 0.4) 72%, rgba(5, 5, 7, 0.66) 100%),
    radial-gradient(ellipse 76% 80% at 68% 56%, rgba(5, 5, 7, 0) 46%, rgba(5, 5, 7, 0.46) 100%);
}

/* Top Bar: CLASS BODY emblem (left) + Fermer × (right) */
.cb-order-topbar {
  position: relative;
  z-index: 34;
  flex-shrink: 0;
  height: clamp(58px, 7.5vh, 72px);
  padding: env(safe-area-inset-top, 0px) clamp(18px, 3vw, 42px) 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid rgba(212, 175, 55, 0.14);
  background: rgba(5, 5, 7, 0.92);
}

.cb-order-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: #f5efe6;
  user-select: none;
}

.cb-order-brand-wordmark {
  font-family: 'Cinzel', 'Playfair Display', Georgia, serif;
  font-size: clamp(12px, 1vw, 14px);
  font-weight: 600;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  background: linear-gradient(135deg, #f5efe6 0%, #e7c86f 60%, #b68928 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.cb-order-close-btn {
  appearance: none;
  -webkit-appearance: none;
  border: 1px solid rgba(212, 175, 55, 0.24);
  background: rgba(14, 13, 12, 0.85);
  color: rgba(245, 239, 230, 0.9);
  font-family: 'Manrope', 'Cairo', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.06em;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 8px 14px;
  border-radius: 999px;
  transition: color 180ms ease, background-color 180ms ease, border-color 180ms ease;
}

.cb-order-close-btn:hover {
  color: #f6dc82;
  border-color: rgba(212, 175, 55, 0.68);
  background: rgba(24, 20, 14, 0.95);
}

.cb-order-close-btn:focus-visible {
  outline: 1px solid #d4af37;
  outline-offset: 2px;
}

/* Main Split Grid */
.cb-order-grid {
  position: relative;
  z-index: 2;
  flex: 1 1 auto;
  min-height: 0;
  width: min(1320px, 100%);
  margin: 0 auto;
  padding: clamp(14px, 2.4vh, 28px) clamp(20px, 3.6vw, 56px) clamp(18px, 2.6vh, 30px);
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(380px, 560px);
  gap: clamp(24px, 4vw, 68px);
  align-items: center;
  overflow-y: auto;
}

/* Left Valet-Stand Stage — Pure Native 2D, ZERO CSS filter, ZERO backdrop-filter */
.cb-order-media {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 360px;
  max-height: calc(100vh - 110px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  pointer-events: none;
}

.cb-order-img-frame {
  position: relative;
  height: min(78vh, 720px);
  max-width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.cb-order-img {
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
  user-select: none;
  -webkit-user-drag: none;
  transform-origin: 50% 100%;
  will-change: transform, opacity;
}

/* Tight pointer-events: none AO contact shadow strictly underneath wooden base */
.cb-order-floor-shadow {
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 68%;
  height: 16px;
  transform: translate3d(-50%, 38%, 0);
  border-radius: 50%;
  background: radial-gradient(
    ellipse 50% 50% at 50% 50%,
    rgba(0, 0, 0, 0.95) 0%,
    rgba(0, 0, 0, 0.56) 46%,
    rgba(0, 0, 0, 0) 78%
  );
  pointer-events: none;
  z-index: 1;
}

/* Right Dark-Gold Luxury Direct Order Panel — single bottom trust strip only */
.cb-order-panel {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 17px;
  padding: clamp(22px, 2.8vh, 30px) clamp(20px, 2.4vw, 30px);
  border-radius: 16px;
  background: linear-gradient(180deg, rgba(16, 13, 9, 0.93) 0%, rgba(7, 7, 9, 0.96) 100%);
  border: 1px solid rgba(212, 175, 55, 0.28);
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.88), inset 0 1px 0 rgba(235, 208, 127, 0.08);
  color: #f5efe6;
  font-family: 'Manrope', 'Cairo', system-ui, sans-serif;
  pointer-events: auto;
}

@keyframes cb-order-fade-up {
  from { opacity: 0; transform: translate3d(0, 12px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}

.cb-order-backdrop.is-open .cb-order-panel {
  animation: cb-order-fade-up 460ms cubic-bezier(.22,1,.36,1) both;
  animation-delay: 140ms;
}

/* Single Compact Bottom Trust Strip (reactive to active language fr/en/ar) */
.cb-order-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: center;
  padding: 11px 6px;
  border-radius: 11px;
  border: 1px solid rgba(212, 175, 55, 0.18);
  background: rgba(5, 5, 7, 0.72);
  margin-top: 2px;
}

.cb-order-strip-item {
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  text-align: start;
  gap: 7px;
  padding: 2px 7px;
  color: #e6bc5c;
  font-size: 11px;
  line-height: 1.24;
  min-width: 0;
}

.cb-order-strip-item + .cb-order-strip-item::before {
  content: '';
  position: absolute;
  inset-inline-start: 0;
  top: 14%;
  bottom: 14%;
  width: 1px;
  background: rgba(212, 175, 55, 0.3);
}

.cb-order-strip-item svg {
  flex-shrink: 0;
}

.cb-order-strip-text {
  display: flex;
  flex-direction: column;
  color: rgba(245, 239, 230, 0.92);
  font-size: 10.75px;
  font-weight: 500;
  min-width: 0;
}

.cb-order-strip-text span {
  white-space: nowrap;
}

.cb-order-backdrop[dir="rtl"] .cb-order-strip-text {
  font-family: 'Cairo', 'Manrope', system-ui, sans-serif;
  font-size: 11px;
  line-height: 1.28;
}

/* Read-only Live Delivery Summary Bar (matches reference bar below primary CTA) */
.cb-order-delivery-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid rgba(212, 175, 55, 0.2);
  background: rgba(10, 9, 8, 0.86);
}

.cb-order-delivery-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.cb-order-delivery-icon {
  color: #e6bc5c;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.cb-order-delivery-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.cb-order-delivery-label {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: rgba(245, 239, 230, 0.72);
}

.cb-order-delivery-value {
  font-size: 12.5px;
  font-weight: 600;
  color: #e6bc5c;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cb-order-delivery-edit {
  appearance: none;
  -webkit-appearance: none;
  background: transparent;
  border: none;
  padding: 4px 6px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #e6bc5c;
  font-family: 'Manrope', 'Cairo', system-ui, sans-serif;
  font-size: 11.5px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
  flex-shrink: 0;
  transition: color 160ms ease;
}

.cb-order-delivery-edit:hover {
  color: #f6dc82;
}

/* Header Block: Réf pill + Title + Price + Gold Accent Rule */
.cb-order-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.cb-order-ref-pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 13px;
  border-radius: 999px;
  border: 1px solid rgba(212, 175, 55, 0.52);
  background: rgba(212, 175, 55, 0.08);
  color: #e7c86f;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
}

.cb-order-title {
  margin: 0;
  font-family: 'Cinzel', 'Playfair Display', 'Cairo', Georgia, serif;
  font-size: clamp(20px, 2vw, 27px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #f5efe6;
}

.cb-order-price {
  font-family: 'Manrope', system-ui, sans-serif;
  font-size: clamp(24px, 2.2vw, 31px);
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  color: #e2b85b;
  direction: ltr;
  unicode-bidi: isolate;
}

.cb-order-rule {
  width: 100%;
  height: 1px;
  background: linear-gradient(90deg, rgba(226, 184, 91, 0.85) 0%, rgba(226, 184, 91, 0.85) 36%, rgba(212, 175, 55, 0.16) 100%);
  margin-top: 2px;
}

.cb-order-backdrop[dir="rtl"] .cb-order-rule {
  background: linear-gradient(270deg, rgba(226, 184, 91, 0.85) 0%, rgba(226, 184, 91, 0.85) 36%, rgba(212, 175, 55, 0.16) 100%);
}

/* Exact 5-Field Order Form */
.cb-order-form {
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.cb-order-row-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.cb-order-field {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}

.cb-order-field-icon {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  margin-top: 19px;
  color: #d9b259;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.cb-order-field-icon--size {
  margin-top: 2px;
}

.cb-order-field-body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.cb-order-label {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: rgba(245, 239, 230, 0.82);
}

.cb-order-input {
  width: 100%;
  height: 40px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid rgba(212, 175, 55, 0.24);
  background: rgba(22, 22, 25, 0.92);
  color: #f5efe6;
  font-family: 'Manrope', 'Cairo', system-ui, sans-serif;
  font-size: 13.5px;
  font-weight: 500;
  outline: none;
  transition: border-color 180ms ease, background-color 180ms ease, box-shadow 180ms ease;
}

.cb-order-input::placeholder {
  color: rgba(245, 239, 230, 0.34);
}

.cb-order-input:focus {
  border-color: #d4af37;
  background: rgba(28, 25, 20, 0.96);
  box-shadow: 0 0 0 2px rgba(212, 175, 55, 0.16);
}

.cb-order-input.is-error {
  border-color: #e06c65;
  box-shadow: 0 0 0 2px rgba(224, 108, 101, 0.16);
}

.cb-order-error {
  font-size: 11px;
  color: #f29b95;
  padding-inline-start: 10px;
  line-height: 1.25;
}

/* Size Selector Row */
.cb-order-size-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 2px;
}

.cb-order-size-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cb-order-sizes {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding-inline-start: 32px;
}

.cb-order-size-pill {
  appearance: none;
  -webkit-appearance: none;
  min-width: 58px;
  height: 40px;
  padding: 0 16px;
  border-radius: 999px;
  border: 1px solid rgba(245, 239, 230, 0.22);
  background: rgba(22, 22, 25, 0.9);
  color: #f5efe6;
  font-family: 'Manrope', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: background-color 180ms ease, border-color 180ms ease, color 180ms ease;
}

.cb-order-size-pill:hover {
  border-color: rgba(212, 175, 55, 0.72);
  color: #f6dc82;
}

.cb-order-size-pill.is-selected {
  background: linear-gradient(180deg, #ebd07f 0%, #c99c3e 100%);
  border-color: #ebd07f;
  color: #090806;
  box-shadow: 0 0 18px rgba(212, 175, 55, 0.28);
}

.cb-order-size-pill:focus-visible {
  outline: 1px solid #f6dc82;
  outline-offset: 2px;
}

/* Primary Direct Order Submit CTA (ZERO Cart Icon) */
.cb-order-submit-btn {
  margin-top: 6px;
  width: 100%;
  height: 52px;
  border-radius: 999px;
  border: 1px solid #e7c86f;
  background: linear-gradient(180deg, #efd382 0%, #d4a644 55%, #b88a28 100%);
  color: #0a0806;
  font-family: 'Manrope', 'Cairo', system-ui, sans-serif;
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  cursor: pointer;
  box-shadow: 0 10px 28px rgba(182, 137, 40, 0.28);
  transition: filter 180ms ease, transform 140ms ease, box-shadow 180ms ease;
}

.cb-order-submit-btn:hover {
  filter: brightness(1.06);
  box-shadow: 0 12px 34px rgba(212, 175, 55, 0.38);
}

.cb-order-submit-btn:active {
  transform: scale(0.99);
}

.cb-order-submit-btn:focus-visible {
  outline: 2px solid #f5efe6;
  outline-offset: 3px;
}

/* Inline Confirmation Card */
.cb-order-confirm {
  padding: 18px 18px 16px;
  border-radius: 12px;
  border: 1px solid rgba(212, 175, 55, 0.45);
  background: rgba(212, 175, 55, 0.07);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cb-order-confirm-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.cb-order-confirm-badge {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: linear-gradient(180deg, #efd382 0%, #c09333 100%);
  color: #090806;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.cb-order-confirm-title {
  margin: 0;
  font-family: 'Cinzel', 'Cairo', serif;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: #f6dc82;
}

.cb-order-confirm-sub {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: rgba(245, 239, 230, 0.8);
  line-height: 1.4;
}

.cb-order-confirm-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 14px;
  padding-top: 10px;
  border-top: 1px solid rgba(212, 175, 55, 0.2);
  font-size: 12px;
}

.cb-order-confirm-kv {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.cb-order-confirm-k {
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgba(231, 200, 111, 0.78);
}

.cb-order-confirm-v {
  color: #f5efe6;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cb-order-confirm-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 6px;
}

.cb-order-ghost-btn {
  appearance: none;
  -webkit-appearance: none;
  border: 1px solid rgba(212, 175, 55, 0.36);
  background: transparent;
  color: #e7c86f;
  font-family: 'Manrope', 'Cairo', system-ui, sans-serif;
  font-size: 12px;
  font-weight: 600;
  padding: 9px 14px;
  border-radius: 999px;
  cursor: pointer;
  transition: background-color 180ms ease, border-color 180ms ease;
}

.cb-order-ghost-btn:hover {
  background: rgba(212, 175, 55, 0.12);
  border-color: rgba(212, 175, 55, 0.72);
}

/* Responsive */
@media (max-width: 960px) {
  .cb-order-grid {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: 20px;
    padding: 16px 16px calc(env(safe-area-inset-bottom, 0px) + 32px);
  }

  .cb-order-media {
    flex: 0 0 auto;
    width: 100%;
    height: clamp(260px, 38vh, 360px);
    min-height: 0;
    max-height: none;
    padding-bottom: 10px;
    z-index: 1;
  }

  .cb-order-img-frame {
    height: 100%;
    width: auto;
    max-width: 100%;
  }

  .cb-order-panel {
    flex: 0 0 auto;
    z-index: 2;
  }

  .cb-order-row-2 {
    grid-template-columns: 1fr;
  }

  .cb-order-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 10px;
  }

  .cb-order-strip-item:nth-child(3)::before {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cb-order-backdrop,
  .cb-order-panel,
  .cb-order-img {
    transition: none !important;
    animation: none !important;
  }
}
`;

const TuxedoEmblemSmall: React.FC = () => (
  <svg width="24" height="28" viewBox="0 0 64 72" fill="none" aria-hidden="true">
    <path
      d="M20 6L12 12L4 22L8 66H56L60 22L52 12L44 6H20Z"
      fill="#070707"
      stroke="#D4AF37"
      strokeWidth="2.1"
      strokeLinejoin="round"
    />
    <path d="M21 7H43L32 45L21 7Z" fill="#F5EFE6" />
    <path d="M21 7L27 16L32 12L37 16L43 7H21Z" fill="#E8E0D2" />
    <path d="M24 12.5L31 15.5V17.5L24 20.5V12.5Z" fill="#070707" stroke="#D4AF37" strokeWidth="0.9" />
    <path d="M40 12.5L33 15.5V17.5L40 20.5V12.5Z" fill="#070707" stroke="#D4AF37" strokeWidth="0.9" />
    <rect x="30.2" y="14.5" width="3.6" height="4" rx="1" fill="#D4AF37" />
    <circle cx="32" cy="25" r="1.4" fill="#D4AF37" />
    <circle cx="32" cy="31" r="1.4" fill="#D4AF37" />
    <circle cx="32" cy="37" r="1.4" fill="#D4AF37" />
    <path d="M20 7L12 20L19 23L16 28L32 46L21 7Z" fill="#070707" stroke="#D4AF37" strokeWidth="1.35" strokeLinejoin="round" />
    <path d="M44 7L52 20L45 23L48 28L32 46L43 7Z" fill="#070707" stroke="#D4AF37" strokeWidth="1.35" strokeLinejoin="round" />
  </svg>
);

interface FormErrors {
  fullName?: string;
  phone?: string;
  country?: string;
  wilaya?: string;
  size?: string;
}

interface Screen3PurchaseOverlayProps {
  lang: LangCode;
  visible: boolean;
  reducedMotion: boolean;
  quickViewOpen: boolean;
  quickViewPayload: ActiveSuitRectPayload | null;
  onCloseQuickView: () => void;
  onSubmitOrder?: (order: DirectOrderPayload) => void;
}

export const Screen3PurchaseOverlay: React.FC<Screen3PurchaseOverlayProps> = ({
  lang,
  reducedMotion,
  quickViewOpen,
  quickViewPayload,
  onCloseQuickView,
  onSubmitOrder,
}) => {
  const copy = COPY[lang] || COPY.fr;
  const isRtl = lang === 'ar';

  const [renderQv, setRenderQv] = useState<boolean>(false);
  const [qvVisualOpen, setQvVisualOpen] = useState<boolean>(false);
  const [qvMediaVisible, setQvMediaVisible] = useState<boolean>(false);
  const [activeLookIdx, setActiveLookIdx] = useState<number>(0);

  // Exact 5 required direct order fields
  const [fullName, setFullName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [country, setCountry] = useState<string>('');
  const [wilaya, setWilaya] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<SuitSize>('M');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submittedOrder, setSubmittedOrder] = useState<DirectOrderPayload | null>(null);

  const transitionIdRef = useRef<number>(0);
  const activeFlightCloneRef = useRef<HTMLImageElement | null>(null);
  const activeFlightAnimRef = useRef<Animation | null>(null);
  const qvCloseTimerRef = useRef<number | null>(null);
  const qvOpenRaf1Ref = useRef<number | null>(null);
  const qvOpenRaf2Ref = useRef<number | null>(null);
  const qvImgFrameRef = useRef<HTMLDivElement | null>(null);
  const qvValetImgRef = useRef<HTMLImageElement | null>(null);
  const valetAnimRef = useRef<Animation | null>(null);
  const mountedRef = useRef<boolean>(true);

  // Eagerly preload & decode the isolated backdrop + all 7 cleaned valet-stand artworks at native resolution
  useEffect(() => {
    const srcs = [ORDER_BACKDROP_SRC, ...SCREEN2_LOOKS.map((look) => look.valetStandSrc)];
    srcs.forEach((src) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => undefined);
      }
    });
  }, []);

  const cleanupAnimations = useCallback(() => {
    if (valetAnimRef.current) {
      try {
        valetAnimRef.current.cancel();
      } catch {
        // Ignore already-cancelled animation
      }
      valetAnimRef.current = null;
    }
    if (activeFlightAnimRef.current) {
      try {
        activeFlightAnimRef.current.cancel();
      } catch {
        // Ignore already-cancelled animation
      }
      activeFlightAnimRef.current = null;
    }
    if (activeFlightCloneRef.current) {
      activeFlightCloneRef.current.remove();
      activeFlightCloneRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (qvOpenRaf1Ref.current !== null) {
      window.cancelAnimationFrame(qvOpenRaf1Ref.current);
      qvOpenRaf1Ref.current = null;
    }
    if (qvOpenRaf2Ref.current !== null) {
      window.cancelAnimationFrame(qvOpenRaf2Ref.current);
      qvOpenRaf2Ref.current = null;
    }
    if (qvCloseTimerRef.current !== null) {
      window.clearTimeout(qvCloseTimerRef.current);
      qvCloseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      document.body.classList.remove('qv-open');
      clearTimers();
      cleanupAnimations();
    };
  }, [cleanupAnimations, clearTimers]);

  // Open / Close GPU-only WAAPI transitions (zero blur/flash on close, preserves activeIndex)
  useEffect(() => {
    if (quickViewOpen && quickViewPayload) {
      const myId = transitionIdRef.current + 1;
      transitionIdRef.current = myId;
      clearTimers();
      cleanupAnimations();

      setActiveLookIdx(quickViewPayload.index);
      setErrors({});
      setSubmittedOrder(null);
      setRenderQv(true);

      if (reducedMotion) {
        document.body.classList.add('qv-open');
        setQvVisualOpen(true);
        setQvMediaVisible(true);
        return;
      }

      setQvMediaVisible(false);
      qvOpenRaf1Ref.current = window.requestAnimationFrame(() => {
        qvOpenRaf1Ref.current = null;
        if (!mountedRef.current || transitionIdRef.current !== myId) return;
        setQvVisualOpen(true);

        qvOpenRaf2Ref.current = window.requestAnimationFrame(() => {
          qvOpenRaf2Ref.current = null;
          if (!mountedRef.current || transitionIdRef.current !== myId) return;
          const frameEl = qvImgFrameRef.current;
          const srcRect = quickViewPayload.rect;

          if (!frameEl || srcRect.width <= 0 || srcRect.height <= 0) {
            document.body.classList.add('qv-open');
            setQvMediaVisible(true);
            return;
          }
          const targetRect = frameEl.getBoundingClientRect();
          if (targetRect.width <= 0 || targetRect.height <= 0) {
            document.body.classList.add('qv-open');
            setQvMediaVisible(true);
            return;
          }

          const look = SCREEN2_LOOKS[quickViewPayload.index];
          const clone = document.createElement('img');
          clone.src = look.src;
          clone.alt = '';
          clone.setAttribute('aria-hidden', 'true');
          clone.style.cssText = `
            position: fixed;
            left: ${srcRect.left}px;
            top: ${srcRect.top}px;
            width: ${srcRect.width}px;
            height: ${srcRect.height}px;
            object-fit: contain;
            object-position: center bottom;
            transform-origin: 50% 100%;
            z-index: 36;
            pointer-events: none;
            filter: none;
            will-change: transform, opacity;
          `;
          document.body.appendChild(clone);
          activeFlightCloneRef.current = clone;

          // Hide Screen 2 cleanly once the opaque Quick-View curtain is active
          document.body.classList.add('qv-open');

          const dx = targetRect.left + targetRect.width * 0.5 - (srcRect.left + srcRect.width * 0.5);
          const dy = targetRect.bottom - srcRect.bottom;
          const fitScale = Math.min(1.04, (targetRect.height * 0.98) / srcRect.height);

          const suitOutAnim = clone.animate(
            [
              { transform: 'translate3d(0px, 0px, 0) scale(1)', opacity: 0.95 },
              {
                offset: 0.55,
                transform: `translate3d(${(dx * 0.85).toFixed(2)}px, ${(dy * 0.85).toFixed(2)}px, 0) scale(${(fitScale * 0.98).toFixed(4)})`,
                opacity: 0.4,
              },
              {
                transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${(fitScale * 0.95).toFixed(4)})`,
                opacity: 0,
              },
            ],
            { duration: QV_OPEN_MS, easing: QV_OPEN_EASE, fill: 'forwards' },
          );
          activeFlightAnimRef.current = suitOutAnim;

          setQvMediaVisible(true);
          const valetImg = qvValetImgRef.current;
          if (valetImg && typeof valetImg.animate === 'function') {
            valetAnimRef.current = valetImg.animate(
              [
                { transform: 'translate3d(0px, 16px, 0) scale(0.94)', opacity: 0 },
                { offset: 0.36, transform: 'translate3d(0px, 8px, 0) scale(0.97)', opacity: 0.38 },
                { transform: 'translate3d(0px, 0px, 0) scale(1)', opacity: 1 },
              ],
              { duration: QV_OPEN_MS, easing: QV_OPEN_EASE, fill: 'both' },
            );
          }

          suitOutAnim.finished
            .catch(() => undefined)
            .then(() => {
              if (!mountedRef.current || transitionIdRef.current !== myId) return;
              if (activeFlightCloneRef.current) {
                activeFlightCloneRef.current.remove();
                activeFlightCloneRef.current = null;
              }
              activeFlightAnimRef.current = null;
              if (valetAnimRef.current) {
                try {
                  valetAnimRef.current.cancel();
                } catch {
                  // Ignore already-finished animation
                }
                valetAnimRef.current = null;
              }
            });
        });
      });
    } else if (renderQv) {
      const myId = transitionIdRef.current + 1;
      transitionIdRef.current = myId;
      clearTimers();
      cleanupAnimations();

      // Reveal Screen 2 underneath immediately BEFORE the opaque curtain fades out — zero flash, zero snap
      document.body.classList.remove('qv-open');

      if (reducedMotion) {
        setQvVisualOpen(false);
        setQvMediaVisible(false);
        setRenderQv(false);
        return;
      }

      const valetImg = qvValetImgRef.current;
      if (valetImg && typeof valetImg.animate === 'function') {
        valetAnimRef.current = valetImg.animate(
          [
            { transform: 'translate3d(0px, 0px, 0) scale(1)', opacity: 1 },
            { transform: 'translate3d(0px, 12px, 0) scale(0.96)', opacity: 0 },
          ],
          { duration: QV_CLOSE_MS - 40, easing: QV_CLOSE_EASE, fill: 'forwards' },
        );
      }
      setQvVisualOpen(false);

      qvCloseTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current || transitionIdRef.current !== myId) return;
        cleanupAnimations();
        setQvMediaVisible(false);
        setRenderQv(false);
      }, QV_CLOSE_MS + 20);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickViewOpen, quickViewPayload, reducedMotion]);

  // Escape closes Order Quick-View cleanly back to Screen 2 at same activeIndex
  useEffect(() => {
    if (!quickViewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onCloseQuickView();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [quickViewOpen, onCloseQuickView]);

  const activeLook: Screen2Look = SCREEN2_LOOKS[activeLookIdx] ?? SCREEN2_LOOKS[0];
  const refValue = formatRef(activeLookIdx, SCREEN2_LOOKS.length);
  const frameAspect = `${activeLook.valetWidth} / ${activeLook.valetHeight}`;

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const nextErrors: FormErrors = {};
      const cleanName = fullName.trim();
      const cleanPhone = phone.trim();
      const cleanCountry = country.trim();
      const cleanWilaya = wilaya.trim();

      if (!cleanName) nextErrors.fullName = copy.errRequired;
      if (!cleanPhone) {
        nextErrors.phone = copy.errRequired;
      } else if (cleanPhone.replace(/\D/g, '').length < 6) {
        nextErrors.phone = copy.errPhone;
      }
      if (!cleanCountry) nextErrors.country = copy.errRequired;
      if (!cleanWilaya) nextErrors.wilaya = copy.errRequired;
      if (!SUIT_SIZES.includes(selectedSize)) nextErrors.size = copy.errSize;

      setErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) return;

      const payload: DirectOrderPayload = {
        ref: refValue,
        lookId: activeLook.id,
        title: activeLook.name[lang],
        price: activeLook.price,
        fullName: cleanName,
        phone: cleanPhone,
        country: cleanCountry,
        wilaya: cleanWilaya,
        size: selectedSize,
        submittedAt: new Date().toISOString(),
      };

      setSubmittedOrder(payload);
      onSubmitOrder?.(payload);
    },
    [
      activeLook,
      copy.errPhone,
      copy.errRequired,
      copy.errSize,
      country,
      fullName,
      lang,
      onSubmitOrder,
      phone,
      refValue,
      selectedSize,
      wilaya,
    ],
  );

  if (!renderQv) return null;

  return (
    <>
      <style id="cb-order-styles">{SCOPED_CSS}</style>

      <div
        id="screen3QuickView"
        className={`cb-order-backdrop${qvVisualOpen ? ' is-open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={activeLook.name[lang]}
        dir={isRtl ? 'rtl' : 'ltr'}
        data-look-id={activeLook.id}
        data-look-index={activeLookIdx}
        data-selected-size={selectedSize}
        data-order-submitted={submittedOrder ? 'true' : 'false'}
        data-no-screen-nav="true"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Isolated Order / Valet-Stand Backdrop Layer (image_2ae9db.jpg / image_a2f5c843.png) */}
        <div id="screen3BgLayer" className="cb-order-bg-layer" aria-hidden="true">
          <img
            id="screen3BgImg"
            src={ORDER_BACKDROP_SRC}
            alt=""
            decoding="async"
            draggable={false}
            className="cb-order-bg-img"
          />
          <div id="screen3BgVignette" className="cb-order-bg-vignette" />
        </div>

        {/* Top Bar: CLASS BODY emblem + Fermer × */}
        <header className="cb-order-topbar" data-no-screen-nav="true">
          <div className="cb-order-brand">
            <TuxedoEmblemSmall />
            <span className="cb-order-brand-wordmark" dir="ltr">CLASS BODY</span>
          </div>

          <button
            type="button"
            id="screen3QvTopCloseBtn"
            className="cb-order-close-btn"
            aria-label={copy.closeQvAria}
            data-no-screen-nav="true"
            onClick={(e) => {
              e.stopPropagation();
              onCloseQuickView();
            }}
          >
            <span>{copy.close}</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </header>

        <div className="cb-order-grid">
          {/* Left: Cleaned Valet-Stand Artwork grounded on tight AO shadow */}
          <div className="cb-order-media">
            <div
              ref={qvImgFrameRef}
              id="screen3QvImgFrame"
              className="cb-order-img-frame"
              style={{
                aspectRatio: frameAspect,
                visibility: qvMediaVisible ? 'visible' : 'hidden',
              }}
            >
              <span
                className="cb-order-floor-shadow"
                aria-hidden="true"
                style={{ bottom: `${activeLook.valetFloorOffsetPct.toFixed(2)}%` }}
              />
              <img
                ref={qvValetImgRef}
                src={activeLook.valetStandSrc}
                alt={activeLook.name[lang]}
                width={activeLook.valetWidth}
                height={activeLook.valetHeight}
                decoding="async"
                draggable={false}
                className="cb-order-img"
                data-valet-stand="true"
              />
            </div>
          </div>

          {/* Right: Dark-Gold Direct Order Panel (5 Required Fields, Zero Cart, Bottom Trust Strip Only) */}
          <section className="cb-order-panel" data-no-screen-nav="true">
            {/* Look Reference, Title, Price */}
            <div className="cb-order-head">
              <div id="screen3QvCounter" className="cb-order-ref-pill">
                {copy.refPrefix} {refValue}
              </div>
              <h2 id="screen3QvName" className="cb-order-title">
                {activeLook.name[lang]}
              </h2>
              <div id="screen3QvPrice" className="cb-order-price">
                {formatUsd(activeLook.price)}
              </div>
              <div className="cb-order-rule" aria-hidden="true" />
            </div>

            {/* Inline Confirmation OR Exact 5-Field Order Form */}
            {submittedOrder ? (
              <div id="screen3OrderConfirmation" className="cb-order-confirm" role="status" aria-live="polite">
                <div className="cb-order-confirm-head">
                  <span className="cb-order-confirm-badge" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                  <div>
                    <h3 className="cb-order-confirm-title">{copy.confirmTitle}</h3>
                    <p className="cb-order-confirm-sub">{copy.confirmSubtitle}</p>
                  </div>
                </div>

                <div className="cb-order-confirm-grid">
                  <div className="cb-order-confirm-kv">
                    <span className="cb-order-confirm-k">{copy.confirmRefLabel}</span>
                    <span className="cb-order-confirm-v">{copy.refPrefix} {submittedOrder.ref}</span>
                  </div>
                  <div className="cb-order-confirm-kv">
                    <span className="cb-order-confirm-k">{copy.confirmSizeLabel}</span>
                    <span className="cb-order-confirm-v">{submittedOrder.size}</span>
                  </div>
                  <div className="cb-order-confirm-kv">
                    <span className="cb-order-confirm-k">{copy.confirmCustomerLabel}</span>
                    <span className="cb-order-confirm-v">{submittedOrder.fullName}</span>
                  </div>
                  <div className="cb-order-confirm-kv">
                    <span className="cb-order-confirm-k">{copy.confirmPhoneLabel}</span>
                    <span className="cb-order-confirm-v" dir="ltr">{submittedOrder.phone}</span>
                  </div>
                  <div className="cb-order-confirm-kv" style={{ gridColumn: '1 / -1' }}>
                    <span className="cb-order-confirm-k">{copy.confirmLocationLabel}</span>
                    <span className="cb-order-confirm-v">{submittedOrder.wilaya}, {submittedOrder.country}</span>
                  </div>
                </div>

                <div className="cb-order-confirm-actions">
                  <button
                    type="button"
                    id="screen3OrderEditBtn"
                    className="cb-order-ghost-btn"
                    onClick={() => setSubmittedOrder(null)}
                  >
                    {copy.confirmEditBtn}
                  </button>
                  <button
                    type="button"
                    id="screen3QvBottomCloseBtn"
                    className="cb-order-ghost-btn"
                    onClick={onCloseQuickView}
                  >
                    {copy.close} ×
                  </button>
                </div>
              </div>
            ) : (
              <form id="screen3OrderForm" className="cb-order-form" noValidate onSubmit={handleSubmit}>
                {/* Row 1: Full Name + Phone */}
                <div className="cb-order-row-2">
                  <div className="cb-order-field">
                    <span className="cb-order-field-icon" aria-hidden="true">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
                      </svg>
                    </span>
                    <div className="cb-order-field-body">
                      <label htmlFor="orderFullName" className="cb-order-label">{copy.fullNameLabel}</label>
                      <input
                        id="orderFullName"
                        name="fullName"
                        type="text"
                        autoComplete="name"
                        required
                        value={fullName}
                        placeholder={copy.fullNamePlaceholder}
                        className={`cb-order-input${errors.fullName ? ' is-error' : ''}`}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
                        }}
                      />
                      {errors.fullName && <span className="cb-order-error" role="alert">{errors.fullName}</span>}
                    </div>
                  </div>

                  <div className="cb-order-field">
                    <span className="cb-order-field-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.3.2 2.5.57 3.6a1 1 0 0 1-.25 1l-2.22 2.2z" />
                      </svg>
                    </span>
                    <div className="cb-order-field-body">
                      <label htmlFor="orderPhone" className="cb-order-label">{copy.phoneLabel}</label>
                      <input
                        id="orderPhone"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        dir="ltr"
                        required
                        value={phone}
                        placeholder={copy.phonePlaceholder}
                        className={`cb-order-input${errors.phone ? ' is-error' : ''}`}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                        }}
                      />
                      {errors.phone && <span className="cb-order-error" role="alert">{errors.phone}</span>}
                    </div>
                  </div>
                </div>

                {/* Row 2: Country (SINGLE field — no duplicate dropdown) + Wilaya */}
                <div className="cb-order-row-2">
                  <div className="cb-order-field">
                    <span className="cb-order-field-icon" aria-hidden="true">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="9.5" />
                        <line x1="2.5" y1="12" x2="21.5" y2="12" />
                        <path d="M12 2.5a14.5 14.5 0 0 1 3.8 9.5 14.5 14.5 0 0 1-3.8 9.5 14.5 14.5 0 0 1-3.8-9.5A14.5 14.5 0 0 1 12 2.5z" />
                      </svg>
                    </span>
                    <div className="cb-order-field-body">
                      <label htmlFor="orderCountry" className="cb-order-label">{copy.countryLabel}</label>
                      <input
                        id="orderCountry"
                        name="country"
                        type="text"
                        autoComplete="country-name"
                        required
                        value={country}
                        placeholder={copy.countryPlaceholder}
                        className={`cb-order-input${errors.country ? ' is-error' : ''}`}
                        onChange={(e) => {
                          setCountry(e.target.value);
                          if (errors.country) setErrors((prev) => ({ ...prev, country: undefined }));
                        }}
                      />
                      {errors.country && <span className="cb-order-error" role="alert">{errors.country}</span>}
                    </div>
                  </div>

                  <div className="cb-order-field">
                    <span className="cb-order-field-icon" aria-hidden="true">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z" />
                      </svg>
                    </span>
                    <div className="cb-order-field-body">
                      <label htmlFor="orderWilaya" className="cb-order-label">{copy.wilayaLabel}</label>
                      <input
                        id="orderWilaya"
                        name="wilaya"
                        type="text"
                        autoComplete="address-level1"
                        required
                        value={wilaya}
                        placeholder={copy.wilayaPlaceholder}
                        className={`cb-order-input${errors.wilaya ? ' is-error' : ''}`}
                        onChange={(e) => {
                          setWilaya(e.target.value);
                          if (errors.wilaya) setErrors((prev) => ({ ...prev, wilaya: undefined }));
                        }}
                      />
                      {errors.wilaya && <span className="cb-order-error" role="alert">{errors.wilaya}</span>}
                    </div>
                  </div>
                </div>

                {/* Row 3: Size Selector (5th required field — S / M / L / XL) */}
                <div className="cb-order-size-block">
                  <div className="cb-order-size-head">
                    <span className="cb-order-field-icon cb-order-field-icon--size" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 17l14-14 4 4L7 21H3v-4z" />
                        <line x1="12" y1="8" x2="14" y2="10" />
                        <line x1="9" y1="11" x2="11" y2="13" />
                      </svg>
                    </span>
                    <span className="cb-order-label">{copy.sizeLabel}</span>
                  </div>
                  <div className="cb-order-sizes" role="radiogroup" aria-label={copy.sizeLabel}>
                    {SUIT_SIZES.map((sz) => {
                      const selected = selectedSize === sz;
                      return (
                        <button
                          key={sz}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          data-size={sz}
                          className={`cb-order-size-pill${selected ? ' is-selected' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSize(sz);
                            if (errors.size) setErrors((prev) => ({ ...prev, size: undefined }));
                          }}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                  {errors.size && <span className="cb-order-error" role="alert">{errors.size}</span>}
                </div>

                {/* Single Primary Direct Order Action */}
                <button
                  type="submit"
                  id="screen3SubmitOrderBtn"
                  className="cb-order-submit-btn"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                  <span>{copy.submitOrder}</span>
                </button>
              </form>
            )}

            {/* Read-only Live Delivery Summary Bar */}
            {!submittedOrder && (
              <div className="cb-order-delivery-bar" aria-live="polite">
                <div className="cb-order-delivery-main">
                  <span className="cb-order-delivery-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z" />
                    </svg>
                  </span>
                  <div className="cb-order-delivery-copy">
                    <span className="cb-order-delivery-label">{copy.deliverySummaryLabel}</span>
                    <span className="cb-order-delivery-value">
                      {wilaya.trim() && country.trim()
                        ? `${wilaya.trim()}, ${country.trim()}`
                        : wilaya.trim() || country.trim() || copy.deliverySummaryEmpty}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="cb-order-delivery-edit"
                  onClick={(e) => {
                    e.stopPropagation();
                    const el = document.getElementById('orderWilaya') as HTMLInputElement | null;
                    el?.focus();
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                  <span>{copy.deliveryEditLabel}</span>
                </button>
              </div>
            )}

            {/* Single Bottom Trust Strip (reactive to active language fr/en/ar) */}
            <div id="screen3BottomTrustStrip" className="cb-order-strip" aria-label={copy.guaranteesAria}>
              <div className="cb-order-strip-item">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 2.5l2.2 1.8 2.8-.2.9 2.7 2.5 1.3-.7 2.8 1.3 2.5-2 2-.2 2.8-2.8.5-1.6 2.3-2.6-1-2.6 1-1.6-2.3-2.8-.5-.2-2.8-2-2 1.3-2.5-.7-2.8 2.5-1.3.9-2.7 2.8.2L12 2.5z" />
                  <path d="M9 12l2 2 4-4" />
                </svg>
                <span className="cb-order-strip-text">
                  <span>{copy.footWarranty[0]}</span>
                  <span>{copy.footWarranty[1]}</span>
                </span>
              </div>
              <div className="cb-order-strip-item">
                <svg width="22" height="19" viewBox="0 0 28 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="1" y1="8" x2="5" y2="8" />
                  <line x1="2" y1="12" x2="6" y2="12" />
                  <line x1="3" y1="16" x2="6" y2="16" />
                  <rect x="7" y="6" width="11" height="10" rx="1" />
                  <path d="M18 9h4l3 3v4h-7V9z" />
                  <circle cx="11" cy="18" r="1.9" />
                  <circle cx="22" cy="18" r="1.9" />
                </svg>
                <span className="cb-order-strip-text">
                  <span>{copy.footFast[0]}</span>
                  <span>{copy.footFast[1]}</span>
                </span>
              </div>
              <div className="cb-order-strip-item">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <polyline points="21 3 21 8.5 15.5 8.5" />
                  <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
                </svg>
                <span className="cb-order-strip-text">
                  <span>{copy.footReturns[0]}</span>
                  <span>{copy.footReturns[1]}</span>
                </span>
              </div>
              <div className="cb-order-strip-item">
                <svg width="22" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2 12l4-4 4 1.5L13 7l4 1 5 4-4 4-3-1-2.5 2.5a2 2 0 0 1-2.8 0L6 14l-4-2z" />
                  <path d="M10 9.5l3 3" />
                  <path d="M12.5 12l2.5 2.5" />
                </svg>
                <span className="cb-order-strip-text">
                  <span>{copy.footAfterSales[0]}</span>
                  <span>{copy.footAfterSales[1]}</span>
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
};
