import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type StageKey = 'countryside' | 'desert' | 'arctic' | 'moon';
type PlayerStatus = 'garage' | 'driving';

interface ActiveSession {
  lastSeen: number;
  stage: StageKey;
  status: PlayerStatus;
}

interface PersistedStats {
  totalUniquePlayers: number;
  knownVisitorIds: string[];
  totalRuns: number;
  stageCounts: Record<StageKey, number>;
  globalRecords: Record<StageKey, number>;
  dailyRuns: Record<string, number>;
}

interface StoredAdminCredential {
  salt: string;
  hashHex: string;
  createdAt: string;
}

const VALID_STAGES: ReadonlySet<string> = new Set([
  'countryside',
  'desert',
  'arctic',
  'moon',
]);
const ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const SESSION_TTL_MS = 30_000;
const MAX_ACTIVE_SESSIONS = 10_000;
const MAX_STORED_VISITORS = 50_000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_LOGIN_FAILURES = 10;

const DATA_DIR = path.resolve(__dirname, 'data');
const STATS_FILE = path.resolve(DATA_DIR, 'turbo-stats.json');
const AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');

if (
  !STATS_FILE.startsWith(DATA_DIR + path.sep) ||
  !AUTH_FILE.startsWith(DATA_DIR + path.sep)
) {
  throw new Error('Invalid data file path outside data directory.');
}

const SESSION_SIGNING_KEY: Buffer = process.env.ADMIN_SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.ADMIN_SESSION_SECRET).digest()
  : crypto.randomBytes(32);

const loginFailures = new Map<string, { count: number; resetAt: number }>();

function getConfiguredEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function loadClaimedAdmin(): StoredAdminCredential | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (
      typeof parsed.salt === 'string' &&
      parsed.salt.length >= 16 &&
      typeof parsed.hashHex === 'string' &&
      /^[a-f0-9]{128}$/.test(parsed.hashHex)
    ) {
      return {
        salt: parsed.salt,
        hashHex: parsed.hashHex,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function hashPasscodeWithSalt(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyOwnerPasscode(candidate: string): boolean {
  const envPass = getConfiguredEnvPasscode();
  if (envPass.length > 0) {
    return constantTimeStringMatch(candidate, envPass);
  }
  const claimed = loadClaimedAdmin();
  if (!claimed) return false;
  const candidateHex = hashPasscodeWithSalt(candidate, claimed.salt);
  const expectedBuf = Buffer.from(claimed.hashHex, 'hex');
  const candidateBuf = Buffer.from(candidateHex, 'hex');
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'owner', exp: Date.now() + TOKEN_TTL_MS }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as { role?: string; exp?: number };
    return (
      parsed.role === 'owner' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    );
  } catch {
    return false;
  }
}

function requireOwnerAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Owner authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Invalid or expired owner session.' });
    return;
  }
  next();
}

function getClientKey(req: Request): string {
  return req.ip || 'unknown';
}

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const entry = loginFailures.get(clientKey);
  if (!entry) return false;
  if (now > entry.resetAt) {
    loginFailures.delete(clientKey);
    return false;
  }
  return entry.count >= MAX_LOGIN_FAILURES;
}

function recordLoginFailure(clientKey: string): void {
  const now = Date.now();
  const entry = loginFailures.get(clientKey);
  if (!entry || now > entry.resetAt) {
    loginFailures.set(clientKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(clientKey: string): void {
  loginFailures.delete(clientKey);
}

function createDefaultStats(): PersistedStats {
  return {
    totalUniquePlayers: 0,
    knownVisitorIds: [],
    totalRuns: 0,
    stageCounts: {
      countryside: 0,
      desert: 0,
      arctic: 0,
      moon: 0,
    },
    globalRecords: {
      countryside: 0,
      desert: 0,
      arctic: 0,
      moon: 0,
    },
    dailyRuns: {},
  };
}

function loadPersistedStats(): PersistedStats {
  try {
    if (!fs.existsSync(STATS_FILE)) {
      return createDefaultStats();
    }
    const raw = fs.readFileSync(STATS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedStats>;
    const defaults = createDefaultStats();
    return {
      totalUniquePlayers:
        typeof parsed.totalUniquePlayers === 'number' && parsed.totalUniquePlayers >= 0
          ? Math.floor(parsed.totalUniquePlayers)
          : 0,
      knownVisitorIds: Array.isArray(parsed.knownVisitorIds)
        ? parsed.knownVisitorIds
            .filter((id): id is string => typeof id === 'string' && ID_PATTERN.test(id))
            .slice(-MAX_STORED_VISITORS)
        : [],
      totalRuns:
        typeof parsed.totalRuns === 'number' && parsed.totalRuns >= 0
          ? Math.floor(parsed.totalRuns)
          : 0,
      stageCounts: { ...defaults.stageCounts, ...(parsed.stageCounts ?? {}) },
      globalRecords: { ...defaults.globalRecords, ...(parsed.globalRecords ?? {}) },
      dailyRuns:
        parsed.dailyRuns && typeof parsed.dailyRuns === 'object' ? parsed.dailyRuns : {},
    };
  } catch {
    return createDefaultStats();
  }
}

const persistedStats = loadPersistedStats();
const knownVisitorsSet = new Set<string>(persistedStats.knownVisitorIds);
const activeSessions = new Map<string, ActiveSession>();

let persistTimer: NodeJS.Timeout | null = null;
function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpPath = path.resolve(DATA_DIR, 'turbo-stats.tmp.json');
      if (!tmpPath.startsWith(DATA_DIR + path.sep)) return;
      persistedStats.knownVisitorIds = Array.from(knownVisitorsSet).slice(-MAX_STORED_VISITORS);
      fs.writeFileSync(tmpPath, JSON.stringify(persistedStats, null, 2), 'utf8');
      fs.renameSync(tmpPath, STATS_FILE);
    } catch (err) {
      console.error('Failed to persist stats:', err);
    }
  }, 500);
}

function pruneExpiredSessions(now: number): void {
  for (const [id, session] of activeSessions.entries()) {
    if (now - session.lastSeen > SESSION_TTL_MS) {
      activeSessions.delete(id);
    }
  }
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getRecentDays(days = 7): Array<{ date: string; runs: number }> {
  const result: Array<{ date: string; runs: number }> = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCDate(now.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    result.push({
      date: key,
      runs: persistedStats.dailyRuns[key] ?? 0,
    });
  }
  return result;
}

function pruneOldDailyEntries(): void {
  const keys = Object.keys(persistedStats.dailyRuns).sort();
  if (keys.length > 30) {
    for (const oldKey of keys.slice(0, keys.length - 30)) {
      delete persistedStats.dailyRuns[oldKey];
    }
  }
}

function buildOwnerStats() {
  const now = Date.now();
  pruneExpiredSessions(now);

  let drivingNow = 0;
  let garageNow = 0;
  for (const session of activeSessions.values()) {
    if (session.status === 'driving') {
      drivingNow++;
    } else {
      garageNow++;
    }
  }

  return {
    onlineNow: activeSessions.size,
    drivingNow,
    garageNow,
    totalUniquePlayers: persistedStats.totalUniquePlayers,
    totalRuns: persistedStats.totalRuns,
    stageCounts: { ...persistedStats.stageCounts },
    globalRecords: { ...persistedStats.globalRecords },
    dailyRuns: getRecentDays(7),
  };
}

function parseStage(value: unknown): StageKey {
  if (typeof value === 'string' && VALID_STAGES.has(value)) {
    return value as StageKey;
  }
  return 'countryside';
}

function parseStatus(value: unknown): PlayerStatus {
  return value === 'driving' ? 'driving' : 'garage';
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Owner auth status (never reveals stats)
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const usesEnvPasscode = getConfiguredEnvPasscode().length > 0;
    const claimed = usesEnvPasscode || loadClaimedAdmin() !== null;
    res.json({ claimed, usesEnvPasscode });
  });

  // First-run owner passcode claim when ADMIN_PASSCODE env var is not configured
  app.post('/api/admin/claim', (req: Request, res: Response) => {
    if (getConfiguredEnvPasscode().length > 0 || loadClaimedAdmin() !== null) {
      res.status(409).json({ error: 'Owner passcode is already configured.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }

    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const salt = crypto.randomBytes(16).toString('hex');
      const hashHex = hashPasscodeWithSalt(passcode, salt);
      const record: StoredAdminCredential = {
        salt,
        hashHex,
        createdAt: new Date().toISOString(),
      };
      const tmpAuth = path.resolve(DATA_DIR, 'admin-auth.tmp.json');
      if (!tmpAuth.startsWith(DATA_DIR + path.sep)) {
        res.status(500).json({ error: 'Invalid auth storage path.' });
        return;
      }
      fs.writeFileSync(tmpAuth, JSON.stringify(record, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
      fs.renameSync(tmpAuth, AUTH_FILE);
      res.json({ token: signAdminToken() });
    } catch (err) {
      console.error('Failed to save owner passcode:', err);
      res.status(500).json({ error: 'Could not configure owner passcode.' });
    }
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    if (isRateLimited(clientKey)) {
      res.status(429).json({ error: 'Too many failed attempts. Please wait 5 minutes.' });
      return;
    }

    const usesEnvPasscode = getConfiguredEnvPasscode().length > 0;
    if (!usesEnvPasscode && loadClaimedAdmin() === null) {
      res.status(409).json({ error: 'Owner passcode has not been set yet.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (!passcode || passcode.length > 128 || !verifyOwnerPasscode(passcode)) {
      recordLoginFailure(clientKey);
      res.status(401).json({ error: 'Incorrect passcode.' });
      return;
    }

    clearLoginFailures(clientKey);
    res.json({ token: signAdminToken() });
  });

  // Owner-only live active users & traffic stats
  app.get('/api/stats', requireOwnerAuth, (_req: Request, res: Response) => {
    res.json(buildOwnerStats());
  });

  // Public player telemetry ingestion (never returns active user counts to players)
  app.post('/api/presence/ping', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim() : '';

    if (!ID_PATTERN.test(sessionId) || !ID_PATTERN.test(visitorId)) {
      res.status(400).json({ error: 'Invalid session or visitor identifier.' });
      return;
    }

    const now = Date.now();
    pruneExpiredSessions(now);

    if (!activeSessions.has(sessionId) && activeSessions.size >= MAX_ACTIVE_SESSIONS) {
      const oldestKey = activeSessions.keys().next().value;
      if (oldestKey) activeSessions.delete(oldestKey);
    }

    activeSessions.set(sessionId, {
      lastSeen: now,
      stage: parseStage(body.stage),
      status: parseStatus(body.status),
    });

    if (!knownVisitorsSet.has(visitorId)) {
      if (knownVisitorsSet.size >= MAX_STORED_VISITORS) {
        const firstVisitor = knownVisitorsSet.values().next().value;
        if (firstVisitor) knownVisitorsSet.delete(firstVisitor);
      }
      knownVisitorsSet.add(visitorId);
      persistedStats.totalUniquePlayers += 1;
      schedulePersist();
    }

    res.json({ ok: true });
  });

  app.post('/api/presence/leave', (req: Request, res: Response) => {
    let sessionId = '';
    if (req.body && typeof req.body === 'object' && 'sessionId' in req.body) {
      sessionId = String((req.body as Record<string, unknown>).sessionId ?? '').trim();
    }
    if (ID_PATTERN.test(sessionId)) {
      activeSessions.delete(sessionId);
    }
    res.status(204).end();
  });

  app.post('/api/stats/run', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim() : '';
    const stageRaw = body.stageId;
    const distanceRaw = Number(body.distanceM);

    if (
      !ID_PATTERN.test(visitorId) ||
      typeof stageRaw !== 'string' ||
      !VALID_STAGES.has(stageRaw) ||
      !Number.isFinite(distanceRaw) ||
      distanceRaw < 0 ||
      distanceRaw > 1_000_000
    ) {
      res.status(400).json({ error: 'Invalid run telemetry payload.' });
      return;
    }

    const stage = stageRaw as StageKey;
    const distanceM = Math.floor(distanceRaw);

    if (!knownVisitorsSet.has(visitorId)) {
      knownVisitorsSet.add(visitorId);
      persistedStats.totalUniquePlayers += 1;
    }

    persistedStats.totalRuns += 1;
    persistedStats.stageCounts[stage] = (persistedStats.stageCounts[stage] ?? 0) + 1;

    if (distanceM > (persistedStats.globalRecords[stage] ?? 0)) {
      persistedStats.globalRecords[stage] = distanceM;
    }

    const todayKey = getTodayKey();
    persistedStats.dailyRuns[todayKey] = (persistedStats.dailyRuns[todayKey] ?? 0) + 1;
    pruneOldDailyEntries();
    schedulePersist();

    res.json({ ok: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Turbo Climb server listening on http://0.0.0.0:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
