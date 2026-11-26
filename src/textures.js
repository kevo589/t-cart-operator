// textures.js - Procedural PBR Texture & Material Generator (Three.js CanvasTexture)

import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { canvas: c, ctx: c.getContext('2d') };
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper for crisp procedural grain
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function createFactoryTextures(maxAnisotropy = 8) {
  const textures = {};

  // ------------------------------------------------------------------
  // 1. Sealed Light-Grey Concrete Floor (Albedo + Roughness + Bump)
  // ------------------------------------------------------------------
  {
    const size = 512;
    const { canvas: cAlb, ctx: ctxA } = makeCanvas(size, size);
    const { canvas: cRough, ctx: ctxR } = makeCanvas(size, size);
    const { canvas: cBump, ctx: ctxB } = makeCanvas(size, size);

    // Base bright troweled concrete
    ctxA.fillStyle = '#aeb5bd';
    ctxA.fillRect(0, 0, size, size);

    ctxR.fillStyle = '#8a8a8a'; // ~0.54 roughness (clean sealed concrete sheen)
    ctxR.fillRect(0, 0, size, size);

    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, size, size);

    // Subtle troweled aggregate patches
    for (let i = 0; i < 1600; i++) {
      const px = hash2(i, 1) * size;
      const py = hash2(i, 2) * size;
      const r = 2 + hash2(i, 3) * 14;
      const shade = hash2(i, 4) > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(60,68,78,0.035)';
      ctxA.fillStyle = shade;
      ctxA.beginPath();
      ctxA.arc(px, py, r, 0, Math.PI * 2);
      ctxA.fill();

      const rVal = 115 + Math.floor(hash2(i, 5) * 45);
      ctxR.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      ctxR.fillRect(px, py, r * 0.7, r * 0.7);

      const bVal = 120 + Math.floor(hash2(i, 6) * 16);
      ctxB.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      ctxB.fillRect(px, py, 2, 2);
    }

    // Clean expansion joint seams (2x2 slab grid per tile)
    const joints = [0, size / 2];
    joints.forEach((pos) => {
      ctxA.fillStyle = '#7e8691';
      ctxA.fillRect(pos, 0, 3, size);
      ctxA.fillRect(0, pos, size, 3);
      ctxA.fillStyle = 'rgba(255,255,255,0.18)';
      ctxA.fillRect(pos + 3, 0, 2, size);
      ctxA.fillRect(0, pos + 3, size, 2);

      ctxB.fillStyle = '#303030';
      ctxB.fillRect(pos, 0, 3, size);
      ctxB.fillRect(0, pos, size, 3);

      ctxR.fillStyle = '#d8d8d8';
      ctxR.fillRect(pos, 0, 3, size);
      ctxR.fillRect(0, pos, size, 3);
    });

    textures.concreteAlbedo = finalizeTexture(cAlb, { repeatX: 10, repeatY: 6, srgb: true, anisotropy: maxAnisotropy });
    textures.concreteRoughness = finalizeTexture(cRough, { repeatX: 10, repeatY: 6, srgb: false, anisotropy: maxAnisotropy });
    textures.concreteBump = finalizeTexture(cBump, { repeatX: 10, repeatY: 6, srgb: false, anisotropy: maxAnisotropy });
  }

  // ------------------------------------------------------------------
  // 2. Safety-Yellow PTC Rail Pit with Hazard Borders
  // ------------------------------------------------------------------
  {
    const w = 512;
    const h = 256;
    const { canvas: cPit, ctx } = makeCanvas(w, h);
    const { canvas: cPitRough, ctx: ctxPR } = makeCanvas(w, h);

    // Glossy safety yellow epoxy floor
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, w, h);

    // Subtle epoxy specular noise
    ctxPR.fillStyle = '#484848'; // low roughness (glossy industrial epoxy)
    ctxPR.fillRect(0, 0, w, h);

    for (let i = 0; i < 400; i++) {
      const px = hash2(i, 10) * w;
      const py = hash2(i, 11) * h;
      ctx.fillStyle = hash2(i, 12) > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(180,120,0,0.05)';
      ctx.fillRect(px, py, 16, 4);
    }

    // Twin recessed steel rail trenches (matching world rail spacing)
    const trenchTopY = Math.round(h * 0.25);
    const trenchBotY = Math.round(h * 0.68);
    const trenchH = 18;
    [trenchTopY, trenchBotY].forEach((ty) => {
      ctx.fillStyle = '#272c35';
      ctx.fillRect(0, ty, w, trenchH);
      ctx.fillStyle = '#4b5563';
      ctx.fillRect(0, ty + 2, w, 3);
      ctx.fillRect(0, ty + trenchH - 4, w, 2);
      ctxPR.fillStyle = '#a0a0a0';
      ctxPR.fillRect(0, ty, w, trenchH);
    });

    // Crisp yellow/black diagonal hazard borders along top & bottom edges
    const borderH = 18;
    [0, h - borderH].forEach((by) => {
      ctx.fillStyle = '#14171c';
      ctx.fillRect(0, by, w, borderH);
      ctx.fillStyle = '#facc15';
      for (let sx = -32; sx < w + 32; sx += 32) {
        ctx.beginPath();
        ctx.moveTo(sx, by + borderH);
        ctx.lineTo(sx + 16, by + borderH);
        ctx.lineTo(sx + 28, by);
        ctx.lineTo(sx + 12, by);
        ctx.closePath();
        ctx.fill();
      }
      // Crisp black border hairline
      ctx.fillStyle = '#0f1216';
      ctx.fillRect(0, by === 0 ? borderH : by - 2, w, 2);
    });

    textures.railPitAlbedo = finalizeTexture(cPit, { repeatX: 14, repeatY: 1, srgb: true, anisotropy: maxAnisotropy });
    textures.railPitRoughness = finalizeTexture(cPitRough, { repeatX: 14, repeatY: 1, srgb: false, anisotropy: maxAnisotropy });
  }

  // ------------------------------------------------------------------
  // 3. Brushed Galvanized Steel (Spinning Conveyor Rollers & Trim)
  // ------------------------------------------------------------------
  {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.fillStyle = '#b9c2cc';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y++) {
      const v = 165 + Math.floor(hash2(y, 20) * 45);
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
      ctx.fillRect(0, y, size, 1);
    }
    for (let i = 0; i < 120; i++) {
      const y = hash2(i, 21) * size;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(0, y, size, 1);
    }
    textures.galvanizedSteel = finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: maxAnisotropy });
  }

  // ------------------------------------------------------------------
  // 4. Diamond-Plate Steel (Operator Platform Steps)
  // ------------------------------------------------------------------
  {
    const size = 128;
    const { canvas: cAlb, ctx: ctxA } = makeCanvas(size, size);
    const { canvas: cBump, ctx: ctxB } = makeCanvas(size, size);

    ctxA.fillStyle = '#272c34';
    ctxA.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#404040';
    ctxB.fillRect(0, 0, size, size);

    const step = 16;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const angle = ((x / step + y / step) % 2 === 0) ? Math.PI / 4 : -Math.PI / 4;
        [ctxA, ctxB].forEach((c, idx) => {
          c.save();
          c.translate(x + step / 2, y + step / 2);
          c.rotate(angle);
          c.fillStyle = idx === 0 ? '#505a68' : '#e0e0e0';
          c.beginPath();
          c.ellipse(0, 0, 5, 2, 0, 0, Math.PI * 2);
          c.fill();
          c.restore();
        });
      }
    }

    textures.diamondAlbedo = finalizeTexture(cAlb, { repeatX: 2, repeatY: 2, srgb: true, anisotropy: maxAnisotropy });
    textures.diamondBump = finalizeTexture(cBump, { repeatX: 2, repeatY: 2, srgb: false, anisotropy: maxAnisotropy });
  }

  // ------------------------------------------------------------------
  // 5. Ventilation Louver Grille (PTC Right Panel)
  // ------------------------------------------------------------------
  {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.fillStyle = '#434b56';
    ctx.fillRect(0, 0, size, size);
    for (let y = 8; y < size - 8; y += 10) {
      ctx.fillStyle = '#181c22';
      ctx.fillRect(10, y, size - 20, 5);
      ctx.fillStyle = '#8c96a4';
      ctx.fillRect(10, y + 5, size - 20, 2);
    }
    ctx.strokeStyle = '#1e222a';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, size - 6, size - 6);
    textures.louverGrille = finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: maxAnisotropy });
  }

  // ------------------------------------------------------------------
  // 6. Painted Industrial Steel Micro-Grain Roughness
  // ------------------------------------------------------------------
  {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.fillStyle = '#686868';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 800; i++) {
      const v = 90 + Math.floor(hash2(i, 30) * 35);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(hash2(i, 31) * size, hash2(i, 32) * size, 3, 3);
    }
    textures.paintedRoughness = finalizeTexture(canvas, { repeatX: 2, repeatY: 2, srgb: false, anisotropy: maxAnisotropy });
  }

  // ------------------------------------------------------------------
  // 7. Diagonal Hazard Stripe (Stanchions & Baler Guard)
  // ------------------------------------------------------------------
  {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.fillStyle = '#14171c';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#facc15';
    for (let x = -size; x < size * 2; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, size);
      ctx.lineTo(x + 16, size);
      ctx.lineTo(x + 16 + size, 0);
      ctx.lineTo(x + size, 0);
      ctx.closePath();
      ctx.fill();
    }
    textures.hazardStripe = finalizeTexture(canvas, { repeatX: 3, repeatY: 1, srgb: true, anisotropy: maxAnisotropy });
  }

  // ------------------------------------------------------------------
  // 8. Continuous Kraft Web (Corrugator Infeed)
  // ------------------------------------------------------------------
  {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.fillStyle = '#c59256';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = hash2(i, 40) > 0.5 ? 'rgba(90,55,20,0.08)' : 'rgba(255,230,190,0.07)';
      ctx.fillRect(hash2(i, 41) * size, hash2(i, 42) * size, 12, 2);
    }
    // Subtle score lines
    ctx.fillStyle = 'rgba(70,40,15,0.22)';
    ctx.fillRect(0, 64, size, 2);
    ctx.fillRect(0, 192, size, 2);
    textures.kraftWeb = finalizeTexture(canvas, { repeatX: 2, repeatY: 1, srgb: true, anisotropy: maxAnisotropy });
  }

  // ------------------------------------------------------------------
  // 9. Corrugated Board Grade PBR Materials (K, D, W, X)
  // ------------------------------------------------------------------
  textures.boardMaterials = {};
  textures.fluteBumpMap = createFluteBumpTexture(maxAnisotropy);

  textures.boardMaterials.K = createGradeMaterialSet({
    topColor: '#c89658',
    sideBase: '#b27f45',
    fluteDark: '#5b3918',
    doubleWall: false,
    roughness: 0.78,
    bumpMap: textures.fluteBumpMap,
    anisotropy: maxAnisotropy
  });

  textures.boardMaterials.D = createGradeMaterialSet({
    topColor: '#7a4f2b',
    sideBase: '#694020',
    fluteDark: '#361d09',
    doubleWall: true,
    roughness: 0.80,
    bumpMap: textures.fluteBumpMap,
    anisotropy: maxAnisotropy
  });

  textures.boardMaterials.W = createGradeMaterialSet({
    topColor: '#eef0f3',
    sideBase: '#b88b58',
    fluteDark: '#5e3d1c',
    whiteTopEdge: true,
    doubleWall: false,
    roughness: 0.65,
    bumpMap: textures.fluteBumpMap,
    anisotropy: maxAnisotropy
  });

  textures.boardMaterials.X = createGradeMaterialSet({
    topColor: '#4d88b5',
    sideBase: '#3c6e96',
    fluteDark: '#1c3b54',
    doubleWall: false,
    roughness: 0.24, // Wax-coated low-roughness glossy finish!
    bumpMap: textures.fluteBumpMap,
    anisotropy: maxAnisotropy
  });

  // ------------------------------------------------------------------
  // 10. WIP Stencil Floor Decals (W1..W6)
  // ------------------------------------------------------------------
  textures.wipDecals = [];
  for (let i = 1; i <= 6; i++) {
    const { canvas, ctx } = makeCanvas(128, 64);
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = 'rgba(20, 26, 34, 0.78)';
    ctx.fillRect(8, 8, 112, 48);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 112, 48);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`W${i}`, 64, 34);
    textures.wipDecals.push(finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, anisotropy: maxAnisotropy }));
  }

  return textures;
}

function createFluteBumpTexture(anisotropy) {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Horizontal stacked sheet layers + sinusoidal flute ripples
  const layers = 16;
  const layerH = size / layers;
  for (let l = 0; l < layers; l++) {
    const y0 = l * layerH;
    // Liner shadow
    ctx.fillStyle = '#383838';
    ctx.fillRect(0, y0, size, 2);
    // Sinusoidal flutes
    for (let x = 0; x < size; x += 12) {
      ctx.fillStyle = '#cfcfcf';
      ctx.fillRect(x + 2, y0 + 3, 6, layerH - 5);
      ctx.fillStyle = '#4c4c4c';
      ctx.fillRect(x + 8, y0 + 3, 4, layerH - 5);
    }
  }
  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: false, anisotropy });
}

function createGradeMaterialSet({
  topColor,
  sideBase,
  fluteDark,
  doubleWall = false,
  whiteTopEdge = false,
  roughness = 0.75,
  bumpMap,
  anisotropy
}) {
  // Top liner canvas (fiber grain + subtle bundle straps)
  const { canvas: cTop, ctx: ctxT } = makeCanvas(256, 256);
  ctxT.fillStyle = topColor;
  ctxT.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 450; i++) {
    ctxT.fillStyle = hash2(i, 50) > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctxT.fillRect(hash2(i, 51) * 256, hash2(i, 52) * 256, 10, 2);
  }
  // Subtle poly strapping bands on top sheet
  ctxT.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctxT.fillRect(58, 0, 6, 256);
  ctxT.fillRect(192, 0, 6, 256);
  const topTex = finalizeTexture(cTop, { repeatX: 1, repeatY: 1, srgb: true, anisotropy });

  // Side fluted edge canvas
  const { canvas: cSide, ctx: ctxS } = makeCanvas(256, 256);
  ctxS.fillStyle = sideBase;
  ctxS.fillRect(0, 0, 256, 256);

  const sheets = doubleWall ? 12 : 16;
  const sheetH = 256 / sheets;
  for (let s = 0; s < sheets; s++) {
    const y0 = s * sheetH;
    // Top white liner sliver if White-Top grade
    if (whiteTopEdge) {
      ctxS.fillStyle = '#eef0f3';
      ctxS.fillRect(0, y0, 256, 3);
    } else {
      ctxS.fillStyle = topColor;
      ctxS.fillRect(0, y0, 256, 2);
    }

    // Flute cavities
    if (doubleWall) {
      const subH = (sheetH - 4) / 2;
      for (let row = 0; row < 2; row++) {
        const ry = y0 + 2 + row * subH;
        ctxS.fillStyle = fluteDark;
        for (let x = 0; x < 256; x += 14) {
          ctxS.beginPath();
          ctxS.arc(x + 7 + row * 4, ry + subH * 0.5, subH * 0.36, 0, Math.PI * 2);
          ctxS.fill();
        }
        if (row === 0) {
          ctxS.fillStyle = sideBase;
          ctxS.fillRect(0, ry + subH - 1, 256, 2);
        }
      }
    } else {
      ctxS.fillStyle = fluteDark;
      for (let x = 0; x < 256; x += 12) {
        ctxS.beginPath();
        ctxS.arc(x + 6, y0 + sheetH * 0.55, sheetH * 0.28, 0, Math.PI * 2);
        ctxS.fill();
      }
    }

    // Sheet separation hairline
    ctxS.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctxS.fillRect(0, y0 + sheetH - 1, 256, 1);
  }
  // Vertical poly straps on side
  ctxS.fillStyle = 'rgba(240, 244, 248, 0.35)';
  ctxS.fillRect(58, 0, 6, 256);
  ctxS.fillRect(192, 0, 6, 256);

  const sideTex = finalizeTexture(cSide, { repeatX: 1, repeatY: 1, srgb: true, anisotropy });

  const topMat = new THREE.MeshStandardMaterial({
    map: topTex,
    roughness,
    metalness: 0.04
  });

  const sideMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    bumpMap,
    bumpScale: 0.025,
    roughness: roughness + 0.05,
    metalness: 0.03
  });

  // BoxGeometry face order: +x, -x, +y (top), -y (bottom), +z, -z
  return [sideMat, sideMat, topMat, topMat, sideMat, sideMat];
}
