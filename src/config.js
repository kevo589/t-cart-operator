// config.js - Complete 3D world layout, WIP depth tiers, Par-Stock, Hot Rush, and upgrade tuning

export const CONFIG = {
  // 3D World Layout Coordinates (World Units)
  WORLD: {
    FLOOR_WIDTH: 58,
    FLOOR_DEPTH: 28,
    FLOOR_CENTER_Z: 2.0,
    NORTH_WALL_Z: -9.5,
    RAIL_Z: 0.0,
    RAIL_CORRIDOR_WIDTH: 2.7,
    FLEXO_Z: -4.2,
    HOPPER_Z: -2.2,
    SHIPPING_Z: -6.8,
    STACKER_Z: -2.8,
    BALER_Z: -2.8,
    WIP_Z: 7.4,
    // 8 deep LIFO conveyor slots from aisle edge (z = +3.0) south to +11.75
    WIP_SLOT_Z: [3.0, 4.25, 5.5, 6.75, 8.0, 9.25, 10.5, 11.75],
    CART_MIN_X: -21.8,
    CART_MAX_X: 21.8
  },

  // 8 Fixed Bay coordinates
  BAYS: [
    { id: 0, name: 'Corrugator Stacker', type: 'stacker', xMin: -24, xMax: -18, center: -21 },
    { id: 1, name: 'Flexo Line 1', type: 'flexo', lineIndex: 0, xMin: -18, xMax: -12, center: -15 },
    { id: 2, name: 'Flexo Line 2', type: 'flexo', lineIndex: 1, xMin: -12, xMax: -6, center: -9 },
    { id: 3, name: 'Flexo Line 3', type: 'flexo', lineIndex: 2, xMin: -6, xMax: 0, center: -3 },
    { id: 4, name: 'Flexo Line 4', type: 'flexo', lineIndex: 3, xMin: 0, xMax: 6, center: 3 },
    { id: 5, name: 'Flexo Line 5', type: 'flexo', lineIndex: 4, xMin: 6, xMax: 12, center: 9 },
    { id: 6, name: 'Flexo Line 6', type: 'flexo', lineIndex: 5, xMin: 12, xMax: 18, center: 15 },
    { id: 7, name: 'Scrap Baler', type: 'baler', xMin: 18, xMax: 24, center: 21 }
  ],
  MAGNETIC_SNAP_DISTANCE: 1.6,
  DOCKED_TOLERANCE: 0.35,

  // Shift & Timing (in seconds)
  SHIFT_DURATION: 180,
  START_CLOCK_HOURS: 6.0,
  END_CLOCK_HOURS: 14.0,

  // Corrugator Stacker & Par-Stock settings
  CORRUGATOR: {
    BASE_CYCLE_TIME: 7.8,
    MIN_CYCLE_TIME: 1.6,
    CYCLE_SCALE_PER_SHIFT: 0.95,
    MAX_QUEUE_CAPACITY: 4,
    MAX_QUEUE_CAPACITY_DUAL: 6,
    MAX_MANUAL_REQUESTS: 3,
    PAR_STOCK_TARGET: 3, // Target 3 stacks in WIP per unlocked grade
    CREEP_SPEED_BUFFER: 5.0,
    BACKLOG_PENALTY_PER_SEC: 8.0,
    DUAL_KNIFE_UNLOCK_SHIFT: 4,
    WARPED_CHANCE_BASE: 0.05,
    WARPED_CHANCE_EVENT: 0.35,
    WARPED_BALER_BONUS: 15
  },

  // 4 Board Grades
  BOARD_GRADES: {
    K: {
      code: 'K',
      name: '32 ECT Kraft',
      color: '#c89658',
      fluteColor: '#9c6f3b',
      textColor: '#181a1c',
      minShift: 1,
      stackSheets: 100,
      boxValue: 0.40,
      orderStacksMin: 3,
      orderStacksMax: 5,
      completionBonus: 35,
      rushBonus: 250,
      thicker: false
    },
    D: {
      code: 'D',
      name: '44 ECT Double-Wall',
      color: '#7a4f2b',
      fluteColor: '#543114',
      textColor: '#ffffff',
      minShift: 1,
      stackSheets: 80,
      boxValue: 0.55,
      orderStacksMin: 3,
      orderStacksMax: 5,
      completionBonus: 50,
      rushBonus: 310,
      thicker: true
    },
    W: {
      code: 'W',
      name: 'White-Top',
      color: '#eef0f2',
      fluteColor: '#b08654',
      textColor: '#181a1c',
      minShift: 2,
      stackSheets: 100,
      boxValue: 0.75,
      orderStacksMin: 3,
      orderStacksMax: 6,
      completionBonus: 70,
      rushBonus: 380,
      thicker: false
    },
    X: {
      code: 'X',
      name: 'Wax Moisture-Guard',
      color: '#4d88b5',
      fluteColor: '#2f5b7d',
      textColor: '#ffffff',
      minShift: 4,
      stackSheets: 90,
      boxValue: 1.05,
      orderStacksMin: 4,
      orderStacksMax: 6,
      completionBonus: 95,
      rushBonus: 450,
      thicker: false
    }
  },

  // PTC T-Cart Physics (World Units/sec)
  CART: {
    BASE_SPEED: 14.0,
    BASE_ACCEL: 65.0,
    FRICTION: 58.0,
    SNAP_SPEED: 14.0,
    BASE_TRANSFER_TIME: 0.35,
    JAM_FIX_HOLD_TIME: 1.2,
    JAM_AUDIO_THROTTLE: 0.15
  },

  // Flexo Line Specs
  FLEXO: {
    BASE_HOPPER_CAPACITY: 4,
    HOPPER_CAP_PER_LEVEL: 1,
    BOXES_PER_SEC_BASE: 4.0,
    BOXES_PER_PALLET: 200,
    CHANGEOVER_TIME_BASE: 8.0,
    CHANGEOVER_GRACE_TIME: 6.0,
    STARVED_PENALTY_PER_SEC: 6.0,
    LOW_HOPPER_THRESHOLD: 0.25
  },

  // WIP Storage Specs (Starts with 3 lanes x 4 stacks deep = 12 slots!)
  WIP: {
    BASE_UNLOCKED_LANES: 3,
    BASE_CAPACITY: 4,
    CAPACITIES_BY_LEVEL: [4, 6, 8],
    MAX_CAPACITY: 8
  },

  // Smart Cross-Bay Auto-Feeder AGV specs
  AUTO_FEEDER: {
    TRIGGER_THRESHOLD: 0.50,
    BASE_TRANSFER_TIME: 1.8,
    SPEED_MULTIPLIER_PER_LEVEL: 1.3
  },

  // Baler specs
  BALER: {
    CRUSH_ANIM_DURATION: 0.8,
    BALE_STACK_COUNT: 3,
    BALE_PAYOUT_PER_LEVEL: 30,
    WARPED_BONUS_STEP: 10
  },

  // Trailer Dock & Plant Split-Order Campaigns & Peak Mode
  TRAILER: {
    PALLETS_PER_LOAD: 4,
    DISPATCH_BONUS: 50
  },

  CAMPAIGN: {
    MIN_SHIFT: 2,
    TRIGGER_TIME_MIN: 32,
    TRIGGER_TIME_MAX: 50,
    BONUS_BASE: 220
  },

  PEAK_MODE: {
    SPEED_MULT: 1.35,
    PAYOUT_MULT: 1.35,
    OEE_BONUS: 350
  },

  // Hot Rush Orders & Random Events
  RUSH: {
    PRE_ALERT_DURATION: 15.0,
    ACTIVE_DURATION: 45.0,
    GRACE_DURATION: 4.0,
    SPEED_MULTIPLIER: 2.0,
    MISSED_PENALTY: 60
  },

  EVENTS: {
    MIN_EVENTS_PER_SHIFT: 1,
    MAX_EVENTS_PER_SHIFT: 3,
    WARPED_RUN_DURATION: 20.0,
    KNIFE_CHANGE_DURATION: 10.0,
    FATIGUE_DURATION: 15.0
  },

  // OEE Weights & Letter Grades
  OEE: {
    BENCHMARK_SCORE: 0.80,
    BENCHMARK_BONUS: 200,
    GRADES: [
      { min: 0.90, grade: 'S', color: '#facc15', multiplier: 1.25 },
      { min: 0.80, grade: 'A', color: '#4ade80', multiplier: 1.15 },
      { min: 0.70, grade: 'B', color: '#38bdf8', multiplier: 1.05 },
      { min: 0.60, grade: 'C', color: '#fb923c', multiplier: 1.00 },
      { min: 0.00, grade: 'D', color: '#f87171', multiplier: 0.90 }
    ]
  },

  // 18 Upgrades Catalog
  UPGRADES: [
    {
      id: 'corr_speed',
      name: 'Corrugator Drive Servo',
      maxLevel: 3,
      costs: [130, 260, 440],
      desc: 'Boosts Corrugator knife & wet-end speed (+15%/lvl) to fill WIP stock faster.',
      effectText: (lvl) => `Speed: +${lvl * 15}%`
    },
    {
      id: 'corr_stacker',
      name: 'Extended Dry-End Stacker',
      maxLevel: 2,
      costs: [150, 320],
      desc: 'Unlocks Dual-Knife split early, adds +2 stacker slots/lvl, and extends creep grace.',
      effectText: (lvl) => lvl === 0 ? 'Base Capacity (4/6 Slots)' : lvl === 1 ? 'Dual-Knife • 8 Slots • 6.5s Creep' : 'Dual-Knife • 10 Slots • 8s Creep'
    },
    {
      id: 'corr_steam',
      name: 'Auto-Steam Moisture Control',
      maxLevel: 3,
      costs: [120, 250, 420],
      desc: 'Stabilizes hot-plate steam & adhesive to slash warped board sheets.',
      effectText: (lvl) => `Warp Risk: -${[0, 30, 60, 85][lvl] || 0}%`
    },
    {
      id: 'corr_scheduler',
      name: 'Smart Dry-End Scheduler',
      maxLevel: 2,
      costs: [140, 290],
      desc: 'Expands Corrugator manual request queue (3→4→5) & WIP Par-Stock target (3→4→5).',
      effectText: (lvl) => `Req Queue: ${3 + lvl} • Par Target: ${3 + lvl}`
    },
    {
      id: 'cart_speed',
      name: 'Cart Drive Motor',
      maxLevel: 5,
      costs: [80, 160, 280, 460, 720],
      desc: 'Increases PTC top speed (+25%) & acceleration.',
      effectText: (lvl) => `Speed: +${lvl * 25}%`
    },
    {
      id: 'roller_deck',
      name: 'Hydraulic Roller Deck',
      maxLevel: 4,
      costs: [90, 180, 320, 520],
      desc: 'Cuts stack load/unload transfer slide duration.',
      effectText: (lvl) => `Transfer: -${(lvl * 18).toFixed(0)}% time`
    },
    {
      id: 'twin_bed',
      name: 'Twin-Bed PTC T-Cart',
      maxLevel: 1,
      costs: [320],
      desc: 'Doubles carry capacity to 2 stacks side-by-side.',
      effectText: (lvl) => lvl > 0 ? 'Capacity: 2 Stacks' : 'Capacity: 1 Stack'
    },
    {
      id: 'unlock_flexo',
      name: 'Unlock Flexo Lines 3–6',
      maxLevel: 4,
      costs: [180, 360, 620, 950],
      desc: 'Commissions Flexo Lines 3, 4, 5, and 6.',
      effectText: (lvl) => `Active Lines: ${2 + lvl} of 6`
    },
    {
      id: 'wip_lanes',
      name: 'Expand WIP Lanes 4–6',
      maxLevel: 3, // Lanes 1-3 start unlocked; 1=Lane 4, 2=Lane 5, 3=Lane 6
      costs: [140, 260, 420],
      desc: 'Builds powered WIP storage conveyors for Bays 4, 5, and 6.',
      effectText: (lvl) => `Active Lanes: ${3 + lvl} of 6`
    },
    {
      id: 'wip_capacity',
      name: 'Deepen WIP Storage',
      maxLevel: 2, // 0=4 stacks, 1=6 stacks, 2=8 stacks
      costs: [160, 340],
      desc: 'Physically extends all WIP lanes from 4 → 6 → 8 stacks deep.',
      effectText: (lvl) => `Depth: ${[4, 6, 8][lvl] || 4} stacks per lane`
    },
    {
      id: 'hopper_capacity',
      name: 'Extended Infeed Hoppers',
      maxLevel: 4,
      costs: [100, 200, 360, 580],
      desc: 'Increases sheet capacity on all Flexo infeed hoppers (+25%/lvl).',
      effectText: (lvl) => `Hopper: +${lvl * 25}% sheets`
    },
    {
      id: 'rf_scanner',
      name: 'RF Barcode Scanner',
      maxLevel: 1,
      costs: [160],
      desc: 'HUD highlights Flexo lines needing cargo currently on your cart.',
      effectText: (lvl) => lvl > 0 ? 'HUD Reticle & Guidance Active' : 'Offline'
    },
    {
      id: 'auto_feeder',
      name: 'Smart WIP Auto-Feeder',
      maxLevel: 3,
      costs: [240, 480, 820],
      desc: 'Cross-bay AGV pulls matching front WIP stacks to covered Flexos.',
      effectText: (lvl) => lvl === 0 ? 'None' : lvl === 1 ? 'Covers Bays 1–2' : lvl === 2 ? 'Covers Bays 1–4' : 'Covers All Bays (1–6)'
    },
    {
      id: 'quick_plates',
      name: 'Quick-Lock Print Plates',
      maxLevel: 3,
      costs: [110, 220, 400],
      desc: 'Rapid setup tooling cuts Flexo changeover wash-up time (-20%/lvl).',
      effectText: (lvl) => `Changeover: -${lvl * 20}% time`
    },
    {
      id: 'flexo_speed',
      name: 'Servo Vacuum Feed',
      maxLevel: 3,
      costs: [150, 300, 520],
      desc: 'Upgrades Flexo feed belts for faster converting throughput (+20%/lvl).',
      effectText: (lvl) => `Flexo Speed: +${lvl * 20}%`
    },
    {
      id: 'anti_jam',
      name: 'Anti-Jam Optical Sensors',
      maxLevel: 2,
      costs: [130, 280],
      desc: 'Cuts jam clear time (1.2s→0.8s→0.4s) & auto-prevents random jams (40%/75%).',
      effectText: (lvl) => lvl === 0 ? 'Manual 1.2s Clear' : lvl === 1 ? '0.8s Clear • 40% Save' : '0.4s Clear • 75% Save'
    },
    {
      id: 'baler_compactor',
      name: 'Heavy-Duty Scrap Compactor',
      maxLevel: 2,
      costs: [120, 260],
      desc: 'Boosts warped QC bonus ($15→$25→$35) & ships compressed bales every 3 catches.',
      effectText: (lvl) => lvl === 0 ? '+$15 QC Catch' : lvl === 1 ? '+$25 QC • +$30/Bale' : '+$35 QC • +$60/Bale'
    },
    {
      id: 'dock_auto_transfer',
      name: 'Laser-Guided Dock Sync',
      maxLevel: 1,
      costs: [380],
      desc: 'Automatically feeds matching Flexos or dumps warped stacks when stopped cleanly at a bay.',
      effectText: (lvl) => lvl > 0 ? 'Auto Dock Sync Active' : 'Manual Only'
    }
  ],

  // Career Achievement Badges
  BADGES: [
    { id: 'FIRST_SHIFT', icon: '🪪', name: 'Rookie Operator', desc: 'Complete your first full shift.' },
    { id: 'OEE_WORLD_CLASS', icon: '🏆', name: 'World-Class Plant', desc: 'Achieve S-Rank OEE (≥ 90%) on any shift.' },
    { id: 'ZERO_DOWNTIME', icon: '⚡', name: 'Zero Starvation', desc: 'Finish a shift with $0 downtime & $0 backlog penalties.' },
    { id: 'RUSH_CRUSHER', icon: '🔥', name: 'Rush Crusher', desc: 'Complete 5 Hot Rush Orders across your career.' },
    { id: 'CAMPAIGN_MASTER', icon: '📦', name: 'Logistics Chief', desc: 'Complete 3 Plant Split-Order Campaigns.' },
    { id: 'MILLIONAIRE_PLANT', icon: '💰', name: 'Plant Mogul', desc: 'Earn $5,000+ in cumulative net shift earnings.' },
    { id: 'FULL_LINEUP', icon: '🏭', name: 'Full 6-Line Fleet', desc: 'Unlock all 6 Flexo lines and all 6 WIP lanes.' },
    { id: 'PEAK_SURVIVOR', icon: '🚀', name: 'Peak Season Veteran', desc: 'Complete a high-speed Peak Season shift.' }
  ]
};
