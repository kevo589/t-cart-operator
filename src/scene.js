// scene.js - Three.js 3D Factory Renderer, Deep LIFO WIP Lanes, Bay 0 Request HMI & Rush Visuals

import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createFactoryTextures } from './textures.js';

export class FactoryScene {
  constructor(canvas, hmiLayer, popupLayer, callbacks = {}) {
    this.canvas = canvas;
    this.hmiLayer = hmiLayer;
    this.popupLayer = popupLayer;
    this.callbacks = callbacks;

    this.qualityMode = 'high';
    try {
      const saved = localStorage.getItem('tcart_operator_gfx');
      if (saved === 'perf' || saved === 'high') this.qualityMode = saved;
    } catch (e) {}

    this.camMode = 'wide';
    try {
      const savedCam = localStorage.getItem('tcart_operator_cam');
      if (savedCam === 'follow' || savedCam === 'wide') {
        this.camMode = savedCam;
      } else if (window.innerWidth <= 900 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) {
        this.camMode = 'follow';
      }
    } catch (e) {}
    this.camZoom = 1.0;

    this.animTime = 0;
    this.wheelAngle = 0;
    this.rollerAngle = 0;
    this.camX = 0;

    // Reusable pre-allocated math objects (zero GC churn per frame)
    this._projVec = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
    this._pointerNdc = new THREE.Vector2();
    this._floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._rayHit = new THREE.Vector3();
    this._dummy = new THREE.Object3D();

    this.initRenderer();
    this.initCamera();
    this.textures = createFactoryTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.initLighting();
    this.initMaterialsAndGeometries();

    this.buildArchitecture();
    this.buildCorrugator();
    this.buildFlexos();
    this.buildWipLanes();
    this.buildScrapBaler();
    this.buildPTCCart();
    this.buildAutoFeeder();
    this.buildTargetRing();
    this.initStackPool();
    this.initParticlePool();
    this.initHmiDomPools();

    this.applyQualitySettings();
    this.resize();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c8d3df');
    this.scene.fog = new THREE.Fog('#c8d3df', 66, 135);
  }

  initCamera() {
    this.camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 175);
    this.camera.position.set(0, 29, 49);
    this.camera.lookAt(0, 0.4, 1.4);
  }

  initLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xeaf4ff, 0x8c9199, 1.18);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff7ec, 1.85);
    this.sunLight.position.set(14, 36, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 95;
    this.sunLight.shadow.camera.left = -29;
    this.sunLight.shadow.camera.right = 29;
    this.sunLight.shadow.camera.top = 20;
    this.sunLight.shadow.camera.bottom = -20;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
    this.fillLight.position.set(-18, 12, 24);
    this.scene.add(this.fillLight);
  }

  setQualityMode(mode) {
    this.qualityMode = mode === 'perf' ? 'perf' : 'high';
    try {
      localStorage.setItem('tcart_operator_gfx', this.qualityMode);
    } catch (e) {}
    this.applyQualitySettings();
    return this.qualityMode;
  }

  applyQualitySettings() {
    const isHigh = this.qualityMode === 'high';
    const maxDpr = isHigh ? 2 : 1.25;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    const targetShadowSize = isHigh ? 2048 : 1024;
    if (this.sunLight.shadow.mapSize.width !== targetShadowSize) {
      this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    if (this.cartHeadLightL) this.cartHeadLightL.visible = isHigh;
    if (this.cartHeadLightR) this.cartHeadLightR.visible = isHigh;
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w <= 0 || h <= 0) return;

    this.viewportW = w;
    this.viewportH = h;
    this.aspect = w / h;

    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  initMaterialsAndGeometries() {
    const t = this.textures;

    this.mat = {
      steelDark: new THREE.MeshStandardMaterial({ color: '#272c35', roughnessMap: t.paintedRoughness, roughness: 0.55, metalness: 0.45 }),
      steelMid: new THREE.MeshStandardMaterial({ color: '#475569', roughnessMap: t.paintedRoughness, roughness: 0.5, metalness: 0.55 }),
      galvanized: new THREE.MeshStandardMaterial({ map: t.galvanizedSteel, roughness: 0.34, metalness: 0.82 }),
      chrome: new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.14, metalness: 0.94 }),
      flexoTeal: new THREE.MeshStandardMaterial({ color: '#2b556b', roughnessMap: t.paintedRoughness, roughness: 0.48, metalness: 0.35 }),
      flexoLocked: new THREE.MeshStandardMaterial({ color: '#333b44', roughnessMap: t.paintedRoughness, roughness: 0.72, metalness: 0.2 }),
      corrugatorSteel: new THREE.MeshStandardMaterial({ color: '#303844', roughnessMap: t.paintedRoughness, roughness: 0.52, metalness: 0.4 }),
      balerGreen: new THREE.MeshStandardMaterial({ color: '#1f5c3f', roughnessMap: t.paintedRoughness, roughness: 0.45, metalness: 0.32 }),
      safetyOrange: new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.42, metalness: 0.2 }),
      safetyYellow: new THREE.MeshStandardMaterial({ color: '#f2be16', roughness: 0.35, metalness: 0.25 }),
      ptcBlue: new THREE.MeshStandardMaterial({ color: '#2a5478', roughnessMap: t.paintedRoughness, roughness: 0.45, metalness: 0.38 }),
      ptcRed: new THREE.MeshStandardMaterial({ color: '#c63329', roughnessMap: t.paintedRoughness, roughness: 0.42, metalness: 0.28 }),
      diamondPlate: new THREE.MeshStandardMaterial({ map: t.diamondAlbedo, bumpMap: t.diamondBump, bumpScale: 0.03, roughness: 0.45, metalness: 0.75 }),
      louver: new THREE.MeshStandardMaterial({ map: t.louverGrille, roughness: 0.45, metalness: 0.6 }),
      hazard: new THREE.MeshStandardMaterial({ map: t.hazardStripe, roughness: 0.55, metalness: 0.1 }),
      acrylic: new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.05 }),
      inkCyan: new THREE.MeshStandardMaterial({ color: '#06b6d4', roughness: 0.28, metalness: 0.15 }),
      inkOrange: new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.28, metalness: 0.15 }),
      woodPallet: new THREE.MeshStandardMaterial({ color: '#b08652', roughness: 0.85, metalness: 0.02 }),
      kraftWeb: new THREE.MeshStandardMaterial({ map: t.kraftWeb, roughness: 0.78, metalness: 0.02 }),
      laserFan: new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
      headlightBeam: new THREE.MeshBasicMaterial({ color: '#fef9c3', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
    };

    this.geo = {
      stackStd: new THREE.BoxGeometry(1.55, 0.64, 1.16),
      stackDouble: new THREE.BoxGeometry(1.55, 0.90, 1.16),
      stackWarped: this.createWarpedBoxGeometry(1.55, 0.64, 1.16)
    };
  }

  createWarpedBoxGeometry(w, h, d) {
    const geom = new THREE.BoxGeometry(w, h, d, 8, 2, 8);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const nx = vx / (w * 0.5);
      const nz = vz / (d * 0.5);
      const curl = 0.22 * (nx * nx - 0.3) + 0.14 * (nx * nz);
      pos.setY(i, vy + curl);
      pos.setX(i, vx + Math.sin(nz * Math.PI * 0.5) * 0.06);
    }
    geom.computeVertexNormals();
    return geom;
  }

  // ------------------------------------------------------------------
  // 1. ARCHITECTURAL SHELL, FLOOR, RAIL PIT, TRUSSES & PIPES
  // ------------------------------------------------------------------
  buildArchitecture() {
    const t = this.textures;

    const floorGeo = new THREE.PlaneGeometry(CONFIG.WORLD.FLOOR_WIDTH, CONFIG.WORLD.FLOOR_DEPTH);
    const floorMat = new THREE.MeshStandardMaterial({
      map: t.concreteAlbedo,
      roughnessMap: t.concreteRoughness,
      bumpMap: t.concreteBump,
      bumpScale: 0.015,
      roughness: 0.65,
      metalness: 0.06
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, CONFIG.WORLD.FLOOR_CENTER_Z);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Safety-Yellow PTC Rail Pit (z = 0)
    const pitGeo = new THREE.PlaneGeometry(52, CONFIG.WORLD.RAIL_CORRIDOR_WIDTH);
    const pitMat = new THREE.MeshStandardMaterial({
      map: t.railPitAlbedo,
      roughnessMap: t.railPitRoughness,
      roughness: 0.35,
      metalness: 0.08
    });
    const pit = new THREE.Mesh(pitGeo, pitMat);
    pit.rotation.x = -Math.PI / 2;
    pit.position.set(0, 0.015, CONFIG.WORLD.RAIL_Z);
    pit.receiveShadow = true;
    this.scene.add(pit);

    // Twin Steel Rail Bars
    const railGeo = new THREE.BoxGeometry(52, 0.08, 0.09);
    const railMat = new THREE.MeshStandardMaterial({ color: '#d4dce6', roughness: 0.25, metalness: 0.88 });
    [-0.64, 0.64].forEach((rz) => {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0, 0.04, rz);
      rail.receiveShadow = true;
      this.scene.add(rail);
    });

    // Instanced Rail Fastener Tie Plates
    const tieGeo = new THREE.BoxGeometry(0.16, 0.03, 0.24);
    const tieCount = 68;
    const tieMesh = new THREE.InstancedMesh(tieGeo, this.mat.steelDark, tieCount);
    let idx = 0;
    for (let x = -24; x <= 24; x += 1.5) {
      if (idx + 1 >= tieCount) break;
      [-0.64, 0.64].forEach((rz) => {
        this._dummy.position.set(x, 0.02, rz);
        this._dummy.rotation.set(0, 0, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        tieMesh.setMatrixAt(idx++, this._dummy.matrix);
      });
    }
    tieMesh.count = idx;
    this.scene.add(tieMesh);

    // North High-Bay Back Wall
    const wallMat = new THREE.MeshStandardMaterial({ color: '#b7c2ce', roughness: 0.78, metalness: 0.1 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(58, 8.8, 0.4), wallMat);
    backWall.position.set(0, 4.4, CONFIG.WORLD.NORTH_WALL_Z);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const dado = new THREE.Mesh(
      new THREE.BoxGeometry(58, 1.4, 0.44),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.7 })
    );
    dado.position.set(0, 0.7, CONFIG.WORLD.NORTH_WALL_Z);
    this.scene.add(dado);

    // Skylights, LED High-Bay Fixtures, Steel Columns & Diagonal Roof Trusses
    const skyMat = new THREE.MeshStandardMaterial({ color: '#e0f2fe', emissive: '#bae6fd', emissiveIntensity: 0.85, roughness: 0.2 });
    const ledMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#f8fafc', emissiveIntensity: 1.1 });
    const skyGeo = new THREE.BoxGeometry(3.4, 1.8, 0.12);
    const ledGeo = new THREE.BoxGeometry(2.8, 0.14, 0.45);
    const colGeo = new THREE.BoxGeometry(0.42, 8.8, 0.48);
    const braceGeo = new THREE.BoxGeometry(0.14, 2.2, 0.16);

    const bays = CONFIG.BAYS;
    const skyInst = new THREE.InstancedMesh(skyGeo, skyMat, bays.length);
    const ledInst = new THREE.InstancedMesh(ledGeo, ledMat, bays.length);
    const colInst = new THREE.InstancedMesh(colGeo, this.mat.steelMid, bays.length + 1);
    const braceInst = new THREE.InstancedMesh(braceGeo, this.mat.steelMid, bays.length * 2);

    bays.forEach((b, i) => {
      this._dummy.position.set(b.center, 6.2, CONFIG.WORLD.NORTH_WALL_Z + 0.22);
      this._dummy.rotation.set(0, 0, 0);
      this._dummy.scale.set(1, 1, 1);
      this._dummy.updateMatrix();
      skyInst.setMatrixAt(i, this._dummy.matrix);

      this._dummy.position.set(b.center, 8.2, -3.2);
      this._dummy.updateMatrix();
      ledInst.setMatrixAt(i, this._dummy.matrix);

      // Diagonal roof truss struts
      this._dummy.position.set(b.center - 2.2, 7.6, CONFIG.WORLD.NORTH_WALL_Z + 0.4);
      this._dummy.rotation.set(0, 0, Math.PI / 4);
      this._dummy.updateMatrix();
      braceInst.setMatrixAt(i * 2, this._dummy.matrix);

      this._dummy.position.set(b.center + 2.2, 7.6, CONFIG.WORLD.NORTH_WALL_Z + 0.4);
      this._dummy.rotation.set(0, 0, -Math.PI / 4);
      this._dummy.updateMatrix();
      braceInst.setMatrixAt(i * 2 + 1, this._dummy.matrix);
    });

    for (let i = 0; i <= bays.length; i++) {
      this._dummy.position.set(-24 + i * 6, 4.4, CONFIG.WORLD.NORTH_WALL_Z + 0.26);
      this._dummy.rotation.set(0, 0, 0);
      this._dummy.updateMatrix();
      colInst.setMatrixAt(i, this._dummy.matrix);
    }
    this.scene.add(skyInst, ledInst, colInst, braceInst);

    // Overhead Roof Beam & Colored Industrial Utility Pipes
    const beam = new THREE.Mesh(new THREE.BoxGeometry(58, 0.35, 0.5), this.mat.steelMid);
    beam.position.set(0, 8.5, CONFIG.WORLD.NORTH_WALL_Z + 0.45);
    this.scene.add(beam);

    [
      { y: 4.95, color: '#38bdf8' }, // Compressed air
      { y: 4.65, color: '#ef4444' }, // Fire sprinkler main
      { y: 4.35, color: '#facc15' }  // Power conduit
    ].forEach((pipeSpec) => {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 56, 8),
        new THREE.MeshStandardMaterial({ color: pipeSpec.color, roughness: 0.4, metalness: 0.4 })
      );
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, pipeSpec.y, CONFIG.WORLD.NORTH_WALL_Z + 0.32);
      this.scene.add(pipe);
    });

    // Background Kraft Pallet Stacks along Far-Left & Far-Right Margins
    const marginSpots = [
      { x: -26.2, z: -5.2, h: 2 },
      { x: -26.2, z: 4.0, h: 3 },
      { x: -26.2, z: 7.2, h: 2 },
      { x: 26.2, z: -5.2, h: 2 },
      { x: 26.2, z: 4.0, h: 3 },
      { x: 26.2, z: 7.2, h: 2 }
    ];
    marginSpots.forEach((m) => {
      const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 1.6), this.mat.woodPallet);
      pallet.position.set(m.x, 0.08, m.z);
      pallet.castShadow = true;
      pallet.receiveShadow = true;
      this.scene.add(pallet);

      for (let s = 0; s < m.h; s++) {
        const box = new THREE.Mesh(this.geo.stackStd, t.boardMaterials.K);
        box.position.set(m.x + (s % 2 === 0 ? 0.03 : -0.03), 0.16 + 0.32 + s * 0.65, m.z);
        box.castShadow = true;
        box.receiveShadow = true;
        this.scene.add(box);
      }
    });
  }

  // ------------------------------------------------------------------
  // 2. BAY 0: CORRUGATOR DRY-END STACKER (x = -21)
  // ------------------------------------------------------------------
  buildCorrugator() {
    const cx = CONFIG.BAYS[0].center;
    const cz = CONFIG.WORLD.STACKER_Z;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.3, 3.2), this.mat.corrugatorSteel);
    frame.position.set(0, 1.25, -1.8);
    frame.castShadow = true;
    frame.receiveShadow = true;
    g.add(frame);

    const knife = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 1.0), this.mat.safetyYellow);
    knife.position.set(0, 1.75, -0.4);
    knife.castShadow = true;
    g.add(knife);

    const web = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 3.4), this.mat.kraftWeb);
    web.position.set(0, 1.55, -2.8);
    g.add(web);

    [-1.45, 1.45].forEach((ox) => {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.1, 12), this.mat.chrome);
      cyl.position.set(ox, 1.4, 0.4);
      g.add(cyl);
    });

    const bed = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.35, 2.4), this.mat.steelDark);
    bed.position.set(0, 0.45, 0.85);
    bed.castShadow = true;
    bed.receiveShadow = true;
    g.add(bed);

    for (let rz = 0.0; rz <= 1.7; rz += 0.42) {
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 12), this.mat.galvanized);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(0, 0.65, rz);
      g.add(roller);
    }

    [-1.72, 1.72].forEach((ox) => {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 2.4), this.mat.safetyYellow);
      guard.position.set(ox, 0.72, 0.85);
      g.add(guard);
    });

    this.corrDivider = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 2.3), this.mat.safetyYellow);
    this.corrDivider.position.set(0, 0.75, 0.85);
    this.corrDivider.visible = false;
    g.add(this.corrDivider);

    this.corrugatorGroup = g;
    this.scene.add(g);
  }

  // ------------------------------------------------------------------
  // 3. BAYS 1–6: FLEXO FOLDER-GLUERS (z = -4.2)
  // ------------------------------------------------------------------
  buildFlexos() {
    this.flexoViews = [];

    for (let i = 0; i < 6; i++) {
      const bay = CONFIG.BAYS[i + 1];
      const g = new THREE.Group();
      g.position.set(bay.center, 0, CONFIG.WORLD.FLEXO_Z);

      const base = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.35, 3.6), this.mat.steelDark);
      base.position.set(0, 0.175, 0);
      base.receiveShadow = true;
      g.add(base);

      const body = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.1, 2.6), this.mat.flexoTeal);
      body.position.set(0, 1.4, -0.35);
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.6), this.mat.steelMid);
      consoleBox.position.set(1.95, 0.9, 0.5);
      consoleBox.castShadow = true;
      g.add(consoleBox);

      const win1 = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.75), this.mat.acrylic);
      win1.position.set(-0.7, 1.65, 0.96);
      g.add(win1);

      const win2 = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.75), this.mat.acrylic);
      win2.position.set(0.7, 1.65, 0.96);
      g.add(win2);

      const inkCyl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.95, 16), this.mat.inkCyan);
      inkCyl1.rotation.z = Math.PI / 2;
      inkCyl1.position.set(-0.7, 1.65, 0.72);
      g.add(inkCyl1);

      const inkCyl2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.95, 16), this.mat.inkOrange);
      inkCyl2.rotation.z = Math.PI / 2;
      inkCyl2.position.set(0.7, 1.65, 0.72);
      g.add(inkCyl2);

      // Infeed Roller Hopper (z = -2.2)
      const hopperFrame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 1.6), this.mat.steelDark);
      hopperFrame.position.set(0, 0.225, 2.0);
      hopperFrame.castShadow = true;
      hopperFrame.receiveShadow = true;
      g.add(hopperFrame);

      [-1.02, 1.02].forEach((ox) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.35, 1.6), this.mat.safetyYellow);
        rail.position.set(ox, 0.52, 2.0);
        g.add(rail);
      });

      const hopperStack = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.0, 1.16), this.textures.boardMaterials.K);
      hopperStack.position.set(0, 0.45, 2.0);
      hopperStack.castShadow = true;
      hopperStack.receiveShadow = true;
      g.add(hopperStack);

      const hopperRingMat = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      const hopperRing = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.28, 4), hopperRingMat);
      hopperRing.rotation.x = -Math.PI / 2;
      hopperRing.rotation.z = Math.PI / 4;
      hopperRing.position.set(0, 0.03, 2.0);
      hopperRing.visible = false;
      g.add(hopperRing);

      // Rear Shipping Palletizer Dock
      const dockPad = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 1.8), this.mat.steelMid);
      dockPad.position.set(0, 0.05, -2.6);
      dockPad.receiveShadow = true;
      g.add(dockPad);

      const shipGroup = new THREE.Group();
      shipGroup.position.set(0, 0.1, -2.6);
      const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 1.4), this.mat.woodPallet);
      pallet.position.y = 0.07;
      shipGroup.add(pallet);
      const bundledBoxes = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.85, 1.16), this.textures.boardMaterials.K);
      bundledBoxes.position.y = 0.56;
      bundledBoxes.castShadow = true;
      shipGroup.add(bundledBoxes);
      g.add(shipGroup);

      // North Dock Frame + Parked Semi-Trailer Loading Bay (z = -3.8..-5.0 local = -8.0..-9.2 world)
      const dockSeal = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 0.25), this.mat.steelDark);
      dockSeal.position.set(0, 1.4, -4.95);
      g.add(dockSeal);

      [-1.5, 1.5].forEach((ox) => {
        const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.55, 0.35), this.mat.safetyYellow);
        bumper.position.set(ox, 0.35, -4.75);
        g.add(bumper);
      });

      const trailerGroup = new THREE.Group();
      trailerGroup.position.set(0, 0, -4.35);

      const trailerFloor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.8), this.mat.steelMid);
      trailerFloor.position.set(0, 0.12, 0);
      trailerFloor.receiveShadow = true;
      trailerGroup.add(trailerFloor);

      [-1.34, 1.34].forEach((ox) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.1, 1.85), this.mat.chrome);
        wall.position.set(ox, 1.15, 0);
        wall.castShadow = true;
        trailerGroup.add(wall);
      });

      const trailerRoof = new THREE.Mesh(new THREE.BoxGeometry(2.78, 0.1, 1.85), this.mat.chrome);
      trailerRoof.position.set(0, 2.22, 0);
      trailerGroup.add(trailerRoof);

      const trailerPalletMeshes = [];
      const slotOffsets = [
        [-0.58, -0.38],
        [0.58, -0.38],
        [-0.58, 0.38],
        [0.58, 0.38]
      ];
      slotOffsets.forEach(([px, pz]) => {
        const mini = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.62, 0.64), this.textures.boardMaterials.K);
        mini.position.set(px, 0.52, pz);
        mini.castShadow = true;
        mini.visible = false;
        trailerGroup.add(mini);
        trailerPalletMeshes.push(mini);
      });

      g.add(trailerGroup);

      // Emissive Andon Stack Light
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8), this.mat.steelDark);
      pole.position.set(1.45, 2.8, 0.5);
      g.add(pole);

      const andonMat = new THREE.MeshStandardMaterial({
        color: '#4ade80',
        emissive: '#4ade80',
        emissiveIntensity: 1.4,
        roughness: 0.2
      });
      const andonBulb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.34, 12), andonMat);
      andonBulb.position.set(1.45, 3.15, 0.5);
      g.add(andonBulb);

      // Gold Hot Rush Spotlight Ring
      const rushRingMat = new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      const rushRing = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.45, 32), rushRingMat);
      rushRing.rotation.x = -Math.PI / 2;
      rushRing.position.set(0, 0.04, 0.3);
      rushRing.visible = false;
      g.add(rushRing);

      // Locked Barrier Stanchions
      const lockBarrier = new THREE.Group();
      [-1.7, 1.7].forEach((ox) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 10), this.mat.safetyYellow);
        post.position.set(ox, 0.6, 2.7);
        lockBarrier.add(post);
      });
      const tape = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 0.06), this.mat.hazard);
      tape.position.set(0, 1.0, 2.7);
      lockBarrier.add(tape);
      g.add(lockBarrier);

      this.scene.add(g);
      this.flexoViews.push({
        group: g,
        body,
        inkCyl1,
        inkCyl2,
        hopperStack,
        hopperRing,
        hopperRingMat,
        shipGroup,
        bundledBoxes,
        trailerGroup,
        trailerPalletMeshes,
        andonMat,
        rushRing,
        rushRingMat,
        lockBarrier
      });
    }
  }

  // ------------------------------------------------------------------
  // 4. BAYS 1–6: DEEP MULTI-STACK WIP ROLLER LANES (4 -> 6 -> 8 STACKS)
  // ------------------------------------------------------------------
  buildWipLanes() {
    this.wipViews = [];

    // Up to 20 rollers per lane for max 8-stack depth (120 rollers in a single InstancedMesh!)
    const rollersPerLane = 20;
    const totalRollers = 6 * rollersPerLane;
    const rollerGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.7, 10);
    this.wipRollerInst = new THREE.InstancedMesh(rollerGeo, this.mat.galvanized, totalRollers);
    this.wipRollerPositions = [];

    let rIdx = 0;
    for (let i = 0; i < 6; i++) {
      const bay = CONFIG.BAYS[i + 1];
      const g = new THREE.Group();
      g.position.set(bay.center, 0, 0);

      // Unit-length (1.0) rails scaled cleanly per lane depth!
      const sideChannels = [];
      const yellowRails = [];
      [-0.95, 0.95].forEach((ox) => {
        const channel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 1.0), this.mat.steelDark);
        channel.position.set(ox, 0.28, 4.9);
        channel.castShadow = true;
        channel.receiveShadow = true;
        g.add(channel);
        sideChannels.push(channel);

        const yellowRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 1.0), this.mat.safetyYellow);
        yellowRail.position.set(ox, 0.48, 4.9);
        g.add(yellowRail);
        yellowRails.push(yellowRail);
      });

      const backStop = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.4, 0.16), this.mat.hazard);
      backStop.position.set(0, 0.36, 7.6);
      g.add(backStop);

      // Floor Stencil Decal ("W1".."W6") right at the rail approach
      const decalMat = new THREE.MeshBasicMaterial({
        map: this.textures.wipDecals[i],
        transparent: true,
        depthWrite: false
      });
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.65), decalMat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(0, 0.025, 1.85);
      g.add(decal);

      // Register 20 rollers spanning z = +2.45 .. +12.3
      for (let r = 0; r < rollersPerLane; r++) {
        const rz = 2.45 + r * 0.51;
        this.wipRollerPositions.push({ x: bay.center, y: 0.36, z: rz, laneIdx: i, rollerIdx: r });
        this._dummy.position.set(bay.center, 0.36, rz);
        this._dummy.rotation.set(0, 0, Math.PI / 2);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        this.wipRollerInst.setMatrixAt(rIdx++, this._dummy.matrix);
      }

      // Locked Barrier Stanchions
      const lockBarrier = new THREE.Group();
      [-0.9, 0.9].forEach((ox) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.9, 8), this.mat.safetyYellow);
        post.position.set(ox, 0.45, 2.35);
        lockBarrier.add(post);
      });
      const tape = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.18, 0.06), this.mat.hazard);
      tape.position.set(0, 0.78, 2.35);
      lockBarrier.add(tape);
      g.add(lockBarrier);

      this.scene.add(g);
      this.wipViews.push({ group: g, sideChannels, yellowRails, backStop, lockBarrier });
    }

    this.scene.add(this.wipRollerInst);
  }

  // ------------------------------------------------------------------
  // 5. BAY 7: SCRAP BALER (x = +21)
  // ------------------------------------------------------------------
  buildScrapBaler() {
    const bx = CONFIG.BAYS[7].center;
    const bz = CONFIG.WORLD.BALER_Z;
    const g = new THREE.Group();
    g.position.set(bx, 0, bz);

    const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.5, 2.8), this.mat.balerGreen);
    body.position.set(0, 1.25, -0.4);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    [-0.75, 0.75].forEach((ox) => {
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.2, 12), this.mat.steelDark);
      sleeve.position.set(ox, 3.05, 0.1);
      g.add(sleeve);

      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.1, 12), this.mat.chrome);
      rod.position.set(ox, 2.5, 0.1);
      g.add(rod);
    });

    this.balerRam = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 1.15), this.mat.safetyOrange);
    this.balerRam.position.set(0, 2.05, 0.55);
    this.balerRam.castShadow = true;
    g.add(this.balerRam);

    const chuteLip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 1.3), this.mat.steelDark);
    chuteLip.position.set(0, 0.425, 0.55);
    chuteLip.castShadow = true;
    chuteLip.receiveShadow = true;
    g.add(chuteLip);

    const hazardBar = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.25, 0.1), this.mat.hazard);
    hazardBar.position.set(0, 0.9, 1.2);
    g.add(hazardBar);

    const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.35, 16), this.mat.steelMid);
    spool.rotation.z = Math.PI / 2;
    spool.position.set(1.88, 1.1, 0.0);
    g.add(spool);

    this.balerGroup = g;
    this.scene.add(g);
  }

  // ------------------------------------------------------------------
  // 6. REALISTIC POWER TRANSFER CAR (PTC T-CART + OPERATOR)
  // ------------------------------------------------------------------
  buildPTCCart() {
    const g = new THREE.Group();
    g.position.set(CONFIG.BAYS[0].center, 0, CONFIG.WORLD.RAIL_Z);

    this.cartWheels = [];
    const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 16);
    const flangeGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.03, 16);
    [[-1.05, -0.64], [1.05, -0.64], [-1.05, 0.64], [1.05, 0.64]].forEach(([wx, wz]) => {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.24, wz);
      const wheel = new THREE.Mesh(wheelGeo, this.mat.chrome);
      wheel.rotation.x = Math.PI / 2;
      const flange = new THREE.Mesh(flangeGeo, this.mat.steelDark);
      flange.rotation.x = Math.PI / 2;
      flange.position.z = wz > 0 ? -0.05 : 0.05;
      wg.add(wheel, flange);
      g.add(wg);
      this.cartWheels.push(wg);
    });

    this.cartChassis = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.42, 1.75), this.mat.ptcBlue);
    this.cartChassis.position.set(0, 0.46, 0);
    this.cartChassis.castShadow = true;
    this.cartChassis.receiveShadow = true;
    g.add(this.cartChassis);

    this.cartBumperL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.22, 1.5), this.mat.hazard);
    this.cartBumperL.position.set(-1.65, 0.34, 0);
    this.cartBumperR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.22, 1.5), this.mat.hazard);
    this.cartBumperR.position.set(1.65, 0.34, 0);
    g.add(this.cartBumperL, this.cartBumperR);

    const fanGeo = new THREE.CircleGeometry(1.8, 20, -0.42, 0.84);
    this.laserFan = new THREE.Mesh(fanGeo, this.mat.laserFan);
    this.laserFan.rotation.x = -Math.PI / 2;
    this.laserFan.position.set(1.75, 0.03, 0);
    g.add(this.laserFan);

    this.cartSideF = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.36, 0.08), this.mat.ptcRed);
    this.cartSideF.position.set(0.35, 0.72, 0.88);
    this.cartSideB = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.36, 0.08), this.mat.ptcRed);
    this.cartSideB.position.set(0.35, 0.72, -0.88);
    g.add(this.cartSideF, this.cartSideB);

    this.cartLouver = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.3, 0.1), this.mat.louver);
    this.cartLouver.position.set(1.0, 0.72, 0.89);
    g.add(this.cartLouver);

    this.cageGroup = new THREE.Group();
    const postGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.72, 8);
    const buildCage = (minX, maxX) => {
      const midX = (minX + maxX) * 0.5;
      const len = maxX - minX;
      [minX, midX, maxX].forEach((px) => {
        [-0.84, 0.84].forEach((pz) => {
          const post = new THREE.Mesh(postGeo, this.mat.safetyYellow);
          post.position.set(px, 1.02, pz);
          this.cageGroup.add(post);
        });
      });
      [-0.84, 0.84].forEach((pz) => {
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.06), this.mat.safetyYellow);
        topBar.position.set(midX, 1.36, pz);
        this.cageGroup.add(topBar);
      });
    };
    buildCage(-0.65, 1.45);
    g.add(this.cageGroup);

    // Twin-Bed Extension Group
    this.twinExtGroup = new THREE.Group();
    const extChassis = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 1.75), this.mat.ptcBlue);
    extChassis.position.set(2.35, 0.46, 0);
    extChassis.castShadow = true;
    const extRedF = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.36, 0.08), this.mat.ptcRed);
    extRedF.position.set(2.35, 0.72, 0.88);
    const extDivider = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.6), this.mat.safetyYellow);
    extDivider.position.set(1.45, 0.74, 0);
    const extTopBarF = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.06), this.mat.safetyYellow);
    extTopBarF.position.set(2.35, 1.36, 0.84);
    const extTopBarB = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.06), this.mat.safetyYellow);
    extTopBarB.position.set(2.35, 1.36, -0.84);
    const extPostF = new THREE.Mesh(postGeo, this.mat.safetyYellow);
    extPostF.position.set(3.15, 1.02, 0.84);
    const extPostB = new THREE.Mesh(postGeo, this.mat.safetyYellow);
    extPostB.position.set(3.15, 1.02, -0.84);

    this.bedAMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.5 });
    this.bedBMat = new THREE.MeshStandardMaterial({ color: '#334155', emissive: '#334155', emissiveIntensity: 0.2 });
    const indA = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.07, 0.08), this.bedAMat);
    indA.position.set(0.45, 0.92, 0.90);
    const indB = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.07, 0.08), this.bedBMat);
    indB.position.set(2.35, 0.92, 0.90);

    this.twinExtGroup.add(extChassis, extRedF, extDivider, extTopBarF, extTopBarB, extPostF, extPostB, indA, indB);
    this.twinExtGroup.visible = false;
    g.add(this.twinExtGroup);

    this.cartRollers = [];
    const deckRollerGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.5, 10);
    for (let rx = -0.5; rx <= 3.0; rx += 0.35) {
      const r = new THREE.Mesh(deckRollerGeo, this.mat.galvanized);
      r.rotation.x = Math.PI / 2;
      r.position.set(rx, 0.68, 0);
      if (rx > 1.4) r.userData.twinOnly = true;
      g.add(r);
      this.cartRollers.push(r);
    }

    const step = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 1.5), this.mat.diamondPlate);
    step.position.set(-1.12, 0.68, 0);
    g.add(step);

    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.7, 0.55), this.mat.steelDark);
    pedestal.position.set(-0.78, 1.05, 0.35);
    g.add(pedestal);

    const hmiScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.18),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    hmiScreen.rotation.y = -Math.PI / 2;
    hmiScreen.rotation.x = -0.35;
    hmiScreen.position.set(-0.93, 1.38, 0.35);
    g.add(hmiScreen);

    this.operatorGroup = new THREE.Group();
    this.operatorGroup.position.set(-1.15, 0.75, 0);

    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e2a988', roughness: 0.65 });
    const capMat = new THREE.MeshStandardMaterial({ color: '#4a3222', roughness: 0.8 });
    const glassesMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.25, metalness: 0.6 });

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.58, 0.16), pantsMat);
    legL.position.set(0, 0.29, -0.11);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.58, 0.16), pantsMat);
    legR.position.set(0, 0.29, 0.11);

    this.opTorso = new THREE.Group();
    this.opTorso.position.set(0, 0.58, 0);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.48, 0.4), shirtMat);
    torso.position.y = 0.24;
    torso.castShadow = true;

    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.11), shirtMat);
    armR.position.set(0.16, 0.36, 0.23);
    armR.rotation.z = -0.35;

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.11), shirtMat);
    armL.position.set(0.12, 0.30, -0.23);
    armL.rotation.z = -0.5;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.26), skinMat);
    head.position.set(0.02, 0.63, 0);
    head.castShadow = true;

    const capCrown = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.28), capMat);
    capCrown.position.set(0.02, 0.74, 0);
    const capBrimBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.24), capMat);
    capBrimBack.position.set(-0.14, 0.71, 0);

    const glassesFrame = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.24), glassesMat);
    glassesFrame.position.set(0.15, 0.64, 0);

    this.opTorso.add(torso, armR, armL, head, capCrown, capBrimBack, glassesFrame);
    this.operatorGroup.add(legL, legR, this.opTorso);
    g.add(this.operatorGroup);

    const coneGeo = new THREE.ConeGeometry(1.1, 3.6, 16, 1, true);
    this.beamR = new THREE.Mesh(coneGeo, this.mat.headlightBeam);
    this.beamR.rotation.z = Math.PI / 2;
    this.beamR.position.set(3.4, 0.55, 0);

    this.beamL = new THREE.Mesh(coneGeo, this.mat.headlightBeam);
    this.beamL.rotation.z = -Math.PI / 2;
    this.beamL.position.set(-3.4, 0.55, 0);
    g.add(this.beamR, this.beamL);

    this.cartHeadLightR = new THREE.PointLight('#fef08a', 1.4, 8);
    this.cartHeadLightR.position.set(1.8, 0.8, 0);
    this.cartHeadLightL = new THREE.PointLight('#fef08a', 1.4, 8);
    this.cartHeadLightL.position.set(-1.8, 0.8, 0);
    g.add(this.cartHeadLightR, this.cartHeadLightL);

    this.cartGroup = g;
    this.scene.add(g);
  }

  // ------------------------------------------------------------------
  // 7. SMART CROSS-BAY AUTO-FEEDER AGV SHUTTLE
  // ------------------------------------------------------------------
  buildAutoFeeder() {
    const g = new THREE.Group();
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 1.3), this.mat.safetyYellow);
    chassis.position.y = 0.15;
    chassis.castShadow = true;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.6 })
    );
    beacon.position.set(0.6, 0.36, 0.48);
    g.add(chassis, beacon);
    g.visible = false;
    this.agvGroup = g;
    this.scene.add(g);
  }

  buildTargetRing() {
    const ringGeo = new THREE.RingGeometry(1.15, 1.4, 24);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    this.targetRing = new THREE.Mesh(ringGeo, ringMat);
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.set(0, 0.04, 0);
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);
  }

  // ------------------------------------------------------------------
  // 8. POOLED 3D STACKS & PARTICLES
  // ------------------------------------------------------------------
  initStackPool() {
    this.stackPool = [];
    for (let i = 0; i < 72; i++) {
      const mesh = new THREE.Mesh(this.geo.stackStd, this.textures.boardMaterials.K);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.visible = false;
      this.scene.add(mesh);
      this.stackPool.push(mesh);
    }
  }

  borrowStackMesh(stack, x, y, z) {
    if (this._stackCursor >= this.stackPool.length) return null;
    const m = this.stackPool[this._stackCursor++];
    const code = stack.grade ? stack.grade.code : 'K';

    if (stack.isWarped) {
      if (m.geometry !== this.geo.stackWarped) m.geometry = this.geo.stackWarped;
    } else if (stack.grade && stack.grade.thicker) {
      if (m.geometry !== this.geo.stackDouble) m.geometry = this.geo.stackDouble;
    } else {
      if (m.geometry !== this.geo.stackStd) m.geometry = this.geo.stackStd;
    }

    const mats = this.textures.boardMaterials[code] || this.textures.boardMaterials.K;
    if (m.material !== mats) m.material = mats;

    const hOffset = (stack.grade && stack.grade.thicker && !stack.isWarped) ? 0.45 : 0.32;
    m.position.set(x, y + hOffset, z);
    m.rotation.set(0, stack.isWarped ? 0.06 : 0, 0);
    m.visible = true;
    return m;
  }

  initParticlePool() {
    this.particlePool = [];
    const pGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 80; i++) {
      const pMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
      const m = new THREE.Mesh(pGeo, pMat);
      m.visible = false;
      this.scene.add(m);
      this.particlePool.push(m);
    }
  }

  // ------------------------------------------------------------------
  // 9. POOLED 3D-TO-2D PROJECTED HMI DOM OVERLAYS
  // ------------------------------------------------------------------
  initHmiDomPools() {
    this.hmiLayer.innerHTML = '';
    this.popupLayer.innerHTML = '';

    // Bay 0 Corrugator HMI Plate with Interactive Grade Request Buttons [+K][+D][+W][+X]
    this.corrPlate = document.createElement('div');
    this.corrPlate.className = 'hmi-plate hmi-corrugator-plate';
    this.corrPlate.innerHTML = `
      <div class="hmi-row">
        <span class="hmi-line-id">CORR</span>
        <span class="hmi-status need" data-role="qcount">Q: 0/4</span>
      </div>
      <div class="hmi-row">
        <span class="hmi-sub-group">NXT <span data-role="lineup"></span></span>
      </div>
      <div class="hmi-bar-track"><div class="hmi-bar-fill cycle" data-role="bar"></div></div>
      <div class="corr-req-row" data-role="reqrow">
        <button class="corr-req-btn grade-K" data-grade="K" title="Request 32 ECT Kraft [1]">+K</button>
        <button class="corr-req-btn grade-D" data-grade="D" title="Request Double-Wall [2]">+D</button>
        <button class="corr-req-btn grade-W" data-grade="W" title="Request White-Top [3]">+W</button>
        <button class="corr-req-btn grade-X" data-grade="X" title="Request Wax Guard [4]">+X</button>
      </div>
      <div class="corrugator-alert" data-role="alert" style="display:none;"></div>
    `;
    this.corrPlate.querySelectorAll('.corr-req-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const code = btn.dataset.grade;
        if (this.callbacks.onRequestGrade) {
          this.callbacks.onRequestGrade(code);
        }
      });
    });
    this.hmiLayer.appendChild(this.corrPlate);

    // 6 Flexo HMI Plates + 6 RF Chevrons
    this.flexoPlates = [];
    this.rfChevrons = [];
    for (let i = 0; i < 6; i++) {
      const el = document.createElement('div');
      el.className = 'hmi-plate flexo-plate';
      el.innerHTML = `
        <div class="hmi-row">
          <span class="hmi-line-id">L${i + 1}</span>
          <span class="hmi-status need" data-role="status">NEED: 2</span>
        </div>
        <div class="hmi-row">
          <span class="hmi-sub-group">RUN <span class="grade-pill" data-role="run">K</span></span>
          <span class="hmi-sub-group">NXT <span class="grade-pill" data-role="nxt">D</span></span>
        </div>
        <div class="hmi-rush-tag" data-role="rush" style="display:none;">★ HOT RUSH ★</div>
        <div class="hmi-bar-track" data-role="bartrack" style="display:none;"><div class="hmi-bar-fill" data-role="bar"></div></div>
      `;
      this.hmiLayer.appendChild(el);
      this.flexoPlates.push(el);

      const chev = document.createElement('div');
      chev.className = 'hmi-rf-chevron';
      chev.textContent = '⬇';
      chev.style.display = 'none';
      this.hmiLayer.appendChild(chev);
      this.rfChevrons.push(chev);
    }

    // 6 WIP Inventory HMI Badges
    this.wipBadges = [];
    for (let i = 0; i < 6; i++) {
      const b = document.createElement('div');
      b.className = 'hmi-wip-badge';
      b.textContent = `W${i + 1} • 0/4`;
      this.hmiLayer.appendChild(b);
      this.wipBadges.push(b);
    }

    // Warped '!' Floating Badges Pool
    this.warpedBadges = [];
    for (let i = 0; i < 20; i++) {
      const wb = document.createElement('div');
      wb.className = 'hmi-warped-badge';
      wb.textContent = '!';
      wb.style.display = 'none';
      this.hmiLayer.appendChild(wb);
      this.warpedBadges.push(wb);
    }

    // Floating Popup DOM Pool
    this.popupDomPool = [];
    for (let i = 0; i < 24; i++) {
      const p = document.createElement('div');
      p.className = 'floating-popup';
      p.style.display = 'none';
      this.popupLayer.appendChild(p);
      this.popupDomPool.push(p);
    }
  }

  projectToScreen(wx, wy, wz) {
    this._projVec.set(wx, wy, wz);
    this._projVec.project(this.camera);
    const sx = (this._projVec.x * 0.5 + 0.5) * this.viewportW;
    const sy = (-this._projVec.y * 0.5 + 0.5) * this.viewportH;
    const visible = this._projVec.z < 1.0 && sx > -140 && sx < this.viewportW + 140;
    return { sx, sy, visible };
  }

  setCameraMode(mode) {
    this.camMode = mode === 'follow' ? 'follow' : 'wide';
    try {
      localStorage.setItem('tcart_operator_cam', this.camMode);
    } catch (e) {}
    return this.camMode;
  }

  adjustZoom(factor) {
    this.camZoom = THREE.MathUtils.clamp(this.camZoom * factor, 0.65, 1.3);
    return this.camZoom;
  }

  screenPointToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this._pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this._raycaster.setFromCamera(this._pointerNdc, this.camera);
    if (this._raycaster.ray.intersectPlane(this._floorPlane, this._rayHit)) {
      return { x: this._rayHit.x, z: this._rayHit.z };
    }
    return null;
  }

  screenPointToWorldX(clientX, clientY) {
    const hit = this.screenPointToWorld(clientX, clientY);
    return hit ? hit.x : null;
  }

  // ------------------------------------------------------------------
  // 10. MAIN FRAME UPDATE & RENDER
  // ------------------------------------------------------------------
  render(engine, dt) {
    this.animTime += dt;
    this.rollerAngle += dt * 4.5;

    this._stackCursor = 0;
    this._warpedBadgeCursor = 0;

    this.updateCamera(engine, dt);
    this.updateCorrugatorVisuals(engine, dt);
    this.updateFlexosVisuals(engine, dt);
    this.updateWipVisuals(engine, dt);
    this.updateBalerVisuals(engine);
    this.updateCartVisuals(engine, dt);
    this.updateTransferVisuals(engine);
    this.updateAutoFeederVisuals(engine);
    this.updateParticlesVisuals(engine);

    for (let i = this._stackCursor; i < this.stackPool.length; i++) {
      this.stackPool[i].visible = false;
    }
    for (let i = this._warpedBadgeCursor; i < this.warpedBadges.length; i++) {
      this.warpedBadges[i].style.display = 'none';
    }

    this.updatePopupsProjection(engine);
    this.renderer.render(this.scene, this.camera);
  }

  updateCamera(engine, dt) {
    const aspect = this.aspect || 16 / 9;
    const isWide = aspect >= 1.35;
    const z = this.camZoom || 1.0;

    if (this.camMode === 'wide' && isWide) {
      const targetCamX = THREE.MathUtils.clamp(engine.cart.x * 0.07, -1.5, 1.5);
      this.camX += (targetCamX - this.camX) * Math.min(1, dt * 5);
      const distScale = Math.max(1.0, 1.778 / aspect) * z;
      this.camera.position.set(this.camX, 29 * distScale, 49 * distScale);
      this.camera.lookAt(this.camX * 0.85, 0.4, 1.4);
    } else {
      const targetCamX = THREE.MathUtils.clamp(engine.cart.x, -17, 17);
      this.camX += (targetCamX - this.camX) * Math.min(1, dt * 6);
      const baseH = isWide ? 19.5 : 18.5;
      const baseZ = isWide ? 32.5 : 31.0;
      this.camera.position.set(this.camX, baseH * z, baseZ * z);
      this.camera.lookAt(this.camX, 0.4, 1.2);
    }
  }

  placeWarpedBadge(x, y, z) {
    if (this._warpedBadgeCursor >= this.warpedBadges.length) return;
    const wb = this.warpedBadges[this._warpedBadgeCursor++];
    const p = this.projectToScreen(x, y, z);
    if (p.visible) {
      wb.style.display = 'flex';
      wb.style.transform = `translate3d(${Math.round(p.sx)}px, ${Math.round(p.sy)}px, 0) translate(-50%, -100%)`;
    } else {
      wb.style.display = 'none';
    }
  }

  updateCorrugatorVisuals(engine, dt) {
    if (engine.isShiftRunning && !engine.isPaused && !engine.corrugator.isDryEndStop && engine.corrugator.pausedTimer <= 0) {
      this.textures.kraftWeb.offset.y -= dt * 0.4 * (engine.corrugator.speedMult || 1);
    }

    this.corrDivider.visible = engine.corrugator.isDualKnife;

    const cx = CONFIG.BAYS[0].center;
    const cz = CONFIG.WORLD.STACKER_Z + 0.85;

    if (engine.corrugator.isDualKnife) {
      engine.corrugator.upperQueue.slice(0, 5).forEach((s, idx) => {
        const sx = cx - 0.8;
        const sz = cz - (idx % 3) * 0.45;
        const sy = 0.65 + (idx >= 3 ? 0.68 : idx * 0.02);
        this.borrowStackMesh(s, sx, sy, sz);
        if (s.isWarped) this.placeWarpedBadge(sx, sy + 1.05, sz);
      });
      engine.corrugator.lowerQueue.slice(0, 5).forEach((s, idx) => {
        const sx = cx + 0.8;
        const sz = cz - (idx % 3) * 0.45;
        const sy = 0.65 + (idx >= 3 ? 0.68 : idx * 0.02);
        this.borrowStackMesh(s, sx, sy, sz);
        if (s.isWarped) this.placeWarpedBadge(sx, sy + 1.05, sz);
      });
    } else {
      engine.corrugator.upperQueue.slice(0, 8).forEach((s, idx) => {
        const sx = cx + (idx % 2 === 0 ? -0.45 : 0.45);
        const sz = cz - (Math.floor(idx / 2) % 2) * 0.5;
        const tier = Math.floor(idx / 4);
        const sy = 0.65 + tier * 0.88;
        this.borrowStackMesh(s, sx, sy, sz);
        if (s.isWarped) this.placeWarpedBadge(sx, sy + 1.05, sz);
      });
    }

    const p = this.projectToScreen(cx, 3.35, CONFIG.WORLD.STACKER_Z);
    if (!p.visible) {
      this.corrPlate.style.display = 'none';
      return;
    }
    this.corrPlate.style.display = 'block';
    this.corrPlate.style.transform = `translate3d(${Math.round(p.sx)}px, ${Math.round(p.sy)}px, 0) translate(-50%, -100%)`;

    const qCount = engine.corrugator.upperQueue.length + engine.corrugator.lowerQueue.length;
    const qEl = this.corrPlate.querySelector('[data-role="qcount"]');
    qEl.textContent = `Q: ${qCount}/${engine.corrugator.maxCapacity}`;
    qEl.className = `hmi-status ${engine.corrugator.isDryEndStop ? 'wash' : 'need'}`;
    qEl.style.color = engine.corrugator.isDryEndStop ? '#f87171' : engine.corrugator.isCreepSpeed ? '#fbbf24' : '#fde047';

    // Lineup preview pills (3 base, up to 5 with Smart Dry-End Scheduler; blue REQ ring when manual)
    const maxLineup = engine.corrugator.maxLineupSize || 3;
    const lineupEl = this.corrPlate.querySelector('[data-role="lineup"]');
    const lineupHtml = engine.corrugator.upcomingLineup.slice(0, maxLineup).map((item) => {
      if (item.isWarped) return `<span class="grade-pill grade-warped">!</span>`;
      const reqCls = item.isManualReq ? ' is-req' : '';
      return `<span class="grade-pill grade-${item.grade.code}${reqCls}">${item.grade.code}</span>`;
    }).join(' ');
    if (lineupEl._lastHtml !== lineupHtml) {
      lineupEl._lastHtml = lineupHtml;
      lineupEl.innerHTML = lineupHtml;
    }

    // Show only unlocked grade request buttons [+K][+D][+W][+X]
    this.corrPlate.querySelectorAll('.corr-req-btn').forEach((btn) => {
      const g = CONFIG.BOARD_GRADES[btn.dataset.grade];
      btn.style.display = (g && g.minShift <= engine.shiftNumber) ? 'inline-flex' : 'none';
    });

    const cycleRatio = Math.min(100, Math.round((engine.corrugator.cycleTimer / (engine.corrugator.cycleDuration || 8)) * 100));
    this.corrPlate.querySelector('[data-role="bar"]').style.width = `${cycleRatio}%`;

    const alertEl = this.corrPlate.querySelector('[data-role="alert"]');
    if (engine.corrugator.pausedTimer > 0) {
      alertEl.style.display = 'block';
      alertEl.className = 'corrugator-alert creep';
      alertEl.textContent = `KNIFE (${Math.ceil(engine.corrugator.pausedTimer)}s)`;
    } else if (engine.corrugator.isDryEndStop) {
      alertEl.style.display = 'block';
      alertEl.className = 'corrugator-alert stop';
      alertEl.textContent = 'DRY-END STOP!';
    } else if (engine.corrugator.isCreepSpeed) {
      alertEl.style.display = 'block';
      alertEl.className = 'corrugator-alert creep';
      const rem = Math.max(0, (engine.corrugator.creepBuffer || CONFIG.CORRUGATOR.CREEP_SPEED_BUFFER) - engine.corrugator.creepTimer);
      alertEl.textContent = `CREEP (${rem.toFixed(1)}s)`;
    } else {
      alertEl.style.display = 'none';
    }
  }

  updateFlexosVisuals(engine, dt) {
    for (let i = 0; i < 6; i++) {
      const f = engine.flexos[i];
      const view = this.flexoViews[i];
      const plate = this.flexoPlates[i];
      const chev = this.rfChevrons[i];

      if (!f.isUnlocked) {
        view.body.material = this.mat.flexoLocked;
        view.lockBarrier.visible = true;
        view.hopperStack.visible = false;
        view.hopperRing.visible = false;
        view.shipGroup.visible = false;
        view.trailerGroup.visible = false;
        view.rushRing.visible = false;
        view.andonMat.color.set('#334155');
        view.andonMat.emissive.set('#000000');
        plate.style.display = 'none';
        chev.style.display = 'none';
        continue;
      }

      view.body.material = this.mat.flexoTeal;
      view.lockBarrier.visible = false;
      view.shipGroup.visible = true;
      view.trailerGroup.visible = true;

      const shipMats = this.textures.boardMaterials[f.requiredGrade.code] || this.textures.boardMaterials.K;
      const loadedCount = f.trailerPallets || 0;
      view.trailerPalletMeshes.forEach((pm, pIdx) => {
        pm.visible = f.trailerPulloutAnim === 0 && pIdx < loadedCount;
        if (pm.visible && pm.material !== shipMats) pm.material = shipMats;
      });
      if (f.trailerPulloutAnim > 0) {
        view.trailerGroup.position.z = -4.35 - Math.sin(f.trailerPulloutAnim * Math.PI) * 1.85;
      } else {
        view.trailerGroup.position.z = -4.35;
      }

      if (engine.isShiftRunning && !engine.isPaused && (f.state === 'RUNNING' || f.state === 'LOW_HOPPER')) {
        const spinMult = (f.isRush ? 2.0 : 1.0) * (engine.flexoSpeedMult || 1.0) * (engine.isPeakMode ? CONFIG.PEAK_MODE.SPEED_MULT : 1.0);
        view.inkCyl1.rotation.x += dt * 7.5 * spinMult;
        view.inkCyl2.rotation.x -= dt * 7.5 * spinMult;
      }

      const hopperCapSheets = f.maxHopper * f.requiredGrade.stackSheets;
      const fillRatio = Math.max(0, Math.min(1, f.hopperSheets / hopperCapSheets));
      if (fillRatio > 0.01) {
        view.hopperStack.visible = true;
        const hScale = Math.max(0.12, fillRatio * 1.65);
        view.hopperStack.scale.set(1, hScale, 1);
        view.hopperStack.position.y = 0.45 + (0.64 * hScale) * 0.5;
        const mats = this.textures.boardMaterials[f.requiredGrade.code] || this.textures.boardMaterials.K;
        if (view.hopperStack.material !== mats) view.hopperStack.material = mats;
      } else {
        view.hopperStack.visible = false;
      }

      if (f.palletSlideAnim > 0) {
        view.shipGroup.position.z = -2.6 - Math.sin(f.palletSlideAnim * Math.PI) * 1.1;
      } else {
        view.shipGroup.position.z = -2.6;
      }
      if (view.bundledBoxes.material !== shipMats) view.bundledBoxes.material = shipMats;

      // Andon Light State (Gold pulse on Active Rush!)
      let andonHex = '#4ade80';
      let lit = true;
      if (f.isRush) {
        lit = Math.sin(this.animTime * 12) > -0.2;
        andonHex = '#facc15';
      } else if (f.state === 'JAMMED') {
        lit = Math.sin(this.animTime * 16) > 0;
        andonHex = lit ? '#ef4444' : '#f59e0b';
      } else if (f.state === 'CHANGEOVER') {
        andonHex = '#38bdf8';
      } else if (f.state === 'STARVED') {
        andonHex = '#ef4444';
      } else if (f.state === 'LOW_HOPPER') {
        lit = Math.sin(this.animTime * 10) > 0;
        andonHex = '#f59e0b';
      }
      view.andonMat.color.set(andonHex);
      view.andonMat.emissive.set(andonHex);
      view.andonMat.emissiveIntensity = lit ? 1.8 : 0.25;

      // Gold Hot Rush Spotlight Ring
      view.rushRing.visible = f.isRush;
      if (f.isRush && view.rushRingMat) {
        view.rushRingMat.opacity = 0.55 + 0.35 * Math.sin(this.animTime * 10);
      }

      const totalJobSheets = f.orderTotalStacks * f.requiredGrade.stackSheets;
      const orderSheetsRemaining = Math.max(0, totalJobSheets - f.boxesFedInJob);
      const sheetsStillNeeded = Math.max(0, orderSheetsRemaining - f.hopperSheets);
      const stacksNeeded = Math.ceil(sheetsStillNeeded / f.requiredGrade.stackSheets);
      const isOrderDone = f.state !== 'CHANGEOVER' && f.state !== 'JAMMED' && stacksNeeded === 0;

      const rfMatch = engine.hasRfScanner &&
        stacksNeeded > 0 &&
        f.state !== 'CHANGEOVER' &&
        engine.cart.stacks.some(s => s.grade.code === f.requiredGrade.code && !s.isWarped);

      view.hopperRing.visible = isOrderDone || rfMatch;
      if (view.hopperRing.visible) {
        view.hopperRingMat.opacity = rfMatch ? (0.45 + 0.5 * Math.abs(Math.sin(this.animTime * 8))) : 0.78;
      }

      const proj = this.projectToScreen(f.center, 3.65, CONFIG.WORLD.FLEXO_Z);
      if (!proj.visible) {
        plate.style.display = 'none';
      } else {
        plate.style.display = 'block';
        plate.style.transform = `translate3d(${Math.round(proj.sx)}px, ${Math.round(proj.sy)}px, 0) translate(-50%, -100%)`;
        plate.className = `hmi-plate flexo-plate${isOrderDone ? ' order-done' : ''}${f.state === 'JAMMED' ? ' is-jammed' : ''}${f.isRush ? ' is-rush' : ''}`;

        const stEl = plate.querySelector('[data-role="status"]');
        if (f.state === 'CHANGEOVER') {
          stEl.className = 'hmi-status wash';
          stEl.textContent = `WASH ${f.changeoverTimer.toFixed(1)}s`;
        } else if (f.state === 'JAMMED') {
          stEl.className = 'hmi-status jam';
          stEl.textContent = 'JAM! [E]';
        } else if (stacksNeeded === 0) {
          const speedMult = (engine.flexoSpeedMult || 1.0) * (engine.isPeakMode ? CONFIG.PEAK_MODE.SPEED_MULT : 1.0);
          const baseRate = CONFIG.FLEXO.BOXES_PER_SEC_BASE * (1 + (engine.shiftNumber - 1) * 0.04) * speedMult;
          const effectiveRate = baseRate * (f.isRush ? CONFIG.RUSH.SPEED_MULTIPLIER : 1);
          const estSecLeft = Math.max(1, Math.ceil(orderSheetsRemaining / effectiveRate));
          stEl.className = 'hmi-status done';
          stEl.textContent = `FULL ${estSecLeft}s`;
        } else {
          stEl.className = 'hmi-status need';
          stEl.textContent = `NEED: ${stacksNeeded}`;
        }

        const runEl = plate.querySelector('[data-role="run"]');
        runEl.className = `grade-pill grade-${f.requiredGrade.code}`;
        runEl.textContent = f.requiredGrade.code;

        const nxtCode = (f.nextGrade || f.requiredGrade).code;
        const nxtEl = plate.querySelector('[data-role="nxt"]');
        nxtEl.className = `grade-pill grade-${nxtCode}`;
        nxtEl.textContent = nxtCode;

        const rushTag = plate.querySelector('[data-role="rush"]');
        if (f.isRush) {
          rushTag.style.display = 'block';
          rushTag.textContent = `★ HOT RUSH: ${stacksNeeded > 0 ? stacksNeeded + '×' + f.requiredGrade.code : 'CONVERTING'} • ${Math.ceil(f.rushTimer)}s ★`;
        } else {
          rushTag.style.display = 'none';
        }

        const barTrack = plate.querySelector('[data-role="bartrack"]');
        const barFill = plate.querySelector('[data-role="bar"]');
        if (f.state === 'CHANGEOVER') {
          barTrack.style.display = 'block';
          barFill.className = 'hmi-bar-fill wash';
          const pct = 100 - Math.min(100, Math.round((f.changeoverTimer / (engine.changeoverDuration || 8)) * 100));
          barFill.style.width = `${pct}%`;
        } else if (f.state === 'JAMMED') {
          barTrack.style.display = 'block';
          barFill.className = 'hmi-bar-fill jam';
          const holdReq = engine.jamFixHoldTime || CONFIG.CART.JAM_FIX_HOLD_TIME;
          const pct = engine.cart.activeBay === f.id
            ? Math.min(100, Math.round((engine.cart.jamFixTimer / holdReq) * 100))
            : 0;
          barFill.style.width = `${pct}%`;
        } else {
          barTrack.style.display = 'none';
        }
      }

      if (rfMatch) {
        const hp = this.projectToScreen(f.center, 1.85 + Math.sin(this.animTime * 8) * 0.25, CONFIG.WORLD.HOPPER_Z);
        if (hp.visible) {
          chev.style.display = 'block';
          chev.style.transform = `translate3d(${Math.round(hp.sx)}px, ${Math.round(hp.sy)}px, 0) translate(-50%, -100%)`;
        } else {
          chev.style.display = 'none';
        }
      } else {
        chev.style.display = 'none';
      }
    }
  }

  updateWipVisuals(engine, dt) {
    // Physical conveyor lengths per capacity (4 -> z=2.2..7.5, 6 -> z=2.2..10.0, 8 -> z=2.2..12.5)
    const lengthByCap = { 4: 5.3, 6: 7.8, 8: 10.3 };
    const rollersCountByCap = { 4: 10, 6: 15, 8: 20 };

    let rIdx = 0;
    for (let i = 0; i < this.wipRollerPositions.length; i++) {
      const rp = this.wipRollerPositions[i];
      const lane = engine.wipLanes[rp.laneIdx];
      const activeRollers = rollersCountByCap[lane.capacity] || 10;

      if (rp.rollerIdx < activeRollers) {
        this._dummy.position.set(rp.x, rp.y, rp.z);
        this._dummy.rotation.set(lane.isUnlocked ? this.rollerAngle : 0, 0, Math.PI / 2);
        this._dummy.scale.set(1, 1, 1);
      } else {
        this._dummy.position.set(rp.x, -10, rp.z);
        this._dummy.scale.set(0, 0, 0);
      }
      this._dummy.updateMatrix();
      this.wipRollerInst.setMatrixAt(rIdx++, this._dummy.matrix);
    }
    this.wipRollerInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < 6; i++) {
      const lane = engine.wipLanes[i];
      const view = this.wipViews[i];
      const badge = this.wipBadges[i];

      const laneLen = lengthByCap[lane.capacity] || 5.3;
      const centerZ = 2.25 + laneLen * 0.5;
      view.sideChannels.forEach((ch) => {
        ch.scale.z = laneLen;
        ch.position.z = centerZ;
      });
      view.yellowRails.forEach((yr) => {
        yr.scale.z = laneLen;
        yr.position.z = centerZ;
      });
      view.backStop.position.z = 2.25 + laneLen + 0.05;

      view.lockBarrier.visible = !lane.isUnlocked;

      if (!lane.isUnlocked) {
        badge.style.display = 'none';
        continue;
      }

      // Smooth LIFO sliding animation for every stored stack in this lane!
      lane.stacks.forEach((s, slotIdx) => {
        const targetZ = CONFIG.WORLD.WIP_SLOT_Z[Math.min(slotIdx, CONFIG.WORLD.WIP_SLOT_Z.length - 1)];
        if (s._visZ === undefined) s._visZ = targetZ;
        s._visZ += (targetZ - s._visZ) * Math.min(1, dt * 14);

        this.borrowStackMesh(s, lane.center, 0.44, s._visZ);
        if (s.isWarped) this.placeWarpedBadge(lane.center, 1.45, s._visZ);
      });

      // Project crisp WIP Inventory HMI badge at aisle edge (z = +2.05)
      const wp = this.projectToScreen(lane.center, 0.5, 2.05);
      if (wp.visible) {
        badge.style.display = 'block';
        const cnt = lane.stacks.length;
        const cap = lane.capacity;
        if (cnt === 0) {
          badge.className = 'hmi-wip-badge';
          badge.textContent = `W${lane.id} • 0/${cap}`;
        } else {
          const firstCode = lane.stacks[0].isWarped ? '!' : lane.stacks[0].grade.code;
          const allSame = lane.stacks.every(st => (st.isWarped ? '!' : st.grade.code) === firstCode);
          const seqHtml = lane.stacks.slice(0, 6).map((st, sIdx) => {
            const frontCls = sIdx === 0 ? ' is-front' : '';
            if (st.isWarped) return `<span class="grade-pill grade-warped${frontCls}">!</span>`;
            return `<span class="grade-pill grade-${st.grade.code}${frontCls}">${st.grade.code}</span>`;
          }).join('');
          const overflow = cnt > 6 ? `+${cnt - 6}` : '';
          badge.className = `hmi-wip-badge ${(allSame && firstCode !== '!') ? 'wip-organized' : 'wip-mixed'}`;
          badge.innerHTML = `W${lane.id} ${seqHtml}${overflow} <span class="wip-cap">(${cnt}/${cap})</span>`;
        }
        badge.style.transform = `translate3d(${Math.round(wp.sx)}px, ${Math.round(wp.sy)}px, 0) translate(-50%, -50%)`;
      } else {
        badge.style.display = 'none';
      }
    }
  }

  updateBalerVisuals(engine) {
    if (engine.baler.isCrushing) {
      const slam = Math.sin(engine.baler.ramAnim * Math.PI);
      this.balerRam.position.y = 2.05 - slam * 1.15;
    } else {
      this.balerRam.position.y = 2.05;
    }
  }

  updateCartVisuals(engine, dt) {
    this.cartGroup.position.x = engine.cart.x;

    this.wheelAngle -= (engine.cart.vx * dt) / 0.22;
    for (let i = 0; i < this.cartWheels.length; i++) {
      this.cartWheels[i].rotation.z = this.wheelAngle;
    }

    const rollerSpin = engine.cart.transferAnim ? dt * 16 : 0;
    this.cartRollers.forEach((r) => {
      if (r.userData.twinOnly) {
        r.visible = engine.cart.twinBed;
      }
      if (rollerSpin > 0) r.rotation.y += rollerSpin;
    });

    this.twinExtGroup.visible = engine.cart.twinBed;
    this.cartBumperR.position.x = engine.cart.twinBed ? 3.25 : 1.65;
    this.beamR.position.x = engine.cart.twinBed ? 5.0 : 3.4;
    if (this.cartHeadLightR) this.cartHeadLightR.position.x = engine.cart.twinBed ? 3.4 : 1.8;

    if (engine.cart.twinBed) {
      const aActive = engine.cart.activeBed === 0;
      this.bedAMat.color.set(aActive ? '#38bdf8' : '#334155');
      this.bedAMat.emissive.set(aActive ? '#38bdf8' : '#1e293b');
      this.bedBMat.color.set(!aActive ? '#38bdf8' : '#334155');
      this.bedBMat.emissive.set(!aActive ? '#38bdf8' : '#1e293b');
    }

    if (engine.cart.vx < -0.5) {
      this.laserFan.position.x = -1.75;
      this.laserFan.rotation.z = Math.PI;
      this.laserFan.visible = true;
    } else if (engine.cart.vx > 0.5) {
      this.laserFan.position.x = engine.cart.twinBed ? 3.35 : 1.75;
      this.laserFan.rotation.z = 0;
      this.laserFan.visible = true;
    } else {
      this.laserFan.visible = false;
    }

    const targetLean = THREE.MathUtils.clamp(-engine.cart.ax * 0.003, -0.18, 0.18);
    this.opTorso.rotation.z += (targetLean - this.opTorso.rotation.z) * Math.min(1, dt * 10);

    if (engine.cart.stacks.length > 0) {
      const bed0X = engine.cart.x + 0.42;
      this.borrowStackMesh(engine.cart.stacks[0], bed0X, 0.76, CONFIG.WORLD.RAIL_Z);
      if (engine.cart.stacks[0].isWarped) {
        this.placeWarpedBadge(bed0X, 1.82, CONFIG.WORLD.RAIL_Z);
      }
    }
    if (engine.cart.twinBed && engine.cart.stacks.length > 1) {
      const bed1X = engine.cart.x + 2.32;
      this.borrowStackMesh(engine.cart.stacks[1], bed1X, 0.76, CONFIG.WORLD.RAIL_Z);
      if (engine.cart.stacks[1].isWarped) {
        this.placeWarpedBadge(bed1X, 1.82, CONFIG.WORLD.RAIL_Z);
      }
    }

    if (engine.cart.targetX !== null) {
      this.targetRing.visible = true;
      this.targetRing.position.x = engine.cart.targetX;
      const pulse = 0.85 + 0.15 * Math.sin(this.animTime * 10);
      this.targetRing.scale.set(pulse, pulse, 1);
    } else {
      this.targetRing.visible = false;
    }
  }

  updateTransferVisuals(engine) {
    const anim = engine.cart.transferAnim;
    if (!anim || !anim.stack) return;

    const p = anim.progress;
    const ease = 1 - Math.pow(1 - p, 2);
    const sx = THREE.MathUtils.lerp(anim.fromX, anim.toX, ease);
    const sy = THREE.MathUtils.lerp(anim.fromY, anim.toY, ease) + Math.sin(p * Math.PI) * 0.18;
    const sz = THREE.MathUtils.lerp(anim.fromZ, anim.toZ, ease);

    this.borrowStackMesh(anim.stack, sx, sy, sz);
    if (anim.stack.isWarped) {
      this.placeWarpedBadge(sx, sy + 1.05, sz);
    }
  }

  // Smooth Cross-Bay Auto-Feeder AGV Path (WIP aisle -> under-rail X glide -> Target Flexo Hopper)
  updateAutoFeederVisuals(engine) {
    if (!engine.autoFeeder.unlocked) {
      this.agvGroup.visible = false;
      return;
    }

    this.agvGroup.visible = true;
    if (engine.autoFeeder.status === 'transferring') {
      const srcBay = CONFIG.BAYS[engine.autoFeeder.sourceBay];
      const dstBay = CONFIG.BAYS[engine.autoFeeder.targetBay];
      const p = engine.autoFeeder.progress;

      let curX = srcBay.center;
      let curZ = CONFIG.WORLD.WIP_SLOT_Z[0];

      if (p < 0.25) {
        // Pull out to under-rail track z = +1.55
        const sub = p / 0.25;
        curZ = THREE.MathUtils.lerp(CONFIG.WORLD.WIP_SLOT_Z[0], 1.55, sub);
      } else if (p < 0.65) {
        // Glide horizontally across bays along recessed under-rail track
        const sub = (p - 0.25) / 0.40;
        curX = THREE.MathUtils.lerp(srcBay.center, dstBay.center, sub);
        curZ = 1.55;
      } else {
        // Feed straight north into target Flexo hopper
        const sub = (p - 0.65) / 0.35;
        curX = dstBay.center;
        curZ = THREE.MathUtils.lerp(1.55, CONFIG.WORLD.HOPPER_Z, sub);
      }

      this.agvGroup.position.set(curX, 0, curZ);

      if (engine.autoFeeder.stack) {
        this.borrowStackMesh(engine.autoFeeder.stack, curX, 0.34, curZ);
      }
    } else {
      this.agvGroup.position.set(CONFIG.BAYS[1].center - 1.35, 0, 1.85);
    }
  }

  updateParticlesVisuals(engine) {
    const active = engine.particles;
    for (let i = 0; i < this.particlePool.length; i++) {
      const m = this.particlePool[i];
      if (i < active.length) {
        const pt = active[i];
        m.visible = true;
        m.position.set(pt.x, pt.y, pt.z);
        const s = pt.size * Math.max(0.25, pt.life / pt.maxLife);
        m.scale.set(s, s, s);
        m.material.color.set(pt.color);
      } else {
        m.visible = false;
      }
    }
  }

  updatePopupsProjection(engine) {
    const popups = engine.popups;
    for (let i = 0; i < this.popupDomPool.length; i++) {
      const el = this.popupDomPool[i];
      if (i < popups.length) {
        const p = popups[i];
        const proj = this.projectToScreen(p.x, p.y, p.z);
        if (proj.visible) {
          el.style.display = 'block';
          el.textContent = p.text;
          el.style.color = p.color;
          const alpha = Math.min(1, p.life / (p.maxLife * 0.45));
          el.style.opacity = alpha.toFixed(2);
          el.style.transform = `translate3d(${Math.round(proj.sx)}px, ${Math.round(proj.sy)}px, 0) translate(-50%, -100%)`;
        } else {
          el.style.display = 'none';
        }
      } else {
        el.style.display = 'none';
      }
    }
  }
}
