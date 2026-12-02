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

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

const FIREBASE_CONFIG_PATH = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  if (fs.existsSync(FIREBASE_CONFIG_PATH)) {
    const rawCfg = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf-8')) as {
      projectId?: string;
    };
    if (rawCfg.projectId) {
      firebaseProjectId = rawCfg.projectId;
    }
  }
} catch {
  // Keep env fallback
}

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

// ---------- Firebase Bearer Token Verification ----------

let googleCertCache: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (googleCertCache && Date.now() < googleCertCache.expiresAt) {
    return googleCertCache.certs;
  }

  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(7000) }
  );
  if (!resp.ok) {
    throw new Error('No se pudieron obtener las llaves públicas de Firebase Auth.');
  }

  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  googleCertCache = { certs, expiresAt: Date.now() + Math.min(ttlMs, 6 * 3600 * 1000) };
  return certs;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const segments = token.split('.');
  if (segments.length !== 3) {
    return null;
  }

  try {
    const header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (!firebaseProjectId) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    if (!payload.exp || payload.exp <= nowSec - 30) return null;
    if (!payload.iat || payload.iat > nowSec + 300) return null;

    const certs = await getFirebasePublicCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${segments[0]}.${segments[1]}`);
    verifier.end();

    const sigBuf = Buffer.from(segments[2], 'base64url');
    const valid = verifier.verify(certPem, sigBuf);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: String(payload.email || ''),
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

async function requireAuthenticatedUser(req: Request, res: Response): Promise<VerifiedFirebaseUser | null> {
  const verified = await verifyFirebaseBearerToken(req);
  if (!verified) {
    res.status(401).json({ error: 'Sesión no autorizada. Inicia sesión nuevamente.' });
    return null;
  }
  if (!verified.emailVerified) {
    res.status(403).json({
      error: 'Debes verificar tu correo electrónico antes de vincular o sincronizar tu cuenta personal.',
    });
    return null;
  }
  return verified;
}

// ---------- Server-Side AES-256-GCM Credential Vault ----------

const VAULT_DIR = path.resolve(__dirname, '.unah-vault');
const VAULT_KEY_PATH = path.join(VAULT_DIR, '.vault.key');

async function getVaultSecretKey(): Promise<Buffer> {
  await fsPromises.mkdir(VAULT_DIR, { recursive: true, mode: 0o700 });
  try {
    const existing = (await fsPromises.readFile(VAULT_KEY_PATH, 'utf-8')).trim();
    if (existing.length >= 32) {
      return Buffer.from(existing, 'hex').subarray(0, 32);
    }
  } catch {
    // Generate runtime key file cleanly
  }
  const generated = crypto.randomBytes(32);
  await fsPromises.writeFile(VAULT_KEY_PATH, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

interface StoredUnahCredentials {
  unahUser: string;
  unahPassword: string;
  accountNumber: string;
  linkedAt: string;
  lastSyncAt?: string;
}

function vaultFilePathForUid(uid: string): string {
  const digest = crypto.createHash('sha256').update(uid).digest('hex');
  return path.join(VAULT_DIR, `${digest}.enc`);
}

async function saveEncryptedUnahCredentials(uid: string, payload: StoredUnahCredentials): Promise<void> {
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
  await fsPromises.writeFile(vaultFilePathForUid(uid), envelope, { mode: 0o600 });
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
    return JSON.parse(decrypted) as StoredUnahCredentials;
  } catch {
    return null;
  }
}

async function deleteEncryptedUnahCredentials(uid: string): Promise<void> {
  try {
    await fsPromises.unlink(vaultFilePathForUid(uid));
  } catch {
    // Ignore if missing
  }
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
  await fsPromises.writeFile(voaeVaultFilePathForUid(uid), envelope, { mode: 0o600 });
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
  try {
    await fsPromises.unlink(voaeVaultFilePathForUid(uid));
  } catch {
    // Ignore if missing
  }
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
  await fsPromises.mkdir(VAULT_DIR, { recursive: true, mode: 0o700 });
  await fsPromises.writeFile(ACCOUNT_BINDINGS_PATH, JSON.stringify(map), { mode: 0o600 });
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

  const existingCreds = await loadEncryptedUnahCredentials(params.uid);
  if (
    existingCreds?.accountNumber &&
    existingCreds.accountNumber.replace(/\D/g, '').trim() !== cleanAccount
  ) {
    return {
      ok: false,
      error: `Esta cuenta de Firestore (${params.email || 'actual'}) ya está asociada a la cuenta universitaria ${existingCreds.accountNumber}. Cada cuenta universitaria debe crear su propia cuenta de Firestore mediante su correo electrónico o cuenta de Gmail.`,
    };
  }

  const acctHash = await computeAccountHmac(cleanAccount);
  const bindings = await readAccountBindings();
  const existingOwner = bindings[acctHash];
  if (existingOwner && existingOwner.uid !== params.uid) {
    const ownerHint = existingOwner.maskedEmail ? ` (${existingOwner.maskedEmail})` : '';
    return {
      ok: false,
      error: `La cuenta universitaria ${cleanAccount} ya tiene su propia cuenta de Firestore registrada${ownerHint}. Inicia sesión con el correo electrónico o Gmail correspondiente.`,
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
}

async function releaseUniversityAccountBindingForUid(uid: string): Promise<void> {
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
      const firstPart = raw.split(';')[0]?.trim();
      if (!firstPart) continue;
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (name) {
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
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, '\t')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&aacute;/gi, 'á')
    .replace(/&eacute;/gi, 'é')
    .replace(/&iacute;/gi, 'í')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ntilde;/gi, 'ñ')
    .replace(/&Aacute;/gi, 'Á')
    .replace(/&Eacute;/gi, 'É')
    .replace(/&Iacute;/gi, 'Í')
    .replace(/&Oacute;/gi, 'Ó')
    .replace(/&Uacute;/gi, 'Ú')
    .replace(/&Ntilde;/gi, 'Ñ')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

function normalizePacLabel(yearRaw: string, periodRaw: string): string {
  const year = yearRaw.trim();
  const p = periodRaw.trim().toUpperCase();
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

function extractRegistroStudentProfile(
  plainText: string,
  sourceUrl = ''
): {
  studentName: string;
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

  let studentName = '';
  const namePatterns = [
    /(?:^|\n|\|)\s*Nombre(?:\s+Completo|\s+del\s+Estudiante|\s+Estudiante)?\s*[:\t]+\s*([^\n\t|<>]{4,95})/i,
    /(?:^|\n|\|)\s*(?:Estudiante|Alumno|Nombre)\s*[:\t]+\s*([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ'. -]{4,90})/i,
  ];
  for (const re of namePatterns) {
    const m = plainText.match(re);
    if (!m?.[1]) continue;
    const cleaned = m[1]
      .replace(/\s+(?:Cuenta|Carrera|Centro|Índice|Indice|Período|Periodo)\b[\s\S]*$/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (
      cleaned.length >= 4 &&
      !/^\d+$/.test(cleaned) &&
      !/iniciar sesi|usuario|contrase|registro/i.test(cleaned)
    ) {
      studentName = cleaned.slice(0, 120);
      break;
    }
  }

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

function extractRegistroUnahDeterministic(
  rawInput: string,
  existingCourses: Array<{ code: string; name: string }>
): { rows: DeterministicRegistroRow[]; detectedCareer: string } {
  const existingByNorm = new Map<string, { code: string; name: string }>();
  for (const c of existingCourses) {
    existingByNorm.set(normalizeCourseCode(c.code), c);
  }

  const detectedCareer = extractCareerFromRegistroText(rawInput);
  const lines = rawInput.split(/\r?\n/);
  const rows: DeterministicRegistroRow[] = [];

  const patternA =
    /^([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+(.+?)\s+(\d{1,2})(?:\s+\d{3,5})?\s+(20\d{2}|19\d{2})\s+([123]|I{1,3})\s+(\d{1,3}(?:[.,]\d+)?|-+|S\/N)\s+(APR|RPB|NSP|ABD|EQV|SUF|REP|APROBADA|REPROBADA)\b/i;
  const patternB =
    /^([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+(.+?)\s+(\d{1,2})(?:\s+\d{3,5})?\s+(20\d{2}|19\d{2})\s*[-/]\s*([123]|I{1,3})(?:\s*PAC)?\s+(\d{1,3}(?:[.,]\d+)?|-+|S\/N)\s+(APR|RPB|NSP|ABD|EQV|SUF|REP|APROBADA|REPROBADA)\b/i;

  for (const rawLine of lines) {
    const cleanedLine = rawLine
      .replace(/[\t;,]+/g, '  ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanedLine.length < 12) continue;

    const m = cleanedLine.match(patternA) || cleanedLine.match(patternB);
    if (!m) continue;

    const rawCode = m[1];
    const normCode = normalizeCourseCode(rawCode);
    const matched = existingByNorm.get(normCode);
    const code = matched ? matched.code : formatStandardUnahCode(rawCode);

    const name = (matched ? matched.name : m[2]).replace(/\s+/g, ' ').trim().slice(0, 160);
    if (name.length < 2) continue;

    const uv = Math.min(12, Math.max(1, Math.round(Number(m[3]) || 4)));
    const period = normalizePacLabel(m[4], m[5]).slice(0, 48);

    const gradeToken = m[6].replace(',', '.');
    const numericGrade = Number(gradeToken);
    const grade =
      !Number.isNaN(numericGrade) && gradeToken !== '-' && !gradeToken.includes('--')
        ? Math.min(100, Math.max(0, Math.round(numericGrade)))
        : null;

    let observation = m[7].trim().toUpperCase();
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

function extractHiddenInputs(html: string): Record<string, string> {
  const fields: Record<string, string> = {};
  const inputRe = /<input\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = inputRe.exec(html)) !== null) {
    const tag = m[0];
    const nameMatch = tag.match(/\bname=["']([^"']+)["']/i);
    if (!nameMatch) continue;
    const valMatch = tag.match(/\bvalue=["']([^"']*)["']/i);
    fields[nameMatch[1]] = valMatch ? valMatch[1] : '';
  }
  return fields;
}

function isAllowedUnahHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'unah.edu.hn' || host.endsWith('.unah.edu.hn');
}

async function fetchUnahImageAsDataUrl(
  rawUrl: string,
  cookieHeader: string
): Promise<string | undefined> {
  try {
    const parsed = new URL(rawUrl);
    if (!isAllowedUnahHost(parsed.hostname)) return undefined;
    const imgResp = await fetch(parsed.toString(), {
      redirect: 'follow',
      headers: {
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (imgResp.url) {
      const finalParsed = new URL(imgResp.url);
      if (!isAllowedUnahHost(finalParsed.hostname)) return undefined;
    }
    const ct = (imgResp.headers.get('content-type') || '').toLowerCase();
    if (!imgResp.ok || !ct.startsWith('image/') || ct.includes('svg')) {
      return undefined;
    }
    const buf = Buffer.from(await imgResp.arrayBuffer());
    if (buf.length <= 200 || buf.length >= 1_500_000) {
      return undefined;
    }
    const mime = ct.split(';')[0].trim();
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(mime)) {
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
  accountNumberHint = ''
): Promise<string | undefined> {
  if (!html) return undefined;
  const imgTagRe = /<img\b[^>]*>/gi;
  const candidates: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = imgTagRe.exec(html)) !== null) {
    const tag = match[0];
    const srcMatch =
      tag.match(/\bsrc=["']([^"']+)["']/i) || tag.match(/\bdata-src=["']([^"']+)["']/i);
    if (!srcMatch?.[1]) continue;
    const rawSrc = srcMatch[1].trim();
    if (!rawSrc || rawSrc.startsWith('javascript:')) continue;

    const idAttr = tag.match(/\bid=["']([^"']*)["']/i)?.[1] ?? '';
    const altAttr = tag.match(/\balt=["']([^"']*)["']/i)?.[1] ?? '';
    const classAttr = tag.match(/\bclass=["']([^"']*)["']/i)?.[1] ?? '';
    const metaCombined = `${rawSrc} ${idAttr} ${altAttr} ${classAttr}`.toLowerCase();

    if (
      /logo|escudo|banner|favicon|sprite|spinner|loading|spacer|placeholder|bandera|unah-logo|qrcode|codigo[-_]?qr|barcode/.test(
        metaCombined
      ) &&
      !/userpicture/.test(metaCombined)
    ) {
      continue;
    }

    const matchesAccount =
      Boolean(accountNumberHint) && metaCombined.includes(accountNumberHint.toLowerCase());
    const looksLikeStudentPhoto =
      matchesAccount ||
      /(?:foto|carnet|credencial|estudiante|perfil|avatar|userpicture|retrato|fotografia|mostrarfoto|mostrarimagen|obtenerimagen|verimagen|imagenestudiante|verfoto|fotos\/|pluginfile\.php[^"']*\/user\/icon)/i.test(
        metaCombined
      ) ||
      (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(rawSrc) && rawSrc.length > 3500);

    if (looksLikeStudentPhoto) {
      candidates.push(rawSrc);
    }
  }

  // Also check CSS background-image: url(...) on carnet/photo elements
  const bgUrlRe = /background-image\s*:\s*url\(\s*["']?([^"')]+)["']?\s*\)/gi;
  let bgMatch: RegExpExecArray | null;
  while ((bgMatch = bgUrlRe.exec(html)) !== null) {
    const rawBg = bgMatch[1]?.trim() || '';
    if (!rawBg) continue;
    if (
      /foto|carnet|credencial|estudiante|perfil|retrato|mostrarimagen/i.test(rawBg) ||
      (accountNumberHint && rawBg.includes(accountNumberHint))
    ) {
      candidates.push(rawBg);
    }
  }

  for (const rawSrc of candidates) {
    if (rawSrc.startsWith('data:image/')) {
      if (rawSrc.length <= 900_000) return rawSrc;
      continue;
    }
    try {
      const resolved = new URL(rawSrc, baseUrl);
      if (!isAllowedUnahHost(resolved.hostname)) continue;

      // In Moodle Campus Virtual, try larger /f1 portrait before thumbnail /f2 or /f3
      if (/\/pluginfile\.php\/.*\/user\/icon\/.*\/f[23]\b/i.test(resolved.pathname)) {
        const hiResUrl = new URL(resolved.toString());
        hiResUrl.pathname = hiResUrl.pathname.replace(/\/f[23]\b/i, '/f1');
        const hiRes = await fetchUnahImageAsDataUrl(hiResUrl.toString(), cookieHeader);
        if (hiRes) return hiRes;
      }

      const dataUrl = await fetchUnahImageAsDataUrl(resolved.toString(), cookieHeader);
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
  challengeReason?: 'invalid_credentials' | 'portal_challenge' | 'unreachable';
  message?: string;
}> {
  const loginUrl = 'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/LoginEstudiantes.aspx';
  const jar = new SimpleCookieJar();

  try {
    const getResp = await fetch(loginUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    jar.absorbFromHeaders(getResp.headers);

    if (!getResp.ok) {
      return {
        ok: false,
        jar,
        challengeReason: 'unreachable',
        message: `Registro UNAH respondió con estado HTTP ${getResp.status}.`,
      };
    }

    const loginHtml = await getResp.text();
    const hasCaptcha = /recaptcha|g-recaptcha|hcaptcha|captcha/i.test(loginHtml);
    if (hasCaptcha) {
      return {
        ok: false,
        jar,
        challengeReason: 'portal_challenge',
        message:
          'Registro UNAH requiere verificación interactiva (reCAPTCHA) en el portal oficial.',
      };
    }

    const hidden = extractHiddenInputs(loginHtml);
    const userField =
      Object.keys(hidden).find((k) => /cuenta|usuario|user|txtCuenta/i.test(k)) ||
      'ctl00$ContentPlaceHolder1$txtCuenta';
    const passField =
      Object.keys(hidden).find((k) => /clave|pass|contra|txtClave/i.test(k)) ||
      'ctl00$ContentPlaceHolder1$txtClave';
    const btnField =
      Object.keys(hidden).find((k) => /btnIngresar|btnEntrar|btnLogin|btnAceptar/i.test(k)) || '';

    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(hidden)) {
      form.set(k, v);
    }
    form.set(userField, accountNumber);
    form.set(passField, unahPassword);
    if (btnField) {
      form.set(btnField, 'Ingresar');
    }

    const postResp = await fetch(loginUrl, {
      method: 'POST',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: jar.toHeader(),
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        Referer: loginUrl,
      },
      body: form.toString(),
    });
    jar.absorbFromHeaders(postResp.headers);
    const postHtml = await postResp.text();
    const postTextLower = htmlToStructuredText(postHtml).toLowerCase();

    if (
      postTextLower.includes('contraseña incorrecta') ||
      postTextLower.includes('datos incorrectos') ||
      postTextLower.includes('usuario o clave')
    ) {
      return {
        ok: false,
        jar,
        challengeReason: 'invalid_credentials',
        message: 'Registro UNAH rechazó las credenciales ingresadas.',
      };
    }

    return { ok: true, jar, postHtml };
  } catch {
    return {
      ok: false,
      jar,
      challengeReason: 'unreachable',
      message: 'No se pudo conectar directamente con Registro UNAH en este momento.',
    };
  }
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
}

interface PortalSyncOutcome {
  portal: 'registro' | 'campus';
  status: 'synced' | 'portal_challenge' | 'invalid_credentials' | 'unreachable';
  message: string;
  courses: UnahSyncCourse[];
  enrolledCourses?: UnahSyncCourse[];
  art140Hours?: Art140HoursServer;
  detectedCareer?: string;
  carnetImageUrl?: string;
}

function extractForma03EnrolledCourses(
  rawTextOrHtml: string,
  existingCourses: Array<{ code: string; name: string }>
): UnahSyncCourse[] {
  const plain = /<[a-z][\s\S]*>/i.test(rawTextOrHtml)
    ? htmlToStructuredText(rawTextOrHtml)
    : rawTextOrHtml;
  const existingByNorm = new Map<string, { code: string; name: string }>();
  for (const c of existingCourses) {
    existingByNorm.set(normalizeCourseCode(c.code), c);
  }

  const lines = plain.split(/\r?\n/);
  const result: UnahSyncCourse[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const cleaned = rawLine.replace(/[\t;|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned.length < 8) continue;
    const m = cleaned.match(
      /^([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+([A-ZÁÉÍÓÚÑ0-9 ,./()-]{3,110}?)(?:\s+(\d{1,2})\s*(?:UV)?\b|\s+\d{4}\b|$)/i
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
} {
  const plain = /<[a-z][\s\S]*>/i.test(rawInput) ? htmlToStructuredText(rawInput) : rawInput;
  const hours: Art140HoursServer = {
    cientifico: 0,
    cultural: 0,
    deportivo: 0,
    social: 0,
  };
  let foundAny = false;

  const patterns: Array<{ key: keyof Art140HoursServer; re: RegExp }> = [
    {
      key: 'cientifico',
      re: /(?:cient[ií]fic[oa]|acad[eé]mic[oa]|investigaci[oó]n)[^0-9\n]{0,45}(\d{1,3})\s*(?:h|hrs|horas?)?/i,
    },
    {
      key: 'cultural',
      re: /(?:cultural(?:es)?|art[ií]stic[oa]s?)[^0-9\n]{0,45}(\d{1,3})\s*(?:h|hrs|horas?)?/i,
    },
    {
      key: 'deportivo',
      re: /(?:deportiv[oa]s?|recreaci[oó]n)[^0-9\n]{0,45}(\d{1,3})\s*(?:h|hrs|horas?)?/i,
    },
    {
      key: 'social',
      re: /(?:social(?:es)?|voluntariado|comunitari[oa])[^0-9\n]{0,45}(\d{1,3})\s*(?:h|hrs|horas?)?/i,
    },
  ];

  for (const { key, re } of patterns) {
    const match = plain.match(re);
    if (match?.[1]) {
      const val = Math.min(200, Math.max(0, Math.round(Number(match[1]) || 0)));
      hours[key] = val;
      foundAny = true;
    }
  }

  return { hours, foundAny };
}

interface VoaeActivitySummary {
  title: string;
  ambit: string;
  hours: number;
  status: string;
  date: string;
}

const ART140_VOAE_API_BASE = 'https://gt2f3y3yg6.execute-api.us-east-1.amazonaws.com/prod';

function mapAmbitNameToArt140Key(rawName: string): keyof Art140HoursServer | null {
  const norm = rawName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/cientif|academ|investig/.test(norm)) return 'cientifico';
  if (/cultur|artist/.test(norm)) return 'cultural';
  if (/deport|recrea/.test(norm)) return 'deportivo';
  if (/social|volunt|comunit/.test(norm)) return 'social';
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
  message: string;
}> {
  const cleanAccount = accountNumber.trim().replace(/\s+/g, '');
  if (!cleanAccount || !password) {
    return {
      status: 'invalid_credentials',
      activities: [],
      message: 'Ingresa tu número de cuenta y contraseña del portal Artículo 140.',
    };
  }

  try {
    const hashedPassword = crypto.createHash('sha256').update(password).digest('hex');
    const loginResp = await fetch(`${ART140_VOAE_API_BASE}/auth/login/student`, {
      method: 'POST',
      signal: AbortSignal.timeout(9000),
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
    const loginBody = (await loginResp.json().catch(() => ({}))) as {
      hasError?: boolean;
      message?: string;
      data?: Array<{
        firstName?: string;
        lastName?: string;
        idUserStudentAcademicProgram?: number | string;
      }>;
    };

    if (!loginResp.ok || loginBody.hasError || !authTokenHeader) {
      const isAuthFailure = loginResp.status === 401 || loginResp.status === 403 || loginResp.status === 400;
      return {
        status: isAuthFailure ? 'invalid_credentials' : 'unreachable',
        activities: [],
        message: isAuthFailure
          ? 'El portal Artículo 140 (articulo140-voae.unah.edu.hn) rechazó el número de cuenta o contraseña.'
          : 'No se pudo iniciar sesión en el portal Artículo 140 en este momento.',
      };
    }

    const userRow = loginBody.data?.[0];
    const studentName = [userRow?.firstName, userRow?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();

    const voaeHeaders = {
      'Auth-Token': authTokenHeader,
      Origin: 'https://articulo140-voae.unah.edu.hn',
      Referer: 'https://articulo140-voae.unah.edu.hn/',
      'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
    };

    const prgResp = await fetch(`${ART140_VOAE_API_BASE}/activity/stAcadPrg/`, {
      method: 'GET',
      signal: AbortSignal.timeout(7000),
      headers: voaeHeaders,
    });

    let sapIds: string[] = [];
    if (prgResp.ok) {
      const prgJson = (await prgResp.json().catch(() => ({}))) as {
        hasError?: boolean;
        data?: Array<{ idUserStudentAcademicProgram?: number | string }>;
      };
      if (Array.isArray(prgJson.data)) {
        sapIds = prgJson.data
          .map((d) => String(d.idUserStudentAcademicProgram ?? '').trim())
          .filter(Boolean);
      }
    }
    if (sapIds.length === 0 && userRow?.idUserStudentAcademicProgram) {
      sapIds = [String(userRow.idUserStudentAcademicProgram)];
    }

    const hours: Art140HoursServer = {
      cientifico: 0,
      cultural: 0,
      deportivo: 0,
      social: 0,
    };
    const activities: VoaeActivitySummary[] = [];
    const seenActivityKeys = new Set<string>();

    for (const sapId of sapIds) {
      const hoursResp = await fetch(
        `${ART140_VOAE_API_BASE}/activity/student/studentHours/${encodeURIComponent(sapId)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(7000),
          headers: voaeHeaders,
        }
      );

      if (hoursResp.ok) {
        const hoursJson = (await hoursResp.json().catch(() => ({}))) as {
          hasError?: boolean;
          data?: Array<{
            accumulatedHours?: number | string;
            idActionAmbit?: { idActionAmbit?: number; actionAmbitName?: string };
          }>;
        };
        if (Array.isArray(hoursJson.data)) {
          for (const row of hoursJson.data) {
            const ambitName = String(row.idActionAmbit?.actionAmbitName || '');
            const key = mapAmbitNameToArt140Key(ambitName);
            const val = Math.min(200, Math.max(0, Math.round(Number(row.accumulatedHours) || 0)));
            if (key) {
              hours[key] = Math.max(hours[key], val);
            }
          }
        }
      }

      // Fetch activities history across approved/completed/enrolled status buckets & historical certificates
      const statusChecks: Array<{ code: string; fallbackLabel: string }> = [
        { code: '9', fallbackLabel: 'Aprobada / Completada' },
        { code: '8', fallbackLabel: 'Finalizada' },
        { code: '3', fallbackLabel: 'Inscrita' },
      ];

      await Promise.all([
        ...statusChecks.map(async ({ code, fallbackLabel }) => {
          try {
            const actResp = await fetch(
              `${ART140_VOAE_API_BASE}/activity/student/myActivities/status/${code}/idUserSap/${encodeURIComponent(sapId)}/1/100/startDate/0`,
              {
                method: 'GET',
                signal: AbortSignal.timeout(6000),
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
              const statusLabel = String(statusObj?.statusName || fallbackLabel).slice(0, 48);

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
                ) || Number(item.totalHours ?? item.assignedHours ?? item.hours ?? 0) || 0;

              const dedupKey = `${title.toLowerCase()}|${date}`;
              if (!seenActivityKeys.has(dedupKey)) {
                seenActivityKeys.add(dedupKey);
                activities.push({
                  title,
                  ambit,
                  hours: Math.max(0, Math.round(sumHours)),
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
                signal: AbortSignal.timeout(6000),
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
                item.activityName || item.name || item.description || 'Actividad Histórica Art. 140'
              )
                .trim()
                .slice(0, 140);
              const date = String(item.startDate || item.date || item.creationDate || '')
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
              const dedupKey = `${title.toLowerCase()}|${date}`;
              if (!seenActivityKeys.has(dedupKey)) {
                seenActivityKeys.add(dedupKey);
                activities.push({
                  title,
                  ambit,
                  hours: Math.max(0, Math.round(totalH)),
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
    }

    return {
      status: 'synced',
      hours,
      activities: activities.slice(0, 80),
      studentName,
      message: `Portal Artículo 140 sincronizado (${activities.length} actividades en historial).`,
    };
  } catch {
    return {
      status: 'unreachable',
      activities: [],
      message: 'No se pudo conectar con articulo140-voae.unah.edu.hn en este momento.',
    };
  }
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
} {
  const plain = htmlToStructuredText(html);
  const lines = plain
    .split(/\r?\n/)
    .map((l) => l.replace(/\t+/g, '  ').trim())
    .filter((l) => l.length >= 4);

  const activities: CampusActivityRow[] = [];
  let totalCourseScore: number | null = null;

  for (const line of lines) {
    const totalMatch = line.match(
      /(?:Total\s+del\s+curso|Course\s+total|Calificaci[oó]n\s+total)\s+.*?(\d{1,3}(?:[.,]\d+)?)\s*%?/i
    );
    if (totalMatch?.[1]) {
      const val = Number(totalMatch[1].replace(',', '.'));
      if (!Number.isNaN(val) && val >= 0 && val <= 100) {
        totalCourseScore = Math.round(val);
      }
      continue;
    }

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
      if (activities.length >= 10) break;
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

  const finalGrade = totalCourseScore !== null ? Math.min(100, Math.max(0, totalCourseScore)) : 0;
  const topActs = activities
    .slice(0, 3)
    .map((a) => `${a.name}: ${a.percentage !== null ? `${a.percentage}%` : a.gradeText}`);
  const campusSummary =
    topActs.length > 0
      ? `Avance Campus (${finalGrade}%): ${topActs.join(' · ')}`.slice(0, 280)
      : finalGrade > 0
        ? `Puntaje acumulado en Campus Virtual: ${finalGrade}%`
        : 'Curso activo encontrado en Campus Virtual sin puntaje publicado aún.';

  return {
    grade: finalGrade,
    activities,
    campusSummary,
  };
}

async function attemptRegistroUnahSync(
  accountNumber: string,
  unahPassword: string,
  existingCourses: Array<{ code: string; name: string }>
): Promise<PortalSyncOutcome> {
  const loginUrl = 'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/LoginEstudiantes.aspx';
  const historialUrl = 'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/HistorialEstudiante.aspx';
  const jar = new SimpleCookieJar();

  try {
    const getResp = await fetch(loginUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    jar.absorbFromHeaders(getResp.headers);

    if (!getResp.ok) {
      return {
        portal: 'registro',
        status: 'unreachable',
        message: `Registro UNAH respondió con estado HTTP ${getResp.status}.`,
        courses: [],
      };
    }

    const loginHtml = await getResp.text();
    const hasCaptcha = /recaptcha|g-recaptcha|hcaptcha|captcha/i.test(loginHtml);
    if (hasCaptcha) {
      return {
        portal: 'registro',
        status: 'portal_challenge',
        message:
          'Registro UNAH requiere verificación interactiva (reCAPTCHA) en el portal oficial. Tu vinculación quedó guardada; puedes actualizar notas aprobadas desde "Actualizar Notas" importando tu Historial oficial.',
        courses: [],
      };
    }

    const hidden = extractHiddenInputs(loginHtml);
    const userField =
      Object.keys(hidden).find((k) => /cuenta|usuario|user|txtCuenta/i.test(k)) ||
      'ctl00$ContentPlaceHolder1$txtCuenta';
    const passField =
      Object.keys(hidden).find((k) => /clave|pass|contra|txtClave/i.test(k)) ||
      'ctl00$ContentPlaceHolder1$txtClave';
    const btnField =
      Object.keys(hidden).find((k) => /btnIngresar|btnEntrar|btnLogin|btnAceptar/i.test(k)) || '';

    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(hidden)) {
      form.set(k, v);
    }
    form.set(userField, accountNumber);
    form.set(passField, unahPassword);
    if (btnField) {
      form.set(btnField, 'Ingresar');
    }

    const postResp = await fetch(loginUrl, {
      method: 'POST',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: jar.toHeader(),
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        Referer: loginUrl,
      },
      body: form.toString(),
    });
    jar.absorbFromHeaders(postResp.headers);
    const postHtml = await postResp.text();
    const postTextLower = htmlToStructuredText(postHtml).toLowerCase();

    if (
      postTextLower.includes('contraseña incorrecta') ||
      postTextLower.includes('datos incorrectos') ||
      postTextLower.includes('usuario o clave')
    ) {
      return {
        portal: 'registro',
        status: 'invalid_credentials',
        message: 'Registro UNAH rechazó las credenciales ingresadas.',
        courses: [],
      };
    }

    const histResp = await fetch(historialUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: {
        Cookie: jar.toHeader(),
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
      },
    });
    const histHtml = await histResp.text();
    const histPlain = htmlToStructuredText(histHtml);
    const histLower = histPlain.toLowerCase();

    if (
      histLower.includes('iniciar sesión') ||
      histLower.includes('iniciar sesion') ||
      histLower.includes('txtcuenta') ||
      histHtml.includes('LoginEstudiantes')
    ) {
      return {
        portal: 'registro',
        status: 'portal_challenge',
        message:
          'Registro UNAH solicitó verificación adicional de sesión. Vinculación guardada; usa "Actualizar Notas" si el portal oficial bloquea consultas automáticas.',
        courses: [],
      };
    }

    const { rows, detectedCareer } = extractRegistroUnahDeterministic(histPlain, existingCourses);
    let carnetImageUrl =
      (await extractStudentPhotoFromHtml(histHtml, historialUrl, jar.toHeader())) ||
      (await extractStudentPhotoFromHtml(postHtml, loginUrl, jar.toHeader()));

    let forma03Courses: UnahSyncCourse[] = [];
    let art140Hours: Art140HoursServer | undefined;

    const extraRegistroPages = [
      'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/Forma03.aspx',
      'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/MenuEstudiantes.aspx',
      'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/CarnetEstudiantil.aspx',
      'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/VOAE.aspx',
      'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/HorasVOAE.aspx',
      'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/Articulo140.aspx',
    ];

    for (const pageUrl of extraRegistroPages) {
      try {
        const extraResp = await fetch(pageUrl, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(4000),
          headers: {
            Cookie: jar.toHeader(),
            'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
          },
        });
        if (!extraResp.ok) continue;
        const extraHtml = await extraResp.text();

        if (!carnetImageUrl) {
          carnetImageUrl = await extractStudentPhotoFromHtml(
            extraHtml,
            extraResp.url || pageUrl,
            jar.toHeader()
          );
        }

        if (pageUrl.includes('Forma03')) {
          const parsedForma03 = extractForma03EnrolledCourses(extraHtml, existingCourses);
          if (parsedForma03.length > 0) {
            forma03Courses = parsedForma03;
          }
        }

        if (!art140Hours) {
          const voaeParsed = extractArt140HoursDeterministic(extraHtml);
          if (voaeParsed.foundAny) {
            art140Hours = voaeParsed.hours;
          }
        }
      } catch {
        // Ignore optional page failures
      }
    }

    const approvedCourses: UnahSyncCourse[] = rows
      .filter((r) => r.grade !== null && (r.observation === 'APR' || r.observation === 'EQV' || r.observation === 'SUF' || r.grade >= 65))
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

    return {
      portal: 'registro',
      status: 'synced',
      message:
        approvedCourses.length > 0
          ? `Registro UNAH sincronizado: ${approvedCourses.length} aprobadas y ${forma03Courses.length} en curso (Forma 03).`
          : forma03Courses.length > 0
            ? `Forma 03 sincronizada: ${forma03Courses.length} clases matriculadas en curso.`
            : 'Sesión en Registro UNAH verificada.',
      courses: approvedCourses,
      enrolledCourses: forma03Courses,
      art140Hours,
      detectedCareer,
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

async function attemptCampusVirtualSync(
  unahUser: string,
  unahPassword: string,
  existingCourses: Array<{ code: string; name: string }>
): Promise<PortalSyncOutcome> {
  const loginUrl = 'https://campusvirtualtrimestral.unah.edu.hn/login/index.php';
  const overviewUrl = 'https://campusvirtualtrimestral.unah.edu.hn/grade/report/overview/index.php';
  const jar = new SimpleCookieJar();

  const existingByNorm = new Map<string, { code: string; name: string }>();
  for (const c of existingCourses) {
    existingByNorm.set(normalizeCourseCode(c.code), c);
  }

  try {
    const getResp = await fetch(loginUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)' },
    });
    jar.absorbFromHeaders(getResp.headers);
    if (!getResp.ok) {
      return {
        portal: 'campus',
        status: 'unreachable',
        message: `Campus Virtual UNAH respondió con estado HTTP ${getResp.status}.`,
        courses: [],
      };
    }

    const loginHtml = await getResp.text();
    if (/microsoftonline|saml|oauth2/i.test(loginHtml) && !/name=["']logintoken["']/i.test(loginHtml)) {
      return {
        portal: 'campus',
        status: 'portal_challenge',
        message:
          'Campus Virtual UNAH utiliza inicio de sesión institucional externo (Microsoft/SSO) o protección anti-bot. Puedes consultar tus puntajes pegando la vista general o usando tu código QR.',
        courses: [],
      };
    }

    const tokenMatch = loginHtml.match(/name=["']logintoken["'][^>]*value=["']([^"']+)["']/i);
    const form = new URLSearchParams();
    form.set('username', unahUser);
    form.set('password', unahPassword);
    if (tokenMatch?.[1]) {
      form.set('logintoken', tokenMatch[1]);
    }

    const postResp = await fetch(loginUrl, {
      method: 'POST',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: jar.toHeader(),
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        Referer: loginUrl,
      },
      body: form.toString(),
    });
    jar.absorbFromHeaders(postResp.headers);
    const postHtml = await postResp.text();

    if (/invalid login|datos erróneos|acceso inválido/i.test(postHtml)) {
      return {
        portal: 'campus',
        status: 'invalid_credentials',
        message: 'Campus Virtual rechazó el usuario o contraseña.',
        courses: [],
      };
    }

    const gradesResp = await fetch(overviewUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: {
        Cookie: jar.toHeader(),
        'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
      },
    });
    const gradesHtml = await gradesResp.text();
    if (/login\/index\.php/i.test(gradesResp.url) || /name=["']logintoken["']/i.test(gradesHtml)) {
      return {
        portal: 'campus',
        status: 'portal_challenge',
        message:
          'Campus Virtual solicitó autenticación SSO/interactiva adicional. Vinculación guardada; también puedes actualizar puntajes en curso vía QR o copia de Campus Virtual.',
        courses: [],
      };
    }

    const plain = htmlToStructuredText(gradesHtml);
    const courseMap = new Map<string, UnahSyncCourse>();

    // 1. Parse graded lines in Moodle overview report
    const rowRe = /([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+([^\n\t]{3,110}?)\s+(\d{1,3}(?:[.,]\d+)?)\s*(?:%|\n|$)/gi;
    let m: RegExpExecArray | null;
    while ((m = rowRe.exec(plain)) !== null) {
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
            ? `Calificación reportada en Campus Virtual: ${numeric}%`
            : 'Matriculada en Campus Virtual (sin puntaje publicado aún)',
      });
    }

    // 2. Also fetch Moodle Dashboard (/my/) to discover enrolled courses WITHOUT grades yet & inspect their gradebook
    let myHtml = '';
    try {
      const myResp = await fetch('https://campusvirtualtrimestral.unah.edu.hn/my/', {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(7000),
        headers: {
          Cookie: jar.toHeader(),
          'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        },
      });
      if (myResp.ok) {
        myHtml = await myResp.text();
        const combinedHtml = `${gradesHtml}\n${myHtml}`;
        const linkRe =
          /<a\b[^>]*href=["']([^"']*(?:course\/view\.php|grade\/report\/user\/index\.php)\?id=(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
        const moodleLinks: Array<{ courseId: string; text: string }> = [];
        let lm: RegExpExecArray | null;
        while ((lm = linkRe.exec(combinedHtml)) !== null) {
          const cid = lm[2];
          const text = lm[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (text.length >= 4 && !moodleLinks.some((x) => x.courseId === cid)) {
            moodleLinks.push({ courseId: cid, text });
          }
        }

        // Capture any coded course lines on /my/ even when ungraded
        const myPlain = htmlToStructuredText(myHtml);
        for (const line of myPlain.split(/\r?\n/)) {
          const cm = line.trim().match(/^([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+([^\n\t]{3,110})$/i);
          if (!cm) continue;
          const norm = normalizeCourseCode(cm[1]);
          if (courseMap.has(norm)) continue;
          const matched = existingByNorm.get(norm);
          const name = (matched ? matched.name : cm[2]).trim().slice(0, 160);
          courseMap.set(norm, {
            code: matched ? matched.code : formatStandardUnahCode(cm[1]),
            name,
            grade: 0,
            uv: 4,
            period: 'Período Actual (Campus Virtual)',
            observation: 'CAMPUS_ENROLLED',
            courseType: inferCourseTypeServer(name),
            difficulty: 'media',
            difficultyScore: 5,
            difficultyReason: 'Curso matriculado encontrado en Campus Virtual UNAH.',
            matchedExistingCode: matched ? matched.code : '',
            campusSummary: 'Curso activo en Campus Virtual (sin calificaciones acumuladas aún)',
          });
        }

        // Inspect up to 6 Moodle course user gradebooks to pull partial activity summaries
        for (const link of moodleLinks.slice(0, 6)) {
          const codeMatch = link.text.match(/([A-Z]{2,6}-?\d{2,4}[A-Z]?)/i);
          if (!codeMatch?.[1]) continue;
          const norm = normalizeCourseCode(codeMatch[1]);
          const matched = existingByNorm.get(norm);
          const existingEntry = courseMap.get(norm);
          let detailGrade = existingEntry?.grade ?? 0;
          let detailSummary = existingEntry?.campusSummary ?? '';

          try {
            const reportUrl = `https://campusvirtualtrimestral.unah.edu.hn/grade/report/user/index.php?id=${link.courseId}`;
            const uResp = await fetch(reportUrl, {
              method: 'GET',
              redirect: 'follow',
              signal: AbortSignal.timeout(4500),
              headers: {
                Cookie: jar.toHeader(),
                'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
              },
            });
            if (uResp.ok) {
              const uHtml = await uResp.text();
              const extracted = extractCampusCourseDetails(uHtml);
              if (extracted.grade > 0) detailGrade = extracted.grade;
              if (extracted.campusSummary) detailSummary = extracted.campusSummary;
            }
          } catch {
            // Skip single course gradebook timeout
          }

          const rawName = link.text.replace(codeMatch[1], '').replace(/^[\s-:]+/, '').trim();
          const finalName = (matched ? matched.name : rawName || codeMatch[1]).slice(0, 160);
          courseMap.set(norm, {
            code: matched ? matched.code : formatStandardUnahCode(codeMatch[1]),
            name: finalName,
            grade: detailGrade,
            uv: existingEntry?.uv ?? 4,
            period: 'Período Actual (Campus Virtual)',
            observation: detailGrade > 0 ? 'CAMPUS' : 'CAMPUS_ENROLLED',
            courseType: inferCourseTypeServer(finalName),
            difficulty: 'media',
            difficultyScore: 5,
            difficultyReason: 'Sincronizada desde Campus Virtual UNAH.',
            matchedExistingCode: matched ? matched.code : '',
            campusSummary:
              detailSummary ||
              (detailGrade > 0
                ? `Puntaje Campus Virtual: ${detailGrade}%`
                : 'Matriculada en Campus Virtual (sin puntaje publicado aún)'),
          });
        }
      }
    } catch {
      // Optional /my/ lookup failed gracefully
    }

    const courses = Array.from(courseMap.values());

    let carnetImageUrl =
      (await extractStudentPhotoFromHtml(gradesHtml, overviewUrl, jar.toHeader())) ||
      (myHtml ? await extractStudentPhotoFromHtml(myHtml, 'https://campusvirtualtrimestral.unah.edu.hn/my/', jar.toHeader()) : undefined) ||
      (await extractStudentPhotoFromHtml(postHtml, loginUrl, jar.toHeader()));

    if (!carnetImageUrl) {
      try {
        const profileUrl = 'https://campusvirtualtrimestral.unah.edu.hn/user/profile.php';
        const profResp = await fetch(profileUrl, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(4500),
          headers: {
            Cookie: jar.toHeader(),
            'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
          },
        });
        if (profResp.ok) {
          const profHtml = await profResp.text();
          carnetImageUrl = await extractStudentPhotoFromHtml(
            profHtml,
            profResp.url || profileUrl,
            jar.toHeader()
          );
        }
      } catch {
        // Skip optional Moodle profile fetch
      }
    }

    return {
      portal: 'campus',
      status: 'synced',
      message:
        courses.length > 0
          ? `Campus Virtual sincronizado: ${courses.length} clases en curso detectadas.`
          : 'Sesión verificada en Campus Virtual UNAH sin cursos activos visibles aún.',
      courses,
      carnetImageUrl,
    };
  } catch {
    return {
      portal: 'campus',
      status: 'unreachable',
      message:
        'No se pudo conectar directamente con Campus Virtual UNAH en este momento.',
      courses: [],
    };
  }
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
  const prerequisites = rawPrereqs
    .map((p) => String(p ?? '').trim().toUpperCase().slice(0, 24))
    .filter((p) => p.length >= 2 && p !== 'NINGUNO' && p !== 'N/A' && p !== 'NONE' && p !== '-')
    .slice(0, 10);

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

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

  app.get('/api/unah/link-status', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const stored = await loadEncryptedUnahCredentials(authUser.uid);
    if (!stored) {
      return res.json({ linked: false });
    }

    return res.json({
      linked: true,
      unahUserMasked: maskUsername(stored.unahUser),
      accountNumber: stored.accountNumber,
      linkedAt: stored.linkedAt,
      lastSyncAt: stored.lastSyncAt || stored.linkedAt,
    });
  });

  app.post('/api/unah/link', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const { unahUser, unahPassword, accountNumber, existingCourses = [] } = req.body as {
      unahUser?: string;
      unahPassword?: string;
      accountNumber?: string;
      existingCourses?: Array<{ code: string; name: string }>;
    };

    const cleanUser = String(unahUser ?? '').trim().slice(0, 120);
    const cleanPass = String(unahPassword ?? '').slice(0, 160);
    const cleanAccount = String(accountNumber ?? '').replace(/\s+/g, '').slice(0, 32);

    if (cleanUser.length < 3 || cleanPass.length < 4 || !/^\d{8,15}$/.test(cleanAccount)) {
      return res.status(400).json({
        error:
          'Ingresa tu usuario institucional, contraseña y número de cuenta UNAH válido (11 dígitos).',
      });
    }

    const bindingCheck = await validateAndBindUniversityAccount({
      accountNumber: cleanAccount,
      uid: authUser.uid,
      email: authUser.email,
      persistBinding: true,
    });
    if (!bindingCheck.ok) {
      return res.status(409).json({
        error: bindingCheck.error,
        requiresSeparateFirestoreAccount: true,
      });
    }

    const nowIso = new Date().toISOString();
    await saveEncryptedUnahCredentials(authUser.uid, {
      unahUser: cleanUser,
      unahPassword: cleanPass,
      accountNumber: cleanAccount,
      linkedAt: nowIso,
      lastSyncAt: nowIso,
    });

    const savedVoaeCreds = await loadEncryptedVoaeCredentials(authUser.uid);
    const [registroSync, campusSync, voaePortalSync] = await Promise.all([
      attemptRegistroUnahSync(cleanAccount, cleanPass, existingCourses),
      attemptCampusVirtualSync(cleanUser, cleanPass, existingCourses),
      attemptArticulo140PortalSync(
        savedVoaeCreds?.accountNumber || cleanAccount,
        savedVoaeCreds?.voaePassword || cleanPass
      ),
    ]);

    const resolvedArt140 =
      voaePortalSync.status === 'synced' && voaePortalSync.hours
        ? voaePortalSync.hours
        : registroSync.art140Hours || null;

    const mergedInProgressMap = new Map<string, UnahSyncCourse>();
    for (const c of registroSync.enrolledCourses || []) {
      mergedInProgressMap.set(normalizeCourseCode(c.code), c);
    }
    for (const c of campusSync.courses) {
      const key = normalizeCourseCode(c.code);
      const prev = mergedInProgressMap.get(key);
      mergedInProgressMap.set(key, {
        ...(prev ?? c),
        ...c,
        uv: prev?.uv || c.uv,
      });
    }

    return res.json({
      ok: true,
      linked: true,
      unahUserMasked: maskUsername(cleanUser),
      accountNumber: cleanAccount,
      linkedAt: nowIso,
      syncedAt: nowIso,
      registroSync: {
        status: registroSync.status,
        message: registroSync.message,
      },
      campusSync: {
        status: campusSync.status,
        message: campusSync.message,
      },
      approvedCourses: registroSync.courses,
      inProgressCourses: Array.from(mergedInProgressMap.values()),
      art140Hours: resolvedArt140,
      voaeLinked: voaePortalSync.status === 'synced' || Boolean(resolvedArt140),
      voaeActivities: voaePortalSync.activities,
      detectedCareer: registroSync.detectedCareer || '',
      carnetImageUrl: registroSync.carnetImageUrl || campusSync.carnetImageUrl || '',
    });
  });

  app.post('/api/unah/sync', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const stored = await loadEncryptedUnahCredentials(authUser.uid);
    if (!stored) {
      return res.status(404).json({
        error: 'No hay una cuenta UNAH vinculada todavía en este perfil.',
        requiresLink: true,
      });
    }

    const { existingCourses = [] } = req.body as {
      existingCourses?: Array<{ code: string; name: string }>;
    };

    const savedVoaeCreds = await loadEncryptedVoaeCredentials(authUser.uid);
    const [registroSync, campusSync, voaePortalSync] = await Promise.all([
      attemptRegistroUnahSync(stored.accountNumber, stored.unahPassword, existingCourses),
      attemptCampusVirtualSync(stored.unahUser, stored.unahPassword, existingCourses),
      attemptArticulo140PortalSync(
        savedVoaeCreds?.accountNumber || stored.accountNumber,
        savedVoaeCreds?.voaePassword || stored.unahPassword
      ),
    ]);

    const resolvedArt140 =
      voaePortalSync.status === 'synced' && voaePortalSync.hours
        ? voaePortalSync.hours
        : registroSync.art140Hours || null;

    const nowIso = new Date().toISOString();
    await saveEncryptedUnahCredentials(authUser.uid, {
      ...stored,
      lastSyncAt: nowIso,
    });

    const mergedInProgressMap = new Map<string, UnahSyncCourse>();
    for (const c of registroSync.enrolledCourses || []) {
      mergedInProgressMap.set(normalizeCourseCode(c.code), c);
    }
    for (const c of campusSync.courses) {
      const key = normalizeCourseCode(c.code);
      const prev = mergedInProgressMap.get(key);
      mergedInProgressMap.set(key, {
        ...(prev ?? c),
        ...c,
        uv: prev?.uv || c.uv,
      });
    }

    return res.json({
      ok: true,
      linked: true,
      unahUserMasked: maskUsername(stored.unahUser),
      accountNumber: stored.accountNumber,
      syncedAt: nowIso,
      registroSync: {
        status: registroSync.status,
        message: registroSync.message,
      },
      campusSync: {
        status: campusSync.status,
        message: campusSync.message,
      },
      approvedCourses: registroSync.courses,
      inProgressCourses: Array.from(mergedInProgressMap.values()),
      art140Hours: resolvedArt140,
      voaeLinked: voaePortalSync.status === 'synced' || Boolean(resolvedArt140),
      voaeActivities: voaePortalSync.activities,
      detectedCareer: registroSync.detectedCareer || '',
      carnetImageUrl: registroSync.carnetImageUrl || campusSync.carnetImageUrl || '',
    });
  });

  app.post('/api/unah/sync-carnet', async (req, res) => {
    const authUser = await requireAuthenticatedUser(req, res);
    if (!authUser) return;

    const { qrProfileUrl } = req.body as { qrProfileUrl?: string };
    const stored = await loadEncryptedUnahCredentials(authUser.uid);

    let carnetImageUrl = '';
    let source = '';
    const notes: string[] = [];

    if (stored) {
      const [registroSync, campusSync] = await Promise.all([
        attemptRegistroUnahSync(stored.accountNumber, stored.unahPassword, []),
        attemptCampusVirtualSync(stored.unahUser, stored.unahPassword, []),
      ]);
      if (registroSync.carnetImageUrl) {
        carnetImageUrl = registroSync.carnetImageUrl;
        source = 'Registro UNAH';
      } else if (campusSync.carnetImageUrl) {
        carnetImageUrl = campusSync.carnetImageUrl;
        source = 'Campus Virtual UNAH';
      } else {
        if (registroSync.message) notes.push(`Registro: ${registroSync.message}`);
        if (campusSync.message) notes.push(`Campus: ${campusSync.message}`);
      }
    }

    const cleanQr = String(qrProfileUrl ?? '').trim();
    if (!carnetImageUrl && cleanQr) {
      try {
        const parsedQr = new URL(cleanQr);
        if (
          (parsedQr.protocol === 'https:' || parsedQr.protocol === 'http:') &&
          isAllowedUnahHost(parsedQr.hostname)
        ) {
          const qrResp = await fetch(parsedQr.toString(), {
            redirect: 'follow',
            signal: AbortSignal.timeout(6000),
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)' },
          });
          if (qrResp.ok) {
            const qrFinal = qrResp.url ? new URL(qrResp.url) : parsedQr;
            if (isAllowedUnahHost(qrFinal.hostname)) {
              const qrHtml = (await qrResp.text()).slice(0, 220000);
              const found = await extractStudentPhotoFromHtml(qrHtml, qrFinal.toString(), '');
              if (found) {
                carnetImageUrl = found;
                source = 'Código QR UNAH';
              }
            }
          }
        }
      } catch {
        // Ignore QR fallback error
      }
    }

    if (!stored && !cleanQr) {
      return res.status(400).json({
        error:
          'Vincula tu cuenta UNAH o guarda el enlace de tu código QR UNAH para obtener automáticamente tu foto de carnet.',
      });
    }

    return res.json({
      ok: true,
      found: Boolean(carnetImageUrl),
      carnetImageUrl,
      source,
      message: carnetImageUrl
        ? `Fotografía del carnet obtenida automáticamente desde ${source}.`
        : notes[0] ||
          'Los portales de la UNAH solicitaron verificación interactiva (reCAPTCHA/SSO) y no expusieron la fotografía automáticamente. Puedes subirla o enlazar tu QR de carnet.',
    });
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
    const cleanAccount = String(accountNumber ?? '').replace(/\s+/g, '').slice(0, 32);
    const cleanVoaePass = String(voaePassword ?? '').slice(0, 160);

    // 1. Direct linking & sync with https://articulo140-voae.unah.edu.hn/st/activities
    if (cleanAccount || cleanVoaePass) {
      if (!/^\d{8,15}$/.test(cleanAccount) || cleanVoaePass.length < 4) {
        return res.status(400).json({
          error:
            'Ingresa un número de cuenta UNAH válido (11 dígitos) y tu contraseña del portal Artículo 140.',
        });
      }

      const bindingCheck = await validateAndBindUniversityAccount({
        accountNumber: cleanAccount,
        uid: authUser.uid,
        email: authUser.email,
        persistBinding: true,
      });
      if (!bindingCheck.ok) {
        return res.status(409).json({
          error: bindingCheck.error,
          requiresSeparateFirestoreAccount: true,
        });
      }

      const portalRes = await attemptArticulo140PortalSync(cleanAccount, cleanVoaePass);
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

      const nowIso = new Date().toISOString();
      await saveEncryptedVoaeCredentials(authUser.uid, {
        accountNumber: cleanAccount,
        voaePassword: cleanVoaePass,
        linkedAt: nowIso,
        lastSyncAt: nowIso,
      });

      return res.json({
        ok: true,
        found: true,
        voaeLinked: true,
        art140Hours: portalRes.hours,
        activities: portalRes.activities,
        source: 'articulo140-voae',
        syncedAt: nowIso,
        message: `Historial Artículo 140 vinculado y actualizado automáticamente desde articulo140-voae.unah.edu.hn (${portalRes.activities.length} actividades detectadas).`,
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
        voaeLinked: true,
        art140Hours: hours,
        activities: [],
        source: 'constancia',
        syncedAt: new Date().toISOString(),
        message: foundAny
          ? 'Horas del Artículo 140 extraídas y actualizadas desde tu constancia VOAE.'
          : 'No se detectaron horas numéricas claras por área en el texto pegado.',
      });
    }

    // 3. Automatic query using stored VOAE credentials or linked UNAH credentials
    const storedVoae = await loadEncryptedVoaeCredentials(authUser.uid);
    if (storedVoae) {
      const portalRes = await attemptArticulo140PortalSync(
        storedVoae.accountNumber,
        storedVoae.voaePassword
      );
      if (portalRes.status === 'synced' && portalRes.hours) {
        const nowIso = new Date().toISOString();
        await saveEncryptedVoaeCredentials(authUser.uid, {
          ...storedVoae,
          lastSyncAt: nowIso,
        });
        return res.json({
          ok: true,
          found: true,
          voaeLinked: true,
          art140Hours: portalRes.hours,
          activities: portalRes.activities,
          source: 'articulo140-voae',
          syncedAt: nowIso,
          message: `Horas y actividades actualizadas automáticamente desde articulo140-voae.unah.edu.hn (${portalRes.activities.length} actividades).`,
        });
      }
      if (portalRes.status === 'invalid_credentials') {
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
            'Tu contraseña guardada del portal Artículo 140 expiró o cambió. Vuelve a vincular tus credenciales de articulo140-voae.unah.edu.hn.',
        });
      }
    }

    const storedUnah = await loadEncryptedUnahCredentials(authUser.uid);
    if (!storedUnah) {
      return res.status(404).json({
        error:
          'Vincula tu cuenta del portal Artículo 140 (articulo140-voae.unah.edu.hn) para actualizar tus horas automáticamente.',
        requiresLink: true,
        requiresVoaeCredentials: true,
      });
    }

    const [portalFromUnah, registroRes] = await Promise.all([
      attemptArticulo140PortalSync(storedUnah.accountNumber, storedUnah.unahPassword),
      attemptRegistroUnahSync(storedUnah.accountNumber, storedUnah.unahPassword, []),
    ]);

    if (portalFromUnah.status === 'synced' && portalFromUnah.hours) {
      const nowIso = new Date().toISOString();
      await saveEncryptedVoaeCredentials(authUser.uid, {
        accountNumber: storedUnah.accountNumber,
        voaePassword: storedUnah.unahPassword,
        linkedAt: nowIso,
        lastSyncAt: nowIso,
      });
      return res.json({
        ok: true,
        found: true,
        voaeLinked: true,
        art140Hours: portalFromUnah.hours,
        activities: portalFromUnah.activities,
        source: 'articulo140-voae',
        syncedAt: nowIso,
        message: `Horas del Artículo 140 actualizadas automáticamente desde articulo140-voae.unah.edu.hn (${portalFromUnah.activities.length} actividades).`,
      });
    }

    if (registroRes.art140Hours) {
      return res.json({
        ok: true,
        found: true,
        voaeLinked: true,
        art140Hours: registroRes.art140Hours,
        activities: [],
        source: 'registro-voae',
        syncedAt: new Date().toISOString(),
        message: 'Horas del Artículo 140 sincronizadas automáticamente desde Registro UNAH.',
      });
    }

    return res.json({
      ok: true,
      found: false,
      voaeLinked: false,
      art140Hours: null,
      activities: [],
      requiresVoaeCredentials: portalFromUnah.status === 'invalid_credentials',
      source: 'articulo140-voae',
      syncedAt: new Date().toISOString(),
      message:
        portalFromUnah.status === 'invalid_credentials'
          ? 'El portal Artículo 140 (articulo140-voae.unah.edu.hn) utiliza una contraseña propia distinta a Registro/Campus. Usa "Vincular Portal Art. 140" e ingresa esa contraseña.'
          : registroRes.status === 'synced'
            ? 'Sesión verificada, pero no se pudo leer el desglose de Artículo 140 automáticamente. Puedes vincular tu clave de articulo140-voae.unah.edu.hn o pegar tu constancia.'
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
      let activities = details.activities;
      let summary = details.campusSummary;

      if (finalGrade === 0 && activities.length === 0 && process.env.GEMINI_API_KEY) {
        try {
          const aiResp = await generateWithResilience({
            contents: `Extrae el puntaje acumulado actual (%) y lista de actividades/calificaciones de la asignatura "${courseCode} ${courseName}" desde este reporte de Campus Virtual UNAH:\n${htmlToStructuredText(cleanPasted).slice(0, 14000)}`,
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                grade: { type: Type.INTEGER },
                summary: { type: Type.STRING },
                activities: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      gradeText: { type: Type.STRING },
                      percentage: { type: Type.INTEGER },
                    },
                    required: ['name', 'gradeText'],
                  },
                },
              },
              required: ['grade', 'summary', 'activities'],
            },
          });
          const parsed = JSON.parse((aiResp.text ?? '{}').trim()) as {
            grade?: number;
            summary?: string;
            activities?: CampusActivityRow[];
          };
          finalGrade = Math.min(100, Math.max(0, Math.round(Number(parsed.grade) || 0)));
          if (Array.isArray(parsed.activities) && parsed.activities.length > 0) {
            activities = parsed.activities.slice(0, 10);
          }
          if (parsed.summary?.trim()) {
            summary = parsed.summary.trim().slice(0, 280);
          }
        } catch {
          // Keep deterministic result
        }
      }

      return res.json({
        ok: true,
        found: finalGrade > 0 || activities.length > 0,
        courseCode: cleanCode,
        courseName: courseName || cleanCode,
        grade: finalGrade,
        activities,
        campusSummary: summary,
        courseUrl: 'https://campusvirtualtrimestral.unah.edu.hn/my/',
        message:
          activities.length > 0 || finalGrade > 0
            ? `Avance detectado para ${cleanCode}: ${finalGrade}% (${activities.length} evaluaciones).`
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
      stored.unahUser,
      stored.unahPassword,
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
        .update(`${appOrigin}-nsis-v4`)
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

      const allowedHosts = new Set(['www.unah.edu.hn', 'serviciosestudiantiles.unah.edu.hn']);
      if (parsed.protocol !== 'https:' || !allowedHosts.has(parsed.hostname)) {
        return res.status(403).json({ error: 'Dominio de imagen no permitido.' });
      }

      const upstream = await fetch(parsed.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(7000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)' },
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: 'No se pudo obtener el logo desde UNAH.' });
      }

      const contentType = upstream.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) {
        return res.status(400).json({ error: 'El recurso no es una imagen válida.' });
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', contentType);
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
    const rawJson = (rawTextOutput ?? '{}').trim();
    const parsed = JSON.parse(rawJson) as {
      careerName?: string;
      facultyName?: string;
      courses?: Array<Record<string, unknown>>;
    };

    const sanitizedCourses = (parsed.courses ?? [])
      .map((c, idx) => sanitizeAnalyzedCourse(c, idx))
      .filter((c): c is AnalyzedCourse => c !== null);

    if (sanitizedCourses.length === 0) {
      return res.status(422).json({
        error:
          'No se pudieron identificar asignaturas válidas en el documento enviado. Verifica que el PDF o página web contenga la tabla de clases del plan de estudio.',
      });
    }

    const uniqueMap = new Map<string, AnalyzedCourse>();
    for (const course of sanitizedCourses) {
      const key = normalizeCourseCode(course.code);
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, course);
      }
    }

    return res.json({
      careerName: String(parsed.careerName || careerHint || 'Carrera UNAH').trim().slice(0, 160),
      facultyName: String(parsed.facultyName || '').trim().slice(0, 160),
      courses: Array.from(uniqueMap.values()),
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

      if (fileBase64 && mimeType && textMimes.includes(mimeType)) {
        const decoded = Buffer.from(fileBase64, 'base64').toString('utf-8').slice(0, 180000);
        plainInputText =
          mimeType === 'text/html' || mimeType === 'application/xhtml+xml'
            ? htmlToStructuredText(decoded)
            : decoded;
      }

      if (plainInputText.trim()) {
        const { rows: deterministicRows, detectedCareer } = extractRegistroUnahDeterministic(
          plainInputText,
          existingCourses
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

          return res.json({
            source: 'registro-unah',
            detectedCareer,
            grades: enriched,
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
A) El Historial Académico del Sistema de Registro UNAH (/Estudiantes/HistorialEstudiante.aspx).
B) El reporte general de calificaciones del Campus Virtual Trimestral UNAH (/grade/report/overview/index.php), con los puntajes del período en curso.

Extrae TODAS las asignaturas, talleres, prácticas o unipersonales encontrados con sus puntajes oficiales, UV, período y carrera detectada.${pensumContext}

Reglas:
1. Limpia el código oficial UNAH quitando números de sección como "-1400".
2. Si coincide con una asignatura del pensum, pon el código exacto en "matchedExistingCode".
3. Convierte la calificación o puntaje del período a número 0..100 (-1 si no tiene puntaje aún).
4. Clasifica "courseType" ("asignatura", "taller", "practica", "unipersonal") y dificultad.${plainInputText ? `\n\nContenido oficial:\n${plainInputText.slice(0, 80000)}` : ''}`;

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
            period: String(item.period ?? '').trim().slice(0, 48),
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

      return res.json({
        source: 'ai-extract',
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
      const { qrUrl, existingCourses = [] } = req.body as {
        qrUrl?: string;
        existingCourses?: Array<{ code: string; name: string }>;
      };

      const raw = String(qrUrl ?? '').trim();
      if (!raw) {
        return res.status(400).json({ error: 'Ingresa, pega o escanea tu código QR de Registro UNAH.' });
      }

      const existingByNorm = new Map<string, { code: string; name: string }>();
      for (const c of existingCourses) {
        existingByNorm.set(normalizeCourseCode(c.code), c);
      }

      const extractCoursesFromPlainText = (plainText: string) => {
        const { rows: registroRows } = extractRegistroUnahDeterministic(plainText, existingCourses);
        const enrolledMap = new Map<
          string,
          { code: string; name: string; uv: number; period: string; grade?: number; courseType: CourseType }
        >();

        for (const r of registroRows) {
          enrolledMap.set(normalizeCourseCode(r.code), {
            code: r.code,
            name: r.name,
            uv: r.uv,
            period: r.period,
            grade: r.grade ?? 0,
            courseType: r.courseType,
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
                courseType: inferCourseTypeServer(candidateName),
              });
            }
          }
        }
        return Array.from(enrolledMap.values());
      };

      const looksLikeUrl = /^[a-z]+:\/\//i.test(raw);
      if (!looksLikeUrl) {
        // Handle structured text encoded directly in some UNAH QRs (Carnet / Forma 03 summary)
        const profileData = extractRegistroStudentProfile(raw);
        const foundCourses = extractCoursesFromPlainText(raw);
        if (
          !profileData.studentName &&
          !profileData.studentAccountNumber &&
          !profileData.detectedCareer &&
          foundCourses.length === 0
        ) {
          return res.status(400).json({
            error:
              'El contenido del QR no es una URL oficial de la UNAH ni contiene datos estudiantiles reconocibles.',
          });
        }

        const verifiedPlainUser = await verifyFirebaseBearerToken(req);
        if (verifiedPlainUser?.emailVerified && profileData.studentAccountNumber) {
          const check = await validateAndBindUniversityAccount({
            accountNumber: profileData.studentAccountNumber,
            uid: verifiedPlainUser.uid,
            email: verifiedPlainUser.email,
            persistBinding: false,
          });
          if (!check.ok) {
            return res.status(409).json({
              error: check.error,
              requiresSeparateFirestoreAccount: true,
            });
          }
        }

        return res.json({
          ok: true,
          requiresLogin: false,
          unreachable: false,
          authenticatedViaRegistro: false,
          url: '',
          studentName: profileData.studentName,
          studentAccountNumber: profileData.studentAccountNumber,
          detectedCareer: profileData.detectedCareer,
          detectedFaculty: profileData.detectedFaculty,
          carnetImageUrl: '',
          courses: foundCourses,
          message: 'Información estudiantil leída directamente desde el código QR.',
        });
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(raw);
      } catch {
        return res.status(400).json({
          error: 'La dirección del código QR no tiene un formato URL válido.',
        });
      }

      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return res.status(400).json({ error: 'Solo se permiten enlaces http:// o https://.' });
      }

      if (!isAllowedUnahHost(parsedUrl.hostname)) {
        return res.status(400).json({
          error:
            'Por seguridad, solo se pueden consultar enlaces oficiales del dominio *.unah.edu.hn.',
        });
      }

      const verifiedUser = await verifyFirebaseBearerToken(req);
      const storedCreds =
        verifiedUser && verifiedUser.emailVerified
          ? await loadEncryptedUnahCredentials(verifiedUser.uid)
          : null;

      let html = '';
      let finalUrl = parsedUrl.toString();
      let cookieHeader = '';
      let authenticatedViaRegistro = false;
      let directImageDataUrl = '';
      let fetchStatus = 0;

      const fetchQrTarget = async (target: string, cookie = '') => {
        const resp = await fetch(target, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(7500),
          headers: {
            ...(cookie ? { Cookie: cookie } : {}),
            'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
            Accept: 'text/html,application/xhtml+xml,image/*,text/plain;q=0.9,*/*;q=0.8',
          },
        });
        let resolvedUrl = target;
        if (resp.url) {
          const redirected = new URL(resp.url);
          if (!isAllowedUnahHost(redirected.hostname)) {
            throw new Error('OUTSIDE_UNAH');
          }
          resolvedUrl = redirected.toString();
        }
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
        return (
          /LoginEstudiantes\.aspx|login\/index\.php/i.test(pageUrl) ||
          /txtCuenta|LoginEstudiantes/i.test(rawHtml) ||
          ((lowerHtml.includes('iniciar sesión') || lowerHtml.includes('iniciar sesion')) &&
            (lowerHtml.includes('contraseña') || lowerHtml.includes('clave')))
        );
      };

      try {
        let attempt = await fetchQrTarget(parsedUrl.toString());
        fetchStatus = attempt.status;
        finalUrl = attempt.finalUrl;
        html = attempt.html;
        directImageDataUrl = attempt.imageDataUrl;

        const needsAuthRetry =
          storedCreds &&
          !directImageDataUrl &&
          (!attempt.ok || checkIsLoginHtml(finalUrl, html));

        if (needsAuthRetry && storedCreds) {
          const session = await createRegistroSessionJar(
            storedCreds.accountNumber,
            storedCreds.unahPassword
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
          return res.json({
            ok: true,
            requiresLogin: fetchStatus === 401 || fetchStatus === 403,
            unreachable: fetchStatus !== 401 && fetchStatus !== 403,
            authenticatedViaRegistro: false,
            url: finalUrl,
            studentName: '',
            studentAccountNumber: storedCreds?.accountNumber || '',
            detectedCareer: '',
            detectedFaculty: '',
            carnetImageUrl: '',
            courses: [],
            message: `Registro UNAH respondió con estado HTTP ${fetchStatus}. Si el portal requiere sesión activa, vincula tu cuenta UNAH primero.`,
          });
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'OUTSIDE_UNAH') {
          return res.status(400).json({
            error: 'El enlace redirigió fuera del dominio oficial unah.edu.hn.',
          });
        }
        return res.json({
          ok: true,
          requiresLogin: false,
          unreachable: true,
          authenticatedViaRegistro: false,
          url: finalUrl,
          studentName: '',
          studentAccountNumber: storedCreds?.accountNumber || '',
          detectedCareer: '',
          detectedFaculty: '',
          carnetImageUrl: '',
          courses: [],
          message:
            'No se pudo conectar directamente con el enlace de Registro UNAH (puede requerir sesión iniciada o estar temporalmente lento).',
        });
      }

      if (directImageDataUrl) {
        const urlProfile = extractRegistroStudentProfile('', finalUrl);
        return res.json({
          ok: true,
          requiresLogin: false,
          unreachable: false,
          authenticatedViaRegistro,
          url: finalUrl,
          studentName: '',
          studentAccountNumber: urlProfile.studentAccountNumber || storedCreds?.accountNumber || '',
          detectedCareer: '',
          detectedFaculty: '',
          carnetImageUrl: directImageDataUrl,
          courses: [],
          message: 'Fotografía de credencial obtenida directamente desde el código QR UNAH.',
        });
      }

      const plainText = htmlToStructuredText(html);
      const profileData = extractRegistroStudentProfile(plainText, finalUrl);
      if (!profileData.studentAccountNumber && storedCreds?.accountNumber) {
        profileData.studentAccountNumber = storedCreds.accountNumber;
      }

      let foundCourses = extractCoursesFromPlainText(plainText);
      const looksLikeLogin =
        foundCourses.length === 0 &&
        !profileData.studentName &&
        checkIsLoginHtml(finalUrl, html);

      let carnetImageUrl =
        (await extractStudentPhotoFromHtml(
          html,
          finalUrl,
          cookieHeader,
          profileData.studentAccountNumber
        )) || '';

      if (looksLikeLogin) {
        return res.json({
          ok: true,
          requiresLogin: true,
          unreachable: false,
          authenticatedViaRegistro: false,
          url: finalUrl,
          studentName: '',
          studentAccountNumber: profileData.studentAccountNumber,
          detectedCareer: profileData.detectedCareer,
          detectedFaculty: profileData.detectedFaculty,
          carnetImageUrl,
          courses: [],
          message:
            'El código QR apunta al portal privado de Registro UNAH y requiere iniciar sesión. Vincula tu cuenta UNAH (pestaña Usuario y Contraseña) para habilitar acceso automático completo.',
        });
      }

      // If authenticated and photo wasn't on the QR page itself, check CarnetEstudiantil.aspx with the same session cookie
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
          // Skip optional secondary carnet page fetch
        }
      }

      // Optional Gemini fallback if the Registro QR HTML is non-login but lacks name/career/courses
      if (
        process.env.GEMINI_API_KEY &&
        plainText.trim().length > 40 &&
        (!profileData.studentName || (!profileData.detectedCareer && foundCourses.length === 0))
      ) {
        try {
          const aiResp = await generateWithResilience({
            contents: `Extrae datos académicos de esta página oficial de Registro UNAH / Carnet / Forma 03:\n${plainText.slice(0, 18000)}`,
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                studentName: { type: Type.STRING },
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
              required: ['studentName', 'studentAccountNumber', 'detectedCareer', 'detectedFaculty', 'courses'],
            },
          });
          const aiParsed = JSON.parse((aiResp.text ?? '{}').trim()) as {
            studentName?: string;
            studentAccountNumber?: string;
            detectedCareer?: string;
            detectedFaculty?: string;
            courses?: Array<{ code?: string; name?: string; uv?: number; period?: string }>;
          };
          if (!profileData.studentName && aiParsed.studentName?.trim()) {
            profileData.studentName = aiParsed.studentName.trim().slice(0, 120);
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
                  courseType: inferCourseTypeServer(rawName),
                };
              })
              .filter((x): x is NonNullable<typeof x> => x !== null);
          }
        } catch {
          // Continue with deterministic fields
        }
      }

      if (verifiedUser?.emailVerified && profileData.studentAccountNumber) {
        const qrBindingCheck = await validateAndBindUniversityAccount({
          accountNumber: profileData.studentAccountNumber,
          uid: verifiedUser.uid,
          email: verifiedUser.email,
          persistBinding: false,
        });
        if (!qrBindingCheck.ok) {
          return res.status(409).json({
            error: qrBindingCheck.error,
            requiresSeparateFirestoreAccount: true,
          });
        }
      }

      const detectedSummaryParts: string[] = [];
      if (carnetImageUrl) detectedSummaryParts.push('foto de credencial');
      if (profileData.studentName) detectedSummaryParts.push('nombre');
      if (profileData.studentAccountNumber) detectedSummaryParts.push('número de cuenta');
      if (profileData.detectedCareer) detectedSummaryParts.push('carrera');
      if (foundCourses.length > 0) detectedSummaryParts.push(`${foundCourses.length} clases`);

      return res.json({
        ok: true,
        requiresLogin: false,
        unreachable: false,
        authenticatedViaRegistro,
        url: finalUrl,
        studentName: profileData.studentName,
        studentAccountNumber: profileData.studentAccountNumber,
        detectedCareer: profileData.detectedCareer,
        detectedFaculty: profileData.detectedFaculty,
        carnetImageUrl,
        courses: foundCourses,
        message:
          detectedSummaryParts.length > 0
            ? `Acceso a Registro UNAH mediante QR completado (${detectedSummaryParts.join(', ')}).`
            : 'El enlace QR de la UNAH respondió correctamente, pero no expuso datos estudiantiles públicos.',
      });
    } catch (error) {
      console.error('Error inspecting UNAH QR URL:', error);
      return res.status(500).json({ error: 'No se pudo consultar el enlace del código QR.' });
    }
  });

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
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`UNAH Score server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
