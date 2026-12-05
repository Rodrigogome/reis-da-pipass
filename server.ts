import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  hashPasscode,
  signAdminToken,
  verifyAdminToken,
  verifyPasscode,
  verifyPlainPasscodeTimingSafe,
} from './src/game/adminAuth.ts';
import { validateWorldMapDocument } from './src/game/worldMapData.ts';

const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, '.data');
const ADMIN_AUTH_FILE = resolveConfinedPath('admin-auth.json');
const WORLD_MAP_FILE = resolveConfinedPath('world-map.json');
const SESSION_SECRET_FILE = resolveConfinedPath('session-secret');

function resolveConfinedPath(filename: string): string {
  const target = path.resolve(DATA_DIR, filename);
  if (!target.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return target;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function loadOrCreateSessionSecret(): string {
  const envSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  try {
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const stored = fs.readFileSync(SESSION_SECRET_FILE, 'utf8').trim();
      if (stored.length >= 32) return stored;
    }
    ensureDataDir();
    const fresh = randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, fresh, { encoding: 'utf8', mode: 0o600 });
    return fresh;
  } catch {
    return randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();

const revokedTokenJtis = new Set<string>();

interface RateLimitBucket {
  failures: number;
  windowStart: number;
}

const authAttempts = new Map<string, RateLimitBucket>();
const RATE_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILURES = 8;

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = authAttempts.get(ip);
  if (!bucket) return false;
  if (now - bucket.windowStart > RATE_WINDOW_MS) {
    authAttempts.delete(ip);
    return false;
  }
  return bucket.failures >= MAX_FAILURES;
}

function recordAuthFailure(ip: string): void {
  const now = Date.now();
  const bucket = authAttempts.get(ip);
  if (!bucket || now - bucket.windowStart > RATE_WINDOW_MS) {
    authAttempts.set(ip, { failures: 1, windowStart: now });
  } else {
    bucket.failures += 1;
  }
}

function clearAuthFailures(ip: string): void {
  authAttempts.delete(ip);
}

interface StoredAdminAuth {
  version: 1;
  passcodeHash: string;
  createdAt: string;
}

function getEnvPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE?.trim();
  return val && val.length > 0 ? val : null;
}

function readStoredAdminAuth(): StoredAdminAuth | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminAuth>;
    if (
      parsed.version === 1 &&
      typeof parsed.passcodeHash === 'string' &&
      parsed.passcodeHash.startsWith('scrypt$')
    ) {
      return parsed as StoredAdminAuth;
    }
    return null;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const tok = header.slice(7).trim();
  return tok.length > 0 ? tok : null;
}

function isTokenAuthorized(token: string | null): boolean {
  const check = verifyAdminToken(token, SESSION_SECRET);
  if (!check.valid || !check.payload) return false;
  if (revokedTokenJtis.has(check.payload.jti)) return false;
  return true;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenAuthorized(token)) {
    res.status(401).json({ error: 'Autorização de administrador necessária.' });
    return;
  }
  next();
}

function writeFileAtomic(targetPath: string, content: string): void {
  ensureDataDir();
  const tmpPath = `${targetPath}.${randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, targetPath);
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  // --- Admin Auth Endpoints ---
  app.get('/api/admin/status', (req: Request, res: Response) => {
    const envPass = getEnvPasscode();
    const stored = envPass ? null : readStoredAdminAuth();
    const configured = Boolean(envPass || stored);
    const token = extractBearerToken(req);
    const authenticated = isTokenAuthorized(token);
    res.json({
      configured,
      needsClaim: !configured,
      mode: envPass ? 'env' : 'local_claim',
      authenticated,
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
      return;
    }

    if (getEnvPasscode() || readStoredAdminAuth()) {
      res.status(409).json({
        error: 'A senha de administrador já está configurada. Faça login.',
      });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 6 || password.length > 128) {
      recordAuthFailure(ip);
      res.status(400).json({
        error: 'A senha de administrador deve ter entre 6 e 128 caracteres.',
      });
      return;
    }

    const record: StoredAdminAuth = {
      version: 1,
      passcodeHash: hashPasscode(password),
      createdAt: new Date().toISOString(),
    };

    try {
      ensureDataDir();
      // Exclusive file creation prevents race-condition overwrites
      fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx',
      });
    } catch {
      res.status(409).json({
        error: 'A senha de administrador já foi configurada.',
      });
      return;
    }

    clearAuthFailures(ip);
    const { token, expiresAt } = signAdminToken(SESSION_SECRET);
    res.status(201).json({ token, expiresAt });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({
        error: 'Muitas tentativas inválidas. Aguarde alguns minutos.',
      });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password) {
      recordAuthFailure(ip);
      res.status(400).json({ error: 'Informe a senha de administrador.' });
      return;
    }

    const envPass = getEnvPasscode();
    let ok = false;
    if (envPass) {
      ok = verifyPlainPasscodeTimingSafe(password, envPass);
    } else {
      const stored = readStoredAdminAuth();
      if (!stored) {
        res.status(412).json({
          error: 'Nenhuma senha de administrador definida ainda. Defina a senha inicial.',
        });
        return;
      }
      ok = verifyPasscode(password, stored.passcodeHash);
    }

    if (!ok) {
      recordAuthFailure(ip);
      res.status(401).json({ error: 'Senha de administrador incorreta.' });
      return;
    }

    clearAuthFailures(ip);
    const { token, expiresAt } = signAdminToken(SESSION_SECRET);
    res.json({ token, expiresAt });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    const check = verifyAdminToken(token, SESSION_SECRET);
    if (check.valid && check.payload) {
      revokedTokenJtis.add(check.payload.jti);
    }
    res.json({ ok: true });
  });

  // --- Persistent World Map Endpoints ---
  app.get('/api/map', (_req: Request, res: Response) => {
    try {
      if (!fs.existsSync(WORLD_MAP_FILE)) {
        res.json({ map: null, source: 'default' });
        return;
      }
      const raw = fs.readFileSync(WORLD_MAP_FILE, 'utf8');
      const parsed = validateWorldMapDocument(JSON.parse(raw));
      if (!parsed) {
        res.json({ map: null, source: 'default' });
        return;
      }
      res.json({ map: parsed, source: 'saved' });
    } catch {
      res.status(500).json({ error: 'Falha ao carregar o mapa salvo.' });
    }
  });

  app.put('/api/map', requireAdmin, (req: Request, res: Response) => {
    const candidate = req.body?.map ?? req.body;
    const validated = validateWorldMapDocument(candidate);
    if (!validated) {
      res.status(400).json({ error: 'Formato de mapa inválido.' });
      return;
    }
    validated.savedAt = new Date().toISOString();

    try {
      writeFileAtomic(WORLD_MAP_FILE, JSON.stringify(validated));
      res.json({
        ok: true,
        savedAt: validated.savedAt,
        counts: {
          houses: validated.houses.length,
          trees: validated.trees.length,
          poles: validated.poles.length,
          wireLinks: validated.wireLinks.length,
          asphaltRoads: validated.asphaltRoads.length,
          dirtRoads: validated.dirtRoads.length,
          sidewalks: validated.sidewalks.length,
          walls: validated.walls.length,
          props: validated.props.length,
          terrainMods: validated.terrainMods.length,
          bots: validated.bots?.length ?? 0,
          xepeiros: validated.xepeiros?.length ?? 0,
        },
      });
    } catch {
      res.status(500).json({ error: 'Falha ao gravar o mapa no servidor.' });
    }
  });

  app.post('/api/map/reset', requireAdmin, (_req: Request, res: Response) => {
    try {
      if (fs.existsSync(WORLD_MAP_FILE)) {
        fs.unlinkSync(WORLD_MAP_FILE);
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Falha ao restaurar o mapa padrão.' });
    }
  });

  // --- Vite Middleware (Dev) or Dist Static Serving (Prod) ---
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`REI DA PIPA 3D server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
