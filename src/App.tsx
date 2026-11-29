import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Car,
  Coins,
  Flame,
  Fuel,
  Gauge,
  Lock,
  Magnet,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from 'lucide-react';
import { ClimbCanvas, ClimbControlsRef } from './components/ClimbCanvas';
import { OwnerDashboard } from './components/OwnerDashboard';
import {
  pingPresence,
  reportRunCompleted,
  sendLeaveBeacon,
} from './game/presence';
import { sound } from './game/sound';
import {
  getUpgradeCost,
  loadSave,
  persistSave,
  STAGE_SPECS,
  UPGRADE_SPECS,
  VEHICLE_SPECS,
} from './game/storage';
import {
  GamePhase,
  HudSnapshot,
  RunResult,
  SaveState,
  StageId,
  UpgradeKey,
  VehicleId,
} from './game/types';

type GarageTab = 'tune' | 'vehicles' | 'stages';

const INITIAL_HUD: HudSnapshot = {
  distanceM: 0,
  bestDistanceM: 0,
  coinsRun: 0,
  fuel: 100,
  nitro: 100,
  speedKmh: 0,
  rpm: 0,
  flips: 0,
  airTimeSec: 0,
  nextFuelDistM: 120,
  lowFuel: false,
  magnetSec: 0,
  trickPopup: null,
};

export default function App() {
  const [save, setSave] = useState<SaveState>(() => {
    const loaded = loadSave();
    sound.setMuted(loaded.muted);
    return loaded;
  });

  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [search, setSearch] = useState<string>(() => window.location.search);
  const isOwnerRoute =
    pathname === '/owner' || pathname === '/admin' || search.includes('owner=1');

  const navigateTo = useCallback((nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    setPathname(window.location.pathname);
    setSearch(window.location.search);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
      setSearch(window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [phase, setPhase] = useState<GamePhase>('garage');
  const [runKey, setRunKey] = useState(1);
  const [garageTab, setGarageTab] = useState<GarageTab>('tune');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [lastResult, setLastResult] = useState<RunResult | null>(null);

  const controlsRef = useRef<ClimbControlsRef>({
    gas: false,
    brake: false,
    nitro: false,
  });
  const logoTapRef = useRef<{ count: number; lastAt: number }>({
    count: 0,
    lastAt: 0,
  });

  useEffect(() => {
    persistSave(save);
  }, [save]);

  useEffect(() => {
    if (isOwnerRoute) return;
    const status = phase === 'playing' ? 'driving' : 'garage';

    const syncPresence = () => {
      void pingPresence(save.selectedStage, status);
    };

    syncPresence();
    const timer = window.setInterval(syncPresence, 12_000);
    return () => window.clearInterval(timer);
  }, [isOwnerRoute, phase, save.selectedStage]);

  useEffect(() => {
    if (isOwnerRoute) return;
    const onLeave = () => sendLeaveBeacon();
    window.addEventListener('pagehide', onLeave);
    return () => window.removeEventListener('pagehide', onLeave);
  }, [isOwnerRoute]);

  const currentVehicle = useMemo(
    () => VEHICLE_SPECS.find((v) => v.id === save.selectedVehicle) ?? VEHICLE_SPECS[0],
    [save.selectedVehicle],
  );

  const currentStage = useMemo(
    () => STAGE_SPECS.find((s) => s.id === save.selectedStage) ?? STAGE_SPECS[0],
    [save.selectedStage],
  );

  const currentUpgrades = save.upgrades[currentVehicle.id];
  const currentStageBest = save.stageRecords[currentStage.id] ?? 0;

  const startDrive = useCallback(() => {
    sound.unlock();
    controlsRef.current = { gas: false, brake: false, nitro: false };
    setLastResult(null);
    setHud({ ...INITIAL_HUD, bestDistanceM: currentStageBest });
    setRunKey((k) => k + 1);
    setPhase('playing');
  }, [currentStageBest]);

  const handlePauseToggle = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'playing') {
        sound.stopEngine();
        controlsRef.current = { gas: false, brake: false, nitro: false };
        return 'paused';
      }
      if (prev === 'paused') {
        sound.unlock();
        return 'playing';
      }
      return prev;
    });
  }, []);

  const handleGameOver = useCallback((result: RunResult) => {
    controlsRef.current = { gas: false, brake: false, nitro: false };
    setLastResult(result);
    setPhase('gameover');
    setSave((prev) => ({
      ...prev,
      coins: prev.coins + result.coinsEarned,
      stageRecords: {
        ...prev.stageRecords,
        [result.stageId]: Math.max(prev.stageRecords[result.stageId] ?? 0, result.distanceM),
      },
      totalFlips: prev.totalFlips + result.flips,
      totalRuns: prev.totalRuns + 1,
    }));
    void reportRunCompleted(result.stageId, result.distanceM);
  }, []);

  useEffect(() => {
    if (isOwnerRoute) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (phase === 'playing' || phase === 'paused') {
          e.preventDefault();
          handlePauseToggle();
        }
      } else if (e.code === 'Enter') {
        if (phase === 'garage' || phase === 'gameover') {
          e.preventDefault();
          startDrive();
        }
      } else if (e.shiftKey && e.code === 'KeyO' && phase !== 'playing') {
        e.preventDefault();
        sound.stopEngine();
        navigateTo('/owner');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOwnerRoute, phase, handlePauseToggle, startDrive, navigateTo]);

  const toggleMute = () => {
    setSave((prev) => {
      const next = !prev.muted;
      sound.setMuted(next);
      return { ...prev, muted: next };
    });
  };

  const selectOrBuyVehicle = (id: VehicleId) => {
    sound.unlock();
    const spec = VEHICLE_SPECS.find((v) => v.id === id);
    if (!spec) return;
    if (save.unlockedVehicles.includes(id)) {
      setSave((prev) => ({ ...prev, selectedVehicle: id }));
      return;
    }
    if (save.coins >= spec.cost) {
      sound.playUpgrade();
      setSave((prev) => ({
        ...prev,
        coins: prev.coins - spec.cost,
        unlockedVehicles: [...prev.unlockedVehicles, id],
        selectedVehicle: id,
      }));
    }
  };

  const selectOrBuyStage = (id: StageId) => {
    sound.unlock();
    const spec = STAGE_SPECS.find((s) => s.id === id);
    if (!spec) return;
    if (save.unlockedStages.includes(id)) {
      setSave((prev) => ({ ...prev, selectedStage: id }));
      return;
    }
    if (save.coins >= spec.cost) {
      sound.playUpgrade();
      setSave((prev) => ({
        ...prev,
        coins: prev.coins - spec.cost,
        unlockedStages: [...prev.unlockedStages, id],
        selectedStage: id,
      }));
    }
  };

  const buyUpgrade = (key: UpgradeKey) => {
    sound.unlock();
    const spec = UPGRADE_SPECS.find((u) => u.key === key);
    if (!spec) return;
    const rank = currentUpgrades[key];
    if (rank >= spec.maxRank) return;
    const cost = getUpgradeCost(spec, rank);
    if (save.coins < cost) return;

    sound.playUpgrade();
    setSave((prev) => ({
      ...prev,
      coins: prev.coins - cost,
      upgrades: {
        ...prev.upgrades,
        [currentVehicle.id]: {
          ...prev.upgrades[currentVehicle.id],
          [key]: prev.upgrades[currentVehicle.id][key] + 1,
        },
      },
    }));
  };

  const setControl = (key: keyof ClimbControlsRef, active: boolean) => {
    sound.unlock();
    controlsRef.current[key] = active;
  };

  if (isOwnerRoute) {
    return <OwnerDashboard onBackToGame={() => navigateTo('/')} />;
  }

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="relative w-screen h-screen overflow-hidden bg-[#0B1220] text-slate-100 select-none"
    >
      {/* Locked 60-120fps Physics Terrain Canvas */}
      <div className="absolute inset-0 z-0">
        <ClimbCanvas
          phase={phase}
          runKey={runKey}
          vehicle={currentVehicle}
          stage={currentStage}
          upgrades={currentUpgrades}
          bestDistanceM={currentStageBest}
          controlsRef={controlsRef}
          onHudUpdate={setHud}
          onGameOver={handleGameOver}
        />
      </div>

      {/* Subtle Top & Bottom Scrims */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-slate-950/75 to-transparent z-[1]" />
      {phase === 'garage' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-68 bg-gradient-to-t from-slate-950/92 via-slate-950/55 to-transparent z-[1]" />
      )}

      {/* 3-Zone Top Bar */}
      <header className="relative z-20 flex items-center justify-between px-4 sm:px-6 pt-3 pb-2">
        {/* Zone 1: Brand */}
        <div className="flex items-center gap-3">
          <div
            onClick={() => {
              const now = Date.now();
              if (now - logoTapRef.current.lastAt < 1200) {
                logoTapRef.current.count += 1;
              } else {
                logoTapRef.current.count = 1;
              }
              logoTapRef.current.lastAt = now;
              if (logoTapRef.current.count >= 3) {
                logoTapRef.current.count = 0;
                sound.stopEngine();
                navigateTo('/owner');
              }
            }}
            className="w-9 h-9 rounded-xl bg-amber-400 flex items-center justify-center text-slate-950 shadow-lg shadow-amber-500/25"
          >
            <Gauge className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-base sm:text-lg font-bold tracking-wider uppercase leading-none text-white drop-shadow">
              Turbo Climb
            </h1>
            <p className="text-xs text-slate-200 mt-0.5 drop-shadow">
              {currentVehicle.name} · {currentStage.name}
            </p>
          </div>
        </div>

        {/* Zone 2: Live Distance + Fuel Gauge during Run */}
        {phase === 'playing' ? (
          <div className="flex items-center gap-4 bg-slate-950/88 border border-white/15 rounded-xl px-4 py-1.5">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-slate-400">Distance</div>
              <div className="font-mono-tabular text-base sm:text-lg font-bold text-white leading-tight">
                {hud.distanceM}m{' '}
                <span className="text-[11px] font-normal text-slate-400">
                  / {currentStageBest}m
                </span>
              </div>
            </div>
            <div className="h-7 w-px bg-white/15" />
            <div className="min-w-[110px] sm:min-w-[140px]">
              <div className="flex items-center justify-between text-[10px] font-semibold">
                <span className={`flex items-center gap-1 ${hud.lowFuel ? 'text-rose-400 animate-pulse' : 'text-slate-300'}`}>
                  <Fuel className="w-3 h-3" />
                  {hud.lowFuel ? `FUEL ${hud.nextFuelDistM}m` : 'FUEL'}
                </span>
                <span className="font-mono-tabular text-white">{hud.fuel}%</span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full mt-1 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.fuel > 30 ? 'bg-emerald-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${hud.fuel}%` }}
                />
              </div>
            </div>
            {hud.magnetSec > 0 && (
              <>
                <div className="h-7 w-px bg-white/15" />
                <div className="flex items-center gap-1.5 text-cyan-300 font-mono-tabular text-xs font-bold">
                  <Magnet className="w-3.5 h-3.5 animate-pulse" />
                  <span>{hud.magnetSec}s</span>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="hidden md:flex items-center gap-4 bg-slate-950/82 border border-white/15 rounded-xl px-4 py-1.5 text-xs text-slate-200">
            <span className="flex items-center gap-1.5 font-mono-tabular">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              Stage Best: <strong className="text-white">{currentStageBest}m</strong>
            </span>
            <span className="text-slate-600">·</span>
            <span className="flex items-center gap-1.5 font-mono-tabular">
              <Award className="w-3.5 h-3.5 text-cyan-400" />
              Total Flips: <strong className="text-white">{save.totalFlips}</strong>
            </span>
          </div>
        )}

        {/* Zone 3: Coins & Audio/Pause */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-slate-950/88 border border-white/15 rounded-xl px-3 py-1.5 font-mono-tabular text-xs font-bold text-amber-400">
            <Coins className="w-3.5 h-3.5" />
            {(phase === 'playing' ? save.coins + hud.coinsRun : save.coins).toLocaleString()}
          </div>

          {phase === 'playing' && (
            <button
              onClick={handlePauseToggle}
              aria-label="Pause"
              className="p-2 rounded-xl bg-slate-950/88 border border-white/15 text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={toggleMute}
            aria-label={save.muted ? 'Unmute' : 'Mute'}
            className="p-2 rounded-xl bg-slate-950/88 border border-white/15 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            {save.muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
          </button>
        </div>
      </header>

      {/* GARAGE & STAGE SELECTION DOCK */}
      {phase === 'garage' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-4 sm:p-6 flex flex-col gap-3 max-w-5xl mx-auto">
          <div className="pointer-events-auto flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="bg-slate-950/90 border border-white/15 rounded-2xl px-4 py-3 max-w-md">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                  {currentVehicle.name}
                </h2>
                <span className="font-mono-tabular text-xs font-semibold text-amber-300">
                  Best on {currentStage.name}: {currentStageBest}m
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1">{currentVehicle.tagline}</p>
              <p className="text-[11px] text-cyan-300 mt-1.5 font-medium">
                Gas (`D`/`→`) pitches Backflip in mid-air · Brake (`A`/`←`) pitches Frontflip · `Space` Nitro!
              </p>
            </div>

            <button
              onClick={startDrive}
              className="flex items-center justify-center gap-2.5 bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-display font-bold text-base sm:text-lg px-9 py-3.5 rounded-2xl shadow-xl shadow-amber-500/25 transition-all cursor-pointer"
            >
              <Play className="w-5 h-5 fill-slate-950" />
              DRIVE NOW
            </button>
          </div>

          <div className="pointer-events-auto bg-[#0A101E]/95 border border-white/15 rounded-2xl p-3">
            <div className="flex items-center gap-1.5 border-b border-white/10 pb-2 mb-2.5">
              {(
                [
                  { id: 'tune', label: `Tune ${currentVehicle.name}`, icon: Wrench },
                  { id: 'vehicles', label: `Vehicles (${VEHICLE_SPECS.length})`, icon: Car },
                  { id: 'stages', label: `Worlds (${STAGE_SPECS.length})`, icon: MapIcon },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = garageTab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setGarageTab(t.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {garageTab === 'tune' && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {UPGRADE_SPECS.map((up) => {
                  const rank = currentUpgrades[up.key];
                  const isMax = rank >= up.maxRank;
                  const cost = getUpgradeCost(up, rank);
                  const canAfford = !isMax && save.coins >= cost;
                  return (
                    <button
                      key={up.key}
                      onClick={() => buyUpgrade(up.key)}
                      disabled={isMax || !canAfford}
                      className={`text-left rounded-xl p-2.5 border transition-all ${
                        isMax
                          ? 'border-emerald-500/40 bg-emerald-950/25'
                          : canAfford
                          ? 'border-amber-400/55 bg-slate-900/90 hover:border-amber-300 cursor-pointer'
                          : 'border-white/10 bg-slate-950/65 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-xs font-bold text-white">{up.label}</span>
                        <span className="font-mono-tabular text-[11px] text-cyan-300">
                          Lv.{rank}/{up.maxRank}
                        </span>
                      </div>
                      <div className="mt-1.5 flex gap-1">
                        {Array.from({ length: up.maxRank }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`h-1.5 flex-1 rounded-full ${
                              idx < rank ? 'bg-amber-400' : 'bg-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="mt-1.5 text-[11px] font-mono-tabular">
                        {isMax ? (
                          <span className="text-emerald-400 font-semibold">MAXED</span>
                        ) : (
                          <span className={canAfford ? 'text-amber-400 font-bold' : 'text-slate-500'}>
                            Upgrade · {cost} coins
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {garageTab === 'vehicles' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {VEHICLE_SPECS.map((v) => {
                  const unlocked = save.unlockedVehicles.includes(v.id);
                  const selected = save.selectedVehicle === v.id;
                  const canBuy = !unlocked && save.coins >= v.cost;
                  return (
                    <button
                      key={v.id}
                      onClick={() => selectOrBuyVehicle(v.id)}
                      className={`text-left rounded-xl p-2.5 border transition-all cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-400/15'
                          : unlocked
                          ? 'border-white/10 bg-slate-900/85 hover:border-white/25'
                          : canBuy
                          ? 'border-cyan-400/50 bg-slate-900/85'
                          : 'border-white/5 bg-slate-950/60 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-white truncate">
                          {v.name}
                        </span>
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/40"
                          style={{ backgroundColor: v.bodyColor }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{v.tagline}</p>
                      <div className="mt-1.5 text-[11px]">
                        {selected ? (
                          <span className="font-semibold text-amber-300">Selected</span>
                        ) : unlocked ? (
                          <span className="text-slate-300">Drive</span>
                        ) : (
                          <span
                            className={`flex items-center gap-1 font-mono-tabular font-bold ${
                              canBuy ? 'text-amber-400' : 'text-slate-500'
                            }`}
                          >
                            <Lock className="w-3 h-3" />
                            {v.cost} coins
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {garageTab === 'stages' && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {STAGE_SPECS.map((st) => {
                  const unlocked = save.unlockedStages.includes(st.id);
                  const selected = save.selectedStage === st.id;
                  const canBuy = !unlocked && save.coins >= st.cost;
                  const rec = save.stageRecords[st.id] ?? 0;
                  return (
                    <button
                      key={st.id}
                      onClick={() => selectOrBuyStage(st.id)}
                      className={`text-left rounded-xl p-2.5 border transition-all cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-400/15'
                          : unlocked
                          ? 'border-white/10 bg-slate-900/85 hover:border-white/25'
                          : canBuy
                          ? 'border-cyan-400/50 bg-slate-900/85'
                          : 'border-white/5 bg-slate-950/60 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-white truncate">
                          {st.name}
                        </span>
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: st.accentHex }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{st.subtitle}</p>
                      <div className="mt-1.5 flex items-center justify-between text-[11px]">
                        <span className="font-mono-tabular text-slate-400">Best {rec}m</span>
                        {selected ? (
                          <span className="font-semibold text-amber-300">Active</span>
                        ) : unlocked ? (
                          <span className="text-slate-300">Select</span>
                        ) : (
                          <span
                            className={`flex items-center gap-1 font-mono-tabular font-bold ${
                              canBuy ? 'text-amber-400' : 'text-slate-500'
                            }`}
                          >
                            <Lock className="w-3 h-3" />
                            {st.cost}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* LIVE PLAYING HUD & PEDALS */}
      {phase === 'playing' && (
        <>
          {/* Trick Popup Banner */}
          {hud.trickPopup && (
            <div
              key={hud.trickPopup.id}
              className="pointer-events-none absolute top-22 left-1/2 -translate-x-1/2 z-20 bg-slate-950/90 border border-amber-400/55 rounded-2xl px-5 py-2 text-center shadow-xl"
            >
              <div className="font-display text-lg sm:text-xl font-bold text-amber-300 flex items-center justify-center gap-2">
                <Flame className="w-5 h-5 text-amber-400" />
                {hud.trickPopup.label}
              </div>
              <div className="font-mono-tabular text-xs font-semibold text-cyan-300">
                {hud.trickPopup.reward}
              </div>
            </div>
          )}

          {/* Bottom-Left Brake Pedal + Speedometer */}
          <div className="absolute bottom-16 left-4 sm:bottom-16 sm:left-6 z-20 flex items-end gap-3">
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setControl('brake', true);
              }}
              onPointerUp={() => setControl('brake', false)}
              onPointerCancel={() => setControl('brake', false)}
              onLostPointerCapture={() => setControl('brake', false)}
              className="w-24 sm:w-28 h-20 rounded-2xl bg-slate-950/88 border-2 border-rose-500/60 active:bg-rose-900/70 active:scale-95 text-rose-300 font-display font-bold flex flex-col items-center justify-center shadow-xl cursor-pointer transition-transform select-none touch-none"
            >
              <span className="text-sm sm:text-base tracking-wider">BRAKE</span>
              <span className="text-[10px] font-sans font-normal text-slate-400 mt-0.5">
                A / ← · Frontflip
              </span>
            </button>

            <div className="hidden sm:block bg-slate-950/85 border border-white/15 rounded-xl px-3.5 py-2">
              <div className="font-mono-tabular text-xl font-bold text-white leading-none">
                {hud.speedKmh} <span className="text-[11px] font-normal text-slate-400">km/h</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono-tabular">
                Flips: <strong className="text-amber-300">{hud.flips}</strong>
              </div>
            </div>
          </div>

          {/* Bottom-Right Nitro + Gas Pedal */}
          <div className="absolute bottom-16 right-4 sm:bottom-16 sm:right-6 z-20 flex items-end gap-2.5">
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setControl('nitro', true);
              }}
              onPointerUp={() => setControl('nitro', false)}
              onPointerCancel={() => setControl('nitro', false)}
              onLostPointerCapture={() => setControl('nitro', false)}
              className="w-20 sm:w-24 h-16 rounded-2xl bg-cyan-500/20 border-2 border-cyan-400/70 active:bg-cyan-400 active:text-slate-950 text-cyan-200 font-display font-bold flex flex-col items-center justify-center shadow-xl cursor-pointer transition-transform select-none touch-none"
            >
              <div className="flex items-center gap-1 text-xs sm:text-sm">
                <Zap className="w-3.5 h-3.5" />
                NITRO
              </div>
              <span className="font-mono-tabular text-[11px] mt-0.5">{hud.nitro}%</span>
            </button>

            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setControl('gas', true);
              }}
              onPointerUp={() => setControl('gas', false)}
              onPointerCancel={() => setControl('gas', false)}
              onLostPointerCapture={() => setControl('gas', false)}
              className="w-24 sm:w-32 h-20 rounded-2xl bg-amber-400/95 border-2 border-amber-200 active:bg-amber-300 active:scale-95 text-slate-950 font-display font-bold flex flex-col items-center justify-center shadow-xl cursor-pointer transition-transform select-none touch-none"
            >
              <span className="text-sm sm:text-base tracking-wider">GAS</span>
              <span className="text-[10px] font-sans font-semibold text-slate-800 mt-0.5">
                D / → · Backflip
              </span>
            </button>
          </div>
        </>
      )}

      {/* PAUSE MODAL */}
      {phase === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/78 p-4">
          <div className="w-full max-w-sm bg-[#0D1526] border border-white/15 rounded-2xl p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">Run Paused</h2>
            <p className="text-xs text-slate-400 mt-1">
              {currentStage.name} · {hud.distanceM}m
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={handlePauseToggle}
                className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold cursor-pointer"
              >
                Resume Drive
              </button>
              <button
                onClick={startDrive}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold cursor-pointer"
              >
                Restart Stage
              </button>
              <button
                onClick={() => {
                  sound.stopEngine();
                  setPhase('garage');
                }}
                className="w-full py-2.5 rounded-xl border border-white/10 hover:bg-white/5 text-slate-300 text-sm font-semibold cursor-pointer"
              >
                Back to Garage
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RUN SUMMARY */}
      {phase === 'gameover' && lastResult && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/82 p-4">
          <div className="w-full max-w-md bg-[#0D1526] border border-white/15 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-rose-400">
                  {lastResult.reason === 'out_of_fuel' ? 'Out of Fuel' : 'Driver Down'} · {currentStage.name}
                </p>
                <h2 className="font-display text-3xl font-bold text-white mt-0.5 font-mono-tabular">
                  {lastResult.distanceM} <span className="text-sm font-normal text-slate-400">METERS</span>
                </h2>
              </div>
              {lastResult.isNewBest && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/50 text-amber-300 font-display text-xs font-bold">
                  NEW RECORD
                </span>
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <div className="bg-slate-900/90 border border-white/10 rounded-xl p-3">
                <div className="text-[11px] text-slate-400">Coins Earned</div>
                <div className="font-mono-tabular text-lg font-bold text-amber-400 flex items-center gap-1.5">
                  <Coins className="w-4 h-4" />+{lastResult.coinsEarned.toLocaleString()}
                </div>
              </div>
              <div className="bg-slate-900/90 border border-white/10 rounded-xl p-3">
                <div className="text-[11px] text-slate-400">Flips · Crates</div>
                <div className="font-mono-tabular text-lg font-bold text-cyan-300">
                  {lastResult.flips} · {lastResult.cratesSmashed}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              <button
                onClick={startDrive}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Drive Again
              </button>
              <button
                onClick={() => setPhase('garage')}
                className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm cursor-pointer"
              >
                Upgrade Garage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
