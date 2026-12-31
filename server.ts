import { execFileSync } from 'child_process';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import { promises as fsPromises } from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { PKPass, PassType } from 'passkit-generator';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export type CourseType = 'asignatura' | 'taller' | 'practica' | 'unipersonal';

export interface AnalyzedCourse {
  code: string;
  name: string;
  uv: number;
  courseType: CourseType;
  difficulty: 'facil' | 'media' | 'dificil';
  difficultyScore: number;
  difficultyReason: string;
  prerequisites: string[];
  blockOrder: number;
}

function inferCourseTypeServer(name: string, rawType?: unknown): CourseType {
  const explicit = String(rawType ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (explicit === 'taller') return 'taller';
  if (explicit === 'practica') return 'practica';
  if (explicit === 'unipersonal') return 'unipersonal';
  if (explicit === 'asignatura') return 'asignatura';

  const normName = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/\bunipersonal(es)?\b|\btutoria individual\b|\binstrumento principal\b/.test(normName)) {
    return 'unipersonal';
  }
  if (/\btaller(es)?\b/.test(normName)) {
    return 'taller';
  }
  if (
    /\bpractica(s)?\b|\bpráctica(s)?\b|\bpracticum\b|\bpasantia\b|\bservicio social\b/.test(
      normName
    )
  ) {
    return 'practica';
  }
  return 'asignatura';
}

function isTransientError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  const status = (error as { status?: number })?.status;
  return (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    status === 429 ||
    raw.includes('503') ||
    raw.includes('502') ||
    raw.includes('504') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('429')
  );
}

function formatGeminiError(error: unknown, fallbackMessage: string): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      message:
        'El servicio de análisis está experimentando alta demanda temporal. Por favor intenta de nuevo en unos segundos, o prueba cargando una Plantilla UNAH mientras tanto.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Se alcanzó el límite temporal de análisis. Espera unos segundos e intenta de nuevo.',
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'No se pudo autenticar la clave del servicio en el servidor. Revisa Settings > Secrets.',
    };
  }
  return { status: 500, message: raw || fallbackMessage };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithResilience(params: {
  contents: unknown;
  systemInstruction?: string;
  responseSchema: unknown;
}) {
  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
    { model: 'gemini-3.1-flash-lite', delayMs: 350 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 1200 },
    { model: 'gemini-3.1-flash-lite', delayMs: 2000 },
  ];

  let lastError: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await sleep(step.delayMs);
    }
    try {
      return await ai.models.generateContent({
        model: step.model,
        contents: params.contents as never,
        config: {
          ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
          ...(step.thinkingLevel ? { thinkingConfig: { thinkingLevel: step.thinkingLevel } } : {}),
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema as never,
        },
      });
    } catch (error) {
      lastError = error;
      if (!isTransientError(error)) {
        throw error;
      }
    }
  }
  throw lastError;
}

// ---------- Internal Session & Local Account Authentication ----------

interface VerifiedInternalUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  authKind: 'internal';
  accountNumber?: string;
}

function parseCookieHeaderValue(req: Request, cookieName: string): string {
  const rawCookie = String(req.headers.cookie || '');
  if (!rawCookie) return '';
  for (const part of rawCookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    if (k === cookieName) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return '';
}

const INST_SESSION_COOKIE = 'unah_inst_session';

function sanitizeUniversityAccountNumber(raw?: string | null): string {
  const digits = String(raw ?? '').replace(/\D+/g, '').trim();
  return /^\d{8,15}$/.test(digits) ? digits : '';
}

async function signInstitutionalSessionToken(payload: {
  instId: string;
  email: string;
  accountNumber: string;
}): Promise<string> {
  const key = await getVaultSecretKey();
  const body = {
    instId: payload.instId,
    email: payload.email.toLowerCase().trim(),
    accountNumber: sanitizeUniversityAccountNumber(payload.accountNumber),
    exp: Math.floor(Date.now() / 1000) + 180 * 24 * 3600,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

async function verifyInstitutionalSession(req: Request): Promise<VerifiedInternalUser | null> {
  let token = '';
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.startsWith('Institutional ')) {
    token = authHeader.slice(14).trim();
  } else if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    token = parseCookieHeaderValue(req, INST_SESSION_COOKIE);
  }
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const key = await getVaultSecretKey();
    const expectedSig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      instId?: string;
      email?: string;
      accountNumber?: string;
      exp?: number;
    };
    if (!parsed.instId || !parsed.exp || parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      uid: parsed.instId,
      email: String(parsed.email || ''),
      emailVerified: true,
      authKind: 'internal',
      accountNumber: String(parsed.accountNumber || ''),
    };
  } catch {
    return null;
  }
}

async function verifyAnyAuthenticatedUser(req: Request): Promise<VerifiedInternalUser | null> {
  return verifyInstitutionalSession(req);
}

async function requireAuthenticatedUser(req: Request, res: Response): Promise<VerifiedInternalUser | null> {
  const user = await verifyInstitutionalSession(req);
  if (user) {
    return user;
  }

  res.status(401).json({ error: 'Sesión no autorizada. Inicia sesión nuevamente.' });
  return null;
}

// ---------- Server-Side AES-256-GCM Credential Vault ----------

const IS_VERCEL_RUNTIME = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const VAULT_DIR = IS_VERCEL_RUNTIME
  ? path.resolve('/tmp', '.unah-vault')
  : path.resolve(__dirname, '.unah-vault');
const VAULT_KEY_PATH = path.join(VAULT_DIR, '.vault.key');

const asyncLocks = new Map<string, Promise<unknown>>();

async function withAsyncLock<T>(lockKey: string, task: () => Promise<T>): Promise<T> {
  const previous = asyncLocks.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.catch(() => undefined).then(() => current);
  asyncLocks.set(lockKey, chained);

  await previous.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (asyncLocks.get(lockKey) === chained) {
      asyncLocks.delete(lockKey);
    }
  }
}

async function atomicWriteFile(
  targetPath: string,
  content: string,
  mode = 0o600
): Promise<void> {
  const dir = path.dirname(targetPath);
  await fsPromises.mkdir(dir, { recursive: true, mode: 0o700 });
  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await fsPromises.writeFile(tmpPath, content, { encoding: 'utf-8', mode });
    await fsPromises.rename(tmpPath, targetPath);
  } catch (err) {
    await fsPromises.unlink(tmpPath).catch(() => undefined);
    throw err;
  }
}

let cachedVaultSecretKey: Buffer | null = null;

async function getVaultSecretKey(): Promise<Buffer> {
  const envSecret = String(process.env.VAULT_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (cachedVaultSecretKey) {
    return cachedVaultSecretKey;
  }
  return withAsyncLock('vault-key', async () => {
    if (cachedVaultSecretKey) {
      return cachedVaultSecretKey;
    }
    await fsPromises.mkdir(VAULT_DIR, { recursive: true, mode: 0o700 });
    try {
      const existing = (await fsPromises.readFile(VAULT_KEY_PATH, 'utf-8')).trim();
      if (existing.length >= 32) {
        cachedVaultSecretKey = Buffer.from(existing, 'hex').subarray(0, 32);
        return cachedVaultSecretKey;
      }
    } catch {
      // Generate runtime key file cleanly
    }
    const generated = crypto.randomBytes(32);
    await atomicWriteFile(VAULT_KEY_PATH, generated.toString('hex'), 0o600);
    cachedVaultSecretKey = generated;
    return generated;
  });
}

interface StoredUnahCredentials {
  unahUser: string;
  unahPassword: string;
  registroPassword?: string;
  campusUser?: string;
  campusPassword?: string;
  accountNumber: string;
  identityNumber?: string;
  institutionalEmail?: string;
  studentName?: string;
  careerName?: string;
  facultyName?: string;
  qrProfileUrl?: string;
  linkedAt: string;
  lastSyncAt?: string;
}

function vaultFilePathForUid(uid: string): string {
  const digest = crypto.createHash('sha256').update(uid).digest('hex');
  return path.join(VAULT_DIR, `${digest}.enc`);
}

async function saveEncryptedUnahCredentials(uid: string, payload: StoredUnahCredentials): Promise<void> {
  return withAsyncLock(`vault:${uid}`, async () => {
    const key = await getVaultSecretKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = JSON.stringify(payload);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const envelope = JSON.stringify({
      v: 1,
      iv: iv.toString('base64'),
      tag: authTag.toString('base64'),
      data: encrypted.toString('base64'),
    });
    await atomicWriteFile(vaultFilePathForUid(uid), envelope, 0o600);
  });
}

async function loadEncryptedUnahCredentials(uid: string): Promise<StoredUnahCredentials | null> {
  try {
    const raw = await fsPromises.readFile(vaultFilePathForUid(uid), 'utf-8');
    const envelope = JSON.parse(raw) as { iv: string; tag: string; data: string };
    const key = await getVaultSecretKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(envelope.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(envelope.data, 'base64')),
      decipher.final(),
    ]).toString('utf-8');
    const parsed = JSON.parse(decrypted) as StoredUnahCredentials;
    if (parsed && typeof parsed === 'object') {
      const cleanName = sanitizeExtractedStudentName(parsed.studentName || '');
      const cleanDni = sanitizeExtractedIdentityNumber(parsed.identityNumber || '');
      const cleanEmail = sanitizeExtractedInstitutionalEmail(parsed.institutionalEmail || '');
      parsed.accountNumber = sanitizeUniversityAccountNumber(parsed.accountNumber);
      parsed.studentName = cleanName || undefined;
      parsed.identityNumber = cleanDni || undefined;
      parsed.institutionalEmail = cleanEmail || undefined;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function deleteEncryptedUnahCredentials(uid: string): Promise<void> {
  return withAsyncLock(`vault:${uid}`, async () => {
    try {
      await fsPromises.unlink(vaultFilePathForUid(uid));
    } catch {
      // Ignore if missing
    }
  });
}

interface StoredVoaeCredentials {
  accountNumber: string;
  voaePassword: string;
  linkedAt: string;
  lastSyncAt?: string;
}

function voaeVaultFilePathForUid(uid: string): string {
  const digest = crypto.createHash('sha256').update(`voae:${uid}`).digest('hex');
  return path.join(VAULT_DIR, `${digest}.enc`);
}

async function saveEncryptedVoaeCredentials(uid: string, payload: StoredVoaeCredentials): Promise<void> {
  return withAsyncLock(`voae:${uid}`, async () => {
    const key = await getVaultSecretKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = JSON.stringify(payload);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const envelope = JSON.stringify({
      v: 1,
      iv: iv.toString('base64'),
      tag: authTag.toString('base64'),
      data: encrypted.toString('base64'),
    });
    await atomicWriteFile(voaeVaultFilePathForUid(uid), envelope, 0o600);
  });
}

async function loadEncryptedVoaeCredentials(uid: string): Promise<StoredVoaeCredentials | null> {
  try {
    const raw = await fsPromises.readFile(voaeVaultFilePathForUid(uid), 'utf-8');
    const envelope = JSON.parse(raw) as { iv: string; tag: string; data: string };
    const key = await getVaultSecretKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(envelope.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(envelope.data, 'base64')),
      decipher.final(),
    ]).toString('utf-8');
    return JSON.parse(decrypted) as StoredVoaeCredentials;
  } catch {
    return null;
  }
}

async function deleteEncryptedVoaeCredentials(uid: string): Promise<void> {
  return withAsyncLock(`voae:${uid}`, async () => {
    try {
      await fsPromises.unlink(voaeVaultFilePathForUid(uid));
    } catch {
      // Ignore if missing
    }
  });
}

function maskUsername(value: string): string {
  const clean = value.trim();
  if (clean.length <= 4) return '****';
  if (clean.includes('@')) {
    const [local, domain] = clean.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  return `${clean.slice(0, 3)}***${clean.slice(-2)}`;
}

interface AccountBindingRecord {
  uid: string;
  maskedEmail: string;
  boundAt: string;
}

const ACCOUNT_BINDINGS_PATH = path.join(VAULT_DIR, 'account-bindings.json');

async function computeAccountHmac(accountNumber: string): Promise<string> {
  const normalized = accountNumber.replace(/\D/g, '').trim();
  const key = await getVaultSecretKey();
  return crypto.createHmac('sha256', key).update(`unah-acct:${normalized}`).digest('hex');
}

async function readAccountBindings(): Promise<Record<string, AccountBindingRecord>> {
  try {
    const raw = await fsPromises.readFile(ACCOUNT_BINDINGS_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, AccountBindingRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeAccountBindings(map: Record<string, AccountBindingRecord>): Promise<void> {
  await atomicWriteFile(ACCOUNT_BINDINGS_PATH, JSON.stringify(map), 0o600);
}

async function validateAndBindUniversityAccount(params: {
  accountNumber: string;
  uid: string;
  email: string;
  persistBinding: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanAccount = params.accountNumber.replace(/\D/g, '').trim();
  if (!/^\d{8,15}$/.test(cleanAccount)) {
    return { ok: true };
  }

  return withAsyncLock('account-bindings', async () => {
    const existingCreds = await loadEncryptedUnahCredentials(params.uid);
    const existingValidAccount = sanitizeUniversityAccountNumber(existingCreds?.accountNumber);
    if (existingValidAccount && existingValidAccount !== cleanAccount) {
      return {
        ok: false,
        error: `Esta cuenta interna (${params.email || 'actual'}) ya está asociada a la cuenta universitaria ${existingValidAccount}. Cada estudiante debe usar su propia sesión para su número de cuenta.`,
      };
    }

    const acctHash = await computeAccountHmac(cleanAccount);
    const bindings = await readAccountBindings();
    const existingOwner = bindings[acctHash];
    if (existingOwner && existingOwner.uid !== params.uid) {
      const ownerHint = existingOwner.maskedEmail ? ` (${existingOwner.maskedEmail})` : '';
      return {
        ok: false,
        error: `La cuenta universitaria ${cleanAccount} ya está vinculada a otra cuenta interna registrada${ownerHint}. Inicia sesión con esa cuenta para acceder.`,
      };
    }

    if (params.persistBinding) {
      // Ensure a single UID isn't holding stale bindings for another account
      for (const [k, v] of Object.entries(bindings)) {
        if (v.uid === params.uid && k !== acctHash) {
          delete bindings[k];
        }
      }
      bindings[acctHash] = {
        uid: params.uid,
        maskedEmail: params.email ? maskUsername(params.email) : '',
        boundAt: new Date().toISOString(),
      };
      await writeAccountBindings(bindings);
    }

    return { ok: true };
  });
}

async function releaseUniversityAccountBindingForUid(uid: string): Promise<void> {
  return withAsyncLock('account-bindings', async () => {
    const bindings = await readAccountBindings();
    let changed = false;
    for (const [k, v] of Object.entries(bindings)) {
      if (v.uid === uid) {
        delete bindings[k];
        changed = true;
      }
    }
    if (changed) {
      await writeAccountBindings(bindings);
    }
  });
}

// ---------- Internal Local Accounts & Encrypted Workspace Store ----------

const LOCAL_ACCOUNTS_PATH = path.join(VAULT_DIR, 'local-accounts.json');
const WORKSPACES_DIR = path.join(VAULT_DIR, 'workspaces');

interface LocalAccountRecord {
  uid: string;
  username: string;
  email: string;
  displayName: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

async function readLocalAccounts(): Promise<Record<string, LocalAccountRecord>> {
  try {
    const raw = await fsPromises.readFile(LOCAL_ACCOUNTS_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, LocalAccountRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeLocalAccounts(accounts: Record<string, LocalAccountRecord>): Promise<void> {
  await atomicWriteFile(LOCAL_ACCOUNTS_PATH, JSON.stringify(accounts), 0o600);
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function workspaceFilePathForUid(uid: string): string {
  const digest = crypto.createHash('sha256').update(`ws:${uid}`).digest('hex');
  return path.join(WORKSPACES_DIR, `${digest}.json`);
}

async function readInternalWorkspace(uid: string): Promise<Record<string, unknown> | null> {
  try {
    const raw = await fsPromises.readFile(workspaceFilePathForUid(uid), 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      const wp = parsed.profile as Record<string, unknown> | undefined;
      if (wp && typeof wp === 'object' && typeof wp.displayName === 'string') {
        if (isPlaceholderStudentNameServer(wp.displayName, String(wp.institutionalEmail || ''))) {
          wp.displayName = 'Estudiante UNAH';
        }
      }
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeInternalWorkspace(uid: string, workspace: Record<string, unknown>): Promise<void> {
  return withAsyncLock(`ws:${uid}`, async () => {
    await atomicWriteFile(workspaceFilePathForUid(uid), JSON.stringify(workspace), 0o600);
  });
}

// ---------- Cookie Jar & UNAH Portal Sync Helpers ----------

class SimpleCookieJar {
  private cookies = new Map<string, string>();

  absorbFromHeaders(headers: Headers) {
    const anyHeaders = headers as unknown as { getSetCookie?: () => string[] };
    const setCookies =
      typeof anyHeaders.getSetCookie === 'function'
        ? anyHeaders.getSetCookie()
        : headers.get('set-cookie')
          ? [headers.get('set-cookie') as string]
          : [];

    for (const raw of setCookies) {
      const parts = raw.split(';');
      const firstPart = parts[0]?.trim();
      if (!firstPart) continue;
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (!name) continue;
      const attrStr = parts.slice(1).join(';').toLowerCase();
      const isExpired =
        /max-age\s*=\s*0\b/.test(attrStr) ||
        /expires\s*=[^;]*(?:1970|1969)/.test(attrStr) ||
        val === '';
      if (isExpired) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  toHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
}

const UNAH_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function fetchWithCookies(
  jar: SimpleCookieJar,
  initialUrl: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    requireUnahHost?: boolean;
  } = {},
  maxRedirects = 8
): Promise<{ response: globalThis.Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  let method = (init.method || 'GET').toUpperCase();
  let body = init.body;
  const timeoutMs = init.timeoutMs ?? 9000;
  const requireUnahHost = init.requireUnahHost ?? true;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsedCurrent = new URL(currentUrl);
    if (requireUnahHost && !isAllowedUnahHost(parsedCurrent.hostname)) {
      throw new Error('OUTSIDE_UNAH');
    }

    const cookieHeader = jar.toHeader();
    const reqHeaders: Record<string, string> = {
      'User-Agent': UNAH_BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-HN,es;q=0.9,en;q=0.8',
      ...(init.headers || {}),
    };
    if (cookieHeader) {
      reqHeaders.Cookie = cookieHeader;
    } else {
      delete reqHeaders.Cookie;
    }
    if (method === 'GET' || method === 'HEAD') {
      delete reqHeaders['Content-Type'];
    }

    const resp = await fetch(currentUrl, {
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: reqHeaders,
      ...(body !== undefined && method !== 'GET' && method !== 'HEAD' ? { body } : {}),
    });

    jar.absorbFromHeaders(resp.headers);

    const status = resp.status;
    const location = resp.headers.get('location');
    if (status >= 300 && status < 400 && location) {
      // Drain body cleanly before following redirect
      await resp.arrayBuffer().catch(() => undefined);
      const nextUrl = new URL(location, currentUrl).toString();
      if (requireUnahHost && !isAllowedUnahHost(new URL(nextUrl).hostname)) {
        throw new Error('OUTSIDE_UNAH');
      }
      if (status === 301 || status === 302 || status === 303) {
        method = 'GET';
        body = undefined;
      }
      currentUrl = nextUrl;
      continue;
    }

    return { response: resp, finalUrl: currentUrl };
  }

  throw new Error('TOO_MANY_REDIRECTS');
}

function normalizeCourseCode(code: string): string {
  return code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function formatStandardUnahCode(code: string): string {
  const clean = code.trim().toUpperCase().replace(/\s+/g, '');
  const match = clean.match(/^([A-Z]{2,6})-?(\d{2,4}[A-Z]?)$/);
  if (match) {
    return `${match[1]}-${match[2]}`;
  }
  return clean.slice(0, 24);
}

function htmlToStructuredText(html: string): string {
  const withoutTags = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|dt|dd)>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, '\t')
    .replace(/<[^>]+>/g, ' ');
  return decodeBasicHtmlEntities(withoutTags)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

function normalizePacLabel(yearRaw: string, periodRaw: string): string {
  const year = yearRaw.trim();
  const p = periodRaw.trim().toUpperCase().replace(/^0+/, '');
  if (p === '1' || p === 'I' || p === 'IPAC') return `${year} - I PAC`;
  if (p === '2' || p === 'II' || p === 'IIPAC') return `${year} - II PAC`;
  if (p === '3' || p === 'III' || p === 'IIIPAC') return `${year} - III PAC`;
  return `${year} - ${p} PAC`;
}

function extractCareerFromRegistroText(text: string): string {
  const match = text.match(/(?:^|\n|\|)\s*Carrera\s*[:\t]+\s*([^\n\t|]{3,120})/i);
  if (!match) return '';
  const candidate = match[1].replace(/\s{2,}.*$/, '').trim();
  if (candidate.length < 3 || candidate.toLowerCase().includes('centro')) return '';
  return candidate.slice(0, 160);
}

function extractHtmlWithInputsText(html: string): string {
  const inputLines: string[] = [];
  const inputRe = /<input\b([^>]+)>/gi;
  let im: RegExpExecArray | null;
  while ((im = inputRe.exec(html)) !== null) {
    const attrs = im[1] || '';
    const type = (attrs.match(/\btype=["']([^"']+)["']/i)?.[1] ?? 'text').toLowerCase();
    if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'password' || type === 'image') {
      continue;
    }
    const labelAttr = decodeBasicHtmlEntities(
      attrs.match(/\b(?:id|name|placeholder|aria-label)=["']([^"']+)["']/i)?.[1] ?? ''
    ).trim();
    const valAttr = decodeBasicHtmlEntities(attrs.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '').trim();
    if (valAttr && !/^(?:ingresar|entrar|aceptar|cancelar|buscar)$/i.test(valAttr)) {
      inputLines.push(labelAttr ? `${labelAttr}: ${valAttr}` : valAttr);
    }
  }
  const baseText = htmlToStructuredText(html);
  return inputLines.length > 0 ? `${baseText}\n${inputLines.join('\n')}` : baseText;
}

function sanitizeExtractedStudentName(raw: string): string {
  const cleaned = decodeBasicHtmlEntities(String(raw ?? ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/[!¡?¿]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:usted\s+se\s+ha\s+identificado\s+como|identificado\s+como|logged\s+in\s+as)\s*[:-]*\s*/i, '')
    .replace(/^(?:19|20)\d{9}\s*(?:[-|:•·—–]+\s*|\s+)/, '')
    .replace(
      /^(?:nombre(?:\s+completo|\s+del\s+estudiante|\s+del\s+alumno|\s+estudiante|\s+alumno|\s+y\s+apellidos?)?|nombres?(?:\s+y\s+apellidos?)?|apellidos?(?:\s+y\s+nombres?)?|estudiante|alumno|bienvenid[oa@x](?:\s*\(a\))?|hola|saludos|usuario)\s*(?:[:|,-]+|\s+(?=[A-ZÁÉÍÓÚÑÜ]))\s*/i,
      ''
    )
    .replace(/\(\s*(?:cerrar\s+sesi[oó]n|salir|ver\s+perfil|\d[\d\s-]{3,20})\s*\)\s*$/gi, '')
    .replace(
      /\s*(?:[|•·—–]+|\s+-\s+)\s*(?:cerrar\s+sesi[oó]n|salir|ver\s+perfil|mi\s+perfil|perfil|sistema\s+de\s+registro|registro\s+unah|campus\s+virtual|art[ií]culo\s*140|voae|unah|inicio|men[uú]|logout|log\s*out|sign\s*out)\b[\s\S]*$/i,
      ''
    )
    .replace(
      /\s+(?:No\.?\s*de\s*Cuenta|N[úu]mero\s+de\s+Cuenta|Cuenta|Carrera|Centro(?:\s+Regional)?|Índice|Indice|Período|Periodo|Identidad|Estado|Correo(?:\s+Institucional)?|E-?mail|Facultad|Modalidad|Plan\s+de\s+Estudio|Secci[oó]n|Sede)\b[\s\S]*$/i,
      ''
    )
    .replace(/\(\s*\d[\d\s-]{3,20}\)\s*$/g, '')
    .replace(/^[-|:•·—–,\s]+|[-|:•·—–,\s]+$/g, '')
    .trim();

  if (
    cleaned.length < 5 ||
    cleaned.length > 120 ||
    /^[a-záéíóúñü]/.test(cleaned) ||
    /^(?:a|al|del?|el|la|los|las|en|por|para|con)\s+/i.test(cleaned) ||
    /\d/.test(cleaned) ||
    cleaned.includes('@') ||
    cleaned.includes('_') ||
    (!cleaned.includes(' ') && cleaned.includes('.')) ||
    /\b[a-z0-9_-]+\.[a-z0-9_-]+\b/i.test(cleaned) ||
    /https?:\/\/|www\./i.test(cleaned) ||
    /\b(?:ingresar|acceder|entrar|salir|cerrar|aceptar|enviar|cancelar|guardar|buscar|continuar|registrarse|recuperar|invitado|guest|perfil|inicio|men[uú]|ayuda|volver|actualizar|sincronizar|iniciar\s+sesi|cerrar\s+sesi|contrase[nñ]?a?|registro\s+unah|sistema\s+de\s+registro|campus\s+virtual|universidad\s+nacional|olvid[oó]|ver\s+perfil|p[aá]gina\s+principal|tablero|[aá]rea\s+personal|forma\s*0?3|historial\s+acad|art[ií]culo\s*140|voae|no\s+disponible|sin\s+nombre|no\s+encontrad[oa]|no\s+aplica|sin\s+datos|ingenier[ií]a|licenciatura|facultad|carrera|departamento|plan\s+de\s+estudio|ciudad\s+universitaria|centro\s+regional|valle\s+de\s+sula|incorrect[oa]|inv[aá]lid[oa]|credencial(?:es)?|personal\s+unah|docente|catedr[aá]tico|moodle|login|logout|signin|signup|submit|correo\s+institucional|dipp|asignatura|estad[ií]stica|sociolog[ií]a|psicolog[ií]a|espa[nñ]ol|ingl[eé]s|matem[aá]tica|filosof[ií]a|historia|pedagog[ií]a|introducci[oó]n|bienvenid|unidad\s+\d|tema\s+\d|curso\s+de|programa\s+de|objetivo|silabo)\b/i.test(
      cleaned
    ) ||
    /^(?:estudiante\s+unah|usuario|estudiante|alumno|nombre(?:\s+completo)?|nombres?|apellidos?|unah)$/i.test(
      cleaned
    )
  ) {
    return '';
  }

  const meaningfulWords = cleaned
    .replace(/[,;:]+/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        /^[A-Za-zÁÉÍÓÚÑÜáéíóúñü'-]{2,}$/.test(w) &&
        !/^(?:de|la|el|y|o|en|al|del|los|las|un|una)$/i.test(w)
    );
  if (meaningfulWords.length < 2) {
    return '';
  }

  return cleaned;
}

function sanitizeExtractedInstructorName(raw: string): string {
  const withoutAvatarMarkup = String(raw ?? '')
    .replace(/<span[^>]*class=["'][^"']*userinitials[^"']*["'][^>]*>[\s\S]*?<\/span>/gi, ' ')
    .replace(/<img\b[^>]*>/gi, ' ');

  const cleaned = decodeBasicHtmlEntities(withoutAvatarMarkup)
    .replace(/<[^>]+>/g, ' ')
    .replace(/[!¡?¿]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:docente|catedr[aá]tic[oa]|profesor(?:a)?(?:\s+con\s+permiso\s+de\s+edici[oó]n)?|tutor(?:a)?|facilitador(?:a)?|instructor(?:a)?|maestr[oa])\s*(?:[:|,-]+|\s+(?=[A-ZÁÉÍÓÚÑÜ]))\s*/i,
      ''
    )
    .replace(/^(?:(?:M\.?Sc\.?|Ph\.?D\.?|Dr\.?a?\.?|Ing\.?|Lic\.?|Arq\.?|Mtr\.?|Abg\.?|Prof\.?)\s+)+/i, (m) => m.trim() + ' ')
    .replace(/\s*(?:[|•·—–]+|\s+-\s+)\s*(?:ver\s+perfil|enviar\s+mensaje|mensaje|campus\s+virtual|moodle|profesor|docente|catedr[aá]tico)\b[\s\S]*$/i, '')
    .replace(/^[-|:•·—–,\s]+|[-|:•·—–,\s]+$/g, '')
    .trim();

  if (
    cleaned.length < 5 ||
    cleaned.length > 110 ||
    /\d/.test(cleaned) ||
    cleaned.includes('@') ||
    cleaned.includes('_') ||
    /https?:\/\/|www\./i.test(cleaned) ||
    /\b(?:participantes|todos\s+los|seleccionar|ninguno|calificaciones|campus\s+virtual|sin\s+docente|por\s+asignar|no\s+disponible|no\s+aplica|moodle|estudiante|student|invitado|guest|iniciar\s+sesi|cerrar\s+sesi|ver\s+perfil|actualizar|tabla\s+de\s+participantes|mostrar\s+todos)\b/i.test(
      cleaned
    ) ||
    /^(?:docente|catedr[aá]tic[oa]|profesor(?:a)?|tutor(?:a)?|instructor(?:a)?)$/i.test(cleaned)
  ) {
    return '';
  }

  const words = cleaned
    .replace(/[,;:]+/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        /^[A-Za-zÁÉÍÓÚÑÜáéíóúñü'.-]{2,}$/.test(w) &&
        !/^(?:de|la|el|y|o|en|al|del|los|las|un|una)$/i.test(w)
    );
  if (words.length < 2) {
    return '';
  }

  const normalizedSegments = cleaned
    .split(/\s*[\/;|]\s*/)
    .map((seg) => {
      let s = seg
        .replace(/^(?:docente|catedr[aá]tic[oa]|tutor(?:a)?|instructor(?:a)?)\s*[:\-]?\s*/i, '')
        .replace(/^(?:lic(?:enciado|enciada|da)?|prof(?:esor|esora|a)?)\.?\s+/i, '')
        .replace(/^(?:dr|dra|ing|msc|mgtr|arq|abg)\.?\s+/i, '')
        .trim();
      if (!s) return '';
      const letters = s.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, '');
      if (letters.length >= 2 && !/[a-záéíóúñü]/.test(letters)) {
        const particles = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san']);
        s = s
          .split(/\s+/)
          .map((w, idx) => {
            const lw = w.toLocaleLowerCase('es-HN');
            if (idx > 0 && particles.has(lw)) return lw;
            return lw.charAt(0).toLocaleUpperCase('es-HN') + lw.slice(1);
          })
          .join(' ');
      }
      return `Lic. ${s}`;
    })
    .filter(Boolean);

  return normalizedSegments.join(' / ').slice(0, 120);
}

function extractInstructorFromMoodleParticipantsHtml(html: string): string {
  if (!html || !/<tr\b/i.test(html)) return '';
  const trMatches = Array.from(html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi));
  const teachers: string[] = [];

  for (const tr of trMatches) {
    const rowHtml = tr[1];
    const isTeacherRole =
      /\b(?:profesor(?:a)?|docente|editingteacher|teacher|tutor(?:a)?|catedr[aá]tic[oa]|facilitador(?:a)?|instructor(?:a)?)\b/i.test(
        rowHtml
      );
    const isStudentRole = /\b(?:estudiante|student)\b/i.test(rowHtml) && !isTeacherRole;
    if (!isTeacherRole || isStudentRole) continue;

    // Extract anchor link inside the row pointing to user profile / view.php
    const userAnchors = Array.from(
      rowHtml.matchAll(/<a\b[^>]*href=["'][^"']*\/user\/(?:view|profile)\.php[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)
    );
    for (const ua of userAnchors) {
      const candidate = sanitizeExtractedInstructorName(ua[1]);
      if (candidate && !teachers.includes(candidate)) {
        teachers.push(candidate);
        break;
      }
    }

    if (teachers.length === 0) {
      const cellMatches = Array.from(rowHtml.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi));
      for (const cm of cellMatches) {
        if (/id=["']user-index|colroles|roles/i.test(cm[0])) continue;
        const candidate = sanitizeExtractedInstructorName(cm[1]);
        if (candidate && !teachers.includes(candidate)) {
          teachers.push(candidate);
          break;
        }
      }
    }
  }

  if (teachers.length === 0) return '';
  return teachers.slice(0, 2).join(' / ').slice(0, 120);
}

function extractInstructorFromMoodleCourseHtml(htmlOrText: string): string {
  if (!htmlOrText) return '';
  const teachers: string[] = [];

  // Moodle <ul class="teachers"> or .course-contacts block
  const teachersListRe = /<ul\b[^>]*class=["'][^"']*(?:teachers|course-contacts)[^"']*["'][^>]*>([\s\S]*?)<\/ul>/gi;
  let tm: RegExpExecArray | null;
  while ((tm = teachersListRe.exec(htmlOrText)) !== null) {
    const anchorRe = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
    let am: RegExpExecArray | null;
    while ((am = anchorRe.exec(tm[1])) !== null) {
      const candidate = sanitizeExtractedInstructorName(am[1]);
      if (candidate && !teachers.includes(candidate)) {
        teachers.push(candidate);
      }
    }
    if (teachers.length === 0) {
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let lm: RegExpExecArray | null;
      while ((lm = liRe.exec(tm[1])) !== null) {
        const candidate = sanitizeExtractedInstructorName(lm[1]);
        if (candidate && !teachers.includes(candidate)) {
          teachers.push(candidate);
        }
      }
    }
  }

  if (teachers.length > 0) {
    return teachers.slice(0, 2).join(' / ').slice(0, 120);
  }

  // Fallback plain-text teacher labels ("Docente: ...", "Catedrático: ...", "Profesor: ...")
  const plain = /<[a-z][\s\S]*>/i.test(htmlOrText)
    ? htmlToStructuredText(htmlOrText)
    : htmlOrText;
  const labelRe =
    /\b(?:Docente|Catedr[aá]tic[oa]|Profesor(?:a)?|Tutor(?:a)?)\s*[:\-]\s*([A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü'.\s]{4,75})(?:\r?\n|$|\s{2,})/gi;
  let lm2: RegExpExecArray | null;
  while ((lm2 = labelRe.exec(plain)) !== null) {
    const candidate = sanitizeExtractedInstructorName(lm2[1]);
    if (candidate) return candidate;
  }

  return '';
}

const GENERIC_UNAH_SUPPORT_EMAIL_RE =
  /^(?:consultas_?dipp|soportematricula(?:dipp)?|calificacionesdipp|archivo(?:\.[a-z0-9._-]+)?|soporte(?:[._-][a-z0-9]+)?|contacto|info|webmaster|admin|administrator|noreply|no-reply|notificaciones|postmaster|registro|admisiones|dipp|voae|rectoria|secretaria|comunicaciones|helpdesk|mesa\.?ayuda|servicioalestudiante|serviciosestudiantiles|correo|matricula|carnet)@/i;

function sanitizeExtractedInstitutionalEmail(raw: string): string {
  const cleaned = decodeBasicHtmlEntities(String(raw ?? ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/^mailto:/i, '')
    .trim()
    .replace(/^[\s"'`<(\[]+|[\s"'`>)\],.;:]+$/g, '')
    .toLowerCase();

  if (!cleaned || cleaned.length < 8 || cleaned.length > 120) return '';
  if (!/^[a-z0-9][a-z0-9._+-]{1,64}@(?:[a-z0-9-]+\.)*unah\.(?:edu\.)?hn$/i.test(cleaned)) {
    return '';
  }
  const localPart = cleaned.split('@')[0] || '';
  if (
    GENERIC_UNAH_SUPPORT_EMAIL_RE.test(cleaned) ||
    /\b(?:dipp|soporte|consultas|calificaciones|archivo|noreply|no-reply|webmaster)\b/i.test(localPart)
  ) {
    return '';
  }
  return cleaned;
}

function pickBestInstitutionalEmail(candidates: Array<string | undefined | null>): string {
  const valid = candidates
    .map((c) => sanitizeExtractedInstitutionalEmail(String(c ?? '')))
    .filter(Boolean);
  if (valid.length === 0) return '';

  // Prefer student Microsoft 365 domain (@unah.hn) over employee/institutional (@unah.edu.hn)
  const studentDomainMatch = valid.find((e) => e.endsWith('@unah.hn'));
  return studentDomainMatch || valid[0];
}

function extractInstitutionalEmailFromHtml(
  rawHtml: string,
  plainText = '',
  sourceUrl = ''
): string {
  const candidates: string[] = [];

  if (sourceUrl) {
    try {
      const parsedSource = new URL(sourceUrl, 'https://serviciosestudiantiles.unah.edu.hn');
      for (const paramKey of [
        'correo',
        'correo_institucional',
        'correoInstitucional',
        'institutionalEmail',
        'email',
        'mail',
      ]) {
        const val = parsedSource.searchParams.get(paramKey);
        if (val) candidates.push(val);
      }
    } catch {
      // Ignore malformed URL
    }
  }

  if (rawHtml) {
    const aspEmailRe =
      /<(?:span|label|div|p|td|th|strong|b|a)[^>]*\b(?:id|name)=["'][^"']*(?:lbl|lb|label|txt|hf|hdn|spn|ctl\d+)?[_-]?(?:correo(?:institucional|electronico|unah)?|email|e_?mail|mail)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|label|div|p|td|th|strong|b|a)>/gi;
    let m: RegExpExecArray | null;
    while ((m = aspEmailRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const anyInputRe = /<input\b([^>]+)>/gi;
    while ((m = anyInputRe.exec(rawHtml)) !== null) {
      const attrs = m[1] || '';
      const idName = attrs.match(/\b(?:id|name)=["']([^"']+)["']/i)?.[1] ?? '';
      if (/(?:correo|email|e_?mail|mail)/i.test(idName)) {
        const val = attrs.match(/\bvalue=["']([^"']{6,120})["']/i)?.[1];
        if (val) candidates.push(val);
      }
    }

    const tableEmailPairRe =
      /<t[hd][^>]*>[\s\S]{0,120}?(?:Correo(?:\s+(?:Institucional|Electr[oó]nico|UNAH|Personal))?|E-?mail|Email|Mail)\s*:?\s*<\/t[hd]>\s*<td[^>]*>([\s\S]{6,180}?)<\/td>/gi;
    while ((m = tableEmailPairRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const jsonEmailRe =
      /"(?:institutionalEmail|institutional_email|correoInstitucional|correo_institucional|correo|email|useremail|mail)"\s*:\s*"([^"\\]{6,120})"/gi;
    while ((m = jsonEmailRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    // Direct @unah.hn addresses anywhere in HTML (student emails)
    const studentUnahHnRe = /\b([a-z0-9][a-z0-9._+-]{1,64}@unah\.hn)\b/gi;
    while ((m = studentUnahHnRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }
  }

  const effectivePlain = plainText || (rawHtml ? htmlToStructuredText(rawHtml) : '');
  if (effectivePlain) {
    const labeledEmailRe =
      /(?:^|\n|\|)\s*(?:Correo(?:\s+(?:Institucional|Electr[oó]nico|UNAH|Personal))?|E-?mail|Email|Mail)\s*(?:[:\t|]+\s*|\s*\n\s*)([^\s<>|,\n]{6,120}@[^\s<>|,\n]+)/gi;
    let pm: RegExpExecArray | null;
    while ((pm = labeledEmailRe.exec(effectivePlain)) !== null) {
      if (pm[1]) candidates.push(pm[1]);
    }

    const plainStudentUnahHnRe = /\b([a-z0-9][a-z0-9._+-]{1,64}@unah\.hn)\b/gi;
    while ((pm = plainStudentUnahHnRe.exec(effectivePlain)) !== null) {
      if (pm[1]) candidates.push(pm[1]);
    }
  }

  return pickBestInstitutionalEmail(candidates);
}

function sanitizeExtractedIdentityNumber(raw: string): string {
  const digits = decodeBasicHtmlEntities(String(raw ?? ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\D+/g, '');
  // Honduran DNI is 13 digits starting with department 01-18
  if (!/^(0[1-9]|1[0-8])\d{11}$/.test(digits)) {
    return '';
  }
  if (/^(\d)\1{12}$/.test(digits) || digits.endsWith('000000000')) {
    return '';
  }
  const birthYear = Number(digits.slice(4, 8));
  if (Number.isNaN(birthYear) || birthYear < 1935 || birthYear > 2020) {
    return '';
  }
  return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
}

function pickBestIdentityNumber(candidates: Array<string | undefined | null>): string {
  for (const cand of candidates) {
    const clean = sanitizeExtractedIdentityNumber(String(cand ?? ''));
    if (clean) return clean;
  }
  return '';
}

function extractIdentityNumberFromHtml(
  rawHtml: string,
  plainText = '',
  sourceUrl = ''
): string {
  const candidates: string[] = [];

  if (sourceUrl) {
    try {
      const parsedSource = new URL(sourceUrl, 'https://serviciosestudiantiles.unah.edu.hn');
      for (const paramKey of [
        'identidad',
        'dni',
        'id_numero',
        'identity',
        'identityNumber',
        'nro_identidad',
        'numero_identidad',
      ]) {
        const val = parsedSource.searchParams.get(paramKey);
        if (val) candidates.push(val);
      }
    } catch {
      // Ignore malformed sourceUrl
    }
  }

  if (rawHtml) {
    const aspDniRe =
      /<(?:span|label|div|p|td|th|strong|b)[^>]*\b(?:id|name)=["'][^"']*(?:lbl|lb|label|txt|hf|hdn|spn|ctl\d+)?[_-]?(?:identidad|dni|cedula|documento|num_?id)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|label|div|p|td|th|strong|b)>/gi;
    let m: RegExpExecArray | null;
    while ((m = aspDniRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const anyInputDniRe = /<input\b([^>]+)>/gi;
    while ((m = anyInputDniRe.exec(rawHtml)) !== null) {
      const attrs = m[1] || '';
      const idName = attrs.match(/\b(?:id|name)=["']([^"']+)["']/i)?.[1] ?? '';
      if (/(?:identidad|dni|cedula|documento)/i.test(idName)) {
        const val = attrs.match(/\bvalue=["']([^"']{11,24})["']/i)?.[1];
        if (val) candidates.push(val);
      }
    }

    const tableDniPairRe =
      /<t[hd][^>]*>[\s\S]{0,120}?(?:(?:N[úu]mero\s+de\s+|No\.?\s*)?Identidad|DNI|C[eé]dula)\s*:?\s*<\/t[hd]>\s*<td[^>]*>([\s\S]{13,60}?)<\/td>/gi;
    while ((m = tableDniPairRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const jsonDniRe =
      /"(?:identityNumber|identity_number|identidad|numeroIdentidad|numero_identidad|dni)"\s*:\s*"([^"\\]{13,24})"/gi;
    while ((m = jsonDniRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }
  }

  const effectivePlain = plainText || (rawHtml ? htmlToStructuredText(rawHtml) : '');
  if (effectivePlain) {
    const labeledDniRe =
      /(?:^|\n|\|)\s*(?:(?:N[úu]mero\s+de\s+|No\.?\s*|N°\s*)?Identidad|DNI|Id\.?\s*Nacional)\s*(?:[:\t|#]+\s*|\s*\n\s*)([0-9][0-9\s-]{11,18}[0-9])/gi;
    let pm: RegExpExecArray | null;
    while ((pm = labeledDniRe.exec(effectivePlain)) !== null) {
      if (pm[1]) candidates.push(pm[1]);
    }

    const formattedDniRe = /\b((?:0[1-9]|1[0-8])\d{2}-\d{4}-\d{5})\b/g;
    while ((pm = formattedDniRe.exec(effectivePlain)) !== null) {
      if (pm[1]) candidates.push(pm[1]);
    }

    const unformattedDniRe = /\b((?:0[1-9]|1[0-8])\d{2}(?:19[4-9]\d|20[01]\d)\d{5})\b/g;
    while ((pm = unformattedDniRe.exec(effectivePlain)) !== null) {
      if (pm[1]) candidates.push(pm[1]);
    }
  }

  return pickBestIdentityNumber(candidates);
}

function isPlaceholderStudentNameServer(name?: string | null, email?: string | null): boolean {
  const clean = String(name ?? '').trim();
  if (!clean) return true;
  if (!sanitizeExtractedStudentName(clean)) return true;
  const emailPrefix = String(email ?? '')
    .split('@')[0]
    ?.trim()
    .toLowerCase();
  if (emailPrefix && clean.toLowerCase() === emailPrefix) {
    return true;
  }
  return false;
}

function pickBestStudentName(candidates: Array<string | undefined | null>): string {
  const valid = candidates
    .map((c) => sanitizeExtractedStudentName(String(c ?? '')))
    .filter(Boolean);
  if (valid.length === 0) return '';

  let best = valid[0];
  let bestScore = -1;
  for (const cand of valid) {
    const words = cand.split(/\s+/).filter((w) => w.length >= 2);
    const score = (words.length >= 2 ? 100 : 0) + Math.min(words.length, 6) * 10 + Math.min(cand.length, 50) * 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

function extractStudentNameFromHtml(rawHtml: string, plainText = ''): string {
  const candidates: string[] = [];

  if (rawHtml) {
    const cleanHtmlNoScripts = rawHtml
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ');

    const aspIdOrClassRe =
      /<(?:span|label|div|p|td|th|strong|b|h[1-6]|a)[^>]*\b(?:id|name|class)=["'][^"']*(?:(?:lbl|lb|label|txt|hf|hdn|spn|ctl\d+|user|student|profile)[_-]?(?:nombre(?:completo|estudiante|alumno|est)?|nombres|apellidos|estudiante|alumno|fullname|studentname|bienvenid[oa]|usuario(?:nombre)?|loginname|username|nom|name)|nombre[_-]?(?:completo|estudiante|alumno)|student[_-]?name|full[_-]?name|profile[-_]?dropdown__name|dipp[-_]?user[-_]?name)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|label|div|p|td|th|strong|b|h[1-6]|a)>/gi;
    let m: RegExpExecArray | null;
    while ((m = aspIdOrClassRe.exec(cleanHtmlNoScripts)) !== null) {
      const strippedInitials = m[1].replace(
        /<span[^>]*class=["'][^"']*(?:profile-initials|profile-avatar|userinitials|initials)[^"']*["'][^>]*>[\s\S]*?<\/span>/gi,
        ' '
      );
      candidates.push(strippedInitials);
    }

    const htmlGreetingRe =
      /(?:[Bb]ienvenid[oa@x](?:\/[oa])?(?:\s*\(a\))?|[Hh]ola)\s*[,:]?\s*(?:<[^>]{1,120}>\s*){0,4}([A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü'. -]{4,95})/g;
    while ((m = htmlGreetingRe.exec(cleanHtmlNoScripts)) !== null) {
      candidates.push(m[1]);
    }

    const dataAttrNameRe =
      /\bdata-(?:student|user|profile|full)[_-]?name=["']([^"']{4,120})["']/gi;
    while ((m = dataAttrNameRe.exec(cleanHtmlNoScripts)) !== null) {
      candidates.push(m[1]);
    }

    // Order-independent <input ...> scan (captures value even if it appears before id/name)
    const inputNombres: string[] = [];
    const inputApellidos: string[] = [];
    const anyInputRe = /<input\b([^>]+)>/gi;
    while ((m = anyInputRe.exec(rawHtml)) !== null) {
      const attrs = m[1] || '';
      const type = (attrs.match(/\btype=["']([^"']+)["']/i)?.[1] ?? 'text').toLowerCase();
      if (type === 'password' || type === 'submit' || type === 'button' || type === 'image') continue;
      const meta = [
        attrs.match(/\bid=["']([^"']+)["']/i)?.[1] ?? '',
        attrs.match(/\bname=["']([^"']+)["']/i)?.[1] ?? '',
        attrs.match(/\baria-label=["']([^"']+)["']/i)?.[1] ?? '',
        attrs.match(/\bplaceholder=["']([^"']+)["']/i)?.[1] ?? '',
      ]
        .join(' ')
        .toLowerCase();
      const val = attrs.match(/\bvalue=["']([^"']{2,120})["']/i)?.[1]?.trim() ?? '';
      if (!val) continue;
      if (/(?:apellido|lastname|surname)/i.test(meta)) {
        inputApellidos.push(val);
      } else if (/(?:nombre|fullname|studentname|firstname|estudiante|alumno)/i.test(meta)) {
        if (/(?:primer|segundo|nombres\b|firstname)/i.test(meta)) {
          inputNombres.push(val);
        }
        candidates.push(val);
      }
    }
    if (inputNombres.length > 0 && inputApellidos.length > 0) {
      candidates.push(`${inputNombres[0]} ${inputApellidos[0]}`);
    }

    const nombresMatch =
      rawHtml.match(
        /(?:id|name)=["'][^"']*(?:lbl|txt)[_-]?nombres?[^"']*["'][^>]*>([^<]{2,60})</i
      ) ||
      rawHtml.match(
        /<t[hd][^>]*>\s*Nombres?\s*:?\s*<\/t[hd]>\s*<td[^>]*>([^<]{2,60})</i
      );
    const apellidosMatch =
      rawHtml.match(
        /(?:id|name)=["'][^"']*(?:lbl|txt)[_-]?apellidos?[^"']*["'][^>]*>([^<]{2,60})</i
      ) ||
      rawHtml.match(
        /<t[hd][^>]*>\s*Apellidos?\s*:?\s*<\/t[hd]>\s*<td[^>]*>([^<]{2,60})</i
      );
    if (nombresMatch?.[1] && apellidosMatch?.[1]) {
      candidates.push(`${nombresMatch[1].trim()} ${apellidosMatch[1].trim()}`);
    }

    // Horizontal pairs: <th>Nombre</th><td>VALUE</td>, <dt>Nombre</dt><dd>VALUE</dd>, <label>Nombre</label><span>VALUE</span>
    const tablePairRe =
      /<t[hd][^>]*>[\s\S]{0,120}?(?:Nombre(?:\s+(?:Completo|del\s+Estudiante|del\s+Alumno|Estudiante|Alumno|y\s+Apellidos?))?|Nombres\s+y\s+Apellidos|Apellidos\s+y\s+Nombres|Estudiante|Alumno)\s*:?\s*<\/t[hd]>\s*<td[^>]*>([\s\S]{4,180}?)<\/td>/gi;
    while ((m = tablePairRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const dlPairRe =
      /<dt[^>]*>[\s\S]{0,120}?(?:Nombre(?:\s+(?:Completo|del\s+Estudiante|del\s+Alumno|y\s+Apellidos?))?|Estudiante|Alumno)\s*:?\s*<\/dt>\s*<dd[^>]*>([\s\S]{4,180}?)<\/dd>/gi;
    while ((m = dlPairRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const labelSpanRe =
      /<(?:label|strong|b)[^>]*>[\s\S]{0,100}?(?:Nombre(?:\s+(?:Completo|del\s+Estudiante|y\s+Apellidos?))?|Estudiante|Alumno)\s*:?\s*<\/(?:label|strong|b)>\s*(?:<br\s*\/?>|\s)*(?:<(?:span|div|p|strong|b)[^>]*>([\s\S]{4,140}?)<\/(?:span|div|p|strong|b)>|([^<\n]{4,100}))/gi;
    while ((m = labelSpanRe.exec(rawHtml)) !== null) {
      candidates.push(m[1] || m[2] || '');
    }

    // Vertical HTML tables (header row with <th>Nombre</th> and data row with matching column index)
    const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tableRe.exec(rawHtml)) !== null) {
      const trMatches = Array.from(tm[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi));
      if (trMatches.length < 2) continue;
      for (let r = 0; r < trMatches.length - 1; r++) {
        const headerCells = Array.from(
          trMatches[r][1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)
        ).map((c) => htmlToStructuredText(c[1]).replace(/\s+/g, ' ').trim());
        const nameColIdx = headerCells.findIndex((h) =>
          /^(?:nombre(?:\s+(?:completo|del\s+estudiante|del\s+alumno|y\s+apellidos?))?|nombres\s+y\s+apellidos|apellidos\s+y\s+nombres|estudiante|alumno)$/i.test(
            h.replace(/:$/, '').trim()
          )
        );
        const nombresColIdx = headerCells.findIndex((h) =>
          /^nombres?$/i.test(h.replace(/:$/, '').trim())
        );
        const apellidosColIdx = headerCells.findIndex((h) =>
          /^apellidos?$/i.test(h.replace(/:$/, '').trim())
        );
        if (nameColIdx === -1 && (nombresColIdx === -1 || apellidosColIdx === -1)) continue;
        const dataCells = Array.from(
          trMatches[r + 1][1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)
        ).map((c) => htmlToStructuredText(c[1]).replace(/\s+/g, ' ').trim());
        if (nameColIdx !== -1 && dataCells[nameColIdx]) {
          candidates.push(dataCells[nameColIdx]);
        }
        if (
          nombresColIdx !== -1 &&
          apellidosColIdx !== -1 &&
          dataCells[nombresColIdx] &&
          dataCells[apellidosColIdx]
        ) {
          candidates.push(`${dataCells[nombresColIdx]} ${dataCells[apellidosColIdx]}`);
        }
      }
    }

    // Moodle user menu, logininfo, Boost avatar initials, userpicture alt/title, profile links & inline JSON
    const moodleUserTextRe =
      /<(?:span|div)[^>]*class=["'][^"']*\b(?:usertext|userfullname|fullname|usermenu|logininfo)\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div)>/gi;
    while ((m = moodleUserTextRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const moodleLoggedRe =
      /(?:usted\s+se\s+ha\s+identificado\s+como|identificado\s+como|logged\s+in\s+as)\s*(?:<a[^>]*>)?([^<(]{4,100})/gi;
    while ((m = moodleLoggedRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const moodleAvatarImgRe =
      /<img[^>]+(?:alt|title)=["'](?:Imagen de|Picture of)\s+([^"']{4,120})["']/gi;
    while ((m = moodleAvatarImgRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const moodleInitialsRe =
      /<span[^>]*class=["'][^"']*\buserinitials\b[^"']*["'][^>]*(?:title|aria-label)=["']([^"']{4,120})["']/gi;
    while ((m = moodleInitialsRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const dataFullNameRe = /\bdata-user-fullname=["']([^"']{4,120})["']/gi;
    while ((m = dataFullNameRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const jsonFullNameRe =
      /"(?:userfullname|fullname|studentName|student_name|nombreCompleto|nombre_completo|nombreEstudiante|nombre_estudiante|displayName|nombre)"\s*:\s*"([^"\\]{4,120})"/gi;
    while ((m = jsonFullNameRe.exec(rawHtml)) !== null) {
      candidates.push(m[1]);
    }

    const jsonNombresMatch = rawHtml.match(/"nombres?"\s*:\s*"([^"\\]{2,60})"/i);
    const jsonApellidosMatch = rawHtml.match(/"apellidos?"\s*:\s*"([^"\\]{2,60})"/i);
    if (jsonNombresMatch?.[1] && jsonApellidosMatch?.[1]) {
      candidates.push(`${jsonNombresMatch[1].trim()} ${jsonApellidosMatch[1].trim()}`);
    }

    const moodleHeaderMatch = rawHtml.match(
      /<div[^>]*class=["'][^"]*page-header-headings[^"]*["'][^>]*>[\s\S]*?<h1[^>]*>([\s\S]*?)<\/h1>/i
    );
    if (moodleHeaderMatch?.[1]) {
      candidates.push(moodleHeaderMatch[1]);
    }

    const titleProfileMatch =
      rawHtml.match(
        /<title>\s*([^<:|\n]{4,120})\s*:\s*(?:Perfil|Ver perfil|Profile|Calificaciones|Grades|[ÁA]rea personal|Dashboard)/i
      ) ||
      rawHtml.match(
        /<title>\s*(?:Perfil|Ver perfil|Profile|Calificaciones|Grades|[ÁA]rea personal|Vista general[^:]*)\s*:\s*([^<:|\n]{4,120})/i
      );
    if (titleProfileMatch?.[1]) {
      candidates.push(titleProfileMatch[1]);
    }

    const profileLinkRe =
      /<a[^>]*href=["'][^"']*\/user\/profile\.php[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = profileLinkRe.exec(rawHtml)) !== null) {
      const stripped = m[1].replace(/<span[^>]*class=["'][^"]*userinitials[^"]*["'][^>]*>[\s\S]*?<\/span>/gi, ' ');
      candidates.push(stripped);
    }
  }

  const effectivePlain = plainText || (rawHtml ? htmlToStructuredText(rawHtml) : '');
  if (effectivePlain) {
    const namePatterns = [
      /(?:^|\n|\|)\s*(?:Nombre(?:\s+(?:Completo|del\s+Estudiante|del\s+Alumno|Estudiante|Alumno|y\s+Apellidos?))?|Nombres(?:\s+y\s+Apellidos?)?|Apellidos\s+y\s+Nombres)\s*(?:[:\t|]+\s*|\s*\n\s*)([^\n\t|<>]{4,100})/gi,
      /(?:^|\n|\|)\s*(?:Estudiante|Alumno)\s*(?:[:\t|]+\s*|\s*\n\s*)([^\n\t|<>]{4,100})/gi,
      /(?:^|\n|\|)\s*(?:Bienvenid[oa@x](?:\s*\(a\))?|Usted\s+se\s+ha\s+identificado\s+como)\s*[:,.\t| -]+\s*([A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü,.' -]{4,95})/gi,
      /\b(?:19|20)\d{9}\s*(?:[-|:•·—–]\s*|\t+|\s{2,})([A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü,.' -]{5,90})/g,
    ];
    for (const re of namePatterns) {
      let pm: RegExpExecArray | null;
      while ((pm = re.exec(effectivePlain)) !== null) {
        if (pm[1]) candidates.push(pm[1]);
      }
    }

    const nombresPlain = effectivePlain.match(
      /(?:^|\n|\|)\s*Nombres?\s*(?:[:\t|]+\s*|\s*\n\s*)([A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü'. -]{2,50})/i
    );
    const apellidosPlain = effectivePlain.match(
      /(?:^|\n|\|)\s*Apellidos?\s*(?:[:\t|]+\s*|\s*\n\s*)([A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü'. -]{2,50})/i
    );
    if (nombresPlain?.[1] && apellidosPlain?.[1]) {
      candidates.push(`${nombresPlain[1].trim()} ${apellidosPlain[1].trim()}`);
    }
  }

  return pickBestStudentName(candidates);
}

function extractRegistroStudentProfile(
  plainText: string,
  sourceUrl = '',
  rawHtml = ''
): {
  studentName: string;
  identityNumber: string;
  institutionalEmail: string;
  studentAccountNumber: string;
  detectedCareer: string;
  detectedFaculty: string;
} {
  let studentAccountNumber = '';
  const urlAcctMatch =
    sourceUrl.match(/[?&](?:cuenta|account|nrocuenta|nocuenta|id)=((?:19|20)\d{9}|\d{8,15})\b/i) ||
    sourceUrl.match(/\/((?:19|20)\d{9})\b/);
  if (urlAcctMatch?.[1]) {
    studentAccountNumber = urlAcctMatch[1].trim().slice(0, 32);
  }

  if (!studentAccountNumber) {
    const labelAcctMatch = plainText.match(
      /(?:N[úu]mero\s+de\s+Cuenta|No\.?\s*Cuenta|N°\s*Cuenta|Cuenta)\s*[:#\t-]+\s*(\d{8,15})\b/i
    );
    if (labelAcctMatch?.[1]) {
      studentAccountNumber = labelAcctMatch[1].trim().slice(0, 32);
    }
  }

  if (!studentAccountNumber) {
    const standaloneAcctMatch = plainText.match(/\b((?:19\d{2}|20\d{2})\d{7})\b/);
    if (standaloneAcctMatch?.[1]) {
      studentAccountNumber = standaloneAcctMatch[1];
    }
  }

  let urlStudentName = '';
  if (sourceUrl) {
    try {
      const parsedSource = new URL(sourceUrl, 'https://serviciosestudiantiles.unah.edu.hn');
      for (const paramKey of [
        'nombre',
        'nombre_completo',
        'nombreCompleto',
        'nombre_estudiante',
        'nombreEstudiante',
        'estudiante',
        'alumno',
        'fullname',
        'studentName',
        'student_name',
        'name',
      ]) {
        const val = parsedSource.searchParams.get(paramKey);
        const safe = val ? sanitizeExtractedStudentName(val) : '';
        if (safe) {
          urlStudentName = safe;
          break;
        }
      }
      if (!urlStudentName) {
        const qpNombres = parsedSource.searchParams.get('nombres') || '';
        const qpApellidos = parsedSource.searchParams.get('apellidos') || '';
        if (qpNombres && qpApellidos) {
          urlStudentName = sanitizeExtractedStudentName(`${qpNombres} ${qpApellidos}`);
        }
      }
    } catch {
      // Ignore malformed sourceUrl
    }
  }

  const studentName = pickBestStudentName([
    extractStudentNameFromHtml(rawHtml, plainText),
    urlStudentName,
  ]);

  const identityNumber = extractIdentityNumberFromHtml(rawHtml, plainText, sourceUrl);
  const institutionalEmail = extractInstitutionalEmailFromHtml(rawHtml, plainText, sourceUrl);

  const detectedCareer = extractCareerFromRegistroText(plainText);

  let detectedFaculty = '';
  const facMatch = plainText.match(
    /(?:^|\n|\|)\s*Facultad\s*[:\t]+\s*([^\n\t|]{4,120})/i
  );
  if (facMatch?.[1]) {
    detectedFaculty = facMatch[1].replace(/\s{2,}.*$/, '').trim().slice(0, 120);
  } else {
    const inlineFacMatch = plainText.match(/\b(Facultad\s+de\s+[A-ZÁÉÍÓÚÑa-záéíóúñ ,]{4,90})/);
    if (inlineFacMatch?.[1]) {
      detectedFaculty = inlineFacMatch[1].trim().slice(0, 120);
    }
  }

  return {
    studentName,
    identityNumber,
    institutionalEmail,
    studentAccountNumber,
    detectedCareer,
    detectedFaculty,
  };
}

interface DeterministicRegistroRow {
  code: string;
  name: string;
  grade: number | null;
  uv: number;
  period: string;
  observation: string;
  matchedExistingCode: string;
  courseType: CourseType;
}

function extractRegistroHtmlTableRows(
  rawHtml: string,
  existingByNorm: Map<string, { code: string; name: string }>
): { rows: DeterministicRegistroRow[]; detectedCareer: string } {
  if (!rawHtml || !/<tr\b/i.test(rawHtml)) {
    return { rows: [], detectedCareer: '' };
  }

  const detectedCareer = extractCareerFromRegistroText(htmlToStructuredText(rawHtml));
  const rows: DeterministicRegistroRow[] = [];
  const seenKey = new Set<string>();

  const tableMatches = Array.from(rawHtml.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi));
  const candidates = tableMatches.length > 0 ? tableMatches.map((m) => m[1]) : [rawHtml];

  const cleanCell = (raw: string) =>
    htmlToStructuredText(raw).replace(/\s+/g, ' ').trim();

  for (const tableHtml of candidates) {
    const trList = Array.from(tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)).map((tr) =>
      Array.from(tr[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)).map((c) => cleanCell(c[1]))
    );
    if (trList.length < 2) continue;

    let colCode = -1;
    let colName = -1;
    let colUv = -1;
    let colYear = -1;
    let colPeriod = -1;
    let colGrade = -1;
    let colObs = -1;
    let headerRowIdx = -1;

    for (let r = 0; r < Math.min(4, trList.length); r++) {
      const hdr = trList[r].map((h) =>
        h
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
      );
      const findCol = (re: RegExp) => hdr.findIndex((h) => re.test(h));
      const cCode = findCol(/\b(?:cod(?:igo)?|clave)\b/);
      const cName = findCol(/\b(?:asignatura|materia|curso|clase|nombre)\b/);
      const cYear = findCol(/\b(?:ano|anio|year)\b/);
      const cPeriod = findCol(/\b(?:periodo|pac|semestre|trimestre)\b/);
      const cGrade = findCol(/\b(?:calificaci[oó]n(?:es)?|nota|puntaje|promedio)\b/);
      const cObs = findCol(/\b(?:obs(?:ervaci[oó]n)?|estado|resultado)\b/);
      const cUv = findCol(/\b(?:u\.?\s*v\.?|uv|unidades|creditos)\b/);

      if (cCode !== -1 && (cGrade !== -1 || cObs !== -1 || cPeriod !== -1)) {
        colCode = cCode;
        colName = cName;
        colUv = cUv;
        colYear = cYear;
        colPeriod = cPeriod;
        colGrade = cGrade;
        colObs = cObs;
        headerRowIdx = r;
        break;
      }
    }

    if (headerRowIdx === -1) continue;

    for (let r = headerRowIdx + 1; r < trList.length; r++) {
      const cells = trList[r];
      if (cells.length < 4) continue;
      const rawCodeCell = (cells[colCode] || '').trim().toUpperCase();
      const codeMatch = rawCodeCell.match(/\b([A-Z]{2,6}-?\d{2,4}[A-Z]?)\b/);
      if (!codeMatch?.[1]) continue;

      const normCode = normalizeCourseCode(codeMatch[1]);
      const matched = existingByNorm.get(normCode);
      const code = matched ? matched.code : formatStandardUnahCode(codeMatch[1]);

      const rawName = colName !== -1 ? cells[colName] || '' : '';
      const name = (matched ? matched.name : rawName).replace(/\s+/g, ' ').trim().slice(0, 160);
      if (name.length < 2) continue;

      const rawUvNum =
        colUv !== -1
          ? Number((cells[colUv] || '').replace(',', '.').replace(/[^\d.]/g, ''))
          : 4;
      const uv = Math.min(12, Math.max(1, Math.round(Number.isNaN(rawUvNum) || rawUvNum <= 0 ? 4 : rawUvNum)));

      let yearToken = colYear !== -1 ? (cells[colYear] || '').match(/\b(19\d{2}|20\d{2})\b/)?.[1] || '' : '';
      let periodToken = colPeriod !== -1 ? (cells[colPeriod] || '').trim() : '';

      if (!yearToken && periodToken) {
        const inlineYear = periodToken.match(/\b(19\d{2}|20\d{2})\b/);
        if (inlineYear?.[1]) {
          yearToken = inlineYear[1];
          periodToken = periodToken.replace(inlineYear[1], '').replace(/[-/\s]+/g, ' ').trim();
        }
      }
      if (!yearToken) {
        const rowYearCell = cells.find((c) => /^\s*(?:19\d{2}|20\d{2})\s*$/.test(c));
        if (rowYearCell) yearToken = rowYearCell.trim();
      }

      const period = yearToken && periodToken
        ? normalizePacLabel(yearToken, periodToken).slice(0, 48)
        : yearToken
          ? yearToken
          : periodToken.slice(0, 48);

      const rawGradeStr = colGrade !== -1 ? (cells[colGrade] || '').replace(',', '.').trim() : '';
      const numericGrade = Number(rawGradeStr.replace(/[^\d.-]/g, ''));
      const grade =
        rawGradeStr &&
        !Number.isNaN(numericGrade) &&
        rawGradeStr !== '-' &&
        !rawGradeStr.includes('--') &&
        numericGrade >= 0 &&
        numericGrade <= 100
          ? Math.round(numericGrade)
          : null;

      let observation = (colObs !== -1 ? cells[colObs] || '' : '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z]/g, '');
      if (observation === 'APROBADA' || observation === 'APROBADO') observation = 'APR';
      if (observation === 'REPROBADA' || observation === 'REPROBADO') observation = 'RPB';
      if (!observation && grade !== null && grade >= 65) observation = 'APR';
      if (!observation) continue;

      const dedupKey = `${normCode}|${period}|${observation}`;
      if (seenKey.has(dedupKey)) continue;
      seenKey.add(dedupKey);

      rows.push({
        code,
        name,
        grade,
        uv,
        period,
        observation: observation.slice(0, 24),
        matchedExistingCode: matched ? matched.code : '',
        courseType: inferCourseTypeServer(name),
      });
    }
  }

  return { rows, detectedCareer };
}

function formatCoursePeriodWithYear(periodRaw: string, yearRaw?: string): string {
  const periodClean = String(periodRaw ?? '').trim();
  const explicitYear =
    String(yearRaw ?? '').match(/\b(19\d{2}|20\d{2})\b/)?.[1] ||
    periodClean.match(/\b(19\d{2}|20\d{2})\b/)?.[1] ||
    '';

  if (!explicitYear) {
    return periodClean.slice(0, 48);
  }
  if (periodClean.includes(explicitYear) && /PAC/i.test(periodClean)) {
    return periodClean.slice(0, 48);
  }
  const pacToken = periodClean
    .replace(explicitYear, '')
    .replace(/\bPAC\b/gi, '')
    .replace(/[-/\s]+/g, ' ')
    .trim();
  if (/^(?:0?[123]|I{1,3})$/i.test(pacToken)) {
    return normalizePacLabel(explicitYear, pacToken).slice(0, 48);
  }
  if (pacToken) {
    return `${explicitYear} - ${pacToken}`.slice(0, 48);
  }
  return explicitYear;
}

function extractRegistroUnahDeterministic(
  rawInput: string,
  existingCourses: Array<{ code: string; name: string }>,
  rawHtml = ''
): { rows: DeterministicRegistroRow[]; detectedCareer: string } {
  const existingByNorm = new Map<string, { code: string; name: string }>();
  for (const c of existingCourses) {
    existingByNorm.set(normalizeCourseCode(c.code), c);
  }

  if (rawHtml) {
    const htmlParsed = extractRegistroHtmlTableRows(rawHtml, existingByNorm);
    if (htmlParsed.rows.length > 0) {
      return htmlParsed;
    }
  }

  const detectedCareer = extractCareerFromRegistroText(rawInput);
  const lines = rawInput.split(/\r?\n/);
  const rows: DeterministicRegistroRow[] = [];

  const patternA =
    /^(?:\d{1,3}\s+)?([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+(.+?)\s+(\d{1,2})(?:\s+[A-Z0-9-]{2,8})?\s+(20\d{2}|19\d{2})\s+(0?[123]|I{1,3})\s+(\d{1,3}(?:[.,]\d+)?|-+|S\/N)\s+(APR|RPB|NSP|ABD|EQV|SUF|REP|APROBADA|REPROBADA)\b/i;
  const patternB =
    /^(?:\d{1,3}\s+)?([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+(.+?)\s+(\d{1,2})(?:\s+[A-Z0-9-]{2,8})?\s+(20\d{2}|19\d{2})\s*[-/]\s*(0?[123]|I{1,3})(?:\s*PAC)?\s+(\d{1,3}(?:[.,]\d+)?|-+|S\/N)\s+(APR|RPB|NSP|ABD|EQV|SUF|REP|APROBADA|REPROBADA)\b/i;
  const patternC =
    /^(?:\d{1,3}\s+)?([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+(.+?)\s+(20\d{2}|19\d{2})\s+(0?[123]|I{1,3})\s+(\d{1,2})\s+(\d{1,3}(?:[.,]\d+)?|-+|S\/N)\s+(APR|RPB|NSP|ABD|EQV|SUF|REP|APROBADA|REPROBADA)\b/i;

  for (const rawLine of lines) {
    const cleanedLine = rawLine
      .replace(/[\t;,]+/g, '  ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanedLine.length < 12) continue;

    const m = cleanedLine.match(patternA) || cleanedLine.match(patternB);
    const mc = !m ? cleanedLine.match(patternC) : null;
    if (!m && !mc) continue;

    const rawCode = (m ? m[1] : mc![1]);
    const rawTitle = (m ? m[2] : mc![2]);
    const rawUv = (m ? m[3] : mc![5]);
    const rawYear = (m ? m[4] : mc![3]);
    const rawPeriod = (m ? m[5] : mc![4]);
    const rawGrade = (m ? m[6] : mc![6]);
    const rawObs = (m ? m[7] : mc![7]);

    const normCode = normalizeCourseCode(rawCode);
    const matched = existingByNorm.get(normCode);
    const code = matched ? matched.code : formatStandardUnahCode(rawCode);

    const name = (matched ? matched.name : rawTitle).replace(/\s+/g, ' ').trim().slice(0, 160);
    if (name.length < 2) continue;

    const uv = Math.min(12, Math.max(1, Math.round(Number(rawUv) || 4)));
    const period = normalizePacLabel(rawYear, rawPeriod).slice(0, 48);

    const gradeToken = rawGrade.replace(',', '.');
    const numericGrade = Number(gradeToken);
    const grade =
      !Number.isNaN(numericGrade) && gradeToken !== '-' && !gradeToken.includes('--')
        ? Math.min(100, Math.max(0, Math.round(numericGrade)))
        : null;

    let observation = rawObs.trim().toUpperCase();
    if (observation === 'APROBADA') observation = 'APR';
    if (observation === 'REPROBADA') observation = 'RPB';

    rows.push({
      code,
      name,
      grade,
      uv,
      period,
      observation: observation.slice(0, 24),
      matchedExistingCode: matched ? matched.code : '',
      courseType: inferCourseTypeServer(name),
    });
  }

  return { rows, detectedCareer };
}

function decodeBasicHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;|&#160;|&#x0*a0;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&#x0*27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&aacute;/gi, 'á')
    .replace(/&eacute;/gi, 'é')
    .replace(/&iacute;/gi, 'í')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ntilde;/gi, 'ñ')
    .replace(/&uuml;/gi, 'ü')
    .replace(/&Aacute;/gi, 'Á')
    .replace(/&Eacute;/gi, 'É')
    .replace(/&Iacute;/gi, 'Í')
    .replace(/&Oacute;/gi, 'Ó')
    .replace(/&Uacute;/gi, 'Ú')
    .replace(/&Ntilde;/gi, 'Ñ')
    .replace(/&Uuml;/gi, 'Ü')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractAspNetLoginForm(
  html: string,
  currentUrl: string,
  accountNumber: string,
  password: string
): { actionUrl: string; formBody: string; hasCredentialFields: boolean } {
  const formTagMatch = html.match(/<form\b[^>]*\baction=["']([^"']+)["'][^>]*>/i);
  let actionUrl = currentUrl;
  if (formTagMatch?.[1]) {
    try {
      const candidate = new URL(decodeBasicHtmlEntities(formTagMatch[1]), currentUrl);
      if (isAllowedUnahHost(candidate.hostname)) {
        actionUrl = candidate.toString();
      }
    } catch {
      // Keep currentUrl fallback
    }
  }

  const hiddenAndText: Record<string, string> = {};
  const submitButtons: Array<{ name: string; value: string }> = [];
  let userField = '';
  let passField = '';

  const inputRe = /<input\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = inputRe.exec(html)) !== null) {
    const tag = m[0];
    if (/\bdisabled\b/i.test(tag)) continue;
    const rawName = tag.match(/\bname=["']([^"']+)["']/i)?.[1] ?? '';
    const name = decodeBasicHtmlEntities(rawName);
    if (!name) continue;
    const type = (tag.match(/\btype=["']([^"']+)["']/i)?.[1] ?? 'text').toLowerCase();
    const rawVal = tag.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '';
    const val = decodeBasicHtmlEntities(rawVal);

    if (type === 'submit' || type === 'image') {
      submitButtons.push({ name, value: val || 'Ingresar' });
      continue;
    }
    if (type === 'button' || type === 'reset' || type === 'checkbox' || type === 'radio') {
      continue;
    }

    if (type === 'password' || /clave|pass|contra|txt_?clave/i.test(name)) {
      if (!passField) passField = name;
    } else if (type === 'text' && /cuenta|usuario|user|txt_?cuenta/i.test(name)) {
      if (!userField) userField = name;
    }

    hiddenAndText[name] = val;
  }

  if (!userField) {
    userField =
      Object.keys(hiddenAndText).find((k) => /cuenta|usuario|user|txt_?cuenta/i.test(k)) ||
      'ctl00$MainContent$txt_cuenta';
  }
  if (!passField) {
    passField =
      Object.keys(hiddenAndText).find((k) => /clave|pass|contra|txt_?clave/i.test(k)) ||
      'ctl00$MainContent$txt_clave';
  }

  const chosenButton =
    submitButtons.find((b) =>
      /button1|btnIngresar|btnEntrar|btnLogin|btnAceptar|ingresar|entrar|login/i.test(
        `${b.name} ${b.value}`
      )
    ) || submitButtons[0];

  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(hiddenAndText)) {
    form.set(k, v);
  }
  form.set(userField, accountNumber);
  form.set(passField, password);
  if (chosenButton) {
    form.set(chosenButton.name, chosenButton.value || 'Ingresar');
  }

  return {
    actionUrl,
    formBody: form.toString(),
    hasCredentialFields: Boolean(hiddenAndText[userField] !== undefined || Object.keys(hiddenAndText).length > 0),
  };
}

function isRegistroInvalidCredentialsText(plainLower: string): boolean {
  return (
    plainLower.includes('cuenta o contraseña incorrecta') ||
    plainLower.includes('cuenta o contrasena incorrecta') ||
    plainLower.includes('contraseña incorrecta') ||
    plainLower.includes('datos incorrectos') ||
    plainLower.includes('usuario o clave') ||
    plainLower.includes('credenciales incorrectas') ||
    plainLower.includes('credenciales inválidas') ||
    plainLower.includes('credenciales invalidas') ||
    plainLower.includes('clave incorrecta') ||
    plainLower.includes('número de cuenta no existe') ||
    plainLower.includes('usuario no existe') ||
    plainLower.includes('usuario bloqueado')
  );
}

function isRegistroLoginPage(finalUrl: string, html: string): boolean {
  const lowerUrl = finalUrl.toLowerCase();
  if (lowerUrl.includes('loginestudiantes.aspx')) {
    return /txt_?cuenta|txt_?clave|button1/i.test(html);
  }
  return /name=["'][^"']*txt_?clave[^"']*["']/i.test(html) && /LoginEstudiantes/i.test(html);
}

function discoverRegistroStudentLinks(html: string, baseUrl: string): string[] {
  const discovered = new Set<string>();
  const urlPatterns = [
    /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    /<(?:iframe|frame)\b[^>]*\bsrc=["']([^"']+)["'][^>]*>()/gi,
    /(?:window\.open|location(?:\.href)?\s*=|location\.(?:replace|assign))\s*\(?\s*["']([^"']+\.aspx[^"']*)["']()/gi,
  ];
  const relevantRe =
    /historial|calificaci|notas|forma\s*0?3|matricul|carnet|credencial|voae|140|estudiante|academ|perfil|profile|datos|resumen|actividades|constancia|articulo|horas|inicio|home|principal|menu|ficha|expediente|correo|email|identidad|dni/i;

  for (const re of urlPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const rawHref = decodeBasicHtmlEntities((m[1] || '').trim());
      const linkText = htmlToStructuredText(m[2] || '').toLowerCase();
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) continue;
      const combined = `${rawHref.toLowerCase()} ${linkText}`;
      if (!relevantRe.test(combined)) continue;
      if (/logout|salir|cerrar|recuperar|crear\s*expediente/i.test(combined)) continue;
      try {
        const resolved = new URL(rawHref, baseUrl);
        if (
          isAllowedUnahHost(resolved.hostname) &&
          !/\.(?:css|js|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|pdf|zip)$/i.test(resolved.pathname)
        ) {
          discovered.add(resolved.toString());
        }
      } catch {
        // Ignore malformed relative href
      }
    }
  }
  return Array.from(discovered);
}

interface RegistroPostBackTarget {
  kind: 'postback' | 'submit';
  eventTarget: string;
  eventArgument: string;
  submitName?: string;
  submitValue?: string;
  label: string;
}

function discoverRegistroPostBackTargets(html: string): RegistroPostBackTarget[] {
  const targets: RegistroPostBackTarget[] = [];
  const seen = new Set<string>();
  const priorityRe =
    /forma\s*0?3|matr[ií]cula|asignaturas\s+matric|calificaciones\s+del\s+per[ií]odo|perfil|carnet|credencial|foto|voae|art[íi]culo\s*140|art\.?\s*140|horas\s*(?:voae|140)|correo|datos|identidad|informaci/i;
  const excludeRe = /logout|salir|cerrar|cancelar|eliminar|recuperar/i;

  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let am: RegExpExecArray | null;
  while ((am = anchorRe.exec(html)) !== null) {
    const attrs = am[1] || '';
    const text = htmlToStructuredText(am[2] || '').trim();
    const pbMatch = attrs.match(/__doPostBack\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]*)['"]\s*\)/i);
    if (!pbMatch) continue;
    const combined = `${pbMatch[1]} ${pbMatch[2]} ${text}`;
    if (!priorityRe.test(combined) || excludeRe.test(combined)) continue;
    const key = `pb:${pbMatch[1]}:${pbMatch[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({
      kind: 'postback',
      eventTarget: decodeBasicHtmlEntities(pbMatch[1]),
      eventArgument: decodeBasicHtmlEntities(pbMatch[2]),
      label: text || pbMatch[1],
    });
  }

  const btnRe = /<(?:input|button)\b([^>]*)>/gi;
  let bm: RegExpExecArray | null;
  while ((bm = btnRe.exec(html)) !== null) {
    const attrs = bm[1] || '';
    const type = (attrs.match(/\btype=["']([^"']+)["']/i)?.[1] ?? '').toLowerCase();
    if (type !== 'submit' && type !== 'image' && type !== 'button') continue;
    const name = decodeBasicHtmlEntities(attrs.match(/\bname=["']([^"']+)["']/i)?.[1] ?? '');
    const value = decodeBasicHtmlEntities(attrs.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '');
    const onclickPb = attrs.match(/__doPostBack\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]*)['"]\s*\)/i);
    const combined = `${name} ${value}`;
    if (!priorityRe.test(combined) || excludeRe.test(combined)) continue;
    if (onclickPb) {
      const key = `pb:${onclickPb[1]}:${onclickPb[2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      targets.push({
        kind: 'postback',
        eventTarget: decodeBasicHtmlEntities(onclickPb[1]),
        eventArgument: decodeBasicHtmlEntities(onclickPb[2]),
        label: value || name,
      });
    } else if (name && type === 'submit') {
      const key = `sub:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      targets.push({
        kind: 'submit',
        eventTarget: '',
        eventArgument: '',
        submitName: name,
        submitValue: value || 'Ver',
        label: value || name,
      });
    }
  }

  return targets.slice(0, 8);
}

async function executeAspNetPostBack(
  jar: SimpleCookieJar,
  pageUrl: string,
  pageHtml: string,
  target: RegistroPostBackTarget
): Promise<{ finalUrl: string; html: string } | null> {
  try {
    const formTagMatch = pageHtml.match(/<form\b[^>]*\baction=["']([^"']+)["'][^>]*>/i);
    let actionUrl = pageUrl;
    if (formTagMatch?.[1]) {
      const candidate = new URL(decodeBasicHtmlEntities(formTagMatch[1]), pageUrl);
      if (isAllowedUnahHost(candidate.hostname)) {
        actionUrl = candidate.toString();
      }
    }

    const form = new URLSearchParams();
    const inputRe = /<input\b[^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = inputRe.exec(pageHtml)) !== null) {
      const tag = m[0];
      if (/\bdisabled\b/i.test(tag)) continue;
      const type = (tag.match(/\btype=["']([^"']+)["']/i)?.[1] ?? 'text').toLowerCase();
      if (type === 'submit' || type === 'image' || type === 'button' || type === 'reset') continue;
      const name = decodeBasicHtmlEntities(tag.match(/\bname=["']([^"']+)["']/i)?.[1] ?? '');
      if (!name) continue;
      const val = decodeBasicHtmlEntities(tag.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '');
      form.set(name, val);
    }

    if (target.kind === 'postback') {
      form.set('__EVENTTARGET', target.eventTarget);
      form.set('__EVENTARGUMENT', target.eventArgument);
    } else if (target.submitName) {
      form.set(target.submitName, target.submitValue || '');
    }

    const { response, finalUrl } = await fetchWithCookies(jar, actionUrl, {
      method: 'POST',
      timeoutMs: 6500,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: `https://${new URL(actionUrl).hostname}`,
        Referer: pageUrl,
      },
      body: form.toString(),
    });

    if (!response.ok) return null;
    const respHtml = await response.text();
    if (isRegistroLoginPage(finalUrl, respHtml)) return null;
    return { finalUrl, html: respHtml };
  } catch {
    return null;
  }
}

function isAllowedUnahHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'unah.edu.hn' ||
    host.endsWith('.unah.edu.hn') ||
    host === 'unah.hn' ||
    host.endsWith('.unah.hn')
  );
}

function detectRasterImageMime(buf: Buffer, headerMime: string): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString('ascii'))) {
    return 'image/gif';
  }
  const cleanHeader = headerMime.split(';')[0].trim().toLowerCase();
  if (cleanHeader === 'image/jpg' || cleanHeader === 'image/pjpeg') return 'image/jpeg';
  if (cleanHeader === 'image/x-png') return 'image/png';
  if (/^image\/(png|jpeg|webp|gif)$/i.test(cleanHeader)) return cleanHeader;
  return null;
}

async function fetchUnahImageAsDataUrl(
  rawUrl: string,
  cookieHeader: string,
  options?: { jar?: SimpleCookieJar; referer?: string }
): Promise<string | undefined> {
  try {
    const parsed = new URL(rawUrl);
    if (!isAllowedUnahHost(parsed.hostname)) return undefined;

    let imgResp: globalThis.Response;
    if (options?.jar) {
      const res = await fetchWithCookies(options.jar, parsed.toString(), {
        method: 'GET',
        timeoutMs: 5500,
        headers: {
          ...(options.referer ? { Referer: options.referer } : {}),
        },
      });
      imgResp = res.response;
      if (res.finalUrl) {
        const finalParsed = new URL(res.finalUrl);
        if (!isAllowedUnahHost(finalParsed.hostname)) return undefined;
      }
    } else {
      imgResp = await fetch(parsed.toString(), {
        redirect: 'follow',
        headers: {
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
          ...(options?.referer ? { Referer: options.referer } : {}),
          'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        },
        signal: AbortSignal.timeout(5500),
      });
      if (imgResp.url) {
        const finalParsed = new URL(imgResp.url);
        if (!isAllowedUnahHost(finalParsed.hostname)) return undefined;
      }
    }

    if (!imgResp.ok) return undefined;
    const ct = (imgResp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('svg') || ct.includes('text/html') || ct.includes('application/json')) {
      return undefined;
    }

    const buf = Buffer.from(await imgResp.arrayBuffer());
    if (buf.length < 120 || buf.length >= 2_500_000) {
      return undefined;
    }

    const headText = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
    if (headText.startsWith('<!doctype') || headText.startsWith('<html') || headText.startsWith('<svg')) {
      return undefined;
    }

    const mime = detectRasterImageMime(buf, ct);
    if (!mime) {
      return undefined;
    }
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

async function extractStudentPhotoFromHtml(
  html: string,
  baseUrl: string,
  cookieHeader: string,
  accountNumberHint = '',
  jar?: SimpleCookieJar
): Promise<string | undefined> {
  if (!html) return undefined;
  const imgTagRe = /<(?:img|input)\b[^>]*>/gi;
  const candidates: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = imgTagRe.exec(html)) !== null) {
    const tag = match[0];
    if (/^<input\b/i.test(tag) && !/\btype=["']image["']/i.test(tag)) {
      continue;
    }
    const srcMatch =
      tag.match(/\bsrc=["']([^"']+)["']/i) || tag.match(/\bdata-src=["']([^"']+)["']/i);
    if (!srcMatch?.[1]) continue;
    const rawSrc = decodeBasicHtmlEntities(srcMatch[1]).trim();
    if (!rawSrc || rawSrc.startsWith('javascript:')) continue;

    const idAttr = tag.match(/\bid=["']([^"']*)["']/i)?.[1] ?? '';
    const altAttr = tag.match(/\balt=["']([^"']*)["']/i)?.[1] ?? '';
    const classAttr = tag.match(/\bclass=["']([^"']*)["']/i)?.[1] ?? '';
    const metaCombined = `${rawSrc} ${idAttr} ${altAttr} ${classAttr}`.toLowerCase();

    if (
      (/logo|escudo|banner|favicon|sprite|spinner|loading|spacer|placeholder|bandera|unah-logo|qrcode|codigo[-_]?qr|barcode|defaultuserpic|\/theme\/image\.php\/.*\/u\/f\d/i.test(
        metaCombined
      ) &&
        !/userpicture/.test(metaCombined)) ||
      /defaultuserpic/i.test(metaCombined)
    ) {
      continue;
    }

    const matchesAccount =
      Boolean(accountNumberHint) && metaCombined.includes(accountNumberHint.toLowerCase());
    const looksLikeStudentPhoto =
      matchesAccount ||
      /(?:foto|carnet|credencial|estudiante|perfil|avatar|userpicture|retrato|fotografia|mostrarfoto|mostrarimagen|obtenerimagen|verimagen|imagenestudiante|verfoto|imgfoto|image1|fotoestudiante|vercarnet|carnet\.ashx|foto\.ashx|fotos\/|handlers\/.*foto|pluginfile\.php[^"']*\/user\/icon)/i.test(
        metaCombined
      ) ||
      (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(rawSrc) && rawSrc.length >= 600);

    if (looksLikeStudentPhoto) {
      candidates.push(rawSrc);
    }
  }

  // Also check CSS background-image: url(...) on carnet/photo elements
  const bgUrlRe = /background-image\s*:\s*url\(\s*["']?([^"')]+)["']?\s*\)/gi;
  let bgMatch: RegExpExecArray | null;
  while ((bgMatch = bgUrlRe.exec(html)) !== null) {
    const rawBg = decodeBasicHtmlEntities(bgMatch[1]?.trim() || '');
    if (!rawBg) continue;
    if (
      /foto|carnet|credencial|estudiante|perfil|retrato|mostrarimagen|verfoto/i.test(rawBg) ||
      (accountNumberHint && rawBg.includes(accountNumberHint))
    ) {
      candidates.push(rawBg);
    }
  }

  for (const rawSrc of candidates) {
    if (rawSrc.startsWith('data:image/')) {
      const compactDataUrl = rawSrc.replace(/\s+/g, '');
      if (compactDataUrl.length <= 900_000) return compactDataUrl;
      continue;
    }
    try {
      const resolved = new URL(rawSrc, baseUrl);
      if (!isAllowedUnahHost(resolved.hostname)) continue;

      // In Moodle Campus Virtual, try larger /f1 portrait before thumbnail /f2 or /f3
      if (/\/pluginfile\.php\/.*\/user\/icon\/.*\/f[23]\b/i.test(resolved.pathname)) {
        const hiResUrl = new URL(resolved.toString());
        hiResUrl.pathname = hiResUrl.pathname.replace(/\/f[23]\b/i, '/f1');
        const hiRes = await fetchUnahImageAsDataUrl(hiResUrl.toString(), cookieHeader, {
          jar,
          referer: baseUrl,
        });
        if (hiRes) return hiRes;
      }

      const dataUrl = await fetchUnahImageAsDataUrl(resolved.toString(), cookieHeader, {
        jar,
        referer: baseUrl,
      });
      if (dataUrl) return dataUrl;
    } catch {
      // Skip invalid URL
    }
  }
  return undefined;
}

async function createRegistroSessionJar(
  accountNumber: string,
  unahPassword: string
): Promise<{
  ok: boolean;
  jar: SimpleCookieJar;
  postHtml?: string;
  postUrl?: string;
  challengeReason?: 'invalid_credentials' | 'portal_challenge' | 'unreachable';
  message?: string;
}> {
  const loginUrl = 'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/LoginEstudiantes.aspx';
  const trimmedPass = unahPassword.trim();
  const passwordCandidates = [unahPassword];
  if (trimmedPass.length >= 4 && trimmedPass !== unahPassword) {
    passwordCandidates.push(trimmedPass);
  }
  if (unahPassword.length > 30) {
    passwordCandidates.push(unahPassword.slice(0, 30));
  }
  if (trimmedPass.length > 30) {
    passwordCandidates.push(trimmedPass.slice(0, 30));
  }
  const passwordAttempts = Array.from(new Set(passwordCandidates));

  for (let idx = 0; idx < passwordAttempts.length; idx++) {
    const attemptPass = passwordAttempts[idx];
    const jar = new SimpleCookieJar();

    try {
      const { response: getResp, finalUrl: getFinalUrl } = await fetchWithCookies(jar, loginUrl, {
        method: 'GET',
        timeoutMs: 6500,
      });

      if (!getResp.ok) {
        return {
          ok: false,
          jar,
          challengeReason: 'unreachable',
          message: `Registro UNAH respondió con estado HTTP ${getResp.status}.`,
        };
      }

      const loginHtml = await getResp.text();
      const hasCaptcha = /g-recaptcha|hcaptcha|cf-turnstile|captcha/i.test(loginHtml);
      if (hasCaptcha) {
        return {
          ok: false,
          jar,
          challengeReason: 'portal_challenge',
          message:
            'Registro UNAH requiere verificación interactiva (reCAPTCHA) en el portal oficial.',
        };
      }

      const { actionUrl, formBody } = extractAspNetLoginForm(
        loginHtml,
        getFinalUrl,
        accountNumber,
        attemptPass
      );

      const { response: postResp, finalUrl: postFinalUrl } = await fetchWithCookies(jar, actionUrl, {
        method: 'POST',
        timeoutMs: 7500,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: 'https://serviciosestudiantiles.unah.edu.hn',
          Referer: getFinalUrl,
        },
        body: formBody,
      });

      const postHtml = await postResp.text();
      const postTextLower = htmlToStructuredText(postHtml).toLowerCase();
      let currentPostUrl = postFinalUrl;
      let currentPostHtml = postHtml;

      const metaRedirectMatch = currentPostHtml.match(
        /<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["']?\d+;\s*url=([^"'>\s]+)/i
      );
      const jsRedirectMatch =
        currentPostHtml.match(/(?:window\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']/i) ||
        currentPostHtml.match(/(?:window\.)?location\.(?:replace|assign)\(\s*["']([^"']+)["']\s*\)/i);
      const clientRedirectRaw = (metaRedirectMatch?.[1] || jsRedirectMatch?.[1] || '').trim();
      if (clientRedirectRaw && !isRegistroInvalidCredentialsText(postTextLower)) {
        try {
          const clientTarget = new URL(clientRedirectRaw, currentPostUrl);
          if (isAllowedUnahHost(clientTarget.hostname)) {
            const redir = await fetchWithCookies(jar, clientTarget.toString(), {
              method: 'GET',
              timeoutMs: 6000,
            });
            if (redir.response.ok) {
              currentPostUrl = redir.finalUrl;
              currentPostHtml = await redir.response.text();
            }
          }
        } catch {
          // Keep original POST response if optional redirect fails
        }
      }

      const currentPostTextLower = htmlToStructuredText(currentPostHtml).toLowerCase();

      if (isRegistroInvalidCredentialsText(currentPostTextLower)) {
        if (idx < passwordAttempts.length - 1) {
          continue;
        }
        return {
          ok: false,
          jar,
          challengeReason: 'invalid_credentials',
          message:
            'Registro UNAH (serviciosestudiantiles.unah.edu.hn) indicó: Cuenta o contraseña incorrecta. Si tu clave de Registro DIPP es distinta a tu contraseña de acceso, puedes actualizarla dentro de Vinculación UNAH.',
        };
      }

      if (isRegistroLoginPage(currentPostUrl, currentPostHtml)) {
        return {
          ok: false,
          jar,
          challengeReason: 'portal_challenge',
          message:
            'Registro UNAH no inició sesión con las credenciales enviadas. Verifica tu número de cuenta (11 dígitos) y contraseña de Registro.',
        };
      }

      return { ok: true, jar, postHtml: currentPostHtml, postUrl: currentPostUrl };
    } catch {
      return {
        ok: false,
        jar,
        challengeReason: 'unreachable',
        message: 'No se pudo conectar directamente con Registro UNAH en este momento.',
      };
    }
  }

  return {
    ok: false,
    jar: new SimpleCookieJar(),
    challengeReason: 'unreachable',
    message: 'No se pudo conectar directamente con Registro UNAH en este momento.',
  };
}

interface Art140HoursServer {
  cientifico: number;
  cultural: number;
  deportivo: number;
  social: number;
}

interface UnahSyncCourse {
  code: string;
  name: string;
  grade: number;
  uv: number;
  period: string;
  observation: string;
  courseType: CourseType;
  difficulty: 'facil' | 'media' | 'dificil';
  difficultyScore: number;
  difficultyReason: string;
  matchedExistingCode: string;
  campusSummary?: string;
  instructorName?: string;
}

interface VoaeActivitySummary {
  title: string;
  ambit: string;
  hours: number;
  status: string;
  date: string;
}

interface HistoricalCourseAttemptServer {
  code: string;
  name: string;
  uv: number;
  grade: number;
  period: string;
  observation: 'RPB' | 'ABD' | 'NSP' | 'REP';
}

interface PortalSyncOutcome {
  portal: 'registro' | 'campus';
  status: 'synced' | 'portal_challenge' | 'invalid_credentials' | 'unreachable';
  message: string;
  courses: UnahSyncCourse[];
  enrolledCourses?: UnahSyncCourse[];
  failedAttempts?: HistoricalCourseAttemptServer[];
  campusHandoffOutcome?: PortalSyncOutcome | null;
  art140Hours?: Art140HoursServer;
  voaeActivities?: VoaeActivitySummary[];
  detectedCareer?: string;
  detectedFaculty?: string;
  studentName?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  studentAccountNumber?: string;
  carnetImageUrl?: string;
}

function parseUnahCourseShortnamePeriod(rawShortname: string): {
  code: string;
  period: string;
} | null {
  const m = String(rawShortname || '').match(/\b([A-Z]{2,6}-?\d{2,4}[A-Z]?)-(\d{3,4})-(\d{1,2})-(20\d{2})\b/i);
  if (!m) return null;
  return {
    code: formatStandardUnahCode(m[1]),
    period: normalizePacLabel(m[4], m[3]).slice(0, 48),
  };
}

function extractForma03CampusHandoffLinks(rawHtml: string, baseUrl: string): string[] {
  const links = new Set<string>();
  const re = /<a\b[^>]*\bhref=["']([^"']*CampusVirtualCurso\.ashx[^"']*)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawHtml)) !== null) {
    const rawHref = decodeBasicHtmlEntities((m[1] || '').trim());
    if (!rawHref) continue;
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (isAllowedUnahHost(resolved.hostname)) {
        links.add(resolved.toString());
      }
    } catch {
      // Ignore malformed handoff href
    }
  }
  return Array.from(links);
}

function extractForma03EnrolledCourses(
  rawTextOrHtml: string,
  existingCourses: Array<{ code: string; name: string }>
): UnahSyncCourse[] {
  const hasHtml = /<[a-z][\s\S]*>/i.test(rawTextOrHtml);
  const existingByNorm = new Map<string, { code: string; name: string }>();
  for (const c of existingCourses) {
    existingByNorm.set(normalizeCourseCode(c.code), c);
  }

  const result: UnahSyncCourse[] = [];
  const seen = new Set<string>();

  if (hasHtml) {
    // Capture PAC & Year map from CampusVirtualCurso.ashx links embedded in Forma 03 rows
    const periodByNorm = new Map<string, string>();
    const shortRe = /CampusVirtualCurso\.ashx\?c=([A-Z0-9-]+)/gi;
    let sm: RegExpExecArray | null;
    while ((sm = shortRe.exec(rawTextOrHtml)) !== null) {
      const parsedShort = parseUnahCourseShortnamePeriod(sm[1]);
      if (parsedShort) {
        periodByNorm.set(normalizeCourseCode(parsedShort.code), parsedShort.period);
      }
    }

    const fallbackYear =
      rawTextOrHtml.match(/\b(20\d{2})\b/)?.[1] || String(new Date().getFullYear());

    const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tableRe.exec(rawTextOrHtml)) !== null) {
      const trMatches = Array.from(tm[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi));
      if (trMatches.length < 2) continue;

      const parsedRows = trMatches.map((tr) =>
        Array.from(tr[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)).map((c) =>
          decodeBasicHtmlEntities(c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
        )
      );

      let headerIdx = -1;
      let colCode = -1;
      let colName = -1;
      let colUv = -1;
      let colPeriod = -1;
      let colInstructor = -1;

      for (let i = 0; i < Math.min(parsedRows.length, 4); i++) {
        const rowLower = parsedRows[i].map((cell) => cell.toLowerCase());
        const cIdx = rowLower.findIndex((h) => /^c[oó]d(?:\.|igo)?$|^asignatura\s*id$/i.test(h));
        const nIdx = rowLower.findIndex((h) => /asignatura|materia|nombre|clase/i.test(h));
        if (cIdx !== -1 && nIdx !== -1) {
          headerIdx = i;
          colCode = cIdx;
          colName = nIdx;
          colUv = rowLower.findIndex((h) => /^u\.?v\.?$|cr[eé]ditos/i.test(h));
          colPeriod = rowLower.findIndex((h) => /per[ií]odo|pac/i.test(h));
          colInstructor = rowLower.findIndex((h) => /docente|catedr[aá]tico|profesor|instructor|maestro/i.test(h));
          break;
        }
      }

      if (headerIdx === -1) continue;

      for (let r = headerIdx + 1; r < parsedRows.length; r++) {
        const cells = parsedRows[r];
        if (cells.length <= Math.max(colCode, colName)) continue;
        const rawCodeCell = (cells[colCode] || '').trim().toUpperCase();
        const codeMatch = rawCodeCell.match(/\b([A-Z]{2,6}-?\d{2,4}[A-Z]?)\b/);
        if (!codeMatch?.[1]) continue;

        const norm = normalizeCourseCode(codeMatch[1]);
        if (seen.has(norm)) continue;
        seen.add(norm);

        const matched = existingByNorm.get(norm);
        const code = matched ? matched.code : formatStandardUnahCode(codeMatch[1]);
        const name = (matched ? matched.name : cells[colName] || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 160);
        if (name.length < 3 || /^\d+$/.test(name)) continue;

        const rawUvNum =
          colUv !== -1
            ? Number((cells[colUv] || '').replace(',', '.').replace(/[^\d.]/g, ''))
            : 4;
        const uv = Math.min(12, Math.max(1, Math.round(Number.isNaN(rawUvNum) || rawUvNum <= 0 ? 4 : rawUvNum)));

        const rawPer = colPeriod !== -1 ? (cells[colPeriod] || '').trim() : '';
        const period =
          periodByNorm.get(norm) ||
          (rawPer ? normalizePacLabel(fallbackYear, rawPer).slice(0, 48) : `${fallbackYear} - Período Actual`);
        const instructorName =
          colInstructor !== -1
            ? sanitizeExtractedInstructorName(cells[colInstructor] || '')
            : '';

        result.push({
          code,
          name,
          grade: 0,
          uv,
          period,
          observation: 'FORMA03',
          courseType: inferCourseTypeServer(name),
          difficulty: 'media',
          difficultyScore: 5,
          difficultyReason: 'Clase matriculada oficialmente en Forma 03 (Registro UNAH).',
          matchedExistingCode: matched ? matched.code : '',
          campusSummary: 'Matriculada en Forma 03 · Pendiente de puntaje en Campus Virtual',
          ...(instructorName ? { instructorName } : {}),
        });
      }
    }
    if (result.length > 0) {
      return result;
    }
  }

  const plain = hasHtml ? htmlToStructuredText(rawTextOrHtml) : rawTextOrHtml;
  const lines = plain.split(/\r?\n/);

  for (const rawLine of lines) {
    const cleaned = rawLine.replace(/[\t;|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned.length < 8) continue;
    const m = cleaned.match(
      /^([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+([A-ZÁÉÍÓÚÑ0-9 ,./()-]{3,110}?)(?:\s+(\d{1,2})(?:\.\d{2})?\s*(?:UV)?\b|\s+\d{4}\b|$)/i
    );
    if (!m) continue;
    const rawCode = m[1];
    const norm = normalizeCourseCode(rawCode);
    if (seen.has(norm)) continue;
    const matched = existingByNorm.get(norm);
    const code = matched ? matched.code : formatStandardUnahCode(rawCode);
    const name = (matched ? matched.name : m[2]).replace(/\s+/g, ' ').trim().slice(0, 160);
    if (name.length < 3 || /^\d+$/.test(name)) continue;
    seen.add(norm);

    const uvCandidate = m[3] ? Number(m[3]) : 4;
    const uv = Math.min(12, Math.max(1, Number.isNaN(uvCandidate) ? 4 : uvCandidate));

    result.push({
      code,
      name,
      grade: 0,
      uv,
      period: 'Período Actual (Forma 03)',
      observation: 'FORMA03',
      courseType: inferCourseTypeServer(name),
      difficulty: 'media',
      difficultyScore: 5,
      difficultyReason: 'Clase matriculada oficialmente en Forma 03 (Registro UNAH).',
      matchedExistingCode: matched ? matched.code : '',
      campusSummary: 'Matriculada en Forma 03 · Pendiente de puntaje en Campus Virtual',
    });
  }
  return result;
}

function extractArt140HoursDeterministic(rawInput: string): {
  hours: Art140HoursServer;
  foundAny: boolean;
  activities: VoaeActivitySummary[];
} {
  const hasHtml = /<[a-z][\s\S]*>/i.test(rawInput);
  const plain = hasHtml ? htmlToStructuredText(rawInput) : rawInput;
  const hours: Art140HoursServer = {
    cientifico: 0,
    cultural: 0,
    deportivo: 0,
    social: 0,
  };
  const matchedKeys = new Set<keyof Art140HoursServer>();
  let explicitUnitHit = false;

  const hasVoaeContext =
    /voae|art[íi]culo\s*140|art\.?\s*140|horas\s+voae|horas\s+art|ámbito|ambito|horas\s+acumuladas|requisito\s+de\s+graduaci/i.test(
      plain
    ) || /voae|art140|articulo140/i.test(rawInput);

  const assignHour = (key: keyof Art140HoursServer, rawVal: string | number, explicitUnit = false) => {
    const n = Math.round(Number(rawVal));
    if (Number.isNaN(n) || n < 0 || n > 200) return;
    hours[key] = Math.max(hours[key], n);
    matchedKeys.add(key);
    if (explicitUnit) explicitUnitHit = true;
  };

  // 1. Inspect ASP.NET / HTML labeled controls (e.g., <span id="lblHorasCientifico">15</span>)
  if (hasHtml) {
    const controlTagRe =
      /<(?:span|label|td|div|p|strong|b|h[1-6])\b[^>]*(?:id|name|data-area)=["']([^"']+)["'][^>]*>([\s\S]{1,80}?)<\/(?:span|label|td|div|p|strong|b|h[1-6])>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = controlTagRe.exec(rawInput)) !== null) {
      const attrId = cm[1].toLowerCase();
      if (/total|meta|max|requerid/i.test(attrId)) continue;
      if (!/hora|hrs|voae|140|ambito|area|lbl|txt/i.test(attrId) && !hasVoaeContext) continue;
      const valText = htmlToStructuredText(cm[2]).trim();
      const numMatch = valText.match(/^(?:hrs?\.?\s*)?\b(\d{1,3})\b(?:\s*(?:\/|\bde\b)\s*\d{1,3})?\s*(?:h|hrs|horas?)?$/i);
      if (!numMatch?.[1]) continue;
      const mapped = mapAmbitNameToArt140Key(attrId);
      if (mapped) {
        assignHour(mapped, numMatch[1], /h|hrs|horas?/i.test(valText));
      }
    }

    const inputValRe = /<input\b([^>]+)>/gi;
    let im: RegExpExecArray | null;
    while ((im = inputValRe.exec(rawInput)) !== null) {
      const attrs = im[1];
      const attrId = (attrs.match(/\b(?:id|name)=["']([^"']+)["']/i)?.[1] ?? '').toLowerCase();
      if (!attrId || /total|meta|max/i.test(attrId)) continue;
      if (!/hora|hrs|voae|140|ambito|area|lbl|txt/i.test(attrId) && !hasVoaeContext) continue;
      const valAttr = (attrs.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '').trim();
      const numMatch = valAttr.match(/^\b(\d{1,3})\b$/);
      if (!numMatch?.[1]) continue;
      const mapped = mapAmbitNameToArt140Key(attrId);
      if (mapped) {
        assignHour(mapped, numMatch[1], true);
      }
    }
  }

  // 2. Inspect tabular header row + subsequent value row (e.g., Científico | Cultural | Deportivo | Social)
  const lines = plain.split(/\r?\n/).map((l) => l.trimEnd());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.includes('\t')
      ? line.split('\t').map((c) => c.trim()).filter(Boolean)
      : line.split(/\s{2,}|\|/).map((c) => c.trim()).filter(Boolean);

    if (cols.length >= 2) {
      const colKeys = cols.map((col) => mapAmbitNameToArt140Key(col));
      const distinctAreas = new Set(colKeys.filter((k): k is keyof Art140HoursServer => k !== null));
      if (distinctAreas.size >= 2) {
        for (let offset = 1; offset <= 2 && i + offset < lines.length; offset++) {
          const nextLine = lines[i + offset].trim();
          if (!nextLine) continue;
          const nextCols = nextLine.includes('\t')
            ? nextLine.split('\t').map((c) => c.trim()).filter(Boolean)
            : nextLine.split(/\s{2,}|\||\s+/).map((c) => c.trim()).filter(Boolean);
          const numericCols = nextCols.map((c) => {
            const m = c.match(/^(\d{1,3})(?:\s*(?:\/|\bde\b)\s*\d{1,3})?\s*(?:h|hrs|horas?)?$/i);
            return m?.[1] ? Number(m[1]) : null;
          });
          if (numericCols.filter((n) => n !== null).length >= 2 && nextCols.length >= distinctAreas.size) {
            for (let cIdx = 0; cIdx < Math.min(colKeys.length, numericCols.length); cIdx++) {
              const areaKey = colKeys[cIdx];
              const num = numericCols[cIdx];
              if (areaKey && num !== null) {
                assignHour(areaKey, num, true);
              }
            }
            break;
          }
        }
      }
    }
  }

  // 3. Line-by-line key/value & reversed number-before-label matching (strictly word-bounded)
  const linePatterns: Array<{ key: keyof Art140HoursServer; re: RegExp; revRe: RegExp }> = [
    {
      key: 'cientifico',
      re: /(?:(?:[áa]mbito|[áa]rea)\s+)?(?:cient[ií]fic[oa](?:\s*[-/y]\s*acad[eé]mic[oa])?|acad[eé]mic[oa]\s*[-/y]\s*cient[ií]fic[oa]|investigaci[oó]n)[^0-9\n]{0,45}\b(\d{1,3})\b(?:\s*(?:\/|\bde\b)\s*\d{1,3})?\s*(h|hrs|horas?)?/i,
      revRe: /\b(\d{1,3})\s*(h|hrs|horas?)\s*(?:de\s+|en\s+)?(?:(?:[áa]mbito|[áa]rea)\s+)?(?:cient[ií]fic[oa]|acad[eé]mic[oa])/i,
    },
    {
      key: 'cultural',
      re: /(?:(?:[áa]mbito|[áa]rea)\s+)?(?:cultural(?:es)?|art[ií]stic[oa]s?(?:\s*[-/y]\s*cultural(?:es)?)?)[^0-9\n]{0,45}\b(\d{1,3})\b(?:\s*(?:\/|\bde\b)\s*\d{1,3})?\s*(h|hrs|horas?)?/i,
      revRe: /\b(\d{1,3})\s*(h|hrs|horas?)\s*(?:de\s+|en\s+)?(?:(?:[áa]mbito|[áa]rea)\s+)?(?:cultural(?:es)?|art[ií]stic[oa]s?)/i,
    },
    {
      key: 'deportivo',
      re: /(?:(?:[áa]mbito|[áa]rea)\s+)?(?:deportiv[oa]s?(?:\s*[-/y]\s*recreaci[oó]n)?|recreaci[oó]n)[^0-9\n]{0,45}\b(\d{1,3})\b(?:\s*(?:\/|\bde\b)\s*\d{1,3})?\s*(h|hrs|horas?)?/i,
      revRe: /\b(\d{1,3})\s*(h|hrs|horas?)\s*(?:de\s+|en\s+)?(?:(?:[áa]mbito|[áa]rea)\s+)?(?:deportiv[oa]s?|recreaci[oó]n)/i,
    },
    {
      key: 'social',
      re: /(?:(?:[áa]mbito|[áa]rea)\s+)?(?:social(?:es)?(?:\s*[-/y]\s*voluntariado)?|voluntariado|comunitari[oa])[^0-9\n]{0,45}\b(\d{1,3})\b(?:\s*(?:\/|\bde\b)\s*\d{1,3})?\s*(h|hrs|horas?)?/i,
      revRe: /\b(\d{1,3})\s*(h|hrs|horas?)\s*(?:de\s+|en\s+)?(?:(?:[áa]mbito|[áa]rea)\s+)?(?:social(?:es)?|voluntariado|comunitari[oa])/i,
    },
  ];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length < 4) continue;
    // Skip academic metadata headers like "Facultad de Ciencias Sociales" or "Carrera ..."
    if (/^(?:facultad|carrera|centro|campus|escuela|departamento)\b/i.test(line)) continue;
    // Skip academic course rows like "MM100 INTRODUCCION A LA ESTADISTICA SOCIAL 3"
    if (/^[A-Za-z]{2,4}\s*-?\s*\d{3,4}\b/.test(line)) continue;
    if (/introducci[oó]n\s+(?:a\s+la|de\s+la|a|de)\s+est(?:ad[ií]stica|a\b)/i.test(line)) continue;
    if (/ciencias?\s+sociales|trabajo\s+social|estudios\s+culturales/i.test(line) && !/hora|hrs|voae|140/i.test(line)) {
      continue;
    }

    for (const { key, re, revRe } of linePatterns) {
      const m = line.match(re);
      if (m?.[1]) {
        const hasUnit = Boolean(m[2]);
        if (hasVoaeContext || hasUnit) {
          assignHour(key, m[1], hasUnit);
        }
      }
      const rm = line.match(revRe);
      if (rm?.[1]) {
        assignHour(key, rm[1], true);
      }
    }
  }

  // 4. Parse VOAE activity rows if present inside Registro Perfil HTML/text
  const activities: VoaeActivitySummary[] = [];
  if (hasVoaeContext) {
    const seenActs = new Set<string>();
    const actSumByArea: Art140HoursServer = { cientifico: 0, cultural: 0, deportivo: 0, social: 0 };
    for (const rawLine of lines) {
      const cols = rawLine.includes('\t')
        ? rawLine.split('\t').map((c) => c.trim()).filter(Boolean)
        : rawLine.split(/\s{2,}|\|/).map((c) => c.trim()).filter(Boolean);
      if (cols.length < 3) continue;
      let areaColIdx = -1;
      let areaKey: keyof Art140HoursServer | null = null;
      let hourColIdx = -1;
      let rowHours = 0;

      for (let idx = 0; idx < cols.length; idx++) {
        const mapped = mapAmbitNameToArt140Key(cols[idx]);
        if (mapped && cols[idx].length <= 45) {
          areaColIdx = idx;
          areaKey = mapped;
        }
        const hm = cols[idx].match(/^(\d{1,2})\s*(?:h|hrs|horas?)?$/i);
        if (hm?.[1]) {
          const hv = Number(hm[1]);
          if (hv > 0 && hv <= 60) {
            hourColIdx = idx;
            rowHours = hv;
          }
        }
      }

      if (areaKey && hourColIdx !== -1 && rowHours > 0) {
        const titleCandidate =
          cols.find(
            (c, idx) =>
              idx !== areaColIdx &&
              idx !== hourColIdx &&
              c.length >= 4 &&
              !/^\d{1,4}$/.test(c) &&
              !/^(?:aprobada|finalizada|pendiente|validada|estado)$/i.test(c)
          ) || 'Actividad VOAE Artículo 140';
        if (/^(?:actividad|descripci[oó]n|nombre|proyecto|[áa]mbito|[áa]rea)$/i.test(titleCandidate)) continue;
        if (/^[a-z]{2,4}\s*-?\s*\d{3,4}$/i.test(titleCandidate.trim())) continue;
        const dateCandidate = cols.find((c) => /\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(c)) || '';
        const statusCandidate =
          cols.find((c) =>
            /inscri|pendient|ausent|no\s*asist|cancel|rechaz|reprob|aprob|final|complet|valid|constanc/i.test(c)
          ) || 'Registrada';
        if (
          !isCompletedVoaeActivityServer({
            title: titleCandidate,
            ambit: cols[areaColIdx],
            hours: rowHours,
            status: statusCandidate,
          })
        ) {
          continue;
        }
        const dedupKey = `${titleCandidate.toLowerCase()}|${dateCandidate}`;
        if (!seenActs.has(dedupKey)) {
          seenActs.add(dedupKey);
          activities.push({
            title: titleCandidate.slice(0, 140),
            ambit: cols[areaColIdx].slice(0, 64),
            hours: rowHours,
            status: statusCandidate.slice(0, 48),
            date: dateCandidate.slice(0, 24),
          });
          actSumByArea[areaKey] = Math.min(200, actSumByArea[areaKey] + rowHours);
        }
      }
    }

    if (activities.length > 0 && hours.cientifico + hours.cultural + hours.deportivo + hours.social === 0) {
      for (const k of ['cientifico', 'cultural', 'deportivo', 'social'] as const) {
        if (actSumByArea[k] > 0) {
          assignHour(k, actSumByArea[k], true);
        }
      }
    }
  }

  const totalMatched = hours.cientifico + hours.cultural + hours.deportivo + hours.social;
  const foundAny = hasVoaeContext
    ? matchedKeys.size >= 2 || totalMatched > 0 || activities.length > 0
    : matchedKeys.size >= 2 && (totalMatched > 0 || explicitUnitHit);

  return { hours, foundAny, activities };
}

const ART140_VOAE_API_BASE = 'https://gt2f3y3yg6.execute-api.us-east-1.amazonaws.com/prod';

const SERVER_NON_COMPLETED_VOAE_STATUS_RE =
  /(?:^|\b)(inscri\w*|preinscri\w*|matricul\w*|pendiente\w*|en\s*curso|en\s*proceso|en\s*ejecucion|en\s*espera|programad\w*|por\s*realizar|por\s*iniciar|proxim\w*|publicad\w*|abiert\w*|disponibl\w*|vigente|borrador|no\s*asist\w*|ausent\w*|inasist\w*|sin\s*asist\w*|rechaz\w*|cancel\w*|anulad\w*|descart\w*|reprob\w*|no\s*aprob\w*|sin\s*aprob\w*|no\s*realiz\w*|sin\s*realiz\w*|no\s*complet\w*|sin\s*complet\w*|incomplet\w*|no\s*finaliz\w*|sin\s*finaliz\w*|sin\s*acredit\w*|retirad\w*|desinscri\w*|expirad\w*)/i;

const SERVER_COMPLETED_VOAE_STATUS_RE =
  /(?:^|\b)(aprob\w*|finaliz\w*|complet\w*|valid\w*|certif\w*|constanc\w*|historic\w*|asisti\w*|realiz\w*|acredit\w*|conclui\w*|culmin\w*|cerrad\w*|otorgad\w*|asignad\w*|cumplid\w*|registrad\w*|tomad\w*)/i;

const SERVER_EXCLUDED_NON_VOAE_TEXT_RE =
  /\bintroduccion\s+(?:a\s+la|de\s+la|a|de)\s+est(?:adistica|a\b)/i;

const SERVER_UNAH_COURSE_CODE_TITLE_RE = /^[a-z]{2,4}\s*-?\s*\d{3,4}$/i;

function isCompletedVoaeActivityServer(act: {
  title?: string | null;
  ambit?: string | null;
  hours?: number | string | null;
  status?: string | null;
}): boolean {
  const normTitle = String(act.title || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const normAmbit = String(act.ambit || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (normTitle && SERVER_UNAH_COURSE_CODE_TITLE_RE.test(normTitle)) return false;
  if (normTitle && SERVER_EXCLUDED_NON_VOAE_TEXT_RE.test(normTitle)) return false;
  if (normAmbit && SERVER_EXCLUDED_NON_VOAE_TEXT_RE.test(normAmbit)) return false;
  const actHours = Math.max(0, Math.round(Number(act.hours) || 0));
  if (actHours <= 0) return false;
  const normStatus = String(act.status || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!normStatus) return false;
  if (SERVER_NON_COMPLETED_VOAE_STATUS_RE.test(normStatus)) return false;
  return SERVER_COMPLETED_VOAE_STATUS_RE.test(normStatus);
}

function mapAmbitNameToArt140Key(
  rawName: string,
  idActionAmbit?: number | string
): keyof Art140HoursServer | null {
  const norm = rawName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/cientif|academ|investig/.test(norm)) return 'cientifico';
  if (/cultur|artist/.test(norm)) return 'cultural';
  if (/deport|recrea/.test(norm)) return 'deportivo';
  if (/social|volunt|comunit/.test(norm)) return 'social';
  const numId = Number(idActionAmbit);
  if (numId === 1) return 'cientifico';
  if (numId === 2) return 'social';
  if (numId === 3) return 'deportivo';
  if (numId === 4) return 'cultural';
  return null;
}

function normalizeVoaeBearerToken(rawHeader: string): string {
  const trimmed = String(rawHeader || '').trim();
  if (!trimmed) return '';
  return /^Bearer\s+/i.test(trimmed) ? trimmed : `Bearer ${trimmed}`;
}

function extractVoaeSsoTokensFromText(input: string): string[] {
  const found = new Set<string>();
  const re = /articulo140-voae\.unah\.edu\.hn\/(?:#\/)?loading\/([A-Za-z0-9%+/=._-]{12,})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) {
    const raw = m[1]?.trim();
    if (!raw) continue;
    try {
      found.add(decodeURIComponent(raw));
    } catch {
      found.add(raw);
    }
  }
  return Array.from(found);
}

interface VoaeLoginResponseBody {
  hasError?: boolean;
  message?: string;
  meta?: Array<{ status?: number; message?: string; criticity?: number }>;
  data?: Array<{
    firstName?: string;
    lastName?: string;
    idUserStudentAcademicProgram?: number | string;
    idUserSap?: number | string;
  }>;
}

function decodeJwtPayloadUnsafe(rawHeaderOrToken: string): Record<string, unknown> | null {
  try {
    const clean = String(rawHeaderOrToken || '')
      .replace(/^Bearer\s+/i, '')
      .trim();
    const parts = clean.split('.');
    if (parts.length < 2) return null;
    const payloadB64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (payloadB64.length % 4)) % 4;
    const jsonStr = Buffer.from(`${payloadB64}${'='.repeat(padLen)}`, 'base64').toString('utf8');
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function deriveUnahFacultyFromCareer(careerName?: string, facultyHint?: string): string {
  const cleanFaculty = String(facultyHint || '').trim();
  if (cleanFaculty && cleanFaculty.toUpperCase() !== 'UNAH') {
    return cleanFaculty.slice(0, 120);
  }
  const norm = String(careerName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!norm || norm === 'carrera unah') return '';
  if (/pedagog|educaci|orientacion|lenguas|letras|musica|arte|filosof|historia|arquitect|humanidad|deporte|cultura fisica/.test(norm)) {
    return 'Facultad de Humanidades y Artes';
  }
  if (/sistemas|comput|software|civil|industrial|electric|mecanic|ingenier|agronom|agroindustri|forestal|acuicol|quimica industrial/.test(norm)) {
    return 'Facultad de Ingeniería';
  }
  if (/admin|economic|contad|finanz|mercad|banca|comercio|informatica administrativa|aduana|turism|ecoturism/.test(norm)) {
    return 'Facultad de Ciencias Económicas, Administrativas y Contables';
  }
  if (/medic|enfermer|nutrici|salud|fonoaudiolog|radiotecn|terapia funcional|medicina y cirugia/.test(norm)) {
    return 'Facultad de Ciencias Médicas';
  }
  if (/derecho|juridic|abogac/.test(norm)) {
    return 'Facultad de Ciencias Jurídicas';
  }
  if (/psicolog|trabajo social|sociolog|periodism|antropolog|comunicacion|desarrollo local|social/.test(norm)) {
    return 'Facultad de Ciencias Sociales';
  }
  if (/quimica y farmacia|farmac/.test(norm)) {
    return 'Facultad de Química y Farmacia';
  }
  if (/odontolog|dental/.test(norm)) {
    return 'Facultad de Odontología';
  }
  if (/espacial|astronom|astrofis|geograf|aeronaut|faces|ciencia y tecnologia de la informacion geografica/.test(norm)) {
    return 'Facultad de Ciencias Espaciales';
  }
  if (/matemat|biolog|fisica|microbiolog|geolog|estadistic|\bciencias\b/.test(norm)) {
    return 'Facultad de Ciencias';
  }
  return '';
}

function pickBestCareerName(candidates: Array<string | undefined | null>): string {
  for (const raw of candidates) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (clean.length >= 4 && clean.toLowerCase() !== 'carrera unah' && clean.toLowerCase() !== 'unah') {
      return clean.slice(0, 160);
    }
  }
  return '';
}

function normalizeAcademicLabelKey(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveLinkedCareerAndFaculty(params: {
  incomingCareer?: string | null;
  incomingFaculty?: string | null;
  fallbackCareer?: Array<string | undefined | null>;
  fallbackFaculty?: Array<string | undefined | null>;
}): { careerName: string; facultyName: string } {
  const freshCareer = pickBestCareerName([params.incomingCareer]);
  const freshFaculty = pickBestCareerName([params.incomingFaculty]);
  const previousCareer = pickBestCareerName(params.fallbackCareer || []);
  const careerChanged = Boolean(
    freshCareer &&
      previousCareer &&
      normalizeAcademicLabelKey(freshCareer) !== normalizeAcademicLabelKey(previousCareer)
  );
  const careerName = freshCareer || previousCareer;
  const facultyHint = careerChanged
    ? freshFaculty
    : pickBestCareerName([freshFaculty, ...(params.fallbackFaculty || [])]);
  const facultyName = deriveUnahFacultyFromCareer(careerName, facultyHint);
  return { careerName, facultyName };
}

function extractVoaeStudentMetadata(sources: unknown[]): {
  studentName: string;
  identityNumber: string;
  institutionalEmail: string;
  detectedCareer: string;
  detectedFaculty: string;
} {
  const nameCandidates: string[] = [];
  const dniCandidates: string[] = [];
  const emailCandidates: string[] = [];
  const careerCandidates: string[] = [];
  const facultyCandidates: string[] = [];

  const inspectRecord = (obj: unknown, depth = 0) => {
    if (!obj || typeof obj !== 'object' || depth > 4) return;
    if (Array.isArray(obj)) {
      for (const item of obj.slice(0, 6)) inspectRecord(item, depth + 1);
      return;
    }
    const rec = obj as Record<string, unknown>;
    const pickStr = (keys: string[]) =>
      keys.map((k) => (typeof rec[k] === 'string' ? rec[k] as string : '')).filter((s) => s.trim());

    const first = pickStr(['firstName', 'firstname', 'primerNombre', 'nombre'])[0] || '';
    const middle = pickStr(['middleName', 'middlename', 'secondName', 'segundoNombre'])[0] || '';
    const last = pickStr(['lastName', 'lastname', 'firstLastName', 'primerApellido', 'apellido'])[0] || '';
    const secondLast = pickStr(['secondLastName', 'secondSurname', 'segundoApellido'])[0] || '';
    const combinedFirstLast = [first, middle, last, secondLast].filter(Boolean).join(' ').trim();
    if (combinedFirstLast) nameCandidates.push(combinedFirstLast);

    const nombres = typeof rec.nombres === 'string' ? rec.nombres : '';
    const apellidos = typeof rec.apellidos === 'string' ? rec.apellidos : '';
    if (nombres || apellidos) {
      nameCandidates.push(`${nombres} ${apellidos}`.trim());
    }

    for (const fullKey of [
      'fullName',
      'fullname',
      'studentName',
      'student_name',
      'nombreCompleto',
      'nombre_completo',
      'displayName',
      'name',
      'userFullName',
    ]) {
      if (typeof rec[fullKey] === 'string') {
        nameCandidates.push(rec[fullKey] as string);
      }
    }

    for (const dniKey of ['dni', 'identity', 'identidad', 'identityNumber', 'identification', 'rtn', 'numeroIdentidad']) {
      if (typeof rec[dniKey] === 'string') dniCandidates.push(rec[dniKey] as string);
    }

    for (const emailKey of [
      'institutionalEmail',
      'institutional_email',
      'correoInstitucional',
      'correo_institucional',
      'email',
      'correo',
      'mail',
      'unahEmail',
    ]) {
      if (typeof rec[emailKey] === 'string') emailCandidates.push(rec[emailKey] as string);
    }

    for (const careerKey of [
      'careerName',
      'career_name',
      'academicProgramName',
      'academic_program_name',
      'programName',
      'nombreCarrera',
      'carrera',
      'career',
      'programaAcademico',
    ]) {
      if (typeof rec[careerKey] === 'string') {
        careerCandidates.push(rec[careerKey] as string);
      }
    }

    for (const facKey of [
      'facultyName',
      'faculty_name',
      'nombreFacultad',
      'facultad',
      'faculty',
    ]) {
      if (typeof rec[facKey] === 'string') {
        facultyCandidates.push(rec[facKey] as string);
      }
    }

    for (const nestedKey of [
      'user',
      'student',
      'person',
      'idUser',
      'idUserStudent',
      'studentData',
      'profile',
      'idAcademicProgram',
      'academicProgram',
      'academic_program',
      'idCareer',
      'idFaculty',
      'program',
    ]) {
      if (rec[nestedKey] && typeof rec[nestedKey] === 'object') {
        inspectRecord(rec[nestedKey], depth + 1);
      }
    }
  };

  for (const s of sources) inspectRecord(s, 0);

  const detectedCareer = pickBestCareerName(careerCandidates);
  const detectedFaculty = deriveUnahFacultyFromCareer(
    detectedCareer,
    pickBestCareerName(facultyCandidates)
  );

  return {
    studentName: pickBestStudentName(nameCandidates),
    identityNumber: pickBestIdentityNumber(dniCandidates),
    institutionalEmail: pickBestInstitutionalEmail(emailCandidates),
    detectedCareer,
    detectedFaculty,
  };
}

async function fetchVoaeDataWithToken(
  authTokenHeader: string,
  loginBody: VoaeLoginResponseBody
): Promise<{
  status: 'synced';
  hours: Art140HoursServer;
  activities: VoaeActivitySummary[];
  studentName?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  detectedCareer?: string;
  detectedFaculty?: string;
  message: string;
}> {
  const bearerHeader = normalizeVoaeBearerToken(authTokenHeader);
  const rawLoginData = Array.isArray(loginBody.data)
    ? (loginBody.data[0] as Record<string, unknown> | undefined)
    : ((loginBody.data as unknown as Record<string, unknown> | undefined) || undefined);
  const userRow = (rawLoginData || {}) as Record<string, unknown>;
  const jwtPayload = decodeJwtPayloadUnsafe(authTokenHeader);

  const initialMeta = extractVoaeStudentMetadata([userRow, loginBody.data, jwtPayload]);
  let studentName = initialMeta.studentName;
  let identityNumber = initialMeta.identityNumber;
  let institutionalEmail = initialMeta.institutionalEmail;
  let detectedCareer = initialMeta.detectedCareer;
  let detectedFaculty = initialMeta.detectedFaculty;

  const voaeHeaders = {
    'Auth-Token': bearerHeader,
    Origin: 'https://articulo140-voae.unah.edu.hn',
    Referer: 'https://articulo140-voae.unah.edu.hn/',
    'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
  };

  const needsJwtLookup =
    !studentName || !identityNumber || !institutionalEmail || !detectedCareer || !detectedFaculty;
  const [prgResp, jwtResp] = await Promise.all([
    fetch(`${ART140_VOAE_API_BASE}/activity/stAcadPrg/`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
      headers: voaeHeaders,
    }),
    needsJwtLookup
      ? fetch(`${ART140_VOAE_API_BASE}/auth/jwt`, {
          method: 'GET',
          signal: AbortSignal.timeout(3500),
          headers: voaeHeaders,
        }).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (jwtResp && jwtResp.ok) {
    const jwtBody = (await jwtResp.json().catch(() => ({}))) as Record<string, unknown>;
    const jwtMeta = extractVoaeStudentMetadata([jwtBody, jwtBody.data]);
    if (jwtMeta.studentName) studentName = pickBestStudentName([studentName, jwtMeta.studentName]);
    if (jwtMeta.identityNumber) identityNumber = pickBestIdentityNumber([identityNumber, jwtMeta.identityNumber]);
    if (jwtMeta.institutionalEmail) {
      institutionalEmail = pickBestInstitutionalEmail([institutionalEmail, jwtMeta.institutionalEmail]);
    }
    if (!detectedCareer && jwtMeta.detectedCareer) detectedCareer = jwtMeta.detectedCareer;
    if (!detectedFaculty && jwtMeta.detectedFaculty) detectedFaculty = jwtMeta.detectedFaculty;
  }

  const sapIdsSet = new Set<string>();
  if (prgResp.ok) {
    const prgJson = (await prgResp.json().catch(() => ({}))) as {
      hasError?: boolean;
      data?: Array<{
        idUserStudentAcademicProgram?: number | string;
        idUserSap?: number | string;
      }>;
    };
    if (Array.isArray(prgJson.data)) {
      const prgMeta = extractVoaeStudentMetadata([prgJson.data]);
      if (prgMeta.studentName) studentName = pickBestStudentName([studentName, prgMeta.studentName]);
      if (prgMeta.identityNumber) identityNumber = pickBestIdentityNumber([identityNumber, prgMeta.identityNumber]);
      if (prgMeta.institutionalEmail) {
        institutionalEmail = pickBestInstitutionalEmail([institutionalEmail, prgMeta.institutionalEmail]);
      }
      if (!detectedCareer && prgMeta.detectedCareer) detectedCareer = prgMeta.detectedCareer;
      if (!detectedFaculty && prgMeta.detectedFaculty) detectedFaculty = prgMeta.detectedFaculty;
      for (const d of prgJson.data) {
        const val = String(d.idUserStudentAcademicProgram ?? d.idUserSap ?? '').trim();
        if (val) sapIdsSet.add(val);
      }
    }
  }
  if (sapIdsSet.size === 0) {
    const fallbackId = String(
      userRow?.idUserStudentAcademicProgram ?? userRow?.idUserSap ?? ''
    ).trim();
    if (fallbackId) sapIdsSet.add(fallbackId);
  }
  const sapIds = Array.from(sapIdsSet);

  const hours: Art140HoursServer = {
    cientifico: 0,
    cultural: 0,
    deportivo: 0,
    social: 0,
  };
  const activities: VoaeActivitySummary[] = [];
  const seenActivityKeys = new Set<string>();

  await Promise.all(
    sapIds.map(async (sapId) => {
      // Fetch hours, completed activities, and historical activities all in parallel per SAP ID
      const statusChecks: Array<{ code: string; fallbackLabel: string }> = [
        { code: '9', fallbackLabel: 'Aprobada / Completada' },
        { code: '8', fallbackLabel: 'Finalizada' },
      ];

      await Promise.all([
        (async () => {
          try {
            const hoursResp = await fetch(
              `${ART140_VOAE_API_BASE}/activity/student/studentHours/${encodeURIComponent(sapId)}`,
              {
                method: 'GET',
                signal: AbortSignal.timeout(5000),
                headers: voaeHeaders,
              }
            );
            if (!hoursResp.ok) return;
            const hoursJson = (await hoursResp.json().catch(() => ({}))) as {
              hasError?: boolean;
              data?: Array<{
                accumulatedHours?: number | string;
                idActionAmbit?: number | { idActionAmbit?: number; actionAmbitName?: string };
              }>;
            };
            if (Array.isArray(hoursJson.data)) {
              for (const row of hoursJson.data) {
                const ambitObj =
                  typeof row.idActionAmbit === 'object' && row.idActionAmbit !== null
                    ? row.idActionAmbit
                    : null;
                const ambitName = String(ambitObj?.actionAmbitName || '');
                const ambitId =
                  ambitObj?.idActionAmbit ??
                  (typeof row.idActionAmbit === 'number' ? row.idActionAmbit : undefined);
                const key = mapAmbitNameToArt140Key(ambitName, ambitId);
                const val = Math.min(200, Math.max(0, Math.round(Number(row.accumulatedHours) || 0)));
                if (key) {
                  hours[key] = Math.max(hours[key], val);
                }
              }
            }
          } catch {
            // Ignore optional hours failure
          }
        })(),
        ...statusChecks.map(async ({ code, fallbackLabel }) => {
          try {
            const actResp = await fetch(
              `${ART140_VOAE_API_BASE}/activity/student/myActivities/status/${code}/idUserSap/${encodeURIComponent(sapId)}/1/100/startDate/0`,
              {
                method: 'GET',
                signal: AbortSignal.timeout(4500),
                headers: voaeHeaders,
              }
            );
            if (!actResp.ok) return;
          const actJson = (await actResp.json().catch(() => ({}))) as {
            hasError?: boolean;
            data?: Array<Record<string, unknown>>;
          };
          if (!Array.isArray(actJson.data)) return;
          for (const item of actJson.data) {
            const title = String(
              item.activityName || item.name || item.title || 'Actividad Artículo 140'
            )
              .trim()
              .slice(0, 140);
            const date = String(item.startDate || item.date || item.creationDate || '')
              .trim()
              .slice(0, 24);
            const statusObj = item.idStatus as { statusName?: string } | undefined;
            const rawStatusName = String(statusObj?.statusName || '').trim();
            const studentAttendanceExplicitlyFalse =
              item.attended === false ||
              item.asistio === false ||
              item.attendance === false ||
              item.asistencia === false ||
              item.asistencia === 0 ||
              item.attendance === 0;
            if (studentAttendanceExplicitlyFalse) continue;

            const statusLabel = (rawStatusName || fallbackLabel).slice(0, 48);

            const ambitList = Array.isArray(item.actionAmbits)
              ? (item.actionAmbits as Array<{
                  assignedHours?: number;
                  hours?: number;
                  idActionAmbit?: { actionAmbitName?: string };
                  actionAmbitName?: string;
                }>)
              : Array.isArray(item.activityHours)
                ? (item.activityHours as Array<{
                    assignedHours?: number;
                    hours?: number;
                    idActionAmbit?: { actionAmbitName?: string };
                    actionAmbitName?: string;
                  }>)
                : [];

            const ambitNames = ambitList
              .map((a) => a.idActionAmbit?.actionAmbitName || a.actionAmbitName || '')
              .filter(Boolean);
            const singleAmbit = (
              item.idActionAmbit as { actionAmbitName?: string } | undefined
            )?.actionAmbitName;
            const ambit =
              ambitNames.length > 0
                ? ambitNames.join(', ')
                : String(singleAmbit || 'VOAE').slice(0, 64);

            const sumHours =
              ambitList.reduce(
                (acc, a) => acc + (Number(a.assignedHours ?? a.hours ?? 0) || 0),
                0
              ) ||
              Number(item.totalHours ?? item.assignedHours ?? item.hours ?? 0) ||
              0;

            const roundedHours = Math.max(0, Math.round(sumHours));
            if (
              !isCompletedVoaeActivityServer({
                title,
                ambit,
                hours: roundedHours,
                status: statusLabel,
              })
            ) {
              continue;
            }

            const dedupKey = `${title.toLowerCase()}|${date}`;
            if (!seenActivityKeys.has(dedupKey)) {
              seenActivityKeys.add(dedupKey);
              activities.push({
                title,
                ambit,
                hours: roundedHours,
                status: statusLabel,
                date,
              });
            }
          }
        } catch {
          // Ignore optional status failure
        }
      }),
      (async () => {
        try {
          const histResp = await fetch(
            `${ART140_VOAE_API_BASE}/activity/student/exceptionalActivities/idUserSap/${encodeURIComponent(sapId)}/1/100`,
            {
              method: 'GET',
              signal: AbortSignal.timeout(4500),
              headers: voaeHeaders,
            }
          );
          if (!histResp.ok) return;
          const histJson = (await histResp.json().catch(() => ({}))) as {
            hasError?: boolean;
            data?: Array<Record<string, unknown>>;
          };
          if (!Array.isArray(histJson.data)) return;
          for (const item of histJson.data) {
            const title = String(
              item.activityName ||
                item.exceptionalActivityName ||
                item.name ||
                item.description ||
                'Actividad Histórica Art. 140'
            )
              .trim()
              .slice(0, 140);
            const date = String(
              item.dataRegisterDate || item.startDate || item.date || item.creationDate || ''
            )
              .trim()
              .slice(0, 24);
            const expHours = Array.isArray(item.exceptionalActivityHours)
              ? (item.exceptionalActivityHours as Array<{
                  assignedHours?: number;
                  idActionAmbit?: { actionAmbitName?: string };
                }>)
              : [];
            const ambit =
              expHours
                .map((h) => h.idActionAmbit?.actionAmbitName || '')
                .filter(Boolean)
                .join(', ') || 'Histórica VOAE';
            const totalH = expHours.reduce((acc, h) => acc + (Number(h.assignedHours) || 0), 0);
            const roundedExpHours = Math.max(0, Math.round(totalH));
            if (
              !isCompletedVoaeActivityServer({
                title,
                ambit,
                hours: roundedExpHours,
                status: 'Constancia Histórica',
              })
            ) {
              continue;
            }
            const dedupKey = `${title.toLowerCase()}|${date}`;
            if (!seenActivityKeys.has(dedupKey)) {
              seenActivityKeys.add(dedupKey);
              activities.push({
                title,
                ambit,
                hours: roundedExpHours,
                status: 'Constancia Histórica',
                date,
              });
            }
          }
        } catch {
          // Ignore optional historical failure
        }
      })(),
      ]);
    })
  );

  return {
    status: 'synced',
    hours,
    activities: activities.slice(0, 80),
    studentName,
    identityNumber: identityNumber || undefined,
    institutionalEmail: institutionalEmail || undefined,
    message: `Portal Artículo 140 sincronizado (${activities.length} actividades en historial).`,
  };
}

async function attemptArticulo140ViaSsoToken(
  encryptedMessage: string
): Promise<{
  status: 'synced' | 'invalid_credentials' | 'unreachable';
  hours?: Art140HoursServer;
  activities: VoaeActivitySummary[];
  studentName?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  message: string;
}> {
  const tokenPayload = encryptedMessage.trim();
  if (!tokenPayload) {
    return {
      status: 'invalid_credentials',
      activities: [],
      message: 'Token SSO de Artículo 140 vacío.',
    };
  }
  try {
    const loginResp = await fetch(`${ART140_VOAE_API_BASE}/auth/login/student`, {
      method: 'POST',
      signal: AbortSignal.timeout(9000),
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://articulo140-voae.unah.edu.hn',
        Referer: 'https://articulo140-voae.unah.edu.hn/',
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
      },
      body: JSON.stringify({ data: tokenPayload }),
    });

    const authTokenHeader =
      loginResp.headers.get('auth-token') || loginResp.headers.get('Auth-Token') || '';
    const loginBody = (await loginResp.json().catch(() => ({}))) as VoaeLoginResponseBody;
    const metaStatus = Number(loginBody.meta?.[0]?.status || loginResp.status || 0);

    if (!loginResp.ok || loginBody.hasError || !authTokenHeader) {
      const isAuthFailure = metaStatus === 401 || metaStatus === 403 || metaStatus === 400;
      return {
        status: isAuthFailure ? 'invalid_credentials' : 'unreachable',
        activities: [],
        message:
          loginBody.meta?.[0]?.message ||
          loginBody.message ||
          'El enlace SSO de Registro hacia Artículo 140 expiró o fue rechazado.',
      };
    }

    return await fetchVoaeDataWithToken(authTokenHeader, loginBody);
  } catch {
    return {
      status: 'unreachable',
      activities: [],
      message: 'No se pudo completar el acceso SSO con articulo140-voae.unah.edu.hn.',
    };
  }
}

async function attemptArticulo140ViaRegistroJar(
  jar: SimpleCookieJar,
  htmlSources: Array<{ url: string; html: string }>
): Promise<{
  status: 'synced' | 'invalid_credentials' | 'unreachable';
  hours?: Art140HoursServer;
  activities: VoaeActivitySummary[];
  studentName?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  message: string;
} | null> {
  const tokens = new Set<string>();
  const followUrls = new Set<string>();

  for (const src of htmlSources) {
    if (!src.html) continue;
    for (const tk of extractVoaeSsoTokensFromText(`${src.url}\n${src.html}`)) {
      tokens.add(tk);
    }

    // Look for explicit links or window.open/redirect scripts mentioning VOAE or Artículo 140
    const attrRe = /(?:href|action|src)=["']([^"']+)["']|location(?:\.href)?\s*=\s*["']([^"']+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(src.html)) !== null) {
      const rawUrl = decodeBasicHtmlEntities((m[1] || m[2] || '').trim());
      if (!rawUrl || rawUrl.startsWith('#') || rawUrl.startsWith('javascript:')) continue;
      if (!/voae|articulo140|art\.?\s*140|horas/i.test(rawUrl)) continue;
      try {
        const resolved = new URL(rawUrl, src.url);
        if (isAllowedUnahHost(resolved.hostname)) {
          followUrls.add(resolved.toString());
        }
      } catch {
        // Skip malformed URL
      }
    }
  }

  for (const candidateUrl of Array.from(followUrls).slice(0, 2)) {
    if (tokens.size > 0) break;
    try {
      const { response: fResp, finalUrl: fUrl } = await fetchWithCookies(jar, candidateUrl, {
        method: 'GET',
        timeoutMs: 3500,
      });
      const fHtml = fResp.ok ? await fResp.text() : '';
      for (const tk of extractVoaeSsoTokensFromText(`${fUrl}\n${fHtml}`)) {
        tokens.add(tk);
      }
    } catch {
      // Ignore optional follow failure
    }
  }

  for (const tk of Array.from(tokens).slice(0, 2)) {
    const res = await attemptArticulo140ViaSsoToken(tk);
    if (res.status === 'synced') {
      return res;
    }
  }
  return null;
}

async function attemptArticulo140PortalSync(
  accountNumber: string,
  password: string
): Promise<{
  status: 'synced' | 'invalid_credentials' | 'unreachable';
  hours?: Art140HoursServer;
  activities: VoaeActivitySummary[];
  studentName?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  detectedCareer?: string;
  detectedFaculty?: string;
  message: string;
}> {
  const cleanAccount = accountNumber.replace(/\D+/g, '').trim();
  if (!/^\d{8,15}$/.test(cleanAccount) || !password || password.length < 4) {
    return {
      status: 'invalid_credentials',
      activities: [],
      message: 'Ingresa tu número de cuenta UNAH (11 dígitos) y contraseña del portal Artículo 140.',
    };
  }

  const trimmedPass = password.trim();
  const passwordCandidates =
    trimmedPass.length >= 4 && trimmedPass !== password
      ? [password, trimmedPass]
      : [password];

  let lastFailure: {
    status: 'invalid_credentials' | 'unreachable';
    message: string;
  } | null = null;

  for (let i = 0; i < passwordCandidates.length; i++) {
    const attemptPwd = passwordCandidates[i];
    try {
      const hashedPassword = crypto.createHash('sha256').update(attemptPwd).digest('hex');
      const loginResp = await fetch(`${ART140_VOAE_API_BASE}/auth/login/student`, {
        method: 'POST',
        signal: AbortSignal.timeout(6000),
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://articulo140-voae.unah.edu.hn',
          Referer: 'https://articulo140-voae.unah.edu.hn/',
          'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        },
        body: JSON.stringify({
          account: cleanAccount,
          password: hashedPassword,
        }),
      });

      const authTokenHeader =
        loginResp.headers.get('auth-token') || loginResp.headers.get('Auth-Token') || '';
      const loginBody = (await loginResp.json().catch(() => ({}))) as VoaeLoginResponseBody;
      const metaStatus = Number(loginBody.meta?.[0]?.status || loginResp.status || 0);
      const portalMessage =
        loginBody.meta?.[0]?.message || loginBody.message || '';

      if (!loginResp.ok || loginBody.hasError || !authTokenHeader) {
        const isAuthFailure =
          metaStatus === 401 ||
          metaStatus === 403 ||
          metaStatus === 400 ||
          loginResp.status === 401 ||
          loginResp.status === 403 ||
          loginResp.status === 400 ||
          /incorrect|inv[aá]lid|credencial|datos de inicio/i.test(portalMessage);
        lastFailure = {
          status: isAuthFailure ? 'invalid_credentials' : 'unreachable',
          message: isAuthFailure
            ? portalMessage
              ? `Artículo 140 (articulo140-voae.unah.edu.hn) indicó: ${portalMessage}`
              : 'El portal Artículo 140 (articulo140-voae.unah.edu.hn) rechazó el número de cuenta o contraseña.'
            : portalMessage || 'No se pudo iniciar sesión en el portal Artículo 140 en este momento.',
        };
        if (isAuthFailure && i < passwordCandidates.length - 1) {
          continue;
        }
        return {
          status: lastFailure.status,
          activities: [],
          message: lastFailure.message,
        };
      }

      return await fetchVoaeDataWithToken(authTokenHeader, loginBody);
    } catch {
      lastFailure = {
        status: 'unreachable',
        message: 'No se pudo conectar con articulo140-voae.unah.edu.hn en este momento.',
      };
    }
  }

  return {
    status: lastFailure?.status || 'unreachable',
    activities: [],
    message:
      lastFailure?.message ||
      'No se pudo conectar con articulo140-voae.unah.edu.hn en este momento.',
  };
}

interface CampusActivityRow {
  name: string;
  gradeText: string;
  percentage: number | null;
}

function extractCampusCourseDetails(html: string): {
  grade: number;
  activities: CampusActivityRow[];
  campusSummary: string;
  instructorName?: string;
} {
  const activities: CampusActivityRow[] = [];
  let explicitCourseTotal: number | null = null;
  const unitTotals: number[] = [];
  let leafNumericSum = 0;
  let leafRangeMaxSum = 0;
  let hasNumericLeaf = false;

  const parseLeadingNumber = (raw: string): number | null => {
    const clean = decodeBasicHtmlEntities(raw).replace(',', '.').trim();
    if (!clean || clean === '-' || clean === '--') return null;
    const m = clean.match(/^(\d{1,3}(?:\.\d+)?)\b/);
    if (!m?.[1]) return null;
    const n = Number(m[1]);
    return !Number.isNaN(n) && n >= 0 && n <= 100 ? n : null;
  };

  const parseRangeMax = (raw: string): number | null => {
    const clean = decodeBasicHtmlEntities(raw).replace(',', '.').trim();
    const m = clean.match(/\d+(?:\.\d+)?\s*[–—-]\s*(\d+(?:\.\d+)?)/);
    if (!m?.[1]) return null;
    const n = Number(m[1]);
    return !Number.isNaN(n) && n > 0 && n <= 100 ? n : null;
  };

  if (/<table\b/i.test(html)) {
    const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tableRe.exec(html)) !== null) {
      const trMatches = Array.from(tm[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi));
      if (trMatches.length < 2) continue;

      const rows = trMatches.map((tr) =>
        Array.from(tr[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)).map((c) =>
          decodeBasicHtmlEntities(c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
        )
      );

      let headerIdx = -1;
      let colItem = -1;
      let colCalif = -1;
      let colRange = -1;
      let colPct = -1;

      for (let i = 0; i < Math.min(rows.length, 4); i++) {
        const lower = rows[i].map((c) => c.toLowerCase());
        const iIdx = lower.findIndex((h) => /elemento\s+de\s+calificaci|grade\s+item|actividad|evaluaci/i.test(h));
        const gIdx = lower.findIndex((h) => /^calificaci[oó]n$|^grade$/i.test(h));
        if (iIdx !== -1 && gIdx !== -1) {
          headerIdx = i;
          colItem = iIdx;
          colCalif = gIdx;
          colRange = lower.findIndex((h) => /^rango$|^range$/i.test(h));
          colPct = lower.findIndex((h) => /^porcentaje$|^percentage$/i.test(h));
          break;
        }
      }

      if (headerIdx === -1) continue;

      for (let r = headerIdx + 1; r < rows.length; r++) {
        const cells = rows[r];
        if (cells.length <= Math.max(colItem, colCalif)) continue;

        const rawItem = (cells[colItem] || '').trim();
        const itemClean = rawItem
          .replace(/^(?:C[aá]lculo\s+total\s*\([^)]+\)|Examen|Tarea|Foro(?:\s+todo\s+el\s+foro)?|Juego|Cuestionario|Lecci[oó]n|Taller)\s+/i, '')
          .trim();
        const califStr = (cells[colCalif] || '').trim();
        const califNum = parseLeadingNumber(califStr);
        const pctNum = colPct !== -1 ? parseLeadingNumber(cells[colPct] || '') : null;
        const rangeMax = colRange !== -1 ? parseRangeMax(cells[colRange] || '') : null;

        if (/total\s+del\s+curso|course\s+total/i.test(rawItem)) {
          if (califNum !== null) {
            explicitCourseTotal = Math.round(califNum);
          } else if (pctNum !== null && pctNum > 0) {
            explicitCourseTotal = Math.round(pctNum);
          }
          continue;
        }

        if (/c[aá]lculo\s+total|total\s+unidad|total\s+categor|category\s+total/i.test(rawItem)) {
          if (califNum !== null) {
            unitTotals.push(califNum);
          }
          continue;
        }

        if (/espacio\s+para\s+boletas|reposici[oó]n/i.test(rawItem)) {
          continue;
        }

        if (califNum !== null) {
          hasNumericLeaf = true;
          leafNumericSum += califNum;
          if (rangeMax !== null) {
            leafRangeMaxSum += rangeMax;
          }
        } else if (rangeMax !== null) {
          leafRangeMaxSum += rangeMax;
        }

        if (itemClean && (califNum !== null || pctNum !== null)) {
          activities.push({
            name: itemClean.slice(0, 80),
            gradeText: califNum !== null ? califNum.toFixed(2).replace(/\.00$/, '') : califStr || '-',
            percentage: pctNum !== null ? Math.round(pctNum) : null,
          });
        }
      }
    }
  }

  let totalCourseScore: number | null = explicitCourseTotal;
  if (totalCourseScore === null && unitTotals.length >= 2) {
    const unitSum = unitTotals.reduce((a, b) => a + b, 0);
    if (unitSum > 0 && unitSum <= 105) {
      totalCourseScore = Math.min(100, Math.round(unitSum));
    }
  }
  if (totalCourseScore === null && hasNumericLeaf && leafNumericSum > 0) {
    if (leafRangeMaxSum > 0 && leafRangeMaxSum <= 115) {
      totalCourseScore = Math.min(100, Math.round(leafNumericSum));
    } else if (leafNumericSum <= 100) {
      totalCourseScore = Math.round(leafNumericSum);
    }
  }

  if (totalCourseScore === null) {
    const plain = htmlToStructuredText(html);
    const lines = plain
      .split(/\r?\n/)
      .map((l) => l.replace(/\t+/g, '  ').trim())
      .filter((l) => l.length >= 4);

    for (const line of lines) {
      const totalMatch = line.match(
        /(?:Total\s+del\s+curso|Course\s+total|Calificaci[oó]n\s+total|Total\s+categor[ií]a|Puntos?\s+acumulados?|Nota\s+acumulada|Total\s*\(%\))\s{2,}(\d{1,3}(?:[.,]\d+)?)\b/i
      );
      if (totalMatch?.[1]) {
        const val = Number(totalMatch[1].replace(',', '.'));
        if (!Number.isNaN(val) && val >= 0 && val <= 100) {
          totalCourseScore = Math.round(val);
        }
        continue;
      }

      if (activities.length < 10) {
        const actMatch = line.match(
          /^([A-ZÁÉÍÓÚÑ0-9][A-Za-zÁÉÍÓÚÑáéíóúñ0-9 .,:/()_-]{3,72}?)\s{2,}(\d{1,3}(?:[.,]\d+)?(?:\s*\/\s*\d{1,3}(?:[.,]\d+)?)?|\-)\s*(?:(\d{1,3}(?:[.,]\d+)?)\s*%)?/
        );
        if (actMatch) {
          const name = actMatch[1].trim();
          if (/^(?:elemento|calificaci[oó]n|rango|porcentaje|retroalimentaci)/i.test(name)) continue;
          const pctNum = actMatch[3] ? Number(actMatch[3].replace(',', '.')) : null;
          activities.push({
            name: name.slice(0, 80),
            gradeText: actMatch[2].trim(),
            percentage: pctNum !== null && !Number.isNaN(pctNum) ? Math.round(pctNum) : null,
          });
        }
      }
    }

    if (totalCourseScore === null && activities.length > 0) {
      const validPcts = activities
        .map((a) => a.percentage)
        .filter((p): p is number => p !== null && p >= 0 && p <= 100);
      if (validPcts.length > 0) {
        totalCourseScore = Math.round(validPcts.reduce((s, n) => s + n, 0) / validPcts.length);
      }
    }
  }

  const finalGrade = totalCourseScore !== null ? Math.min(100, Math.max(0, totalCourseScore)) : 0;
  const campusSummary =
    finalGrade > 0
      ? `Puntos acumulados en Campus Virtual: ${finalGrade}/100 pts`
      : 'Curso activo en Campus Virtual sin puntos acumulados aún.';

  const instructorName =
    extractInstructorFromMoodleParticipantsHtml(html) ||
    extractInstructorFromMoodleCourseHtml(html) ||
    undefined;

  return {
    grade: finalGrade,
    activities: [],
    campusSummary,
    ...(instructorName ? { instructorName } : {}),
  };
}

async function attemptRegistroUnahSync(
  accountNumber: string,
  unahPassword: string,
  existingCourses: Array<{ code: string; name: string }>,
  options?: { skipAiVoaeFallback?: boolean }
): Promise<PortalSyncOutcome> {
  const historialUrl = 'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/HistorialEstudiante.aspx';
  const cleanAccount = accountNumber.replace(/\D+/g, '').trim();

  if (!/^\d{8,15}$/.test(cleanAccount) || unahPassword.length < 4) {
    return {
      portal: 'registro',
      status: 'unreachable',
      message: 'Se requiere número de cuenta UNAH (11 dígitos) y contraseña de Registro para vincular.',
      courses: [],
    };
  }

  try {
    const loginSession = await createRegistroSessionJar(cleanAccount, unahPassword);
    if (!loginSession.ok) {
      return {
        portal: 'registro',
        status: loginSession.challengeReason || 'unreachable',
        message: loginSession.message || 'No se pudo iniciar sesión en Registro UNAH.',
        courses: [],
      };
    }

    const jar = loginSession.jar;
    const postHtml = loginSession.postHtml || '';
    const postUrl = loginSession.postUrl || historialUrl;

    const { response: histResp, finalUrl: histFinalUrl } = await fetchWithCookies(
      jar,
      historialUrl,
      { method: 'GET', timeoutMs: 6500 }
    );
    const histHtml = histResp.ok ? await histResp.text() : '';
    const histPlain = htmlToStructuredText(histHtml);
    const histBouncedToLogin = isRegistroLoginPage(histFinalUrl, histHtml);

    let detectedCareer = '';
    let studentName = '';
    let identityNumber = '';
    let institutionalEmail = '';
    let detectedFaculty = '';
    let carnetImageUrl: string | undefined;

    const existingByNorm = new Map<string, { code: string; name: string }>();
    for (const c of existingCourses) {
      existingByNorm.set(normalizeCourseCode(c.code), c);
    }

    let rows: DeterministicRegistroRow[] = [];
    if (!histBouncedToLogin && histPlain) {
      const det = extractRegistroUnahDeterministic(histPlain, existingCourses, histHtml);
      rows = det.rows;
      detectedCareer = det.detectedCareer;
    }

    const histProfile = extractRegistroStudentProfile(histPlain, histFinalUrl, histHtml);
    const postProfile = extractRegistroStudentProfile(htmlToStructuredText(postHtml), postUrl, postHtml);
    detectedCareer = detectedCareer || histProfile.detectedCareer || postProfile.detectedCareer;
    studentName = pickBestStudentName([histProfile.studentName, postProfile.studentName]);
    identityNumber = pickBestIdentityNumber([histProfile.identityNumber, postProfile.identityNumber]);
    institutionalEmail = pickBestInstitutionalEmail([
      histProfile.institutionalEmail,
      postProfile.institutionalEmail,
    ]);
    detectedFaculty = histProfile.detectedFaculty || postProfile.detectedFaculty;

    const cookieHeader = jar.toHeader();
    carnetImageUrl =
      (!histBouncedToLogin
        ? await extractStudentPhotoFromHtml(histHtml, histFinalUrl, cookieHeader, cleanAccount, jar)
        : undefined) ||
      (await extractStudentPhotoFromHtml(postHtml, postUrl, cookieHeader, cleanAccount, jar));

    let forma03Courses: UnahSyncCourse[] = [];
    let art140Hours: Art140HoursServer | undefined;
    let voaeActivities: VoaeActivitySummary[] = [];
    const collectedHtmlSources: Array<{ url: string; html: string }> = [
      { url: postUrl, html: postHtml },
      ...(!histBouncedToLogin && histHtml ? [{ url: histFinalUrl, html: histHtml }] : []),
    ];

    const mergeDetectedArt140 = (candidateHtml: string) => {
      if (!candidateHtml) return;
      const voaeParsed = extractArt140HoursDeterministic(candidateHtml);
      if (voaeParsed.foundAny) {
        const prevSum = art140Hours
          ? art140Hours.cientifico + art140Hours.cultural + art140Hours.deportivo + art140Hours.social
          : -1;
        const nextSum =
          voaeParsed.hours.cientifico +
          voaeParsed.hours.cultural +
          voaeParsed.hours.deportivo +
          voaeParsed.hours.social;
        if (!art140Hours || nextSum > prevSum) {
          art140Hours = voaeParsed.hours;
        }
      }
      if (voaeParsed.activities.length > voaeActivities.length) {
        voaeActivities = voaeParsed.activities;
      }
    };

    // Scan login landing page (postHtml) and Historial page immediately for Perfil VOAE / Art. 140 hours
    mergeDetectedArt140(postHtml);
    if (!histBouncedToLogin && histHtml) {
      mergeDetectedArt140(histHtml);
    }

    const baseStudentRoot = (() => {
      try {
        const u = new URL(postUrl);
        const dir = u.pathname.toLowerCase().includes('/estudiantes/')
          ? u.pathname.replace(/\/[^/]*$/, '/')
          : '/Estudiantes/';
        return `${u.origin}${dir}`;
      } catch {
        return 'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/';
      }
    })();

    const discoveredInitialLinks = [
      ...discoverRegistroStudentLinks(postHtml, postUrl),
      ...(!histBouncedToLogin ? discoverRegistroStudentLinks(histHtml, histFinalUrl) : []),
    ].filter((u) => !/CambioClave|pgEsLogin|dipp_login|LoginEstudiantes/i.test(u));

    const guessedRegistroPages = Array.from(
      new Set([
        `${baseStudentRoot}Matricula/Forma03Estudiante.aspx`,
        `${baseStudentRoot}Perfil/Perfil.aspx`,
        `${baseStudentRoot}Matricula/MainMatriculaEstudiante.aspx`,
        'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/Matricula/Forma03Estudiante.aspx',
        'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/Perfil/Perfil.aspx',
      ])
    );

    const extraPagesSet = new Set<string>([...guessedRegistroPages, ...discoveredInitialLinks]);
    extraPagesSet.delete(historialUrl);
    extraPagesSet.delete(histFinalUrl);
    extraPagesSet.delete(postUrl);

    const extraQueue: string[] = Array.from(extraPagesSet).slice(0, 10);
    const seenVisitedUrls = new Set<string>([histFinalUrl, postUrl]);
    const discoveredSet = new Set<string>([
      ...discoveredInitialLinks,
      `${baseStudentRoot}Matricula/Forma03Estudiante.aspx`,
      `${baseStudentRoot}Perfil/Perfil.aspx`,
      'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/Matricula/Forma03Estudiante.aspx',
      'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/Perfil/Perfil.aspx',
    ]);
    let altHistPlain = '';
    const campusHandoffUrls = new Set<string>();

    const collectCampusHandoffsFromHtml = (html: string, baseUrl: string) => {
      for (const hUrl of extractForma03CampusHandoffLinks(html, baseUrl)) {
        campusHandoffUrls.add(hUrl);
      }
    };

    const mergeForma03FromHtml = (html: string, pageUrl: string, plainText?: string) => {
      collectCampusHandoffsFromHtml(html, pageUrl);
      const plain = plainText ?? htmlToStructuredText(html);
      if (
        /forma\s*0?3|matricul|comprobante\s+de\s+matr|CampusVirtualCurso\.ashx/i.test(`${pageUrl} ${plain}`)
      ) {
        const parsedForma03 = extractForma03EnrolledCourses(html, existingCourses);
        if (parsedForma03.length > forma03Courses.length) {
          forma03Courses = parsedForma03;
        }
      }
    };

    mergeForma03FromHtml(postHtml, postUrl);

    const processExtraRegistroPage = async (pageUrl: string) => {
      try {
        if (seenVisitedUrls.has(pageUrl)) return;
        const { response: extraResp, finalUrl: extraFinalUrl } = await fetchWithCookies(
          jar,
          pageUrl,
          { method: 'GET', timeoutMs: 4500 }
        );
        if (!extraResp.ok) return;
        if (seenVisitedUrls.has(extraFinalUrl) && extraFinalUrl !== pageUrl) return;
        seenVisitedUrls.add(pageUrl);
        seenVisitedUrls.add(extraFinalUrl);

        const extraHtml = await extraResp.text();
        if (isRegistroLoginPage(extraFinalUrl, extraHtml)) return;

        collectedHtmlSources.push({ url: extraFinalUrl, html: extraHtml });

        const extraPlain = htmlToStructuredText(extraHtml);
        const extraProfile = extractRegistroStudentProfile(extraPlain, extraFinalUrl, extraHtml);
        if (extraProfile.studentName) {
          studentName = pickBestStudentName([studentName, extraProfile.studentName]);
        }
        if (extraProfile.identityNumber) {
          identityNumber = pickBestIdentityNumber([identityNumber, extraProfile.identityNumber]);
        }
        if (extraProfile.institutionalEmail) {
          institutionalEmail = pickBestInstitutionalEmail([
            institutionalEmail,
            extraProfile.institutionalEmail,
          ]);
        }
        if (!detectedCareer && extraProfile.detectedCareer) detectedCareer = extraProfile.detectedCareer;
        if (!detectedFaculty && extraProfile.detectedFaculty) detectedFaculty = extraProfile.detectedFaculty;

        if (!carnetImageUrl) {
          carnetImageUrl = await extractStudentPhotoFromHtml(
            extraHtml,
            extraFinalUrl,
            jar.toHeader(),
            cleanAccount,
            jar
          );
        }

        if (/MenuEstudiantes|MainEstudiantes|Principal|Inicio|Perfil|Carnet|Credencial|Datos|Correo|VOAE|Art140|Resumen|Home|Matricula/i.test(extraFinalUrl)) {
          for (const nestedUrl of discoverRegistroStudentLinks(extraHtml, extraFinalUrl)) {
            if (
              !/CambioClave|pgEsLogin|dipp_login|LoginEstudiantes/i.test(nestedUrl) &&
              !seenVisitedUrls.has(nestedUrl) &&
              !extraPagesSet.has(nestedUrl) &&
              extraPagesSet.size < 12
            ) {
              extraPagesSet.add(nestedUrl);
              discoveredSet.add(nestedUrl);
              extraQueue.unshift(nestedUrl);
            }
          }
        }

        if (rows.length === 0 && /historial|calificaci|record/i.test(extraFinalUrl)) {
          if (!altHistPlain && /\b[A-Z]{2,5}-?\d{3,4}\b/.test(extraPlain)) {
            altHistPlain = extraPlain;
          }
          const altHist = extractRegistroUnahDeterministic(extraPlain, existingCourses, extraHtml);
          if (altHist.rows.length > 0) {
            rows = altHist.rows;
            if (!detectedCareer && altHist.detectedCareer) {
              detectedCareer = altHist.detectedCareer;
            }
          }
        }

        mergeForma03FromHtml(extraHtml, extraFinalUrl, extraPlain);
        mergeDetectedArt140(extraHtml);
      } catch {
        // Ignore optional page failures
      }
    };

    // ASP.NET WebForms locks session state per cookie, so sequential GETs avoid lock-induced timeouts
    let extraPagesVisited = 0;
    while (extraQueue.length > 0 && extraPagesVisited < 9) {
      const nextUrl = extraQueue.shift()!;
      const hasAllCore =
        rows.length > 0 &&
        Boolean(studentName) &&
        Boolean(identityNumber) &&
        Boolean(institutionalEmail) &&
        forma03Courses.length > 0;
      if (hasAllCore) {
        break;
      }
      extraPagesVisited++;
      await processExtraRegistroPage(nextUrl);
    }

    // Only follow ASP.NET PostBack buttons if Historial, identity/email profile, or Forma 03 enrolled classes are still missing
    if (
      rows.length === 0 ||
      !studentName ||
      !institutionalEmail ||
      !identityNumber ||
      forma03Courses.length === 0
    ) {
      const triedPostBacks = new Set<string>();
      const pbQueue: Array<{ url: string; html: string }> = [...collectedHtmlSources.slice(0, 4)];
      for (let qIdx = 0; qIdx < pbQueue.length && triedPostBacks.size < 3; qIdx++) {
        const src = pbQueue[qIdx];
        const pbTargets = discoverRegistroPostBackTargets(src.html);
        for (const pb of pbTargets) {
          const key = `${pb.kind}:${pb.eventTarget}:${pb.submitName || ''}`;
          if (triedPostBacks.has(key)) continue;
          triedPostBacks.add(key);
          const pbRes = await executeAspNetPostBack(jar, src.url, src.html, pb);
          if (pbRes) {
            collectedHtmlSources.push({ url: pbRes.finalUrl, html: pbRes.html });
            mergeDetectedArt140(pbRes.html);
            const pbPlain = htmlToStructuredText(pbRes.html);
            mergeForma03FromHtml(pbRes.html, pbRes.finalUrl, pbPlain);
            const pbProfile = extractRegistroStudentProfile(pbPlain, pbRes.finalUrl, pbRes.html);
            if (pbProfile.studentName) {
              studentName = pickBestStudentName([studentName, pbProfile.studentName]);
            }
            if (pbProfile.identityNumber) {
              identityNumber = pickBestIdentityNumber([identityNumber, pbProfile.identityNumber]);
            }
            if (pbProfile.institutionalEmail) {
              institutionalEmail = pickBestInstitutionalEmail([
                institutionalEmail,
                pbProfile.institutionalEmail,
              ]);
            }
            if (!detectedCareer && pbProfile.detectedCareer) detectedCareer = pbProfile.detectedCareer;
            if (!detectedFaculty && pbProfile.detectedFaculty) detectedFaculty = pbProfile.detectedFaculty;
            if (!carnetImageUrl) {
              carnetImageUrl = await extractStudentPhotoFromHtml(
                pbRes.html,
                pbRes.finalUrl,
                jar.toHeader(),
                cleanAccount,
                jar
              );
            }
            if (/matricula/i.test(pbRes.finalUrl) && forma03Courses.length === 0 && pbQueue.length < 10) {
              pbQueue.push({ url: pbRes.finalUrl, html: pbRes.html });
            }
          }
          if (triedPostBacks.size >= 3) break;
        }
      }
    }

    // Attempt official SSO handoff to articulo140-voae.unah.edu.hn using authenticated Registro session
    try {
      const ssoVoae = await attemptArticulo140ViaRegistroJar(jar, collectedHtmlSources);
      if (ssoVoae?.status === 'synced') {
        if (ssoVoae.hours) {
          const ssoSum =
            ssoVoae.hours.cientifico +
            ssoVoae.hours.cultural +
            ssoVoae.hours.deportivo +
            ssoVoae.hours.social;
          const detSum = art140Hours
            ? art140Hours.cientifico + art140Hours.cultural + art140Hours.deportivo + art140Hours.social
            : 0;
          if (!art140Hours || ssoSum > 0) {
            art140Hours = {
              cientifico: Math.max(ssoVoae.hours.cientifico, detSum > 0 && art140Hours ? art140Hours.cientifico : 0),
              cultural: Math.max(ssoVoae.hours.cultural, detSum > 0 && art140Hours ? art140Hours.cultural : 0),
              deportivo: Math.max(ssoVoae.hours.deportivo, detSum > 0 && art140Hours ? art140Hours.deportivo : 0),
              social: Math.max(ssoVoae.hours.social, detSum > 0 && art140Hours ? art140Hours.social : 0),
            };
          }
        }
        if (ssoVoae.studentName) {
          studentName = pickBestStudentName([studentName, ssoVoae.studentName]);
        }
        if (ssoVoae.identityNumber) {
          identityNumber = pickBestIdentityNumber([identityNumber, ssoVoae.identityNumber]);
        }
        if (ssoVoae.institutionalEmail) {
          institutionalEmail = pickBestInstitutionalEmail([
            institutionalEmail,
            ssoVoae.institutionalEmail,
          ]);
        }
        if (ssoVoae.activities.length > 0) {
          voaeActivities = ssoVoae.activities;
        }
      }
    } catch {
      // Optional VOAE SSO fallback
    }

    // Run optional AI VOAE & profile fallbacks in parallel instead of sequentially
    const needsAiVoaeFallback =
      !options?.skipAiVoaeFallback &&
      (!art140Hours ||
        art140Hours.cientifico + art140Hours.cultural + art140Hours.deportivo + art140Hours.social === 0) &&
      Boolean(process.env.GEMINI_API_KEY);
    const needsAiProfileFallback =
      (!studentName || !institutionalEmail || !identityNumber) &&
      Boolean(process.env.GEMINI_API_KEY) &&
      collectedHtmlSources.length > 0;

    if (needsAiVoaeFallback || needsAiProfileFallback) {
      await Promise.all([
        (async () => {
          if (!needsAiVoaeFallback) return;
          const voaeSource = collectedHtmlSources.find((src) => {
            const p = htmlToStructuredText(src.html);
            return /voae|art[íi]culo\s*140|art\.?\s*140/i.test(`${src.url}\n${p}`) && /\d{1,3}/.test(p);
          });
          if (!voaeSource) return;
          try {
            const voaePlain = htmlToStructuredText(voaeSource.html).slice(0, 14000);
            const aiVoaeResp = await generateWithResilience({
              contents: `Extrae las horas acumuladas del Artículo 140 VOAE (cientifico, cultural, deportivo, social) desde este perfil del portal de Registro UNAH. Si un área no aparece o está en 0, devuelve 0:\n${voaePlain}`,
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  foundSection: { type: Type.BOOLEAN },
                  cientifico: { type: Type.INTEGER },
                  cultural: { type: Type.INTEGER },
                  deportivo: { type: Type.INTEGER },
                  social: { type: Type.INTEGER },
                },
                required: ['foundSection', 'cientifico', 'cultural', 'deportivo', 'social'],
              },
            });
            const aiParsed = JSON.parse((aiVoaeResp.text ?? '{}').trim()) as {
              foundSection?: boolean;
              cientifico?: number;
              cultural?: number;
              deportivo?: number;
              social?: number;
            };
            if (aiParsed.foundSection) {
              const candidateHours: Art140HoursServer = {
                cientifico: Math.min(200, Math.max(0, Math.round(Number(aiParsed.cientifico) || 0))),
                cultural: Math.min(200, Math.max(0, Math.round(Number(aiParsed.cultural) || 0))),
                deportivo: Math.min(200, Math.max(0, Math.round(Number(aiParsed.deportivo) || 0))),
                social: Math.min(200, Math.max(0, Math.round(Number(aiParsed.social) || 0))),
              };
              if (
                !art140Hours ||
                candidateHours.cientifico +
                  candidateHours.cultural +
                  candidateHours.deportivo +
                  candidateHours.social >
                  0
              ) {
                art140Hours = candidateHours;
              }
            }
          } catch {
            // Ignore optional AI VOAE fallback failure
          }
        })(),
        (async () => {
          if (!needsAiProfileFallback) return;
          try {
            const prioritizedSources = [...collectedHtmlSources].sort((a, b) => {
              const score = (u: string) =>
                /Historial|Perfil|Datos|Correo|Forma03|MainEstudiantes|MenuEstudiantes/i.test(u)
                  ? 1
                  : 0;
              return score(b.url) - score(a.url);
            });
            const snippet = prioritizedSources
              .slice(0, 5)
              .map((s) => extractHtmlWithInputsText(s.html).slice(0, 4500))
              .join('\n---\n')
              .slice(0, 18000);
            if (snippet.trim().length > 40) {
              const aiNameResp = await generateWithResilience({
                contents: `Extrae únicamente los datos del estudiante desde estas páginas oficiales de Registro UNAH: nombre completo ("studentName"), número de identidad o DNI hondureño de 13 dígitos ("identityNumber"), correo institucional personal del estudiante terminado en @unah.hn o @unah.edu.hn ("institutionalEmail", NUNCA devuelvas correos genéricos de soporte como consultas_dipp, soportematricula, calificacionesdipp o archivo), carrera ("detectedCareer") y facultad ("detectedFaculty"). Si algún dato no aparece, déjalo vacío:\n${snippet}`,
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    studentName: { type: Type.STRING },
                    identityNumber: { type: Type.STRING },
                    institutionalEmail: { type: Type.STRING },
                    detectedCareer: { type: Type.STRING },
                    detectedFaculty: { type: Type.STRING },
                  },
                },
              });
              const aiNameParsed = JSON.parse((aiNameResp.text ?? '{}').trim()) as {
                studentName?: string;
                identityNumber?: string;
                institutionalEmail?: string;
                detectedCareer?: string;
                detectedFaculty?: string;
              };
              if (aiNameParsed.studentName) {
                studentName = pickBestStudentName([studentName, aiNameParsed.studentName]);
              }
              if (aiNameParsed.identityNumber) {
                identityNumber = pickBestIdentityNumber([identityNumber, aiNameParsed.identityNumber]);
              }
              if (aiNameParsed.institutionalEmail) {
                institutionalEmail = pickBestInstitutionalEmail([
                  institutionalEmail,
                  aiNameParsed.institutionalEmail,
                ]);
              }
              if (!detectedCareer && aiNameParsed.detectedCareer) {
                detectedCareer = aiNameParsed.detectedCareer.trim().slice(0, 160);
              }
              if (!detectedFaculty && aiNameParsed.detectedFaculty) {
                detectedFaculty = aiNameParsed.detectedFaculty.trim().slice(0, 120);
              }
            }
          } catch {
            // Ignore optional AI name extraction fallback
          }
        })(),
      ]);
    }

    // Fallback: if Registro Historial page loaded (not bounced) and contains course codes in HTML, use AI structured parsing
    const aiHistCandidate = !histBouncedToLogin && /\b[A-Z]{2,5}-?\d{3,4}\b/.test(histPlain)
      ? histPlain
      : altHistPlain;
    if (rows.length === 0 && process.env.GEMINI_API_KEY && /\b[A-Z]{2,5}-?\d{3,4}\b/.test(aiHistCandidate)) {
      try {
        const aiResp = await generateWithResilience({
          contents: `Extrae todas las asignaturas cursadas (código, nombre, nota numérica, UV, año de aprobación en 4 dígitos como "2026" en "year", período académico como "II PAC" o "2" en "period", y observación como APR/RPB/EQV), el nombre completo del estudiante ("studentName"), identidad/DNI hondureño de 13 dígitos ("identityNumber"), correo institucional personal @unah.hn ("institutionalEmail", NUNCA correos de soporte DIPP/archivo) y carrera ("detectedCareer") desde este Historial Académico oficial de Registro UNAH:\n${aiHistCandidate.slice(0, 24000)}`,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              studentName: { type: Type.STRING },
              identityNumber: { type: Type.STRING },
              institutionalEmail: { type: Type.STRING },
              detectedCareer: { type: Type.STRING },
              courses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    code: { type: Type.STRING },
                    name: { type: Type.STRING },
                    grade: { type: Type.INTEGER },
                    uv: { type: Type.INTEGER },
                    year: { type: Type.STRING },
                    period: { type: Type.STRING },
                    observation: { type: Type.STRING },
                  },
                  required: ['code', 'name', 'grade', 'observation'],
                },
              },
            },
            required: ['courses'],
          },
        });
        const aiParsed = JSON.parse((aiResp.text ?? '{}').trim()) as {
          studentName?: string;
          identityNumber?: string;
          institutionalEmail?: string;
          detectedCareer?: string;
          courses?: Array<{
            code?: string;
            name?: string;
            grade?: number;
            uv?: number;
            year?: string;
            period?: string;
            observation?: string;
          }>;
        };
        if (aiParsed.studentName) {
          studentName = pickBestStudentName([studentName, aiParsed.studentName]);
        }
        if (aiParsed.identityNumber) {
          identityNumber = pickBestIdentityNumber([identityNumber, aiParsed.identityNumber]);
        }
        if (aiParsed.institutionalEmail) {
          institutionalEmail = pickBestInstitutionalEmail([
            institutionalEmail,
            aiParsed.institutionalEmail,
          ]);
        }
        if (!detectedCareer && aiParsed.detectedCareer) {
          detectedCareer = aiParsed.detectedCareer.trim().slice(0, 160);
        }
        if (Array.isArray(aiParsed.courses)) {
          rows = aiParsed.courses
            .filter((c) => c.code && c.name)
            .map((c) => {
              const norm = normalizeCourseCode(String(c.code));
              const matched = existingByNorm.get(norm);
              const name = (matched ? matched.name : String(c.name)).trim().slice(0, 160);
              return {
                code: matched ? matched.code : formatStandardUnahCode(String(c.code)),
                name,
                grade: typeof c.grade === 'number' ? Math.min(100, Math.max(0, Math.round(c.grade))) : null,
                uv: Math.min(12, Math.max(1, Math.round(Number(c.uv) || 4))),
                period: formatCoursePeriodWithYear(String(c.period ?? ''), c.year),
                observation: String(c.observation || 'APR').trim().toUpperCase().slice(0, 24),
                matchedExistingCode: matched ? matched.code : '',
                courseType: inferCourseTypeServer(name),
              };
            });
        }
      } catch {
        // Keep deterministic rows if AI fallback fails
      }
    }

    const approvedCourses: UnahSyncCourse[] = rows
      .filter(
        (r) =>
          r.grade !== null &&
          r.observation !== 'RPB' &&
          r.observation !== 'ABD' &&
          r.observation !== 'NSP' &&
          (r.observation === 'APR' || r.observation === 'EQV' || r.observation === 'SUF' || r.grade >= 65)
      )
      .map((r) => ({
        code: r.code,
        name: r.name,
        grade: r.grade ?? 65,
        uv: r.uv,
        period: r.period,
        observation: r.observation,
        courseType: r.courseType,
        difficulty: 'media',
        difficultyScore: 5,
        difficultyReason: 'Sincronizada oficialmente desde Registro UNAH.',
        matchedExistingCode: r.matchedExistingCode,
      }));

    const failedAttempts: HistoricalCourseAttemptServer[] = rows
      .filter((r) => {
        const obs = (r.observation || '').trim().toUpperCase();
        return (
          r.uv > 0 &&
          (obs === 'RPB' ||
            obs === 'REP' ||
            obs === 'ABD' ||
            obs === 'NSP' ||
            (r.grade !== null && r.grade < 65 && obs !== 'EQV' && obs !== 'SUF'))
        );
      })
      .map((r) => {
        const rawObs = (r.observation || '').trim().toUpperCase();
        const observation: 'RPB' | 'ABD' | 'NSP' | 'REP' =
          rawObs === 'ABD'
            ? 'ABD'
            : rawObs === 'NSP'
              ? 'NSP'
              : rawObs === 'REP'
                ? 'REP'
                : 'RPB';
        return {
          code: r.code,
          name: r.name,
          uv: Math.min(12, Math.max(1, Math.round(Number(r.uv) || 4))),
          grade: Math.min(64, Math.max(0, Math.round(Number(r.grade ?? 0)))),
          period: r.period || 'Historial UNAH',
          observation,
        };
      });

    // Automatic official Registro -> Campus Virtual Moodle SSO handoff via Forma 03 links (CampusVirtualCurso.ashx)
    let campusHandoffOutcome: PortalSyncOutcome | null = null;
    if (campusHandoffUrls.size > 0) {
      for (const handoffUrl of Array.from(campusHandoffUrls).slice(0, 2)) {
        try {
          const { response: handoffResp, finalUrl: handoffFinalUrl } = await fetchWithCookies(
            jar,
            handoffUrl,
            { method: 'GET', timeoutMs: 7500 },
            8
          );
          if (handoffResp.ok) {
            const handoffHtml = await handoffResp.text();
            const parsedHandoffUrl = new URL(handoffFinalUrl);
            if (
              /campusvirtual/i.test(parsedHandoffUrl.hostname) &&
              !/\/login\/index\.php/i.test(parsedHandoffUrl.pathname)
            ) {
              const candidate = await scrapeAuthenticatedMoodleHost(
                jar,
                parsedHandoffUrl.hostname,
                handoffHtml,
                handoffFinalUrl,
                existingCourses
              );
              if (candidate.status === 'synced' && candidate.courses.length > 0) {
                campusHandoffOutcome = candidate;
                break;
              }
              if (!campusHandoffOutcome) {
                campusHandoffOutcome = candidate;
              }
            }
          }
        } catch {
          // Try next Forma 03 Campus Virtual SSO handoff link if this one timed out
        }
      }
    }

    return {
      portal: 'registro',
      status: 'synced',
      message:
        approvedCourses.length > 0
          ? `Registro UNAH sincronizado: ${approvedCourses.length} aprobadas y ${forma03Courses.length} en curso (Forma 03).`
          : forma03Courses.length > 0
            ? `Forma 03 sincronizada: ${forma03Courses.length} clases matriculadas en curso.`
            : 'Sesión en Registro UNAH verificada y vinculada.',
      courses: approvedCourses,
      enrolledCourses: forma03Courses,
      failedAttempts,
      campusHandoffOutcome,
      art140Hours,
      voaeActivities,
      detectedCareer,
      detectedFaculty,
      studentName,
      identityNumber,
      institutionalEmail,
      studentAccountNumber: cleanAccount,
      carnetImageUrl,
    };
  } catch {
    return {
      portal: 'registro',
      status: 'unreachable',
      message:
        'No se pudo conectar directamente con Registro UNAH en este momento (sistema lento o restringido).',
      courses: [],
    };
  }
}

async function scrapeAuthenticatedMoodleHost(
  jar: SimpleCookieJar,
  activeHost: string,
  initialHtml: string,
  initialUrl: string,
  existingCourses: Array<{ code: string; name: string }>
): Promise<PortalSyncOutcome> {
  const existingByNorm = new Map<string, { code: string; name: string }>();
  for (const c of existingCourses) {
    existingByNorm.set(normalizeCourseCode(c.code), c);
  }

  const activeOverviewUrl = `https://${activeHost}/grade/report/overview/index.php`;
  const [gradesRes, myRes, myCoursesRes] = await Promise.all([
    fetchWithCookies(jar, activeOverviewUrl, { method: 'GET', timeoutMs: 6500 }).catch(() => null),
    fetchWithCookies(jar, `https://${activeHost}/my/`, { method: 'GET', timeoutMs: 5500 }).catch(() => null),
    fetchWithCookies(jar, `https://${activeHost}/my/courses.php`, { method: 'GET', timeoutMs: 5500 }).catch(() => null),
  ]);

  const gradesFinalUrl = gradesRes?.finalUrl || '';
  const gradesHtml = gradesRes?.response.ok ? await gradesRes.response.text() : '';
  const myHtml = myRes?.response.ok ? await myRes.response.text() : '';
  const myCoursesHtml = myCoursesRes?.response.ok ? await myCoursesRes.response.text() : '';
  const hasAuthenticatedMoodlePage =
    Boolean(gradesHtml && !/\/login\/index\.php/i.test(gradesFinalUrl) && !/name=["']logintoken["']/i.test(gradesHtml)) ||
    Boolean(myHtml && !/\/login\/index\.php/i.test(myRes?.finalUrl || '') && !/name=["']logintoken["']/i.test(myHtml)) ||
    Boolean(myCoursesHtml && !/\/login\/index\.php/i.test(myCoursesRes?.finalUrl || '')) ||
    (/course\/view\.php/i.test(initialUrl) && /"sesskey"/i.test(initialHtml));

  if (
    !hasAuthenticatedMoodlePage ||
    /\/login\/index\.php/i.test(gradesFinalUrl) ||
    /name=["']logintoken["']/i.test(gradesHtml)
  ) {
    return {
      portal: 'campus',
      status: 'portal_challenge',
      message:
        'Campus Virtual solicitó autenticación SSO/interactiva adicional. Vinculación guardada; también puedes actualizar puntajes en curso vía QR o copia de Campus Virtual.',
      courses: [],
    };
  }

  const combinedHtml = `${initialHtml}\n${gradesHtml}\n${myHtml}\n${myCoursesHtml}`;
  const courseMap = new Map<string, UnahSyncCourse>();

  // 1. Parse Overview report links & scores (handles titles with or without explicit course code)
  const overviewPlain = htmlToStructuredText(gradesHtml);
  const rowRe = /([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+([^\n\t]{3,110}?)\s+(\d{1,3}(?:[.,]\d+)?)\s*(?:%|\n|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(overviewPlain)) !== null) {
    const rawCode = m[1];
    const norm = normalizeCourseCode(rawCode);
    if (courseMap.has(norm)) continue;

    const matched = existingByNorm.get(norm);
    const code = matched ? matched.code : formatStandardUnahCode(rawCode);
    const name = (matched ? matched.name : m[2]).replace(/\s+/g, ' ').trim().slice(0, 160);
    const numeric = Math.min(100, Math.max(0, Math.round(Number(m[3].replace(',', '.')) || 0)));

    courseMap.set(norm, {
      code,
      name,
      grade: numeric,
      uv: 4,
      period: 'Período Actual (Campus Virtual)',
      observation: 'CAMPUS',
      courseType: inferCourseTypeServer(name),
      difficulty: 'media',
      difficultyScore: 5,
      difficultyReason: 'Puntaje sincronizado automáticamente desde Campus Virtual UNAH.',
      matchedExistingCode: matched ? matched.code : '',
      campusSummary:
        numeric > 0
          ? `Puntos acumulados en Campus Virtual: ${numeric}/100 pts`
          : 'Matriculada en Campus Virtual (sin puntaje publicado aún)',
    });
  }

  // 2. Discover enrolled Moodle courses via AJAX (inprogress, falling back to all) & HTML links
  const sesskeyMatch =
    combinedHtml.match(/"sesskey"\s*:\s*"([A-Za-z0-9]+)"/) ||
    combinedHtml.match(/sesskey=([A-Za-z0-9]+)/);
  const moodleLinks: Array<{ courseId: string; text: string; shortname?: string; instructorName?: string }> = [];

  if (sesskeyMatch?.[1]) {
    for (const classification of ['inprogress', 'all'] as const) {
      if (moodleLinks.length > 0) break;
      try {
        const ajaxUrl = `https://${activeHost}/lib/ajax/service.php?sesskey=${encodeURIComponent(sesskeyMatch[1])}&info=core_course_get_enrolled_courses_by_timeline_classification`;
        const { response: ajaxResp } = await fetchWithCookies(jar, ajaxUrl, {
          method: 'POST',
          timeoutMs: 4500,
          headers: {
            'Content-Type': 'application/json',
            Origin: `https://${activeHost}`,
            Referer: `https://${activeHost}/my/`,
          },
          body: JSON.stringify([
            {
              index: 0,
              methodname: 'core_course_get_enrolled_courses_by_timeline_classification',
              args: {
                offset: 0,
                limit: 24,
                classification,
                sort: 'fullname',
                customfieldname: '',
                customfieldvalue: '',
              },
            },
          ]),
        });
        if (ajaxResp.ok) {
          const ajaxJson = (await ajaxResp.json().catch(() => [])) as Array<{
            error?: boolean;
            data?: {
              courses?: Array<{
                id?: number;
                fullname?: string;
                shortname?: string;
                contacts?: Array<{ fullname?: string }>;
              }>;
            };
          }>;
          const ajaxCourses = ajaxJson?.[0]?.data?.courses;
          if (Array.isArray(ajaxCourses)) {
            for (const mc of ajaxCourses) {
              if (!mc.id) continue;
              const label = `${mc.shortname || ''} ${mc.fullname || ''}`.replace(/\s+/g, ' ').trim();
              const ajaxInstructor = Array.isArray(mc.contacts)
                ? mc.contacts
                    .map((ct) => sanitizeExtractedInstructorName(ct.fullname || ''))
                    .filter(Boolean)
                    .slice(0, 2)
                    .join(' / ')
                : '';
              if (label.length >= 3 && !moodleLinks.some((x) => x.courseId === String(mc.id))) {
                moodleLinks.push({
                  courseId: String(mc.id),
                  text: label,
                  shortname: mc.shortname,
                  ...(ajaxInstructor ? { instructorName: ajaxInstructor } : {}),
                });
              }
            }
          }
        }
      } catch {
        // Continue with HTML link scraping below
      }
    }
  }

  const linkRe =
    /<a\b[^>]*href=["']([^"']*(?:course\/view\.php|grade\/report\/user\/index\.php)\?id=(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkRe.exec(combinedHtml)) !== null) {
    const cid = lm[2];
    const text = decodeBasicHtmlEntities(lm[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    if (text.length >= 4 && !moodleLinks.some((x) => x.courseId === cid)) {
      moodleLinks.push({ courseId: cid, text });
    }
  }

  // Fetch individual Moodle gradebooks AND participants pages in parallel for speed & accuracy
  await Promise.all(
    moodleLinks.slice(0, 12).map(async (link) => {
      const codeMatch = link.text.match(/([A-Z]{2,6}-?\d{2,4}[A-Z]?)/i);
      if (!codeMatch?.[1]) return;
      const norm = normalizeCourseCode(codeMatch[1]);
      const matched = existingByNorm.get(norm);
      const existingEntry = courseMap.get(norm);
      const parsedShort = parseUnahCourseShortnamePeriod(link.shortname || link.text);
      let detailGrade = existingEntry?.grade ?? 0;
      let detailSummary = existingEntry?.campusSummary ?? '';
      let instructorName = link.instructorName || existingEntry?.instructorName || '';

      const reportUrl = `https://${activeHost}/grade/report/user/index.php?id=${link.courseId}`;
      const participantsUrl = `https://${activeHost}/user/index.php?id=${link.courseId}&perpage=100`;

      const [reportRes, participantsRes] = await Promise.all([
        fetchWithCookies(jar, reportUrl, { method: 'GET', timeoutMs: 5500 }).catch(() => null),
        !instructorName
          ? fetchWithCookies(jar, participantsUrl, { method: 'GET', timeoutMs: 4500 }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (reportRes?.response.ok) {
        const uHtml = await reportRes.response.text();
        const extracted = extractCampusCourseDetails(uHtml);
        if (extracted.grade > 0) detailGrade = extracted.grade;
        if (extracted.campusSummary) detailSummary = extracted.campusSummary;
        if (!instructorName && extracted.instructorName) {
          instructorName = extracted.instructorName;
        }
      }

      if (!instructorName && participantsRes?.response.ok) {
        const pHtml = await participantsRes.response.text();
        instructorName = extractInstructorFromMoodleParticipantsHtml(pHtml);
      }

      if (!instructorName) {
        try {
          const courseViewUrl = `https://${activeHost}/course/view.php?id=${link.courseId}`;
          const { response: cResp } = await fetchWithCookies(jar, courseViewUrl, {
            method: 'GET',
            timeoutMs: 4000,
          });
          if (cResp.ok) {
            const cHtml = await cResp.text();
            instructorName = extractInstructorFromMoodleCourseHtml(cHtml);
          }
        } catch {
          // Optional fallback
        }
      }

      const cleanTitle = (link.text.replace(link.shortname || codeMatch[1], '').replace(/^\s*\d{3,4}-/, '').replace(/-VIRTUAL\s*$/i, '') || codeMatch[1]).replace(/^[\s-:]+/, '').trim();
      const finalName = (matched ? matched.name : cleanTitle || codeMatch[1]).slice(0, 160);
      courseMap.set(norm, {
        code: matched ? matched.code : formatStandardUnahCode(codeMatch[1]),
        name: finalName,
        grade: detailGrade,
        uv: existingEntry?.uv ?? 4,
        period: parsedShort?.period || existingEntry?.period || 'Período Actual (Campus Virtual)',
        observation: detailGrade > 0 ? 'CAMPUS' : 'CAMPUS_ENROLLED',
        courseType: inferCourseTypeServer(finalName),
        difficulty: 'media',
        difficultyScore: 5,
        difficultyReason: 'Sincronizada desde Campus Virtual UNAH.',
        matchedExistingCode: matched ? matched.code : '',
        campusSummary:
          detailSummary ||
          (detailGrade > 0
            ? `Puntos acumulados Campus: ${detailGrade}/100 pts`
            : 'Matriculada en Campus Virtual (sin puntaje publicado aún)'),
        ...(instructorName ? { instructorName } : {}),
      });
    })
  );

  const courses = Array.from(courseMap.values());
  let carnetImageUrl =
    (await extractStudentPhotoFromHtml(gradesHtml, gradesFinalUrl || activeOverviewUrl, jar.toHeader(), '', jar)) ||
    (myHtml ? await extractStudentPhotoFromHtml(myHtml, `https://${activeHost}/my/`, jar.toHeader(), '', jar) : undefined) ||
    (initialHtml ? await extractStudentPhotoFromHtml(initialHtml, initialUrl, jar.toHeader(), '', jar) : undefined);

  let studentName = pickBestStudentName([
    extractStudentNameFromHtml(gradesHtml),
    extractStudentNameFromHtml(myHtml),
  ]);
  let identityNumber = pickBestIdentityNumber([
    extractIdentityNumberFromHtml(gradesHtml),
    extractIdentityNumberFromHtml(myHtml),
    extractIdentityNumberFromHtml(initialHtml),
  ]);
  let institutionalEmail = pickBestInstitutionalEmail([
    extractInstitutionalEmailFromHtml(gradesHtml),
    extractInstitutionalEmailFromHtml(myHtml),
    extractInstitutionalEmailFromHtml(initialHtml),
  ]);
  let studentAccountNumber = '';
  let detectedCareer = '';

  try {
    const profileUrl = `https://${activeHost}/user/profile.php`;
    const { response: profResp, finalUrl: profFinalUrl } = await fetchWithCookies(jar, profileUrl, {
      method: 'GET',
      timeoutMs: 3500,
    });
    if (profResp.ok) {
      const profHtml = await profResp.text();
      if (!carnetImageUrl) {
        carnetImageUrl = await extractStudentPhotoFromHtml(
          profHtml,
          profFinalUrl || profileUrl,
          jar.toHeader(),
          '',
          jar
        );
      }
      const profPlain = htmlToStructuredText(profHtml);
      const extracted = extractRegistroStudentProfile(profPlain, profFinalUrl || profileUrl, profHtml);
      studentAccountNumber = extracted.studentAccountNumber || '';
      detectedCareer = extracted.detectedCareer || '';
      identityNumber = pickBestIdentityNumber([identityNumber, extracted.identityNumber]);
      institutionalEmail = pickBestInstitutionalEmail([
        institutionalEmail,
        extracted.institutionalEmail,
      ]);
      const headingCandidates = Array.from(
        profHtml.matchAll(/<h[12][^>]*>([\s\S]{4,120}?)<\/h[12]>/gi)
      ).map((hm) => hm[1]);
      studentName = pickBestStudentName([
        studentName,
        extracted.studentName,
        ...headingCandidates,
      ]);
    }
  } catch {
    // Skip optional Moodle profile fetch
  }

  return {
    portal: 'campus',
    status: 'synced',
    message:
      courses.length > 0
        ? `Campus Virtual (${activeHost}) sincronizado: ${courses.length} clases en curso detectadas.`
        : `Sesión verificada en Campus Virtual (${activeHost}) sin cursos activos visibles aún.`,
    courses,
    studentName,
    identityNumber,
    institutionalEmail,
    studentAccountNumber,
    detectedCareer,
    carnetImageUrl,
  };
}

async function attemptCampusVirtualOnHost(
  baseHost: string,
  unahUser: string,
  unahPassword: string,
  existingCourses: Array<{ code: string; name: string }>
): Promise<PortalSyncOutcome> {
  const loginUrl = `https://${baseHost}/login/index.php`;
  const overviewUrl = `https://${baseHost}/grade/report/overview/index.php`;
  const jar = new SimpleCookieJar();

  const existingByNorm = new Map<string, { code: string; name: string }>();
  for (const c of existingCourses) {
    existingByNorm.set(normalizeCourseCode(c.code), c);
  }

  try {
    const { response: getResp, finalUrl: getFinalUrl } = await fetchWithCookies(jar, loginUrl, {
      method: 'GET',
      timeoutMs: 5000,
    });
    if (!getResp.ok) {
      return {
        portal: 'campus',
        status: 'unreachable',
        message: `Campus Virtual UNAH (${baseHost}) respondió con estado HTTP ${getResp.status}.`,
        courses: [],
      };
    }

    const loginHtml = await getResp.text();
    const hasUsernameField = /<input\b[^>]*name=["']username["']/i.test(loginHtml);
    const hasPasswordField = /<input\b[^>]*name=["']password["']/i.test(loginHtml);
    const hasSsoLogin = /auth\/oauth2\/login\.php|microsoftonline|saml|oauth2/i.test(loginHtml);

    if (hasSsoLogin && (!hasUsernameField || !hasPasswordField)) {
      return {
        portal: 'campus',
        status: 'portal_challenge',
        message:
          'Campus Virtual UNAH utiliza inicio de sesión institucional SSO (Microsoft 365). Tus clases matriculadas se vinculan vía Registro (Forma 03) o Código QR, o puedes importar tu reporte.',
        courses: [],
      };
    }

    if (!hasUsernameField && !hasPasswordField && !/name=["']logintoken["']/i.test(loginHtml)) {
      return {
        portal: 'campus',
        status: 'unreachable',
        message: `Campus Virtual (${baseHost}) no mostró formulario de acceso directo.`,
        courses: [],
      };
    }

    // Resolve the actual Moodle login <form action="..."> and carry any hidden inputs + logintoken
    let postTargetUrl = getFinalUrl || loginUrl;
    const moodleFormMatch = loginHtml.match(/<form\b[^>]*>[\s\S]*?<\/form>/gi)?.find((f) =>
      /name=["'](?:username|password|logintoken)["']/i.test(f)
    );
    const formActionAttr = (moodleFormMatch || loginHtml).match(/<form\b[^>]*\baction=["']([^"']+)["']/i)?.[1];
    if (formActionAttr) {
      try {
        const candidatePost = new URL(decodeBasicHtmlEntities(formActionAttr), getFinalUrl || loginUrl);
        if (isAllowedUnahHost(candidatePost.hostname)) {
          postTargetUrl = candidatePost.toString();
        }
      } catch {
        // Keep loginUrl fallback
      }
    }

    const form = new URLSearchParams();
    if (moodleFormMatch) {
      const hiddenRe = /<input\b[^>]*\btype=["']hidden["'][^>]*>/gi;
      let hm: RegExpExecArray | null;
      while ((hm = hiddenRe.exec(moodleFormMatch)) !== null) {
        const name = decodeBasicHtmlEntities(hm[0].match(/\bname=["']([^"']+)["']/i)?.[1] ?? '');
        const value = decodeBasicHtmlEntities(hm[0].match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '');
        if (name && name !== 'username' && name !== 'password') {
          form.set(name, value);
        }
      }
    }

    const tokenMatch =
      loginHtml.match(/name=["']logintoken["'][^>]*value=["']([^"']+)["']/i) ||
      loginHtml.match(/value=["']([^"']+)["'][^>]*name=["']logintoken["']/i);
    if (tokenMatch?.[1]) {
      form.set('logintoken', decodeBasicHtmlEntities(tokenMatch[1]));
    }
    form.set('username', unahUser);
    form.set('password', unahPassword);

    const { response: postResp, finalUrl: postFinalUrl } = await fetchWithCookies(jar, postTargetUrl, {
      method: 'POST',
      timeoutMs: 6000,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: `https://${new URL(postTargetUrl).hostname}`,
        Referer: getFinalUrl || loginUrl,
      },
      body: form.toString(),
    });
    const postHtml = await postResp.text();
    const postPlain = htmlToStructuredText(postHtml);

    if (
      /invalid login|datos err[oó]neos|acceso inv[aá]lido|nombre de usuario o contrase[nñ]a|usuario o contrase[nñ]a incorrect/i.test(
        postPlain
      ) ||
      /invalid login|datos erróneos|acceso inválido/i.test(postHtml) ||
      /loginredirect=1/i.test(postFinalUrl)
    ) {
      if (hasSsoLogin) {
        return {
          portal: 'campus',
          status: 'portal_challenge',
          message:
            'Campus Virtual UNAH autentica a los estudiantes mediante inicio de sesión institucional Microsoft 365 SSO (@unah.hn), no con el formulario local. Tus clases matriculadas se vinculan automáticamente vía Registro (Forma 03) o Código QR, o importando tu reporte.',
          courses: [],
        };
      }
      return {
        portal: 'campus',
        status: 'invalid_credentials',
        message: 'Campus Virtual rechazó el usuario/número de cuenta o contraseña.',
        courses: [],
      };
    }

    let activeHost = baseHost;
    try {
      const resolvedPostHost = new URL(postFinalUrl).hostname;
      if (isAllowedUnahHost(resolvedPostHost)) {
        activeHost = resolvedPostHost;
      }
    } catch {
      // Keep baseHost
    }

    return await scrapeAuthenticatedMoodleHost(
      jar,
      activeHost,
      postHtml,
      postFinalUrl || loginUrl,
      existingCourses
    );
  } catch {
    return {
      portal: 'campus',
      status: 'unreachable',
      message: `No se pudo conectar directamente con Campus Virtual (${baseHost}) en este momento.`,
      courses: [],
    };
  }
}

async function attemptCampusVirtualSync(
  unahUser: string,
  unahPassword: string,
  existingCourses: Array<{ code: string; name: string }>
): Promise<PortalSyncOutcome> {
  const hosts = [
    'campusvirtualtrimestral.unah.edu.hn',
    'campusvirtualsemestral.unah.edu.hn',
    'campusvirtual.unah.edu.hn',
  ];

  // Probe all Campus Virtual hosts in parallel and resolve immediately if any returns synced courses
  const outcomePriority = (o: PortalSyncOutcome) =>
    o.status === 'synced' && o.courses.length > 0
      ? 5
      : o.status === 'synced'
        ? 4
        : o.status === 'portal_challenge'
          ? 3
          : o.status === 'invalid_credentials'
            ? 2
            : 1;

  const fallback: PortalSyncOutcome = {
    portal: 'campus',
    status: 'unreachable',
    message: 'No se pudo conectar directamente con Campus Virtual UNAH en este momento.',
    courses: [],
  };

  return await new Promise<PortalSyncOutcome>((resolve) => {
    let settled = false;
    let remaining = hosts.length;
    let bestOutcome: PortalSyncOutcome | null = null;

    const finish = (outcome: PortalSyncOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    // Guard cap so a hung Moodle host never stalls the entire login flow
    const hardCap = setTimeout(() => {
      finish(bestOutcome ?? fallback);
    }, 10500);

    for (const host of hosts) {
      attemptCampusVirtualOnHost(host, unahUser, unahPassword, existingCourses)
        .then((outcome) => {
          if (settled) return;
          if (outcome.status === 'synced' && outcome.courses.length > 0) {
            clearTimeout(hardCap);
            finish(outcome);
            return;
          }
          if (!bestOutcome || outcomePriority(outcome) > outcomePriority(bestOutcome)) {
            bestOutcome = outcome;
          }
        })
        .catch(() => {
          // Ignore individual host failure
        })
        .finally(() => {
          remaining--;
          if (remaining <= 0 && !settled) {
            clearTimeout(hardCap);
            finish(bestOutcome ?? fallback);
          }
        });
    }
  });
}

function sanitizeAnalyzedCourse(raw: Record<string, unknown>, idx: number): AnalyzedCourse | null {
  const code = String(raw.code ?? '').trim().toUpperCase().slice(0, 24);
  const name = String(raw.name ?? '').trim().slice(0, 160);
  if (code.length < 2 || name.length < 2) {
    return null;
  }

  const rawUv = Math.round(Number(raw.uv) || 4);
  const uv = Math.min(12, Math.max(1, rawUv));
  const courseType = inferCourseTypeServer(name, raw.courseType);

  const rawDiff = String(raw.difficulty ?? 'media').toLowerCase().trim();
  let difficulty: 'facil' | 'media' | 'dificil' = 'media';
  if (rawDiff === 'facil' || rawDiff === 'fácil') difficulty = 'facil';
  else if (rawDiff === 'dificil' || rawDiff === 'difícil') difficulty = 'dificil';

  const rawScore = Math.round(
    Number(raw.difficultyScore) || (difficulty === 'facil' ? 3 : difficulty === 'dificil' ? 8 : 5)
  );
  const difficultyScore = Math.min(10, Math.max(1, rawScore));

  const difficultyReason = String(raw.difficultyReason ?? '')
    .trim()
    .slice(0, 280);

  const rawPrereqs = Array.isArray(raw.prerequisites) ? raw.prerequisites : [];
  const prerequisites = Array.from(
    new Set(
      rawPrereqs
        .map((p) => String(p ?? '').trim().toUpperCase().slice(0, 24))
        .filter((p) => p.length >= 2 && p !== 'NINGUNO' && p !== 'N/A' && p !== 'NONE' && p !== '-')
    )
  ).slice(0, 10);

  const rawBlock = Math.round(Number(raw.blockOrder) || Math.floor(idx / 5) + 1);
  const blockOrder = Math.min(20, Math.max(0, rawBlock));

  return {
    code,
    name,
    uv,
    courseType,
    difficulty,
    difficultyScore,
    difficultyReason:
      difficultyReason ||
      (difficulty === 'facil'
        ? 'Asignatura general o introductoria con carga teórica accesible.'
        : difficulty === 'dificil'
          ? 'Asignatura troncal con alta exigencia analítica, cálculo o laboratorio.'
          : 'Asignatura disciplinar de complejidad intermedia.'),
    prerequisites,
    blockOrder,
  };
}

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Vary', 'Authorization, Cookie');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use('/api', (req, res, next) => {
    if (
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE'
    ) {
      const hasAuthHeader = Boolean(String(req.headers.authorization || '').trim());
      const hasSessionCookie = Boolean(parseCookieHeaderValue(req, INST_SESSION_COOKIE));
      const originHeader = String(req.headers.origin || '').trim();
      if (!hasAuthHeader && hasSessionCookie && originHeader) {
        const expectedHost = String(
          req.headers['x-forwarded-host'] || req.headers.host || ''
        )
          .split(',')[0]
          .trim()
          .toLowerCase();
        try {
          const parsedOriginHost = new URL(originHeader).host.toLowerCase();
          if (expectedHost && parsedOriginHost !== expectedHost) {
            return res.status(403).json({ error: 'Origen de solicitud no autorizado.' });
          }
        } catch {
          return res.status(403).json({ error: 'Encabezado Origin inválido.' });
        }
      }
    }
    return next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  async function probeUnahPortal(url: string, label: string) {
    const start = Date.now();
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)' },
      });
      const latencyMs = Date.now() - start;
      const isOnline = response.status > 0 && response.status < 500;
      return {
        label,
        url,
        online: isOnline,
        statusCode: response.status,
        latencyMs,
        message: isOnline
          ? `En línea (${latencyMs} ms)`
          : `Sin servicio temporal (HTTP ${response.status})`,
      };
    } catch (error) {
      const latencyMs = Date.now() - start;
      const errMsg = error instanceof Error ? error.message : String(error);
      const isTimeout = errMsg.toLowerCase().includes('timeout') || errMsg.toLowerCase().includes('abort');
      return {
        label,
        url,
        online: false,
        statusCode: 0,
        latencyMs,
        message: isTimeout
          ? 'Tiempo de espera agotado (sistema lento o caído)'
          : 'No se pudo conectar con el servidor de la UNAH',
      };
    }
  }

  app.get('/api/unah/status', async (_req, res) => {
    const [registro, campus] = await Promise.all([
      probeUnahPortal(
        'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/HistorialEstudiante.aspx',
        'Sistema de Registro UNAH'
      ),
      probeUnahPortal(
        'https://campusvirtualtrimestral.unah.edu.hn/grade/report/overview/index.php',
        'Campus Virtual UNAH'
      ),
    ]);

    res.json({
      checkedAt: new Date().toISOString(),
      registro,
      campus,
      anyOnline: registro.online || campus.online,
    });
  });

  // ---------- Permanent UNAH Account Link & Automatic Sync ----------

  interface QrInspectionResult {
    ok: boolean;
    error?: string;
    httpStatus?: number;
    requiresAccountSwitch?: boolean;
    requiresLogin: boolean;
    unreachable: boolean;
    authenticatedViaRegistro: boolean;
    url: string;
    studentName: string;
    identityNumber: string;
    institutionalEmail: string;
    studentAccountNumber: string;
    detectedCareer: string;
    detectedFaculty: string;
    carnetImageUrl: string;
    courses: UnahSyncCourse[];
    art140Hours?: Art140HoursServer;
    voaeActivities?: VoaeActivitySummary[];
    message: string;
  }

  function normalizeQrTarget(rawInput: string): string {
    let text = String(rawInput ?? '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim();
    if (!text) return '';

    if (
      (text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'")) ||
      (text.startsWith('<') && text.endsWith('>'))
    ) {
      text = text.slice(1, -1).trim();
    }

    // Extract embedded http(s) UNAH URL if wrapped inside redirect params or custom schemes
    try {
      const maybeDecoded = text.includes('%3A%2F%2F') || text.includes('%3a%2f%2f')
        ? decodeURIComponent(text)
        : text;
      const unahEmbedded = maybeDecoded.match(
        /https?:\/\/(?:[a-z0-9-]+\.)*unah\.(?:edu\.)?hn[^\s"'<>#]*/i
      );
      if (unahEmbedded) {
        return unahEmbedded[0].replace(/^https?:\/\//i, (m) => m.toLowerCase());
      }
    } catch {
      // Ignore malformed percent-encoding
    }

    // Convert Android intent:// links into standard https:// or http:// URLs
    const intentMatch = text.match(/^intent:\/\/([^\s#]+)(?:#Intent;([^]*))?/i);
    if (intentMatch) {
      const targetPath = intentMatch[1];
      const extras = intentMatch[2] || '';
      const schemeMatch = extras.match(/\bscheme=(https?)\b/i);
      const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : 'https';
      return `${scheme}://${targetPath}`;
    }

    // Repair missing colon or corrupted h/t/p prefixes (e.g. ttps://, htps://, httpss://, https//)
    const missingColonMatch = text.match(/^(https?)\/\/(.+)$/i);
    if (missingColonMatch) {
      return `${missingColonMatch[1].toLowerCase()}://${missingColonMatch[2]}`;
    }
    const typoHttpsMatch = text.match(/^(?:ttps|tps|htps|httpss|hhttps):\/\/(.+)$/i);
    if (typoHttpsMatch) {
      return `https://${typoHttpsMatch[1]}`;
    }
    const typoHttpMatch = text.match(/^(?:ttp|htp|hhttp):\/\/(.+)$/i);
    if (typoHttpMatch) {
      return `http://${typoHttpMatch[1]}`;
    }

    // Extract wrapped http(s) URL inside prefixes like "URL:https://..." or "qr://https://..."
    const wrappedHttpMatch = text.match(/\bhttps?:\/\/[^\s"'<>]+/i);
    if (wrappedHttpMatch && !/^https?:\/\//i.test(text)) {
      return wrappedHttpMatch[0].replace(/^https?:\/\//i, (m) => m.toLowerCase());
    }

    // Add https:// if a bare UNAH hostname/path was decoded or pasted
    if (/^(?:[a-z0-9-]+\.)*unah\.(?:edu\.)?hn(?:[/?#:].*)?$/i.test(text)) {
      return `https://${text}`;
    }

    return text;
  }

  async function inspectQrTargetWithCreds(params: {
    qrUrl: string;
    qrImageBase64?: string;
    qrImageMimeType?: string;
    existingCourses?: Array<{ code: string; name: string }>;
    storedCreds?: {
      accountNumber?: string;
      unahPassword?: string;
      registroPassword?: string;
    } | null;
    authUser?: VerifiedInternalUser | null;
  }): Promise<QrInspectionResult> {
    const raw = normalizeQrTarget(String(params.qrUrl ?? ''));
    const rawImageBase64 = String(params.qrImageBase64 ?? '').trim();
    const rawImageMime = String(params.qrImageMimeType ?? '').trim().toLowerCase();
    const validImageMime = /^image\/(png|jpeg|jpg|webp|gif)$/.test(rawImageMime)
      ? rawImageMime
      : 'image/jpeg';
    const hasUploadedQrImage =
      rawImageBase64.length > 200 && rawImageBase64.length < 4_500_000;
    const existingCourses = params.existingCourses ?? [];
    const storedCreds = params.storedCreds ?? null;
    const authUser = params.authUser ?? null;

    const extractStudentFromQrImage = async (): Promise<{
      studentName: string;
      identityNumber: string;
      institutionalEmail: string;
      studentAccountNumber: string;
      detectedCareer: string;
      detectedFaculty: string;
      courses: UnahSyncCourse[];
    } | null> => {
      if (!hasUploadedQrImage || !process.env.GEMINI_API_KEY) return null;
      try {
        const aiImgResp = await generateWithResilience({
          contents: {
            parts: [
              { inlineData: { mimeType: validImageMime, data: rawImageBase64 } },
              {
                text: 'Esta imagen corresponde a un Carnet Estudiantil, Credencial Universitaria o Forma 03 de la UNAH. Extrae únicamente si es visible con claridad en el documento impreso: nombre completo del estudiante ("studentName"), número de identidad o DNI hondureño de 13 dígitos ("identityNumber", formato XXXX-XXXX-XXXXX), correo institucional del estudiante terminado en @unah.hn o @unah.edu.hn ("institutionalEmail", NUNCA correos genéricos de soporte), número de cuenta universitaria de 11 dígitos ("studentAccountNumber"), carrera ("detectedCareer"), facultad ("detectedFaculty") y asignaturas matriculadas ("courses"). NO devuelvas textos de botones ni encabezados como "Ingresar" o "UNAH". Si algún campo no es visible, déjalo vacío.',
              },
            ],
          },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              studentName: { type: Type.STRING },
              identityNumber: { type: Type.STRING },
              institutionalEmail: { type: Type.STRING },
              studentAccountNumber: { type: Type.STRING },
              detectedCareer: { type: Type.STRING },
              detectedFaculty: { type: Type.STRING },
              courses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    code: { type: Type.STRING },
                    name: { type: Type.STRING },
                    uv: { type: Type.INTEGER },
                    period: { type: Type.STRING },
                  },
                  required: ['code', 'name'],
                },
              },
            },
            required: [
              'studentName',
              'identityNumber',
              'institutionalEmail',
              'studentAccountNumber',
              'detectedCareer',
              'detectedFaculty',
              'courses',
            ],
          },
        });
        const parsedImg = JSON.parse((aiImgResp.text ?? '{}').trim()) as {
          studentName?: string;
          identityNumber?: string;
          institutionalEmail?: string;
          studentAccountNumber?: string;
          detectedCareer?: string;
          detectedFaculty?: string;
          courses?: Array<{ code?: string; name?: string; uv?: number; period?: string }>;
        };
        const safeName = sanitizeExtractedStudentName(parsedImg.studentName || '');
        const safeDni = sanitizeExtractedIdentityNumber(parsedImg.identityNumber || '');
        const safeEmail = sanitizeExtractedInstitutionalEmail(parsedImg.institutionalEmail || '');
        const cleanAcct = String(parsedImg.studentAccountNumber ?? '').replace(/\D/g, '');
        const validAcct = /^\d{8,15}$/.test(cleanAcct) ? cleanAcct : '';
        const cleanCareer = String(parsedImg.detectedCareer ?? '').trim().slice(0, 160);
        const cleanFaculty = String(parsedImg.detectedFaculty ?? '').trim().slice(0, 120);
        const imgCourses: UnahSyncCourse[] = Array.isArray(parsedImg.courses)
          ? parsedImg.courses
              .map((item) => {
                const rawCode = String(item.code ?? '').trim();
                const rawCourseName = String(item.name ?? '').trim();
                if (rawCode.length < 2 || rawCourseName.length < 2) return null;
                return {
                  code: formatStandardUnahCode(rawCode),
                  name: rawCourseName.slice(0, 160),
                  uv: Math.min(12, Math.max(1, Number(item.uv) || 4)),
                  period: String(item.period ?? '').trim().slice(0, 48),
                  grade: 0,
                  observation: 'FORMA03',
                  courseType: inferCourseTypeServer(rawCourseName),
                  difficulty: 'media',
                  difficultyScore: 5,
                  difficultyReason: 'Detectada desde imagen de Forma 03 / QR UNAH.',
                  matchedExistingCode: '',
                } as UnahSyncCourse;
              })
              .filter((x): x is UnahSyncCourse => x !== null)
          : [];
        return {
          studentName: safeName,
          identityNumber: safeDni,
          institutionalEmail: safeEmail,
          studentAccountNumber: validAcct,
          detectedCareer: cleanCareer,
          detectedFaculty: cleanFaculty,
          courses: imgCourses,
        };
      } catch {
        return null;
      }
    };

    if (!raw && hasUploadedQrImage) {
      const imgData = await extractStudentFromQrImage();
      if (
        imgData &&
        (imgData.studentName ||
          imgData.identityNumber ||
          imgData.institutionalEmail ||
          imgData.studentAccountNumber ||
          imgData.detectedCareer ||
          imgData.courses.length > 0)
      ) {
        if (authUser && imgData.studentAccountNumber) {
          const qrBind = await validateAndBindUniversityAccount({
            accountNumber: imgData.studentAccountNumber,
            uid: authUser.uid,
            email: authUser.email,
            persistBinding: false,
          });
          if (!qrBind.ok) {
            return {
              ok: false,
              httpStatus: 409,
              error: qrBind.error,
              requiresAccountSwitch: true,
              requiresLogin: false,
              unreachable: false,
              authenticatedViaRegistro: false,
              url: '',
              studentName: '',
              identityNumber: '',
              institutionalEmail: '',
              studentAccountNumber: '',
              detectedCareer: '',
              detectedFaculty: '',
              carnetImageUrl: '',
              courses: [],
              message: '',
            };
          }
        }
        return {
          ok: true,
          requiresLogin: false,
          unreachable: false,
          authenticatedViaRegistro: false,
          url: '',
          studentName: imgData.studentName,
          identityNumber: imgData.identityNumber,
          institutionalEmail: imgData.institutionalEmail,
          studentAccountNumber: imgData.studentAccountNumber || storedCreds?.accountNumber || '',
          detectedCareer: imgData.detectedCareer,
          detectedFaculty: imgData.detectedFaculty,
          carnetImageUrl: '',
          courses: imgData.courses,
          message: imgData.studentName
            ? `Datos extraídos directamente desde la imagen del Carnet / QR (${imgData.studentName}).`
            : 'Datos estudiantiles extraídos desde la imagen cargada.',
        };
      }
    }

    if (!raw) {
      return {
        ok: false,
        httpStatus: 400,
        error: 'Ingresa, pega o escanea tu código QR de Registro UNAH.',
        requiresLogin: false,
        unreachable: false,
        authenticatedViaRegistro: false,
        url: '',
        studentName: '',
        identityNumber: '',
        institutionalEmail: '',
        studentAccountNumber: '',
        detectedCareer: '',
        detectedFaculty: '',
        carnetImageUrl: '',
        courses: [],
        message: '',
      };
    }

    const existingByNorm = new Map<string, { code: string; name: string }>();
    for (const c of existingCourses) {
      existingByNorm.set(normalizeCourseCode(c.code), c);
    }

    const extractCoursesFromPlainText = (plainText: string): UnahSyncCourse[] => {
      const { rows: registroRows } = extractRegistroUnahDeterministic(plainText, existingCourses);
      const enrolledMap = new Map<string, UnahSyncCourse>();

      for (const r of registroRows) {
        enrolledMap.set(normalizeCourseCode(r.code), {
          code: r.code,
          name: r.name,
          uv: r.uv,
          period: r.period,
          grade: r.grade ?? 0,
          observation: r.observation,
          courseType: r.courseType,
          difficulty: 'media',
          difficultyScore: 5,
          difficultyReason: 'Detectada desde código QR de Registro UNAH.',
          matchedExistingCode: r.matchedExistingCode,
        });
      }

      if (enrolledMap.size === 0) {
        const lines = plainText.split(/\r?\n/);
        for (const line of lines) {
          const cleaned = line.replace(/[\t;,]+/g, ' ').replace(/\s+/g, ' ').trim();
          const m = cleaned.match(
            /^([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+([A-ZÁÉÍÓÚÑ0-9 ,./()-]{3,120})(?:\s+(\d{1,2})\b)?/i
          );
          if (!m) continue;
          const rawCode = m[1];
          const norm = normalizeCourseCode(rawCode);
          const matched = existingByNorm.get(norm);
          const stdCode = matched ? matched.code : formatStandardUnahCode(rawCode);
          const candidateName = (matched ? matched.name : m[2]).trim().slice(0, 160);
          if (candidateName.length < 3 || /^\d+$/.test(candidateName)) continue;
          const uv = Math.min(12, Math.max(1, Number(m[3]) || 4));
          if (!enrolledMap.has(norm)) {
            enrolledMap.set(norm, {
              code: stdCode,
              name: candidateName,
              uv,
              period: '',
              grade: 0,
              observation: 'FORMA03',
              courseType: inferCourseTypeServer(candidateName),
              difficulty: 'media',
              difficultyScore: 5,
              difficultyReason: 'Detectada desde código QR de Registro UNAH.',
              matchedExistingCode: matched ? matched.code : '',
            });
          }
        }
      }
      return Array.from(enrolledMap.values());
    };

    const tryPlainTextOrUriFallback = async (
      textPayload: string,
      customScheme?: string
    ): Promise<QrInspectionResult> => {
      let decodedCandidate = textPayload;
      try {
        decodedCandidate = decodeURIComponent(textPayload);
      } catch {
        // Keep raw payload
      }
      const profileData = extractRegistroStudentProfile(decodedCandidate);
      if (!profileData.studentAccountNumber) {
        const acctHit = decodedCandidate.match(/\b(19\d{9}|20\d{9})\b/);
        if (acctHit) {
          profileData.studentAccountNumber = acctHit[1];
        }
      }
      const foundCourses = extractCoursesFromPlainText(decodedCandidate);

      if (
        !profileData.studentName &&
        !profileData.identityNumber &&
        !profileData.institutionalEmail &&
        !profileData.studentAccountNumber &&
        !profileData.detectedCareer &&
        foundCourses.length === 0
      ) {
        const isLocalFileUri = /^(?:file|content):/i.test(customScheme || textPayload);
        return {
          ok: false,
          httpStatus: 400,
          error: isLocalFileUri
            ? 'Pegaste la ruta local de un archivo en lugar de leer la imagen. Usa el botón «Subir imagen» o arrastra la foto del código QR.'
            : customScheme
              ? `El código QR leído usa un formato interno («${customScheme}») sin dirección web oficial de la UNAH. Sube la imagen del QR oficial de Carnet/Forma 03 o vincula con tu número de cuenta y contraseña UNAH.`
              : 'El contenido del QR no es una URL oficial de la UNAH ni contiene datos estudiantiles reconocibles.',
          requiresLogin: false,
          unreachable: false,
          authenticatedViaRegistro: false,
          url: '',
          studentName: '',
          identityNumber: '',
          institutionalEmail: '',
          studentAccountNumber: '',
          detectedCareer: '',
          detectedFaculty: '',
          carnetImageUrl: '',
          courses: [],
          message: '',
        };
      }

      if (authUser && profileData.studentAccountNumber) {
        const check = await validateAndBindUniversityAccount({
          accountNumber: profileData.studentAccountNumber,
          uid: authUser.uid,
          email: authUser.email,
          persistBinding: false,
        });
        if (!check.ok) {
          return {
            ok: false,
            httpStatus: 409,
            error: check.error,
            requiresAccountSwitch: true,
            requiresLogin: false,
            unreachable: false,
            authenticatedViaRegistro: false,
            url: '',
            studentName: '',
            identityNumber: '',
            institutionalEmail: '',
            studentAccountNumber: '',
            detectedCareer: '',
            detectedFaculty: '',
            carnetImageUrl: '',
            courses: [],
            message: '',
          };
        }
      }

      return {
        ok: true,
        requiresLogin: false,
        unreachable: false,
        authenticatedViaRegistro: false,
        url: '',
        studentName: profileData.studentName,
        identityNumber: profileData.identityNumber,
        institutionalEmail: profileData.institutionalEmail,
        studentAccountNumber: profileData.studentAccountNumber,
        detectedCareer: profileData.detectedCareer,
        detectedFaculty: profileData.detectedFaculty,
        carnetImageUrl: '',
        courses: foundCourses,
        message: 'Información estudiantil leída directamente desde el código QR.',
      };
    };

    const looksLikeUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
    if (!looksLikeUrl) {
      return tryPlainTextOrUriFallback(raw);
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(raw);
    } catch {
      return tryPlainTextOrUriFallback(raw);
    }

    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return tryPlainTextOrUriFallback(raw, parsedUrl.protocol);
    }

    if (!isAllowedUnahHost(parsedUrl.hostname)) {
      return {
        ok: false,
        httpStatus: 400,
        error: 'Por seguridad, solo se pueden consultar enlaces oficiales del dominio *.unah.edu.hn.',
        requiresLogin: false,
        unreachable: false,
        authenticatedViaRegistro: false,
        url: '',
        studentName: '',
        identityNumber: '',
        institutionalEmail: '',
        studentAccountNumber: '',
        detectedCareer: '',
        detectedFaculty: '',
        carnetImageUrl: '',
        courses: [],
        message: '',
      };
    }

    let html = '';
    let finalUrl = parsedUrl.toString();
    let cookieHeader = '';
    let authenticatedViaRegistro = false;
    let directImageDataUrl = '';
    let fetchStatus = 0;

    const fetchQrTarget = async (target: string, cookie = '') => {
      const qrJar = new SimpleCookieJar();
      const { response: resp, finalUrl: resolvedUrl } = await fetchWithCookies(qrJar, target, {
        method: 'GET',
        timeoutMs: 8500,
        headers: {
          ...(cookie ? { Cookie: cookie } : {}),
          Accept: 'text/html,application/xhtml+xml,image/*,text/plain;q=0.9,*/*;q=0.8',
        },
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && ct.startsWith('image/') && !ct.includes('svg')) {
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length > 200 && buf.length < 1_500_000) {
          const mime = ct.split(';')[0].trim();
          if (/^image\/(png|jpeg|jpg|webp|gif)$/i.test(mime)) {
            return {
              ok: true,
              status: resp.status,
              finalUrl: resolvedUrl,
              html: '',
              imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
            };
          }
        }
      }
      const bodyText = resp.ok ? (await resp.text()).slice(0, 220000) : '';
      return {
        ok: resp.ok,
        status: resp.status,
        finalUrl: resolvedUrl,
        html: bodyText,
        imageDataUrl: '',
      };
    };

    const checkIsLoginHtml = (pageUrl: string, rawHtml: string): boolean => {
      const lowerHtml = htmlToStructuredText(rawHtml).toLowerCase();
      const hasPasswordInput = /<input[^>]+type=["']password["']/i.test(rawHtml);
      return (
        /LoginEstudiantes\.aspx|login\/index\.php/i.test(pageUrl) ||
        /txt_?cuenta|txt_?clave|LoginEstudiantes|name=["']logintoken["']|auth\/oauth2\/login\.php/i.test(
          rawHtml
        ) ||
        (/<input[^>]+name=["'](?:username|usuario|cuenta|txt_cuenta)["']/i.test(rawHtml) &&
          hasPasswordInput) ||
        ((lowerHtml.includes('iniciar sesión') || lowerHtml.includes('iniciar sesion')) &&
          lowerHtml.includes('contraseña') &&
          hasPasswordInput)
      );
    };

    try {
      let attempt = await fetchQrTarget(parsedUrl.toString());
      fetchStatus = attempt.status;
      finalUrl = attempt.finalUrl;
      html = attempt.html;
      directImageDataUrl = attempt.imageDataUrl;

      const regPassword =
        (storedCreds as { registroPassword?: string } | null)?.registroPassword ||
        storedCreds?.unahPassword ||
        '';
      const needsAuthRetry =
        Boolean(storedCreds?.accountNumber && regPassword) &&
        !directImageDataUrl &&
        (!attempt.ok || checkIsLoginHtml(finalUrl, html));

      if (needsAuthRetry && storedCreds?.accountNumber && regPassword) {
        const session = await createRegistroSessionJar(
          storedCreds.accountNumber,
          regPassword
        );
        if (session.ok) {
          cookieHeader = session.jar.toHeader();
          const authedAttempt = await fetchQrTarget(parsedUrl.toString(), cookieHeader);
          if (authedAttempt.ok) {
            attempt = authedAttempt;
            fetchStatus = authedAttempt.status;
            finalUrl = authedAttempt.finalUrl;
            html = authedAttempt.html;
            directImageDataUrl = authedAttempt.imageDataUrl;
            authenticatedViaRegistro = !checkIsLoginHtml(finalUrl, html);
          }
        }
      }

      if (!attempt.ok && !directImageDataUrl) {
        return {
          ok: true,
          requiresLogin: fetchStatus === 401 || fetchStatus === 403,
          unreachable: fetchStatus !== 401 && fetchStatus !== 403,
          authenticatedViaRegistro: false,
          url: finalUrl,
          studentName: '',
          identityNumber: '',
          institutionalEmail: '',
          studentAccountNumber: storedCreds?.accountNumber || '',
          detectedCareer: '',
          detectedFaculty: '',
          carnetImageUrl: '',
          courses: [],
          message: `Registro UNAH respondió con estado HTTP ${fetchStatus}. Si el portal requiere sesión activa, vincula tu cuenta UNAH primero.`,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'OUTSIDE_UNAH') {
        return {
          ok: false,
          httpStatus: 400,
          error: 'El enlace redirigió fuera del dominio oficial unah.edu.hn.',
          requiresLogin: false,
          unreachable: true,
          authenticatedViaRegistro: false,
          url: finalUrl,
          studentName: '',
          identityNumber: '',
          institutionalEmail: '',
          studentAccountNumber: '',
          detectedCareer: '',
          detectedFaculty: '',
          carnetImageUrl: '',
          courses: [],
          message: '',
        };
      }
      return {
        ok: true,
        requiresLogin: false,
        unreachable: true,
        authenticatedViaRegistro: false,
        url: finalUrl,
        studentName: '',
        identityNumber: '',
        institutionalEmail: '',
        studentAccountNumber: storedCreds?.accountNumber || '',
        detectedCareer: '',
        detectedFaculty: '',
        carnetImageUrl: '',
        courses: [],
        message:
          'No se pudo conectar directamente con el enlace de Registro UNAH (puede requerir sesión iniciada o estar temporalmente lento).',
      };
    }

    if (directImageDataUrl) {
      const urlProfile = extractRegistroStudentProfile('', finalUrl);
      return {
        ok: true,
        requiresLogin: false,
        unreachable: false,
        authenticatedViaRegistro,
        url: finalUrl,
        studentName: urlProfile.studentName,
        identityNumber: urlProfile.identityNumber,
        institutionalEmail: urlProfile.institutionalEmail,
        studentAccountNumber: urlProfile.studentAccountNumber || storedCreds?.accountNumber || '',
        detectedCareer: '',
        detectedFaculty: '',
        carnetImageUrl: directImageDataUrl,
        courses: [],
        message: 'Fotografía de credencial obtenida directamente desde el código QR UNAH.',
      };
    }

    const plainText = htmlToStructuredText(html);
    const profileData = extractRegistroStudentProfile(plainText, finalUrl, html);
    if (!profileData.studentAccountNumber && storedCreds?.accountNumber) {
      profileData.studentAccountNumber = storedCreds.accountNumber;
    }

    let foundCourses = extractCoursesFromPlainText(plainText);
    const looksLikeLogin =
      foundCourses.length === 0 && !profileData.studentName && checkIsLoginHtml(finalUrl, html);

    let carnetImageUrl =
      (await extractStudentPhotoFromHtml(
        html,
        finalUrl,
        cookieHeader,
        profileData.studentAccountNumber
      )) || '';

    if (looksLikeLogin) {
      if (hasUploadedQrImage) {
        const imgFallback = await extractStudentFromQrImage();
        if (
          imgFallback &&
          (imgFallback.studentName ||
            imgFallback.identityNumber ||
            imgFallback.institutionalEmail ||
            imgFallback.studentAccountNumber ||
            imgFallback.detectedCareer ||
            imgFallback.courses.length > 0)
        ) {
          const mergedAccount =
            imgFallback.studentAccountNumber || profileData.studentAccountNumber;
          if (authUser && mergedAccount) {
            const imgBind = await validateAndBindUniversityAccount({
              accountNumber: mergedAccount,
              uid: authUser.uid,
              email: authUser.email,
              persistBinding: false,
            });
            if (!imgBind.ok) {
              return {
                ok: false,
                httpStatus: 409,
                error: imgBind.error,
                requiresAccountSwitch: true,
                requiresLogin: false,
                unreachable: false,
                authenticatedViaRegistro: false,
                url: '',
                studentName: '',
                identityNumber: '',
                institutionalEmail: '',
                studentAccountNumber: '',
                detectedCareer: '',
                detectedFaculty: '',
                carnetImageUrl: '',
                courses: [],
                message: '',
              };
            }
          }
          return {
            ok: true,
            requiresLogin: false,
            unreachable: false,
            authenticatedViaRegistro: false,
            url: finalUrl,
            studentName: imgFallback.studentName,
            identityNumber: imgFallback.identityNumber || profileData.identityNumber,
            institutionalEmail: imgFallback.institutionalEmail || profileData.institutionalEmail,
            studentAccountNumber: mergedAccount,
            detectedCareer: imgFallback.detectedCareer || profileData.detectedCareer,
            detectedFaculty: imgFallback.detectedFaculty || profileData.detectedFaculty,
            carnetImageUrl,
            courses: imgFallback.courses,
            message: imgFallback.studentName
              ? `Código QR leído y nombre extraído desde la imagen (${imgFallback.studentName}).`
              : 'Datos estudiantiles extraídos desde la imagen junto al código QR.',
          };
        }
      }

      return {
        ok: true,
        requiresLogin: true,
        unreachable: false,
        authenticatedViaRegistro: false,
        url: finalUrl,
        studentName: '',
        identityNumber: profileData.identityNumber,
        institutionalEmail: profileData.institutionalEmail,
        studentAccountNumber: profileData.studentAccountNumber,
        detectedCareer: profileData.detectedCareer,
        detectedFaculty: profileData.detectedFaculty,
        carnetImageUrl,
        courses: [],
        message:
          'El código QR apunta al portal privado de Registro UNAH y requiere iniciar sesión. Vincula tu cuenta UNAH para habilitar acceso automático completo.',
      };
    }

    if (!carnetImageUrl && cookieHeader) {
      try {
        const carnetResp = await fetch(
          'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/CarnetEstudiantil.aspx',
          {
            method: 'GET',
            redirect: 'follow',
            signal: AbortSignal.timeout(4500),
            headers: {
              Cookie: cookieHeader,
              'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
            },
          }
        );
        if (carnetResp.ok) {
          const carnetHtml = await carnetResp.text();
          carnetImageUrl =
            (await extractStudentPhotoFromHtml(
              carnetHtml,
              carnetResp.url,
              cookieHeader,
              profileData.studentAccountNumber
            )) || '';
        }
      } catch {
        // Skip optional secondary carnet fetch
      }
    }

    if (
      process.env.GEMINI_API_KEY &&
      plainText.trim().length > 40 &&
      (!profileData.studentName ||
        !profileData.identityNumber ||
        !profileData.institutionalEmail ||
        (!profileData.detectedCareer && foundCourses.length === 0))
    ) {
      try {
        const aiResp = await generateWithResilience({
          contents: `Extrae datos académicos de esta página oficial de Registro UNAH / Carnet / Forma 03: nombre completo ("studentName"), número de identidad o DNI hondureño de 13 dígitos ("identityNumber"), correo institucional personal @unah.hn ("institutionalEmail", NUNCA correos de soporte DIPP/archivo), número de cuenta ("studentAccountNumber"), carrera ("detectedCareer"), facultad ("detectedFaculty") y asignaturas ("courses"):\n${plainText.slice(0, 18000)}`,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              studentName: { type: Type.STRING },
              identityNumber: { type: Type.STRING },
              institutionalEmail: { type: Type.STRING },
              studentAccountNumber: { type: Type.STRING },
              detectedCareer: { type: Type.STRING },
              detectedFaculty: { type: Type.STRING },
              courses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    code: { type: Type.STRING },
                    name: { type: Type.STRING },
                    uv: { type: Type.INTEGER },
                    period: { type: Type.STRING },
                  },
                  required: ['code', 'name'],
                },
              },
            },
            required: [
              'studentName',
              'identityNumber',
              'institutionalEmail',
              'studentAccountNumber',
              'detectedCareer',
              'detectedFaculty',
              'courses',
            ],
          },
        });
        const aiParsed = JSON.parse((aiResp.text ?? '{}').trim()) as {
          studentName?: string;
          identityNumber?: string;
          institutionalEmail?: string;
          studentAccountNumber?: string;
          detectedCareer?: string;
          detectedFaculty?: string;
          courses?: Array<{ code?: string; name?: string; uv?: number; period?: string }>;
        };
        const safeAiName = sanitizeExtractedStudentName(aiParsed.studentName || '');
        if (!profileData.studentName && safeAiName) {
          profileData.studentName = safeAiName.slice(0, 120);
        }
        const safeAiDni = sanitizeExtractedIdentityNumber(aiParsed.identityNumber || '');
        if (!profileData.identityNumber && safeAiDni) {
          profileData.identityNumber = safeAiDni;
        }
        const safeAiEmail = sanitizeExtractedInstitutionalEmail(aiParsed.institutionalEmail || '');
        if (!profileData.institutionalEmail && safeAiEmail) {
          profileData.institutionalEmail = safeAiEmail;
        }
        if (!profileData.studentAccountNumber && aiParsed.studentAccountNumber?.trim()) {
          profileData.studentAccountNumber = aiParsed.studentAccountNumber.trim().slice(0, 32);
        }
        if (!profileData.detectedCareer && aiParsed.detectedCareer?.trim()) {
          profileData.detectedCareer = aiParsed.detectedCareer.trim().slice(0, 160);
        }
        if (!profileData.detectedFaculty && aiParsed.detectedFaculty?.trim()) {
          profileData.detectedFaculty = aiParsed.detectedFaculty.trim().slice(0, 120);
        }
        if (foundCourses.length === 0 && Array.isArray(aiParsed.courses) && aiParsed.courses.length > 0) {
          foundCourses = aiParsed.courses
            .map((item) => {
              const rawCode = String(item.code ?? '').trim();
              const rawName = String(item.name ?? '').trim();
              if (rawCode.length < 2 || rawName.length < 2) return null;
              const matched = existingByNorm.get(normalizeCourseCode(rawCode));
              return {
                code: matched ? matched.code : formatStandardUnahCode(rawCode),
                name: (matched ? matched.name : rawName).slice(0, 160),
                uv: Math.min(12, Math.max(1, Number(item.uv) || 4)),
                period: String(item.period ?? '').trim().slice(0, 48),
                grade: 0,
                courseType: inferCourseTypeServer(rawName),
              };
            })
            .filter((x): x is UnahSyncCourse => x !== null);
        }
      } catch {
        // Continue with deterministic fields
      }
    }

    if (
      (!profileData.studentName || !profileData.identityNumber || !profileData.institutionalEmail) &&
      hasUploadedQrImage
    ) {
      const imgComplement = await extractStudentFromQrImage();
      if (imgComplement) {
        if (!profileData.studentName && imgComplement.studentName) {
          profileData.studentName = imgComplement.studentName;
        }
        if (!profileData.identityNumber && imgComplement.identityNumber) {
          profileData.identityNumber = imgComplement.identityNumber;
        }
        if (!profileData.institutionalEmail && imgComplement.institutionalEmail) {
          profileData.institutionalEmail = imgComplement.institutionalEmail;
        }
        if (!profileData.studentAccountNumber && imgComplement.studentAccountNumber) {
          profileData.studentAccountNumber = imgComplement.studentAccountNumber;
        }
        if (!profileData.detectedCareer && imgComplement.detectedCareer) {
          profileData.detectedCareer = imgComplement.detectedCareer;
        }
        if (!profileData.detectedFaculty && imgComplement.detectedFaculty) {
          profileData.detectedFaculty = imgComplement.detectedFaculty;
        }
        if (foundCourses.length === 0 && imgComplement.courses.length > 0) {
          foundCourses = imgComplement.courses;
        }
      }
    }

    if (authUser && profileData.studentAccountNumber) {
      const qrBindingCheck = await validateAndBindUniversityAccount({
        accountNumber: profileData.studentAccountNumber,
        uid: authUser.uid,
        email: authUser.email,
        persistBinding: false,
      });
      if (!qrBindingCheck.ok) {
        return {
          ok: false,
          httpStatus: 409,
          error: qrBindingCheck.error,
          requiresAccountSwitch: true,
          requiresLogin: false,
          unreachable: false,
          authenticatedViaRegistro: false,
          url: '',
          studentName: '',
          identityNumber: '',
          institutionalEmail: '',
          studentAccountNumber: '',
          detectedCareer: '',
          detectedFaculty: '',
          carnetImageUrl: '',
          courses: [],
          message: '',
        };
      }
    }

    const qrArt140Parsed = extractArt140HoursDeterministic(html || plainText);

    const detectedSummaryParts: string[] = [];
    if (carnetImageUrl) detectedSummaryParts.push('foto de credencial');
    if (profileData.studentName) detectedSummaryParts.push('nombre');
    if (profileData.identityNumber) detectedSummaryParts.push('identidad');
    if (profileData.institutionalEmail) detectedSummaryParts.push('correo institucional');
    if (profileData.studentAccountNumber) detectedSummaryParts.push('cuenta');
    if (profileData.detectedCareer) detectedSummaryParts.push('carrera');
    if (foundCourses.length > 0) detectedSummaryParts.push(`${foundCourses.length} clases`);
    if (qrArt140Parsed.foundAny) detectedSummaryParts.push('horas Artículo 140 VOAE');

    return {
      ok: true,
      requiresLogin: false,
      unreachable: false,
      authenticatedViaRegistro,
      url: finalUrl,
      studentName: profileData.studentName,
      identityNumber: profileData.identityNumber,
      institutionalEmail: profileData.institutionalEmail,
      studentAccountNumber: profileData.studentAccountNumber,
      detectedCareer: profileData.detectedCareer,
      detectedFaculty: profileData.detectedFaculty,
      carnetImageUrl,
      courses: foundCourses,
      art140Hours: qrArt140Parsed.foundAny ? qrArt140Parsed.hours : undefined,
      voaeActivities: qrArt140Parsed.activities,
      message:
        detectedSummaryParts.length > 0
          ? `Acceso a Registro UNAH mediante QR completado (${detectedSummaryParts.join(', ')}).`
          : 'El enlace QR de la UNAH respondió correctamente, pero no expuso datos estudiantiles públicos.',
    };
  }

  function isRequestHttps(req: Request): boolean {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return req.secure || proto === 'https';
  }

  function setInstitutionalCookie(req: Request, res: Response, token: string) {
    const isHttps = isRequestHttps(req);
    const attrs = isHttps
      ? `Path=/; Max-Age=${180 * 24 * 3600}; HttpOnly; Secure; SameSite=None; Partitioned`
      : `Path=/; Max-Age=${180 * 24 * 3600}; HttpOnly; SameSite=Lax`;
    res.setHeader(
      'Set-Cookie',
      `${INST_SESSION_COOKIE}=${encodeURIComponent(token)}; ${attrs}`
    );
  }

  function clearInstitutionalCookie(req: Request, res: Response) {
    const isHttps = isRequestHttps(req);
    const attrs = isHttps
      ? 'Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
      : 'Path=/; Max-Age=0; HttpOnly; SameSite=Lax';
    res.setHeader('Set-Cookie', `${INST_SESSION_COOKIE}=; ${attrs}`);
  }

  async function runUnifiedUnahExtraction(params: {
    unahUser?: string;
    unahPassword?: string;
    registroPassword?: string;
    campusUser?: string;
    campusPassword?: string;
    accountNumber?: string;
    institutionalEmail?: string;
    qrProfileUrl?: string;
    voaeAccountNumber?: string;
    voaePassword?: string;
    existingCourses?: Array<{ code: string; name: string }>;
  }) {
    const cleanUser = String(params.unahUser ?? '').trim().slice(0, 120);
    const cleanCampusUserInput = String(params.campusUser ?? '').trim().slice(0, 120);
    const cleanPass = String(params.unahPassword ?? '').slice(0, 160);
    const cleanRegPass = String(params.registroPassword || cleanPass).slice(0, 160);
    const cleanCampusPass = String(params.campusPassword || cleanPass).slice(0, 160);
    const rawAccount = String(params.accountNumber ?? '').replace(/\D+/g, '').slice(0, 15);
    const cleanAccount = /^\d{8,15}$/.test(rawAccount) ? rawAccount : '';
    const cleanQr = String(params.qrProfileUrl ?? '').trim().slice(0, 1000);
    const existingCourses = params.existingCourses ?? [];

    const userDigits = (cleanUser || cleanCampusUserInput).replace(/\D+/g, '');
    const campusDigits = cleanCampusUserInput.replace(/\D+/g, '');
    const preKnownAccount =
      cleanAccount ||
      (/^\d{8,15}$/.test(userDigits) ? userDigits : '') ||
      (/^\d{8,15}$/.test(campusDigits) ? campusDigits : '');

    const initialCampusUsers = Array.from(
      new Set(
        [cleanCampusUserInput, cleanUser, preKnownAccount].filter((u) => u.length >= 3)
      )
    ).slice(0, 2);
    const candidateCampusPasswords = Array.from(
      new Set([cleanCampusPass, cleanPass, cleanRegPass].filter((p) => p.length >= 4))
    ).slice(0, 2);

    const tryCampusWithUsers = async (users: string[]): Promise<PortalSyncOutcome> => {
      if (users.length === 0 || candidateCampusPasswords.length === 0) {
        return {
          portal: 'campus',
          status: 'unreachable',
          message:
            'Ingresa tu número de cuenta UNAH (o correo institucional) y contraseña para sincronizar Campus Virtual.',
          courses: [],
        };
      }
      let best: PortalSyncOutcome | null = null;
      const priority = (s: PortalSyncOutcome['status']) =>
        s === 'synced' ? 4 : s === 'portal_challenge' ? 3 : s === 'invalid_credentials' ? 2 : 1;

      for (const candidateUser of users) {
        for (const candidatePass of candidateCampusPasswords) {
          const res = await attemptCampusVirtualSync(candidateUser, candidatePass, existingCourses);
          if (res.status === 'synced' || res.status === 'portal_challenge') {
            return res;
          }
          if (!best || priority(res.status) > priority(best.status)) {
            best = res;
          }
          if (res.status === 'unreachable') {
            return best;
          }
        }
      }
      return (
        best ?? {
          portal: 'campus',
          status: 'unreachable',
          message: 'No se pudo conectar con Campus Virtual UNAH en este momento.',
          courses: [],
        }
      );
    };

    const regPasswords = Array.from(
      new Set([cleanRegPass, cleanPass, cleanCampusPass].filter((p) => p.length >= 4))
    );
    const voaePasswordCandidates = Array.from(
      new Set([params.voaePassword || '', cleanRegPass, cleanPass].filter((p) => p.length >= 4))
    );

    const runRegistroForAccount = async (acct: string): Promise<PortalSyncOutcome> => {
      if (!acct || regPasswords.length === 0) {
        return {
          portal: 'registro',
          status: 'unreachable',
          message: acct
            ? 'Ingresa la contraseña de Registro UNAH para consultar tu historial.'
            : 'Agrega tu número de cuenta UNAH (11 dígitos) o código QR para extraer tu historial de Registro UNAH.',
          courses: [],
        };
      }
      let firstOutcome: PortalSyncOutcome | null = null;
      for (const pwd of regPasswords) {
        const outcome = await attemptRegistroUnahSync(acct, pwd, existingCourses, {
          skipAiVoaeFallback: true,
        });
        if (outcome.status === 'synced') return outcome;
        if (!firstOutcome) firstOutcome = outcome;
        if (outcome.status !== 'invalid_credentials') return outcome;
      }
      return (
        firstOutcome ?? {
          portal: 'registro',
          status: 'unreachable',
          message: 'No se pudo conectar con Registro UNAH en este momento.',
          courses: [],
        }
      );
    };

    const runVoaeForAccount = async (
      acct: string
    ): Promise<Awaited<ReturnType<typeof attemptArticulo140PortalSync>>> => {
      if (!acct || !/^\d{8,15}$/.test(acct) || voaePasswordCandidates.length === 0) {
        return {
          status: 'unreachable',
          message: 'Se requiere número de cuenta UNAH y contraseña para consultar Artículo 140.',
          hours: undefined,
          studentName: '',
          identityNumber: '',
          institutionalEmail: '',
          detectedCareer: '',
          detectedFaculty: '',
          activities: [],
        };
      }
      let firstVoae: Awaited<ReturnType<typeof attemptArticulo140PortalSync>> | null = null;
      for (const candidatePwd of voaePasswordCandidates) {
        const resVoae = await attemptArticulo140PortalSync(acct, candidatePwd);
        if (resVoae.status === 'synced') return resVoae;
        if (!firstVoae) firstVoae = resVoae;
        if (resVoae.status !== 'invalid_credentials') return resVoae;
      }
      return (
        firstVoae ?? {
          status: 'unreachable',
          message: 'No se pudo consultar el portal Artículo 140.',
          hours: undefined,
          studentName: '',
          identityNumber: '',
          institutionalEmail: '',
          activities: [],
        }
      );
    };

    const qrPromise = cleanQr
      ? inspectQrTargetWithCreds({
          qrUrl: cleanQr,
          existingCourses,
          storedCreds:
            preKnownAccount && cleanRegPass.length >= 4
              ? { accountNumber: preKnownAccount, unahPassword: cleanRegPass }
              : null,
        })
      : Promise.resolve(null);
    const campusInitialPromise = tryCampusWithUsers(initialCampusUsers);
    const initialVoaeAcct = params.voaeAccountNumber?.replace(/\D+/g, '') || preKnownAccount;

    // When the 11-digit account is already known, launch Registro & VOAE immediately in parallel instead of waiting for Campus Virtual host retries
    const earlyRegistroPromise = preKnownAccount ? runRegistroForAccount(preKnownAccount) : null;
    const earlyVoaePromise =
      initialVoaeAcct && /^\d{8,15}$/.test(initialVoaeAcct) ? runVoaeForAccount(initialVoaeAcct) : null;

    const [initialQrResult, initialCampusSync] = await Promise.all([
      qrPromise,
      campusInitialPromise,
    ]);

    const effectiveAccountNumber =
      preKnownAccount ||
      (initialQrResult?.studentAccountNumber && /^\d{8,15}$/.test(initialQrResult.studentAccountNumber)
        ? initialQrResult.studentAccountNumber
        : '') ||
      (initialCampusSync.studentAccountNumber && /^\d{8,15}$/.test(initialCampusSync.studentAccountNumber)
        ? initialCampusSync.studentAccountNumber
        : '') ||
      (/^\d{8,15}$/.test(userDigits) ? userDigits : '');

    const campusRetryPromise =
      initialCampusSync.status === 'invalid_credentials' &&
      effectiveAccountNumber &&
      !initialCampusUsers.includes(effectiveAccountNumber)
        ? tryCampusWithUsers([effectiveAccountNumber]).then((retryRes) =>
            retryRes.status === 'synced' || retryRes.status === 'portal_challenge'
              ? retryRes
              : initialCampusSync
          )
        : Promise.resolve(initialCampusSync);

    const registroPromise =
      earlyRegistroPromise || runRegistroForAccount(effectiveAccountNumber);
    const voaeAcct = params.voaeAccountNumber?.replace(/\D+/g, '') || effectiveAccountNumber;
    const voaePromise =
      earlyVoaePromise || runVoaeForAccount(voaeAcct);

    const needQrAuthRetry =
      Boolean(cleanQr) &&
      Boolean(initialQrResult?.requiresLogin) &&
      !cleanAccount &&
      Boolean(effectiveAccountNumber) &&
      cleanRegPass.length >= 4;

    const [campusSync, registroSync, voaePortalSync, retriedQrResult] = await Promise.all([
      campusRetryPromise,
      registroPromise,
      voaePromise,
      needQrAuthRetry
        ? inspectQrTargetWithCreds({
            qrUrl: cleanQr,
            existingCourses,
            storedCreds: { accountNumber: effectiveAccountNumber, unahPassword: cleanRegPass },
          })
        : Promise.resolve(null),
    ]);

    const qrResult = retriedQrResult ?? initialQrResult;

    const sumArt140 = (h?: Art140HoursServer | null) =>
      h ? h.cientifico + h.cultural + h.deportivo + h.social : 0;

    const qrArt140 = qrResult && 'art140Hours' in qrResult ? qrResult.art140Hours : undefined;
    const qrVoaeActs =
      qrResult && 'voaeActivities' in qrResult && Array.isArray(qrResult.voaeActivities)
        ? qrResult.voaeActivities
        : [];

    const resolvedArt140 = (() => {
      const candidates = [
        voaePortalSync.status === 'synced' ? voaePortalSync.hours : null,
        registroSync.art140Hours ?? null,
        qrArt140 ?? null,
      ].filter((h): h is Art140HoursServer => Boolean(h));
      if (candidates.length === 0) return null;
      const nonZero = candidates.filter((h) => sumArt140(h) > 0);
      if (nonZero.length === 0) return candidates[0];
      return {
        cientifico: Math.max(...nonZero.map((h) => h.cientifico)),
        cultural: Math.max(...nonZero.map((h) => h.cultural)),
        deportivo: Math.max(...nonZero.map((h) => h.deportivo)),
        social: Math.max(...nonZero.map((h) => h.social)),
      };
    })();

    const resolvedVoaeActivities =
      voaePortalSync.status === 'synced' && voaePortalSync.activities.length > 0
        ? voaePortalSync.activities
        : registroSync.voaeActivities && registroSync.voaeActivities.length > 0
          ? registroSync.voaeActivities
          : qrVoaeActs.length > 0
            ? qrVoaeActs
            : voaePortalSync.activities;

    const resolvedVoaeLinked =
      voaePortalSync.status === 'synced' || Boolean(resolvedArt140);

    const effectiveCampusSync =
      campusSync.status === 'synced' && campusSync.courses.length > 0
        ? campusSync
        : registroSync.campusHandoffOutcome?.status === 'synced'
          ? registroSync.campusHandoffOutcome
          : campusSync;

    const mergedInProgressMap = new Map<string, UnahSyncCourse>();
    const upsertInProgress = (c: UnahSyncCourse, source: 'forma03' | 'qr' | 'campus') => {
      const key = normalizeCourseCode(c.code);
      const prev = mergedInProgressMap.get(key);
      if (!prev) {
        mergedInProgressMap.set(key, c);
        return;
      }
      const nextGrade = c.grade > 0 ? c.grade : prev.grade;
      const isSpecificPeriod = (p?: string) => Boolean(p && /20\d{2}|I{1,3}\s*PAC/i.test(p));
      const nextPeriod =
        source === 'forma03' && isSpecificPeriod(c.period)
          ? c.period
          : isSpecificPeriod(prev.period)
            ? prev.period
            : isSpecificPeriod(c.period)
              ? c.period
              : prev.period || c.period;
      const nextUv =
        source === 'forma03' ? c.uv || prev.uv : prev.uv || c.uv;
      const nextSummary =
        c.grade > 0 && c.campusSummary
          ? c.campusSummary
          : prev.grade > 0 && prev.campusSummary
            ? prev.campusSummary
            : c.campusSummary || prev.campusSummary;
      const nextInstructor =
        (c.instructorName || '').trim() || (prev.instructorName || '').trim() || undefined;
      mergedInProgressMap.set(key, {
        ...prev,
        ...c,
        uv: nextUv,
        grade: nextGrade,
        period: nextPeriod,
        campusSummary: nextSummary,
        ...(nextInstructor ? { instructorName: nextInstructor } : {}),
      });
    };

    const parsePeriodRankServer = (label?: string): number | null => {
      if (!label) return null;
      const yearMatch = label.match(/(20\d{2}|19\d{2})/);
      if (!yearMatch) return null;
      const year = Number(yearMatch[1]);
      const upper = label.toUpperCase();
      let pac: number | null = null;
      if (/\bIII\b|3\s*PAC|PAC\s*3|TERCER/.test(upper)) pac = 3;
      else if (/\bII\b|2\s*PAC|PAC\s*2|SEGUND/.test(upper)) pac = 2;
      else if (/\bI\b|1\s*PAC|PAC\s*1|PRIMER/.test(upper)) pac = 1;
      return pac !== null ? year * 10 + pac : null;
    };

    const approvedRegistroCodeSet = new Set(
      (registroSync.courses || []).map((c) => normalizeCourseCode(c.code)).filter(Boolean)
    );

    let activeEnrollmentPeriodRank: number | null = null;
    for (const c of registroSync.enrolledCourses || []) {
      const key = normalizeCourseCode(c.code);
      if (approvedRegistroCodeSet.has(key)) continue;
      const rank = parsePeriodRankServer(c.period);
      if (rank !== null && (activeEnrollmentPeriodRank === null || rank > activeEnrollmentPeriodRank)) {
        activeEnrollmentPeriodRank = rank;
      }
      upsertInProgress(c, 'forma03');
    }
    if (qrResult?.ok && Array.isArray(qrResult.courses)) {
      for (const c of qrResult.courses) {
        const key = normalizeCourseCode(c.code);
        if (approvedRegistroCodeSet.has(key)) continue;
        const rank = parsePeriodRankServer(c.period);
        if (
          activeEnrollmentPeriodRank !== null &&
          rank !== null &&
          rank < activeEnrollmentPeriodRank
        ) {
          continue;
        }
        if (rank !== null && (activeEnrollmentPeriodRank === null || rank > activeEnrollmentPeriodRank)) {
          activeEnrollmentPeriodRank = rank;
        }
        upsertInProgress(c, 'qr');
      }
    }
    for (const c of effectiveCampusSync.courses) {
      const key = normalizeCourseCode(c.code);
      if (approvedRegistroCodeSet.has(key)) continue;
      const rank = parsePeriodRankServer(c.period);
      if (
        activeEnrollmentPeriodRank !== null &&
        rank !== null &&
        rank < activeEnrollmentPeriodRank
      ) {
        continue;
      }
      upsertInProgress(c, 'campus');
    }

    const resolvedInstitutionalEmail = pickBestInstitutionalEmail([
      params.institutionalEmail,
      registroSync.institutionalEmail,
      voaePortalSync.institutionalEmail,
      qrResult?.institutionalEmail,
      effectiveCampusSync.institutionalEmail,
      cleanUser.includes('@') ? cleanUser : '',
    ]);
    const resolvedIdentityNumber = pickBestIdentityNumber([
      registroSync.identityNumber,
      voaePortalSync.identityNumber,
      qrResult?.identityNumber,
      effectiveCampusSync.identityNumber,
    ]);

    const nowIso = new Date().toISOString();
    return {
      ok: true,
      syncedAt: nowIso,
      accountNumber: effectiveAccountNumber,
      identityNumber: resolvedIdentityNumber,
      institutionalEmail: resolvedInstitutionalEmail,
      studentName:
        sanitizeExtractedStudentName(registroSync.studentName || '') ||
        pickBestStudentName([
          voaePortalSync.studentName,
          qrResult?.studentName,
          effectiveCampusSync.studentName,
        ]),
      detectedCareer: pickBestCareerName([
        registroSync.detectedCareer,
        voaePortalSync.detectedCareer,
        qrResult?.detectedCareer,
        effectiveCampusSync.detectedCareer,
      ]),
      detectedFaculty: deriveUnahFacultyFromCareer(
        pickBestCareerName([
          registroSync.detectedCareer,
          voaePortalSync.detectedCareer,
          qrResult?.detectedCareer,
          effectiveCampusSync.detectedCareer,
        ]),
        pickBestCareerName([
          registroSync.detectedFaculty,
          voaePortalSync.detectedFaculty,
          qrResult?.detectedFaculty,
        ])
      ),
      carnetImageUrl:
        registroSync.carnetImageUrl ||
        qrResult?.carnetImageUrl ||
        effectiveCampusSync.carnetImageUrl ||
        '',
      qrProfileUrl: qrResult?.url || cleanQr,
      approvedCourses: registroSync.courses,
      inProgressCourses: Array.from(mergedInProgressMap.values()),
      historicalFailedAttempts: registroSync.failedAttempts || [],
      art140Hours: resolvedArt140,
      voaeLinked: resolvedVoaeLinked,
      voaeActivities: resolvedVoaeActivities,
      registroSync: {
        status: registroSync.status,
        message: registroSync.message,
      },
      campusSync: {
        status: effectiveCampusSync.status,
        message: effectiveCampusSync.message,
      },
      voaeSync: {
        status: resolvedVoaeLinked ? 'synced' : voaePortalSync.status,
        message:
          resolvedVoaeLinked && voaePortalSync.status !== 'synced'
            ? 'Horas del Artículo 140 sincronizadas automáticamente vía Registro DIPP / VOAE.'
            : voaePortalSync.message,
      },
      qrSync: qrResult
        ? {
            status: qrResult.ok && !qrResult.requiresLogin && !qrResult.unreachable ? 'synced' : qrResult.requiresLogin ? 'requires_login' : 'warning',
            message: qrResult.message || qrResult.error || '',
            url: qrResult.url,
          }
        : undefined,
    };
  }

  // ---------- Permanent UNAH Account Link, Institutional Login & Automatic Sync ----------

  async function resolveInstitutionalId(params: {
    accountNumber?: string;
    email?: string;
    fallbackSeed: string;
  }): Promise<string> {
    const cleanAcct = (params.accountNumber || '').replace(/\D+/g, '').trim();
    const cleanEmail = (params.email || '').toLowerCase().trim();
    const makeId = (seed: string) =>
      `inst_${crypto.createHash('sha256').update(seed.toLowerCase().trim()).digest('hex').slice(0, 28)}`;

    if (/^\d{8,15}$/.test(cleanAcct)) {
      const acctHash = await computeAccountHmac(cleanAcct);
      const bindings = await readAccountBindings();
      const boundOwner = bindings[acctHash];
      if (boundOwner?.uid && boundOwner.uid.startsWith('inst_')) {
        return boundOwner.uid;
      }
    }

    const acctId = /^\d{8,15}$/.test(cleanAcct) ? makeId(cleanAcct) : '';
    const emailId = cleanEmail ? makeId(cleanEmail) : '';

    if (acctId) {
      const acctExists = await loadEncryptedUnahCredentials(acctId);
      if (acctExists) return acctId;
      if (emailId) {
        const emailExists = await loadEncryptedUnahCredentials(emailId);
        // Only reuse an email-keyed vault if it has no conflicting university account number
        if (
          emailExists &&
          (!emailExists.accountNumber || emailExists.accountNumber === cleanAcct)
        ) {
          return emailId;
        }
      }
      return acctId;
    }
    if (emailId) return emailId;
    return makeId(params.fallbackSeed);
  }

  function matchesStoredCredentialSecret(candidate: string, storedSecret?: string): boolean {
    if (!candidate || !storedSecret) return false;
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(storedSecret).digest();
    return crypto.timingSafeEqual(a, b);
  }

  function matchesExistingVaultPassword(
    candidate: string,
    existingCreds: StoredUnahCredentials
  ): boolean {
    return (
      matchesStoredCredentialSecret(candidate, existingCreds.unahPassword) ||
      matchesStoredCredentialSecret(candidate, existingCreds.registroPassword) ||
      matchesStoredCredentialSecret(candidate, existingCreds.campusPassword)
    );
  }

  app.post('/api/unah/institutional-login', async (req, res) => {
    const {
      institutionalEmail,
      password,
      registroPassword,
      campusUser,
      campusPassword,
      voaePassword,
      accountNumber,
      qrProfileUrl,
      existingCourses = [],
    } = (req.body || {}) as {
      institutionalEmail?: string;
      password?: string;
      registroPassword?: string;
      campusUser?: string;
      campusPassword?: string;
      voaePassword?: string;
      accountNumber?: string;
      qrProfileUrl?: string;
      existingCourses?: Array<{ code: string; name: string }>;
    };

    const cleanCampusUserInput = String(campusUser ?? '').trim().toLowerCase().slice(0, 120);
    const cleanEmail = String(institutionalEmail || cleanCampusUserInput || '').trim().toLowerCase().slice(0, 120);
    const cleanPass = String(password || registroPassword || campusPassword || '').slice(0, 160);
    const cleanRegPass = String(registroPassword || cleanPass).slice(0, 160);
    const cleanCampusPass = String(campusPassword || cleanPass).slice(0, 160);
    const cleanVoaePass = String(voaePassword ?? '').slice(0, 160);
    const cleanAccount = String(accountNumber ?? '').replace(/\D+/g, '').slice(0, 15);
    const cleanQr = String(qrProfileUrl ?? '').trim().slice(0, 1000);

    const isUnahEmail = /^[^\s@]+@(?:[a-z0-9-]+\.)*unah\.(?:edu\.)?hn$/i.test(cleanEmail);
    const isLegacyUserOrAcct = /^[a-z0-9._-]{3,60}$/i.test(cleanEmail);
    const acctFromInput = /^\d{8,15}$/.test(cleanEmail) ? cleanEmail : '';
    const effectiveInputAccount = cleanAccount || acctFromInput;
    const effectiveCampusEmail = cleanCampusUserInput.includes('@')
      ? cleanCampusUserInput
      : isUnahEmail
        ? cleanEmail
        : '';

    if (
      (!isUnahEmail && !isLegacyUserOrAcct && !effectiveInputAccount) ||
      (cleanPass.length < 4 && cleanRegPass.length < 4 && cleanCampusPass.length < 4)
    ) {
      return res.status(400).json({
        error:
          'Ingresa tu cuenta de UNAH (número de cuenta o correo @unah.hn) y tu contraseña.',
      });
    }

    const extraction = await runUnifiedUnahExtraction({
      unahUser: cleanEmail || effectiveInputAccount,
      unahPassword: cleanPass,
      registroPassword: cleanRegPass,
      campusUser: cleanCampusUserInput || cleanEmail || effectiveInputAccount,
      campusPassword: cleanCampusPass,
      voaePassword: cleanVoaePass || cleanRegPass,
      accountNumber: effectiveInputAccount,
      institutionalEmail: effectiveCampusEmail,
      qrProfileUrl: cleanQr,
      existingCourses,
    });

    const resolvedAccount = extraction.accountNumber || effectiveInputAccount;
    const instId = await resolveInstitutionalId({
      accountNumber: resolvedAccount,
      email: effectiveCampusEmail,
      fallbackSeed: cleanEmail || effectiveInputAccount,
    });

    const anyLivePortalAuth =
      extraction.registroSync.status === 'synced' ||
      extraction.campusSync.status === 'synced' ||
      extraction.voaeSync.status === 'synced';

    if (resolvedAccount && /^\d{8,15}$/.test(resolvedAccount)) {
      const acctHash = await computeAccountHmac(resolvedAccount);
      const bindings = await readAccountBindings();
      const boundOwner = bindings[acctHash];
      if (boundOwner && boundOwner.uid !== instId && !anyLivePortalAuth) {
        return res.status(409).json({
          error:
            'Esta cuenta universitaria ya está vinculada a otro perfil registrado. Inicia sesión con ese perfil o verifica tus credenciales.',
        });
      }
    }

    const existingCreds = await loadEncryptedUnahCredentials(instId);
    const submittedSecrets = Array.from(
      new Set([cleanPass, cleanRegPass, cleanCampusPass].filter((s) => s.length >= 4))
    );
    const matchedSavedSecret = Boolean(
      existingCreds &&
        submittedSecrets.some((candidate) => matchesExistingVaultPassword(candidate, existingCreds))
    );

    const extractedNewInstitutionalEmail =
      Boolean(extraction.institutionalEmail) &&
      extraction.institutionalEmail.toLowerCase() !== effectiveCampusEmail.toLowerCase();
    const hasUsefulExtraction = Boolean(
      extraction.studentName ||
        extraction.identityNumber ||
        extractedNewInstitutionalEmail ||
        extraction.approvedCourses.length > 0 ||
        extraction.inProgressCourses.length > 0 ||
        extraction.carnetImageUrl ||
        extraction.art140Hours
    );

    if (
      existingCreds &&
      !anyLivePortalAuth &&
      !matchedSavedSecret &&
      !hasUsefulExtraction
    ) {
      return res.status(401).json({
        error:
          extraction.registroSync.status === 'invalid_credentials' ||
          extraction.voaeSync.status === 'invalid_credentials'
            ? 'Contraseña incorrecta para esta cuenta guardada o rechazada por Registro UNAH. Verifica tu clave oficial de Registro UNAH o la contraseña con la que creaste tu acceso en UNAH Score.'
            : 'Cuenta de UNAH o contraseña incorrecta.',
        registroRejectedPassword: extraction.registroSync.status === 'invalid_credentials',
        campusRejectedPassword: extraction.campusSync.status === 'invalid_credentials',
        registroSync: extraction.registroSync,
        campusSync: extraction.campusSync,
        voaeSync: extraction.voaeSync,
      });
    }

    if (!existingCreds && !anyLivePortalAuth && !hasUsefulExtraction) {
      if (!effectiveInputAccount && !cleanQr) {
        return res.status(400).json({
          error:
            'Para obtener tu nombre completo, historial y clases automáticamente desde Registro UNAH y Artículo 140, ingresa tu número de cuenta (11 dígitos) en lugar del correo @unah.hn (Campus Virtual usa Microsoft 365 SSO).',
          registroSync: extraction.registroSync,
          campusSync: extraction.campusSync,
          voaeSync: extraction.voaeSync,
        });
      }
      if (
        extraction.registroSync.status === 'invalid_credentials' ||
        extraction.voaeSync.status === 'invalid_credentials'
      ) {
        return res.status(401).json({
          error:
            extraction.registroSync.status === 'invalid_credentials'
              ? extraction.registroSync.message
              : extraction.voaeSync.message,
          registroRejectedPassword: extraction.registroSync.status === 'invalid_credentials',
          campusRejectedPassword: extraction.campusSync.status === 'invalid_credentials',
          registroSync: extraction.registroSync,
          campusSync: extraction.campusSync,
          voaeSync: extraction.voaeSync,
        });
      }
    }

    const bestInstEmail = pickBestInstitutionalEmail([
      extraction.institutionalEmail,
      effectiveCampusEmail,
      existingCreds?.institutionalEmail,
    ]);
    const bestIdentityNumber = pickBestIdentityNumber([
      extraction.identityNumber,
      existingCreds?.identityNumber,
    ]);

    if (resolvedAccount && (anyLivePortalAuth || hasUsefulExtraction || !existingCreds)) {
      await validateAndBindUniversityAccount({
        accountNumber: resolvedAccount,
        uid: instId,
        email: bestInstEmail || effectiveCampusEmail,
        persistBinding: Boolean(anyLivePortalAuth || hasUsefulExtraction),
      }).catch(() => undefined);
    }

    const workspaceSnap = await readInternalWorkspace(instId);
    const workspaceProfile =
      workspaceSnap?.profile && typeof workspaceSnap.profile === 'object'
        ? (workspaceSnap.profile as { displayName?: string })
        : null;
    const bestLoginStudentName = pickBestStudentName([
      extraction.studentName,
      existingCreds?.studentName,
      workspaceProfile?.displayName,
    ]);

    const { careerName: bestLoginCareer, facultyName: bestLoginFaculty } =
      resolveLinkedCareerAndFaculty({
        incomingCareer: extraction.detectedCareer,
        incomingFaculty: extraction.detectedFaculty,
        fallbackCareer: [
          existingCreds?.careerName,
          workspaceSnap?.profile && typeof workspaceSnap.profile === 'object'
            ? (workspaceSnap.profile as { careerName?: string }).careerName
            : '',
        ],
        fallbackFaculty: [
          existingCreds?.facultyName,
          workspaceSnap?.profile && typeof workspaceSnap.profile === 'object'
            ? (workspaceSnap.profile as { facultyName?: string }).facultyName
            : '',
        ],
      });

    const nowIso = new Date().toISOString();
    const verifiedRegOrVoaePass =
      extraction.registroSync.status === 'synced' || extraction.voaeSync.status === 'synced';
    await saveEncryptedUnahCredentials(instId, {
      unahUser: cleanEmail || effectiveInputAccount,
      unahPassword:
        anyLivePortalAuth || !existingCreds
          ? cleanPass
          : existingCreds?.unahPassword || cleanPass,
      registroPassword: verifiedRegOrVoaePass
        ? cleanRegPass
        : existingCreds?.registroPassword || '',
      campusUser: cleanCampusUserInput || existingCreds?.campusUser || cleanEmail || effectiveInputAccount,
      campusPassword:
        extraction.campusSync.status === 'synced'
          ? cleanCampusPass
          : existingCreds?.campusPassword || cleanCampusPass,
      accountNumber: resolvedAccount || existingCreds?.accountNumber || '',
      identityNumber: bestIdentityNumber || undefined,
      institutionalEmail: bestInstEmail || undefined,
      studentName: bestLoginStudentName || undefined,
      careerName: bestLoginCareer || undefined,
      facultyName: bestLoginFaculty || undefined,
      qrProfileUrl: extraction.qrProfileUrl || cleanQr || existingCreds?.qrProfileUrl || undefined,
      linkedAt: existingCreds?.linkedAt || nowIso,
      lastSyncAt: nowIso,
    });

    const effectiveVoaePass = cleanVoaePass || cleanRegPass || cleanPass;
    if (
      resolvedAccount &&
      effectiveVoaePass.length >= 4 &&
      (extraction.voaeLinked ||
        (extraction.registroSync.status === 'synced' &&
          extraction.voaeSync.status !== 'invalid_credentials'))
    ) {
      await saveEncryptedVoaeCredentials(instId, {
        accountNumber: resolvedAccount,
        voaePassword: effectiveVoaePass,
        linkedAt: nowIso,
        lastSyncAt: nowIso,
      });
    }

    const token = await signInstitutionalSessionToken({
      instId,
      email: bestInstEmail || effectiveCampusEmail || '',
      accountNumber: resolvedAccount || existingCreds?.accountNumber || '',
    });
    setInstitutionalCookie(req, res, token);

    return res.json({
      ...extraction,
      studentName: bestLoginStudentName,
      identityNumber: bestIdentityNumber,
      institutionalEmail: bestInstEmail,
      detectedCareer: bestLoginCareer,
      detectedFaculty: bestLoginFaculty,
      ok: true,
      linked: true,
      authKind: 'institutional',
      instId,
      institutionalToken: token,
      registroRejectedPassword: extraction.registroSync.status === 'invalid_credentials',
      campusRejectedPassword: extraction.campusSync.status === 'invalid_credentials',
      unahUserMasked: maskUsername(cleanEmail || effectiveInputAccount),
      linkedAt: existingCreds?.linkedAt || nowIso,
    });
  });

  app.post('/api/unah/qr-login', async (req, res) => {
    const {
      qrProfileUrl,
      unahUser,
      password,
      registroPassword,
      accountNumber,
      carnetImageUrl: clientCarnetImageUrl,
      existingCourses = [],
    } = (req.body || {}) as {
      qrProfileUrl?: string;
      unahUser?: string;
      password?: string;
      registroPassword?: string;
      accountNumber?: string;
      carnetImageUrl?: string;
      existingCourses?: Array<{ code: string; name: string }>;
    };

    const rawClientCarnet = String(clientCarnetImageUrl ?? '').trim();
    const safeFallbackCarnet =
      rawClientCarnet.length <= 180000 &&
      (/^https:\/\/.+/i.test(rawClientCarnet) ||
        /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawClientCarnet))
        ? rawClientCarnet
        : '';

    const cleanQr = String(qrProfileUrl ?? '').trim().slice(0, 1000);
    if (!cleanQr) {
      return res.status(400).json({ error: 'Pega el enlace o escanea tu código QR UNAH primero.' });
    }

    const cleanPass = String(password ?? '').slice(0, 160);
    const cleanRegPass = String(registroPassword || cleanPass).slice(0, 160);
    const cleanUser = String(unahUser ?? '').trim().toLowerCase().slice(0, 120);
    const cleanAccount = String(accountNumber ?? '').replace(/\D+/g, '').slice(0, 15);

    const qrInspect = await inspectQrTargetWithCreds({
      qrUrl: cleanQr,
      existingCourses,
      storedCreds:
        cleanAccount && cleanRegPass.length >= 4
          ? { accountNumber: cleanAccount, unahPassword: cleanRegPass }
          : null,
    });

    const hasExplicitCreds = Boolean(cleanUser || cleanAccount) && cleanPass.length >= 4;
    if (!qrInspect.ok && !hasExplicitCreds) {
      return res.status(qrInspect.httpStatus || 400).json({
        error: qrInspect.error || 'No se pudo validar el código QR de la UNAH.',
      });
    }

    const detectedAcct =
      qrInspect.ok &&
      qrInspect.studentAccountNumber &&
      /^\d{8,15}$/.test(qrInspect.studentAccountNumber)
        ? qrInspect.studentAccountNumber
        : cleanAccount;

    if (cleanPass.length >= 4) {
      const effectiveUser = cleanUser || detectedAcct;
      if (!effectiveUser) {
        return res.status(400).json({
          error: 'Ingresa tu número de cuenta o correo @unah.hn junto con tu contraseña.',
          detectedAccount: detectedAcct,
        });
      }
      const isEmail = /^[^\s@]+@(?:[a-z0-9-]+\.)*unah\.(?:edu\.)?hn$/i.test(effectiveUser);
      const extraction = await runUnifiedUnahExtraction({
        unahUser: effectiveUser,
        unahPassword: cleanPass,
        registroPassword: cleanRegPass,
        accountNumber: detectedAcct,
        institutionalEmail: isEmail ? effectiveUser : '',
        qrProfileUrl: qrInspect.url || cleanQr,
        existingCourses,
      });

      const anyPortalSynced =
        extraction.registroSync.status === 'synced' ||
        extraction.campusSync.status === 'synced' ||
        extraction.voaeSync.status === 'synced';

      if (
        !isEmail &&
        extraction.registroSync.status === 'invalid_credentials' &&
        !anyPortalSynced
      ) {
        return res.status(401).json({
          error:
            extraction.registroSync.message ||
            'Registro UNAH rechazó el número de cuenta o la contraseña ingresada junto al QR.',
          detectedAccount: extraction.accountNumber || detectedAcct,
          requiresPassword: true,
        });
      }

      const resolvedAccount = extraction.accountNumber || detectedAcct;
      const instId = await resolveInstitutionalId({
        accountNumber: resolvedAccount,
        email: isEmail ? effectiveUser : '',
        fallbackSeed: effectiveUser,
      });

      if (resolvedAccount && /^\d{8,15}$/.test(resolvedAccount)) {
        const acctHash = await computeAccountHmac(resolvedAccount);
        const bindings = await readAccountBindings();
        const boundOwner = bindings[acctHash];
        if (boundOwner && boundOwner.uid !== instId && !anyPortalSynced) {
          return res.status(409).json({
            error:
              'Esta cuenta universitaria ya está vinculada a otro perfil. Verifica tu contraseña oficial de Registro UNAH.',
          });
        }
      }

      const nowIso = new Date().toISOString();
      const existingCreds = await loadEncryptedUnahCredentials(instId);
      const matchedQrSecret = Boolean(
        existingCreds &&
          (matchesExistingVaultPassword(cleanPass, existingCreds) ||
            matchesExistingVaultPassword(cleanRegPass, existingCreds))
      );
      if (existingCreds && !anyPortalSynced && !matchedQrSecret) {
        return res.status(401).json({
          error:
            'Esta cuenta ya está protegida. Ingresa la contraseña correcta de Registro UNAH para acceder a su información personal.',
          detectedAccount: resolvedAccount || detectedAcct,
          requiresPassword: true,
        });
      }
      const bestQrEmail = pickBestInstitutionalEmail([
        extraction.institutionalEmail,
        qrInspect.institutionalEmail,
        isEmail ? effectiveUser : '',
        existingCreds?.institutionalEmail,
      ]);
      const bestQrDni = pickBestIdentityNumber([
        extraction.identityNumber,
        qrInspect.identityNumber,
        existingCreds?.identityNumber,
      ]);

      const bestQrStudentName = pickBestStudentName([
        extraction.studentName,
        qrInspect.studentName,
        existingCreds?.studentName,
      ]);

      await saveEncryptedUnahCredentials(instId, {
        unahUser: effectiveUser,
        unahPassword: cleanPass,
        registroPassword: cleanRegPass,
        accountNumber: resolvedAccount || existingCreds?.accountNumber || '',
        identityNumber: bestQrDni || undefined,
        institutionalEmail: bestQrEmail || undefined,
        studentName: bestQrStudentName || undefined,
        qrProfileUrl: extraction.qrProfileUrl || qrInspect.url || cleanQr,
        linkedAt: existingCreds?.linkedAt || nowIso,
        lastSyncAt: nowIso,
      });

      if (extraction.voaeLinked && resolvedAccount) {
        await saveEncryptedVoaeCredentials(instId, {
          accountNumber: resolvedAccount,
          voaePassword: cleanRegPass,
          linkedAt: nowIso,
          lastSyncAt: nowIso,
        });
      }

      const token = await signInstitutionalSessionToken({
        instId,
        email: bestQrEmail || (isEmail ? effectiveUser : existingCreds?.institutionalEmail) || '',
        accountNumber: resolvedAccount,
      });
      setInstitutionalCookie(req, res, token);

      return res.json({
        ...extraction,
        studentName: bestQrStudentName,
        identityNumber: bestQrDni,
        institutionalEmail: bestQrEmail,
        carnetImageUrl: extraction.carnetImageUrl || safeFallbackCarnet,
        ok: true,
        linked: true,
        authKind: 'institutional',
        instId,
        institutionalToken: token,
        unahUserMasked: maskUsername(effectiveUser),
        linkedAt: existingCreds?.linkedAt || nowIso,
      });
    }

    const hasPublicQrData =
      Boolean(detectedAcct) ||
      Boolean(qrInspect.studentName) ||
      Boolean(qrInspect.identityNumber) ||
      Boolean(qrInspect.institutionalEmail) ||
      Boolean(qrInspect.carnetImageUrl) ||
      Boolean(safeFallbackCarnet) ||
      qrInspect.courses.length > 0;

    if (qrInspect.requiresLogin && !hasPublicQrData) {
      return res.status(401).json({
        requiresPassword: true,
        detectedAccount: detectedAcct,
        error:
          'Este código QR solicita sesión activa en Registro UNAH. Ingresa tu cuenta/correo y contraseña UNAH abajo para vincular Registro, Campus Virtual, Art. 140 y QR automáticamente.',
      });
    }

    const instId = await resolveInstitutionalId({
      accountNumber: detectedAcct,
      fallbackSeed: qrInspect.url || cleanQr,
    });
    const [existingCreds, existingWorkspace] = await Promise.all([
      loadEncryptedUnahCredentials(instId),
      readInternalWorkspace(instId),
    ]);
    if (existingCreds || existingWorkspace) {
      return res.status(401).json({
        requiresPassword: true,
        detectedAccount: detectedAcct || existingCreds?.accountNumber || '',
        error:
          'Esta cuenta universitaria ya está vinculada en UNAH Score. Por privacidad, ingresa tu contraseña oficial de Registro UNAH para abrir tu perfil sin mezclar datos.',
      });
    }
    const nowIso = new Date().toISOString();
    const resolvedAccount = detectedAcct || '';
    const bestPublicQrEmail = pickBestInstitutionalEmail([qrInspect.institutionalEmail]);
    const bestPublicQrDni = pickBestIdentityNumber([qrInspect.identityNumber]);
    const bestPublicQrName = pickBestStudentName([qrInspect.studentName]);

    await saveEncryptedUnahCredentials(instId, {
      unahUser: resolvedAccount || 'qr_unah',
      unahPassword: '',
      accountNumber: resolvedAccount,
      identityNumber: bestPublicQrDni || undefined,
      institutionalEmail: bestPublicQrEmail || undefined,
      studentName: bestPublicQrName || undefined,
      qrProfileUrl: qrInspect.url || cleanQr,
      linkedAt: nowIso,
      lastSyncAt: nowIso,
    });

    const token = await signInstitutionalSessionToken({
      instId,
      email: bestPublicQrEmail || '',
      accountNumber: resolvedAccount,
    });
    setInstitutionalCookie(req, res, token);

    return res.json({
      ok: true,
      linked: true,
      authKind: 'institutional',
      instId,
      institutionalToken: token,
      syncedAt: nowIso,
      accountNumber: resolvedAccount,
      identityNumber: bestPublicQrDni,
      institutionalEmail: bestPublicQrEmail,
      studentName: bestPublicQrName,
      detectedCareer: qrInspect.detectedCareer || '',
      detectedFaculty: qrInspect.detectedFaculty || '',
      carnetImageUrl: qrInspect.carnetImageUrl || safeFallbackCarnet,
      qrProfileUrl: qrInspect.url || cleanQr,
      approvedCourses: [],
      inProgressCourses: qrInspect.courses,
      art140Hours: null,
      voaeLinked: false,
      voaeActivities: [],
      qrSync: {
        status: 'synced',
        message: qrInspect.message,
        url: qrInspect.url || cleanQr,
      },
    });
  });

  app.get('/api/unah/institutional-session', async (req, res) => {
    const instUser = await verifyInstitutionalSession(req);
    if (!instUser) {
      return res.json({ authenticated: false });
    }
    const [stored, localAccounts, workspace] = await Promise.all([
      loadEncryptedUnahCredentials(instUser.uid),
      readLocalAccounts(),
      readInternalWorkspace(instUser.uid),
    ]);
    const localAcc = Object.values(localAccounts).find((a) => a.uid === instUser.uid);
    const workspaceProfile =
      workspace?.profile && typeof workspace.profile === 'object'
        ? (workspace.profile as {
            displayName?: string;
            identityNumber?: string;
            institutionalEmail?: string;
          })
        : null;
    const effectiveEmail =
      pickBestInstitutionalEmail([
        stored?.institutionalEmail,
        workspaceProfile?.institutionalEmail,
        instUser.email,
        localAcc?.email,
      ]) ||
      instUser.email ||
      stored?.institutionalEmail ||
      localAcc?.email ||
      '';
    const effectiveDisplayName =
      pickBestStudentName([
        stored?.studentName,
        workspaceProfile?.displayName,
        localAcc?.displayName,
      ]) ||
      (!isPlaceholderStudentNameServer(workspaceProfile?.displayName, effectiveEmail)
        ? String(workspaceProfile?.displayName ?? '').trim()
        : !isPlaceholderStudentNameServer(localAcc?.displayName, effectiveEmail)
          ? String(localAcc?.displayName ?? '').trim()
          : '');
    const effectiveIdentityNumber = pickBestIdentityNumber([
      stored?.identityNumber,
      workspaceProfile?.identityNumber,
    ]);
    const effectiveAccount =
      sanitizeUniversityAccountNumber(stored?.accountNumber) ||
      sanitizeUniversityAccountNumber(instUser.accountNumber) ||
      '';
    const freshToken = await signInstitutionalSessionToken({
      instId: instUser.uid,
      email: effectiveEmail,
      accountNumber: effectiveAccount,
    });
    setInstitutionalCookie(req, res, freshToken);

    return res.json({
      authenticated: true,
      instId: instUser.uid,
      authToken: freshToken,
      email: effectiveEmail,
      institutionalEmail: effectiveEmail,
      identityNumber: effectiveIdentityNumber,
      displayName: effectiveDisplayName,
      accountNumber: effectiveAccount,
      unahLinked: Boolean(stored),
      unahUserMasked: stored ? maskUsername(stored.unahUser) : '',
      qrProfileUrl: stored?.qrProfileUrl || '',
      lastSyncAt: stored?.lastSyncAt || stored?.linkedAt || '',
    });
  });

  app.post('/api/unah/institutional-logout', (req, res) => {
    clearInstitutionalCookie(req, res);
    return res.json({ ok: true });
  });

  // ---------- Internal Local Accounts & Internal Workspace Persistence ----------

  app.post('/api/auth/register', async (req, res) => {
    const { displayName, usernameOrEmail, password } = (req.body || {}) as {
      displayName?: string;
      usernameOrEmail?: string;
      password?: string;
    };

    const cleanLogin = String(usernameOrEmail ?? '').trim().toLowerCase().slice(0, 120);
    const cleanName = String(displayName ?? '').trim().slice(0, 120);
    const cleanPass = String(password ?? '').slice(0, 160);

    if (!/^[a-z0-9._@+-]{3,120}$/i.test(cleanLogin)) {
      return res.status(400).json({
        error: 'Ingresa un usuario o correo electrónico válido (mínimo 3 caracteres).',
      });
    }
    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'Ingresa tu nombre completo.' });
    }
    if (cleanPass.length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }

    const registration = await withAsyncLock('local-accounts', async () => {
      const accounts = await readLocalAccounts();
      if (accounts[cleanLogin]) {
        return { duplicate: true as const };
      }

      const uid = `local_${crypto.createHash('sha256').update(`local:${cleanLogin}`).digest('hex').slice(0, 28)}`;
      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasswordScrypt(cleanPass, salt);
      const email = cleanLogin.includes('@') ? cleanLogin : '';

      accounts[cleanLogin] = {
        uid,
        username: cleanLogin,
        email,
        displayName: cleanName,
        salt,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      await writeLocalAccounts(accounts);
      return { duplicate: false as const, uid, email };
    });

    if (registration.duplicate) {
      return res.status(409).json({
        error: 'Ya existe una cuenta interna registrada con ese usuario o correo. Inicia sesión.',
      });
    }
    const { uid, email } = registration;

    const token = await signInstitutionalSessionToken({
      instId: uid,
      email: email || cleanLogin,
      accountNumber: '',
    });
    setInstitutionalCookie(req, res, token);

    return res.json({
      ok: true,
      uid,
      email: email || cleanLogin,
      displayName: cleanName,
      accountNumber: '',
      authToken: token,
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { usernameOrEmail, password } = (req.body || {}) as {
      usernameOrEmail?: string;
      password?: string;
    };

    const cleanLogin = String(usernameOrEmail ?? '').trim().toLowerCase().slice(0, 120);
    const cleanPass = String(password ?? '').slice(0, 160);

    if (!cleanLogin || cleanPass.length < 4) {
      return res.status(400).json({ error: 'Ingresa tu usuario/correo y contraseña.' });
    }

    const accounts = await readLocalAccounts();
    const record = accounts[cleanLogin];
    if (!record) {
      return res.status(401).json({ error: 'Usuario/correo o contraseña incorrectos.' });
    }

    const computed = hashPasswordScrypt(cleanPass, record.salt);
    const a = Buffer.from(computed, 'hex');
    const b = Buffer.from(record.passwordHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ error: 'Usuario/correo o contraseña incorrectos.' });
    }

    const storedCreds = await loadEncryptedUnahCredentials(record.uid);
    const acct = storedCreds?.accountNumber || '';
    const effectiveEmail = record.email || storedCreds?.institutionalEmail || record.username;

    const token = await signInstitutionalSessionToken({
      instId: record.uid,
      email: effectiveEmail,
      accountNumber: acct,
    });
    setInstitutionalCookie(req, res, token);

    return res.json({
      ok: true,
      uid: record.uid,
      email: effectiveEmail,
      displayName: record.displayName,
      accountNumber: acct,
      authToken: token,
    });
  });

  const SERVER_CANONICAL_EQ: Record<string, string> = {
    EG011: 'EQ:ESPANOL_GEN',
    EG101: 'EQ:ESPANOL_GEN',
    ES101: 'EQ:ESPANOL_GEN',
    FF101: 'EQ:FILOSOFIA_GEN',
    FI101: 'EQ:FILOSOFIA_GEN',
    FL101: 'EQ:FILOSOFIA_GEN',
    SC101: 'EQ:SOCIOLOGIA_GEN',
    CS101: 'EQ:SOCIOLOGIA_GEN',
    SO101: 'EQ:SOCIOLOGIA_GEN',
    HH101: 'EQ:HISTORIA_HON',
    HI101: 'EQ:HISTORIA_HON',
  };

  const normalizeDedupCodeServer = (raw: unknown): string => {
    const withoutSection = String(raw ?? '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\bsec(?:ci[oó]n)?\s*[:#-]?\s*[a-z0-9-]+\b/gi, ' ')
      .trim()
      .replace(/^([A-Z]{1,5}\s*-?\s*\d{2,4}[A-Z]?)[-_/\s]+(?:0\d{2,3}|\d{4}|[A-Z]\d?)$/i, '$1');
    const cleaned = withoutSection.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    return cleaned.replace(/^([A-Z]+)0+(\d{3,})$/, '$1$2');
  };

  const normalizeDedupTitleServer = (raw: unknown): string => {
    let s = String(raw ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const numMap: Record<string, string> = {
      '1': 'i',
      '2': 'ii',
      '3': 'iii',
      '4': 'iv',
      '5': 'v',
      '6': 'vi',
      '7': 'vii',
      '8': 'viii',
      '9': 'ix',
      '10': 'x',
    };
    s = s.replace(/\b(10|[1-9])\b/g, (_, d) => numMap[d] || d);
    s = s
      .replace(/\bmatematicas\b/g, 'matematica')
      .replace(/\bestadisticas\b/g, 'estadistica')
      .replace(/\blab\b/g, 'laboratorio')
      .replace(/\bing\b/g, 'ingenieria')
      .replace(/\badmon\b/g, 'administracion')
      .replace(/\bintro\b/g, 'introduccion');
    s = s.replace(/^idioma\s+/, '');
    s = s.replace(/\s+general(?:\s+(i|ii|iii))?$/, (_, r) => (r ? ` ${r}` : ''));
    return s.replace(/\s+/g, ' ').trim();
  };

  const buildServerDedupKeys = (codeVal: unknown, nameVal: unknown): string[] => {
    const ks: string[] = [];
    const nc = normalizeDedupCodeServer(codeVal);
    if (nc) {
      ks.push(`CODE:${nc}`);
      const eq = SERVER_CANONICAL_EQ[nc];
      if (eq) ks.push(eq);
    }
    const nt = normalizeDedupTitleServer(nameVal);
    if (
      nt.length >= 5 &&
      !/^(?:electiva|optativa)(?:\s+(?:i|ii|iii|iv|v|vi|vii|viii|ix|x|\d+|[a-z]))?$/i.test(nt)
    ) {
      ks.push(`TITLE:${nt}`);
    }
    return ks;
  };

  app.get('/api/internal/workspace', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const [workspace, stored, localAccounts] = await Promise.all([
      readInternalWorkspace(authUser.uid),
      loadEncryptedUnahCredentials(authUser.uid),
      readLocalAccounts(),
    ]);

    if (workspace?.profile && typeof workspace.profile === 'object') {
      const wp = workspace.profile as Record<string, unknown>;
      const localAcc = Object.values(localAccounts).find((a) => a.uid === authUser.uid);
      const effectiveUserEmail =
        pickBestInstitutionalEmail([
          stored?.institutionalEmail,
          String(wp.institutionalEmail ?? ''),
          localAcc?.email,
          authUser.email,
        ]) ||
        localAcc?.email ||
        stored?.institutionalEmail ||
        authUser.email ||
        '';
      const currentName = String(wp.displayName ?? '').trim();
      const isCurrentPlaceholder = isPlaceholderStudentNameServer(currentName, effectiveUserEmail);

      const bestName = pickBestStudentName([
        stored?.studentName,
        isCurrentPlaceholder ? '' : currentName,
        localAcc?.displayName,
      ]);

      let workspaceChanged = false;
      const currentAcctRaw = String(wp.studentAccountNumber ?? '').trim();
      const validAcct =
        sanitizeUniversityAccountNumber(stored?.accountNumber) ||
        sanitizeUniversityAccountNumber(currentAcctRaw);
      if (validAcct !== currentAcctRaw) {
        wp.studentAccountNumber = validAcct;
        workspaceChanged = true;
      }

      if (isCurrentPlaceholder) {
        wp.displayName = bestName || 'Estudiante UNAH';
      } else if (bestName && bestName !== currentName) {
        wp.displayName = bestName;
      }
      if (wp.displayName !== currentName) {
        workspaceChanged = true;
      }

      const bestDni = pickBestIdentityNumber([
        stored?.identityNumber,
        String(wp.identityNumber ?? ''),
      ]);
      if (bestDni) {
        wp.identityNumber = bestDni;
      }

      const bestEmail = pickBestInstitutionalEmail([
        stored?.institutionalEmail,
        String(wp.institutionalEmail ?? ''),
        localAcc?.email,
        authUser.email,
      ]);
      if (bestEmail) {
        wp.institutionalEmail = bestEmail;
      } else if (sanitizeExtractedInstitutionalEmail(String(wp.institutionalEmail ?? '')) === '') {
        const rawWpEmail = String(wp.institutionalEmail ?? '').trim().toLowerCase();
        if (GENERIC_UNAH_SUPPORT_EMAIL_RE.test(rawWpEmail)) {
          wp.institutionalEmail = '';
        }
      }

      const wsObj = workspace as Record<string, unknown>;
      if (Array.isArray(wsObj.courses)) {
        const seen = new Map<string, number>();
        const cleanedCourses: Array<Record<string, unknown>> = [];
        for (const rawC of wsObj.courses) {
          if (!rawC || typeof rawC !== 'object') continue;
          const c = rawC as Record<string, unknown>;
          const ks = buildServerDedupKeys(c.code, c.name);
          const dupIdx = ks.map((k) => seen.get(k)).find((idx) => idx !== undefined);
          if (dupIdx !== undefined) {
            const prev = cleanedCourses[dupIdx];
            const cGrade = Math.min(100, Math.max(0, Number(c.grade) || 0));
            const pGrade = Math.min(100, Math.max(0, Number(prev.grade) || 0));
            const cScore =
              (c.approved ? 1000 : cGrade > 0 || String(c.approvedPeriod || '').trim() ? 500 : 0) +
              cGrade;
            const pScore =
              (prev.approved
                ? 1000
                : pGrade > 0 || String(prev.approvedPeriod || '').trim()
                  ? 500
                  : 0) + pGrade;
            if (cScore > pScore) {
              cleanedCourses[dupIdx] = c;
            }
            for (const k of ks) seen.set(k, dupIdx);
            continue;
          }
          const idx = cleanedCourses.length;
          cleanedCourses.push(c);
          for (const k of ks) {
            if (!seen.has(k)) seen.set(k, idx);
          }
        }
        if (cleanedCourses.length !== wsObj.courses.length) {
          wsObj.courses = cleanedCourses;
          workspaceChanged = true;
        }
      }

      const wsCheck = wsObj.pensumCheck as Record<string, unknown> | null | undefined;
      if (wsCheck && typeof wsCheck === 'object' && Array.isArray(wsCheck.courses)) {
        const seenCopy = new Set<string>();
        const cleanedCopy = wsCheck.courses.filter((rawCc) => {
          if (!rawCc || typeof rawCc !== 'object') return false;
          const cc = rawCc as Record<string, unknown>;
          const ks = buildServerDedupKeys(cc.code, cc.name);
          if (ks.some((k) => seenCopy.has(k))) return false;
          for (const k of ks) seenCopy.add(k);
          return true;
        });
        if (cleanedCopy.length !== wsCheck.courses.length) {
          wsCheck.courses = cleanedCopy;
          workspaceChanged = true;
        }
      }

      if (workspaceChanged && workspace) {
        await writeInternalWorkspace(authUser.uid, workspace).catch(() => undefined);
      }
    }

    return res.json({ ok: true, workspace });
  });

  app.put('/api/internal/workspace', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const body = (req.body || {}) as {
      profile?: Record<string, unknown>;
      courses?: unknown[];
      plans?: unknown[];
      voaeActivities?: unknown[];
      accountStatement?: unknown[];
      pensumCheck?: Record<string, unknown> | null;
    };

    if (!body || typeof body !== 'object' || !body.profile || typeof body.profile !== 'object') {
      return res.status(400).json({ error: 'Formato de datos internos inválido.' });
    }

    const rawCourses = Array.isArray(body.courses) ? body.courses.slice(0, 350) : [];
    const rawPlans = Array.isArray(body.plans) ? body.plans.slice(0, 60) : [];
    const rawVoae = Array.isArray(body.voaeActivities) ? body.voaeActivities.slice(0, 120) : [];
    const hasAccountStatementField = Array.isArray(body.accountStatement);
    const rawAccountStatement = hasAccountStatementField ? (body.accountStatement as unknown[]).slice(0, 250) : [];
    const rawCheck = body.pensumCheck && typeof body.pensumCheck === 'object' ? body.pensumCheck : null;

    const p = body.profile;
    const rawHours = (p.art140Hours && typeof p.art140Hours === 'object'
      ? p.art140Hours
      : {}) as Record<string, unknown>;
    const clampHour = (v: unknown) => Math.min(200, Math.max(0, Math.round(Number(v) || 0)));

    const [existingWorkspace, storedCreds] = await Promise.all([
      readInternalWorkspace(authUser.uid),
      loadEncryptedUnahCredentials(authUser.uid),
    ]);
    const incomingDisplayName = String(p.displayName ?? '').trim().slice(0, 120);
    const existingProfileObj =
      existingWorkspace?.profile && typeof existingWorkspace.profile === 'object'
        ? (existingWorkspace.profile as {
            displayName?: string;
            identityNumber?: string;
            institutionalEmail?: string;
          })
        : null;
    const existingDisplayName = String(existingProfileObj?.displayName ?? '').trim();
    const resolvedInstEmail =
      pickBestInstitutionalEmail([
        String(p.institutionalEmail ?? ''),
        storedCreds?.institutionalEmail,
        existingProfileObj?.institutionalEmail,
      ]) ||
      (!GENERIC_UNAH_SUPPORT_EMAIL_RE.test(String(p.institutionalEmail ?? '').trim().toLowerCase())
        ? String(p.institutionalEmail ?? '').trim().toLowerCase().slice(0, 120)
        : '');
    const resolvedIdentity =
      pickBestIdentityNumber([
        String(p.identityNumber ?? ''),
        storedCreds?.identityNumber,
        existingProfileObj?.identityNumber,
      ]) || String(p.identityNumber ?? '').trim().slice(0, 24);
    const effectiveSaveEmail = String(resolvedInstEmail || storedCreds?.institutionalEmail || authUser.email || '');
    const incomingIsPlaceholder = isPlaceholderStudentNameServer(incomingDisplayName, effectiveSaveEmail);
    const resolvedSavedName = incomingIsPlaceholder
      ? pickBestStudentName([storedCreds?.studentName, existingDisplayName]) || 'Estudiante UNAH'
      : sanitizeExtractedStudentName(incomingDisplayName) || incomingDisplayName;

    const sanitizedPensumCheck =
      rawCheck && Array.isArray(rawCheck.courses) && rawCheck.courses.length > 0
        ? (() => {
            const seenKeys = new Set<string>();
            const dedupedCopy = rawCheck.courses
              .slice(0, 350)
              .filter((cc): cc is Record<string, unknown> => Boolean(cc && typeof cc === 'object'))
              .map((cc) => ({
                code: String(cc.code ?? '').trim().toUpperCase().slice(0, 24),
                name: String(cc.name ?? '').trim().slice(0, 160),
                uv: Math.min(12, Math.max(1, Math.round(Number(cc.uv) || 4))),
                courseType: inferCourseTypeServer(String(cc.name ?? ''), cc.courseType),
                difficulty:
                  cc.difficulty === 'facil' || cc.difficulty === 'dificil' ? cc.difficulty : 'media',
                difficultyScore: Math.min(10, Math.max(1, Math.round(Number(cc.difficultyScore) || 5))),
                difficultyReason: String(cc.difficultyReason ?? '').trim().slice(0, 280),
                prerequisites: Array.isArray(cc.prerequisites)
                  ? cc.prerequisites.map((pr) => String(pr ?? '').trim().toUpperCase().slice(0, 24)).slice(0, 12)
                  : [],
                blockOrder: Math.min(20, Math.max(0, Math.round(Number(cc.blockOrder) || 1))),
              }))
              .filter((cc) => {
                const ks = buildServerDedupKeys(cc.code, cc.name);
                if (ks.some((k) => seenKeys.has(k))) return false;
                for (const k of ks) seenKeys.add(k);
                return true;
              });
            return {
              savedAt: String(rawCheck.savedAt ?? new Date().toISOString()).slice(0, 64),
              careerName: String(rawCheck.careerName ?? p.careerName ?? 'Carrera UNAH').trim().slice(0, 160),
              facultyName: String(rawCheck.facultyName ?? p.facultyName ?? '').trim().slice(0, 120),
              courses: dedupedCopy,
            };
          })()
        : body.pensumCheck === null
          ? null
          : existingWorkspace && typeof existingWorkspace === 'object' && 'pensumCheck' in existingWorkspace
            ? (existingWorkspace as { pensumCheck?: unknown }).pensumCheck ?? null
            : null;

    const mappedCourses = rawCourses
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c) => ({
        id: String(c.id ?? '').slice(0, 64),
        ownerId: authUser.uid,
        code: String(c.code ?? '').trim().toUpperCase().slice(0, 24),
        name: String(c.name ?? '').trim().slice(0, 160),
        uv: Math.min(12, Math.max(1, Math.round(Number(c.uv) || 4))),
        courseType: inferCourseTypeServer(String(c.name ?? ''), c.courseType),
        difficulty:
          c.difficulty === 'facil' || c.difficulty === 'dificil' ? c.difficulty : 'media',
        difficultyScore: Math.min(10, Math.max(1, Math.round(Number(c.difficultyScore) || 5))),
        difficultyReason: String(c.difficultyReason ?? '').trim().slice(0, 280),
        prerequisites: Array.isArray(c.prerequisites)
          ? c.prerequisites.map((pr) => String(pr ?? '').trim().toUpperCase().slice(0, 24)).slice(0, 12)
          : [],
        blockOrder: Math.min(20, Math.max(0, Math.round(Number(c.blockOrder) || 1))),
        approved: Boolean(c.approved),
        grade: Math.min(100, Math.max(0, Math.round(Number(c.grade) || 0))),
        approvedPeriod: String(c.approvedPeriod ?? '').trim().slice(0, 48),
        campusSummary: String(c.campusSummary ?? '').trim().slice(0, 280),
        instructorName: String(c.instructorName ?? '').trim().slice(0, 120),
      }));
    const seenCourseKeys = new Map<string, number>();
    const dedupedServerCourses: typeof mappedCourses = [];
    for (const c of mappedCourses) {
      const ks = buildServerDedupKeys(c.code, c.name);
      const dupIdx = ks.map((k) => seenCourseKeys.get(k)).find((idx) => idx !== undefined);
      if (dupIdx !== undefined) {
        const prev = dedupedServerCourses[dupIdx];
        const cScore = (c.approved ? 1000 : c.grade > 0 || c.approvedPeriod ? 500 : 0) + c.grade;
        const pScore = (prev.approved ? 1000 : prev.grade > 0 || prev.approvedPeriod ? 500 : 0) + prev.grade;
        if (cScore > pScore) {
          dedupedServerCourses[dupIdx] = c;
        }
        continue;
      }
      const nextIdx = dedupedServerCourses.length;
      dedupedServerCourses.push(c);
      for (const k of ks) seenCourseKeys.set(k, nextIdx);
    }

    const sanitizedWorkspace = {
      profile: {
        uid: authUser.uid,
        displayName: resolvedSavedName,
        careerName: String(p.careerName ?? 'Carrera UNAH').trim().slice(0, 160),
        facultyName: String(p.facultyName ?? '').trim().slice(0, 120),
        facultyImageUrl: String(p.facultyImageUrl ?? '').slice(0, 75000),
        careerLogoUrl: String(p.careerLogoUrl ?? '').slice(0, 75000),
        carnetImageUrl: String(p.carnetImageUrl ?? '').slice(0, 180000),
        studentAccountNumber: sanitizeUniversityAccountNumber(String(p.studentAccountNumber ?? '')),
        identityNumber: resolvedIdentity,
        institutionalEmail: resolvedInstEmail,
        unahLinked: Boolean(p.unahLinked),
        registroLinked: Boolean(p.registroLinked),
        campusLinked: Boolean(p.campusLinked),
        unahLastSyncAt: String(p.unahLastSyncAt ?? '').slice(0, 64),
        registroLastSyncAt: String(p.registroLastSyncAt ?? '').slice(0, 64),
        campusLastSyncAt: String(p.campusLastSyncAt ?? '').slice(0, 64),
        qrProfileUrl: String(p.qrProfileUrl ?? '').trim().slice(0, 2048),
        trayectoriaAvatarMode:
          p.trayectoriaAvatarMode === 'custom' || p.trayectoriaAvatarMode === 'faculty'
            ? p.trayectoriaAvatarMode
            : 'carnet',
        trayectoriaAvatarUrl: String(p.trayectoriaAvatarUrl ?? '').slice(0, 120000),
        art140Hours: {
          cientifico: clampHour(rawHours.cientifico),
          cultural: clampHour(rawHours.cultural),
          deportivo: clampHour(rawHours.deportivo),
          social: clampHour(rawHours.social),
        },
        art140LastSyncAt: String(p.art140LastSyncAt ?? '').slice(0, 64),
        voaeLinked: Boolean(p.voaeLinked),
        autoSyncEnabled: p.autoSyncEnabled !== false,
        lastSyncSummary: String(p.lastSyncSummary ?? '').trim().slice(0, 280),
      },
      courses: dedupedServerCourses,
      plans: rawPlans
        .filter((pl): pl is Record<string, unknown> => Boolean(pl && typeof pl === 'object'))
        .map((pl) => ({
          id: String(pl.id ?? '').slice(0, 64),
          ownerId: authUser.uid,
          label: String(pl.label ?? '').trim().slice(0, 64),
          orderIndex: Math.min(50, Math.max(0, Math.round(Number(pl.orderIndex) || 0))),
          targetTotal: Math.min(12, Math.max(1, Math.round(Number(pl.targetTotal) || 4))),
          targetEasy: Math.min(12, Math.max(0, Math.round(Number(pl.targetEasy) || 0))),
          targetMedium: Math.min(12, Math.max(0, Math.round(Number(pl.targetMedium) || 0))),
          targetHard: Math.min(12, Math.max(0, Math.round(Number(pl.targetHard) || 0))),
          courseIds: Array.isArray(pl.courseIds)
            ? pl.courseIds.map((cid) => String(cid ?? '').slice(0, 64)).slice(0, 15)
            : [],
        })),
      voaeActivities: rawVoae
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .map((a) => ({
          id: String(a.id ?? '').slice(0, 64),
          ownerId: authUser.uid,
          title: String(a.title ?? '').trim().slice(0, 160),
          ambit: String(a.ambit ?? '').trim().slice(0, 64),
          hours: clampHour(a.hours),
          status: String(a.status ?? '').trim().slice(0, 48),
          date: String(a.date ?? '').trim().slice(0, 32),
        }))
        .filter((a) => isCompletedVoaeActivityServer(a)),
      accountStatement: hasAccountStatementField
        ? rawAccountStatement
            .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
            .map((entry, idx) => {
              const amountNum = Number(entry.amount);
              const safeAmount = Number.isFinite(amountNum)
                ? Math.min(500000, Math.max(0, Math.round(amountNum * 100) / 100))
                : 0;
              const cleanCodes = Array.isArray(entry.courseCodes)
                ? Array.from(
                    new Set(
                      entry.courseCodes
                        .map((code) => String(code ?? '').trim().toUpperCase().slice(0, 24))
                        .filter(Boolean)
                    )
                  ).slice(0, 20)
                : [];
              return {
                id: String(entry.id ?? `EC-${idx}`).slice(0, 64),
                ownerId: authUser.uid,
                period: String(entry.period ?? '').trim().slice(0, 48) || 'Período Actual',
                concept: String(entry.concept ?? '').trim().slice(0, 160) || 'Matrícula de clases',
                movementType:
                  entry.movementType === 'laboratorio' ||
                  entry.movementType === 'reposicion' ||
                  entry.movementType === 'reposicion_actividad' ||
                  entry.movementType === 'actividad' ||
                  entry.movementType === 'adicion_cancelacion' ||
                  entry.movementType === 'abono' ||
                  entry.movementType === 'otro'
                    ? entry.movementType
                    : 'matricula',
                amount: safeAmount,
                status:
                  entry.status === 'pendiente' || entry.status === 'exonerado'
                    ? entry.status
                    : 'pagado',
                courseCodes: cleanCodes,
                courseCount: Math.min(
                  30,
                  Math.max(cleanCodes.length, Math.round(Number(entry.courseCount) || 0))
                ),
                totalUv: Math.min(120, Math.max(0, Math.round(Number(entry.totalUv) || 0))),
                receiptNumber: String(entry.receiptNumber ?? '').trim().slice(0, 64),
                paymentBank: String(entry.paymentBank ?? '').trim().slice(0, 64),
                date: String(entry.date ?? '').trim().slice(0, 32),
                notes: String(entry.notes ?? '').trim().slice(0, 300),
                createdAt:
                  String(entry.createdAt ?? '').trim().slice(0, 64) || new Date().toISOString(),
              };
            })
        : existingWorkspace &&
            typeof existingWorkspace === 'object' &&
            Array.isArray((existingWorkspace as { accountStatement?: unknown[] }).accountStatement)
          ? (existingWorkspace as { accountStatement: unknown[] }).accountStatement
          : [],
      pensumCheck: sanitizedPensumCheck,
      updatedAt: new Date().toISOString(),
    };

    await writeInternalWorkspace(authUser.uid, sanitizedWorkspace);
    return res.json({ ok: true, updatedAt: sanitizedWorkspace.updatedAt });
  });

  app.get('/api/unah/link-status', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const stored = await loadEncryptedUnahCredentials(authUser.uid);
    if (!stored) {
      return res.json({ linked: false });
    }

    return res.json({
      linked: true,
      hasAccountNumber: /^\d{8,15}$/.test((stored.accountNumber || '').replace(/\D+/g, '')),
      hasRegistroPassword: Boolean(stored.registroPassword),
      hasCampusPassword: Boolean(stored.campusPassword),
      unahUserMasked: maskUsername(stored.unahUser),
      campusUser: stored.campusUser || '',
      campusUserMasked: stored.campusUser
        ? maskUsername(stored.campusUser)
        : maskUsername(stored.unahUser),
      accountNumber: sanitizeUniversityAccountNumber(stored.accountNumber),
      identityNumber: stored.identityNumber || '',
      institutionalEmail: stored.institutionalEmail || '',
      careerName: stored.careerName || '',
      facultyName: stored.facultyName || deriveUnahFacultyFromCareer(stored.careerName),
      qrProfileUrl: stored.qrProfileUrl || '',
      linkedAt: stored.linkedAt,
      lastSyncAt: stored.lastSyncAt || stored.linkedAt,
    });
  });

  app.post('/api/unah/link', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const {
      unahUser,
      unahPassword,
      registroPassword,
      campusUser,
      campusPassword,
      voaePassword,
      accountNumber,
      qrProfileUrl,
      existingCourses = [],
    } = req.body as {
      unahUser?: string;
      unahPassword?: string;
      registroPassword?: string;
      campusUser?: string;
      campusPassword?: string;
      voaePassword?: string;
      accountNumber?: string;
      qrProfileUrl?: string;
      existingCourses?: Array<{ code: string; name: string }>;
    };

    const existingStored = await loadEncryptedUnahCredentials(authUser.uid);
    const cleanAccount = String(accountNumber || existingStored?.accountNumber || '')
      .replace(/\D+/g, '')
      .slice(0, 15);
    const rawUser = String(unahUser ?? '').trim().slice(0, 120);
    const cleanCampusUser = String(campusUser ?? '').trim().slice(0, 120);
    const cleanUser =
      rawUser.length >= 3
        ? rawUser
        : cleanCampusUser.length >= 3
          ? cleanCampusUser
          : existingStored?.unahUser || cleanAccount;
    const effectiveCampusUser =
      cleanCampusUser.length >= 3
        ? cleanCampusUser
        : existingStored?.campusUser || cleanUser;

    const cleanRegPass = String(registroPassword ?? '').slice(0, 160);
    const cleanCampusPassInput = String(campusPassword ?? '').slice(0, 160);
    const cleanVoaePass = String(voaePassword ?? '').slice(0, 160);

    const effectiveRegPass = String(
      cleanRegPass ||
        unahPassword ||
        existingStored?.registroPassword ||
        existingStored?.unahPassword ||
        ''
    ).slice(0, 160);
    const effectiveCampusPass = String(
      cleanCampusPassInput ||
        unahPassword ||
        cleanRegPass ||
        existingStored?.campusPassword ||
        existingStored?.unahPassword ||
        ''
    ).slice(0, 160);
    const cleanPass = String(effectiveCampusPass || effectiveRegPass).slice(0, 160);
    const cleanQr = String(qrProfileUrl || existingStored?.qrProfileUrl || '').trim().slice(0, 1000);

    if (
      !/^\d{8,15}$/.test(cleanAccount) ||
      (effectiveRegPass.length < 4 && effectiveCampusPass.length < 4 && cleanVoaePass.length < 4)
    ) {
      return res.status(400).json({
        error:
          'Ingresa tu número de cuenta UNAH válido (11 dígitos) y tu contraseña de Registro o Campus Virtual UNAH.',
      });
    }

    const bindingCheck = await validateAndBindUniversityAccount({
      accountNumber: cleanAccount,
      uid: authUser.uid,
      email: authUser.email,
      persistBinding: false,
    });
    if (!bindingCheck.ok) {
      return res.status(409).json({
        error: bindingCheck.error,
        requiresAccountSwitch: true,
      });
    }

    const emailCandidate = effectiveCampusUser.includes('@')
      ? effectiveCampusUser.toLowerCase()
      : cleanUser.includes('@')
        ? cleanUser.toLowerCase()
        : existingStored?.institutionalEmail || '';
    const savedVoaeCreds = await loadEncryptedVoaeCredentials(authUser.uid);
    const extraction = await runUnifiedUnahExtraction({
      unahUser: cleanUser,
      unahPassword: cleanPass,
      registroPassword: effectiveRegPass,
      campusUser: effectiveCampusUser,
      campusPassword: effectiveCampusPass,
      accountNumber: cleanAccount,
      institutionalEmail: emailCandidate,
      qrProfileUrl: cleanQr,
      voaeAccountNumber: savedVoaeCreds?.accountNumber || cleanAccount,
      voaePassword: cleanVoaePass || savedVoaeCreds?.voaePassword || effectiveRegPass || cleanPass,
      existingCourses,
    });

    const regStatus = extraction.registroSync.status;
    const campusStatus = extraction.campusSync.status;
    const voaeStatus = extraction.voaeSync.status;
    const anyCredentialSynced =
      regStatus === 'synced' || campusStatus === 'synced' || voaeStatus === 'synced';
    const hasUsefulExtractionData = Boolean(
      extraction.studentName ||
        extraction.identityNumber ||
        extraction.institutionalEmail ||
        extraction.carnetImageUrl ||
        extraction.approvedCourses.length > 0 ||
        extraction.inProgressCourses.length > 0 ||
        extraction.art140Hours
    );

    const explicitPasswordSubmitted =
      cleanRegPass.length >= 4 || cleanVoaePass.length >= 4 || Boolean(unahPassword && unahPassword.length >= 4);
    if (
      !anyCredentialSynced &&
      (regStatus === 'invalid_credentials' || voaeStatus === 'invalid_credentials') &&
      (explicitPasswordSubmitted || (!existingStored && !hasUsefulExtractionData))
    ) {
      return res.status(401).json({
        error:
          extraction.registroSync.message ||
          extraction.voaeSync.message ||
          'Registro UNAH o Artículo 140 rechazó el número de cuenta o la contraseña ingresada. Si tu contraseña de Registro es distinta a la de Campus Virtual, ingrésala en el campo correspondiente.',
        registroRejectedPassword: regStatus === 'invalid_credentials',
        campusRejectedPassword: campusStatus === 'invalid_credentials',
        registroSync: extraction.registroSync,
        campusSync: extraction.campusSync,
        voaeSync: extraction.voaeSync,
      });
    }

    const bestLinkEmail = pickBestInstitutionalEmail([
      extraction.institutionalEmail,
      emailCandidate,
      existingStored?.institutionalEmail,
    ]);
    const bestLinkDni = pickBestIdentityNumber([
      extraction.identityNumber,
      existingStored?.identityNumber,
    ]);

    await validateAndBindUniversityAccount({
      accountNumber: cleanAccount,
      uid: authUser.uid,
      email: authUser.email,
      persistBinding: true,
    });

    const bestLinkStudentName = pickBestStudentName([
      extraction.studentName,
      existingStored?.studentName,
    ]);
    const { careerName: bestLinkCareer, facultyName: bestLinkFaculty } =
      resolveLinkedCareerAndFaculty({
        incomingCareer: extraction.detectedCareer,
        incomingFaculty: extraction.detectedFaculty,
        fallbackCareer: [existingStored?.careerName],
        fallbackFaculty: [existingStored?.facultyName],
      });

    const nowIso = new Date().toISOString();
    await saveEncryptedUnahCredentials(authUser.uid, {
      unahUser: cleanUser,
      unahPassword:
        anyCredentialSynced || !existingStored?.unahPassword
          ? cleanPass
          : existingStored.unahPassword,
      registroPassword:
        regStatus === 'synced' || !existingStored?.registroPassword
          ? effectiveRegPass
          : existingStored.registroPassword,
      campusUser: effectiveCampusUser,
      campusPassword:
        campusStatus === 'synced' || !existingStored?.campusPassword
          ? effectiveCampusPass
          : existingStored.campusPassword,
      accountNumber: cleanAccount,
      identityNumber: bestLinkDni || undefined,
      institutionalEmail: bestLinkEmail || undefined,
      studentName: bestLinkStudentName || undefined,
      careerName: bestLinkCareer || undefined,
      facultyName: bestLinkFaculty || undefined,
      qrProfileUrl: extraction.qrProfileUrl || cleanQr || existingStored?.qrProfileUrl || undefined,
      linkedAt: existingStored?.linkedAt || nowIso,
      lastSyncAt: nowIso,
    });

    if (extraction.voaeLinked || regStatus === 'synced' || cleanVoaePass.length >= 4) {
      await saveEncryptedVoaeCredentials(authUser.uid, {
        accountNumber: cleanAccount,
        voaePassword: cleanVoaePass || effectiveRegPass || cleanPass,
        linkedAt: savedVoaeCreds?.linkedAt || nowIso,
        lastSyncAt: nowIso,
      });
    }

    return res.json({
      ...extraction,
      studentName: bestLinkStudentName,
      identityNumber: bestLinkDni,
      institutionalEmail: bestLinkEmail,
      detectedCareer: bestLinkCareer,
      detectedFaculty: bestLinkFaculty,
      ok: true,
      linked: true,
      registroRejectedPassword: regStatus === 'invalid_credentials',
      campusRejectedPassword: campusStatus === 'invalid_credentials',
      unahUserMasked: maskUsername(cleanUser),
      campusUserMasked: maskUsername(effectiveCampusUser),
      linkedAt: existingStored?.linkedAt || nowIso,
    });
  });

  app.post('/api/unah/portal-extract', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const {
      accountNumber,
      registroPassword,
      campusUser,
      campusPassword,
      voaePassword,
      saveCredentials = true,
      existingCourses = [],
    } = (req.body || {}) as {
      accountNumber?: string;
      registroPassword?: string;
      campusUser?: string;
      campusPassword?: string;
      voaePassword?: string;
      saveCredentials?: boolean;
      existingCourses?: Array<{ code: string; name: string }>;
    };

    const cleanAccount = String(accountNumber ?? '').replace(/\D+/g, '').slice(0, 15);
    const cleanCampusUser = String(campusUser ?? '').trim().slice(0, 120);
    const cleanRegPass = String(registroPassword ?? '').slice(0, 160);
    const cleanCampusPass = String(campusPassword || cleanRegPass).slice(0, 160);
    const cleanVoaePass = String(voaePassword ?? '').slice(0, 160);

    const campusDigits = cleanCampusUser.replace(/\D+/g, '');
    const effectiveAccount =
      /^\d{8,15}$/.test(cleanAccount)
        ? cleanAccount
        : /^\d{8,15}$/.test(campusDigits)
          ? campusDigits
          : '';
    const effectiveCampusUser = cleanCampusUser || effectiveAccount;

    if (
      (!effectiveAccount && !effectiveCampusUser) ||
      (cleanRegPass.length < 4 && cleanCampusPass.length < 4)
    ) {
      return res.status(400).json({
        error:
          'Ingresa tu número de cuenta UNAH o usuario de Campus Virtual y tu contraseña para acceder a los portales.',
      });
    }

    if (saveCredentials && effectiveAccount) {
      const bindingCheck = await validateAndBindUniversityAccount({
        accountNumber: effectiveAccount,
        uid: authUser.uid,
        email: authUser.email,
        persistBinding: false,
      });
      if (!bindingCheck.ok) {
        return res.status(409).json({
          error: bindingCheck.error,
          requiresAccountSwitch: true,
        });
      }
    }

    const existingStored = await loadEncryptedUnahCredentials(authUser.uid);
    const savedVoaeCreds = await loadEncryptedVoaeCredentials(authUser.uid);
    const effectiveQr = String(existingStored?.qrProfileUrl || '').trim();
    const isCampusEmail = effectiveCampusUser.includes('@');

    const extraction = await runUnifiedUnahExtraction({
      unahUser: effectiveCampusUser || effectiveAccount,
      unahPassword: cleanCampusPass || cleanRegPass,
      registroPassword: cleanRegPass || cleanCampusPass,
      campusUser: effectiveCampusUser,
      campusPassword: cleanCampusPass,
      accountNumber: effectiveAccount,
      institutionalEmail: isCampusEmail
        ? effectiveCampusUser.toLowerCase()
        : existingStored?.institutionalEmail || '',
      qrProfileUrl: effectiveQr,
      voaeAccountNumber: effectiveAccount || savedVoaeCreds?.accountNumber || '',
      voaePassword: cleanVoaePass || cleanRegPass || cleanCampusPass,
      existingCourses,
    });

    const bestPortalEmail = pickBestInstitutionalEmail([
      extraction.institutionalEmail,
      isCampusEmail ? effectiveCampusUser.toLowerCase() : '',
      existingStored?.institutionalEmail,
    ]);
    const bestPortalDni = pickBestIdentityNumber([
      extraction.identityNumber,
      existingStored?.identityNumber,
    ]);

    const bestPortalStudentName = pickBestStudentName([
      extraction.studentName,
      existingStored?.studentName,
    ]);
    const { careerName: bestPortalCareer, facultyName: bestPortalFaculty } =
      resolveLinkedCareerAndFaculty({
        incomingCareer: extraction.detectedCareer,
        incomingFaculty: extraction.detectedFaculty,
        fallbackCareer: [existingStored?.careerName],
        fallbackFaculty: [existingStored?.facultyName],
      });

    const anyPortalExtractSynced =
      extraction.registroSync.status === 'synced' ||
      extraction.campusSync.status === 'synced' ||
      extraction.voaeSync.status === 'synced';
    if (
      !anyPortalExtractSynced &&
      (extraction.registroSync.status === 'invalid_credentials' ||
        extraction.voaeSync.status === 'invalid_credentials')
    ) {
      return res.status(401).json({
        error:
          extraction.registroSync.message ||
          extraction.voaeSync.message ||
          'Registro UNAH rechazó el número de cuenta o la contraseña ingresada.',
        registroRejectedPassword: extraction.registroSync.status === 'invalid_credentials',
        campusRejectedPassword: extraction.campusSync.status === 'invalid_credentials',
        registroSync: extraction.registroSync,
        campusSync: extraction.campusSync,
        voaeSync: extraction.voaeSync,
      });
    }

    if (
      saveCredentials &&
      effectiveAccount &&
      anyPortalExtractSynced
    ) {
      await validateAndBindUniversityAccount({
        accountNumber: effectiveAccount,
        uid: authUser.uid,
        email: authUser.email,
        persistBinding: true,
      }).catch(() => undefined);

      const nowIso = new Date().toISOString();
      await saveEncryptedUnahCredentials(authUser.uid, {
        unahUser: effectiveCampusUser || effectiveAccount,
        unahPassword: cleanCampusPass || cleanRegPass,
        registroPassword: cleanRegPass || cleanCampusPass,
        campusUser: effectiveCampusUser,
        campusPassword: cleanCampusPass || cleanRegPass,
        accountNumber: effectiveAccount,
        identityNumber: bestPortalDni || undefined,
        institutionalEmail: bestPortalEmail || undefined,
        studentName: bestPortalStudentName || undefined,
        careerName: bestPortalCareer || undefined,
        facultyName: bestPortalFaculty || undefined,
        qrProfileUrl: extraction.qrProfileUrl || existingStored?.qrProfileUrl,
        linkedAt: existingStored?.linkedAt || nowIso,
        lastSyncAt: nowIso,
      });

      if (extraction.voaeLinked || extraction.registroSync.status === 'synced') {
        await saveEncryptedVoaeCredentials(authUser.uid, {
          accountNumber: effectiveAccount,
          voaePassword: cleanVoaePass || cleanRegPass || cleanCampusPass,
          linkedAt: savedVoaeCreds?.linkedAt || nowIso,
          lastSyncAt: nowIso,
        });
      }
    }

    return res.json({
      ...extraction,
      studentName: bestPortalStudentName,
      identityNumber: bestPortalDni,
      institutionalEmail: bestPortalEmail,
      detectedCareer: bestPortalCareer,
      detectedFaculty: bestPortalFaculty,
      ok: true,
      linked: saveCredentials,
      registroRejectedPassword: extraction.registroSync.status === 'invalid_credentials',
      campusRejectedPassword: extraction.campusSync.status === 'invalid_credentials',
    });
  });

  const handleUnifiedSyncRoute = async (req: Request, res: Response) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const { existingCourses = [], qrProfileUrl } = (req.body || {}) as {
      existingCourses?: Array<{ code: string; name: string }>;
      qrProfileUrl?: string;
    };

    const stored = await loadEncryptedUnahCredentials(authUser.uid);
    const savedVoaeCreds = await loadEncryptedVoaeCredentials(authUser.uid);
    const effectiveQr = String(qrProfileUrl || stored?.qrProfileUrl || '').trim();

    if (!stored && !savedVoaeCreds && !effectiveQr) {
      return res.status(404).json({
        error: 'No hay una cuenta UNAH o código QR vinculado todavía en este perfil.',
        requiresLink: true,
      });
    }

    const extraction = await runUnifiedUnahExtraction({
      unahUser: stored?.unahUser || '',
      unahPassword: stored?.unahPassword || '',
      registroPassword: stored?.registroPassword || stored?.unahPassword || '',
      campusUser: stored?.campusUser || stored?.unahUser || stored?.accountNumber || '',
      campusPassword: stored?.campusPassword || stored?.unahPassword || stored?.registroPassword || '',
      accountNumber: stored?.accountNumber || savedVoaeCreds?.accountNumber || '',
      institutionalEmail: stored?.institutionalEmail || '',
      qrProfileUrl: effectiveQr,
      voaeAccountNumber: savedVoaeCreds?.accountNumber || stored?.accountNumber || '',
      voaePassword: savedVoaeCreds?.voaePassword || stored?.registroPassword || stored?.unahPassword || '',
      existingCourses,
    });

    const bestSyncEmail = pickBestInstitutionalEmail([
      extraction.institutionalEmail,
      stored?.institutionalEmail,
    ]);
    const bestSyncDni = pickBestIdentityNumber([
      extraction.identityNumber,
      stored?.identityNumber,
    ]);
    const bestSyncStudentName = pickBestStudentName([
      extraction.studentName,
      stored?.studentName,
    ]);
    const { careerName: bestSyncCareer, facultyName: bestSyncFaculty } =
      resolveLinkedCareerAndFaculty({
        incomingCareer: extraction.detectedCareer,
        incomingFaculty: extraction.detectedFaculty,
        fallbackCareer: [stored?.careerName],
        fallbackFaculty: [stored?.facultyName],
      });

    const nowIso = extraction.syncedAt;
    if (stored) {
      await saveEncryptedUnahCredentials(authUser.uid, {
        ...stored,
        accountNumber: extraction.accountNumber || stored.accountNumber,
        identityNumber: bestSyncDni || undefined,
        institutionalEmail: bestSyncEmail || undefined,
        studentName: bestSyncStudentName || undefined,
        careerName: bestSyncCareer || undefined,
        facultyName: bestSyncFaculty || undefined,
        qrProfileUrl: extraction.qrProfileUrl || stored.qrProfileUrl,
        lastSyncAt: nowIso,
      });
    }
    if (
      extraction.voaeSync.status === 'synced' &&
      extraction.art140Hours &&
      !savedVoaeCreds &&
      (extraction.accountNumber || stored?.accountNumber)
    ) {
      const effectivePass = stored?.registroPassword || stored?.unahPassword || '';
      if (effectivePass.length >= 4) {
        await saveEncryptedVoaeCredentials(authUser.uid, {
          accountNumber: extraction.accountNumber || stored?.accountNumber || '',
          voaePassword: effectivePass,
          linkedAt: nowIso,
          lastSyncAt: nowIso,
        });
      }
    }

    return res.json({
      ...extraction,
      studentName: bestSyncStudentName,
      identityNumber: bestSyncDni,
      institutionalEmail: bestSyncEmail,
      detectedCareer: bestSyncCareer,
      detectedFaculty: bestSyncFaculty,
      ok: true,
      linked: Boolean(stored),
      unahUserMasked: stored ? maskUsername(stored.unahUser) : '',
    });
  };

  app.post('/api/unah/sync', handleUnifiedSyncRoute);
  app.post('/api/unah/sync-all', handleUnifiedSyncRoute);

  app.post('/api/unah/sync-carnet', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const { qrProfileUrl } = req.body as { qrProfileUrl?: string };
    const stored = await loadEncryptedUnahCredentials(authUser.uid);

    let carnetImageUrl = '';
    let source = '';
    let detectedCareer = '';
    let detectedFaculty = '';
    const candidateNames: Array<string | undefined> = [];
    const candidateDnis: Array<string | undefined> = [];
    const candidateEmails: Array<string | undefined> = [];
    const candidateAccounts: Array<string | undefined> = [];
    const sourcesUsed: string[] = [];
    const notes: string[] = [];

    if (stored) {
      candidateNames.push(stored.studentName);
      candidateDnis.push(stored.identityNumber);
      candidateEmails.push(stored.institutionalEmail);
      candidateAccounts.push(stored.accountNumber);

      const [registroSync, campusSync] = await Promise.all([
        attemptRegistroUnahSync(
          stored.accountNumber,
          stored.registroPassword || stored.unahPassword,
          []
        ),
        attemptCampusVirtualSync(
          stored.campusUser || stored.unahUser || stored.accountNumber,
          stored.campusPassword || stored.unahPassword || stored.registroPassword || '',
          []
        ),
      ]);

      const regValid =
        !registroSync.studentAccountNumber ||
        !stored.accountNumber ||
        sanitizeUniversityAccountNumber(registroSync.studentAccountNumber) ===
          sanitizeUniversityAccountNumber(stored.accountNumber);
      if (regValid) {
        if (registroSync.studentName) candidateNames.push(registroSync.studentName);
        if (registroSync.identityNumber) candidateDnis.push(registroSync.identityNumber);
        if (registroSync.institutionalEmail) candidateEmails.push(registroSync.institutionalEmail);
        if (registroSync.studentAccountNumber) candidateAccounts.push(registroSync.studentAccountNumber);
        if (!detectedCareer && registroSync.detectedCareer) detectedCareer = registroSync.detectedCareer;
        if (!detectedFaculty && registroSync.detectedFaculty) detectedFaculty = registroSync.detectedFaculty;
        if (registroSync.status === 'synced') sourcesUsed.push('Registro UNAH');
      }

      const campusValid =
        !campusSync.studentAccountNumber ||
        !stored.accountNumber ||
        sanitizeUniversityAccountNumber(campusSync.studentAccountNumber) ===
          sanitizeUniversityAccountNumber(stored.accountNumber);
      if (campusValid) {
        if (campusSync.studentName) candidateNames.push(campusSync.studentName);
        if (campusSync.identityNumber) candidateDnis.push(campusSync.identityNumber);
        if (campusSync.institutionalEmail) candidateEmails.push(campusSync.institutionalEmail);
        if (campusSync.studentAccountNumber) candidateAccounts.push(campusSync.studentAccountNumber);
        if (!detectedCareer && campusSync.detectedCareer) detectedCareer = campusSync.detectedCareer;
        if (!detectedFaculty && campusSync.detectedFaculty) detectedFaculty = campusSync.detectedFaculty;
        if (campusSync.status === 'synced') sourcesUsed.push('Campus Virtual UNAH');
      }

      if (regValid && registroSync.carnetImageUrl) {
        carnetImageUrl = registroSync.carnetImageUrl;
        source = 'Registro UNAH';
      } else if (campusValid && campusSync.carnetImageUrl) {
        carnetImageUrl = campusSync.carnetImageUrl;
        source = 'Campus Virtual UNAH';
      } else {
        if (registroSync.message) notes.push(`Registro: ${registroSync.message}`);
        if (campusSync.message) notes.push(`Campus: ${campusSync.message}`);
      }
    }

    const cleanQr = String(qrProfileUrl || stored?.qrProfileUrl || '').trim();
    if (cleanQr) {
      try {
        const qrOutcome = await inspectQrTargetWithCreds({
          qrUrl: cleanQr,
          storedCreds: stored,
          authUser,
        });
        const qrAcct = sanitizeUniversityAccountNumber(qrOutcome.studentAccountNumber);
        const boundAcct = sanitizeUniversityAccountNumber(stored?.accountNumber);
        const qrMatchesOwner = !boundAcct || !qrAcct || qrAcct === boundAcct;
        if (qrOutcome.ok && qrMatchesOwner) {
          if (qrOutcome.studentName) candidateNames.push(qrOutcome.studentName);
          if (qrOutcome.identityNumber) candidateDnis.push(qrOutcome.identityNumber);
          if (qrOutcome.institutionalEmail) candidateEmails.push(qrOutcome.institutionalEmail);
          if (qrOutcome.studentAccountNumber) candidateAccounts.push(qrOutcome.studentAccountNumber);
          if (!detectedCareer && qrOutcome.detectedCareer) detectedCareer = qrOutcome.detectedCareer;
          if (!detectedFaculty && qrOutcome.detectedFaculty) detectedFaculty = qrOutcome.detectedFaculty;
          if (!carnetImageUrl && qrOutcome.carnetImageUrl) {
            carnetImageUrl = qrOutcome.carnetImageUrl;
            source = 'Código QR UNAH';
          }
          sourcesUsed.push('Código QR UNAH');
        }
      } catch {
        // Ignore QR fallback error
      }
    }

    if (!stored && !cleanQr) {
      return res.status(400).json({
        error:
          'Vincula tu cuenta UNAH o guarda el enlace de tu código QR UNAH para actualizar automáticamente tu carné digital.',
      });
    }

    const studentName = pickBestStudentName(candidateNames);
    const identityNumber = pickBestIdentityNumber(candidateDnis);
    const institutionalEmail = pickBestInstitutionalEmail(candidateEmails);
    const studentAccountNumber =
      candidateAccounts.map((a) => sanitizeUniversityAccountNumber(a || '')).find(Boolean) || '';

    const hasAnyCarnetData = Boolean(
      carnetImageUrl ||
        studentName ||
        identityNumber ||
        institutionalEmail ||
        studentAccountNumber ||
        detectedCareer ||
        detectedFaculty
    );

    if (stored && (studentName || identityNumber || institutionalEmail || studentAccountNumber)) {
      const nowIso = new Date().toISOString();
      await saveEncryptedUnahCredentials(authUser.uid, {
        ...stored,
        accountNumber: studentAccountNumber || stored.accountNumber,
        studentName: studentName || stored.studentName,
        identityNumber: identityNumber || stored.identityNumber,
        institutionalEmail: institutionalEmail || stored.institutionalEmail,
        lastSyncAt: nowIso,
      }).catch(() => undefined);
    }

    const finalSource = source || Array.from(new Set(sourcesUsed)).join(' · ');

    return res.json({
      ok: true,
      found: hasAnyCarnetData,
      carnetImageUrl,
      studentName,
      identityNumber,
      institutionalEmail,
      studentAccountNumber,
      detectedCareer,
      detectedFaculty,
      source: finalSource,
      syncedAt: new Date().toISOString(),
      message: carnetImageUrl
        ? `Carné digital y fotografía actualizados automáticamente desde ${finalSource || 'tus portales UNAH'}.`
        : hasAnyCarnetData
          ? `Datos del carné digital actualizados desde ${finalSource || 'tu cuenta vinculada'}.`
          : notes[0] ||
            'Los portales de la UNAH solicitaron verificación interactiva (reCAPTCHA/SSO) y no expusieron nuevos datos del carné en este momento.',
    });
  });

  // ---------- Apple Wallet (.pkpass) Signed Digital Carnet ----------

  interface AppleWalletPassPayload {
    studentName: string;
    studentAccountNumber: string;
    identityNumber: string;
    institutionalEmail: string;
    careerName: string;
    facultyName: string;
    currentPeriodLabel: string;
    thumbnailPngBase64?: string;
    createdAt: number;
    uid: string;
  }

  const appleWalletTicketStore = new Map<string, AppleWalletPassPayload>();
  const APPLE_WALLET_TICKET_TTL_MS = 2 * 60 * 1000;

  function pruneExpiredAppleWalletTickets() {
    const now = Date.now();
    for (const [key, item] of appleWalletTicketStore.entries()) {
      if (now - item.createdAt > APPLE_WALLET_TICKET_TTL_MS) {
        appleWalletTicketStore.delete(key);
      }
    }
  }

  function decodeEnvPem(raw?: string): string {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (trimmed.includes('-----BEGIN ')) {
      return trimmed.replace(/\\n/g, '\n');
    }
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
      if (decoded.includes('-----BEGIN ')) {
        return decoded.replace(/\\n/g, '\n');
      }
    } catch {
      // ignore invalid base64
    }
    return '';
  }

  function getAppleWalletConfig() {
    const passTypeIdentifier = String(process.env.APPLE_WALLET_PASS_TYPE_ID || '').trim();
    const teamIdentifier = String(process.env.APPLE_WALLET_TEAM_ID || '').trim();
    const organizationName =
      String(process.env.APPLE_WALLET_ORG_NAME || '').trim() ||
      'Universidad Nacional Autónoma de Honduras';
    const wwdr = decodeEnvPem(process.env.APPLE_WALLET_WWDR_CERT_PEM);
    const signerCert = decodeEnvPem(process.env.APPLE_WALLET_SIGNER_CERT_PEM);
    const signerKey = decodeEnvPem(process.env.APPLE_WALLET_SIGNER_KEY_PEM);
    const signerKeyPassphrase = String(process.env.APPLE_WALLET_SIGNER_KEY_PASSPHRASE || '').trim();

    const missing: string[] = [];
    if (!passTypeIdentifier) missing.push('APPLE_WALLET_PASS_TYPE_ID');
    if (!teamIdentifier) missing.push('APPLE_WALLET_TEAM_ID');
    if (!wwdr) missing.push('APPLE_WALLET_WWDR_CERT_PEM');
    if (!signerCert) missing.push('APPLE_WALLET_SIGNER_CERT_PEM');
    if (!signerKey) missing.push('APPLE_WALLET_SIGNER_KEY_PEM');

    return {
      configured: missing.length === 0,
      missing,
      passTypeIdentifier,
      teamIdentifier,
      organizationName,
      wwdr,
      signerCert,
      signerKey,
      signerKeyPassphrase: signerKeyPassphrase || undefined,
    };
  }

  function extractValidatedPngDataUrlBuffer(raw?: unknown): Buffer | null {
    if (typeof raw !== 'string') return null;
    const match = raw.trim().match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return null;
    try {
      const buf = Buffer.from(match[1], 'base64');
      // Verify PNG magic signature and cap size at 1.5 MB
      if (buf.length < 24 || buf.length > 1_500_000) return null;
      const isPng =
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47;
      return isPng ? buf : null;
    } catch {
      return null;
    }
  }

  async function buildSignedAppleWalletPass(
    payload: AppleWalletPassPayload
  ): Promise<{ buffer: Buffer; filename: string }> {
    const cfg = getAppleWalletConfig();
    if (!cfg.configured) {
      throw new Error(
        'El servidor aún no tiene configurados los certificados oficiales de Apple Developer (Pass Type ID y WWDR) para firmar archivos .pkpass.'
      );
    }

    const crestCandidates = [
      path.resolve(__dirname, 'public/assets/aistudio/UNAH-escudo_0e4d8520.png'),
      path.resolve(__dirname, 'dist/assets/aistudio/UNAH-escudo_0e4d8520.png'),
    ];
    let crestBuffer: Buffer | null = null;
    for (const candidate of crestCandidates) {
      if (fs.existsSync(candidate)) {
        crestBuffer = await fsPromises.readFile(candidate);
        break;
      }
    }
    if (!crestBuffer) {
      throw new Error('No se encontró el escudo PNG oficial de la UNAH en el servidor.');
    }

    const buffers: Record<string, Buffer> = {
      'icon.png': crestBuffer,
      'icon@2x.png': crestBuffer,
      'logo.png': crestBuffer,
      'logo@2x.png': crestBuffer,
    };

    if (payload.thumbnailPngBase64) {
      const thumbBuf = extractValidatedPngDataUrlBuffer(payload.thumbnailPngBase64);
      if (thumbBuf) {
        buffers['thumbnail.png'] = thumbBuf;
        buffers['thumbnail@2x.png'] = thumbBuf;
      }
    }

    const cleanAcct = payload.studentAccountNumber.replace(/\D+/g, '').slice(0, 15);
    const serialNumber = `unah-carnet-${cleanAcct || payload.uid.slice(0, 12)}-${crypto
      .createHash('sha256')
      .update(`${payload.uid}:${cleanAcct}`)
      .digest('hex')
      .slice(0, 10)}`;

    const genericType = new PassType('generic');
    if (payload.currentPeriodLabel) {
      genericType.headerFields.push({
        key: 'period',
        label: 'PERÍODO',
        value: payload.currentPeriodLabel.slice(0, 32),
      });
    }

    genericType.primaryFields.push({
      key: 'studentName',
      label: 'ESTUDIANTE',
      value: (payload.studentName || 'Estudiante UNAH').slice(0, 80),
    });

    genericType.secondaryFields.push({
      key: 'accountNumber',
      label: 'NO. DE CUENTA',
      value: payload.studentAccountNumber || 'No vinculada',
    });

    if (payload.identityNumber) {
      genericType.secondaryFields.push({
        key: 'identityNumber',
        label: 'IDENTIDAD',
        value: payload.identityNumber.slice(0, 24),
      });
    }

    genericType.auxiliaryFields.push({
      key: 'career',
      label: 'CARRERA',
      value: (payload.careerName || 'Carrera Universitaria').slice(0, 80),
    });

    if (payload.facultyName) {
      genericType.auxiliaryFields.push({
        key: 'faculty',
        label: 'FACULTAD',
        value: payload.facultyName.slice(0, 80),
      });
    }

    if (payload.institutionalEmail) {
      genericType.backFields.push({
        key: 'email',
        label: 'Correo Institucional',
        value: payload.institutionalEmail.slice(0, 100),
      });
    }
    genericType.backFields.push({
      key: 'institution',
      label: 'Institución',
      value: 'Universidad Nacional Autónoma de Honduras (UNAH) · DIPP',
    });
    genericType.backFields.push({
      key: 'portal',
      label: 'Servicios Estudiantiles',
      value: 'https://serviciosestudiantiles.unah.edu.hn',
    });
    genericType.backFields.push({
      key: 'notice',
      label: 'Aviso',
      value:
        'Carné estudiantil digital de uso personal e intransferible generado desde el perfil del estudiante.',
    });

    const pass = new PKPass(
      buffers,
      {
        wwdr: cfg.wwdr,
        signerCert: cfg.signerCert,
        signerKey: cfg.signerKey,
        ...(cfg.signerKeyPassphrase ? { signerKeyPassphrase: cfg.signerKeyPassphrase } : {}),
      },
      {
        serialNumber,
        description: 'Carné Estudiantil Digital UNAH',
        organizationName: cfg.organizationName,
        passTypeIdentifier: cfg.passTypeIdentifier,
        teamIdentifier: cfg.teamIdentifier,
        logoText: 'UNAH',
        foregroundColor: 'rgb(11, 15, 25)',
        backgroundColor: 'rgb(255, 210, 0)',
        labelColor: 'rgb(0, 50, 135)',
        sharingProhibited: false,
      }
    );

    pass.types.push(genericType);
    const buffer = pass.getAsBuffer();
    const filename = `carnet-unah-${cleanAcct || 'estudiante'}.pkpass`;
    return { buffer, filename };
  }

  function sanitizeAppleWalletInput(body: unknown, uid: string): AppleWalletPassPayload {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const rawAcct = String(b.studentAccountNumber || '').replace(/\D+/g, '').slice(0, 15);
    const rawThumb = typeof b.thumbnailPngDataUrl === 'string' ? b.thumbnailPngDataUrl : '';
    return {
      uid,
      studentName: String(b.studentName || 'Estudiante UNAH').trim().slice(0, 100),
      studentAccountNumber: rawAcct,
      identityNumber: String(b.identityNumber || '').trim().slice(0, 30),
      institutionalEmail: String(b.institutionalEmail || '').trim().slice(0, 120),
      careerName: String(b.careerName || 'Carrera Universitaria').trim().slice(0, 100),
      facultyName: String(b.facultyName || '').trim().slice(0, 100),
      currentPeriodLabel: String(b.currentPeriodLabel || '').trim().slice(0, 40),
      thumbnailPngBase64: extractValidatedPngDataUrlBuffer(rawThumb) ? rawThumb : undefined,
      createdAt: Date.now(),
    };
  }

  app.get('/api/carnet/apple-wallet-status', (_req, res) => {
    const cfg = getAppleWalletConfig();
    return res.json({
      configured: cfg.configured,
      missingCount: cfg.missing.length,
    });
  });

  app.post('/api/carnet/apple-wallet-ticket', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const cfg = getAppleWalletConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        configured: false,
        error:
          'El servidor aún no cuenta con los certificados oficiales de Apple Developer (Pass Type ID y WWDR) para emitir pases .pkpass nativos de Apple Wallet.',
      });
    }

    pruneExpiredAppleWalletTickets();
    const token = crypto.randomBytes(24).toString('hex');
    appleWalletTicketStore.set(token, sanitizeAppleWalletInput(req.body, authUser.uid));

    return res.json({
      ok: true,
      configured: true,
      downloadUrl: `/api/carnet/apple-wallet-pass/${token}.pkpass`,
    });
  });

  app.get('/api/carnet/apple-wallet-pass/:token.pkpass', async (req, res) => {
    pruneExpiredAppleWalletTickets();
    const token = String(req.params.token || '').trim();
    const payload = appleWalletTicketStore.get(token);
    if (!payload) {
      return res
        .status(410)
        .json({ error: 'El enlace para agregar a Apple Wallet expiró. Genera uno nuevo.' });
    }
    appleWalletTicketStore.delete(token);

    try {
      const { buffer, filename } = await buildSignedAppleWalletPass(payload);
      res.setHeader('Content-Type', 'application/vnd.apple.pkpass');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.send(buffer);
    } catch (err) {
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo generar el pase firmado para Apple Wallet.',
      });
    }
  });

  app.post('/api/carnet/apple-wallet-pass', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const cfg = getAppleWalletConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        configured: false,
        error:
          'El servidor aún no cuenta con los certificados oficiales de Apple Developer (Pass Type ID y WWDR) para emitir pases .pkpass nativos de Apple Wallet.',
      });
    }

    try {
      const payload = sanitizeAppleWalletInput(req.body, authUser.uid);
      const { buffer, filename } = await buildSignedAppleWalletPass(payload);
      res.setHeader('Content-Type', 'application/vnd.apple.pkpass');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.send(buffer);
    } catch (err) {
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo generar el pase firmado para Apple Wallet.',
      });
    }
  });

  app.delete('/api/unah/unlink', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    await Promise.all([
      deleteEncryptedUnahCredentials(authUser.uid),
      deleteEncryptedVoaeCredentials(authUser.uid),
      releaseUniversityAccountBindingForUid(authUser.uid),
    ]);
    return res.json({ ok: true, linked: false });
  });

  // ---------- Artículo 140 (VOAE - articulo140-voae.unah.edu.hn/st/activities) Direct Sync ----------

  app.post('/api/unah/sync-voae', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const { rawText, accountNumber, voaePassword } = (req.body || {}) as {
      rawText?: string;
      accountNumber?: string;
      voaePassword?: string;
    };
    const cleanInput = String(rawText ?? '').trim();
    const rawCleanAccount = String(accountNumber ?? '').replace(/\D+/g, '').slice(0, 15);
    const cleanVoaePass = String(voaePassword ?? '').slice(0, 160);
    const storedUnah = await loadEncryptedUnahCredentials(authUser.uid);
    const storedVoae = await loadEncryptedVoaeCredentials(authUser.uid);

    // 1. Direct linking & sync with https://articulo140-voae.unah.edu.hn/st/activities
    if (rawCleanAccount || cleanVoaePass) {
      const effectiveAcct =
        rawCleanAccount ||
        storedVoae?.accountNumber?.replace(/\D+/g, '') ||
        storedUnah?.accountNumber?.replace(/\D+/g, '') ||
        '';
      if (!/^\d{8,15}$/.test(effectiveAcct) || cleanVoaePass.length < 4) {
        return res.status(400).json({
          error:
            'Ingresa un número de cuenta UNAH válido (11 dígitos) y tu contraseña del portal Artículo 140.',
        });
      }

      const bindingCheck = await validateAndBindUniversityAccount({
        accountNumber: effectiveAcct,
        uid: authUser.uid,
        email: authUser.email,
        persistBinding: false,
      });
      if (!bindingCheck.ok) {
        return res.status(409).json({
          error: bindingCheck.error,
          requiresAccountSwitch: true,
        });
      }

      const tryVoaePassWithFallbacks = async (
        acct: string,
        pass: string
      ): Promise<{
        status: 'synced' | 'invalid_credentials' | 'unreachable';
        hours?: Art140HoursServer;
        activities: VoaeActivitySummary[];
        studentName?: string;
        source: string;
        registroVerified: boolean;
        message: string;
      }> => {
        const directRes = await attemptArticulo140PortalSync(acct, pass);
        const directSum = directRes.hours
          ? directRes.hours.cientifico +
            directRes.hours.cultural +
            directRes.hours.deportivo +
            directRes.hours.social
          : 0;

        if (directRes.status === 'synced' && directRes.hours && directSum > 0) {
          return {
            status: 'synced',
            hours: directRes.hours,
            activities: directRes.activities,
            studentName: directRes.studentName,
            source: 'articulo140-voae',
            registroVerified: false,
            message: directRes.message,
          };
        }

        // Check Registro UNAH Perfil & SSO handoff (serviciosestudiantiles.unah.edu.hn)
        const regSession = await attemptRegistroUnahSync(acct, pass, []);
        if (regSession.status === 'synced' && regSession.art140Hours) {
          return {
            status: 'synced',
            hours: regSession.art140Hours,
            activities:
              regSession.voaeActivities && regSession.voaeActivities.length > 0
                ? regSession.voaeActivities
                : directRes.activities,
            studentName: pickBestStudentName([regSession.studentName, directRes.studentName]),
            source:
              regSession.voaeActivities && regSession.voaeActivities.length > 0
                ? 'articulo140-voae-sso'
                : 'registro-perfil-voae',
            registroVerified: true,
            message:
              regSession.voaeActivities && regSession.voaeActivities.length > 0
                ? `Horas VOAE Artículo 140 vinculadas desde Registro UNAH (${regSession.voaeActivities.length} actividades).`
                : 'Horas VOAE del Artículo 140 vinculadas automáticamente desde tu perfil del portal de Registro UNAH.',
          };
        }

        if (directRes.status === 'synced' && directRes.hours) {
          return {
            status: 'synced',
            hours: directRes.hours,
            activities: directRes.activities,
            studentName: pickBestStudentName([regSession.studentName, directRes.studentName]),
            source: 'articulo140-voae',
            registroVerified: regSession.status === 'synced',
            message: directRes.message,
          };
        }

        if (directRes.status === 'invalid_credentials') {
          return {
            status: 'invalid_credentials',
            activities: [],
            source: 'articulo140-voae',
            registroVerified: regSession.status === 'synced',
            message: directRes.message,
          };
        }

        return {
          status: regSession.status === 'invalid_credentials' ? 'invalid_credentials' : 'unreachable',
          activities: [],
          studentName: regSession.studentName,
          source: 'registro-perfil-voae',
          registroVerified: regSession.status === 'synced',
          message: directRes.message || regSession.message,
        };
      };

      const portalRes = await tryVoaePassWithFallbacks(effectiveAcct, cleanVoaePass);
      if (portalRes.status === 'invalid_credentials') {
        return res.status(401).json({
          error: portalRes.message,
          requiresVoaeCredentials: true,
        });
      }
      if (portalRes.status !== 'synced' || !portalRes.hours) {
        return res.status(502).json({
          error: portalRes.message,
        });
      }

      await validateAndBindUniversityAccount({
        accountNumber: effectiveAcct,
        uid: authUser.uid,
        email: authUser.email,
        persistBinding: true,
      });

      const nowIso = new Date().toISOString();
      await saveEncryptedVoaeCredentials(authUser.uid, {
        accountNumber: effectiveAcct,
        voaePassword: cleanVoaePass,
        linkedAt: storedVoae?.linkedAt || nowIso,
        lastSyncAt: nowIso,
      });

      const resolvedVoaeName = pickBestStudentName([portalRes.studentName, storedUnah?.studentName]);
      if (storedUnah && (portalRes.registroVerified || resolvedVoaeName)) {
        await saveEncryptedUnahCredentials(authUser.uid, {
          ...storedUnah,
          accountNumber: effectiveAcct,
          ...(portalRes.registroVerified ? { registroPassword: cleanVoaePass } : {}),
          ...(resolvedVoaeName ? { studentName: resolvedVoaeName } : {}),
          lastSyncAt: nowIso,
        });
      }

      return res.json({
        ok: true,
        found: true,
        voaeLinked: true,
        studentName: resolvedVoaeName,
        art140Hours: portalRes.hours,
        activities: portalRes.activities,
        source: portalRes.source,
        syncedAt: nowIso,
        message: portalRes.message || `Historial Artículo 140 vinculado y actualizado automáticamente (${portalRes.activities.length} actividades detectadas).`,
      });
    }

    // 2. If student pasted constancia VOAE / HTML / text directly, parse it cleanly
    if (cleanInput.length >= 10) {
      const det = extractArt140HoursDeterministic(cleanInput);
      let hours = det.hours;
      let foundAny = det.foundAny;

      if (!foundAny && process.env.GEMINI_API_KEY) {
        try {
          const aiResp = await generateWithResilience({
            contents: `Extrae las horas acumuladas del Artículo 140 (VOAE UNAH) en sus 4 áreas oficiales (cientifico, cultural, deportivo, social) desde este texto o constancia:\n${cleanInput.slice(0, 12000)}`,
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                cientifico: { type: Type.INTEGER },
                cultural: { type: Type.INTEGER },
                deportivo: { type: Type.INTEGER },
                social: { type: Type.INTEGER },
              },
              required: ['cientifico', 'cultural', 'deportivo', 'social'],
            },
          });
          const parsed = JSON.parse((aiResp.text ?? '{}').trim()) as Partial<Art140HoursServer>;
          hours = {
            cientifico: Math.min(200, Math.max(0, Math.round(Number(parsed.cientifico) || 0))),
            cultural: Math.min(200, Math.max(0, Math.round(Number(parsed.cultural) || 0))),
            deportivo: Math.min(200, Math.max(0, Math.round(Number(parsed.deportivo) || 0))),
            social: Math.min(200, Math.max(0, Math.round(Number(parsed.social) || 0))),
          };
          foundAny =
            hours.cientifico + hours.cultural + hours.deportivo + hours.social > 0;
        } catch {
          // Keep deterministic hours
        }
      }

      return res.json({
        ok: true,
        found: foundAny,
        voaeLinked: foundAny,
        art140Hours: foundAny ? hours : null,
        activities: [],
        source: 'constancia',
        syncedAt: new Date().toISOString(),
        message: foundAny
          ? 'Horas del Artículo 140 extraídas y actualizadas desde tu constancia VOAE.'
          : 'No se detectaron horas numéricas claras por área en el texto pegado.',
      });
    }

    const sumHoursServer = (h?: Art140HoursServer | null) =>
      h ? h.cientifico + h.cultural + h.deportivo + h.social : 0;

    const mergeArt140HoursServer = (
      a?: Art140HoursServer | null,
      b?: Art140HoursServer | null
    ): Art140HoursServer | null => {
      if (!a && !b) return null;
      if (!a) return b ?? null;
      if (!b) return a;
      if (sumHoursServer(a) === 0 && sumHoursServer(b) > 0) return b;
      if (sumHoursServer(b) === 0 && sumHoursServer(a) > 0) return a;
      return {
        cientifico: Math.max(a.cientifico, b.cientifico),
        cultural: Math.max(a.cultural, b.cultural),
        deportivo: Math.max(a.deportivo, b.deportivo),
        social: Math.max(a.social, b.social),
      };
    };

    // 3. Automatic query using stored VOAE credentials, Registro Perfil, or QR
    let voaeDirectRes: Awaited<ReturnType<typeof attemptArticulo140PortalSync>> | null = null;
    if (storedVoae) {
      voaeDirectRes = await attemptArticulo140PortalSync(
        storedVoae.accountNumber,
        storedVoae.voaePassword
      );
      if (voaeDirectRes.status === 'synced' && voaeDirectRes.hours && sumHoursServer(voaeDirectRes.hours) > 0) {
        const nowIso = new Date().toISOString();
        await saveEncryptedVoaeCredentials(authUser.uid, {
          ...storedVoae,
          lastSyncAt: nowIso,
        });
        const resolvedNameDirect = pickBestStudentName([voaeDirectRes.studentName, storedUnah?.studentName]);
        if (storedUnah && resolvedNameDirect && resolvedNameDirect !== storedUnah.studentName) {
          await saveEncryptedUnahCredentials(authUser.uid, {
            ...storedUnah,
            studentName: resolvedNameDirect,
            lastSyncAt: nowIso,
          });
        }
        return res.json({
          ok: true,
          found: true,
          voaeLinked: true,
          studentName: resolvedNameDirect,
          art140Hours: voaeDirectRes.hours,
          activities: voaeDirectRes.activities,
          source: 'articulo140-voae',
          syncedAt: nowIso,
          message: `Horas y actividades actualizadas automáticamente desde articulo140-voae.unah.edu.hn (${voaeDirectRes.activities.length} actividades).`,
        });
      }
      if (voaeDirectRes.status === 'invalid_credentials' && !storedUnah) {
        return res.json({
          ok: true,
          found: false,
          voaeLinked: false,
          art140Hours: null,
          activities: [],
          requiresVoaeCredentials: true,
          source: 'articulo140-voae',
          syncedAt: new Date().toISOString(),
          message:
            'Tu contraseña guardada del portal Artículo 140 expiró o cambió. Vuelve a vincular tus credenciales de Registro UNAH o articulo140-voae.unah.edu.hn.',
        });
      }
    }

    if (!storedUnah) {
      if (voaeDirectRes?.status === 'synced' && voaeDirectRes.hours) {
        const nowIso = new Date().toISOString();
        return res.json({
          ok: true,
          found: true,
          voaeLinked: true,
          studentName: pickBestStudentName([voaeDirectRes.studentName]),
          art140Hours: voaeDirectRes.hours,
          activities: voaeDirectRes.activities,
          source: 'articulo140-voae',
          syncedAt: nowIso,
          message: `Portal Artículo 140 vinculado (${voaeDirectRes.activities.length} actividades).`,
        });
      }
      return res.status(404).json({
        error:
          'Vincula tu cuenta de Registro UNAH o del portal Artículo 140 para actualizar tus horas automáticamente.',
        requiresLink: true,
        requiresVoaeCredentials: true,
      });
    }

    const storedPasswords = Array.from(
      new Set(
        [
          storedVoae?.voaePassword || '',
          storedUnah.registroPassword || '',
          storedUnah.unahPassword || '',
          storedUnah.campusPassword || '',
        ].filter((p) => p.length >= 4)
      )
    );
    const effectiveRegPass = storedUnah.registroPassword || storedUnah.unahPassword;

    let portalFromUnah: Awaited<ReturnType<typeof attemptArticulo140PortalSync>> =
      voaeDirectRes && voaeDirectRes.status === 'synced'
        ? voaeDirectRes
        : {
            status: 'unreachable',
            activities: [],
            message: 'No se pudo consultar el portal Artículo 140.',
          };
    let winningVoaePass = storedVoae?.voaePassword || effectiveRegPass;

    if (portalFromUnah.status !== 'synced' || sumHoursServer(portalFromUnah.hours) === 0) {
      for (const candPass of storedPasswords) {
        const resVoae = await attemptArticulo140PortalSync(storedUnah.accountNumber, candPass);
        if (resVoae.status === 'synced' && resVoae.hours) {
          portalFromUnah = resVoae;
          winningVoaePass = candPass;
          if (sumHoursServer(resVoae.hours) > 0) break;
        } else if (portalFromUnah.status !== 'synced') {
          portalFromUnah = resVoae;
        }
      }
    }

    if (
      portalFromUnah.status === 'synced' &&
      portalFromUnah.hours &&
      sumHoursServer(portalFromUnah.hours) > 0
    ) {
      const nowIso = new Date().toISOString();
      await saveEncryptedVoaeCredentials(authUser.uid, {
        accountNumber: storedUnah.accountNumber,
        voaePassword: winningVoaePass,
        linkedAt: storedVoae?.linkedAt || nowIso,
        lastSyncAt: nowIso,
      });
      const resolvedNamePortal = pickBestStudentName([portalFromUnah.studentName, storedUnah.studentName]);
      if (resolvedNamePortal && resolvedNamePortal !== storedUnah.studentName) {
        await saveEncryptedUnahCredentials(authUser.uid, {
          ...storedUnah,
          studentName: resolvedNamePortal,
          lastSyncAt: nowIso,
        });
      }
      return res.json({
        ok: true,
        found: true,
        voaeLinked: true,
        studentName: resolvedNamePortal,
        art140Hours: portalFromUnah.hours,
        activities: portalFromUnah.activities,
        source: 'articulo140-voae',
        syncedAt: nowIso,
        message: `Horas del Artículo 140 actualizadas automáticamente desde articulo140-voae.unah.edu.hn (${portalFromUnah.activities.length} actividades).`,
      });
    }

    // Check Registro UNAH Perfil & VOAE SSO across all distinct stored passwords
    let registroRes: PortalSyncOutcome = {
      portal: 'registro',
      status: 'unreachable',
      message: 'No se pudo consultar el perfil de Registro UNAH.',
      courses: [],
    };
    let winningRegistroPass = effectiveRegPass;
    for (const candPass of storedPasswords) {
      const attemptReg = await attemptRegistroUnahSync(storedUnah.accountNumber, candPass, []);
      registroRes = attemptReg;
      if (attemptReg.status === 'synced') {
        winningRegistroPass = candPass;
        break;
      }
      if (attemptReg.status !== 'invalid_credentials') {
        break;
      }
    }

    let qrExtractedHours: Art140HoursServer | undefined;
    let qrExtractedActs: VoaeActivitySummary[] = [];
    if (!registroRes.art140Hours && storedUnah.qrProfileUrl) {
      try {
        const qrOutcome = await inspectQrTargetWithCreds({
          qrUrl: storedUnah.qrProfileUrl,
          storedCreds: {
            accountNumber: storedUnah.accountNumber,
            unahPassword: winningRegistroPass || effectiveRegPass,
            registroPassword: winningRegistroPass || effectiveRegPass,
          },
        });
        if (qrOutcome.ok && 'art140Hours' in qrOutcome && qrOutcome.art140Hours) {
          qrExtractedHours = qrOutcome.art140Hours;
          qrExtractedActs =
            'voaeActivities' in qrOutcome && Array.isArray(qrOutcome.voaeActivities)
              ? qrOutcome.voaeActivities
              : [];
        }
      } catch {
        // Ignore optional QR VOAE fallback
      }
    }

    const mergedHours = mergeArt140HoursServer(
      portalFromUnah.status === 'synced' ? portalFromUnah.hours : null,
      mergeArt140HoursServer(registroRes.art140Hours, qrExtractedHours)
    );
    const mergedActivities =
      portalFromUnah.status === 'synced' && portalFromUnah.activities.length > 0
        ? portalFromUnah.activities
        : registroRes.voaeActivities && registroRes.voaeActivities.length > 0
          ? registroRes.voaeActivities
          : qrExtractedActs;

    const resolvedMergedName = pickBestStudentName([
      registroRes.studentName,
      portalFromUnah.studentName,
      storedUnah.studentName,
    ]);

    if (mergedHours) {
      const nowIso = new Date().toISOString();
      await saveEncryptedVoaeCredentials(authUser.uid, {
        accountNumber: storedUnah.accountNumber,
        voaePassword: winningRegistroPass || winningVoaePass || effectiveRegPass,
        linkedAt: storedVoae?.linkedAt || nowIso,
        lastSyncAt: nowIso,
      });
      if (resolvedMergedName && resolvedMergedName !== storedUnah.studentName) {
        await saveEncryptedUnahCredentials(authUser.uid, {
          ...storedUnah,
          studentName: resolvedMergedName,
          lastSyncAt: nowIso,
        });
      }
      return res.json({
        ok: true,
        found: true,
        voaeLinked: true,
        studentName: resolvedMergedName,
        art140Hours: mergedHours,
        activities: mergedActivities,
        source:
          portalFromUnah.status === 'synced' && sumHoursServer(registroRes.art140Hours) === 0
            ? 'articulo140-voae'
            : registroRes.voaeActivities && registroRes.voaeActivities.length > 0
              ? 'articulo140-voae-sso'
              : 'registro-perfil-voae',
        syncedAt: nowIso,
        message: 'Horas VOAE del Artículo 140 vinculadas y actualizadas automáticamente desde tu perfil del portal de Registro UNAH.',
      });
    }

    return res.json({
      ok: true,
      found: false,
      voaeLinked: false,
      art140Hours: null,
      activities: [],
      requiresVoaeCredentials:
        portalFromUnah.status === 'invalid_credentials' && registroRes.status !== 'synced',
      source: 'registro-perfil-voae',
      syncedAt: new Date().toISOString(),
      message:
        portalFromUnah.status === 'invalid_credentials' && registroRes.status !== 'synced'
          ? 'Tu clave de Registro DIPP / Artículo 140 es distinta a la guardada actualmente. Usa "Vincular Historial Art. 140" e ingresa tu contraseña de Registro DIPP.'
          : registroRes.status === 'synced'
            ? 'Sesión verificada en Registro UNAH, pero no se encontraron horas VOAE publicadas automáticamente. Puedes vincular tu clave o pegar tu constancia VOAE.'
            : portalFromUnah.message || registroRes.message,
    });
  });

  // ---------- Campus Virtual Specific Course Progress & Activities Lookup ----------

  app.post('/api/unah/campus-lookup', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const { courseCode = '', courseName = '', pastedHtmlOrText = '' } = (req.body || {}) as {
      courseCode?: string;
      courseName?: string;
      pastedHtmlOrText?: string;
    };

    const cleanCode = formatStandardUnahCode(String(courseCode || ''));
    const normTarget = normalizeCourseCode(cleanCode);
    const cleanPasted = String(pastedHtmlOrText || '').trim();

    if (cleanPasted.length >= 15) {
      const details = extractCampusCourseDetails(cleanPasted);
      let finalGrade = details.grade;
      let summary = details.campusSummary;
      let instructorName = details.instructorName || '';

      if (finalGrade === 0 && process.env.GEMINI_API_KEY) {
        try {
          const aiResp = await generateWithResilience({
            contents: `Extrae únicamente el puntaje acumulado total actual (0 a 100) y el nombre del docente ("instructorName" si aparece) de la asignatura "${courseCode} ${courseName}" desde este reporte de Campus Virtual UNAH:\n${htmlToStructuredText(cleanPasted).slice(0, 14000)}`,
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                grade: { type: Type.INTEGER },
                instructorName: { type: Type.STRING },
              },
              required: ['grade'],
            },
          });
          const parsed = JSON.parse((aiResp.text ?? '{}').trim()) as {
            grade?: number;
            instructorName?: string;
          };
          finalGrade = Math.min(100, Math.max(0, Math.round(Number(parsed.grade) || 0)));
          if (finalGrade > 0) {
            summary = `Puntos acumulados en Campus Virtual: ${finalGrade}/100 pts`;
          }
          if (!instructorName && parsed.instructorName) {
            instructorName = sanitizeExtractedInstructorName(parsed.instructorName);
          }
        } catch {
          // Keep deterministic result
        }
      }

      return res.json({
        ok: true,
        found: finalGrade > 0 || Boolean(instructorName),
        courseCode: cleanCode,
        courseName: courseName || cleanCode,
        grade: finalGrade,
        activities: [],
        campusSummary: summary,
        ...(instructorName ? { instructorName } : {}),
        courseUrl: 'https://campusvirtualtrimestral.unah.edu.hn/my/',
        message:
          finalGrade > 0
            ? `Puntaje acumulado detectado para ${cleanCode}: ${finalGrade}/100 pts.`
            : `No se detectaron puntajes numéricos para ${cleanCode} en el contenido pegado.`,
      });
    }

    const stored = await loadEncryptedUnahCredentials(authUser.uid);
    if (!stored) {
      return res.json({
        ok: true,
        found: false,
        requiresLink: true,
        courseCode: cleanCode,
        courseName: courseName || cleanCode,
        grade: 0,
        activities: [],
        campusSummary: '',
        courseUrl: 'https://campusvirtualtrimestral.unah.edu.hn/my/',
        message:
          'Vincula tu cuenta institucional UNAH o pega aquí tus calificaciones del Campus Virtual para consultar el avance detallado de esta clase.',
      });
    }

    const campusRes = await attemptCampusVirtualSync(
      stored.campusUser || stored.unahUser || stored.accountNumber,
      stored.campusPassword || stored.unahPassword || stored.registroPassword || '',
      cleanCode ? [{ code: cleanCode, name: courseName || cleanCode }] : []
    );

    const matched = campusRes.courses.find(
      (c) =>
        normalizeCourseCode(c.code) === normTarget ||
        (courseName && c.name.toLowerCase().includes(courseName.toLowerCase().slice(0, 12)))
    );

    if (matched) {
      return res.json({
        ok: true,
        found: true,
        courseCode: matched.code,
        courseName: matched.name,
        grade: matched.grade,
        activities: [],
        campusSummary:
          matched.campusSummary ||
          (matched.grade > 0
            ? `Avance en Campus Virtual: ${matched.grade}%`
            : 'Matriculada en Campus Virtual sin puntaje publicado aún.'),
        ...(matched.instructorName ? { instructorName: matched.instructorName } : {}),
        courseUrl: 'https://campusvirtualtrimestral.unah.edu.hn/my/',
        message:
          matched.grade > 0
            ? `Puntaje actualizado desde Campus Virtual UNAH: ${matched.grade}%.`
            : 'Clase localizada en Campus Virtual UNAH; aún no registra puntaje publicado.',
      });
    }

    return res.json({
      ok: true,
      found: false,
      courseCode: cleanCode,
      courseName: courseName || cleanCode,
      grade: 0,
      activities: [],
      campusSummary: '',
      courseUrl: 'https://campusvirtualtrimestral.unah.edu.hn/my/',
      message:
        campusRes.status === 'synced'
          ? `No se encontró ${cleanCode} publicado todavía en Campus Virtual UNAH. Puedes abrir Campus Virtual y pegar tus calificaciones de la clase aquí.`
          : campusRes.message,
    });
  });

  // ---------- Windows 10 & Windows 11 Local .exe Installer with Setup Wizard ----------

  app.get('/api/app/windows-installer-kit', (req, res) => {
    const installerDir = path.resolve(__dirname, 'windows-installer');
    const fallbackExePath = path.resolve(installerDir, 'UNAH-Score-Setup-Windows-10-11.exe');

    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'http' ? 'http' : 'https';
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();

    const defaultOrigin = 'https://ais-pre-zsmzjhfi4oontdgzrjyh73-559643833209.us-west2.run.app';
    let appOrigin = process.env.PUBLIC_APP_URL || defaultOrigin;
    if (
      !process.env.PUBLIC_APP_URL &&
      rawHost &&
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost) &&
      !/^ais-dev-/i.test(rawHost) &&
      /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost)
    ) {
      appOrigin = `${proto}://${rawHost}`;
    }

    let serveExePath = fallbackExePath;
    const makensisBin = '/usr/bin/makensis';

    if (
      /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(appOrigin) &&
      appOrigin !== defaultOrigin &&
      fs.existsSync(makensisBin)
    ) {
      const cacheKey = crypto
        .createHash('sha256')
        .update(`${appOrigin}-nsis-v5`)
        .digest('hex')
        .slice(0, 16);
      const cacheDir = path.resolve('/tmp', 'unah-nsis-cache', cacheKey);
      const cachedExe = path.resolve(cacheDir, 'UNAH-Score-Setup-Windows-10-11.exe');

      if (!fs.existsSync(cachedExe)) {
        try {
          fs.mkdirSync(cacheDir, { recursive: true });
          for (const asset of [
            'unah-score.ico',
            'mui-welcome.bmp',
            'mui-header.bmp',
            'unah-score-setup.nsi',
          ]) {
            fs.copyFileSync(path.resolve(installerDir, asset), path.resolve(cacheDir, asset));
          }

          execFileSync(
            makensisBin,
            [`-DAPP_URL=${appOrigin}`, 'unah-score-setup.nsi'],
            { cwd: cacheDir, stdio: 'pipe' }
          );
        } catch (compileErr) {
          console.error('Error compilando instalador NSIS por origen:', compileErr);
        }
      }

      if (fs.existsSync(cachedExe)) {
        serveExePath = cachedExe;
      }
    }

    if (!fs.existsSync(serveExePath)) {
      return res.status(404).json({
        error: 'El instalador .exe de Windows 10/11 aún no ha sido compilado.',
      });
    }

    const exeBuffer = fs.readFileSync(serveExePath);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="UNAH-Score-Setup-Windows-10-11.exe"'
    );
    res.setHeader('Content-Length', String(exeBuffer.length));
    res.setHeader('Cache-Control', 'no-store, no-transform');
    return res.status(200).send(exeBuffer);
  });

  // ---------- UNAH Faculties & Logos ----------

  interface UnahFacultyRecord {
    id: string;
    name: string;
    shortName: string;
    portalUrl: string;
    imageUrl: string;
    sourceLabel: string;
    keywords: string[];
  }

  const UNAH_FACULTY_FALLBACK_CATALOG: UnahFacultyRecord[] = [
    {
      id: 'humanidades',
      name: 'Facultad de Humanidades y Artes',
      shortName: 'Humanidades y Artes',
      portalUrl: 'https://humanidades.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/humanidades.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: [
        'humanidades',
        'artes',
        'pedagogia',
        'pedagogía',
        'educacion',
        'educación',
        'letras',
        'filosofia',
        'filosofía',
        'lenguas',
        'ingles',
        'frances',
        'arquitectura',
        'musica',
        'música',
        'educacion fisica',
        'deportes',
        'unah-cortes',
        'unah cortes',
      ],
    },
    {
      id: 'ingenieria',
      name: 'Facultad de Ingeniería',
      shortName: 'Ingeniería',
      portalUrl: 'https://ingenieria.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/ingenieria.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: [
        'ingenieria',
        'ingeniería',
        'sistemas',
        'civil',
        'industrial',
        'electrica',
        'eléctrica',
        'mecanica',
        'mecánica',
        'quimica industrial',
        'agronomica',
        'software',
        'computacion',
      ],
    },
    {
      id: 'economicas',
      name: 'Facultad de Ciencias Económicas, Administrativas y Contables',
      shortName: 'Ciencias Económicas',
      portalUrl: 'https://cienciaseconomicas.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/economicas.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: [
        'economicas',
        'económicas',
        'administracion',
        'administración',
        'empresas',
        'contaduria',
        'contaduría',
        'economia',
        'economía',
        'mercadotecnia',
        'banca',
        'finanzas',
        'aduana',
        'informatica administrativa',
        'informática administrativa',
        'comercio internacional',
      ],
    },
    {
      id: 'medicas',
      name: 'Facultad de Ciencias Médicas',
      shortName: 'Ciencias Médicas',
      portalUrl: 'https://fcm.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ5IiwxXQ/FCM.jpg',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: [
        'medicas',
        'médicas',
        'medicina',
        'enfermeria',
        'enfermería',
        'nutricion',
        'nutrición',
        'fonoaudiologia',
        'radiotecnologia',
        'terapia funcional',
        'salud',
      ],
    },
    {
      id: 'juridicas',
      name: 'Facultad de Ciencias Jurídicas',
      shortName: 'Ciencias Jurídicas',
      portalUrl: 'https://cienciasjuridicas.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/juridicas.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: ['juridicas', 'jurídicas', 'derecho', 'abogacia', 'leyes'],
    },
    {
      id: 'sociales',
      name: 'Facultad de Ciencias Sociales',
      shortName: 'Ciencias Sociales',
      portalUrl: 'https://cienciassociales.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/sociales.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: [
        'sociales',
        'psicologia',
        'psicología',
        'sociologia',
        'sociología',
        'trabajo social',
        'periodismo',
        'historia',
        'antropologia',
        'desarrollo local',
      ],
    },
    {
      id: 'ciencias',
      name: 'Facultad de Ciencias',
      shortName: 'Ciencias',
      portalUrl: 'https://ciencias.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/ciencias.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: [
        'ciencias',
        'biologia',
        'biología',
        'fisica',
        'física',
        'matematica',
        'matemática',
        'microbiologia',
        'geologia',
      ],
    },
    {
      id: 'quimica',
      name: 'Facultad de Química y Farmacia',
      shortName: 'Química y Farmacia',
      portalUrl: 'https://quimica.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/quimica.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: ['quimica', 'química', 'farmacia', 'laboratorio'],
    },
    {
      id: 'odontologia',
      name: 'Facultad de Odontología',
      shortName: 'Odontología',
      portalUrl: 'https://odontologia.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/odonto.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: ['odontologia', 'odontología', 'dental', 'cirugia dental'],
    },
    {
      id: 'espaciales',
      name: 'Facultad de Ciencias Espaciales',
      shortName: 'Ciencias Espaciales',
      portalUrl: 'https://faces.unah.edu.hn',
      imageUrl:
        'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/espaciales.png',
      sourceLabel: 'Portal de Facultades UNAH',
      keywords: [
        'espaciales',
        'astronomia',
        'astronomía',
        'astrofisica',
        'ciencia y tecnologias de la informacion geografica',
        'aeronautica',
        'faces',
      ],
    },
  ];

  function normalizeSearchText(text: string): string {
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  let facultyCache: {
    expiresAt: number;
    faculties: UnahFacultyRecord[];
    registroLogoUrl: string;
    registroOnline: boolean;
    facultadesPortalOnline: boolean;
    checkedAt: string;
  } | null = null;

  async function fetchLiveUnahFaculties(forceRefresh = false) {
    if (!forceRefresh && facultyCache && Date.now() < facultyCache.expiresAt) {
      return facultyCache;
    }

    const baseCatalogByKey = new Map<string, UnahFacultyRecord>();
    for (const item of UNAH_FACULTY_FALLBACK_CATALOG) {
      baseCatalogByKey.set(normalizeSearchText(item.shortName), { ...item });
    }

    let facultadesPortalOnline = false;
    let registroOnline = false;
    let registroLogoUrl =
      'https://serviciosestudiantiles.unah.edu.hn/Content/images/logos/logo-unah.png';

    const [facultadesResp, registroResp] = await Promise.allSettled([
      fetch('https://www.unah.edu.hn/facultades', {
        method: 'GET',
        signal: AbortSignal.timeout(7000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)' },
      }),
      fetch('https://serviciosestudiantiles.unah.edu.hn/Estudiantes/HistorialEstudiante.aspx', {
        method: 'GET',
        signal: AbortSignal.timeout(7000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)' },
      }),
    ]);

    if (registroResp.status === 'fulfilled' && registroResp.value.ok) {
      registroOnline = true;
      try {
        const regHtml = await registroResp.value.text();
        const logoMatch = regHtml.match(
          /<img[^>]+src=["']([^"']*logo-unah[^"']*\.(?:png|jpg|jpeg|webp))["']/i
        );
        if (logoMatch?.[1]) {
          const rawLogo = logoMatch[1];
          registroLogoUrl = rawLogo.startsWith('http')
            ? rawLogo.replace(/^http:\/\//i, 'https://')
            : `https://serviciosestudiantiles.unah.edu.hn/${rawLogo.replace(/^\/+/, '')}`;
        }
      } catch {
        // Keep default Registro UNAH seal URL
      }
    }

    if (facultadesResp.status === 'fulfilled' && facultadesResp.value.ok) {
      try {
        const html = await facultadesResp.value.text();
        const itemRe =
          /<article[^>]*class=["'][^"']*portfolio-item[^"']*["'][^>]*>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][\s\S]*?<h3>[\s\S]*?>([^<]+)<\/a>/gi;

        let match: RegExpExecArray | null;
        let parsedCount = 0;
        while ((match = itemRe.exec(html)) !== null) {
          parsedCount += 1;
          const portalUrl = match[1].replace(/^http:\/\//i, 'https://').trim();
          const imgSrc = match[2].trim();
          const label = (match[4] || match[3] || '').replace(/\s+/g, ' ').trim();
          const imageUrl = imgSrc.startsWith('http')
            ? imgSrc.replace(/^http:\/\//i, 'https://')
            : `https://www.unah.edu.hn/${imgSrc.replace(/^\/+/, '')}`;

          const normLabel = normalizeSearchText(label);
          let matchedEntry: UnahFacultyRecord | undefined;
          for (const [key, rec] of baseCatalogByKey.entries()) {
            if (normLabel.includes(key) || key.includes(normLabel)) {
              matchedEntry = rec;
              break;
            }
          }

          if (matchedEntry) {
            matchedEntry.imageUrl = imageUrl;
            matchedEntry.portalUrl = portalUrl;
            matchedEntry.sourceLabel = 'Portal de Facultades UNAH (en vivo)';
          } else if (label) {
            baseCatalogByKey.set(normLabel, {
              id: normLabel.replace(/[^a-z0-9]+/g, '-'),
              name: label.toLowerCase().startsWith('facultad') ? label : `Facultad de ${label}`,
              shortName: label,
              portalUrl,
              imageUrl,
              sourceLabel: 'Portal de Facultades UNAH (en vivo)',
              keywords: [normLabel],
            });
          }
        }
        facultadesPortalOnline = parsedCount > 0;
      } catch {
        // Keep fallback
      }
    }

    const faculties: UnahFacultyRecord[] = [
      ...baseCatalogByKey.values(),
      {
        id: 'registro-unah',
        name: 'Sistema de Registro UNAH (Sello Institucional)',
        shortName: 'Sistema de Registro UNAH',
        portalUrl: 'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/HistorialEstudiante.aspx',
        imageUrl: registroLogoUrl,
        sourceLabel: registroOnline
          ? 'Sistema de Registro UNAH (en vivo)'
          : 'Sistema de Registro UNAH',
        keywords: ['registro', 'unah', 'sello', 'institucional', 'escudo', 'historial', 'general'],
      },
    ];

    facultyCache = {
      expiresAt: Date.now() + 15 * 60 * 1000,
      faculties,
      registroLogoUrl,
      registroOnline,
      facultadesPortalOnline,
      checkedAt: new Date().toISOString(),
    };
    return facultyCache;
  }

  function scoreFacultyMatch(faculty: UnahFacultyRecord, queryText: string): number {
    const q = normalizeSearchText(queryText);
    if (!q) return faculty.id === 'registro-unah' ? 0 : 1;

    const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
    const nameNorm = normalizeSearchText(faculty.name);
    let score = 0;

    if (nameNorm === q || faculty.keywords.some((kw) => normalizeSearchText(kw) === q)) {
      score += 100;
    }
    if (nameNorm.includes(q)) score += 60;
    for (const kw of faculty.keywords) {
      const kwNorm = normalizeSearchText(kw);
      if (q.includes(kwNorm) || kwNorm.includes(q)) score += 45;
      for (const tok of tokens) {
        if (kwNorm.includes(tok)) score += 15;
      }
    }
    for (const tok of tokens) {
      if (nameNorm.includes(tok)) score += 12;
    }
    return score;
  }

  app.get('/api/unah/faculties', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const career = String(req.query.career ?? '').trim();
      const forceRefresh = String(req.query.refresh ?? '') === '1';

      const data = await fetchLiveUnahFaculties(forceRefresh);
      const searchHint = q || career;

      const ranked = data.faculties
        .map((f) => ({ faculty: f, score: scoreFacultyMatch(f, searchHint) }))
        .sort((a, b) => b.score - a.score);

      const filtered = q
        ? ranked.filter((item) => item.score > 0).map((item) => item.faculty)
        : ranked.map((item) => item.faculty);

      const results = filtered.length > 0 ? filtered : data.faculties;

      let recommendedId: string | null = null;
      if (searchHint) {
        const bestFaculty = ranked.find(
          (item) => item.score > 0 && item.faculty.id !== 'registro-unah'
        );
        recommendedId = bestFaculty?.faculty.id ?? null;
      }

      return res.json({
        checkedAt: data.checkedAt,
        registroOnline: data.registroOnline,
        facultadesPortalOnline: data.facultadesPortalOnline,
        registroLogoUrl: data.registroLogoUrl,
        recommendedId,
        faculties: results,
      });
    } catch (error) {
      console.error('Error fetching UNAH faculties:', error);
      return res.status(500).json({
        error: 'No se pudo consultar el listado de facultades y logos de la UNAH.',
      });
    }
  });

  app.get('/api/unah/faculty-logo-image', async (req, res) => {
    try {
      const rawUrl = String(req.query.url ?? '').trim();
      if (!rawUrl) return res.status(400).json({ error: 'Falta parámetro url.' });

      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return res.status(400).json({ error: 'URL inválida.' });
      }

      const isAllowedHttpFaces =
        parsed.protocol === 'http:' && parsed.hostname.toLowerCase() === 'faces.unah.edu.hn';
      if (
        (parsed.protocol !== 'https:' && !isAllowedHttpFaces) ||
        !isAllowedUnahHost(parsed.hostname)
      ) {
        return res.status(403).json({ error: 'Dominio de imagen no permitido.' });
      }

      const upstream = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(7000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)' },
      });
      if (upstream.url) {
        const finalParsed = new URL(upstream.url);
        if (!isAllowedUnahHost(finalParsed.hostname)) {
          return res.status(403).json({ error: 'Redirección fuera del dominio UNAH.' });
        }
      }
      if (!upstream.ok) {
        return res.status(502).json({ error: 'No se pudo obtener el logo desde UNAH.' });
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      const ct = (upstream.headers.get('content-type') || '').toLowerCase();
      const detectedMime = detectRasterImageMime(buffer, ct);
      if (!detectedMime) {
        return res.status(400).json({ error: 'El recurso no es una imagen válida.' });
      }

      res.setHeader('Content-Type', detectedMime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buffer);
    } catch {
      return res.status(502).json({ error: 'Error al cargar la imagen desde UNAH.' });
    }
  });

  // ---------- Pensum Analysis (PDF, Web HTML/MHTML, UNAH URL, Imagen, CSV/TXT) ----------

  app.post('/api/pensum/analyze', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'No se encontró la clave GEMINI_API_KEY configurada en el servidor.',
        });
      }

      const { fileBase64, mimeType, rawText, sourceUrl, careerHint } = req.body as {
        fileBase64?: string;
        mimeType?: string;
        rawText?: string;
        sourceUrl?: string;
        careerHint?: string;
      };

      let fetchedWebText = '';
      if (sourceUrl && sourceUrl.trim()) {
        let parsedUrl: URL;
        try {
          parsedUrl = new URL(sourceUrl.trim());
        } catch {
          return res.status(400).json({ error: 'La URL del plan de estudios no es válida.' });
        }
        if ((parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') || !isAllowedUnahHost(parsedUrl.hostname)) {
          return res.status(403).json({
            error: 'Por seguridad, las URLs directas deben pertenecer al dominio oficial *.unah.edu.hn.',
          });
        }
        const webResp = await fetch(parsedUrl.toString(), {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)' },
        });
        if (webResp.url) {
          const finalParsed = new URL(webResp.url);
          if (!isAllowedUnahHost(finalParsed.hostname)) {
            return res.status(403).json({ error: 'La página redirigió fuera de *.unah.edu.hn.' });
          }
        }
        if (!webResp.ok) {
          return res.status(502).json({
            error: `El portal de la facultad UNAH respondió con estado HTTP ${webResp.status}. Prueba descargando el PDF o guardando la página HTML para subirla.`,
          });
        }
        const ct = (webResp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('pdf')) {
          const buf = Buffer.from(await webResp.arrayBuffer());
          fetchedWebText = '';
          // Forward inline as PDF below if small enough
          if (buf.length > 0 && buf.length < 18_000_000) {
            const response = await generateWithResilience({
              contents: {
                parts: [
                  { inlineData: { mimeType: 'application/pdf', data: buf.toString('base64') } },
                  {
                    text: `Extrae todas las asignaturas, talleres, prácticas y clases unipersonales del plan de estudios de la UNAH${careerHint ? ` (Carrera indicada: ${careerHint})` : ''}.`,
                  },
                ],
              },
              systemInstruction:
                'Extrae TODAS las asignaturas, talleres, prácticas y unipersonales del plan UNAH incluyendo courseType ("asignatura" | "taller" | "practica" | "unipersonal"), código, nombre, UV, requisitos, dificultad y bloque.',
              responseSchema: buildPensumSchema(),
            });
            return sendAnalyzedPensumResponse(response.text, careerHint, res);
          }
        } else {
          const html = (await webResp.text()).slice(0, 240000);
          fetchedWebText = htmlToStructuredText(html);
        }
      }

      if (!fileBase64 && (!rawText || !rawText.trim()) && !fetchedWebText.trim()) {
        return res.status(400).json({
          error:
            'Debes subir el PDF o archivo web guardado (.html/.htm/.mhtml), pegar el enlace de tu facultad UNAH o pegar el texto del plan de estudios.',
        });
      }

      const systemInstruction = `Eres un asesor académico experto de la Universidad Nacional Autónoma de Honduras (UNAH).
Tu tarea es extraer TODAS las unidades curriculares de un pensum o plan de estudios oficial de la UNAH, incluyendo asignaturas regulares, TALLERES, PRÁCTICAS (profesionales/docentes/laboratorio) y clases UNIPERSONALES.

Reglas estrictas:
1. Extrae cada clase, taller, práctica o unipersonal con su código oficial UNAH (ej. MM-110, IS-210, PA-221, TL-101, PP-401, UP-101), nombre completo en español, Unidades Valorativas (UV, entero 1..12), códigos de requisitos previos (array vacío si no tiene) y bloque/período sugerido (blockOrder, entero 1..20).
2. Clasifica "courseType" exactamente como uno de:
   - "taller": talleres formativos, talleres de diseño, talleres pedagógicos, etc.
   - "practica": prácticas profesionales, prácticas supervisadas, prácticas docentes o pasantías.
   - "unipersonal": clases o tutorías unipersonales, instrumento principal, estudio dirigido unipersonal.
   - "asignatura": materias teóricas o teórico-prácticas regulares.
3. Clasifica "difficulty" como "facil" (1-3), "media" (4-6) o "dificil" (7-10) con "difficultyReason" breve (máx 180 caracteres).
4. Detecta "careerName" y "facultyName" si aparecen en el documento.`;

      const combinedText = [fetchedWebText, rawText].filter(Boolean).join('\n\n');
      const promptText = `Analiza este plan de estudios oficial de la UNAH${careerHint ? ` (Carrera indicada: ${careerHint})` : ''}.
Extrae TODAS las asignaturas, talleres, prácticas y unipersonales sin omitir ninguna, con códigos, UV, requisitos, courseType, bloque sugerido y dificultad.${combinedText ? `\n\nContenido extraído del plan de estudio:\n${combinedText.slice(0, 75000)}` : ''}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (fileBase64 && mimeType) {
        const lowerMime = mimeType.toLowerCase();
        const isWebDoc =
          lowerMime === 'text/html' ||
          lowerMime === 'application/xhtml+xml' ||
          lowerMime === 'message/rfc822' ||
          lowerMime === 'application/x-mimearchive';

        const allowedBinaryMimes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

        if (isWebDoc) {
          const decodedHtml = Buffer.from(fileBase64, 'base64').toString('utf-8').slice(0, 260000);
          const cleanWebText = htmlToStructuredText(decodedHtml);
          parts.push({
            text: `${promptText}\n\nArchivo web del plan de estudios (${mimeType}):\n${cleanWebText.slice(0, 75000)}`,
          });
        } else if (lowerMime === 'text/plain' || lowerMime === 'text/csv') {
          const decodedText = Buffer.from(fileBase64, 'base64').toString('utf-8');
          parts.push({
            text: `${promptText}\n\nArchivo adjunto (${mimeType}):\n${decodedText.slice(0, 75000)}`,
          });
        } else if (allowedBinaryMimes.includes(lowerMime)) {
          parts.push({ inlineData: { mimeType: lowerMime, data: fileBase64 } });
          parts.push({ text: promptText });
        } else {
          return res.status(400).json({
            error: `Tipo de archivo no compatible (${mimeType}). Usa PDF, HTML/Web, PNG, JPG, WEBP, CSV o TXT.`,
          });
        }
      } else {
        parts.push({ text: promptText });
      }

      const response = await generateWithResilience({
        contents: { parts },
        systemInstruction,
        responseSchema: buildPensumSchema(),
      });

      return sendAnalyzedPensumResponse(response.text, careerHint, res);
    } catch (error) {
      console.error('Error analyzing pensum:', error);
      const formatted = formatGeminiError(error, 'Error interno al analizar el pensum.');
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  function buildPensumSchema() {
    return {
      type: Type.OBJECT,
      properties: {
        careerName: {
          type: Type.STRING,
          description: 'Nombre oficial de la carrera universitaria detectada.',
        },
        facultyName: {
          type: Type.STRING,
          description: 'Nombre oficial de la facultad UNAH si aparece en el documento.',
        },
        courses: {
          type: Type.ARRAY,
          description: 'Lista completa de asignaturas, talleres, prácticas y unipersonales.',
          items: {
            type: Type.OBJECT,
            properties: {
              code: { type: Type.STRING },
              name: { type: Type.STRING },
              uv: { type: Type.INTEGER },
              courseType: {
                type: Type.STRING,
                description: 'asignatura, taller, practica, o unipersonal',
              },
              difficulty: { type: Type.STRING, description: 'facil, media, o dificil' },
              difficultyScore: { type: Type.INTEGER },
              difficultyReason: { type: Type.STRING },
              prerequisites: { type: Type.ARRAY, items: { type: Type.STRING } },
              blockOrder: { type: Type.INTEGER },
            },
            required: [
              'code',
              'name',
              'uv',
              'courseType',
              'difficulty',
              'difficultyScore',
              'difficultyReason',
              'prerequisites',
              'blockOrder',
            ],
          },
        },
      },
      required: ['careerName', 'courses'],
    };
  }

  function sendAnalyzedPensumResponse(
    rawTextOutput: string | undefined,
    careerHint: string | undefined,
    res: Response
  ) {
    let rawJson = (rawTextOutput ?? '{}')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();

    let parsed: {
      careerName?: string;
      facultyName?: string;
      courses?: Array<Record<string, unknown>>;
    };
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      const startIdx = rawJson.indexOf('{');
      const endIdx = rawJson.lastIndexOf('}');
      if (startIdx >= 0 && endIdx > startIdx) {
        rawJson = rawJson.slice(startIdx, endIdx + 1);
      }
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        return res.status(422).json({
          error:
            'No se pudo interpretar automáticamente el pensum enviado. Verifica que el PDF, archivo o texto contenga la tabla de clases legible.',
        });
      }
    }

    const sanitizedCourses = (parsed.courses ?? [])
      .map((c, idx) => sanitizeAnalyzedCourse(c, idx))
      .filter((c): c is AnalyzedCourse => c !== null);

    if (sanitizedCourses.length === 0) {
      return res.status(422).json({
        error:
          'No se pudieron identificar asignaturas válidas en el documento enviado. Verifica que el PDF o página web contenga la tabla de clases del plan de estudio.',
      });
    }

    const seenParsedKeys = new Set<string>();
    const uniqueParsedCourses: AnalyzedCourse[] = [];
    for (const course of sanitizedCourses) {
      const ks = buildServerDedupKeys(course.code, course.name);
      if (ks.some((k) => seenParsedKeys.has(k))) {
        continue;
      }
      uniqueParsedCourses.push(course);
      for (const k of ks) seenParsedKeys.add(k);
    }

    return res.json({
      careerName: String(parsed.careerName || careerHint || 'Carrera UNAH').trim().slice(0, 160),
      facultyName: String(parsed.facultyName || '').trim().slice(0, 160),
      courses: uniqueParsedCourses,
    });
  }

  app.post('/api/courses/classify', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'Falta GEMINI_API_KEY en el servidor.' });
      }
      const { courses } = req.body as {
        courses?: Array<{ code: string; name: string; uv?: number }>;
      };
      if (!Array.isArray(courses) || courses.length === 0) {
        return res.status(400).json({ error: 'Se requiere al menos una asignatura para clasificar.' });
      }

      const response = await generateWithResilience({
        contents: `Clasifica estas asignaturas de la UNAH como "facil", "media" o "dificil" con difficultyScore (1-10) y difficultyReason breve en español:\n${JSON.stringify(courses.slice(0, 60))}`,
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              code: { type: Type.STRING },
              difficulty: { type: Type.STRING },
              difficultyScore: { type: Type.INTEGER },
              difficultyReason: { type: Type.STRING },
            },
            required: ['code', 'difficulty', 'difficultyScore', 'difficultyReason'],
          },
        },
      });

      const results = JSON.parse((response.text ?? '[]').trim());
      return res.json({ classifications: results });
    } catch (error) {
      console.error('Error classifying courses:', error);
      const formatted = formatGeminiError(error, 'Error al clasificar asignaturas.');
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/campus-grades/parse', async (req, res) => {
    try {
      const { fileBase64, mimeType, rawText, existingCourses = [] } = req.body as {
        fileBase64?: string;
        mimeType?: string;
        rawText?: string;
        existingCourses?: Array<{ code: string; name: string }>;
      };

      if (!fileBase64 && (!rawText || !rawText.trim())) {
        return res.status(400).json({
          error:
            'Pega la información oficial de tu Historial Académico del Sistema de Registro UNAH o Campus Virtual, o sube el archivo PDF/HTML/captura.',
        });
      }

      const textMimes = ['text/plain', 'text/csv', 'text/html', 'application/xhtml+xml'];
      let plainInputText = rawText ? rawText.slice(0, 120000) : '';
      let rawHtmlInput = '';

      if (fileBase64 && mimeType && textMimes.includes(mimeType)) {
        const decoded = Buffer.from(fileBase64, 'base64').toString('utf-8').slice(0, 180000);
        if (mimeType === 'text/html' || mimeType === 'application/xhtml+xml') {
          rawHtmlInput = decoded;
          plainInputText = htmlToStructuredText(decoded);
        } else {
          plainInputText = decoded;
        }
      }

      const looksLikeCampusDocument = (text: string, html: string) =>
        /campus\s*virtual|campusvirtual|grade\/report|reporte\s+general|total\s+del\s+curso|course\s+total|puntos?\s+acumulados?|nota\s+acumulada|moodle|calificaciones\s+del\s+curso/i.test(
          `${text}\n${html}`
        ) &&
        !/historial\s+acad[eé]mico|historialestudiante|observaci[oó]n\s+apr\b/i.test(text);

      if (plainInputText.trim()) {
        const { rows: deterministicRows, detectedCareer } = extractRegistroUnahDeterministic(
          plainInputText,
          existingCourses,
          rawHtmlInput
        );
        const extractedProfile = extractRegistroStudentProfile(
          plainInputText,
          '',
          rawHtmlInput
        );

        if (deterministicRows.length > 0) {
          const needsClassification = deterministicRows.filter(
            (r) => !r.matchedExistingCode && r.grade !== null && r.grade >= 65
          );
          const uniqueForClassify = Array.from(
            new Map(needsClassification.map((r) => [r.code, { code: r.code, name: r.name, uv: r.uv }])).values()
          );

          const diffMap = new Map<
            string,
            { difficulty: 'facil' | 'media' | 'dificil'; difficultyScore: number; difficultyReason: string }
          >();

          if (uniqueForClassify.length > 0 && process.env.GEMINI_API_KEY) {
            try {
              const classResp = await generateWithResilience({
                contents: `Clasifica estas asignaturas de la UNAH como "facil", "media" o "dificil" con difficultyScore (1-10) y difficultyReason breve en español:\n${JSON.stringify(uniqueForClassify.slice(0, 80))}`,
                responseSchema: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      code: { type: Type.STRING },
                      difficulty: { type: Type.STRING },
                      difficultyScore: { type: Type.INTEGER },
                      difficultyReason: { type: Type.STRING },
                    },
                    required: ['code', 'difficulty', 'difficultyScore', 'difficultyReason'],
                  },
                },
              });

              const classified = JSON.parse((classResp.text ?? '[]').trim()) as Array<{
                code: string;
                difficulty: string;
                difficultyScore: number;
                difficultyReason: string;
              }>;

              for (const item of classified) {
                const d = String(item.difficulty ?? 'media').toLowerCase().trim();
                const difficulty: 'facil' | 'media' | 'dificil' =
                  d === 'facil' || d === 'fácil'
                    ? 'facil'
                    : d === 'dificil' || d === 'difícil'
                      ? 'dificil'
                      : 'media';
                diffMap.set(normalizeCourseCode(item.code), {
                  difficulty,
                  difficultyScore: Math.min(10, Math.max(1, Math.round(Number(item.difficultyScore) || 5))),
                  difficultyReason: String(item.difficultyReason ?? '').trim().slice(0, 280),
                });
              }
            } catch {
              // Keep default difficulty when optional classification is unavailable
            }
          }

          const enriched = deterministicRows.map((row) => {
            const diff = diffMap.get(normalizeCourseCode(row.code));
            return {
              code: row.code,
              name: row.name,
              grade: row.grade,
              uv: row.uv,
              period: row.period,
              observation: row.observation,
              courseType: row.courseType,
              difficulty: diff?.difficulty ?? 'media',
              difficultyScore: diff?.difficultyScore ?? 5,
              difficultyReason:
                diff?.difficultyReason || 'Importada automáticamente desde Sistema de Registro UNAH.',
              matchedExistingCode: row.matchedExistingCode,
            };
          });

          const hasRegistroObs = enriched.some((r) =>
            /^(APR|RPB|NSP|ABD|EQV|SUF|REP)$/i.test(r.observation || '')
          );
          const isCampusSource = looksLikeCampusDocument(plainInputText, rawHtmlInput) && !hasRegistroObs;

          return res.json({
            source: isCampusSource ? 'campus-virtual' : 'registro-unah',
            detectedTarget: isCampusSource ? 'in_progress' : 'approved',
            studentName: extractedProfile.studentName,
            detectedCareer,
            grades: enriched,
          });
        }

        // Deterministic Campus Virtual Moodle overview parser (e.g. "CODE Nombre ... 72.5 %" or "CODE Nombre 72")
        const campusLines = plainInputText.split(/\r?\n/);
        const existingByNormDet = new Map<string, { code: string; name: string }>();
        for (const c of existingCourses) {
          existingByNormDet.set(normalizeCourseCode(c.code), c);
        }
        const campusDetMap = new Map<
          string,
          {
            code: string;
            name: string;
            grade: number | null;
            uv: number;
            period: string;
            observation: string;
            courseType: CourseType;
            difficulty: 'facil' | 'media' | 'dificil';
            difficultyScore: number;
            difficultyReason: string;
            matchedExistingCode: string;
          }
        >();
        for (const rawLine of campusLines) {
          const line = rawLine.replace(/[\t;|]+/g, '  ').trim();
          if (line.length < 6) continue;
          const cm =
            line.match(/^([A-Z]{2,6}-?\d{2,4}[A-Z]?)(?:\s*-\s*\d{3,4})?\s+([A-ZÁÉÍÓÚÑ0-9 ,./()-]{3,110}?)\s{2,}(\d{1,3}(?:[.,]\d+)?)\s*%?\s*$/i) ||
            line.match(/^([A-Z]{2,6}-?\d{2,4}[A-Z]?)(?:\s*-\s*\d{3,4})?\s+([A-ZÁÉÍÓÚÑ0-9 ,./()-]{3,110}?)\s+(\d{1,3}(?:[.,]\d+)?)\s*%\s*$/i);
          if (!cm) continue;
          const norm = normalizeCourseCode(cm[1]);
          if (campusDetMap.has(norm)) continue;
          const matched = existingByNormDet.get(norm);
          const name = (matched ? matched.name : cm[2]).replace(/\s+/g, ' ').trim().slice(0, 160);
          const numeric = Math.min(100, Math.max(0, Math.round(Number(cm[3].replace(',', '.')) || 0)));
          campusDetMap.set(norm, {
            code: matched ? matched.code : formatStandardUnahCode(cm[1]),
            name,
            grade: numeric,
            uv: 4,
            period: '',
            observation: 'CAMPUS',
            courseType: inferCourseTypeServer(name),
            difficulty: 'media',
            difficultyScore: 5,
            difficultyReason: 'Puntos acumulados sincronizados desde Campus Virtual UNAH.',
            matchedExistingCode: matched ? matched.code : '',
          });
        }
        if (campusDetMap.size > 0) {
          return res.json({
            source: 'campus-virtual',
            detectedTarget: 'in_progress',
            studentName: extractedProfile.studentName,
            detectedCareer: extractedProfile.detectedCareer || detectedCareer,
            grades: Array.from(campusDetMap.values()),
          });
        }
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'Falta GEMINI_API_KEY en el servidor.' });
      }

      const existingByNorm = new Map<string, string>();
      for (const c of existingCourses) {
        existingByNorm.set(normalizeCourseCode(c.code), c.code);
      }

      const pensumContext =
        Array.isArray(existingCourses) && existingCourses.length > 0
          ? `\n\nAsignaturas ya existentes en el pensum del estudiante (úsalas para emparejar "matchedExistingCode" cuando corresponda):\n${JSON.stringify(existingCourses.slice(0, 120))}`
          : '';

      const promptText = `Eres un extractor experto de registros académicos oficiales de la Universidad Nacional Autónoma de Honduras (UNAH).
El documento puede provenir de:
A) El Historial Académico del Sistema de Registro UNAH (/Estudiantes/HistorialEstudiante.aspx) -> documentSource = "registro-unah".
B) El reporte general de calificaciones o cuadro de puntos del Campus Virtual UNAH (/grade/report/overview/index.php o aula de curso) con los puntos acumulados de clases en curso -> documentSource = "campus-virtual".

Extrae "documentSource" ("registro-unah" o "campus-virtual"), el nombre completo del estudiante ("studentName" si aparece en el encabezado o cuerpo del documento), TODAS las asignaturas, talleres, prácticas o unipersonales encontrados con sus puntajes oficiales o puntos acumulados, UV, año en 4 dígitos ("year", ej. "2026"), período ("period", ej. "I PAC", "II PAC" o "III PAC") y carrera detectada.${pensumContext}

Reglas:
1. Limpia el código oficial UNAH quitando números de sección como "-1400".
2. Si coincide con una asignatura del pensum, pon el código exacto en "matchedExistingCode".
3. Convierte la calificación o puntaje acumulado a número 0..100 (-1 si no tiene puntaje aún).
4. Siempre incluye el año de 4 dígitos de la columna AÑO en "year" y combínalo con el período si aparece.
5. Si proviene de Campus Virtual (sin observación oficial APR/RPB/NSP de Registro), usa documentSource="campus-virtual" y observation="CAMPUS".
6. Clasifica "courseType" ("asignatura", "taller", "practica", "unipersonal") y dificultad.
7. Si el documento muestra el nombre del estudiante o alumno, devuélvelo completo en "studentName".${plainInputText ? `\n\nContenido oficial:\n${plainInputText.slice(0, 80000)}` : ''}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (fileBase64 && mimeType && !textMimes.includes(mimeType)) {
        parts.push({ inlineData: { mimeType, data: fileBase64 } });
        parts.push({ text: promptText });
      } else {
        parts.push({ text: promptText });
      }

      const response = await generateWithResilience({
        contents: { parts },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            documentSource: { type: Type.STRING },
            studentName: { type: Type.STRING },
            detectedCareer: { type: Type.STRING },
            grades: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  code: { type: Type.STRING },
                  name: { type: Type.STRING },
                  grade: { type: Type.NUMBER },
                  uv: { type: Type.INTEGER },
                  year: { type: Type.STRING },
                  period: { type: Type.STRING },
                  observation: { type: Type.STRING },
                  courseType: { type: Type.STRING },
                  difficulty: { type: Type.STRING },
                  difficultyScore: { type: Type.INTEGER },
                  difficultyReason: { type: Type.STRING },
                  matchedExistingCode: { type: Type.STRING },
                },
                required: [
                  'code',
                  'name',
                  'grade',
                  'uv',
                  'period',
                  'observation',
                  'difficulty',
                  'difficultyScore',
                  'difficultyReason',
                  'matchedExistingCode',
                ],
              },
            },
          },
          required: ['detectedCareer', 'grades'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        documentSource?: string;
        studentName?: string;
        detectedCareer?: string;
        grades?: Array<Record<string, unknown>>;
      };

      const sanitized = (parsed.grades ?? [])
        .map((item) => {
          const rawCode = String(item.code ?? '').trim().toUpperCase().slice(0, 24);
          const name = String(item.name ?? '').trim().slice(0, 160);
          if (rawCode.length < 2 || name.length < 2) return null;

          const matchedByNorm = existingByNorm.get(normalizeCourseCode(rawCode)) || '';
          const matchedExistingCode =
            String(item.matchedExistingCode ?? '').trim().toUpperCase().slice(0, 24) || matchedByNorm;
          const code = matchedExistingCode || formatStandardUnahCode(rawCode);

          const rawGrade = Number(item.grade);
          const hasGrade = !Number.isNaN(rawGrade) && rawGrade >= 0;
          const grade = hasGrade ? Math.min(100, Math.max(0, Math.round(rawGrade))) : null;

          const diffRaw = String(item.difficulty ?? 'media').toLowerCase().trim();
          const difficulty: 'facil' | 'media' | 'dificil' =
            diffRaw === 'facil' || diffRaw === 'fácil'
              ? 'facil'
              : diffRaw === 'dificil' || diffRaw === 'difícil'
                ? 'dificil'
                : 'media';

          return {
            code,
            name,
            grade,
            uv: Math.min(12, Math.max(1, Math.round(Number(item.uv) || 4))),
            period: formatCoursePeriodWithYear(
              String(item.period ?? ''),
              typeof item.year === 'string' ? item.year : ''
            ),
            observation: String(item.observation ?? '').trim().toUpperCase().slice(0, 24),
            courseType: inferCourseTypeServer(name, item.courseType),
            difficulty,
            difficultyScore: Math.min(10, Math.max(1, Math.round(Number(item.difficultyScore) || 5))),
            difficultyReason: String(item.difficultyReason ?? '').trim().slice(0, 280),
            matchedExistingCode,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (sanitized.length === 0) {
        return res.status(422).json({
          error:
            'No se encontraron asignaturas o calificaciones válidas en el documento oficial.',
        });
      }

      const textProfileFallback = plainInputText.trim()
        ? extractRegistroStudentProfile(plainInputText, '', rawHtmlInput).studentName
        : '';

      const rawDocSource = String(parsed.documentSource ?? '').toLowerCase();
      const hasRegistroObs = sanitized.some((r) =>
        /^(APR|RPB|NSP|ABD|EQV|SUF|REP)$/i.test(r.observation || '')
      );
      const isCampusDoc =
        rawDocSource.includes('campus') ||
        (!hasRegistroObs &&
          (looksLikeCampusDocument(plainInputText, rawHtmlInput) ||
            sanitized.every((r) => !r.observation || r.observation === 'CAMPUS' || r.observation === 'EN_CURSO')));

      return res.json({
        source: isCampusDoc ? 'campus-virtual' : 'registro-unah',
        detectedTarget: isCampusDoc ? 'in_progress' : 'approved',
        studentName: pickBestStudentName([String(parsed.studentName ?? ''), textProfileFallback]),
        detectedCareer: String(parsed.detectedCareer ?? '').trim().slice(0, 160),
        grades: sanitized,
      });
    } catch (error) {
      console.error('Error parsing Campus Virtual / Historial grades:', error);
      const formatted = formatGeminiError(error, 'Error al procesar las calificaciones.');
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/qr/decode', async (req, res) => {
    try {
      const { fileBase64, mimeType } = req.body as {
        fileBase64?: string;
        mimeType?: string;
      };
      if (!fileBase64 || typeof fileBase64 !== 'string') {
        return res.status(400).json({ error: 'Se requiere una imagen del código QR.' });
      }
      if (!process.env.GEMINI_API_KEY) {
        return res.status(422).json({
          error:
            'No se pudo decodificar el código QR localmente. Asegúrate de que la captura esté nítida y sin recortar.',
        });
      }

      const safeMime =
        mimeType && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(mimeType) ? mimeType : 'image/png';

      const response = await generateWithResilience({
        contents: {
          parts: [
            { inlineData: { mimeType: safeMime, data: fileBase64 } },
            {
              text: 'Lee el contenido exacto codificado dentro del código QR presente en esta imagen (normalmente una URL de verificación UNAH o datos de Forma 03 / perfil estudiantil). Devuelve únicamente el texto o URL en "decodedText".',
            },
          ],
        },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            decodedText: { type: Type.STRING },
          },
          required: ['decodedText'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as { decodedText?: string };
      const decodedText = String(parsed.decodedText ?? '').trim();

      if (!decodedText) {
        return res.status(422).json({
          error:
            'No se pudo leer ningún código QR en la imagen. Acerca o recorta mejor el cuadro del QR e intenta de nuevo.',
        });
      }
      return res.json({ decodedText });
    } catch (error) {
      console.error('Error decoding QR image:', error);
      const formatted = formatGeminiError(error, 'No se pudo leer el código QR de la imagen.');
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/unah/qr-inspect', async (req, res) => {
    try {
      const {
        qrUrl,
        qrImageBase64,
        qrImageMimeType,
        existingCourses = [],
      } = req.body as {
        qrUrl?: string;
        qrImageBase64?: string;
        qrImageMimeType?: string;
        existingCourses?: Array<{ code: string; name: string }>;
      };

      const verifiedUser = await verifyAnyAuthenticatedUser(req);
      const storedCreds =
        verifiedUser && verifiedUser.emailVerified
          ? await loadEncryptedUnahCredentials(verifiedUser.uid)
          : null;

      const outcome = await inspectQrTargetWithCreds({
        qrUrl: String(qrUrl ?? ''),
        qrImageBase64: typeof qrImageBase64 === 'string' ? qrImageBase64 : '',
        qrImageMimeType: typeof qrImageMimeType === 'string' ? qrImageMimeType : '',
        existingCourses,
        storedCreds,
        authUser: verifiedUser,
      });

      if (!outcome.ok) {
        return res.status(outcome.httpStatus || 400).json({
          error: outcome.error || 'No se pudo consultar el enlace del código QR.',
          ...(outcome.requiresAccountSwitch ? { requiresAccountSwitch: true } : {}),
        });
      }

      if (verifiedUser && verifiedUser.emailVerified && storedCreds) {
        const bestName = pickBestStudentName([outcome.studentName, storedCreds.studentName]);
        const bestDni = pickBestIdentityNumber([
          outcome.identityNumber,
          storedCreds.identityNumber,
        ]);
        const bestEmail = pickBestInstitutionalEmail([
          outcome.institutionalEmail,
          storedCreds.institutionalEmail,
        ]);
        const nextAcct = outcome.studentAccountNumber || storedCreds.accountNumber;
        const nextQrUrl = outcome.url || storedCreds.qrProfileUrl;
        if (
          (bestName && bestName !== storedCreds.studentName) ||
          (bestDni && bestDni !== storedCreds.identityNumber) ||
          (bestEmail && bestEmail !== storedCreds.institutionalEmail) ||
          (nextQrUrl && nextQrUrl !== storedCreds.qrProfileUrl) ||
          (nextAcct && nextAcct !== storedCreds.accountNumber)
        ) {
          await saveEncryptedUnahCredentials(verifiedUser.uid, {
            ...storedCreds,
            accountNumber: nextAcct,
            identityNumber: bestDni || undefined,
            institutionalEmail: bestEmail || undefined,
            studentName: bestName || undefined,
            qrProfileUrl: nextQrUrl,
            lastSyncAt: new Date().toISOString(),
          }).catch(() => undefined);
        }
      }

      return res.json({
        ok: true,
        requiresLogin: outcome.requiresLogin,
        unreachable: outcome.unreachable,
        authenticatedViaRegistro: outcome.authenticatedViaRegistro,
        url: outcome.url,
        studentName: outcome.studentName,
        identityNumber: outcome.identityNumber,
        institutionalEmail: outcome.institutionalEmail,
        studentAccountNumber: outcome.studentAccountNumber,
        detectedCareer: outcome.detectedCareer,
        detectedFaculty: outcome.detectedFaculty,
        carnetImageUrl: outcome.carnetImageUrl,
        courses: outcome.courses,
        message: outcome.message,
      });
    } catch (error) {
      console.error('Error inspecting UNAH QR URL:', error);
      return res.status(500).json({ error: 'No se pudo consultar el enlace del código QR.' });
    }
  });

  app.post('/api/unah/carnet-extract', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    try {
      const { imageBase64: rawInput, mimeType: rawMimeInput } = (req.body || {}) as {
        imageBase64?: string;
        mimeType?: string;
      };

      let imageBase64 = String(rawInput ?? '').trim();
      let mimeType = String(rawMimeInput ?? '').trim().toLowerCase();

      const dataUrlMatch = imageBase64.match(
        /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i
      );
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1].toLowerCase();
        imageBase64 = dataUrlMatch[2].replace(/\s+/g, '');
      }

      if (!/^image\/(png|jpeg|jpg|webp|gif)$/.test(mimeType)) {
        mimeType = 'image/jpeg';
      }
      if (mimeType === 'image/jpg') {
        mimeType = 'image/jpeg';
      }

      if (imageBase64.length < 200 || imageBase64.length >= 4_500_000) {
        return res.status(400).json({
          error: 'Imagen del carnet o credencial inválida o demasiado pesada.',
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.json({
          ok: true,
          found: false,
          studentName: '',
          identityNumber: '',
          institutionalEmail: '',
          studentAccountNumber: '',
          detectedCareer: '',
          detectedFaculty: '',
        });
      }

      const aiResp = await generateWithResilience({
        contents: {
          parts: [
            { inlineData: { mimeType, data: imageBase64 } },
            {
              text: 'Esta imagen corresponde a un Carnet o Credencial Universitaria de la UNAH (o constancia estudiantil). Extrae únicamente los datos impresos visibles con claridad: nombre completo del estudiante ("studentName"), número de identidad / DNI hondureño de 13 dígitos ("identityNumber"), correo institucional personal @unah.hn o @unah.edu.hn ("institutionalEmail", nunca correos genéricos de soporte), número de cuenta universitaria de 11 dígitos ("studentAccountNumber"), carrera ("detectedCareer") y facultad o centro ("detectedFaculty"). Si algún campo no es visible en la credencial, déjalo vacío.',
            },
          ],
        },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            studentName: { type: Type.STRING },
            identityNumber: { type: Type.STRING },
            institutionalEmail: { type: Type.STRING },
            studentAccountNumber: { type: Type.STRING },
            detectedCareer: { type: Type.STRING },
            detectedFaculty: { type: Type.STRING },
          },
          required: [
            'studentName',
            'identityNumber',
            'institutionalEmail',
            'studentAccountNumber',
            'detectedCareer',
            'detectedFaculty',
          ],
        },
      });

      const parsed = JSON.parse((aiResp.text ?? '{}').trim()) as {
        studentName?: string;
        identityNumber?: string;
        institutionalEmail?: string;
        studentAccountNumber?: string;
        detectedCareer?: string;
        detectedFaculty?: string;
      };

      const studentName = sanitizeExtractedStudentName(parsed.studentName || '');
      const identityNumber = sanitizeExtractedIdentityNumber(parsed.identityNumber || '');
      const institutionalEmail = sanitizeExtractedInstitutionalEmail(parsed.institutionalEmail || '');
      const rawAcct = String(parsed.studentAccountNumber ?? '').replace(/\D+/g, '');
      const studentAccountNumber = /^\d{8,15}$/.test(rawAcct) ? rawAcct : '';
      const detectedCareer = String(parsed.detectedCareer ?? '').trim().slice(0, 160);
      const detectedFaculty = String(parsed.detectedFaculty ?? '').trim().slice(0, 120);

      const stored = await loadEncryptedUnahCredentials(authUser.uid);
      if (stored && (studentName || identityNumber || institutionalEmail || studentAccountNumber)) {
        const nextName = pickBestStudentName([studentName, stored.studentName]);
        const nextDni = pickBestIdentityNumber([identityNumber, stored.identityNumber]);
        const nextEmail = pickBestInstitutionalEmail([institutionalEmail, stored.institutionalEmail]);
        const nextAcct = studentAccountNumber || stored.accountNumber;
        if (
          nextName !== (stored.studentName || '') ||
          nextDni !== (stored.identityNumber || '') ||
          nextEmail !== (stored.institutionalEmail || '') ||
          nextAcct !== stored.accountNumber
        ) {
          await saveEncryptedUnahCredentials(authUser.uid, {
            ...stored,
            accountNumber: nextAcct,
            studentName: nextName || undefined,
            identityNumber: nextDni || undefined,
            institutionalEmail: nextEmail || undefined,
            lastSyncAt: new Date().toISOString(),
          }).catch(() => undefined);
        }
      }

      const found = Boolean(
        studentName || identityNumber || institutionalEmail || studentAccountNumber || detectedCareer
      );

      return res.json({
        ok: true,
        found,
        studentName,
        identityNumber,
        institutionalEmail,
        studentAccountNumber,
        detectedCareer,
        detectedFaculty,
      });
    } catch (error) {
      console.error('Error extracting identity from carnet:', error);
      return res.status(500).json({ error: 'No se pudo analizar la credencial estudiantil.' });
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '30d',
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`UNAH Score server running on http://0.0.0.0:${PORT}`);
  });
}

if (!IS_VERCEL_RUNTIME) {
  void startServer();
}
