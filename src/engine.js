// engine.js - 3D World Simulation, LIFO WIP Inventory, Par-Stock Corrugator, Hot Rush Orders & OEE

import { CONFIG } from './config.js';
import * as Audio from './audio.js';

const STORAGE_KEY = 'tcart_operator_3d_v1';

export class SimulationEngine {
  constructor() {
    this.resetAll();
  }

  resetAll() {
    this.saveData = this.loadSaveData() || this.getDefaultSaveData();
    if (!this.saveData.career) {
      this.saveData.career = this.getDefaultCareerData();
    }

    this.shiftNumber = this.saveData.shiftNumber || 1;
    this.cash = Math.max(0, this.saveData.cash || 0);
    this.upgrades = Object.assign(this.getDefaultUpgrades(), this.saveData.upgrades || {});
    this.isPeakMode = !!this.saveData.isPeakMode;

    this.isShiftRunning = false;
    this.isPaused = false;
    this.shiftTimer = 0;
    this.clockTimeStr = '06:00';

    // T-Cart physics & cargo
    this.cart = {
      x: CONFIG.BAYS[0].center,
      vx: 0,
      ax: 0,
      activeBay: 0,
      isNearBay: true,
      dockedBay: 0,
      twinBed: false,
      activeBed: 0,
      stacks: [],
      transferAnim: null,
      jamFixTimer: 0,
      wrenchAudioTimer: 0,
      targetX: null,
      pendingTapZ: null,
      dockSyncTimer: 0,
      dockSyncLastBay: -1
    };

    // Corrugator Stacker (Bay 0)
    this.corrugator = {
      cycleTimer: 0,
      cycleDuration: CONFIG.CORRUGATOR.BASE_CYCLE_TIME,
      speedMult: 1.0,
      warpReduction: 0,
      creepBuffer: CONFIG.CORRUGATOR.CREEP_SPEED_BUFFER,
      maxLineupSize: 3,
      maxManualRequests: CONFIG.CORRUGATOR.MAX_MANUAL_REQUESTS,
      parStockTarget: CONFIG.CORRUGATOR.PAR_STOCK_TARGET,
      upperQueue: [],
      lowerQueue: [],
      upcomingLineup: [],
      maxCapacity: CONFIG.CORRUGATOR.MAX_QUEUE_CAPACITY,
      isDualKnife: false,
      creepTimer: 0,
      backlogPopupTimer: 0,
      isCreepSpeed: false,
      isDryEndStop: false,
      pausedTimer: 0,
      totalProduced: 0
    };

    this.flexos = [];
    this.initFlexos();

    this.wipLanes = [];
    this.initWipLanes();

    this.baler = {
      ramAnim: 0,
      isCrushing: false,
      baleProgress: 0
    };

    // Smart Cross-Bay Auto-Feeder AGV
    this.autoFeeder = {
      unlocked: false,
      maxBay: 0,
      transferSpeed: CONFIG.AUTO_FEEDER.BASE_TRANSFER_TIME,
      sourceBay: 1,
      targetBay: 1,
      progress: 0,
      status: 'idle',
      stack: null
    };

    this.hotRush = null;
    this.rushSchedule = [];
    this.activeEvent = null;
    this.eventSchedule = [];
    this.campaign = null;
    this.campaignSchedule = null;

    this.shiftStats = this.createEmptyShiftStats();

    this.popups = [];
    this.particles = [];

    this.applyUpgrades();
    this.refillLineup();
  }

  createEmptyShiftStats() {
    return {
      boxesShipped: 0,
      totalBoxesProduced: 0,
      grossRevenue: 0,
      jobBonuses: 0,
      rushOrdersCompleted: 0,
      rushBonuses: 0,
      campaignBonuses: 0,
      campaignsCompleted: 0,
      trailersDispatched: 0,
      balesDispatched: 0,
      balerBonuses: 0,
      downtimePenalty: 0,
      backlogPenalty: 0,
      rushMissedPenalty: 0,
      netEarnings: 0,
      newBadges: [],

      totalLineActiveTime: 0,
      totalDowntime: 0,
      goodStacksFed: 0,
      scrapLosses: 0,
      theoreticalMaxBoxes: 0,

      oee: {
        availability: 1.0,
        performance: 1.0,
        quality: 1.0,
        overall: 1.0,
        grade: 'S',
        gradeColor: '#facc15',
        bonusAwarded: 0
      }
    };
  }

  getDefaultCareerData() {
    return {
      shiftsCompleted: 0,
      bestOee: 0,
      bestOeeGrade: '-',
      bestShiftEarnings: 0,
      totalEarnings: 0,
      rushesCrushed: 0,
      campaignsWon: 0,
      balesDispatched: 0,
      trailersDispatched: 0,
      sRankShifts: 0,
      peakShiftsWon: 0,
      unlockedBadges: []
    };
  }

  getDefaultSaveData() {
    return {
      version: 1,
      shiftNumber: 1,
      cash: 0,
      upgrades: this.getDefaultUpgrades(),
      careerBoxes: 0,
      isPeakMode: false,
      career: this.getDefaultCareerData()
    };
  }

  getDefaultUpgrades() {
    const ups = {};
    CONFIG.UPGRADES.forEach(u => {
      ups[u.id] = 0;
    });
    return ups;
  }

  loadSaveData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (data && data.version === 1) {
        data.career = Object.assign(this.getDefaultCareerData(), data.career || {});
        return data;
      }
    } catch (e) {
      console.warn('Failed to load save data:', e);
    }
    return null;
  }

  persistSaveData(nextShiftNumber = null) {
    try {
      const savedShift = (this.saveData && this.saveData.shiftNumber) ? this.saveData.shiftNumber : this.shiftNumber;
      const targetShift = nextShiftNumber !== null ? nextShiftNumber : (this.isShiftRunning ? this.shiftNumber : savedShift);
      const career = Object.assign(this.getDefaultCareerData(), (this.saveData && this.saveData.career) || {});
      const data = {
        version: 1,
        shiftNumber: targetShift,
        cash: Math.round(this.cash * 100) / 100,
        upgrades: this.upgrades,
        careerBoxes: (this.saveData && typeof this.saveData.careerBoxes === 'number') ? this.saveData.careerBoxes : 0,
        isPeakMode: !!this.isPeakMode,
        career
      };
      this.saveData = data;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('Failed to persist save data:', e);
    }
  }

  resetSaveData() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    this.resetAll();
  }

  applyUpgrades() {
    const speedLvl = this.upgrades.cart_speed || 0;
    this.cart.maxSpeed = CONFIG.CART.BASE_SPEED * (1 + speedLvl * 0.25);
    this.cart.accel = CONFIG.CART.BASE_ACCEL * (1 + speedLvl * 0.25);

    const deckLvl = this.upgrades.roller_deck || 0;
    this.cart.transferTime = Math.max(0.12, CONFIG.CART.BASE_TRANSFER_TIME * (1 - deckLvl * 0.18));

    this.cart.twinBed = (this.upgrades.twin_bed || 0) > 0;

    // Flexo Line Unlocks (0 = 2 unlocked, 1..4 = Lines 3..6)
    const flexoLvl = this.upgrades.unlock_flexo || 0;
    const unlockedFlexos = Math.min(6, 2 + flexoLvl);
    this.flexos.forEach((f, idx) => {
      f.isUnlocked = idx < unlockedFlexos;
    });

    // WIP Roller Lanes (Lanes 1-3 start unlocked on Shift 1! Upgrades unlock 4-6)
    const wipLanesLvl = this.upgrades.wip_lanes || 0;
    const unlockedLanes = Math.min(6, CONFIG.WIP.BASE_UNLOCKED_LANES + wipLanesLvl);
    this.wipLanes.forEach((l, idx) => {
      l.isUnlocked = idx < unlockedLanes;
    });

    // Deepen WIP Storage: 4 -> 6 -> 8 stacks deep
    const wipCapLvl = this.upgrades.wip_capacity || 0;
    const laneCap = CONFIG.WIP.CAPACITIES_BY_LEVEL[Math.min(2, wipCapLvl)] || CONFIG.WIP.BASE_CAPACITY;
    this.wipLanes.forEach(l => {
      l.capacity = laneCap;
    });

    const hopperLvl = this.upgrades.hopper_capacity || 0;
    const hopperCap = CONFIG.FLEXO.BASE_HOPPER_CAPACITY + hopperLvl * CONFIG.FLEXO.HOPPER_CAP_PER_LEVEL;
    this.flexos.forEach(f => {
      f.maxHopper = hopperCap;
    });

    this.hasRfScanner = (this.upgrades.rf_scanner || 0) > 0;

    const autoFeederLvl = this.upgrades.auto_feeder || 0;
    this.autoFeeder.unlocked = autoFeederLvl > 0;
    this.autoFeeder.maxBay = autoFeederLvl === 1 ? 2 : autoFeederLvl === 2 ? 4 : autoFeederLvl === 3 ? 6 : 0;
    this.autoFeeder.transferSpeed = CONFIG.AUTO_FEEDER.BASE_TRANSFER_TIME / Math.pow(CONFIG.AUTO_FEEDER.SPEED_MULTIPLIER_PER_LEVEL, Math.max(0, autoFeederLvl - 1));

    const platesLvl = this.upgrades.quick_plates || 0;
    this.changeoverDuration = Math.max(2.5, CONFIG.FLEXO.CHANGEOVER_TIME_BASE * (1 - platesLvl * 0.20));

    // Phase 1 Flexo / Anti-Jam / Baler / Dock Sync upgrades
    const flexoSpdLvl = this.upgrades.flexo_speed || 0;
    this.flexoSpeedMult = 1 + flexoSpdLvl * 0.20;

    const antiJamLvl = this.upgrades.anti_jam || 0;
    this.jamFixHoldTime = antiJamLvl === 2 ? 0.4 : antiJamLvl === 1 ? 0.8 : CONFIG.CART.JAM_FIX_HOLD_TIME;
    this.antiJamSaveChance = antiJamLvl === 2 ? 0.75 : antiJamLvl === 1 ? 0.40 : 0;

    const balerLvl = this.upgrades.baler_compactor || 0;
    this.balerCatchBonus = CONFIG.CORRUGATOR.WARPED_BALER_BONUS + balerLvl * CONFIG.BALER.WARPED_BONUS_STEP;
    this.balerBalePayout = balerLvl * CONFIG.BALER.BALE_PAYOUT_PER_LEVEL;

    this.dockAutoTransfer = (this.upgrades.dock_auto_transfer || 0) > 0;

    // Dynamic Corrugator Pacing + Corrugator Upgrades
    const corrSpeedLvl = this.upgrades.corr_speed || 0;
    const corrStackerLvl = this.upgrades.corr_stacker || 0;
    const corrSteamLvl = this.upgrades.corr_steam || 0;
    const corrSchedLvl = this.upgrades.corr_scheduler || 0;
    const peakSpeed = this.isPeakMode ? CONFIG.PEAK_MODE.SPEED_MULT : 1.0;

    this.corrugator.speedMult = (1 + corrSpeedLvl * 0.15) * peakSpeed;
    this.corrugator.warpReduction = [0, 0.30, 0.60, 0.85][Math.min(3, corrSteamLvl)] || 0;
    this.corrugator.creepBuffer = CONFIG.CORRUGATOR.CREEP_SPEED_BUFFER + (corrStackerLvl >= 2 ? 3.0 : corrStackerLvl >= 1 ? 1.5 : 0);
    this.corrugator.maxLineupSize = 3 + corrSchedLvl;
    this.corrugator.maxManualRequests = CONFIG.CORRUGATOR.MAX_MANUAL_REQUESTS + corrSchedLvl;
    this.corrugator.parStockTarget = CONFIG.CORRUGATOR.PAR_STOCK_TARGET + corrSchedLvl;

    const shiftScale = Math.pow(CONFIG.CORRUGATOR.CYCLE_SCALE_PER_SHIFT, this.shiftNumber - 1);
    const lineScale = 1 + (unlockedFlexos - 2) * 0.45;
    this.corrugator.cycleDuration = Math.max(
      CONFIG.CORRUGATOR.MIN_CYCLE_TIME,
      (CONFIG.CORRUGATOR.BASE_CYCLE_TIME * shiftScale) / (lineScale * this.corrugator.speedMult)
    );

    this.corrugator.isDualKnife = corrStackerLvl >= 1 || this.shiftNumber >= CONFIG.CORRUGATOR.DUAL_KNIFE_UNLOCK_SHIFT || unlockedFlexos >= 4;
    const baseCap = this.corrugator.isDualKnife
      ? CONFIG.CORRUGATOR.MAX_QUEUE_CAPACITY_DUAL
      : CONFIG.CORRUGATOR.MAX_QUEUE_CAPACITY;
    this.corrugator.maxCapacity = baseCap + corrStackerLvl * 2;
  }

  initFlexos() {
    this.flexos = [];
    for (let i = 0; i < 6; i++) {
      const bay = CONFIG.BAYS[i + 1];
      const initialGrade = this.getRandomUnlockedGrade();
      const nextGrade = this.getRandomNextGrade(initialGrade);
      const orderStacks = Math.floor(Math.random() * (initialGrade.orderStacksMax - initialGrade.orderStacksMin + 1)) + initialGrade.orderStacksMin;

      this.flexos.push({
        id: i + 1,
        bayId: bay.id,
        xMin: bay.xMin,
        xMax: bay.xMax,
        center: bay.center,
        isUnlocked: i < 2,
        state: 'RUNNING',
        requiredGrade: initialGrade,
        nextGrade: nextGrade,
        hopperSheets: initialGrade.stackSheets * 2,
        maxHopper: CONFIG.FLEXO.BASE_HOPPER_CAPACITY,
        orderTotalStacks: orderStacks,
        boxesFedInJob: 0,
        boxesShippedInPallet: 0,
        palletSlideAnim: 0,
        trailerPallets: 0,
        trailerPulloutAnim: 0,
        changeoverTimer: 0,
        graceTimer: 0,
        isRush: false,
        rushTimer: 0,
        rushTotalTime: CONFIG.RUSH.ACTIVE_DURATION,
        rushBonus: 0,
        jammed: false,
        smokeTimer: 0,
        activeTime: 0,
        starvedTime: 0,
        starvedPopupTimer: 0
      });
    }
  }

  initWipLanes() {
    this.wipLanes = [];
    for (let i = 0; i < 6; i++) {
      const bay = CONFIG.BAYS[i + 1];
      this.wipLanes.push({
        id: i + 1,
        bayId: bay.id,
        center: bay.center,
        isUnlocked: i < CONFIG.WIP.BASE_UNLOCKED_LANES,
        capacity: CONFIG.WIP.BASE_CAPACITY,
        stacks: []
      });
    }
  }

  getUnlockedGrades() {
    const grades = CONFIG.BOARD_GRADES;
    return Object.keys(grades)
      .map(k => grades[k])
      .filter(g => g.minShift <= this.shiftNumber);
  }

  getRandomUnlockedGrade() {
    const candidates = this.getUnlockedGrades();
    return candidates[Math.floor(Math.random() * candidates.length)] || CONFIG.BOARD_GRADES.K;
  }

  getRandomNextGrade(currentGrade) {
    const allUnlocked = this.getUnlockedGrades();
    if (allUnlocked.length <= 1) return allUnlocked[0] || CONFIG.BOARD_GRADES.K;
    const others = allUnlocked.filter(g => g.code !== currentGrade.code);
    return others[Math.floor(Math.random() * others.length)] || allUnlocked[0];
  }

  // Aggregate total good stacks stored across all unlocked WIP lanes per grade
  getWipStockByGrade() {
    const counts = { K: 0, D: 0, W: 0, X: 0 };
    this.wipLanes.forEach(lane => {
      if (!lane.isUnlocked) return;
      lane.stacks.forEach(s => {
        if (!s.isWarped && s.grade) {
          counts[s.grade.code] = (counts[s.grade.code] || 0) + 1;
        }
      });
    });
    return counts;
  }

  // Manual Grade Request at Corrugator Bay 0 (buttons [+K][+D][+W][+X] or keys 1/2/3/4)
  requestCorrugatorGrade(gradeCode) {
    if (!this.isShiftRunning || this.isPaused) return false;
    const grade = CONFIG.BOARD_GRADES[gradeCode];
    if (!grade || grade.minShift > this.shiftNumber) return false;

    const maxRequests = this.corrugator.maxManualRequests || CONFIG.CORRUGATOR.MAX_MANUAL_REQUESTS;
    const maxLineup = this.corrugator.maxLineupSize || 3;
    const currentManualCount = this.corrugator.upcomingLineup.filter(s => s.isManualReq).length;
    if (currentManualCount >= maxRequests) {
      this.addPopup(`MAX ${maxRequests} REQUESTS QUEUED`, CONFIG.BAYS[0].center, 3.0, CONFIG.WORLD.STACKER_Z, '#fb923c', 0.9);
      Audio.playWrongGrade();
      return false;
    }

    const reqStack = {
      grade,
      isWarped: false,
      isManualReq: true,
      sheets: grade.stackSheets,
      createdAt: this.shiftTimer
    };

    // Replace the first non-manual item in the lineup so the requested grade shows immediately
    const replaceIdx = this.corrugator.upcomingLineup.findIndex(s => !s.isManualReq);
    if (replaceIdx !== -1) {
      this.corrugator.upcomingLineup[replaceIdx] = reqStack;
    } else if (this.corrugator.upcomingLineup.length < maxLineup) {
      this.corrugator.upcomingLineup.push(reqStack);
    }

    Audio.playRequestClick();
    this.addPopup(`REQ +${grade.code}`, CONFIG.BAYS[0].center, 2.8, CONFIG.WORLD.STACKER_Z, '#38bdf8', 0.8);
    return true;
  }

  refillLineup() {
    const maxLineup = this.corrugator.maxLineupSize || 3;
    while (this.corrugator.upcomingLineup.length < maxLineup) {
      this.corrugator.upcomingLineup.push(this.decideNextCorrugatorStack());
    }
  }

  // Par-Stock Corrugator Director
  decideNextCorrugatorStack() {
    const baseWarpedChance = (this.activeEvent && this.activeEvent.type === 'WARPED_RUN')
      ? CONFIG.CORRUGATOR.WARPED_CHANCE_EVENT
      : CONFIG.CORRUGATOR.WARPED_CHANCE_BASE;
    const warpedChance = baseWarpedChance * (1 - (this.corrugator.warpReduction || 0));

    if (Math.random() < warpedChance) {
      const g = this.getRandomUnlockedGrade();
      return { grade: g, isWarped: true, isManualReq: false, sheets: g.stackSheets, createdAt: this.shiftTimer };
    }

    const floorCounts = { K: 0, D: 0, W: 0, X: 0 };
    const stackCounts = { K: 0, D: 0, W: 0, X: 0 };

    const countStack = (s) => {
      if (!s || s.isWarped || !s.grade) return;
      floorCounts[s.grade.code] = (floorCounts[s.grade.code] || 0) + s.sheets;
      stackCounts[s.grade.code] = (stackCounts[s.grade.code] || 0) + 1;
    };

    this.corrugator.upperQueue.forEach(countStack);
    this.corrugator.lowerQueue.forEach(countStack);
    this.corrugator.upcomingLineup.forEach(countStack);
    this.cart.stacks.forEach(countStack);
    this.wipLanes.forEach(l => { if (l.isUnlocked) l.stacks.forEach(countStack); });
    if (this.cart.transferAnim && this.cart.transferAnim.stack) countStack(this.cart.transferAnim.stack);
    if (this.autoFeeder.stack) countStack(this.autoFeeder.stack);

    // Priority 1: Active Flexo net unmet order demand (lowest hopper first)
    const activeDemands = [];
    this.flexos.forEach(f => {
      if (!f.isUnlocked) return;
      const totalJobSheets = f.orderTotalStacks * f.requiredGrade.stackSheets;
      const remainingNeeded = Math.max(0, totalJobSheets - f.boxesFedInJob - f.hopperSheets);
      const floorStock = floorCounts[f.requiredGrade.code] || 0;
      const netUnmet = remainingNeeded - floorStock;
      const fillRatio = f.hopperSheets / (f.maxHopper * f.requiredGrade.stackSheets);
      activeDemands.push({ flexo: f, grade: f.requiredGrade, netUnmet, fillRatio });
    });

    const unmet = activeDemands.filter(d => d.netUnmet > 0);
    if (unmet.length > 0) {
      unmet.sort((a, b) => a.fillRatio - b.fillRatio);
      const chosen = unmet[0].grade;
      return { grade: chosen, isWarped: false, isManualReq: false, sheets: chosen.stackSheets, createdAt: this.shiftTimer };
    }

    // Priority 2: Incoming or Active Hot Rush Prep
    if (this.hotRush && this.hotRush.grade) {
      const rCode = this.hotRush.grade.code;
      const targetFlexo = this.flexos[this.hotRush.flexoIndex];
      const hopperHave = (targetFlexo && targetFlexo.isRush && targetFlexo.requiredGrade.code === rCode) ? targetFlexo.hopperSheets : 0;
      const totalAvail = (floorCounts[rCode] || 0) + hopperHave;
      const rushNeed = this.hotRush.stacksTotal * this.hotRush.grade.stackSheets;
      if (totalAvail < rushNeed) {
        const chosen = this.hotRush.grade;
        return { grade: chosen, isWarped: false, isManualReq: false, sheets: chosen.stackSheets, createdAt: this.shiftTimer };
      }
    }

    // Priority 3: WIP Par-Stock Building (target 3..5 stacks per unlocked grade, lowest first)
    const wipCounts = this.getWipStockByGrade();
    const unlockedGrades = this.getUnlockedGrades();
    const parTarget = this.corrugator.parStockTarget || CONFIG.CORRUGATOR.PAR_STOCK_TARGET;
    const belowPar = unlockedGrades
      .map(g => ({
        grade: g,
        totalQueued: (wipCounts[g.code] || 0) + (stackCounts[g.code] || 0)
      }))
      .filter(entry => entry.totalQueued < parTarget)
      .sort((a, b) => a.totalQueued - b.totalQueued);

    if (belowPar.length > 0) {
      const chosen = belowPar[0].grade;
      return { grade: chosen, isWarped: false, isManualReq: false, sheets: chosen.stackSheets, createdAt: this.shiftTimer };
    }

    // Fallback: Upcoming NEXT orders
    const nextCandidates = this.flexos
      .filter(f => f.isUnlocked && f.nextGrade)
      .map(f => f.nextGrade);

    if (nextCandidates.length > 0) {
      const chosen = nextCandidates[Math.floor(Math.random() * nextCandidates.length)];
      return { grade: chosen, isWarped: false, isManualReq: false, sheets: chosen.stackSheets, createdAt: this.shiftTimer };
    }

    const fallback = this.getRandomUnlockedGrade();
    return { grade: fallback, isWarped: false, isManualReq: false, sheets: fallback.stackSheets, createdAt: this.shiftTimer };
  }

  startShift(shiftNum = this.shiftNumber) {
    this.shiftNumber = shiftNum;
    this.applyUpgrades();
    this.isShiftRunning = true;
    this.isPaused = false;
    this.shiftTimer = 0;
    this.clockTimeStr = '06:00';

    this.cart.transferAnim = null;
    this.cart.jamFixTimer = 0;
    this.cart.wrenchAudioTimer = 0;
    this.cart.vx = 0;
    this.cart.ax = 0;
    this.cart.targetX = null;
    this.cart.pendingTapZ = null;
    this.cart.dockSyncTimer = 0;
    this.cart.dockSyncLastBay = -1;
    this.cart.x = CONFIG.BAYS[0].center;
    this.cart.activeBay = 0;
    this.cart.dockedBay = 0;
    this.cart.isNearBay = true;
    this.cart.stacks = [];

    this.corrugator.upperQueue = [];
    this.corrugator.lowerQueue = [];
    this.corrugator.upcomingLineup = [];
    this.corrugator.cycleTimer = 0;
    this.corrugator.creepTimer = 0;
    this.corrugator.backlogPopupTimer = 0;
    this.corrugator.isCreepSpeed = false;
    this.corrugator.isDryEndStop = false;
    this.corrugator.pausedTimer = 0;
    this.refillLineup();

    this.wipLanes.forEach(l => {
      l.stacks = [];
    });

    this.autoFeeder.status = 'idle';
    this.autoFeeder.stack = null;
    this.autoFeeder.progress = 0;

    this.hotRush = null;
    this.activeEvent = null;
    this.campaign = null;
    this.campaignSchedule = null;

    this.flexos.forEach(f => {
      if (f.isUnlocked) {
        f.requiredGrade = this.getRandomUnlockedGrade();
        f.nextGrade = this.getRandomNextGrade(f.requiredGrade);
        f.hopperSheets = f.requiredGrade.stackSheets * 2;
        f.orderTotalStacks = Math.floor(Math.random() * (f.requiredGrade.orderStacksMax - f.requiredGrade.orderStacksMin + 1)) + f.requiredGrade.orderStacksMin;
        f.boxesFedInJob = 0;
        f.boxesShippedInPallet = 0;
        f.palletSlideAnim = 0;
        f.trailerPallets = 0;
        f.trailerPulloutAnim = 0;
        f.state = 'RUNNING';
        f.jammed = false;
        f.isRush = false;
        f.rushTimer = 0;
        f.rushTotalTime = CONFIG.RUSH.ACTIVE_DURATION;
        f.rushBonus = 0;
        f.changeoverTimer = 0;
        f.graceTimer = 0;
        f.starvedTime = 0;
        f.starvedPopupTimer = 0;
        f.activeTime = 0;
      }
    });

    this.shiftStats = this.createEmptyShiftStats();
    this.popups = [];
    this.particles = [];
    this.scheduleShiftEvents();

    const modeBadge = this.isPeakMode ? ' [PEAK SEASON!]' : '';
    Audio.playShiftHorn();
    this.addPopup(`SHIFT ${this.shiftNumber} STARTED!${modeBadge}`, 0, 3.2, 0, this.isPeakMode ? '#fb923c' : '#facc15', 2.0);
  }

  setPeakMode(enabled) {
    this.isPeakMode = !!enabled;
    this.applyUpgrades();
    this.persistSaveData();
    return this.isPeakMode;
  }

  scheduleShiftEvents() {
    this.rushSchedule = [];
    this.eventSchedule = [];

    // Guaranteed Hot Rush schedule: 1 on Shifts 1-2 (~08:30-11:30), 2 non-overlapping on Shift 3+ or Peak Mode
    if (this.shiftNumber < 3 && !this.isPeakMode) {
      const preTrigger = 56 + Math.random() * 48;
      this.rushSchedule.push({ triggerTime: preTrigger, fired: false });
    } else {
      const rush1 = 36 + Math.random() * 14;
      const rush2 = 104 + Math.random() * 14;
      this.rushSchedule.push({ triggerTime: rush1, fired: false });
      this.rushSchedule.push({ triggerTime: rush2, fired: false });
    }

    // Plant Split-Order Campaign (Shifts 2+ or Peak Mode)
    if (this.shiftNumber >= CONFIG.CAMPAIGN.MIN_SHIFT || this.isPeakMode) {
      const trig = CONFIG.CAMPAIGN.TRIGGER_TIME_MIN + Math.random() * (CONFIG.CAMPAIGN.TRIGGER_TIME_MAX - CONFIG.CAMPAIGN.TRIGGER_TIME_MIN);
      this.campaignSchedule = { triggerTime: trig, fired: false };
    } else {
      this.campaignSchedule = null;
    }

    // Secondary operational events (never overlapping Hot Rush)
    const numEvents = Math.floor(Math.random() * (CONFIG.EVENTS.MAX_EVENTS_PER_SHIFT - CONFIG.EVENTS.MIN_EVENTS_PER_SHIFT + 1)) + CONFIG.EVENTS.MIN_EVENTS_PER_SHIFT;
    const eventTypes = ['FLEXO_JAM', 'WARPED_RUN', 'KNIFE_CHANGE', 'FATIGUE'];
    let cur = 22;
    for (let i = 0; i < numEvents; i++) {
      const candidateTime = cur + Math.random() * 12;
      // Avoid launching too close to any scheduled rush pre-alert
      const nearRush = this.rushSchedule.some(r => Math.abs(candidateTime - r.triggerTime) < 22 || (candidateTime > r.triggerTime && candidateTime < r.triggerTime + 62));
      if (!nearRush && candidateTime < CONFIG.SHIFT_DURATION - 25) {
        const type = eventTypes[Math.floor(Math.random() * eventTypes.length)];
        this.eventSchedule.push({ triggerTime: candidateTime, type, fired: false });
      }
      cur += 35;
    }
  }

  update(dt, inputState) {
    this.updatePopupsAndParticles(dt);

    if (!this.isShiftRunning || this.isPaused) {
      Audio.updateRailHum(0);
      return;
    }

    this.updateClock(dt);
    this.updateCartPhysics(dt, inputState);
    this.updateDockSync(dt);
    this.updateCorrugator(dt);
    this.updateFlexos(dt);
    this.updateAutoFeeder(dt);
    this.updateBaler(dt);
    this.updateHotRush(dt);
    this.updateCampaign(dt);
    this.updateRandomEvents(dt);

    const speedRatio = Math.abs(this.cart.vx) / (this.cart.maxSpeed || 14);
    Audio.updateRailHum(speedRatio);

    if (this.shiftTimer >= CONFIG.SHIFT_DURATION) {
      this.completeShift();
    }
  }

  updateClock(dt) {
    this.shiftTimer += dt;
    const progress = Math.min(1.0, this.shiftTimer / CONFIG.SHIFT_DURATION);
    const totalHours = CONFIG.START_CLOCK_HOURS + progress * (CONFIG.END_CLOCK_HOURS - CONFIG.START_CLOCK_HOURS);
    const hours = Math.floor(totalHours);
    const minutes = Math.floor((totalHours - hours) * 60);
    this.clockTimeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  updateCartPhysics(dt, input) {
    if (this.cart.transferAnim) {
      this.cart.vx = 0;
      this.cart.ax = 0;
      this.updateTransferAnim(dt);
      return;
    }

    if (input.left || input.right) {
      this.cart.targetX = null;
      this.cart.pendingTapZ = null;
    }

    let moveDir = 0;
    if (input.left) moveDir -= 1;
    if (input.right) moveDir += 1;

    let speedMod = 1.0;
    if (this.activeEvent && this.activeEvent.type === 'FATIGUE') {
      speedMod = 0.85;
    }

    const prevVx = this.cart.vx;

    if (moveDir !== 0) {
      this.cart.vx += moveDir * this.cart.accel * dt;
      const maxSpd = this.cart.maxSpeed * speedMod;
      this.cart.vx = Math.max(-maxSpd, Math.min(maxSpd, this.cart.vx));
    } else if (this.cart.targetX !== null) {
      const diff = this.cart.targetX - this.cart.x;
      if (Math.abs(diff) <= 0.14) {
        this.cart.x = this.cart.targetX;
        this.cart.vx = 0;
        this.cart.targetX = null;
        if (this.cart.pendingTapZ !== null) {
          const tapZ = this.cart.pendingTapZ;
          this.cart.pendingTapZ = null;
          const arrivedBay = this.getNearestBay(this.cart.x);
          if (arrivedBay) {
            this.handleSmartTapAction(arrivedBay.id, tapZ);
          }
        }
      } else {
        const autoDir = Math.sign(diff);
        const maxSpd = this.cart.maxSpeed * speedMod;
        const decelDist = (this.cart.vx * this.cart.vx) / (2 * Math.max(10, CONFIG.CART.FRICTION));
        if (Math.abs(diff) <= Math.max(0.8, decelDist) && Math.sign(this.cart.vx) === autoDir) {
          const sign = Math.sign(this.cart.vx);
          this.cart.vx -= sign * CONFIG.CART.FRICTION * dt;
          if (Math.sign(this.cart.vx) !== sign) this.cart.vx = autoDir * 1.5;
        } else {
          this.cart.vx += autoDir * this.cart.accel * dt;
          this.cart.vx = Math.max(-maxSpd, Math.min(maxSpd, this.cart.vx));
        }
      }
    } else {
      if (Math.abs(this.cart.vx) > 0.35) {
        const sign = Math.sign(this.cart.vx);
        this.cart.vx -= sign * CONFIG.CART.FRICTION * dt;
        if (Math.sign(this.cart.vx) !== sign) {
          this.cart.vx = 0;
        }
      } else {
        this.cart.vx = 0;
      }

      const nearestBay = this.getNearestBay(this.cart.x);
      if (nearestBay) {
        const dist = nearestBay.center - this.cart.x;
        if (Math.abs(dist) <= CONFIG.MAGNETIC_SNAP_DISTANCE && Math.abs(dist) > 0.03) {
          const snapStep = Math.sign(dist) * Math.min(Math.abs(dist), CONFIG.CART.SNAP_SPEED * dt);
          this.cart.x += snapStep;
        }
      }
    }

    this.cart.ax = (this.cart.vx - prevVx) / Math.max(dt, 0.001);
    this.cart.x += this.cart.vx * dt;
    this.cart.x = Math.max(CONFIG.WORLD.CART_MIN_X, Math.min(CONFIG.WORLD.CART_MAX_X, this.cart.x));

    const nearest = this.getNearestBay(this.cart.x);
    if (nearest) {
      this.cart.activeBay = nearest.id;
      this.cart.isNearBay = Math.abs(this.cart.x - nearest.center) <= CONFIG.MAGNETIC_SNAP_DISTANCE;
      this.cart.dockedBay = Math.abs(this.cart.x - nearest.center) <= CONFIG.DOCKED_TOLERANCE ? nearest.id : -1;
    }

    this.updateJamFixing(dt, input);
  }

  getNearestBay(x) {
    let nearest = CONFIG.BAYS[0];
    let minDist = Infinity;
    for (let i = 0; i < CONFIG.BAYS.length; i++) {
      const b = CONFIG.BAYS[i];
      const dist = Math.abs(x - b.center);
      if (dist < minDist) {
        minDist = dist;
        nearest = b;
      }
    }
    return nearest;
  }

  isAtJammedFlexo() {
    if (this.cart.activeBay >= 1 && this.cart.activeBay <= 6) {
      const flexo = this.flexos[this.cart.activeBay - 1];
      return !!(flexo && flexo.isUnlocked && flexo.state === 'JAMMED' && this.cart.isNearBay);
    }
    return false;
  }

  updateJamFixing(dt, input) {
    if (this.cart.activeBay >= 1 && this.cart.activeBay <= 6) {
      const flexo = this.flexos[this.cart.activeBay - 1];
      if (flexo && flexo.isUnlocked && flexo.state === 'JAMMED') {
        if (input.fix) {
          this.cart.jamFixTimer += dt;
          this.cart.wrenchAudioTimer += dt;

          if (this.cart.wrenchAudioTimer >= CONFIG.CART.JAM_AUDIO_THROTTLE) {
            this.cart.wrenchAudioTimer = 0;
            Audio.playWrenchTick();
          }

          if (Math.random() < 0.35) {
            this.addParticle(
              flexo.center + (Math.random() - 0.5) * 1.6,
              1.4 + Math.random() * 0.5,
              CONFIG.WORLD.FLEXO_Z + 1.1,
              '#fde047',
              0.11,
              0.35,
              'spark'
            );
          }

          const holdRequired = this.jamFixHoldTime || CONFIG.CART.JAM_FIX_HOLD_TIME;
          if (this.cart.jamFixTimer >= holdRequired) {
            flexo.state = flexo.hopperSheets > 0 ? 'RUNNING' : 'STARVED';
            flexo.jammed = false;
            this.cart.jamFixTimer = 0;
            this.cart.wrenchAudioTimer = 0;

            if (this.activeEvent && this.activeEvent.type === 'FLEXO_JAM') {
              this.activeEvent = null;
            }

            this.addPopup('JAM CLEARED! 🔧', flexo.center, 3.2, CONFIG.WORLD.FLEXO_Z, '#4ade80', 1.4);
            Audio.playHydraulicHiss();
          }
          return;
        }
      }
    }
    this.cart.jamFixTimer = 0;
    this.cart.wrenchAudioTimer = 0;
  }

  updateTransferAnim(dt) {
    const anim = this.cart.transferAnim;
    if (!anim) return;

    anim.progress += dt / this.cart.transferTime;
    if (anim.progress >= 1.0) {
      anim.progress = 1.0;
      if (anim.onComplete) {
        anim.onComplete();
      }
      this.cart.transferAnim = null;
    }
  }

  updateCorrugator(dt) {
    if (this.corrugator.pausedTimer > 0) {
      this.corrugator.pausedTimer -= dt;
      return;
    }

    const totalQueueCount = this.corrugator.upperQueue.length + this.corrugator.lowerQueue.length;
    const isFull = totalQueueCount >= this.corrugator.maxCapacity;

    if (isFull) {
      this.corrugator.creepTimer += dt;
      const creepGrace = this.corrugator.creepBuffer || CONFIG.CORRUGATOR.CREEP_SPEED_BUFFER;
      if (this.corrugator.creepTimer <= creepGrace) {
        this.corrugator.isCreepSpeed = true;
        this.corrugator.isDryEndStop = false;
      } else {
        this.corrugator.isCreepSpeed = false;
        this.corrugator.isDryEndStop = true;
        const pen = CONFIG.CORRUGATOR.BACKLOG_PENALTY_PER_SEC * dt;
        this.shiftStats.backlogPenalty += pen;
        this.shiftStats.scrapLosses += 0.2 * dt;
        this.cash = Math.max(0, this.cash - pen);

        this.corrugator.backlogPopupTimer = (this.corrugator.backlogPopupTimer || 0) + dt;
        if (this.corrugator.backlogPopupTimer >= 2.0) {
          this.corrugator.backlogPopupTimer = 0;
          this.addPopup('BACKLOG! -$8/s', CONFIG.BAYS[0].center, 3.4, CONFIG.WORLD.STACKER_Z, '#f87171', 1.1);
        }
      }
      return;
    } else {
      this.corrugator.creepTimer = 0;
      this.corrugator.backlogPopupTimer = 0;
      this.corrugator.isCreepSpeed = false;
      this.corrugator.isDryEndStop = false;
    }

    this.corrugator.cycleTimer += dt;
    if (this.corrugator.cycleTimer >= this.corrugator.cycleDuration) {
      this.corrugator.cycleTimer = 0;
      this.produceCorrugatorStack();
    }
  }

  produceCorrugatorStack() {
    this.refillLineup();
    const nextStack = this.corrugator.upcomingLineup.shift();
    nextStack.isManualReq = false; // clear request highlight once cut onto stacker deck
    this.refillLineup();

    if (this.corrugator.isDualKnife && this.corrugator.upperQueue.length > this.corrugator.lowerQueue.length) {
      this.corrugator.lowerQueue.push(nextStack);
    } else {
      this.corrugator.upperQueue.push(nextStack);
    }

    this.corrugator.totalProduced++;
    Audio.playRollerTransfer();
  }

  // Hot Rush Orders (15s Pre-Alert -> 45s Turbo 2x Flexo Sprint)
  triggerHotRushPreAlert() {
    const unlocked = this.flexos.filter(f => f.isUnlocked);
    if (unlocked.length === 0) return;

    const target = unlocked[Math.floor(Math.random() * unlocked.length)];
    const grade = this.getRandomUnlockedGrade();
    const stacksTotal = this.shiftNumber >= 3 ? 4 : 3;
    const bonus = grade.rushBonus + (this.shiftNumber - 1) * 40;

    this.hotRush = {
      phase: 'PRE_ALERT',
      timer: CONFIG.RUSH.PRE_ALERT_DURATION,
      flexoIndex: target.id - 1,
      lineId: target.id,
      grade,
      stacksTotal,
      bonus
    };

    Audio.playRushSiren();
    this.addPopup(`⚡ RUSH IN 15s: L${target.id} (${stacksTotal}×${grade.code})`, target.center, 3.8, CONFIG.WORLD.FLEXO_Z, '#facc15', 2.4);
  }

  activateHotRush() {
    if (!this.hotRush) return;
    const f = this.flexos[this.hotRush.flexoIndex];
    if (!f || !f.isUnlocked) {
      this.hotRush = null;
      return;
    }

    // Bank any partial progress on old order cleanly (zero scrap penalty)
    if (f.boxesFedInJob > 0) {
      const totalOld = Math.max(1, f.orderTotalStacks * f.requiredGrade.stackSheets);
      const ratio = Math.min(1, f.boxesFedInJob / totalOld);
      const prorated = Math.round(f.requiredGrade.completionBonus * ratio);
      if (prorated > 0) {
        this.cash += prorated;
        this.shiftStats.jobBonuses += prorated;
      }
    }

    // Clear jam cleanly if target happened to be jammed
    if (f.state === 'JAMMED') {
      f.jammed = false;
      if (this.activeEvent && this.activeEvent.type === 'FLEXO_JAM') this.activeEvent = null;
    }

    f.isRush = true;
    f.rushTimer = CONFIG.RUSH.ACTIVE_DURATION;
    f.rushTotalTime = CONFIG.RUSH.ACTIVE_DURATION;
    f.rushBonus = this.hotRush.bonus;
    f.requiredGrade = this.hotRush.grade;
    f.nextGrade = this.getRandomNextGrade(f.requiredGrade);
    f.orderTotalStacks = this.hotRush.stacksTotal;
    f.boxesFedInJob = 0;
    f.hopperSheets = 0;
    f.state = 'STARVED';
    f.graceTimer = CONFIG.RUSH.GRACE_DURATION; // 4s initial grace period!
    f.starvedPopupTimer = 0;

    this.hotRush.phase = 'ACTIVE';
    this.hotRush.timer = CONFIG.RUSH.ACTIVE_DURATION;

    Audio.playRushSiren();
    this.addPopup(`★ HOT RUSH LIVE! +$${f.rushBonus} ★`, f.center, 4.0, CONFIG.WORLD.FLEXO_Z, '#facc15', 2.4);
  }

  updateHotRush(dt) {
    if (!this.hotRush) {
      for (let i = 0; i < this.rushSchedule.length; i++) {
        const r = this.rushSchedule[i];
        if (!r.fired && this.shiftTimer >= r.triggerTime) {
          r.fired = true;
          this.triggerHotRushPreAlert();
          break;
        }
      }
      return;
    }

    this.hotRush.timer -= dt;
    if (this.hotRush.phase === 'PRE_ALERT' && this.hotRush.timer <= 0) {
      this.activateHotRush();
    }
  }

  // Laser-Guided Dock Sync (auto-feeds matching Flexos & auto-dumps warped stacks when stopped cleanly)
  updateDockSync(dt) {
    if (!this.dockAutoTransfer) return;

    const bayId = this.cart.dockedBay;
    if (this.cart.transferAnim || bayId < 0 || Math.abs(this.cart.vx) >= 0.25) {
      this.cart.dockSyncTimer = 0;
      if (bayId < 0 || Math.abs(this.cart.vx) >= 0.4) {
        this.cart.dockSyncLastBay = -1;
      }
      return;
    }

    if (this.cart.stacks.length === 0) {
      this.cart.dockSyncTimer = 0;
      return;
    }

    this.cart.dockSyncTimer += dt;
    if (this.cart.dockSyncTimer < 0.25) return;

    this.cart.dockSyncTimer = 0;
    if (bayId >= 1 && bayId <= 6) {
      const f = this.flexos[bayId - 1];
      if (!f || !f.isUnlocked || f.state === 'CHANGEOVER') return;
      const totalJobSheets = f.orderTotalStacks * f.requiredGrade.stackSheets;
      const orderSheetsRemaining = Math.max(0, totalJobSheets - f.boxesFedInJob);
      const hopperCapSheets = f.maxHopper * f.requiredGrade.stackSheets;
      const hasMatch = this.cart.stacks.some(s => !s.isWarped && s.grade.code === f.requiredGrade.code);
      if (hasMatch && f.hopperSheets < orderSheetsRemaining && f.hopperSheets < hopperCapSheets) {
        this.feedToFlexo(bayId - 1);
      }
    } else if (bayId === 7 && this.cart.dockSyncLastBay !== 7) {
      const activeIdx = (this.cart.twinBed && this.cart.stacks.length === 2) ? this.cart.activeBed : 0;
      const stack = this.cart.stacks[activeIdx];
      if (stack && stack.isWarped) {
        this.cart.dockSyncLastBay = 7;
        this.dumpToBaler();
      }
    }
  }

  // Plant Split-Order Campaigns (multi-line production goal)
  updateCampaign(dt) {
    if (!this.campaign && this.campaignSchedule && !this.campaignSchedule.fired && this.shiftTimer >= this.campaignSchedule.triggerTime) {
      this.campaignSchedule.fired = true;
      this.triggerCampaign();
      return;
    }

    if (this.campaign && this.campaign.active) {
      this.campaign.timer -= dt;
      if (this.campaign.timer <= 0) {
        this.campaign.active = false;
        this.addPopup('CAMPAIGN EXPIRED', 0, 3.6, CONFIG.WORLD.SHIPPING_Z, '#94a3b8', 1.5);
      }
    }
  }

  triggerCampaign() {
    const unlocked = this.flexos.filter(f => f.isUnlocked);
    if (unlocked.length < 2) return;

    const shuffled = [...unlocked].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, 2).sort((a, b) => a.id - b.id);
    const targetPallets = unlocked.length >= 4 ? 4 : 3;
    const payMult = this.isPeakMode ? CONFIG.PEAK_MODE.PAYOUT_MULT : 1.0;
    const bonus = Math.round((CONFIG.CAMPAIGN.BONUS_BASE + Math.max(0, this.shiftNumber - 2) * 50) * payMult);

    this.campaign = {
      active: true,
      completed: false,
      lineIds: chosen.map(f => f.id),
      label: `L${chosen[0].id} + L${chosen[1].id}`,
      targetBoxes: targetPallets * CONFIG.FLEXO.BOXES_PER_PALLET,
      progress: 0,
      bonus,
      timer: Math.max(45, (CONFIG.SHIFT_DURATION - 10) - this.shiftTimer)
    };

    Audio.playEventAlert();
    this.addPopup(`📦 CAMPAIGN: ${this.campaign.label} +$${bonus}`, 0, 3.8, CONFIG.WORLD.SHIPPING_Z, '#38bdf8', 2.2);
  }

  updateFlexos(dt) {
    this.flexos.forEach(f => {
      if (!f.isUnlocked) return;

      f.activeTime += dt;
      this.shiftStats.totalLineActiveTime += dt;

      if (f.palletSlideAnim > 0) {
        f.palletSlideAnim += dt * 1.4;
        if (f.palletSlideAnim >= 1.0) f.palletSlideAnim = 0;
      }

      if (f.trailerPulloutAnim > 0) {
        f.trailerPulloutAnim += dt * 0.85;
        if (f.trailerPulloutAnim >= 1.0) f.trailerPulloutAnim = 0;
      }

      // Active Hot Rush Deadline Countdown
      if (f.isRush) {
        f.rushTimer -= dt;
        if (f.rushTimer <= 0) {
          f.isRush = false;
          if (this.hotRush && this.hotRush.flexoIndex === f.id - 1) {
            this.hotRush = null;
          }
          const pen = CONFIG.RUSH.MISSED_PENALTY;
          this.cash = Math.max(0, this.cash - pen);
          this.shiftStats.rushMissedPenalty += pen;
          Audio.playWrongGrade();
          this.addPopup(`RUSH MISSED! -$${pen}`, f.center, 3.8, CONFIG.WORLD.FLEXO_Z, '#f87171', 2.0);
        }
      }

      // 1. CHANGEOVER
      if (f.state === 'CHANGEOVER') {
        f.changeoverTimer -= dt;
        if (f.changeoverTimer <= 0) {
          f.state = f.hopperSheets > 0 ? 'RUNNING' : 'STARVED';
          f.graceTimer = CONFIG.FLEXO.CHANGEOVER_GRACE_TIME;
          this.addPopup(`SETUP COMPLETE: ${f.requiredGrade.code}`, f.center, 3.4, CONFIG.WORLD.FLEXO_Z, '#38bdf8', 1.5);
          Audio.playHydraulicHiss();
        }
        return;
      }

      // Note: theoreticalMaxBoxes scales with base machine speed so 2x Rush still boosts Performance OEE!
      const speedUpgrade = this.flexoSpeedMult || 1.0;
      const peakSpeed = this.isPeakMode ? CONFIG.PEAK_MODE.SPEED_MULT : 1.0;
      const baseDrainRate = CONFIG.FLEXO.BOXES_PER_SEC_BASE * (1 + (this.shiftNumber - 1) * 0.04) * speedUpgrade * peakSpeed;
      this.shiftStats.theoreticalMaxBoxes += baseDrainRate * dt;
      const effectiveDrainRate = f.isRush ? baseDrainRate * CONFIG.RUSH.SPEED_MULTIPLIER : baseDrainRate;

      // 2. JAMMED
      if (f.state === 'JAMMED') {
        f.starvedTime += dt;
        this.shiftStats.totalDowntime += dt;
        f.smokeTimer += dt;
        if (f.smokeTimer >= 0.14) {
          f.smokeTimer = 0;
          this.addParticle(
            f.center + (Math.random() - 0.5) * 1.2,
            2.4,
            CONFIG.WORLD.FLEXO_Z,
            '#94a3b8',
            0.22,
            0.7,
            'smoke'
          );
        }
        return;
      }

      if (f.graceTimer > 0) {
        f.graceTimer -= dt;
      }

      // 3. STARVED
      if (f.hopperSheets <= 0) {
        f.state = 'STARVED';
        if (f.graceTimer <= 0) {
          f.starvedTime += dt;
          this.shiftStats.totalDowntime += dt;
          const pen = CONFIG.FLEXO.STARVED_PENALTY_PER_SEC * dt;
          this.shiftStats.downtimePenalty += pen;
          this.cash = Math.max(0, this.cash - pen);

          f.starvedPopupTimer = (f.starvedPopupTimer || 0) + dt;
          if (f.starvedPopupTimer >= 2.0) {
            f.starvedPopupTimer = 0;
            this.addPopup('STARVED! -$6/s', f.center, 3.3, CONFIG.WORLD.FLEXO_Z, '#f87171', 1.1);
          }
        }
        return;
      }

      f.starvedPopupTimer = 0;

      // 4. RUNNING / LOW HOPPER
      const hopperCapacitySheets = f.maxHopper * f.requiredGrade.stackSheets;
      const fillRatio = f.hopperSheets / hopperCapacitySheets;
      const previousState = f.state;
      f.state = fillRatio < CONFIG.FLEXO.LOW_HOPPER_THRESHOLD ? 'LOW_HOPPER' : 'RUNNING';

      if (previousState === 'RUNNING' && f.state === 'LOW_HOPPER') {
        Audio.playLowHopperBeep();
      }

      const boxesToFeed = effectiveDrainRate * dt;
      f.hopperSheets -= boxesToFeed;
      f.boxesFedInJob += boxesToFeed;
      f.boxesShippedInPallet += boxesToFeed;
      this.shiftStats.totalBoxesProduced += boxesToFeed;

      if (f.boxesShippedInPallet >= CONFIG.FLEXO.BOXES_PER_PALLET) {
        f.boxesShippedInPallet -= CONFIG.FLEXO.BOXES_PER_PALLET;
        f.palletSlideAnim = 0.01;
        this.shipPallet(f);
      }

      const totalJobSheets = f.orderTotalStacks * f.requiredGrade.stackSheets;
      if (f.boxesFedInJob >= totalJobSheets) {
        this.completeFlexoOrder(f);
      }
    });
  }

  shipPallet(flexo) {
    this.shiftStats.boxesShipped += CONFIG.FLEXO.BOXES_PER_PALLET;
    const payMult = this.isPeakMode ? CONFIG.PEAK_MODE.PAYOUT_MULT : 1.0;
    const baseRev = CONFIG.FLEXO.BOXES_PER_PALLET * flexo.requiredGrade.boxValue * payMult;
    const rushMultiplier = flexo.isRush ? 2 : 1;
    const totalRev = Math.round(baseRev * rushMultiplier * 100) / 100;

    this.shiftStats.grossRevenue += totalRev;
    this.cash += totalRev;

    Audio.playCashChime();
    this.addPopup(`+$${totalRev.toFixed(0)} SHIP!`, flexo.center, 3.6, CONFIG.WORLD.SHIPPING_Z, '#fde047', 1.2);

    // Semi-Trailer Dock Pallets & Full Trailer Dispatch
    flexo.trailerPallets = (flexo.trailerPallets || 0) + 1;
    if (flexo.trailerPallets >= CONFIG.TRAILER.PALLETS_PER_LOAD) {
      flexo.trailerPallets = 0;
      flexo.trailerPulloutAnim = 0.01;
      const trailerBonus = Math.round(CONFIG.TRAILER.DISPATCH_BONUS * payMult);
      this.cash += trailerBonus;
      this.shiftStats.jobBonuses += trailerBonus;
      this.shiftStats.trailersDispatched++;
      this.addPopup(`TRAILER FULL! +$${trailerBonus}`, flexo.center, 4.2, CONFIG.WORLD.NORTH_WALL_Z + 1.0, '#38bdf8', 1.8);
    }

    // Plant Split-Order Campaign progress
    if (this.campaign && this.campaign.active && this.campaign.lineIds.includes(flexo.id)) {
      this.campaign.progress = Math.min(this.campaign.targetBoxes, this.campaign.progress + CONFIG.FLEXO.BOXES_PER_PALLET);
      if (this.campaign.progress >= this.campaign.targetBoxes) {
        this.campaign.active = false;
        this.campaign.completed = true;
        this.cash += this.campaign.bonus;
        this.shiftStats.campaignBonuses += this.campaign.bonus;
        this.shiftStats.campaignsCompleted++;
        Audio.playCashChime();
        this.campaign.lineIds.forEach((lid) => {
          const lf = this.flexos[lid - 1];
          if (lf) {
            for (let k = 0; k < 8; k++) {
              this.addParticle(lf.center + (Math.random() - 0.5) * 2, 2.8, CONFIG.WORLD.SHIPPING_Z, '#38bdf8', 0.16, 0.9, 'confetti');
            }
          }
        });
        this.addPopup(`CAMPAIGN WON! +$${this.campaign.bonus}`, 0, 4.1, CONFIG.WORLD.SHIPPING_Z, '#4ade80', 2.4);
      }
    }
  }

  completeFlexoOrder(flexo) {
    const payMult = this.isPeakMode ? CONFIG.PEAK_MODE.PAYOUT_MULT : 1.0;
    if (flexo.isRush) {
      const rushBonus = Math.round((flexo.rushBonus || flexo.requiredGrade.rushBonus) * payMult);
      this.shiftStats.rushOrdersCompleted++;
      this.shiftStats.rushBonuses += rushBonus;
      this.cash += rushBonus;

      flexo.isRush = false;
      flexo.rushTimer = 0;
      if (this.hotRush && this.hotRush.flexoIndex === flexo.id - 1) {
        this.hotRush = null;
      }

      // Celebratory green confetti particles
      for (let i = 0; i < 14; i++) {
        this.addParticle(
          flexo.center + (Math.random() - 0.5) * 2.0,
          2.8 + Math.random() * 0.8,
          CONFIG.WORLD.FLEXO_Z,
          i % 2 === 0 ? '#4ade80' : '#facc15',
          0.16,
          0.9,
          'confetti'
        );
      }

      this.addPopup(`RUSH CRUSHED! +$${rushBonus}`, flexo.center, 4.0, CONFIG.WORLD.FLEXO_Z, '#4ade80', 2.2);
      Audio.playCashChime();
    } else {
      const bonus = Math.round(flexo.requiredGrade.completionBonus * payMult);
      this.shiftStats.jobBonuses += bonus;
      this.cash += bonus;
      this.addPopup(`JOB DONE! +$${bonus}`, flexo.center, 3.8, CONFIG.WORLD.FLEXO_Z, '#4ade80', 1.6);
      Audio.playCashChime();
    }

    flexo.hopperSheets = 0;
    flexo.boxesFedInJob = 0;
    flexo.state = 'CHANGEOVER';
    flexo.changeoverTimer = this.changeoverDuration;

    flexo.requiredGrade = flexo.nextGrade || this.getRandomUnlockedGrade();
    flexo.nextGrade = this.getRandomNextGrade(flexo.requiredGrade);
    flexo.orderTotalStacks = Math.floor(Math.random() * (flexo.requiredGrade.orderStacksMax - flexo.requiredGrade.orderStacksMin + 1)) + flexo.requiredGrade.orderStacksMin;
  }

  // Smart Cross-Bay Auto-Feeder AGV Shuttle (scans ALL unlocked WIP lanes!)
  updateAutoFeeder(dt) {
    if (!this.autoFeeder.unlocked) return;

    if (this.autoFeeder.status === 'idle') {
      for (let b = 1; b <= this.autoFeeder.maxBay; b++) {
        const flexo = this.flexos[b - 1];
        if (!flexo || !flexo.isUnlocked || flexo.state === 'CHANGEOVER' || flexo.state === 'JAMMED') continue;

        const hopperCapacitySheets = flexo.maxHopper * flexo.requiredGrade.stackSheets;
        const totalJobSheets = flexo.orderTotalStacks * flexo.requiredGrade.stackSheets;
        const orderSheetsRemaining = Math.max(0, totalJobSheets - flexo.boxesFedInJob);
        if (flexo.hopperSheets >= orderSheetsRemaining) continue;
        if (flexo.hopperSheets >= hopperCapacitySheets * CONFIG.AUTO_FEEDER.TRIGGER_THRESHOLD) continue;

        // Scan ALL unlocked WIP lanes' front (index 0) stack, preferring same bay first then closest
        let bestLane = null;
        let bestDist = Infinity;
        for (let w = 0; w < this.wipLanes.length; w++) {
          const lane = this.wipLanes[w];
          if (!lane.isUnlocked || lane.stacks.length === 0) continue;
          const front = lane.stacks[0];
          if (front && !front.isWarped && front.grade.code === flexo.requiredGrade.code) {
            const dist = Math.abs(lane.center - flexo.center);
            if (dist < bestDist) {
              bestDist = dist;
              bestLane = lane;
            }
          }
        }

        if (bestLane) {
          this.autoFeeder.status = 'transferring';
          this.autoFeeder.sourceBay = bestLane.bayId;
          this.autoFeeder.targetBay = flexo.bayId;
          this.autoFeeder.progress = 0;
          this.autoFeeder.stack = bestLane.stacks.shift();
          Audio.playRollerTransfer();
          break;
        }
      }
    } else if (this.autoFeeder.status === 'transferring') {
      this.autoFeeder.progress += dt / this.autoFeeder.transferSpeed;
      if (this.autoFeeder.progress >= 1.0) {
        const flexo = this.flexos[this.autoFeeder.targetBay - 1];
        if (flexo && this.autoFeeder.stack) {
          if (flexo.state !== 'CHANGEOVER' && this.autoFeeder.stack.grade.code === flexo.requiredGrade.code) {
            flexo.hopperSheets += this.autoFeeder.stack.sheets;
            this.shiftStats.goodStacksFed++;
            if (flexo.state === 'STARVED') flexo.state = 'RUNNING';
            this.addPopup('AGV AUTO-FED!', flexo.center, 2.5, CONFIG.WORLD.HOPPER_Z, '#38bdf8', 1.0);
            Audio.playHydraulicHiss();
          } else {
            const srcLane = this.wipLanes[this.autoFeeder.sourceBay - 1];
            if (srcLane && srcLane.isUnlocked && srcLane.stacks.length < srcLane.capacity) {
              srcLane.stacks.unshift(this.autoFeeder.stack);
            }
          }
        }
        this.autoFeeder.stack = null;
        this.autoFeeder.status = 'idle';
      }
    }
  }

  updateBaler(dt) {
    if (this.baler.isCrushing) {
      this.baler.ramAnim += dt / CONFIG.BALER.CRUSH_ANIM_DURATION;
      if (Math.random() < 0.45) {
        this.addParticle(
          CONFIG.BAYS[7].center + (Math.random() - 0.5) * 1.4,
          1.4,
          CONFIG.WORLD.BALER_Z + 1.0,
          '#b48350',
          0.14,
          0.45,
          'confetti'
        );
      }
      if (this.baler.ramAnim >= 1.0) {
        this.baler.ramAnim = 0;
        this.baler.isCrushing = false;
      }
    }
  }

  updateRandomEvents(dt) {
    if (!this.activeEvent) {
      if (this.hotRush) return; // Never start secondary event over Hot Rush
      for (let i = 0; i < this.eventSchedule.length; i++) {
        const ev = this.eventSchedule[i];
        if (!ev.fired && this.shiftTimer >= ev.triggerTime) {
          ev.fired = true;
          this.triggerRandomEvent(ev.type);
          break;
        }
      }
    } else {
      this.activeEvent.timer -= dt;
      if (this.activeEvent.timer <= 0) {
        this.addPopup('EVENT CONCLUDED', 0, 3.2, 0, '#4ade80', 1.2);
        this.activeEvent = null;
      }
    }
  }

  triggerRandomEvent(type) {
    Audio.playEventAlert();

    switch (type) {
      case 'FLEXO_JAM': {
        const running = this.flexos.filter(f => f.isUnlocked && !f.isRush && f.state !== 'JAMMED' && f.state !== 'CHANGEOVER');
        if (running.length > 0) {
          const target = running[Math.floor(Math.random() * running.length)];
          if (this.antiJamSaveChance > 0 && Math.random() < this.antiJamSaveChance) {
            this.addPopup(`SENSOR SAVED L${target.id} JAM!`, target.center, 3.5, CONFIG.WORLD.FLEXO_Z, '#4ade80', 1.6);
            for (let k = 0; k < 6; k++) {
              this.addParticle(target.center + (Math.random() - 0.5) * 1.4, 2.1, CONFIG.WORLD.FLEXO_Z + 0.8, '#4ade80', 0.14, 0.5, 'spark');
            }
            break;
          }
          target.state = 'JAMMED';
          target.jammed = true;
          Audio.playJamBuzzer();
          this.activeEvent = {
            type: 'FLEXO_JAM',
            name: `JAM AT LINE ${target.id}!`,
            timer: 30.0,
            desc: `Hold [E] at Bay ${target.id} to clear`
          };
          this.addPopup(`LINE ${target.id} JAMMED!`, target.center, 3.5, CONFIG.WORLD.FLEXO_Z, '#f87171', 2.0);
        }
        break;
      }
      case 'WARPED_RUN': {
        this.activeEvent = {
          type: 'WARPED_RUN',
          name: 'WARPED BOARD RUN!',
          timer: CONFIG.EVENTS.WARPED_RUN_DURATION,
          desc: 'Route bent (!) stacks to Scrap Baler'
        };
        this.addPopup('WARPED BOARD RUN!', CONFIG.BAYS[0].center, 3.6, CONFIG.WORLD.STACKER_Z, '#fb923c', 2.0);
        break;
      }
      case 'KNIFE_CHANGE': {
        this.corrugator.pausedTimer = CONFIG.EVENTS.KNIFE_CHANGE_DURATION;
        this.activeEvent = {
          type: 'KNIFE_CHANGE',
          name: 'KNIFE CHANGE (10s)',
          timer: CONFIG.EVENTS.KNIFE_CHANGE_DURATION,
          desc: 'Stacker paused 10s'
        };
        this.addPopup('KNIFE CHANGE PAUSE', CONFIG.BAYS[0].center, 3.5, CONFIG.WORLD.STACKER_Z, '#38bdf8', 2.0);
        break;
      }
      case 'FATIGUE': {
        this.activeEvent = {
          type: 'FATIGUE',
          name: 'LOW BATTERY',
          timer: CONFIG.EVENTS.FATIGUE_DURATION,
          desc: 'PTC speed -15%'
        };
        this.addPopup('LOW BATTERY (-15% SPD)', this.cart.x, 2.8, 0, '#fb923c', 2.0);
        break;
      }
    }
  }

  // --- ACTIONS (W, S, Space, Q) ---

  handleActionUp() {
    if (this.cart.transferAnim) return;
    const bayId = this.cart.activeBay;
    if (bayId === 0) { this.grabFromStacker('upper'); return; }
    if (bayId >= 1 && bayId <= 6) { this.feedToFlexo(bayId - 1); return; }
    if (bayId === 7) this.dumpToBaler();
  }

  handleActionDown() {
    if (this.cart.transferAnim) return;
    const bayId = this.cart.activeBay;
    if (bayId === 0) { this.grabFromStacker('lower'); return; }
    if (bayId >= 1 && bayId <= 6) { this.depositToWip(bayId - 1); return; }
    if (bayId === 7) this.dumpToBaler();
  }

  handleActionSpace() {
    if (this.cart.transferAnim) return;
    const bayId = this.cart.activeBay;
    if (bayId === 0) { this.grabFromStacker('smart'); return; }
    if (bayId >= 1 && bayId <= 6) { this.pullFromWip(bayId - 1); return; }
    if (bayId === 7) this.dumpToBaler();
  }

  handleActionSwap() {
    if (this.cart.twinBed) {
      this.cart.activeBed = 1 - this.cart.activeBed;
      Audio.playHydraulicHiss();
      this.addPopup(`BED ${this.cart.activeBed === 0 ? 'A' : 'B'} ACTIVE`, this.cart.x, 2.4, 0, '#c084fc', 0.8);
    }
  }

  // Smart Contextual 1-Tap Bay Action (for Mobile / Mouse direct floor tap)
  handleSmartTapAction(bayId, worldZ = 0) {
    if (this.cart.transferAnim || !this.isShiftRunning || this.isPaused) return;
    if (bayId === 0) {
      if (this.corrugator.isDualKnife && worldZ > -1.0 && this.corrugator.lowerQueue.length > 0) {
        this.grabFromStacker('lower');
      } else {
        this.grabFromStacker('upper');
      }
      return;
    }
    if (bayId >= 1 && bayId <= 6) {
      const flexo = this.flexos[bayId - 1];
      if (worldZ < -0.6) {
        if (flexo && flexo.isUnlocked && flexo.state === 'JAMMED') {
          this.addPopup('HOLD [E] / 🔧 FIX!', flexo.center, 2.8, CONFIG.WORLD.FLEXO_Z, '#f87171', 1.0);
        } else {
          this.feedToFlexo(bayId - 1);
        }
      } else if (worldZ > 1.2) {
        if (this.cart.stacks.length === 0) {
          this.pullFromWip(bayId - 1);
        } else {
          this.depositToWip(bayId - 1);
        }
      }
      return;
    }
    if (bayId === 7) {
      this.dumpToBaler();
    }
  }

  grabFromStacker(preference = 'smart') {
    const maxCapacity = this.cart.twinBed ? 2 : 1;
    if (this.cart.stacks.length >= maxCapacity) {
      this.addPopup('CART FULL!', CONFIG.BAYS[0].center, 2.5, 0, '#f87171', 0.8);
      Audio.playWrongGrade();
      return;
    }

    let sourceQueue = null;
    let isLower = false;
    if (preference === 'upper' || !this.corrugator.isDualKnife) {
      sourceQueue = this.corrugator.upperQueue.length > 0 ? this.corrugator.upperQueue : this.corrugator.lowerQueue;
      isLower = (sourceQueue === this.corrugator.lowerQueue);
    } else if (preference === 'lower') {
      sourceQueue = this.corrugator.lowerQueue.length > 0 ? this.corrugator.lowerQueue : this.corrugator.upperQueue;
      isLower = (sourceQueue === this.corrugator.lowerQueue);
    } else {
      const uStack = this.corrugator.upperQueue[0];
      const lStack = this.corrugator.lowerQueue[0];
      if (uStack && lStack) {
        sourceQueue = (uStack.createdAt <= lStack.createdAt) ? this.corrugator.upperQueue : this.corrugator.lowerQueue;
      } else {
        sourceQueue = this.corrugator.upperQueue.length > 0 ? this.corrugator.upperQueue : this.corrugator.lowerQueue;
      }
      isLower = (sourceQueue === this.corrugator.lowerQueue);
    }

    if (!sourceQueue || sourceQueue.length === 0) {
      this.addPopup('STACKER EMPTY', CONFIG.BAYS[0].center, 2.5, 0, '#94a3b8', 0.8);
      return;
    }

    const stack = sourceQueue.shift();
    Audio.playRollerTransfer();
    const deckOffsetX = this.corrugator.isDualKnife ? (isLower ? 0.8 : -0.8) : 0;

    this.cart.transferAnim = {
      fromX: CONFIG.BAYS[0].center + deckOffsetX,
      fromY: 0.9,
      fromZ: CONFIG.WORLD.STACKER_Z + 1.0,
      toX: this.cart.x,
      toY: 0.95,
      toZ: CONFIG.WORLD.RAIL_Z,
      progress: 0,
      stack,
      onComplete: () => {
        this.cart.stacks.push(stack);
        Audio.playHydraulicHiss();
      }
    };
  }

  feedToFlexo(flexoIndex) {
    const flexo = this.flexos[flexoIndex];
    if (!flexo || !flexo.isUnlocked) {
      this.addPopup('LINE LOCKED', this.cart.x, 2.5, -1.5, '#94a3b8', 0.8);
      return;
    }

    if (flexo.state === 'CHANGEOVER') {
      this.addPopup('LINE IN CHANGEOVER', flexo.center, 2.6, CONFIG.WORLD.HOPPER_Z, '#38bdf8', 0.8);
      Audio.playWrongGrade();
      return;
    }

    if (this.cart.stacks.length === 0) {
      this.addPopup('CART EMPTY', this.cart.x, 2.4, 0, '#94a3b8', 0.8);
      return;
    }

    const totalJobSheets = flexo.orderTotalStacks * flexo.requiredGrade.stackSheets;
    const orderSheetsRemaining = Math.max(0, totalJobSheets - flexo.boxesFedInJob);
    if (flexo.hopperSheets >= orderSheetsRemaining) {
      this.addPopup('ORDER FULL — WASH-UP NEXT', flexo.center, 2.7, CONFIG.WORLD.HOPPER_Z, '#fde047', 1.0);
      Audio.playWrongGrade();
      return;
    }

    const hopperCapSheets = flexo.maxHopper * flexo.requiredGrade.stackSheets;
    if (flexo.hopperSheets >= hopperCapSheets) {
      this.addPopup('HOPPER FULL!', flexo.center, 2.7, CONFIG.WORLD.HOPPER_Z, '#f87171', 0.8);
      Audio.playWrongGrade();
      return;
    }

    let stackIndex = 0;
    if (this.cart.twinBed && this.cart.stacks.length === 2) {
      if (this.cart.stacks[1].grade.code === flexo.requiredGrade.code && !this.cart.stacks[1].isWarped) {
        stackIndex = 1;
      }
    }

    const stack = this.cart.stacks[stackIndex];

    if (stack.isWarped) {
      this.addPopup('WARPED BOARD! (REJECT)', flexo.center, 2.7, CONFIG.WORLD.HOPPER_Z, '#f87171', 1.2);
      Audio.playWrongGrade();
      return;
    }

    if (stack.grade.code !== flexo.requiredGrade.code) {
      this.addPopup(`WRONG GRADE! (${flexo.requiredGrade.code} REQ)`, flexo.center, 2.7, CONFIG.WORLD.HOPPER_Z, '#f87171', 1.2);
      Audio.playWrongGrade();
      return;
    }

    this.cart.stacks.splice(stackIndex, 1);
    Audio.playRollerTransfer();

    this.cart.transferAnim = {
      fromX: this.cart.x,
      fromY: 0.95,
      fromZ: CONFIG.WORLD.RAIL_Z,
      toX: flexo.center,
      toY: 0.95,
      toZ: CONFIG.WORLD.HOPPER_Z,
      progress: 0,
      stack,
      onComplete: () => {
        flexo.hopperSheets += stack.sheets;
        this.shiftStats.goodStacksFed++;
        if (flexo.state === 'STARVED') {
          flexo.state = 'RUNNING';
        }
        Audio.playHydraulicHiss();
        this.addPopup(`FED ${stack.grade.code}`, flexo.center, 2.5, CONFIG.WORLD.HOPPER_Z, '#4ade80', 0.9);
      }
    };
  }

  // True LIFO Roller Conveyor Deposit (pushes to aisle Slot 0, shifts existing stacks deeper)
  depositToWip(wipIndex) {
    const lane = this.wipLanes[wipIndex];
    if (!lane || !lane.isUnlocked) {
      this.addPopup('WIP LANE LOCKED', this.cart.x, 2.2, 2.2, '#94a3b8', 0.8);
      return;
    }

    if (this.cart.stacks.length === 0) {
      this.addPopup('CART EMPTY', this.cart.x, 2.4, 0, '#94a3b8', 0.8);
      return;
    }

    if (lane.stacks.length >= lane.capacity) {
      this.addPopup('WIP LANE FULL!', lane.center, 2.2, CONFIG.WORLD.WIP_SLOT_Z[0], '#f87171', 0.8);
      Audio.playWrongGrade();
      return;
    }

    let stackIndex = 0;
    if (this.cart.twinBed && this.cart.stacks.length === 2) {
      stackIndex = this.cart.activeBed;
    }
    const stack = this.cart.stacks.splice(stackIndex, 1)[0];
    Audio.playRollerTransfer();

    const aisleSlotZ = CONFIG.WORLD.WIP_SLOT_Z[0];
    stack._visZ = CONFIG.WORLD.RAIL_Z;

    this.cart.transferAnim = {
      fromX: this.cart.x,
      fromY: 0.95,
      fromZ: CONFIG.WORLD.RAIL_Z,
      toX: lane.center,
      toY: 0.44,
      toZ: aisleSlotZ,
      progress: 0,
      stack,
      onComplete: () => {
        stack._visZ = aisleSlotZ;
        // LIFO unshift: pushes onto index 0 (aisle end), existing stacks smoothly glide 1 slot deeper!
        lane.stacks.unshift(stack);
        Audio.playHydraulicHiss();
        this.addPopup(`STORED ${stack.grade.code}`, lane.center, 2.2, aisleSlotZ, '#38bdf8', 0.9);
      }
    };
  }

  // True LIFO Roller Conveyor Pull (pulls front Slot 0, deeper stacks smoothly advance forward)
  pullFromWip(wipIndex) {
    const lane = this.wipLanes[wipIndex];
    if (!lane || !lane.isUnlocked) {
      this.addPopup('WIP LANE LOCKED', this.cart.x, 2.2, 2.2, '#94a3b8', 0.8);
      return;
    }

    const maxCap = this.cart.twinBed ? 2 : 1;
    if (this.cart.stacks.length >= maxCap) {
      this.addPopup('CART FULL!', this.cart.x, 2.4, 0, '#f87171', 0.8);
      Audio.playWrongGrade();
      return;
    }

    if (lane.stacks.length === 0) {
      this.addPopup('WIP LANE EMPTY', lane.center, 2.2, CONFIG.WORLD.WIP_SLOT_Z[0], '#94a3b8', 0.8);
      return;
    }

    const stack = lane.stacks.shift();
    Audio.playRollerTransfer();

    this.cart.transferAnim = {
      fromX: lane.center,
      fromY: 0.44,
      fromZ: CONFIG.WORLD.WIP_SLOT_Z[0],
      toX: this.cart.x,
      toY: 0.95,
      toZ: CONFIG.WORLD.RAIL_Z,
      progress: 0,
      stack,
      onComplete: () => {
        this.cart.stacks.push(stack);
        Audio.playHydraulicHiss();
        this.addPopup(`PULLED ${stack.grade.code}`, this.cart.x, 2.4, 0, '#4ade80', 0.9);
      }
    };
  }

  dumpToBaler() {
    if (this.cart.stacks.length === 0) {
      this.addPopup('CART EMPTY', CONFIG.BAYS[7].center, 2.4, 0, '#94a3b8', 0.8);
      return;
    }

    let stackIndex = 0;
    if (this.cart.twinBed && this.cart.stacks.length === 2) {
      stackIndex = this.cart.activeBed;
    }
    const stack = this.cart.stacks.splice(stackIndex, 1)[0];

    this.cart.transferAnim = {
      fromX: this.cart.x,
      fromY: 0.95,
      fromZ: CONFIG.WORLD.RAIL_Z,
      toX: CONFIG.BAYS[7].center,
      toY: 1.4,
      toZ: CONFIG.WORLD.BALER_Z + 0.6,
      progress: 0,
      stack,
      onComplete: () => {
        this.baler.isCrushing = true;
        this.baler.ramAnim = 0;
        Audio.playBalerCrush();

        if (stack.isWarped) {
          const bonus = this.balerCatchBonus || CONFIG.CORRUGATOR.WARPED_BALER_BONUS;
          this.shiftStats.balerBonuses += bonus;
          this.cash += bonus;
          this.addPopup(`+$${bonus} QC CATCH!`, CONFIG.BAYS[7].center, 3.4, CONFIG.WORLD.BALER_Z, '#4ade80', 1.5);

          if ((this.balerBalePayout || 0) > 0) {
            this.baler.baleProgress = (this.baler.baleProgress || 0) + 1;
            if (this.baler.baleProgress >= CONFIG.BALER.BALE_STACK_COUNT) {
              this.baler.baleProgress = 0;
              this.shiftStats.balesDispatched++;
              this.shiftStats.balerBonuses += this.balerBalePayout;
              this.cash += this.balerBalePayout;
              Audio.playCashChime();
              for (let k = 0; k < 10; k++) {
                this.addParticle(CONFIG.BAYS[7].center + (Math.random() - 0.5) * 1.8, 2.0, CONFIG.WORLD.BALER_Z + 0.5, '#facc15', 0.16, 0.8, 'confetti');
              }
              this.addPopup(`BALE DISPATCH +$${this.balerBalePayout}!`, CONFIG.BAYS[7].center, 4.1, CONFIG.WORLD.BALER_Z, '#fde047', 2.0);
            }
          }
        } else {
          this.addPopup('SCRAP BALED', CONFIG.BAYS[7].center, 3.4, CONFIG.WORLD.BALER_Z, '#fb923c', 1.0);
        }
      }
    };
    Audio.playRollerTransfer();
  }

  getLiveOEE() {
    const totalLineTime = Math.max(1, this.shiftStats.totalLineActiveTime);
    const downtime = Math.min(totalLineTime, this.shiftStats.totalDowntime);
    const availability = Math.max(0, Math.min(1.0, (totalLineTime - downtime) / totalLineTime));

    const theoreticalMax = Math.max(1, this.shiftStats.theoreticalMaxBoxes);
    const performance = Math.max(0, Math.min(1.0, this.shiftStats.totalBoxesProduced / theoreticalMax));

    const unlockedCount = this.flexos.filter(f => f.isUnlocked).length || 2;
    const startingStacks = unlockedCount * 2;
    const goodFed = this.shiftStats.goodStacksFed;
    const scrap = this.shiftStats.scrapLosses;
    let quality = 1.0;
    if (goodFed === 0 && scrap === 0) {
      quality = 1.0;
    } else {
      quality = Math.max(0, Math.min(1.0, (goodFed + startingStacks) / (goodFed + startingStacks + scrap)));
    }

    const overall = availability * performance * quality;
    return { availability, performance, quality, overall };
  }

  completeShift() {
    this.isShiftRunning = false;
    Audio.stopRailHum();
    Audio.playShiftHorn();

    const live = this.getLiveOEE();
    const overall = live.overall;

    let gradeObj = CONFIG.OEE.GRADES[CONFIG.OEE.GRADES.length - 1];
    for (let i = 0; i < CONFIG.OEE.GRADES.length; i++) {
      if (overall >= CONFIG.OEE.GRADES[i].min) {
        gradeObj = CONFIG.OEE.GRADES[i];
        break;
      }
    }

    let bonusCash = 0;
    const oeeTargetBonus = this.isPeakMode ? CONFIG.PEAK_MODE.OEE_BONUS : CONFIG.OEE.BENCHMARK_BONUS;
    if (overall >= CONFIG.OEE.BENCHMARK_SCORE) {
      bonusCash = oeeTargetBonus;
      this.cash += bonusCash;
    }

    const totalRev = this.shiftStats.grossRevenue + this.shiftStats.jobBonuses + this.shiftStats.rushBonuses + this.shiftStats.campaignBonuses + this.shiftStats.balerBonuses + bonusCash;
    const totalPen = this.shiftStats.downtimePenalty + this.shiftStats.backlogPenalty + this.shiftStats.rushMissedPenalty;
    const netEarnings = Math.max(0, totalRev - totalPen);
    this.shiftStats.netEarnings = netEarnings;

    this.shiftStats.oee = {
      availability: live.availability,
      performance: live.performance,
      quality: live.quality,
      overall,
      grade: gradeObj.grade,
      gradeColor: gradeObj.color,
      bonusAwarded: bonusCash
    };

    const nextShift = this.shiftNumber + 1;
    if (this.saveData) {
      this.saveData.careerBoxes = (this.saveData.careerBoxes || 0) + this.shiftStats.boxesShipped;
      const c = Object.assign(this.getDefaultCareerData(), this.saveData.career || {});
      c.shiftsCompleted += 1;
      c.totalEarnings = Math.round((c.totalEarnings + netEarnings) * 100) / 100;
      c.rushesCrushed += (this.shiftStats.rushOrdersCompleted || 0);
      c.campaignsWon += (this.shiftStats.campaignsCompleted || 0);
      c.balesDispatched += (this.shiftStats.balesDispatched || 0);
      c.trailersDispatched += (this.shiftStats.trailersDispatched || 0);
      if (netEarnings > c.bestShiftEarnings) c.bestShiftEarnings = Math.round(netEarnings * 100) / 100;
      if (overall > c.bestOee) {
        c.bestOee = Math.round(overall * 1000) / 1000;
        c.bestOeeGrade = gradeObj.grade;
      }
      if (gradeObj.grade === 'S') c.sRankShifts += 1;
      if (this.isPeakMode) c.peakShiftsWon += 1;

      const unlockedSet = new Set(c.unlockedBadges || []);
      const newlyEarned = [];
      const grant = (id) => {
        if (!unlockedSet.has(id)) {
          unlockedSet.add(id);
          newlyEarned.push(id);
        }
      };

      grant('FIRST_SHIFT');
      if (gradeObj.grade === 'S') grant('OEE_WORLD_CLASS');
      if ((this.shiftStats.downtimePenalty || 0) === 0 && (this.shiftStats.backlogPenalty || 0) === 0) grant('ZERO_DOWNTIME');
      if (c.rushesCrushed >= 5) grant('RUSH_CRUSHER');
      if (c.campaignsWon >= 3) grant('CAMPAIGN_MASTER');
      if (c.totalEarnings >= 5000) grant('MILLIONAIRE_PLANT');
      if ((this.upgrades.unlock_flexo || 0) >= 4 && (this.upgrades.wip_lanes || 0) >= 3) grant('FULL_LINEUP');
      if (this.isPeakMode) grant('PEAK_SURVIVOR');

      c.unlockedBadges = Array.from(unlockedSet);
      this.shiftStats.newBadges = newlyEarned;
      this.saveData.career = c;
    }
    this.persistSaveData(nextShift);

    if (this.onShiftComplete) {
      this.onShiftComplete(this.shiftStats);
    }
  }

  purchaseUpgrade(upgradeId) {
    const item = CONFIG.UPGRADES.find(u => u.id === upgradeId);
    if (!item) return false;

    const currentLvl = this.upgrades[upgradeId] || 0;
    if (currentLvl >= item.maxLevel) return false;

    const cost = item.costs[currentLvl];
    if (this.cash < cost) return false;

    this.cash -= cost;
    this.upgrades[upgradeId] = currentLvl + 1;
    this.applyUpgrades();
    this.refillLineup();
    this.persistSaveData();
    Audio.playUpgradePurchase();
    return true;
  }

  addPopup(text, x, y, z = 0, color = '#ffffff', maxLife = 1.0) {
    const isDuplicate = this.popups.some(p =>
      p.text === text &&
      Math.abs(p.x - x) < 1.5 &&
      Math.abs(p.z - z) < 1.5 &&
      (p.maxLife - p.life) < 0.4
    );
    if (isDuplicate) return;

    this.popups.push({
      text,
      x,
      y,
      z,
      vy: 0.9,
      color,
      life: maxLife,
      maxLife
    });
  }

  addParticle(x, y, z, color = '#fde047', size = 0.14, maxLife = 0.4, type = 'spark') {
    const isSmoke = type === 'smoke';
    this.particles.push({
      x,
      y,
      z,
      vx: (Math.random() - 0.5) * (isSmoke ? 0.6 : 2.8),
      vy: isSmoke ? 1.2 + Math.random() * 0.6 : (Math.random() * 2.2 + 0.4),
      vz: (Math.random() - 0.5) * (isSmoke ? 0.6 : 2.4),
      color,
      size,
      life: maxLife,
      maxLife,
      gravity: isSmoke ? -0.3 : 7.5
    });
  }

  updatePopupsAndParticles(dt) {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.popups.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.vy -= pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y = Math.max(0.08, pt.y + pt.vy * dt);
      pt.z += pt.vz * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }
}
