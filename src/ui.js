// ui.js - SCADA Top HUD, Contextual Bottom Ticker, Graphics Quality & Modal Management

import { CONFIG } from './config.js';
import * as Audio from './audio.js';

export class UIManager {
  constructor(engine, scene, callbacks) {
    this.engine = engine;
    this.scene = scene;
    this.callbacks = callbacks || {};

    this.previousScreenBeforeShop = 'title';
    this.previousScreenBeforeRecords = 'title';
    this._hudCache = {};

    this.cacheDomElements();
    this.bindEvents();
    this.syncSoundLabels();
    this.syncGraphicsLabels();
    this.syncCameraLabels();
    this.syncModeLabels();
    this.updateSaveStatus();
  }

  cacheDomElements() {
    this.modalTitle = document.getElementById('modal-title');
    this.modalSummary = document.getElementById('modal-summary');
    this.modalShop = document.getElementById('modal-shop');
    this.modalPause = document.getElementById('modal-pause');
    this.modalRecords = document.getElementById('modal-records');

    this.btnStartGame = document.getElementById('btn-start-game');
    this.btnContinueGame = document.getElementById('btn-continue-game');
    this.btnOpenShopTitle = document.getElementById('btn-open-shop-title');
    this.btnOpenRecordsTitle = document.getElementById('btn-open-records');
    this.btnResetSave = document.getElementById('btn-reset-save');
    this.btnTitleGfx = document.getElementById('btn-title-gfx');
    this.btnTitleMode = document.getElementById('btn-title-mode');
    this.saveStatusText = document.getElementById('save-status');

    this.summaryShiftTitle = document.getElementById('summary-shift-title');
    this.statBoxesShipped = document.getElementById('stat-boxes-shipped');
    this.statGrossRev = document.getElementById('stat-gross-rev');
    this.statJobBonuses = document.getElementById('stat-job-bonuses');
    this.statRushCompleted = document.getElementById('stat-rush-completed');
    this.statRushBonuses = document.getElementById('stat-rush-bonuses');
    this.statCampaignBonuses = document.getElementById('stat-campaign-bonuses');
    this.statBalerBonuses = document.getElementById('stat-baler-bonuses');
    this.statDowntimePen = document.getElementById('stat-downtime-pen');
    this.statBacklogPen = document.getElementById('stat-backlog-pen');
    this.statNetEarnings = document.getElementById('stat-net-earnings');
    this.statTotalBank = document.getElementById('stat-total-bank');
    this.summaryNewBadges = document.getElementById('summary-new-badges');

    this.oeeGradeBadge = document.getElementById('oee-grade-badge');
    this.statOeeOverall = document.getElementById('stat-oee-overall');
    this.statOeeStatus = document.getElementById('stat-oee-status');
    this.statOeeAvail = document.getElementById('stat-oee-avail');
    this.barOeeAvail = document.getElementById('bar-oee-avail');
    this.statOeePerf = document.getElementById('stat-oee-perf');
    this.barOeePerf = document.getElementById('bar-oee-perf');
    this.statOeeQual = document.getElementById('stat-oee-qual');
    this.barOeeQual = document.getElementById('bar-oee-qual');
    this.oeeBonusBanner = document.getElementById('oee-bonus-banner');

    this.btnOpenRecordsSummary = document.getElementById('btn-open-records-summary');
    this.btnOpenShopSummary = document.getElementById('btn-open-shop-summary');
    this.btnNextShift = document.getElementById('btn-next-shift');

    this.shopCashVal = document.getElementById('shop-cash-val');
    this.shopCatalog = document.getElementById('shop-catalog');
    this.btnCloseShop = document.getElementById('btn-close-shop');

    this.recordsStatsGrid = document.getElementById('records-stats-grid');
    this.recordsBadgesGrid = document.getElementById('records-badges-grid');
    this.btnCloseRecords = document.getElementById('btn-close-records');

    this.btnResumeGame = document.getElementById('btn-resume-game');
    this.btnPauseShop = document.getElementById('btn-pause-shop');
    this.btnPauseGfx = document.getElementById('btn-pause-gfx');
    this.btnToggleSound = document.getElementById('btn-toggle-sound');
    this.btnQuitTitle = document.getElementById('btn-quit-title');

    this.quickCamBtn = document.getElementById('quick-cam-btn');
    this.quickGfxBtn = document.getElementById('quick-gfx-btn');
    this.quickMuteBtn = document.getElementById('quick-mute-btn');
    this.quickPauseBtn = document.getElementById('quick-pause-btn');

    // Live SCADA HUD elements
    this.hudShiftNum = document.getElementById('hud-shift-num');
    this.hudClock = document.getElementById('hud-clock');
    this.hudCash = document.getElementById('hud-cash');
    this.hudOee = document.getElementById('hud-oee');
    this.hudBacklogSlots = document.getElementById('hud-backlog-slots');
    this.hudWipStock = document.getElementById('hud-wip-stock');
    this.campaignPill = document.getElementById('campaign-pill');

    this.eventBanner = document.getElementById('event-banner');
    this.eventBannerTitle = document.getElementById('event-banner-title');
    this.eventBannerDesc = document.getElementById('event-banner-desc');
    this.bayPrompt = document.getElementById('bay-prompt');
  }

  bindEvents() {
    this.btnStartGame.addEventListener('click', () => {
      Audio.initAudio();
      const data = this.engine.saveData;
      const hasProgress = data && (data.shiftNumber > 1 || data.cash > 0 || Object.values(data.upgrades || {}).some(v => v > 0));

      if (hasProgress && !this._confirmNewShiftArmed) {
        this._confirmNewShiftArmed = true;
        this.btnStartGame.textContent = 'CONFIRM FRESH SHIFT 1?';
        clearTimeout(this._confirmNewShiftTimer);
        this._confirmNewShiftTimer = setTimeout(() => {
          this._confirmNewShiftArmed = false;
          this.btnStartGame.textContent = 'START NEW SHIFT';
        }, 3000);
        return;
      }

      if (hasProgress) {
        this._confirmNewShiftArmed = false;
        this.btnStartGame.textContent = 'START NEW SHIFT';
        clearTimeout(this._confirmNewShiftTimer);
        this.engine.resetSaveData();
        this.syncModeLabels();
      }

      this.hideAllModals();
      if (this.callbacks.onStartShift) {
        this.callbacks.onStartShift(1);
      }
    });

    this.btnContinueGame.addEventListener('click', () => {
      Audio.initAudio();
      this.hideAllModals();
      const shiftToRun = this.engine.saveData ? (this.engine.saveData.shiftNumber || 1) : 1;
      if (this.callbacks.onStartShift) {
        this.callbacks.onStartShift(shiftToRun);
      }
    });

    this.btnOpenShopTitle.addEventListener('click', () => {
      Audio.initAudio();
      this.previousScreenBeforeShop = 'title';
      this.openShop();
    });

    this.btnResetSave.addEventListener('click', () => {
      if (!this._confirmResetArmed) {
        this._confirmResetArmed = true;
        this.btnResetSave.textContent = 'CLICK AGAIN TO RESET';
        clearTimeout(this._confirmResetTimer);
        this._confirmResetTimer = setTimeout(() => {
          this._confirmResetArmed = false;
          this.btnResetSave.textContent = 'RESET DATA';
        }, 3000);
        return;
      }
      this._confirmResetArmed = false;
      this.btnResetSave.textContent = 'RESET DATA';
      clearTimeout(this._confirmResetTimer);
      this.engine.resetSaveData();
      this.syncModeLabels();
      this.updateSaveStatus();
    });

    this.btnOpenShopSummary.addEventListener('click', () => {
      this.previousScreenBeforeShop = 'summary';
      this.openShop();
    });

    this.btnNextShift.addEventListener('click', () => {
      this.hideAllModals();
      const nextShiftNum = this.engine.shiftNumber + 1;
      if (this.callbacks.onStartShift) {
        this.callbacks.onStartShift(nextShiftNum);
      }
    });

    this.btnCloseShop.addEventListener('click', () => {
      this.modalShop.classList.remove('active');
      if (this.previousScreenBeforeShop === 'title') {
        this.modalTitle.classList.add('active');
        this.updateSaveStatus();
      } else if (this.previousScreenBeforeShop === 'summary') {
        this.modalSummary.classList.add('active');
        if (this.statTotalBank) {
          this.statTotalBank.textContent = `$${this.engine.cash.toFixed(2)}`;
        }
      } else if (this.previousScreenBeforeShop === 'pause') {
        this.modalPause.classList.add('active');
      }
    });

    this.btnResumeGame.addEventListener('click', () => {
      this.engine.isPaused = false;
      this.modalPause.classList.remove('active');
    });

    this.btnPauseShop.addEventListener('click', () => {
      this.previousScreenBeforeShop = 'pause';
      this.openShop();
    });

    this.btnToggleSound.addEventListener('click', () => {
      this.handleToggleMute();
    });

    this.btnQuitTitle.addEventListener('click', () => {
      Audio.stopRailHum();
      this.engine.isShiftRunning = false;
      this.engine.isPaused = false;
      this.hideAllModals();
      this.modalTitle.classList.add('active');
      this.updateSaveStatus();
    });

    const toggleGfx = () => {
      if (!this.scene) return;
      const nextMode = this.scene.qualityMode === 'high' ? 'perf' : 'high';
      this.scene.setQualityMode(nextMode);
      this.syncGraphicsLabels();
    };

    if (this.quickGfxBtn) this.quickGfxBtn.addEventListener('click', toggleGfx);
    if (this.btnTitleGfx) this.btnTitleGfx.addEventListener('click', toggleGfx);
    if (this.btnPauseGfx) this.btnPauseGfx.addEventListener('click', toggleGfx);

    if (this.quickCamBtn) {
      this.quickCamBtn.addEventListener('click', () => {
        if (!this.scene) return;
        const nextCam = this.scene.camMode === 'wide' ? 'follow' : 'wide';
        this.scene.setCameraMode(nextCam);
        this.syncCameraLabels();
      });
    }

    if (this.btnTitleMode) {
      this.btnTitleMode.addEventListener('click', () => {
        this.engine.setPeakMode(!this.engine.isPeakMode);
        this.syncModeLabels();
      });
    }

    if (this.btnOpenRecordsTitle) {
      this.btnOpenRecordsTitle.addEventListener('click', () => {
        this.previousScreenBeforeRecords = 'title';
        this.openRecords();
      });
    }
    if (this.btnOpenRecordsSummary) {
      this.btnOpenRecordsSummary.addEventListener('click', () => {
        this.previousScreenBeforeRecords = 'summary';
        this.openRecords();
      });
    }
    if (this.btnCloseRecords) {
      this.btnCloseRecords.addEventListener('click', () => {
        if (this.modalRecords) this.modalRecords.classList.remove('active');
        if (this.previousScreenBeforeRecords === 'summary') {
          this.modalSummary.classList.add('active');
        } else {
          this.modalTitle.classList.add('active');
        }
      });
    }

    this.quickMuteBtn.addEventListener('click', () => {
      this.handleToggleMute();
    });

    this.quickPauseBtn.addEventListener('click', () => {
      if (this.engine.isShiftRunning) {
        this.togglePause();
      }
    });
  }

  syncGraphicsLabels() {
    if (!this.scene) return;
    const isHigh = this.scene.qualityMode === 'high';
    if (this.quickGfxBtn) {
      this.quickGfxBtn.textContent = isHigh ? 'HD' : 'PERF';
      this.quickGfxBtn.title = `Graphics Quality: ${isHigh ? 'HIGH' : 'PERFORMANCE'}`;
      this.quickGfxBtn.classList.toggle('perf-mode', !isHigh);
    }
    if (this.btnTitleGfx) {
      this.btnTitleGfx.textContent = `GRAPHICS: ${isHigh ? 'HIGH' : 'PERF'}`;
    }
    if (this.btnPauseGfx) {
      this.btnPauseGfx.textContent = `GRAPHICS: ${isHigh ? 'HIGH' : 'PERF'}`;
    }
  }

  syncCameraLabels() {
    if (!this.scene || !this.quickCamBtn) return;
    const isFollow = this.scene.camMode === 'follow';
    this.quickCamBtn.textContent = isFollow ? 'ZOOM' : 'WIDE';
    this.quickCamBtn.title = `Camera Mode: ${isFollow ? 'FOLLOW CART' : 'FULL PLANT WIDE'} (Pinch/Wheel to zoom)`;
    this.quickCamBtn.classList.toggle('cam-follow', isFollow);
  }

  syncModeLabels() {
    if (!this.btnTitleMode) return;
    const isPeak = !!this.engine.isPeakMode;
    this.btnTitleMode.textContent = isPeak ? 'MODE: PEAK (+35%)' : 'MODE: STANDARD';
    this.btnTitleMode.classList.toggle('is-peak', isPeak);
  }

  syncSoundLabels() {
    const muted = Audio.getMuteState();
    this.quickMuteBtn.textContent = muted ? '🔇' : '🔊';
    this.btnToggleSound.textContent = muted ? 'SOUND: MUTED [M]' : 'SOUND: ON [M]';
  }

  handleToggleMute() {
    Audio.initAudio();
    Audio.toggleMute();
    this.syncSoundLabels();
  }

  togglePause() {
    if (!this.engine.isShiftRunning) return;
    this.engine.isPaused = !this.engine.isPaused;
    if (this.engine.isPaused) {
      Audio.stopRailHum();
      this.modalPause.classList.add('active');
    } else {
      this.modalPause.classList.remove('active');
    }
  }

  hideAllModals() {
    this.modalTitle.classList.remove('active');
    this.modalSummary.classList.remove('active');
    this.modalShop.classList.remove('active');
    this.modalPause.classList.remove('active');
    if (this.modalRecords) this.modalRecords.classList.remove('active');
  }

  updateLiveHud(engine) {
    const shiftStr = String(engine.shiftNumber);
    if (this._hudCache.shift !== shiftStr) {
      this._hudCache.shift = shiftStr;
      this.hudShiftNum.textContent = shiftStr;
    }

    if (this._hudCache.clock !== engine.clockTimeStr) {
      this._hudCache.clock = engine.clockTimeStr;
      this.hudClock.textContent = engine.clockTimeStr;
    }

    const cashStr = `$${engine.cash.toFixed(2)}`;
    if (this._hudCache.cash !== cashStr) {
      this._hudCache.cash = cashStr;
      this.hudCash.textContent = cashStr;
    }

    const liveOee = engine.getLiveOEE();
    const oeePct = Math.round(liveOee.overall * 100);
    const oeeStr = `${oeePct}%`;
    if (this._hudCache.oee !== oeeStr) {
      this._hudCache.oee = oeeStr;
      this.hudOee.textContent = oeeStr;
      this.hudOee.className = `hud-val tabular ${oeePct >= 80 ? 'text-green' : oeePct >= 65 ? 'text-yellow' : 'text-red'}`;
    }

    // Corrugator Backlog Slots
    const allStacks = [...engine.corrugator.upperQueue, ...engine.corrugator.lowerQueue];
    const maxCap = engine.corrugator.maxCapacity;
    let slotsKey = `${maxCap}:`;
    for (let i = 0; i < maxCap; i++) {
      const s = allStacks[i];
      slotsKey += s ? (s.isWarped ? '!' : s.grade.code) : '_';
    }
    if (this._hudCache.slots !== slotsKey) {
      this._hudCache.slots = slotsKey;
      let html = '';
      for (let i = 0; i < maxCap; i++) {
        const s = allStacks[i];
        if (!s) {
          html += `<div class="backlog-slot"></div>`;
        } else if (s.isWarped) {
          html += `<div class="backlog-slot grade-warped">!</div>`;
        } else {
          html += `<div class="backlog-slot grade-${s.grade.code}">${s.grade.code}</div>`;
        }
      }
      this.hudBacklogSlots.innerHTML = html;
    }

    // Live Plant WIP Stock Counter per unlocked grade
    if (this.hudWipStock) {
      const wipCounts = engine.getWipStockByGrade();
      const unlocked = engine.getUnlockedGrades();
      let wipKey = `${engine.shiftNumber}:`;
      unlocked.forEach((g) => { wipKey += `${g.code}${wipCounts[g.code] || 0}`; });
      if (this._hudCache.wipKey !== wipKey) {
        this._hudCache.wipKey = wipKey;
        this.hudWipStock.innerHTML = unlocked.map((g) => {
          const cnt = wipCounts[g.code] || 0;
          const emptyCls = cnt === 0 ? ' is-empty' : '';
          return `<span class="wip-stock-pill${emptyCls}"><span class="grade-pill grade-${g.code}">${g.code}</span> ${cnt}</span>`;
        }).join('');
      }
    }

    // Live Plant Split-Order Campaign Pill
    if (this.campaignPill) {
      const camp = engine.campaign;
      if (camp && camp.active) {
        const key = `A:${camp.label}:${camp.progress}:${camp.targetBoxes}`;
        if (this._hudCache.campKey !== key) {
          this._hudCache.campKey = key;
          this.campaignPill.className = 'campaign-pill';
          this.campaignPill.textContent = `📦 CAMPAIGN ${camp.label}: ${camp.progress}/${camp.targetBoxes} boxes (+$${camp.bonus})`;
        }
      } else if (camp && camp.completed) {
        if (this._hudCache.campKey !== 'DONE') {
          this._hudCache.campKey = 'DONE';
          this.campaignPill.className = 'campaign-pill is-done';
          this.campaignPill.textContent = `✓ CAMPAIGN COMPLETE (+$${camp.bonus})`;
        }
      } else if (this._hudCache.campKey !== 'NONE') {
        this._hudCache.campKey = 'NONE';
        this.campaignPill.className = 'campaign-pill hidden';
      }
    }

    // Active Hot Rush OR Event Banner
    const rush = engine.hotRush;
    const ev = engine.activeEvent;
    if (rush) {
      document.body.classList.add('has-active-event');
      this.eventBanner.classList.remove('hidden');
      this.eventBanner.classList.add('is-rush');
      const sec = Math.max(0, Math.ceil(rush.timer));
      const titleStr = rush.phase === 'PRE_ALERT'
        ? `⚡ HOT RUSH IN ${sec}s`
        : `★ HOT RUSH LIVE: L${rush.lineId} (${sec}s)`;
      const descStr = rush.phase === 'PRE_ALERT'
        ? `LINE ${rush.lineId} needs ${rush.stacksTotal}× [${rush.grade.code}] — Prep WIP! (+$${rush.bonus})`
        : `Convert ${rush.stacksTotal}× [${rush.grade.code}] at 2× speed! (+$${rush.bonus})`;
      if (this._hudCache.evTitle !== titleStr) {
        this._hudCache.evTitle = titleStr;
        this.eventBannerTitle.textContent = titleStr;
      }
      if (this._hudCache.evDesc !== descStr) {
        this._hudCache.evDesc = descStr;
        this.eventBannerDesc.textContent = descStr;
      }
    } else if (ev) {
      document.body.classList.add('has-active-event');
      this.eventBanner.classList.remove('hidden', 'is-rush');
      const titleStr = `⚡ ${ev.name}`;
      const descStr = `${ev.desc} (${Math.ceil(ev.timer)}s)`;
      if (this._hudCache.evTitle !== titleStr) {
        this._hudCache.evTitle = titleStr;
        this.eventBannerTitle.textContent = titleStr;
      }
      if (this._hudCache.evDesc !== descStr) {
        this._hudCache.evDesc = descStr;
        this.eventBannerDesc.textContent = descStr;
      }
    } else {
      if (this._hudCache.evTitle !== '') {
        this._hudCache.evTitle = '';
        document.body.classList.remove('has-active-event');
        this.eventBanner.classList.add('hidden');
        this.eventBanner.classList.remove('is-rush');
      }
    }

    // Contextual Bottom Bay Prompt
    const bayId = engine.cart.activeBay;
    let prompt = '';
    if (bayId === 0) {
      prompt = engine.corrugator.isDualKnife
        ? '[W] Grab Upper  [S] Grab Lower  [SPACE] Smart Grab'
        : '[W / SPACE] Grab Corrugator Stacker Queue';
    } else if (bayId >= 1 && bayId <= 6) {
      const flexo = engine.flexos[bayId - 1];
      if (flexo && flexo.isUnlocked && flexo.state === 'JAMMED') {
        const holdReq = engine.jamFixHoldTime || CONFIG.CART.JAM_FIX_HOLD_TIME;
        const rem = Math.max(0, holdReq - engine.cart.jamFixTimer).toFixed(1);
        prompt = `⚠️ LINE ${flexo.id} JAMMED! HOLD [E] TO CLEAR JAM (${rem}s)`;
      } else {
        prompt = `[W] Feed Line ${bayId}  [S] Store WIP  [SPACE] Pull WIP`;
      }
    } else if (bayId === 7) {
      const catchAmt = engine.balerCatchBonus || CONFIG.CORRUGATOR.WARPED_BALER_BONUS;
      prompt = `[W / S / SPACE] Dump Stack to Scrap Baler (+$${catchAmt} if Warped)`;
    }

    if (this._hudCache.prompt !== prompt) {
      this._hudCache.prompt = prompt;
      this.bayPrompt.textContent = prompt;
    }
  }

  updateSaveStatus() {
    const data = this.engine.saveData;
    if (data && (data.shiftNumber > 1 || data.cash > 0 || Object.values(data.upgrades || {}).some(v => v > 0))) {
      this.saveStatusText.textContent = `Active Career: Ready for Shift ${data.shiftNumber} • Plant Capital: $${(data.cash || 0).toFixed(2)}`;
      this.btnContinueGame.style.display = 'inline-block';
      this.btnContinueGame.textContent = `CONTINUE SHIFT ${data.shiftNumber}`;
    } else {
      this.saveStatusText.textContent = 'Welcome Operator. Ready to start Shift 1.';
      this.btnContinueGame.style.display = 'none';
    }
  }

  showSummary(stats) {
    this.hideAllModals();
    this.modalSummary.classList.add('active');

    this.summaryShiftTitle.textContent = `SHIFT ${this.engine.shiftNumber} COMPLETED — 14:00 WHISTLE`;

    this.statBoxesShipped.textContent = Math.round(stats.boxesShipped).toLocaleString();
    this.statGrossRev.textContent = `+$${stats.grossRevenue.toFixed(2)}`;
    this.statJobBonuses.textContent = `+$${stats.jobBonuses.toFixed(2)}`;
    if (this.statRushCompleted) {
      this.statRushCompleted.textContent = String(stats.rushOrdersCompleted || 0);
    }
    this.statRushBonuses.textContent = `+$${stats.rushBonuses.toFixed(2)}`;
    if (this.statCampaignBonuses) {
      this.statCampaignBonuses.textContent = `+$${(stats.campaignBonuses || 0).toFixed(2)}`;
    }
    this.statBalerBonuses.textContent = `+$${stats.balerBonuses.toFixed(2)}`;

    const totalDownPen = (stats.downtimePenalty || 0) + (stats.rushMissedPenalty || 0);
    this.statDowntimePen.textContent = `-$${totalDownPen.toFixed(2)}`;
    this.statBacklogPen.textContent = `-$${stats.backlogPenalty.toFixed(2)}`;

    this.statNetEarnings.textContent = `$${stats.netEarnings.toFixed(2)}`;
    this.statTotalBank.textContent = `$${this.engine.cash.toFixed(2)}`;

    const oee = stats.oee;
    this.oeeGradeBadge.textContent = oee.grade;
    this.oeeGradeBadge.className = `grade-badge grade-${oee.grade.toLowerCase()}`;

    const overallPct = Math.round(oee.overall * 100);
    this.statOeeOverall.textContent = `${overallPct}%`;

    const statusMsg = overallPct >= 90 ? 'WORLD CLASS PERFORMANCE' :
                      overallPct >= 80 ? 'EXCELLENT PLANT PRODUCTIVITY' :
                      overallPct >= 70 ? 'STANDARD INDUSTRIAL OUTPUT' :
                      overallPct >= 60 ? 'ACCEPTABLE RUN WITH BOTTLENECKS' : 'CRITICAL STARVATION & BACKLOG';
    this.statOeeStatus.textContent = statusMsg;

    const availPct = Math.round(oee.availability * 100);
    this.statOeeAvail.textContent = `${availPct}%`;
    this.barOeeAvail.style.width = `${availPct}%`;

    const perfPct = Math.round(oee.performance * 100);
    this.statOeePerf.textContent = `${perfPct}%`;
    this.barOeePerf.style.width = `${perfPct}%`;

    const qualPct = Math.round(oee.quality * 100);
    this.statOeeQual.textContent = `${qualPct}%`;
    this.barOeeQual.style.width = `${qualPct}%`;

    const oeeBonusAmt = this.engine.isPeakMode ? CONFIG.PEAK_MODE.OEE_BONUS : CONFIG.OEE.BENCHMARK_BONUS;
    if (oee.bonusAwarded > 0) {
      this.oeeBonusBanner.style.display = 'block';
      this.oeeBonusBanner.style.background = 'rgba(21, 128, 61, 0.25)';
      this.oeeBonusBanner.style.borderColor = '#4ade80';
      this.oeeBonusBanner.style.color = '#dcfce7';
      this.oeeBonusBanner.innerHTML = `🏆 OEE TARGET REACHED (≥80%): <strong>+$${oee.bonusAwarded} CASH BONUS AWARDED!</strong>`;
    } else {
      this.oeeBonusBanner.style.display = 'block';
      this.oeeBonusBanner.style.background = 'rgba(180, 83, 9, 0.25)';
      this.oeeBonusBanner.style.borderColor = '#f59e0b';
      this.oeeBonusBanner.style.color = '#fef3c7';
      this.oeeBonusBanner.innerHTML = `⚠️ OEE TARGET MISSED (&lt;80%): <em>Reach 80% OEE for +$${oeeBonusAmt} bonus.</em>`;
    }

    if (this.summaryNewBadges) {
      if (stats.newBadges && stats.newBadges.length > 0) {
        const names = stats.newBadges
          .map(id => CONFIG.BADGES.find(b => b.id === id))
          .filter(Boolean)
          .map(b => `${b.icon} ${b.name}`)
          .join(' • ');
        this.summaryNewBadges.style.display = 'block';
        this.summaryNewBadges.innerHTML = `🎖️ NEW BADGE UNLOCKED: <strong>${names}</strong>`;
      } else {
        this.summaryNewBadges.style.display = 'none';
      }
    }

    this.btnNextShift.textContent = `START SHIFT ${this.engine.shiftNumber + 1} ➔`;
  }

  openRecords() {
    this.hideAllModals();
    if (this.modalRecords) {
      this.modalRecords.classList.add('active');
      this.refreshRecordsUI();
    }
  }

  refreshRecordsUI() {
    if (!this.recordsStatsGrid || !this.recordsBadgesGrid) return;
    const data = this.engine.saveData || {};
    const c = data.career || this.engine.getDefaultCareerData();
    const statItems = [
      { label: 'Shifts Completed', val: c.shiftsCompleted || 0 },
      { label: 'Lifetime Boxes', val: Math.round(data.careerBoxes || 0).toLocaleString() },
      { label: 'Best OEE Score', val: c.bestOee > 0 ? `${Math.round(c.bestOee * 100)}% (${c.bestOeeGrade})` : '—' },
      { label: 'Best Shift Net', val: `$${(c.bestShiftEarnings || 0).toFixed(2)}` },
      { label: 'Hot Rushes Crushed', val: c.rushesCrushed || 0 },
      { label: 'Campaigns Won', val: c.campaignsWon || 0 },
      { label: 'Trailers & Bales', val: `${c.trailersDispatched || 0} / ${c.balesDispatched || 0}` },
      { label: 'Peak Season Shifts', val: c.peakShiftsWon || 0 }
    ];
    this.recordsStatsGrid.innerHTML = statItems.map(s => `
      <div class="record-stat-box">
        <span>${s.label}</span>
        <strong class="tabular">${s.val}</strong>
      </div>
    `).join('');

    const unlockedSet = new Set(c.unlockedBadges || []);
    this.recordsBadgesGrid.innerHTML = CONFIG.BADGES.map(b => {
      const unlocked = unlockedSet.has(b.id);
      return `
        <div class="badge-card ${unlocked ? 'unlocked' : 'locked'}">
          <div class="badge-icon">${b.icon}</div>
          <div class="badge-info">
            <div class="badge-name">${b.name}</div>
            <div class="badge-desc">${b.desc}</div>
          </div>
          <span class="badge-tag">${unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
        </div>
      `;
    }).join('');
  }

  openShop() {
    this.hideAllModals();
    this.modalShop.classList.add('active');
    this.refreshShopUI();
  }

  refreshShopUI() {
    this.shopCashVal.textContent = `$${this.engine.cash.toFixed(2)}`;
    this.shopCatalog.innerHTML = '';

    CONFIG.UPGRADES.forEach(u => {
      const currentLvl = this.engine.upgrades[u.id] || 0;
      const isMaxed = currentLvl >= u.maxLevel;
      const nextCost = !isMaxed ? u.costs[currentLvl] : null;
      const canAfford = !isMaxed && this.engine.cash >= nextCost;

      const itemCard = document.createElement('div');
      itemCard.className = `shop-item ${isMaxed ? 'maxed' : ''}`;

      itemCard.innerHTML = `
        <div>
          <div class="shop-item-top">
            <span class="shop-item-title">${u.name}</span>
            <span class="shop-item-level">${isMaxed ? 'MAX' : `LVL ${currentLvl}/${u.maxLevel}`}</span>
          </div>
          <p class="shop-item-desc">${u.desc}</p>
          <div class="shop-item-effect">${u.effectText(currentLvl)}</div>
        </div>
        <div class="shop-item-action">
          <span class="shop-item-cost">${isMaxed ? 'MAXED' : `$${nextCost}`}</span>
          <button class="scada-btn primary-btn shop-buy-btn" ${(!canAfford || isMaxed) ? 'disabled' : ''}>
            ${isMaxed ? 'OWNED' : 'BUY'}
          </button>
        </div>
      `;

      const buyBtn = itemCard.querySelector('.shop-buy-btn');
      if (buyBtn && !isMaxed) {
        buyBtn.addEventListener('click', () => {
          const success = this.engine.purchaseUpgrade(u.id);
          if (success) {
            this.refreshShopUI();
          }
        });
      }

      this.shopCatalog.appendChild(itemCard);
    });
  }
}
