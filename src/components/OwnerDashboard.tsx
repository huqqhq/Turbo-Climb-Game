import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  AdminAuthStatus,
  claimAdminPasscode,
  fetchOwnerStats,
  getAdminStatus,
  LiveSiteStats,
  loginAdmin,
} from '../game/presence';
import { STAGE_SPECS } from '../game/storage';

interface OwnerDashboardProps {
  onBackToGame: () => void;
}

export function OwnerDashboard({ onBackToGame }: OwnerDashboardProps) {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [stats, setStats] = useState<LiveSiteStats | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const status = await getAdminStatus();
      setAuthStatus(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const loadStats = useCallback(async (activeToken: string, silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const next = await fetchOwnerStats(activeToken);
      setStats(next);
      setError('');
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        setToken(null);
        setStats(null);
        setError('Session expired. Please unlock again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not fetch stats.');
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    void loadStats(token);
    const timer = window.setInterval(() => {
      void loadStats(token, true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [token, loadStats]);

  const handleClaim = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (passcode.trim().length < 6) {
      setError('Passcode kam se kam 6 characters ka rakhein.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setError('Dono passcodes match nahi kar rahe.');
      return;
    }

    setSubmitting(true);
    try {
      const issued = await claimAdminPasscode(passcode.trim());
      setToken(issued);
      setPasscode('');
      setConfirmPasscode('');
      setAuthStatus({ claimed: true, usesEnvPasscode: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!passcode.trim()) {
      setError('Apna owner passcode daalein.');
      return;
    }
    setSubmitting(true);
    try {
      const issued = await loginAdmin(passcode.trim());
      setToken(issued);
      setPasscode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLock = () => {
    setToken(null);
    setStats(null);
    setPasscode('');
    setConfirmPasscode('');
  };

  return (
    <div className="min-h-screen w-screen bg-[#0B1220] text-slate-100 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#0D1526] border border-white/15 rounded-2xl p-5 sm:p-7 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              Private Owner View
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
              Turbo Climb · Live Player Stats
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {token && (
              <>
                <button
                  onClick={() => void loadStats(token)}
                  disabled={refreshing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-white/10 hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  onClick={handleLock}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-white/10 hover:bg-slate-800 text-xs font-semibold text-rose-300 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Lock
                </button>
              </>
            )}
            <button
              onClick={onBackToGame}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-display font-bold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Game
            </button>
          </div>
        </div>

        {loading && (
          <div className="py-12 text-center text-sm text-slate-400">
            Checking owner access...
          </div>
        )}

        {!loading && !token && authStatus && !authStatus.claimed && (
          <form onSubmit={(e) => void handleClaim(e)} className="mt-5 space-y-4">
            <div className="bg-slate-900/80 border border-cyan-400/25 rounded-xl p-4 text-xs text-slate-300 leading-relaxed">
              <strong className="text-cyan-300 block mb-1">First-Time Owner Setup</strong>
              Ek private passcode set karein. Iske baad sirf aap hi <code>/owner</code> par
              live active players dekh paayenge—normal players ko sirf game dikhega.
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                New Owner Passcode (min 6 chars)
              </label>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                autoFocus
                placeholder="Enter private passcode"
                className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Confirm Passcode
              </label>
              <input
                type="password"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="Re-enter passcode"
                className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            {error && (
              <div className="text-xs text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Setting up...' : 'Save Passcode & View Live Players'}
            </button>
          </form>
        )}

        {!loading && !token && authStatus?.claimed && (
          <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-4">
            <div className="flex items-center gap-2 text-xs text-slate-300 bg-slate-900/75 border border-white/10 rounded-xl px-3.5 py-3">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Active players aur traffic dekhne ke liye apna owner passcode enter karein.
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Owner Passcode
              </label>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                autoFocus
                placeholder="Enter your passcode"
                className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            {error && (
              <div className="text-xs text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Unlocking...' : 'Unlock Live Stats'}
            </button>
          </form>
        )}

        {token && stats && (
          <div className="mt-5 space-y-4">
            {error && (
              <div className="text-xs text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-900/90 border border-emerald-400/30 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Active Users Now</span>
                  <Users className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="font-mono-tabular text-3xl font-bold text-emerald-300 mt-1">
                  {stats.onlineNow}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  {stats.drivingNow} driving · {stats.garageNow} in garage
                </div>
              </div>

              <div className="bg-slate-900/90 border border-white/10 rounded-xl p-4">
                <div className="text-xs text-slate-400">Total Unique Players</div>
                <div className="font-mono-tabular text-3xl font-bold text-cyan-300 mt-1">
                  {stats.totalUniquePlayers.toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Anonymous visitors (no Gmail)
                </div>
              </div>

              <div className="bg-slate-900/90 border border-white/10 rounded-xl p-4">
                <div className="text-xs text-slate-400">Total Runs Played</div>
                <div className="font-mono-tabular text-3xl font-bold text-amber-400 mt-1">
                  {stats.totalRuns.toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">All-time drives</div>
              </div>
            </div>

            <div className="bg-slate-900/75 border border-white/10 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-200 mb-3">
                <span className="flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-cyan-400" />
                  Last 7 Days Activity
                </span>
                <span className="text-[11px] font-normal text-slate-400">Runs / day</span>
              </div>
              <div className="grid grid-cols-7 gap-2 items-end h-20">
                {(() => {
                  const maxRuns = Math.max(1, ...stats.dailyRuns.map((d) => d.runs));
                  return stats.dailyRuns.map((d) => {
                    const pct = Math.max(8, Math.round((d.runs / maxRuns) * 100));
                    return (
                      <div
                        key={d.date}
                        className="flex flex-col items-center gap-1 h-full justify-end"
                      >
                        <span className="font-mono-tabular text-[10px] text-slate-400">
                          {d.runs}
                        </span>
                        <div className="w-full bg-slate-800 rounded-md h-10 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-cyan-400/85 rounded-md transition-all"
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono-tabular text-slate-500">
                          {d.date.slice(5)}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-200 mb-2">
                World Runs & Global Best Distance
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STAGE_SPECS.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between bg-slate-900/85 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: st.accentHex }}
                      />
                      <span className="font-semibold text-white">{st.name}</span>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-amber-300 font-bold">
                        {stats.globalRecords[st.id] ?? 0}m
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {(stats.stageCounts[st.id] ?? 0).toLocaleString()} runs
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
