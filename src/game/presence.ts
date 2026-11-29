import { StageId } from './types';

export interface LiveSiteStats {
  onlineNow: number;
  drivingNow: number;
  garageNow: number;
  totalUniquePlayers: number;
  totalRuns: number;
  stageCounts: Record<StageId, number>;
  globalRecords: Record<StageId, number>;
  dailyRuns: Array<{ date: string; runs: number }>;
}

export interface AdminAuthStatus {
  claimed: boolean;
  usesEnvPasscode: boolean;
}

const VISITOR_KEY = 'turbo_climb_anon_visitor_v1';
const SESSION_KEY = 'turbo_climb_anon_session_v1';

function createRandomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function getAnonymousIds(): { visitorId: string; sessionId: string } {
  let visitorId = '';
  let sessionId = '';
  try {
    visitorId = localStorage.getItem(VISITOR_KEY) ?? '';
    if (!visitorId || visitorId.length < 8) {
      visitorId = createRandomId('vis');
      localStorage.setItem(VISITOR_KEY, visitorId);
    }
  } catch {
    visitorId = createRandomId('vis');
  }

  try {
    sessionId = sessionStorage.getItem(SESSION_KEY) ?? '';
    if (!sessionId || sessionId.length < 8) {
      sessionId = createRandomId('ses');
      sessionStorage.setItem(SESSION_KEY, sessionId);
    }
  } catch {
    sessionId = createRandomId('ses');
  }

  return { visitorId, sessionId };
}

export async function pingPresence(
  stage: StageId,
  status: 'garage' | 'driving',
): Promise<void> {
  try {
    const { visitorId, sessionId } = getAnonymousIds();
    await fetch('/api/presence/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, visitorId, stage, status }),
    });
  } catch {
    // Ignore transient network errors
  }
}

export async function reportRunCompleted(
  stageId: StageId,
  distanceM: number,
): Promise<void> {
  try {
    const { visitorId } = getAnonymousIds();
    await fetch('/api/stats/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId, stageId, distanceM }),
    });
  } catch {
    // Ignore transient network errors
  }
}

export function sendLeaveBeacon(): void {
  try {
    const { sessionId } = getAnonymousIds();
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([JSON.stringify({ sessionId })], {
        type: 'application/json',
      });
      navigator.sendBeacon('/api/presence/leave', blob);
    }
  } catch {
    // Ignore unload beacon errors
  }
}

export async function getAdminStatus(): Promise<AdminAuthStatus> {
  const res = await fetch('/api/admin/status');
  if (!res.ok) {
    throw new Error('Could not check owner dashboard status.');
  }
  return (await res.json()) as AdminAuthStatus;
}

export async function claimAdminPasscode(passcode: string): Promise<string> {
  const res = await fetch('/api/admin/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Could not set owner passcode.');
  }
  return data.token;
}

export async function loginAdmin(passcode: string): Promise<string> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Incorrect passcode.');
  }
  return data.token;
}

export async function fetchOwnerStats(token: string): Promise<LiveSiteStats> {
  const res = await fetch('/api/stats', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    throw new Error('UNAUTHORIZED');
  }
  if (!res.ok) {
    throw new Error('Failed to load live player stats.');
  }
  return (await res.json()) as LiveSiteStats;
}
