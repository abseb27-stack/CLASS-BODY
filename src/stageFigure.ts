import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type StageFigurePhase =
  | 'hidden'
  | 'whiteWash'
  | 'figureReveal'
  | 'torsoTurn'
  | 'figureAnimation'
  | 'lightFadeOut'
  | 'screen2'
  | 'returning';

export interface StageFigureFrameState {
  phase: StageFigurePhase;
  /** 0..1 progress within the active phase, or elapsed seconds when phase === 'screen2' */
  progress: number;
  /** 0 = deep black environment, 1 = soft pearl-white illuminated studio */
  whiteStudioWeight: number;
  /** 0 = dark outline silhouette (back-lit only), 1 = full sculptural key/fill suit illumination */
  outfitLightReveal: number;
  /** 0..1 opacity of the figure itself (handles gradual center silhouette emergence) */
  figureOpacity: number;
  /** Upper-body Y rotation in radians (Scene 3 exact 30-deg turn = -Math.PI/6 then back to 0) */
  torsoTurnRad: number;
  /** 0 = medium waist-to-head shot, 1 = full-body head-to-shoes dolly composition */
  cameraPullback: number;
  /** 0..1 intensity of subtle antique-gold rim sculpting on black backdrop */
  goldRimWeight: number;
}

export interface StageFigureController {
  setFrameState: (state: StageFigureFrameState) => void;
  isSoftwareRenderer: () => boolean;
  waitForNextDraw: (cb: () => void) => () => void;
  dispose: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smootherstep(t: number): number {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

/**
 * Generates dark charcoal-espresso worsted wool texture with delicate luxury windowpane checks
 * matching the tailored waistcoat & trousers in the luxury reference outfit.
 */
function createWindowpaneWoolTextures(
  maxAnisotropy: number,
  repeatX: number,
  repeatY: number,
): { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (cCtx && bCtx) {
    const cImg = cCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const cd = cImg.data;
    const bd = bImg.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const twill = ((x + y) % 4 < 2 ? 1 : -1) * 2.4;
        const slub = ((((x * 13 + y * 29) ^ (x * 7)) % 11) - 5) * 0.7;

        const gx = x % 256;
        const gy = y % 256;
        const isPrimary = gx < 2 || gy < 2;
        const isEcho = gx === 3 || gy === 3;

        let r = 30 + twill + slub;
        let g = 25 + twill * 0.88 + slub * 0.85;
        let b = 23 + twill * 0.78 + slub * 0.75;

        if (isPrimary) {
          r += 28;
          g += 22;
          b += 17;
        } else if (isEcho) {
          r += 11;
          g += 9;
          b += 7;
        }

        cd[idx] = Math.max(8, Math.min(255, Math.round(r)));
        cd[idx + 1] = Math.max(8, Math.min(255, Math.round(g)));
        cd[idx + 2] = Math.max(7, Math.min(255, Math.round(b)));
        cd[idx + 3] = 255;

        const bv = Math.max(
          85,
          Math.min(185, Math.round(128 + twill * 4 + slub * 2 + (isPrimary ? 12 : 0))),
        );
        bd[idx] = bv;
        bd[idx + 1] = bv;
        bd[idx + 2] = bv;
        bd[idx + 3] = 255;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(repeatX, repeatY);
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap };
}

/**
 * Crisp fine-poplin white dress shirt texture with delicate woven folds.
 */
function createShirtCottonTextures(
  maxAnisotropy: number,
  repeatX = 4,
  repeatY = 4,
): { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d');

  if (cCtx && bCtx) {
    const cImg = cCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const cd = cImg.data;
    const bd = bImg.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const warp = (x % 2 === 0 ? 2.5 : -2.5) + (y % 2 === 0 ? 1.5 : -1.5);
        const fold =
          Math.sin((y / size) * Math.PI * 3 + Math.sin((x / size) * Math.PI * 2) * 0.45) * 3.2;
        const base = Math.max(216, Math.min(242, Math.round(233 + fold * 0.65 + warp * 0.25)));
        cd[idx] = base;
        cd[idx + 1] = Math.max(212, base - 2);
        cd[idx + 2] = Math.max(208, base - 3);
        cd[idx + 3] = 255;

        const bv = Math.max(106, Math.min(152, Math.round(128 + warp * 1.4 + fold * 1.6)));
        bd[idx] = bv;
        bd[idx + 1] = bv;
        bd[idx + 2] = bv;
        bd[idx + 3] = 255;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
  }

  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(repeatX, repeatY);
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap };
}

/**
 * Rich deep oxblood-burgundy silk rep necktie texture.
 */
function createBurgundySilkTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d');

  if (cCtx && bCtx) {
    cCtx.fillStyle = '#4a0516';
    cCtx.fillRect(0, 0, size, size);
    cCtx.strokeStyle = 'rgba(104, 14, 34, 0.36)';
    cCtx.lineWidth = 1.6;
    for (let i = -size; i < size * 2; i += 6) {
      cCtx.beginPath();
      cCtx.moveTo(i, 0);
      cCtx.lineTo(i + size, size);
      cCtx.stroke();
    }
    cCtx.strokeStyle = 'rgba(26, 2, 8, 0.42)';
    cCtx.lineWidth = 1.1;
    for (let i = -size - 3; i < size * 2; i += 6) {
      cCtx.beginPath();
      cCtx.moveTo(i, 0);
      cCtx.lineTo(i + size, size);
      cCtx.stroke();
    }

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    bCtx.strokeStyle = '#9c9c9c';
    bCtx.lineWidth = 1.6;
    for (let i = -size; i < size * 2; i += 6) {
      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i + size, size);
      bCtx.stroke();
    }
  }

  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(2.5, 6);
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.5, 6);
  bumpMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap };
}

function createWatchDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    grad.addColorStop(0, '#221d18');
    grad.addColorStop(1, '#08080a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#c8a852';
    ctx.lineWidth = 3.2;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r1 = i % 3 === 0 ? 84 : 95;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1);
      ctx.lineTo(128 + Math.cos(a) * 112, 128 + Math.sin(a) * 112);
      ctx.stroke();
    }
    ctx.strokeStyle = '#f2e6ca';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 + 50, 128 - 42);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 - 32, 128 - 62);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Slim-athletic menswear upper-torso cross-section radii in upperBodyGroup space.
 */
function sampleTorsoRadii(y: number): { rx: number; rz: number } {
  const pts: Array<[number, number, number]> = [
    [-0.105, 0.148, 0.089],
    [-0.04, 0.144, 0.087],
    [0.06, 0.142, 0.086],
    [0.18, 0.159, 0.098],
    [0.31, 0.178, 0.108],
    [0.405, 0.176, 0.105],
    [0.468, 0.148, 0.091],
    [0.515, 0.068, 0.059],
  ];
  if (y <= pts[0][0]) return { rx: pts[0][1], rz: pts[0][2] };
  for (let i = 0; i < pts.length - 1; i++) {
    const [y0, rx0, rz0] = pts[i];
    const [y1, rx1, rz1] = pts[i + 1];
    if (y <= y1) {
      const t = (y - y0) / (y1 - y0);
      return { rx: lerp(rx0, rx1, t), rz: lerp(rz0, rz1, t) };
    }
  }
  const last = pts[pts.length - 1];
  return { rx: last[1], rz: last[2] };
}

/**
 * Conforming sculpted waistcoat half-shell (wrap seamlessly from front V-placket to back spine).
 */
function buildWaistcoatHalfGeometry(side: -1 | 1): THREE.BufferGeometry {
  const rows = 38;
  const cols = 32;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const frontOverlapTheta = side === -1 ? -0.082 : 0.006;

  for (let r = 0; r <= rows; r++) {
    const vr = r / rows;
    for (let c = 0; c <= cols; c++) {
      const uc = c / cols;

      let yBottom: number;
      if (uc < 0.18) {
        yBottom = lerp(-0.042, -0.086, smootherstep(uc / 0.18));
      } else if (uc < 0.52) {
        yBottom = lerp(-0.086, -0.054, smootherstep((uc - 0.18) / 0.34));
      } else {
        yBottom = lerp(-0.054, -0.046, (uc - 0.52) / 0.48);
      }

      let yTop: number;
      if (uc < 0.16) {
        yTop = lerp(0.506, 0.494, uc / 0.16);
      } else if (uc < 0.31) {
        yTop = lerp(0.494, 0.474, (uc - 0.16) / 0.15);
      } else if (uc < 0.62) {
        const armT = (uc - 0.31) / 0.31;
        const scoop = Math.sin(armT * Math.PI);
        yTop = lerp(0.474, 0.448, armT) - scoop * 0.12;
      } else {
        yTop = lerp(0.448, 0.498, smootherstep((uc - 0.62) / 0.38));
      }

      const y = lerp(yBottom, yTop, vr);
      const { rx, rz } = sampleTorsoRadii(y);

      const vestRx = rx + 0.015;
      const vestRz = rz + 0.016;

      let thetaFront = frontOverlapTheta;
      if (y > 0.258) {
        const vT = clamp01((y - 0.258) / (0.506 - 0.258));
        thetaFront = lerp(frontOverlapTheta, 0.55, vT);
      }

      const theta = lerp(thetaFront, Math.PI, uc);
      const chestFullness =
        y > 0.14 && y < 0.42 ? Math.sin(((y - 0.14) / 0.28) * Math.PI) * 0.004 : 0;

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const x = side * (vestRx * sinT);
      const placketLift = cosT > 0.85 && side === -1 ? 0.0028 : 0;
      const z = (vestRz + chestFullness) * cosT + placketLift;

      positions.push(x, y, z);
      uvs.push(0.5 + side * uc * 0.92, (y + 0.11) * 1.48);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      if (side === 1) {
        indices.push(a, b, e, a, e, d);
      } else {
        indices.push(a, e, b, a, d, e);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWaistcoatLapelGeometry(side: -1 | 1): THREE.BufferGeometry {
  const rows = 20;
  const cols = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const y = lerp(0.258, 0.504, t);
    const { rx, rz } = sampleTorsoRadii(y);
    const baseRx = rx + 0.0145;
    const baseRz = rz + 0.0145;

    const innerTheta = lerp(0.05, 0.61, t);
    let notchMul = 1.0;
    if (t > 0.66 && t < 0.78) {
      const nt = (t - 0.66) / 0.12;
      notchMul = 1.0 - Math.sin(nt * Math.PI) * 0.4;
    }
    const lapelAngularSpan =
      lerp(0.055, 0.32, Math.sin(clamp01(t * 1.12) * Math.PI * 0.85)) * notchMul;
    const outerTheta = innerTheta + lapelAngularSpan;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const theta = lerp(innerTheta, outerTheta, u);
      const thicknessLift = Math.sin(u * Math.PI) * 0.004 + 0.0018;
      const x = side * (baseRx + thicknessLift) * Math.sin(theta);
      const z = (baseRz + thicknessLift) * Math.cos(theta);
      positions.push(x, y, z);
      uvs.push(0.5 + side * (theta / Math.PI) * 0.92, (y + 0.11) * 1.48);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      if (side === 1) {
        indices.push(a, b, e, a, e, d);
      } else {
        indices.push(a, e, b, a, d, e);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createStageFigure(container: HTMLElement): StageFigureController {
  const isSoftwareGl = detectSoftwareGl();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x030303, 1);

  const initWidth = container.clientWidth || window.innerWidth;
  const initHeight = container.clientHeight || window.innerHeight;
  renderer.setSize(initWidth, initHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, initWidth / initHeight, 0.1, 40);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.25;
  pmremGenerator.dispose();

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  // Studio Cyclorama Backdrop Sphere (seamless infinity-cove pearl studio <-> deep black with gold rim glow)
  const studioBackdropUniforms = {
    uWhiteStudio: { value: 0.0 },
    uGoldRim: { value: 0.0 },
  };
  const studioBackdropMat = new THREE.ShaderMaterial({
    uniforms: studioBackdropUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uWhiteStudio;
      uniform float uGoldRim;
      varying vec3 vWorldPos;
      void main() {
        vec3 n = normalize(vWorldPos);
        float centerGlow = smoothstep(-0.25, 0.85, n.z * -0.5 + 0.5) * exp(-pow(n.x * 1.35, 2.0));
        float vert = clamp(n.y * 0.55 + 0.52, 0.0, 1.0);

        // Soft pearl-ivory infinity-cove studio (zero horizon line, sculpted radial falloff)
        vec3 whiteCenter = vec3(0.918, 0.918, 0.908);
        vec3 whiteEdge   = vec3(0.795, 0.798, 0.795);
        vec3 whiteStudio = mix(whiteEdge, whiteCenter, centerGlow * 0.68 + vert * 0.24);

        // Deep luxury black studio with subtle warm antique-gold lateral rim ambience
        vec3 blackBase = vec3(0.011, 0.011, 0.012);
        float sideGlow = smoothstep(0.16, 0.9, abs(n.x)) * exp(-pow((n.y - 0.1) * 2.8, 2.0));
        vec3 blackStudio = blackBase + vec3(0.082, 0.06, 0.026) * sideGlow * uGoldRim;

        vec3 col = mix(blackStudio, whiteStudio, uWhiteStudio);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const studioDomeGeo = new THREE.SphereGeometry(16, 40, 28);
  const studioDome = new THREE.Mesh(studioDomeGeo, studioBackdropMat);
  studioDome.position.set(0, 1.0, 0);
  scene.add(studioDome);

  // Seamless Infinity-Cove Floor Shadow Plane (feathers alpha cleanly into cyclorama dome)
  const studioFloorUniforms = {
    uWhiteStudio: { value: 0.0 },
    uFigureOpacity: { value: 0.0 },
    uGoldRim: { value: 0.0 },
  };
  const studioFloorMat = new THREE.ShaderMaterial({
    uniforms: studioFloorUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vXz;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vXz = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uWhiteStudio;
      uniform float uFigureOpacity;
      uniform float uGoldRim;
      varying vec2 vXz;
      void main() {
        float dist = length(vXz);
        float spot = exp(-dist * dist * 0.48);
        float outerFade = 1.0 - smoothstep(1.3, 4.4, dist);

        // Grounded dual shoe contact shadows planted directly under left & right heels
        float leftFoot = exp(-dot(vXz - vec2(-0.07, 0.025), vXz - vec2(-0.07, 0.025)) * 105.0);
        float rightFoot = exp(-dot(vXz - vec2(0.07, 0.025), vXz - vec2(0.07, 0.025)) * 105.0);
        float broadShadow = exp(-dot(vXz * vec2(1.05, 1.35), vXz * vec2(1.05, 1.35)) * 7.5);
        float contactShadow = clamp((leftFoot + rightFoot) * 0.58 + broadShadow * 0.34, 0.0, 0.85) * uFigureOpacity;

        vec3 whitePool = mix(vec3(0.84, 0.842, 0.838), vec3(0.905, 0.905, 0.896), spot);
        whitePool *= (1.0 - contactShadow * 0.52);

        vec3 darkPool = vec3(0.19, 0.145, 0.088) * spot * (0.45 + 0.55 * uGoldRim);
        vec3 blackPool = vec3(0.012, 0.011, 0.012) + darkPool;
        blackPool *= (1.0 - contactShadow * 0.68);

        vec3 col = mix(blackPool, whitePool, uWhiteStudio);
        float alpha = clamp(outerFade * (0.52 + contactShadow * 0.48 + spot * 0.35), 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const studioFloorGeo = new THREE.PlaneGeometry(14, 14);
  const studioFloor = new THREE.Mesh(studioFloorGeo, studioFloorMat);
  studioFloor.rotation.x = -Math.PI / 2;
  studioFloor.position.set(0, 0, 0);
  scene.add(studioFloor);

  // Calibrated 5-Light Luxury Studio Rig
  const hemiLight = new THREE.HemisphereLight(0xf6f2ea, 0x161210, 0.35);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.45);
  keyLight.position.set(1.6, 2.55, 3.4);
  keyLight.target.position.set(0, 1.1, 0);
  scene.add(keyLight);
  scene.add(keyLight.target);

  const fillLight = new THREE.DirectionalLight(0xeef2fa, 0.65);
  fillLight.position.set(-2.35, 1.75, 2.8);
  fillLight.target.position.set(0, 1.05, 0);
  scene.add(fillLight);
  scene.add(fillLight.target);

  const goldRimLight = new THREE.DirectionalLight(0xd4af37, 2.95);
  goldRimLight.position.set(2.65, 2.0, -1.25);
  goldRimLight.target.position.set(0, 1.0, 0);
  scene.add(goldRimLight);
  scene.add(goldRimLight.target);

  const ivoryRimLight = new THREE.DirectionalLight(0xf5efe6, 2.45);
  ivoryRimLight.position.set(-2.65, 2.0, -1.2);
  ivoryRimLight.target.position.set(0, 1.0, 0);
  scene.add(ivoryRimLight);
  scene.add(ivoryRimLight.target);

  const crownRimLight = new THREE.SpotLight(0xf7e7c0, 2.4, 9, Math.PI / 4, 0.85, 1.25);
  crownRimLight.position.set(0.16, 2.95, -1.15);
  crownRimLight.target.position.set(0, 1.66, 0);
  scene.add(crownRimLight);
  scene.add(crownRimLight.target);

  // Procedural Fabric & Luxury Accessory Textures
  const vestWoolTex = createWindowpaneWoolTextures(maxAniso, 2.4, 2.2);
  const trouserWoolTex = createWindowpaneWoolTextures(maxAniso, 2.1, 3.6);
  const shirtTex = createShirtCottonTextures(maxAniso, 3.6, 3.6);
  const burgundyTieTex = createBurgundySilkTextures(maxAniso);
  const watchDialTex = createWatchDialTexture(maxAniso);

  const vestWoolMat = new THREE.MeshStandardMaterial({
    map: vestWoolTex.colorMap,
    bumpMap: vestWoolTex.bumpMap,
    bumpScale: 0.004,
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.35,
    side: THREE.DoubleSide,
  });

  const trouserWoolMat = new THREE.MeshStandardMaterial({
    map: trouserWoolTex.colorMap,
    bumpMap: trouserWoolTex.bumpMap,
    bumpScale: 0.004,
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });

  const shirtCottonMat = new THREE.MeshStandardMaterial({
    map: shirtTex.colorMap,
    bumpMap: shirtTex.bumpMap,
    bumpScale: 0.0032,
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });

  const tieSilkMat = new THREE.MeshStandardMaterial({
    map: burgundyTieTex.colorMap,
    bumpMap: burgundyTieTex.bumpMap,
    bumpScale: 0.0022,
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });

  // Sleek dark smoked horn waistcoat buttons (authentic tailored look, zero bright brass rings)
  const hornButtonMat = new THREE.MeshStandardMaterial({
    color: 0x13100f,
    roughness: 0.28,
    metalness: 0.16,
  });

  const hornRimMat = new THREE.MeshStandardMaterial({
    color: 0x2a2320,
    roughness: 0.34,
    metalness: 0.2,
  });

  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: 0xc9a648,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });

  const watchStrapMat = new THREE.MeshStandardMaterial({
    color: 0x191310,
    roughness: 0.44,
    metalness: 0.05,
  });

  const watchDialMat = new THREE.MeshStandardMaterial({
    map: watchDialTex,
    color: 0xffffff,
    roughness: 0.18,
    metalness: 0.15,
    envMapIntensity: 0.9,
  });

  const shoeLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x07080a,
    roughness: 0.15,
    metalness: 0.28,
    envMapIntensity: 1.35,
  });

  const blankMannequinMat = new THREE.MeshStandardMaterial({
    color: 0x141519,
    roughness: 0.48,
    metalness: 0.04,
    envMapIntensity: 0.65,
  });

  const opacityMaterials = [
    vestWoolMat,
    trouserWoolMat,
    shirtCottonMat,
    tieSilkMat,
    hornButtonMat,
    hornRimMat,
    goldAccentMat,
    watchStrapMat,
    watchDialMat,
    shoeLeatherMat,
    blankMannequinMat,
  ];

  const disposables: Array<{ dispose: () => void }> = [
    studioDomeGeo,
    studioBackdropMat,
    studioFloorGeo,
    studioFloorMat,
    vestWoolTex.colorMap,
    vestWoolTex.bumpMap,
    trouserWoolTex.colorMap,
    trouserWoolTex.bumpMap,
    shirtTex.colorMap,
    shirtTex.bumpMap,
    burgundyTieTex.colorMap,
    burgundyTieTex.bumpMap,
    watchDialTex,
    ...opacityMaterials,
  ];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  // Root Figure Group (lower body anchored steadily at y=0 facing front)
  const figureGroup = new THREE.Group();
  scene.add(figureGroup);

  const upperBodyGroup = new THREE.Group();
  upperBodyGroup.position.set(0, 0.94, 0);
  figureGroup.add(upperBodyGroup);

  // 1. White Formal Shirt Torso & Structured Spread Collar
  const shirtTorsoProfile = [
    new THREE.Vector2(0.0, -0.015),
    new THREE.Vector2(0.118, -0.012),
    new THREE.Vector2(0.135, 0.06),
    new THREE.Vector2(0.154, 0.18),
    new THREE.Vector2(0.172, 0.31),
    new THREE.Vector2(0.17, 0.405),
    new THREE.Vector2(0.138, 0.468),
    new THREE.Vector2(0.062, 0.515),
    new THREE.Vector2(0.0, 0.515),
  ];
  const shirtTorsoGeo = trackGeo(new THREE.LatheGeometry(shirtTorsoProfile, 48));
  shirtTorsoGeo.computeVertexNormals();
  const shirtTorsoMesh = new THREE.Mesh(shirtTorsoGeo, shirtCottonMat);
  shirtTorsoMesh.scale.set(1.0, 1.0, 0.6);
  upperBodyGroup.add(shirtTorsoMesh);

  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.063, 0.058, 32, 1, true));
  const collarMesh = new THREE.Mesh(collarGeo, shirtCottonMat);
  collarMesh.position.set(0, 0.526, 0.004);
  upperBodyGroup.add(collarMesh);

  const makeCollarWing = (side: -1 | 1): THREE.Mesh => {
    const s = new THREE.Shape();
    s.moveTo(0.015 * side, 0.546);
    s.lineTo(0.068 * side, 0.526);
    s.lineTo(0.058 * side, 0.484);
    s.lineTo(0.016 * side, 0.506);
    s.closePath();
    const g = trackGeo(
      new THREE.ExtrudeGeometry(s, {
        depth: 0.0062,
        bevelEnabled: true,
        bevelThickness: 0.0016,
        bevelSize: 0.0016,
        bevelSegments: 2,
      }),
    );
    const wing = new THREE.Mesh(g, shirtCottonMat);
    wing.position.set(0, 0, 0.059);
    wing.rotation.y = side * -0.44;
    return wing;
  };
  upperBodyGroup.add(makeCollarWing(-1));
  upperBodyGroup.add(makeCollarWing(1));

  // 2. Sculpted Deep Burgundy Silk Necktie (knot + articulated blade tucked cleanly inside waistcoat V)
  const tiePivot = new THREE.Group();
  tiePivot.position.set(0, 0.506, 0.084);
  upperBodyGroup.add(tiePivot);

  const tieKnotGroup = new THREE.Group();
  tiePivot.add(tieKnotGroup);

  const knotShape = new THREE.Shape();
  knotShape.moveTo(-0.019, 0.018);
  knotShape.lineTo(0.019, 0.018);
  knotShape.lineTo(0.0115, -0.02);
  knotShape.lineTo(-0.0115, -0.02);
  knotShape.closePath();
  const knotGeo = trackGeo(
    new THREE.ExtrudeGeometry(knotShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.0028,
      bevelSegments: 2,
    }),
  );
  const tieKnotMesh = new THREE.Mesh(knotGeo, tieSilkMat);
  tieKnotMesh.position.set(0, 0, 0.002);
  tieKnotGroup.add(tieKnotMesh);

  const tieBladePivot = new THREE.Group();
  tieBladePivot.position.set(0, -0.014, 0.011);
  tiePivot.add(tieBladePivot);

  const tieBladeShape = new THREE.Shape();
  tieBladeShape.moveTo(-0.0102, 0);
  tieBladeShape.lineTo(0.0102, 0);
  tieBladeShape.lineTo(0.0245, -0.228);
  tieBladeShape.lineTo(0, -0.27);
  tieBladeShape.lineTo(-0.0245, -0.228);
  tieBladeShape.closePath();
  const tieBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(tieBladeShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.0026,
      bevelSize: 0.0018,
      bevelSegments: 2,
    }),
  );
  const tieBladeMesh = new THREE.Mesh(tieBladeGeo, tieSilkMat);
  tieBladeMesh.rotation.x = -0.025;
  tieBladePivot.add(tieBladeMesh);

  // 3. Conforming Dark Charcoal-Brown Windowpane Check Waistcoat (zero pocket square, dark horn buttons)
  const buildVestHalf = (side: -1 | 1): THREE.Group => {
    const panelGroup = new THREE.Group();
    upperBodyGroup.add(panelGroup);

    const shellGeo = trackGeo(buildWaistcoatHalfGeometry(side));
    panelGroup.add(new THREE.Mesh(shellGeo, vestWoolMat));

    const lapelGeo = trackGeo(buildWaistcoatLapelGeometry(side));
    panelGroup.add(new THREE.Mesh(lapelGeo, vestWoolMat));

    return panelGroup;
  };

  const rightVestPanel = buildVestHalf(-1);
  const leftVestPanel = buildVestHalf(1);

  const buttonHeights = [0.236, 0.168, 0.1, 0.032];
  const btnGeo = trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.0065, 22));
  const btnRimGeo = trackGeo(new THREE.TorusGeometry(0.009, 0.0012, 8, 22));
  const vestButtons: Array<{ group: THREE.Group; baseZ: number }> = buttonHeights.map((by) => {
    const { rz } = sampleTorsoRadii(by);
    const chestBump = by > 0.14 ? Math.sin(((by - 0.14) / 0.28) * Math.PI) * 0.004 : 0;
    const surfaceZ = rz + 0.0085 + chestBump + 0.007;

    const g = new THREE.Group();
    const m = new THREE.Mesh(btnGeo, hornButtonMat);
    m.rotation.x = Math.PI / 2;
    g.add(m);

    const rim = new THREE.Mesh(btnRimGeo, hornRimMat);
    rim.position.set(0, 0, 0.002);
    g.add(rim);

    g.position.set(0.002, by, surfaceZ);
    rightVestPanel.add(g);
    return { group: g, baseZ: surfaceZ };
  });

  // 4. Sculpted Smooth Featureless Matte-Black Male Head & Neck
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.534, 0);
  upperBodyGroup.add(headPivot);

  const neckMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.05, 0.059, 0.135, 32)),
    blankMannequinMat,
  );
  neckMesh.position.set(0, 0.025, 0.002);
  headPivot.add(neckMesh);

  const headProfile = [
    new THREE.Vector2(0.0, 0.002),
    new THREE.Vector2(0.024, 0.006),
    new THREE.Vector2(0.044, 0.016),
    new THREE.Vector2(0.06, 0.032),
    new THREE.Vector2(0.071, 0.054),
    new THREE.Vector2(0.079, 0.079),
    new THREE.Vector2(0.083, 0.106),
    new THREE.Vector2(0.085, 0.132),
    new THREE.Vector2(0.085, 0.156),
    new THREE.Vector2(0.082, 0.178),
    new THREE.Vector2(0.076, 0.197),
    new THREE.Vector2(0.066, 0.214),
    new THREE.Vector2(0.053, 0.227),
    new THREE.Vector2(0.037, 0.236),
    new THREE.Vector2(0.019, 0.241),
    new THREE.Vector2(0.0, 0.243),
  ];
  const headGeo = trackGeo(new THREE.LatheGeometry(headProfile, 56));
  headGeo.computeVertexNormals();
  const headMesh = new THREE.Mesh(headGeo, blankMannequinMat);
  headMesh.position.set(0, 0.055, 0.006);
  headMesh.scale.set(0.95, 0.99, 1.05);
  headMesh.rotation.x = 0.015;
  headPivot.add(headMesh);

  // 5. Tailored White Poplin Arms, Wristwatch & Articulated 5-Finger Hands
  interface FingerRig {
    basePivot: THREE.Group;
    midPivot: THREE.Group;
    tipPivot: THREE.Group;
    baseRestCurl: number;
    midRestCurl: number;
    tipRestCurl: number;
  }

  interface ArmRig {
    side: -1 | 1;
    shoulderPivot: THREE.Group;
    elbowPivot: THREE.Group;
    wristPivot: THREE.Group;
    shoulderWorldOffset: THREE.Vector3;
    thumbPivot: THREE.Group;
    thumbDistPivot: THREE.Group;
    fingers: FingerRig[];
  }

  const upperArmLen = 0.284;
  const forearmLen = 0.252;

  const buildShirtArm = (side: -1 | 1): ArmRig => {
    const shoulderOffset = new THREE.Vector3(side * 0.148, 0.428, -0.002);
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.copy(shoulderOffset);
    upperBodyGroup.add(shoulderPivot);

    // Subtle shoulder gusset tucked inside waistcoat armhole so 30-degree turn shows zero gap and zero bulb
    const shoulderCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.044, 22, 16)),
      shirtCottonMat,
    );
    shoulderCap.scale.set(1.0, 0.78, 0.92);
    shoulderCap.position.set(-side * 0.008, -0.012, 0);
    shoulderPivot.add(shoulderCap);

    const upperSleeveProfile: THREE.Vector2[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      if (t < 0.22) {
        const ct = t / 0.22;
        upperSleeveProfile.push(
          new THREE.Vector2(Math.sin(ct * Math.PI * 0.5) * 0.047, lerp(0.022, 0.0, ct)),
        );
      } else {
        const st = (t - 0.22) / 0.78;
        const baseR = lerp(0.047, 0.041, st);
        const fold = st > 0.35 && st < 0.88 ? Math.sin((st - 0.35) * Math.PI * 3.5) * 0.0007 : 0;
        upperSleeveProfile.push(new THREE.Vector2(baseR + fold, -st * (upperArmLen + 0.006)));
      }
    }
    // Reverse profile so y goes bottom -> top and LatheGeometry triangles face strictly outward
    upperSleeveProfile.reverse();
    const upperSleeveGeo = trackGeo(new THREE.LatheGeometry(upperSleeveProfile, 32));
    upperSleeveGeo.computeVertexNormals();
    const upperSleeve = new THREE.Mesh(upperSleeveGeo, shirtCottonMat);
    upperSleeve.scale.set(0.95, 1.0, 0.96);
    shoulderPivot.add(upperSleeve);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -upperArmLen, 0);
    shoulderPivot.add(elbowPivot);

    // Flush internal elbow joint tucked strictly within sleeve radius (no protruding ball highlight)
    const elbowSphere = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0402, 24, 18)),
      shirtCottonMat,
    );
    elbowSphere.scale.set(0.94, 0.96, 0.95);
    elbowPivot.add(elbowSphere);

    const foreSleeveProfile: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const baseR = lerp(0.041, 0.0342, t);
      const crease = t > 0.15 && t < 0.88 ? Math.sin(t * Math.PI * 3.5) * 0.0007 : 0;
      const blouse = t > 0.84 ? 0.0016 * Math.sin(((t - 0.84) / 0.16) * Math.PI) : 0;
      foreSleeveProfile.push(
        new THREE.Vector2(baseR + crease + blouse, lerp(0.008, -(forearmLen - 0.012), t)),
      );
    }
    // Reverse profile so y goes bottom -> top and LatheGeometry triangles face strictly outward
    foreSleeveProfile.reverse();
    const foreSleeveGeo = trackGeo(new THREE.LatheGeometry(foreSleeveProfile, 32));
    foreSleeveGeo.computeVertexNormals();
    const foreSleeve = new THREE.Mesh(foreSleeveGeo, shirtCottonMat);
    foreSleeve.scale.set(0.95, 1.0, 0.96);
    elbowPivot.add(foreSleeve);

    const cuff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0355, 0.0338, 0.046, 28)),
      shirtCottonMat,
    );
    cuff.scale.set(0.86, 1.0, 1.08);
    cuff.position.set(0, -forearmLen + 0.012, 0);
    elbowPivot.add(cuff);

    // Inner cuff plug & wrist core recessed inside cuff so bent wrists never show a protruding dark sphere
    const cuffCore = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.021, 0.0195, 0.036, 20)),
      blankMannequinMat,
    );
    cuffCore.scale.set(0.7, 1.0, 0.96);
    cuffCore.position.set(0, -forearmLen + 0.006, 0);
    elbowPivot.add(cuffCore);

    const cufflinkRim = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0046, 0.0046, 0.0055, 16)),
      goldAccentMat,
    );
    cufflinkRim.rotation.z = Math.PI / 2;
    cufflinkRim.position.set(side * 0.0305, -forearmLen + 0.012, -0.011);
    elbowPivot.add(cufflinkRim);

    const cufflinkCore = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.003, 0.003, 0.0065, 14)),
      hornButtonMat,
    );
    cufflinkCore.rotation.z = Math.PI / 2;
    cufflinkCore.position.set(side * 0.031, -forearmLen + 0.012, -0.011);
    elbowPivot.add(cufflinkCore);

    if (side === 1) {
      const watchGroup = new THREE.Group();
      watchGroup.position.set(0, -forearmLen - 0.013, 0);

      const strap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0265, 0.0255, 0.016, 24)),
        watchStrapMat,
      );
      strap.scale.set(0.76, 1.0, 1.1);
      watchGroup.add(strap);

      const watchCase = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0155, 0.0155, 0.0075, 24)),
        goldAccentMat,
      );
      watchCase.rotation.z = Math.PI / 2;
      watchCase.position.set(0.021, 0, 0.004);
      watchGroup.add(watchCase);

      const watchDial = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0128, 0.0128, 0.0085, 24)),
        watchDialMat,
      );
      watchDial.rotation.z = Math.PI / 2;
      watchDial.position.set(0.022, 0, 0.004);
      watchGroup.add(watchDial);

      elbowPivot.add(watchGroup);
    }

    const wristPivot = new THREE.Group();
    wristPivot.position.set(0, -forearmLen - 0.016, 0);
    elbowPivot.add(wristPivot);

    const wristJointBall = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0185, 18, 14)),
      blankMannequinMat,
    );
    wristJointBall.scale.set(0.66, 0.95, 0.96);
    wristJointBall.position.set(0, 0.004, 0);
    wristPivot.add(wristJointBall);

    const wristMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.02, 0.0185, 0.028, 20)),
      blankMannequinMat,
    );
    wristMesh.scale.set(0.64, 1.0, 1.0);
    wristMesh.position.set(0, -0.008, 0);
    wristPivot.add(wristMesh);

    const handGroup = new THREE.Group();
    wristPivot.add(handGroup);

    const palmShape = new THREE.Shape();
    palmShape.moveTo(-0.019, 0.0);
    palmShape.lineTo(0.021, 0.0);
    palmShape.lineTo(0.026, -0.068);
    palmShape.lineTo(0.018, -0.078);
    palmShape.lineTo(-0.02, -0.076);
    palmShape.lineTo(-0.024, -0.064);
    palmShape.closePath();

    const palmGeo = trackGeo(
      new THREE.ExtrudeGeometry(palmShape, {
        depth: 0.0095,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.0038,
        bevelSegments: 2,
      }),
    );
    palmGeo.rotateY(Math.PI / 2);
    const palmMesh = new THREE.Mesh(palmGeo, blankMannequinMat);
    palmMesh.position.set(-0.0048, -0.008, 0.0);
    handGroup.add(palmMesh);

    const fingerSpecs = [
      { z: 0.02, l1: 0.03, l2: 0.02, l3: 0.015, r: 0.0054, c1: 0.16, c2: 0.21, c3: 0.17 },
      { z: 0.007, l1: 0.034, l2: 0.023, l3: 0.016, r: 0.0056, c1: 0.2, c2: 0.25, c3: 0.19 },
      { z: -0.007, l1: 0.031, l2: 0.021, l3: 0.015, r: 0.0052, c1: 0.23, c2: 0.28, c3: 0.21 },
      { z: -0.02, l1: 0.024, l2: 0.017, l3: 0.012, r: 0.0046, c1: 0.27, c2: 0.31, c3: 0.24 },
    ];

    const fingers: FingerRig[] = fingerSpecs.map((spec) => {
      const basePivot = new THREE.Group();
      basePivot.position.set(0, -0.08, spec.z);
      handGroup.add(basePivot);

      const s1 = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(spec.r, spec.l1, 5, 10)),
        blankMannequinMat,
      );
      s1.position.set(0, -spec.l1 * 0.5, 0);
      basePivot.add(s1);

      const midPivot = new THREE.Group();
      midPivot.position.set(0, -spec.l1 - 0.002, 0);
      basePivot.add(midPivot);

      const s2 = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(spec.r * 0.9, spec.l2, 5, 10)),
        blankMannequinMat,
      );
      s2.position.set(0, -spec.l2 * 0.5, 0);
      midPivot.add(s2);

      const tipPivot = new THREE.Group();
      tipPivot.position.set(0, -spec.l2 - 0.002, 0);
      midPivot.add(tipPivot);

      const s3 = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(spec.r * 0.78, spec.l3, 5, 10)),
        blankMannequinMat,
      );
      s3.position.set(0, -spec.l3 * 0.5, 0);
      tipPivot.add(s3);

      return {
        basePivot,
        midPivot,
        tipPivot,
        baseRestCurl: spec.c1,
        midRestCurl: spec.c2,
        tipRestCurl: spec.c3,
      };
    });

    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-side * 0.004, -0.03, 0.026);
    thumbPivot.rotation.set(0.42, side * 0.32, -side * 0.24);
    handGroup.add(thumbPivot);

    const thumbProx = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.006, 0.022, 5, 10)),
      blankMannequinMat,
    );
    thumbProx.position.set(0, -0.013, 0);
    thumbPivot.add(thumbProx);

    const thumbDistPivot = new THREE.Group();
    thumbDistPivot.position.set(0, -0.025, 0);
    thumbPivot.add(thumbDistPivot);

    const thumbDist = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0052, 0.018, 5, 10)),
      blankMannequinMat,
    );
    thumbDist.position.set(0, -0.01, 0);
    thumbDistPivot.add(thumbDist);

    return {
      side,
      shoulderPivot,
      elbowPivot,
      wristPivot,
      shoulderWorldOffset: shoulderOffset,
      thumbPivot,
      thumbDistPivot,
      fingers,
    };
  };

  const leftArm = buildShirtArm(-1); // wearer's right arm (screen-left)
  const rightArm = buildShirtArm(1); // wearer's left arm (screen-right, wristwatch)

  // 6. Tailored Slim Windowpane Check Trousers & Sleek Polished Black Oxford Shoes
  const pelvisProfile = [
    new THREE.Vector2(0.0, 0.004),
    new THREE.Vector2(0.092, 0.008),
    new THREE.Vector2(0.136, 0.028),
    new THREE.Vector2(0.144, 0.062),
    new THREE.Vector2(0.144, 0.098),
    new THREE.Vector2(0.14, 0.126),
    new THREE.Vector2(0.0, 0.128),
  ];
  const pelvisGeo = trackGeo(new THREE.LatheGeometry(pelvisProfile, 44));
  pelvisGeo.computeVertexNormals();
  const pelvisMesh = new THREE.Mesh(pelvisGeo, trouserWoolMat);
  pelvisMesh.position.set(0, 0.85, -0.004);
  pelvisMesh.scale.set(1.0, 1.0, 0.52);
  figureGroup.add(pelvisMesh);

  const buildLeg = (side: -1 | 1): THREE.Group => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.066, 0.85, 0);
    figureGroup.add(hipPivot);

    const legProfile = [
      new THREE.Vector2(0.0, -0.772),
      new THREE.Vector2(0.052, -0.768),
      new THREE.Vector2(0.058, -0.58),
      new THREE.Vector2(0.066, -0.42),
      new THREE.Vector2(0.077, -0.24),
      new THREE.Vector2(0.087, -0.04),
      new THREE.Vector2(0.084, 0.03),
      new THREE.Vector2(0.0, 0.04),
    ];
    const legGeo = trackGeo(new THREE.LatheGeometry(legProfile, 42));
    legGeo.computeVertexNormals();
    const legMesh = new THREE.Mesh(legGeo, trouserWoolMat);
    legMesh.scale.set(0.95, 1.0, 0.88);
    hipPivot.add(legMesh);

    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.85, 0);

    const quarter = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.09, 22)),
      shoeLeatherMat,
    );
    quarter.position.set(0, 0.058, -0.008);
    quarter.scale.set(0.9, 1.0, 1.12);
    shoeGroup.add(quarter);

    const vamp = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.035, 0.155, 10, 20)),
      shoeLeatherMat,
    );
    vamp.rotation.x = Math.PI / 2;
    vamp.scale.set(1.0, 1.0, 0.62);
    vamp.position.set(0, 0.023, 0.05);
    shoeGroup.add(vamp);

    const heel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.068, 0.021, 0.074)),
      shoeLeatherMat,
    );
    heel.position.set(0, 0.0105, -0.026);
    shoeGroup.add(heel);

    hipPivot.add(shoeGroup);
    return hipPivot;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Pre-allocated analytical 2-bone elbow-outward IK + World-Space Hand Orientation
  const downAxis = new THREE.Vector3(0, -1, 0);
  const tmpU = new THREE.Vector3();
  const tmpPole = new THREE.Vector3();
  const tmpElbow = new THREE.Vector3();
  const tmpUpperDir = new THREE.Vector3();
  const tmpForeDir = new THREE.Vector3();
  const tmpInvQuat = new THREE.Quaternion();
  const tmpParentQuat = new THREE.Quaternion();
  const tmpTargetWorldQuat = new THREE.Quaternion();
  const tmpMat4 = new THREE.Matrix4();
  const tmpBasisX = new THREE.Vector3();
  const tmpBasisY = new THREE.Vector3();
  const tmpBasisZ = new THREE.Vector3();

  function solveArmIK(
    arm: ArmRig,
    targetInUpperBody: THREE.Vector3,
    fingerDirInUpperBody: THREE.Vector3,
    palmInwardInUpperBody: THREE.Vector3,
    poleOutX: number,
    poleForwardZ: number,
  ) {
    const S = arm.shoulderWorldOffset;
    tmpU.copy(targetInUpperBody).sub(S);
    const maxReach = upperArmLen + forearmLen - 0.012;
    const minReach = Math.abs(upperArmLen - forearmLen) + 0.025;
    const d = Math.max(minReach, Math.min(maxReach, tmpU.length()));
    tmpU.normalize();

    const cosA = Math.max(
      -1,
      Math.min(
        1,
        (upperArmLen * upperArmLen + d * d - forearmLen * forearmLen) / (2 * upperArmLen * d),
      ),
    );
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    tmpPole.set(arm.side * poleOutX, -0.78, poleForwardZ).normalize();
    tmpPole.addScaledVector(tmpU, -tmpPole.dot(tmpU));
    if (tmpPole.lengthSq() < 1e-5) tmpPole.set(arm.side, 0, 0.25).normalize();
    tmpPole.normalize();

    tmpElbow
      .copy(S)
      .addScaledVector(tmpU, upperArmLen * cosA)
      .addScaledVector(tmpPole, upperArmLen * sinA);

    tmpUpperDir.copy(tmpElbow).sub(S).normalize();
    arm.shoulderPivot.quaternion.setFromUnitVectors(downAxis, tmpUpperDir);

    tmpForeDir.copy(targetInUpperBody).sub(tmpElbow).normalize();
    tmpInvQuat.copy(arm.shoulderPivot.quaternion).invert();
    tmpForeDir.applyQuaternion(tmpInvQuat).normalize();
    arm.elbowPivot.quaternion.setFromUnitVectors(downAxis, tmpForeDir);

    // Exact upperBody-space orientation for wristPivot:
    // hand local -Y = fingerDirInUpperBody -> local +Y = -fingerDirInUpperBody.
    // For side=-1 (wearer's right hand), local +X faces palmInward.
    // For side=+1 (wearer's left hand), local -X faces palmInward -> local +X faces -palmInward.
    tmpBasisY.copy(fingerDirInUpperBody).negate().normalize();
    tmpBasisX.copy(palmInwardInUpperBody).multiplyScalar(arm.side === -1 ? 1 : -1).normalize();
    tmpBasisZ.crossVectors(tmpBasisX, tmpBasisY);
    if (tmpBasisZ.lengthSq() < 1e-5) {
      tmpBasisZ.set(0, 0, 1);
    } else {
      tmpBasisZ.normalize();
    }
    tmpBasisX.crossVectors(tmpBasisY, tmpBasisZ).normalize();
    tmpMat4.makeBasis(tmpBasisX, tmpBasisY, tmpBasisZ);
    tmpTargetWorldQuat.setFromRotationMatrix(tmpMat4);

    tmpParentQuat.copy(arm.shoulderPivot.quaternion).multiply(arm.elbowPivot.quaternion);
    arm.wristPivot.quaternion.copy(tmpParentQuat.invert()).multiply(tmpTargetWorldQuat);
  }

  function setFingerPose(arm: ArmRig, pinchWeight: number, smoothFlatWeight: number) {
    const s = arm.side;
    arm.fingers.forEach((f, idx) => {
      const pinchExtra = idx === 0 ? 0.5 : idx === 1 ? 0.58 : idx === 2 ? 0.72 : 0.8;
      const flatExtra = idx === 0 ? 0.06 : idx === 1 ? 0.08 : idx === 2 ? 0.12 : 0.16;
      const curl = pinchWeight * pinchExtra + smoothFlatWeight * flatExtra;

      f.basePivot.rotation.z = -s * (f.baseRestCurl * (1 - smoothFlatWeight * 0.55) + curl * 0.7);
      f.midPivot.rotation.z = -s * (f.midRestCurl * (1 - smoothFlatWeight * 0.55) + curl * 0.9);
      f.tipPivot.rotation.z = -s * (f.tipRestCurl * (1 - smoothFlatWeight * 0.55) + curl * 0.8);
    });

    const thumbCurl = pinchWeight * 0.36 + smoothFlatWeight * 0.15;
    arm.thumbPivot.rotation.z = -s * (0.24 + thumbCurl);
    arm.thumbPivot.rotation.x = 0.42 + pinchWeight * 0.18;
    arm.thumbDistPivot.rotation.z = -s * (0.18 + thumbCurl * 0.68);
  }

  function updateCameraFraming(pullback: number) {
    const p = smootherstep(pullback);
    const aspect = camera.aspect || 1;
    const isNarrow = aspect < 0.78;
    const nearZ = aspect < 0.56 ? 2.65 : isNarrow ? 2.4 : 2.15;
    const farZ = aspect < 0.56 ? 5.05 : isNarrow ? 4.65 : 4.28;
    const lookY = lerp(1.31, 0.93, p);
    const camZ = lerp(nearZ, farZ, p);
    camera.position.set(0, lookY, camZ);
    camera.lookAt(0, lookY, 0);
  }

  const leftTarget = new THREE.Vector3();
  const rightTarget = new THREE.Vector3();
  const leftFingerDir = new THREE.Vector3();
  const rightFingerDir = new THREE.Vector3();
  const leftPalmIn = new THREE.Vector3();
  const rightPalmIn = new THREE.Vector3();
  const silTintColor = new THREE.Color();

  function applyFrameState(state: StageFigureFrameState) {
    const {
      phase,
      progress,
      whiteStudioWeight,
      outfitLightReveal,
      figureOpacity,
      torsoTurnRad,
      cameraPullback,
      goldRimWeight,
    } = state;

    updateCameraFraming(cameraPullback);

    const w = clamp01(whiteStudioWeight);
    const o = clamp01(outfitLightReveal);
    const g = clamp01(goldRimWeight);

    // Update 3D Studio Cyclorama & Floor Uniforms
    studioBackdropUniforms.uWhiteStudio.value = w;
    studioBackdropUniforms.uGoldRim.value = g;
    studioFloorUniforms.uWhiteStudio.value = w;
    studioFloorUniforms.uFigureOpacity.value = clamp01(figureOpacity);
    studioFloorUniforms.uGoldRim.value = g;

    // Scene 2 Silhouette Reveal: keep garments deep silhouette charcoal first, then illuminate cleanly
    const tintReveal = smootherstep((o - 0.14) / 0.86);
    silTintColor.setRGB(
      lerp(0.04, 1.0, tintReveal),
      lerp(0.04, 1.0, tintReveal),
      lerp(0.045, 1.0, tintReveal),
    );
    vestWoolMat.color.copy(silTintColor);
    trouserWoolMat.color.copy(silTintColor);
    shirtCottonMat.color.copy(silTintColor);
    tieSilkMat.color.copy(silTintColor);
    goldAccentMat.color.setHex(0xc9a648).lerp(new THREE.Color(0x111113), 1 - tintReveal);

    const frontLightMix = o;
    hemiLight.intensity = lerp(0.02, lerp(0.38, 0.9, w), frontLightMix);
    keyLight.intensity = lerp(0.0, lerp(1.48, 1.24, w), frontLightMix);
    fillLight.intensity = lerp(0.0, lerp(0.62, 0.98, w), frontLightMix);
    goldRimLight.intensity = lerp(0.18, lerp(3.15 * (0.45 + 0.55 * g), 0.72, w), o);
    ivoryRimLight.intensity = lerp(0.24, lerp(2.55, 0.65, w), o);
    crownRimLight.intensity = lerp(0.28, lerp(2.45, 0.62, w), o);
    scene.environmentIntensity = lerp(0.02, lerp(0.28, 0.48, w), frontLightMix);

    const op = clamp01(figureOpacity);
    figureGroup.visible = op > 0.002;

    // Lower body stays strictly locked facing the camera (never rotates 30/90/180!)
    figureGroup.rotation.y = 0;
    leftLeg.rotation.set(0, 0.042, -0.015);
    rightLeg.rotation.set(0, -0.042, 0.015);

    let headRotX = 0;
    let headRotY = 0;

    let placketParting = 0;
    let vestButtonPulse = 0;
    let tieKnotShiftX = 0;
    let tieKnotLiftY = 0;
    let tieBladeSwayZ = 0;
    let tieBladePressX = 0;

    // Arm pose weights
    let btnWeight = 0;
    let knotHoldWeight = 0;
    let smoothDownWeight = 0;
    let smoothSlideProg = 0;

    const turnRatio = clamp01(Math.abs(torsoTurnRad) / (Math.PI / 6));
    headRotY = -torsoTurnRad * 0.16;

    if (phase === 'figureAnimation') {
      const p = clamp01(progress);

      // SCENE 4A (0.00 .. 0.36): Calmly raise hands, fasten front waistcoat button at waist
      const raiseIn = smootherstep(p / 0.13);
      const leaveBtn = smootherstep((p - 0.28) / 0.1);
      btnWeight = Math.max(0, raiseIn * (1 - leaveBtn));

      const fastenCycle = clamp01((p - 0.1) / 0.18);
      vestButtonPulse = Math.sin(fastenCycle * Math.PI * 2) * Math.sin(fastenCycle * Math.PI);
      const fastenedDone = smootherstep((p - 0.13) / 0.15);
      placketParting = 0.004 * (1 - fastenedDone);

      // SCENE 4B (0.32 .. 0.88): Hands rise cleanly to burgundy necktie knot -> straighten -> tighten -> smooth down
      const toTieIn = smootherstep((p - 0.31) / 0.11);
      const holdOut = smootherstep((p - 0.63) / 0.1);
      knotHoldWeight = Math.max(0, toTieIn * (1 - holdOut));

      const nudgeT = clamp01((p - 0.43) / 0.11);
      const knotMicroNudge = Math.sin(nudgeT * Math.PI * 2) * Math.sin(nudgeT * Math.PI);
      tieKnotShiftX = knotMicroNudge * 0.004;

      const tightenT = clamp01((p - 0.53) / 0.1);
      const knotTightenUp = Math.sin(tightenT * Math.PI);
      tieKnotLiftY = knotTightenUp * 0.006;

      // Smooth front blade downward (wearer's right hand glides lightly down tie blade)
      const smoothIn = smootherstep((p - 0.63) / 0.09);
      const smoothOut = smootherstep((p - 0.84) / 0.14);
      smoothDownWeight = Math.max(0, smoothIn * (1 - smoothOut));
      smoothSlideProg = smootherstep((p - 0.66) / 0.17);

      tieBladeSwayZ = knotMicroNudge * 0.02;
      tieBladePressX = Math.sin(smoothSlideProg * Math.PI) * smoothDownWeight * -0.022;

      headRotX =
        btnWeight * 0.042 + knotHoldWeight * 0.048 + smoothDownWeight * 0.035 + turnRatio * 0.01;
    } else if (phase === 'screen2') {
      const breath = Math.sin(progress * 1.35);
      upperBodyGroup.scale.set(1 + breath * 0.0035, 1 + breath * 0.0025, 1 + breath * 0.004);
      headRotX = breath * 0.006;
      headRotY = Math.sin(progress * 0.22) * 0.012;
    }

    if (phase !== 'screen2') {
      upperBodyGroup.scale.set(1, 1, 1);
    }

    upperBodyGroup.rotation.set(0, torsoTurnRad, 0);
    headPivot.rotation.set(headRotX, headRotY, 0);

    rightVestPanel.position.set(-placketParting, 0, 0);
    leftVestPanel.position.set(placketParting, 0, 0);
    if (vestButtons[2]) {
      vestButtons[2].group.rotation.y = vestButtonPulse * 0.2;
      vestButtons[2].group.position.z = vestButtons[2].baseZ + btnWeight * 0.0025;
    }

    tieKnotGroup.position.set(tieKnotShiftX, tieKnotLiftY, 0);
    tieBladePivot.position.set(tieKnotShiftX * 0.6, -0.014 + tieKnotLiftY * 0.7, 0.011);
    tieBladePivot.rotation.set(tieBladePressX, 0, tieBladeSwayZ);

    // 1. Relaxed Standing Arm Targets (gentle slight outward poise)
    const turnLag = -torsoTurnRad * 0.04;
    const restLX = -0.222;
    const restLY = -0.088 + turnRatio * 0.004;
    const restLZ = 0.026 + turnLag;

    const restRX = 0.222;
    const restRY = -0.088 + turnRatio * 0.004;
    const restRZ = 0.026 - turnLag;

    // 2. Waistcoat Button #3 Fastening Targets (wrists outside waist, fingertips framing button cleanly)
    const btnLX = -0.096 - vestButtonPulse * 0.004;
    const btnLY = 0.114 + vestButtonPulse * 0.004;
    const btnLZ = 0.164;

    const btnRX = 0.096 + vestButtonPulse * 0.004;
    const btnRY = 0.112 - vestButtonPulse * 0.004;
    const btnRZ = 0.167;

    // 3. Necktie Knot Hold, Straighten & Tighten Targets (wrists below/outside collar, fingers angled cleanly to knot sides)
    const tieLX = -0.088 + tieKnotShiftX;
    const tieLY = 0.398 + tieKnotLiftY;
    const tieLZ = 0.158;

    const tieRX = 0.088 + tieKnotShiftX;
    const tieRY = 0.395 + tieKnotLiftY;
    const tieRZ = 0.162;

    // 4. Smoothing Down Front of Burgundy Necktie (wearer's right hand glides smoothly down tie blade with natural wrist angle;
    //    wearer's left hand returns calmly to side poise)
    const smLX = -0.056;
    const smLY = lerp(0.455, 0.305, smoothSlideProg);
    const smLZ = 0.162;

    const smRX = lerp(0.115, 0.22, smoothSlideProg);
    const smRY = lerp(0.24, -0.082, smoothSlideProg);
    const smRZ = lerp(0.12, 0.03, smoothSlideProg);

    // Blend Left Arm (Wearer's Right Hand)
    const sumL = Math.max(1e-4, btnWeight + knotHoldWeight + smoothDownWeight);
    const restWL = Math.max(0, 1 - sumL);
    const normL = restWL + sumL;
    leftTarget.set(
      (restLX * restWL + btnLX * btnWeight + tieLX * knotHoldWeight + smLX * smoothDownWeight) / normL,
      (restLY * restWL + btnLY * btnWeight + tieLY * knotHoldWeight + smLY * smoothDownWeight) / normL,
      (restLZ * restWL + btnLZ * btnWeight + tieLZ * knotHoldWeight + smLZ * smoothDownWeight) / normL,
    );

    // Blend Right Arm (Wearer's Left Hand with Wristwatch)
    const sumR = Math.max(1e-4, btnWeight + knotHoldWeight + smoothDownWeight);
    const restWR = Math.max(0, 1 - sumR);
    const normR = restWR + sumR;
    rightTarget.set(
      (restRX * restWR + btnRX * btnWeight + tieRX * knotHoldWeight + smRX * smoothDownWeight) / normR,
      (restRY * restWR + btnRY * btnWeight + tieRY * knotHoldWeight + smRY * smoothDownWeight) / normR,
      (restRZ * restWR + btnRZ * btnWeight + tieRZ * knotHoldWeight + smRZ * smoothDownWeight) / normR,
    );

    // Compute exact world/upperBody finger pointing & palm-inward vectors per pose (ZERO neck/chest clipping!)
    const fRestX = 0.05;
    const fRestY = -0.99;
    const fRestZ = 0.12;

    const fBtnLX = 0.94;
    const fBtnLY = -0.08;
    const fBtnLZ = -0.26;

    const fTieLX = 0.54;
    const fTieLY = 0.8;
    const fTieLZ = -0.26;

    const fSmLX = 0.72;
    const fSmLY = -0.66;
    const fSmLZ = -0.2;

    leftFingerDir
      .set(
        (fRestX * restWL + fBtnLX * btnWeight + fTieLX * knotHoldWeight + fSmLX * smoothDownWeight) / normL,
        (fRestY * restWL + fBtnLY * btnWeight + fTieLY * knotHoldWeight + fSmLY * smoothDownWeight) / normL,
        (fRestZ * restWL + fBtnLZ * btnWeight + fTieLZ * knotHoldWeight + fSmLZ * smoothDownWeight) / normL,
      )
      .normalize();

    const pInRestLX = 0.96;
    const pInRestLY = 0.0;
    const pInRestLZ = 0.25;

    const pInBtnLX = 0.22;
    const pInBtnLY = -0.15;
    const pInBtnLZ = -0.96;

    const pInTieLX = 0.72;
    const pInTieLY = -0.32;
    const pInTieLZ = -0.62;

    const pInSmLX = 0.2;
    const pInSmLY = -0.18;
    const pInSmLZ = -0.96;

    leftPalmIn
      .set(
        (pInRestLX * restWL + pInBtnLX * btnWeight + pInTieLX * knotHoldWeight + pInSmLX * smoothDownWeight) /
          normL,
        (pInRestLY * restWL + pInBtnLY * btnWeight + pInTieLY * knotHoldWeight + pInSmLY * smoothDownWeight) /
          normL,
        (pInRestLZ * restWL + pInBtnLZ * btnWeight + pInTieLZ * knotHoldWeight + pInSmLZ * smoothDownWeight) /
          normL,
      )
      .normalize();

    const fSmRX = lerp(-0.35, -0.05, smoothSlideProg);
    const fSmRY = lerp(-0.88, -0.99, smoothSlideProg);
    const fSmRZ = lerp(0.18, 0.12, smoothSlideProg);

    rightFingerDir
      .set(
        (-fRestX * restWR - fBtnLX * btnWeight - fTieLX * knotHoldWeight + fSmRX * smoothDownWeight) / normR,
        (fRestY * restWR + fBtnLY * btnWeight + fTieLY * knotHoldWeight + fSmRY * smoothDownWeight) / normR,
        (fRestZ * restWR + fBtnLZ * btnWeight + fTieLZ * knotHoldWeight + fSmRZ * smoothDownWeight) / normR,
      )
      .normalize();

    const pInSmRX = lerp(-0.45, -0.96, smoothSlideProg);
    const pInSmRY = 0.0;
    const pInSmRZ = lerp(-0.88, 0.25, smoothSlideProg);

    rightPalmIn
      .set(
        ((-pInRestLX) * restWR + (-pInBtnLX) * btnWeight + (-pInTieLX) * knotHoldWeight + pInSmRX * smoothDownWeight) /
          normR,
        (pInRestLY * restWR + pInBtnLY * btnWeight + pInTieLY * knotHoldWeight + pInSmRY * smoothDownWeight) / normR,
        (pInRestLZ * restWR + pInBtnLZ * btnWeight + pInTieLZ * knotHoldWeight + pInSmRZ * smoothDownWeight) / normR,
      )
      .normalize();

    const frontEngagedL = clamp01(btnWeight + knotHoldWeight + smoothDownWeight * 0.78);
    const frontEngagedR = clamp01(btnWeight + knotHoldWeight + smoothDownWeight * (1 - smoothSlideProg * 0.85));

    const poleOutL = lerp(0.24, 0.94, frontEngagedL);
    const poleFwdL = lerp(-0.04, 0.24, frontEngagedL);
    const poleOutR = lerp(0.24, 0.94, frontEngagedR);
    const poleFwdR = lerp(-0.04, 0.24, frontEngagedR);

    solveArmIK(leftArm, leftTarget, leftFingerDir, leftPalmIn, poleOutL, poleFwdL);
    solveArmIK(rightArm, rightTarget, rightFingerDir, rightPalmIn, poleOutR, poleFwdR);

    setFingerPose(leftArm, clamp01(btnWeight * 0.78 + knotHoldWeight * 0.86), smoothDownWeight * 0.96);
    setFingerPose(
      rightArm,
      clamp01(btnWeight * 0.8 + knotHoldWeight * 0.88),
      smoothDownWeight * (1 - smoothSlideProg) * 0.55,
    );
  }

  let disposed = false;

  function onResize() {
    if (disposed) return;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  }

  function onContextLost(e: Event) {
    e.preventDefault();
  }

  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  // Warm-compile shaders and execute one hidden warmup draw call so Scene 2 starts with zero hitch
  renderer.compile(scene, camera);
  applyFrameState({
    phase: 'figureReveal',
    progress: 1,
    whiteStudioWeight: 1,
    outfitLightReveal: 1,
    figureOpacity: 0.005,
    torsoTurnRad: 0,
    cameraPullback: 0,
    goldRimWeight: 0,
  });
  renderer.render(scene, camera);

  applyFrameState({
    phase: 'hidden',
    progress: 0,
    whiteStudioWeight: 1,
    outfitLightReveal: 0,
    figureOpacity: 0,
    torsoTurnRad: 0,
    cameraPullback: 0,
    goldRimWeight: 0,
  });
  renderer.render(scene, camera);

  return {
    setFrameState(state) {
      if (disposed) return;
      applyFrameState(state);
      renderer.render(scene, camera);
    },
    isSoftwareRenderer() {
      return isSoftwareGl;
    },
    waitForNextDraw(cb) {
      if (disposed) return () => {};
      if (!isSoftwareGl) {
        const id = window.requestAnimationFrame(cb);
        return () => window.cancelAnimationFrame(id);
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      let timerId = 0;
      let cancelled = false;
      const poll = () => {
        if (cancelled || disposed) {
          if (sync && typeof gl.deleteSync === 'function') gl.deleteSync(sync);
          return;
        }
        const status = sync && typeof gl.getSyncParameter === 'function'
          ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
          : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync && typeof gl.deleteSync === 'function') gl.deleteSync(sync);
          timerId = window.setTimeout(() => {
            if (!cancelled && !disposed) cb();
          }, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
      return () => {
        cancelled = true;
        window.clearTimeout(timerId);
        if (sync && typeof gl.deleteSync === 'function') gl.deleteSync(sync);
      };
    },
    dispose() {
      disposed = true;
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      envTex.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
