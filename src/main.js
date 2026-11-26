// main.js - Bootstrapper, Three.js Scene Integration, Input, Raycast Tap-a-Bay & 60 FPS Loop

import { CONFIG } from './config.js';
import * as Audio from './audio.js';
import { SimulationEngine } from './engine.js';
import { FactoryScene } from './scene.js';
import { UIManager } from './ui.js';

window.addEventListener('DOMContentLoaded', () => {
  // 0. Register Offline PWA Service Worker safely on HTTP/HTTPS
  if ('serviceWorker' in navigator && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then((reg) => {
        console.log('T-Cart 3D Service Worker active, scope:', reg.scope);
      })
      .catch((err) => {
        console.warn('Service Worker registration skipped:', err);
      });
  }

  // 1. One-time iOS Safari & Mobile Audio Unlock
  const unlockAudio = () => {
    Audio.initAudio();
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true, once: true });
  window.addEventListener('touchstart', unlockAudio, { passive: true, once: true });
  window.addEventListener('touchend', unlockAudio, { passive: true, once: true });
  window.addEventListener('keydown', unlockAudio, { passive: true, once: true });

  // 2. Initialize WebGL 3D Scene, Simulation Engine & SCADA UI
  const canvas = document.getElementById('webgl-canvas');
  const hmiLayer = document.getElementById('hmi-overlay-layer');
  const popupLayer = document.getElementById('popup-overlay-layer');

  const engine = new SimulationEngine();
  const scene = new FactoryScene(canvas, hmiLayer, popupLayer, {
    onRequestGrade: (code) => {
      engine.requestCorrugatorGrade(code);
    }
  });
  const ui = new UIManager(engine, scene, {
    onStartShift: (shiftNum) => {
      engine.startShift(shiftNum);
    }
  });

  engine.onShiftComplete = (stats) => {
    ui.showSummary(stats);
  };

  let needsImmediateRender = true;
  window.addEventListener('resize', () => {
    scene.resize();
    needsImmediateRender = true;
  });
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      scene.resize();
      needsImmediateRender = true;
    }, 100);
  });

  // 3. Keyboard Input (Continuous Movement + e.repeat Suppressed Actions)
  const inputState = {
    left: false,
    right: false,
    fix: false
  };

  window.addEventListener('keydown', (e) => {
    Audio.initAudio();
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      inputState.left = true;
      return;
    }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      inputState.right = true;
      return;
    }
    if (e.code === 'KeyE') {
      inputState.fix = true;
      return;
    }

    if (e.repeat) return;

    switch (e.code) {
      case 'ArrowUp':
      case 'KeyW':
        if (engine.isShiftRunning && !engine.isPaused) {
          engine.handleActionUp();
        }
        break;

      case 'ArrowDown':
      case 'KeyS':
        if (engine.isShiftRunning && !engine.isPaused) {
          engine.handleActionDown();
        }
        break;

      case 'Space':
        e.preventDefault();
        if (engine.isShiftRunning && !engine.isPaused) {
          engine.handleActionSpace();
        }
        break;

      case 'KeyQ':
        if (engine.isShiftRunning && !engine.isPaused) {
          engine.handleActionSwap();
        }
        break;

      case 'Digit1':
      case 'Numpad1':
        if (engine.isShiftRunning && !engine.isPaused) engine.requestCorrugatorGrade('K');
        break;

      case 'Digit2':
      case 'Numpad2':
        if (engine.isShiftRunning && !engine.isPaused) engine.requestCorrugatorGrade('D');
        break;

      case 'Digit3':
      case 'Numpad3':
        if (engine.isShiftRunning && !engine.isPaused) engine.requestCorrugatorGrade('W');
        break;

      case 'Digit4':
      case 'Numpad4':
        if (engine.isShiftRunning && !engine.isPaused) engine.requestCorrugatorGrade('X');
        break;

      case 'KeyP':
      case 'Escape':
        if (engine.isShiftRunning) {
          ui.togglePause();
        }
        break;

      case 'KeyM':
        ui.handleToggleMute();
        break;
    }
  });

  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        inputState.left = false;
        break;
      case 'ArrowRight':
      case 'KeyD':
        inputState.right = false;
        break;
      case 'KeyE':
        inputState.fix = false;
        break;
    }
  });

  // 4. Visibility Change: Silence Rail Hum & Auto-Pause on Tab Hide / App Switch
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      Audio.stopRailHum();
      if (engine.isShiftRunning && !engine.isPaused) {
        ui.togglePause();
      }
    } else {
      Audio.initAudio();
    }
  });

  // 5. Three.js 3D Raycast Tap-a-Bay Auto-Drive + Spatial Smart Action + Pinch/Wheel Zoom
  canvas.addEventListener('pointerdown', (e) => {
    Audio.initAudio();
    if (!engine.isShiftRunning || engine.isPaused) return;

    const clientX = e.clientX ?? (e.touches && e.touches[0] ? e.touches[0].clientX : null);
    const clientY = e.clientY ?? (e.touches && e.touches[0] ? e.touches[0].clientY : null);
    if (clientX === null || clientY === null) return;

    const hit = scene.screenPointToWorld(clientX, clientY);
    if (!hit) return;

    const nearest = engine.getNearestBay(hit.x);
    if (nearest) {
      const alreadyThere = Math.abs(engine.cart.x - nearest.center) <= CONFIG.MAGNETIC_SNAP_DISTANCE && Math.abs(engine.cart.vx) < 0.8;
      if (alreadyThere) {
        engine.cart.targetX = nearest.center;
        engine.cart.pendingTapZ = null;
        engine.handleSmartTapAction(nearest.id, hit.z);
      } else {
        engine.cart.targetX = nearest.center;
        engine.cart.pendingTapZ = hit.z;
      }
    }
  });

  canvas.addEventListener('wheel', (e) => {
    if (!engine.isShiftRunning || engine.isPaused) return;
    e.preventDefault();
    scene.adjustZoom(e.deltaY > 0 ? 1.07 : 0.93);
  }, { passive: false });

  let pinchStartDist = null;
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
    }
  }, { passive: true });
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchStartDist) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const curDist = Math.hypot(dx, dy);
      if (curDist > 20) {
        const ratio = pinchStartDist / curDist;
        scene.adjustZoom(ratio);
        pinchStartDist = curDist;
      }
    }
  }, { passive: true });
  canvas.addEventListener('touchend', () => {
    pinchStartDist = null;
  }, { passive: true });

  // 6. Portrait Rotate Warning Dismissal
  const btnRotateDismiss = document.getElementById('btn-rotate-dismiss');
  if (btnRotateDismiss) {
    btnRotateDismiss.addEventListener('click', () => {
      document.body.classList.add('dismiss-rotate');
    });
  }
  if (window.matchMedia) {
    window.matchMedia('(orientation: landscape)').addEventListener('change', (e) => {
      if (e.matches) {
        document.body.classList.remove('dismiss-rotate');
      }
    });
  }

  // 7. Mobile Touch Controls & Top Bar Toggle
  const touchControls = document.getElementById('touch-controls');
  const quickTouchBtn = document.getElementById('quick-touch-btn');

  const setTouchVisible = (show) => {
    if (!touchControls) return;
    touchControls.classList.toggle('visible', show);
    document.body.classList.toggle('touch-visible', show);
  };

  const isTouchDevice = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);
  if (isTouchDevice) {
    setTouchVisible(true);
  }

  if (quickTouchBtn && touchControls) {
    quickTouchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willShow = !touchControls.classList.contains('visible');
      setTouchVisible(willShow);
    });
  }

  const touchRefs = setupTouchControls(engine, inputState);

  // 8. 60 FPS Main Simulation & WebGL Render Loop
  let lastTime = performance.now();
  let idleRenderTimer = 0.25;

  function gameLoop(currentTime) {
    const rawDt = currentTime ? (currentTime - lastTime) / 1000 : 0.016;
    lastTime = currentTime || performance.now();
    const clampedDt = (typeof rawDt === 'number' && !isNaN(rawDt) && rawDt > 0)
      ? Math.min(rawDt, 0.05)
      : 0.016;

    engine.update(clampedDt, inputState);
    ui.updateLiveHud(engine);

    if (touchRefs.btnSwap) {
      touchRefs.btnSwap.style.display = engine.cart.twinBed ? '' : 'none';
    }
    if (touchRefs.btnJam) {
      touchRefs.btnJam.classList.toggle('pulse-jam', engine.isAtJammedFlexo());
    }

    const isActivelyPlaying = engine.isShiftRunning && !engine.isPaused;
    if (isActivelyPlaying || needsImmediateRender) {
      needsImmediateRender = false;
      idleRenderTimer = 0;
      scene.render(engine, clampedDt);
    } else {
      // Throttle background WebGL renders behind Title / Summary / Pause modals to save battery & GPU
      idleRenderTimer += clampedDt;
      if (idleRenderTimer >= 0.25) {
        idleRenderTimer = 0;
        scene.render(engine, clampedDt);
      }
    }

    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);

  // Debug handle for live testing & inspection
  window.GAME_DEBUG = {
    engine,
    scene,
    ui,
    Audio,
    CONFIG
  };
});

function setupTouchControls(engine, inputState) {
  const btnLeft = document.getElementById('btn-left');
  const btnRight = document.getElementById('btn-right');
  const btnFeed = document.getElementById('btn-feed');
  const btnStore = document.getElementById('btn-store');
  const btnPull = document.getElementById('btn-pull');
  const btnJam = document.getElementById('btn-jam');
  const btnSwap = document.getElementById('btn-swap');

  function bindContinuous(btn, keyProp) {
    if (!btn) return;
    const start = (e) => {
      e.preventDefault();
      Audio.initAudio();
      inputState[keyProp] = true;
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (err) {}
    };
    const end = (e) => {
      e.preventDefault();
      inputState[keyProp] = false;
      try {
        btn.releasePointerCapture(e.pointerId);
      } catch (err) {}
    };
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointerleave', end);
    btn.addEventListener('pointercancel', end);
  }

  bindContinuous(btnLeft, 'left');
  bindContinuous(btnRight, 'right');
  bindContinuous(btnJam, 'fix');

  if (btnFeed) {
    btnFeed.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Audio.initAudio();
      if (engine.isShiftRunning && !engine.isPaused) {
        engine.handleActionUp();
      }
    });
  }

  if (btnStore) {
    btnStore.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Audio.initAudio();
      if (engine.isShiftRunning && !engine.isPaused) {
        engine.handleActionDown();
      }
    });
  }

  if (btnPull) {
    btnPull.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Audio.initAudio();
      if (engine.isShiftRunning && !engine.isPaused) {
        engine.handleActionSpace();
      }
    });
  }

  if (btnSwap) {
    btnSwap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Audio.initAudio();
      if (engine.isShiftRunning && !engine.isPaused) {
        engine.handleActionSwap();
      }
    });
  }

  return { btnSwap, btnJam };
}
