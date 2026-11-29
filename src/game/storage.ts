import { SaveState, StageId, StageSpec, UpgradeKey, UpgradeSpec, VehicleId, VehicleSpec } from './types';

const STORAGE_KEY = 'turbo_climb_save_v1';

export const VEHICLE_SPECS: VehicleSpec[] = [
  {
    id: 'buggy',
    name: 'Trail Buggy',
    tagline: 'Agile roll-cage dune buggy with balanced climb & air control',
    cost: 0,
    bodyColor: '#ef4444',
    accentColor: '#fbbf24',
    wheelRadius: 20,
    wheelBase: 72,
    chassisHeight: 28,
    baseTorque: 1.0,
    baseMaxSpeed: 640,
    baseGrip: 1.0,
    springStiff: 1.0,
    airSpinRate: 3.3,
    fuelCapacity: 100,
    style: 'buggy',
  },
  {
    id: 'moto',
    name: 'Dirt X-250',
    tagline: 'Featherweight motocross bike built for effortless double backflips',
    cost: 650,
    bodyColor: '#06b6d4',
    accentColor: '#f8fafc',
    wheelRadius: 19,
    wheelBase: 60,
    chassisHeight: 24,
    baseTorque: 1.15,
    baseMaxSpeed: 710,
    baseGrip: 0.94,
    springStiff: 1.08,
    airSpinRate: 4.5,
    fuelCapacity: 88,
    style: 'moto',
  },
  {
    id: 'monster',
    name: 'Titan 4x4',
    tagline: 'Giant knobby monster truck that crushes steep ridges & crates',
    cost: 1600,
    bodyColor: '#f59e0b',
    accentColor: '#1e293b',
    wheelRadius: 31,
    wheelBase: 86,
    chassisHeight: 34,
    baseTorque: 1.32,
    baseMaxSpeed: 680,
    baseGrip: 1.24,
    springStiff: 1.18,
    airSpinRate: 2.7,
    fuelCapacity: 118,
    style: 'monster',
  },
  {
    id: 'rover',
    name: 'Moon Hopper',
    tagline: 'Wide-stance hyper rover with massive tank & magnetic stability',
    cost: 3200,
    bodyColor: '#e2e8f0',
    accentColor: '#38bdf8',
    wheelRadius: 24,
    wheelBase: 88,
    chassisHeight: 28,
    baseTorque: 1.42,
    baseMaxSpeed: 790,
    baseGrip: 1.3,
    springStiff: 1.25,
    airSpinRate: 3.4,
    fuelCapacity: 140,
    style: 'rover',
  },
  {
    id: 'tank',
    name: 'Apex Cyber-Tank',
    tagline: 'Armored climber with insane traction, mega torque & plasma cannon trim',
    cost: 5200,
    bodyColor: '#1e293b',
    accentColor: '#22d3ee',
    wheelRadius: 23,
    wheelBase: 92,
    chassisHeight: 32,
    baseTorque: 1.65,
    baseMaxSpeed: 760,
    baseGrip: 1.55,
    springStiff: 1.35,
    airSpinRate: 2.6,
    fuelCapacity: 155,
    style: 'tank',
  },
];

export const STAGE_SPECS: StageSpec[] = [
  {
    id: 'countryside',
    name: 'Emerald Valley',
    subtitle: 'Rolling green hills, wooden bridges & big air ramps',
    cost: 0,
    gravity: 790,
    gripMult: 1.0,
    hillAmp: 1.0,
    skyTop: '#0ea5e9',
    skyBottom: '#bae6fd',
    sunColor: '#fef08a',
    farHillColor: '#4d7c0f',
    midHillColor: '#3f6212',
    groundFill: '#5c3d28',
    groundTop: '#22c55e',
    accentHex: '#22c55e',
  },
  {
    id: 'desert',
    name: 'Redline Dunes',
    subtitle: 'Sweeping canyon sand dunes under blazing sunset skies',
    cost: 500,
    gravity: 810,
    gripMult: 0.9,
    hillAmp: 1.24,
    skyTop: '#7c2d12',
    skyBottom: '#fb923c',
    sunColor: '#fde047',
    farHillColor: '#9a3412',
    midHillColor: '#7c2d12',
    groundFill: '#92400e',
    groundTop: '#f59e0b',
    accentHex: '#f59e0b',
  },
  {
    id: 'arctic',
    name: 'Arctic Ridge',
    subtitle: 'Slick frozen glaciers & sharp icy peaks under aurora glow',
    cost: 1200,
    gravity: 800,
    gripMult: 0.74,
    hillAmp: 1.18,
    skyTop: '#0f172a',
    skyBottom: '#1e3a8a',
    sunColor: '#67e8f9',
    farHillColor: '#1e293b',
    midHillColor: '#334155',
    groundFill: '#1e3a5f',
    groundTop: '#e0f2fe',
    accentHex: '#38bdf8',
  },
  {
    id: 'moon',
    name: 'Lunar Crater',
    subtitle: 'Low-gravity craters — soar 40m high & pull triple backflips!',
    cost: 2400,
    gravity: 395,
    gripMult: 0.88,
    hillAmp: 1.32,
    skyTop: '#020617',
    skyBottom: '#1e1b4b',
    sunColor: '#e2e8f0',
    farHillColor: '#1e293b',
    midHillColor: '#334155',
    groundFill: '#334155',
    groundTop: '#94a3b8',
    accentHex: '#a855f7',
  },
];

export const UPGRADE_SPECS: UpgradeSpec[] = [
  {
    key: 'engine',
    label: 'Turbo Engine',
    description: '+14% climb torque & higher top speed',
    maxRank: 6,
    baseCost: 150,
    stepCost: 140,
  },
  {
    key: 'suspension',
    label: 'Shocks & Springs',
    description: 'Better shock absorption & smoother flip landings',
    maxRank: 6,
    baseCost: 130,
    stepCost: 125,
  },
  {
    key: 'tires',
    label: 'All-Terrain Tires',
    description: 'Stronger hill grip on steep mud, sand & ice',
    maxRank: 6,
    baseCost: 120,
    stepCost: 120,
  },
  {
    key: 'nitro',
    label: 'Nitro & Fuel Tank',
    description: 'Bigger fuel tank & blazing Nitro boost power',
    maxRank: 6,
    baseCost: 140,
    stepCost: 130,
  },
];

export function getUpgradeCost(spec: UpgradeSpec, currentRank: number): number {
  return spec.baseCost + currentRank * spec.stepCost;
}

function defaultVehicleUpgrades(): Record<UpgradeKey, number> {
  return { engine: 0, suspension: 0, tires: 0, nitro: 0 };
}

export function getDefaultSave(): SaveState {
  return {
    coins: 300,
    selectedVehicle: 'buggy',
    selectedStage: 'countryside',
    unlockedVehicles: ['buggy'],
    unlockedStages: ['countryside'],
    upgrades: {
      buggy: defaultVehicleUpgrades(),
      moto: defaultVehicleUpgrades(),
      monster: defaultVehicleUpgrades(),
      rover: defaultVehicleUpgrades(),
      tank: defaultVehicleUpgrades(),
    },
    stageRecords: {
      countryside: 0,
      desert: 0,
      arctic: 0,
      moon: 0,
    },
    totalFlips: 0,
    totalRuns: 0,
    muted: false,
  };
}

export function loadSave(): SaveState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    const def = getDefaultSave();
    const vehicles: VehicleId[] = ['buggy', 'moto', 'monster', 'rover', 'tank'];
    const mergedUpgrades = { ...def.upgrades };
    for (const v of vehicles) {
      mergedUpgrades[v] = {
        ...def.upgrades[v],
        ...(parsed.upgrades?.[v] || {}),
      };
    }
    const stages: StageId[] = ['countryside', 'desert', 'arctic', 'moon'];
    const mergedRecords = { ...def.stageRecords };
    for (const s of stages) {
      if (typeof parsed.stageRecords?.[s] === 'number') {
        mergedRecords[s] = parsed.stageRecords[s]!;
      }
    }

    return {
      ...def,
      ...parsed,
      upgrades: mergedUpgrades,
      stageRecords: mergedRecords,
      unlockedVehicles:
        Array.isArray(parsed.unlockedVehicles) && parsed.unlockedVehicles.length > 0
          ? parsed.unlockedVehicles
          : def.unlockedVehicles,
      unlockedStages:
        Array.isArray(parsed.unlockedStages) && parsed.unlockedStages.length > 0
          ? parsed.unlockedStages
          : def.unlockedStages,
    };
  } catch {
    return getDefaultSave();
  }
}

export function persistSave(save: SaveState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage errors
  }
}
