export type VehicleId = 'buggy' | 'moto' | 'monster' | 'rover' | 'tank';

export type StageId = 'countryside' | 'desert' | 'arctic' | 'moon';

export type UpgradeKey = 'engine' | 'suspension' | 'tires' | 'nitro';

export type GamePhase = 'garage' | 'playing' | 'paused' | 'gameover';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  tagline: string;
  cost: number;
  bodyColor: string;
  accentColor: string;
  wheelRadius: number;
  wheelBase: number;
  chassisHeight: number;
  baseTorque: number;
  baseMaxSpeed: number;
  baseGrip: number;
  springStiff: number;
  airSpinRate: number;
  fuelCapacity: number;
  style: 'buggy' | 'moto' | 'monster' | 'rover' | 'tank';
}

export interface StageSpec {
  id: StageId;
  name: string;
  subtitle: string;
  cost: number;
  gravity: number;
  gripMult: number;
  hillAmp: number;
  skyTop: string;
  skyBottom: string;
  sunColor: string;
  farHillColor: string;
  midHillColor: string;
  groundFill: string;
  groundTop: string;
  accentHex: string;
}

export interface UpgradeSpec {
  key: UpgradeKey;
  label: string;
  description: string;
  maxRank: number;
  baseCost: number;
  stepCost: number;
}

export interface HudSnapshot {
  distanceM: number;
  bestDistanceM: number;
  coinsRun: number;
  fuel: number; // 0 to 100
  nitro: number; // 0 to 100
  magnetSec: number;
  speedKmh: number;
  rpm: number; // 0 to 1
  flips: number;
  airTimeSec: number;
  nextFuelDistM: number;
  lowFuel: boolean;
  trickPopup: { id: number; label: string; reward: string } | null;
}

export interface RunResult {
  reason: 'crash' | 'out_of_fuel';
  stageId: StageId;
  vehicleId: VehicleId;
  distanceM: number;
  coinsEarned: number;
  flips: number;
  cratesSmashed: number;
  isNewBest: boolean;
}

export interface SaveState {
  coins: number;
  selectedVehicle: VehicleId;
  selectedStage: StageId;
  unlockedVehicles: VehicleId[];
  unlockedStages: StageId[];
  upgrades: Record<VehicleId, Record<UpgradeKey, number>>;
  stageRecords: Record<StageId, number>;
  totalFlips: number;
  totalRuns: number;
  muted: boolean;
}
