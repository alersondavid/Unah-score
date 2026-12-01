import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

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

export interface AnalyzedCourse {
  code: string;
  name: string;
  uv: number;
  difficulty: 'facil' | 'media' | 'dificil';
  difficultyScore: number;
  difficultyReason: string;
  prerequisites: string[];
  blockOrder: number;
}

function sanitizeAnalyzedCourse(raw: Record<string, unknown>, idx: number): AnalyzedCourse | null {
  const code = String(raw.code ?? '').trim().toUpperCase().slice(0, 24);
  const name = String(raw.name ?? '').trim().slice(0, 160);
  if (code.length < 2 || name.length < 2) {
    return null;
  }

  const rawUv = Math.round(Number(raw.uv) || 4);
  const uv = Math.min(12, Math.max(1, rawUv));

  const rawDiff = String(raw.difficulty ?? 'media').toLowerCase().trim();
  let difficulty: 'facil' | 'media' | 'dificil' = 'media';
  if (rawDiff === 'facil' || rawDiff === 'fácil') difficulty = 'facil';
  else if (rawDiff === 'dificil' || rawDiff === 'difícil') difficulty = 'dificil';

  const rawScore = Math.round(Number(raw.difficultyScore) || (difficulty === 'facil' ? 3 : difficulty === 'dificil' ? 8 : 5));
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
    difficulty,
    difficultyScore,
    difficultyReason: difficultyReason || (
      difficulty === 'facil'
        ? 'Asignatura general o introductoria con carga teórica accesible.'
        : difficulty === 'dificil'
          ? 'Asignatura troncal con alta exigencia analítica, cálculo o laboratorio.'
          : 'Asignatura disciplinar de complejidad intermedia.'
    ),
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
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
        },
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
        // Fallback catalog remains intact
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
      if (q.includes(kwNorm) || kwNorm.includes(q)) {
        score += 45;
      }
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
        .map((f) => ({
          faculty: f,
          score: scoreFacultyMatch(f, searchHint),
        }))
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
      if (!rawUrl) {
        return res.status(400).json({ error: 'Falta parámetro url.' });
      }

      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return res.status(400).json({ error: 'URL inválida.' });
      }

      const allowedHosts = new Set([
        'www.unah.edu.hn',
        'serviciosestudiantiles.unah.edu.hn',
      ]);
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

  app.post('/api/pensum/analyze', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'No se encontró la clave GEMINI_API_KEY configurada en el servidor.',
        });
      }

      const { fileBase64, mimeType, rawText, careerHint } = req.body as {
        fileBase64?: string;
        mimeType?: string;
        rawText?: string;
        careerHint?: string;
      };

      if (!fileBase64 && (!rawText || !rawText.trim())) {
        return res.status(400).json({
          error: 'Debes subir un archivo del pensum (PDF, imagen, CSV o TXT) o pegar el texto del plan de estudios.',
        });
      }

      const systemInstruction = `Eres un asesor académico experto de la Universidad Nacional Autónoma de Honduras (UNAH).
Tu tarea es extraer TODAS las asignaturas de un pensum o plan de estudios universitario y clasificar su nivel de dificultad real para un estudiante de la UNAH.

Reglas estrictas de extracción y clasificación:
1. Extrae cada clase con su código oficial UNAH (ej. MM-110, IS-210, FS-100, EG-011, SC-101), nombre completo en español, Unidades Valorativas (UV, entero entre 1 y 12), códigos de requisitos previos (array vacío si no tiene) y bloque/período sugerido (blockOrder, entero 1..20).
2. Clasifica cada asignatura en UNA de estas tres dificultades:
   - "facil" (difficultyScore 1-3): Clases generales (Español, Sociología, Filosofía, Historia de Honduras, Educación Física, Arte, Optativas de Humanidades, Inglés I, Metodología de Estudio, Redacción, Ética) o materias introductorias con baja tasa de reprobación.
   - "media" (difficultyScore 4-6): Materias disciplinares intermedias, administración, programación inicial, bases de datos básicas, legislación, estadística descriptiva.
   - "dificil" (difficultyScore 7-10): Materias filtro de alta exigencia en UNAH como Cálculo I/II/III, Álgebra Lineal, Ecuaciones Diferenciales, Física General I/II, Química Orgánica, Anatomía, Fisiología, Bioquímica, Estructuras de Datos, Algoritmos, Sistemas Operativos, Contabilidad Avanzada, Termodinámica, Circuitos, Econometría.
3. Redacta "difficultyReason" en español claro y conciso (máximo 180 caracteres) explicando por qué la clase es fácil, media o difícil.
4. Detecta el nombre de la carrera si aparece en el documento (o usa el contexto dado).`;

      const promptText = `Analiza este pensum de la UNAH${careerHint ? ` (Carrera indicada: ${careerHint})` : ''}.
Extrae todas las asignaturas que aparezcan, sus códigos, UV, requisitos, bloque sugerido y clasifica cuidadosamente cuáles son fáciles ("facil"), medias ("media") y difíciles ("dificil").${rawText ? `\n\nContenido textual del pensum:\n${rawText.slice(0, 60000)}` : ''}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (fileBase64 && mimeType) {
        const allowedMimeTypes = [
          'application/pdf',
          'image/png',
          'image/jpeg',
          'image/webp',
          'text/plain',
          'text/csv',
        ];
        if (!allowedMimeTypes.includes(mimeType)) {
          return res.status(400).json({
            error: `Tipo de archivo no compatible (${mimeType}). Usa PDF, PNG, JPG, WEBP, CSV o TXT.`,
          });
        }

        if (mimeType === 'text/plain' || mimeType === 'text/csv') {
          const decodedText = Buffer.from(fileBase64, 'base64').toString('utf-8');
          parts.push({
            text: `${promptText}\n\nArchivo adjunto (${mimeType}):\n${decodedText.slice(0, 60000)}`,
          });
        } else {
          parts.push({
            inlineData: {
              mimeType,
              data: fileBase64,
            },
          });
          parts.push({ text: promptText });
        }
      } else {
        parts.push({ text: promptText });
      }

      const response = await generateWithResilience({
        contents: { parts },
        systemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            careerName: {
              type: Type.STRING,
              description: 'Nombre de la carrera universitaria detectada en el pensum.',
            },
            courses: {
              type: Type.ARRAY,
              description: 'Lista completa de asignaturas extraídas del pensum.',
              items: {
                type: Type.OBJECT,
                properties: {
                  code: { type: Type.STRING, description: 'Código UNAH de la asignatura (ej. MM-110).' },
                  name: { type: Type.STRING, description: 'Nombre de la asignatura.' },
                  uv: { type: Type.INTEGER, description: 'Unidades Valorativas (1-12).' },
                  difficulty: { type: Type.STRING, description: 'facil, media, o dificil' },
                  difficultyScore: { type: Type.INTEGER, description: 'Puntuación de dificultad del 1 al 10.' },
                  difficultyReason: { type: Type.STRING, description: 'Razón breve de la clasificación de dificultad.' },
                  prerequisites: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Códigos de requisitos previos.',
                  },
                  blockOrder: { type: Type.INTEGER, description: 'Período o bloque sugerido en el pensum (1 a 20).' },
                },
                required: ['code', 'name', 'uv', 'difficulty', 'difficultyScore', 'difficultyReason', 'prerequisites', 'blockOrder'],
              },
            },
          },
          required: ['careerName', 'courses'],
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson) as {
        careerName?: string;
        courses?: Array<Record<string, unknown>>;
      };

      const sanitizedCourses = (parsed.courses ?? [])
        .map((c, idx) => sanitizeAnalyzedCourse(c, idx))
        .filter((c): c is AnalyzedCourse => c !== null);

      if (sanitizedCourses.length === 0) {
        return res.status(422).json({
          error: 'No se pudieron identificar asignaturas válidas en el documento enviado. Intenta con una imagen más nítida o pega la lista de clases.',
        });
      }

      // Deduplicate by course code
      const uniqueMap = new Map<string, AnalyzedCourse>();
      for (const course of sanitizedCourses) {
        if (!uniqueMap.has(course.code)) {
          uniqueMap.set(course.code, course);
        }
      }

      return res.json({
        careerName: String(parsed.careerName || careerHint || 'Carrera UNAH').trim().slice(0, 160),
        courses: Array.from(uniqueMap.values()),
      });
    } catch (error) {
      console.error('Error analyzing pensum:', error);
      const formatted = formatGeminiError(error, 'Error interno al analizar el pensum.');
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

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
  const match = text.match(/(?:^|\n)\s*Carrera\s*[:\t]+\s*([^\n\t]{3,120})/i);
  if (!match) return '';
  const candidate = match[1].replace(/\s{2,}.*$/, '').trim();
  if (candidate.length < 3 || candidate.toLowerCase().includes('centro')) return '';
  return candidate.slice(0, 160);
}

interface DeterministicRegistroRow {
  code: string;
  name: string;
  grade: number | null;
  uv: number;
  period: string;
  observation: string;
  matchedExistingCode: string;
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

  // Pattern A: CODE  NAME  UV  [SECTION]  YEAR  PERIOD  GRADE  OBS
  const patternA =
    /^([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+(.+?)\s+(\d{1,2})(?:\s+\d{3,5})?\s+(20\d{2}|19\d{2})\s+([123]|I{1,3})\s+(\d{1,3}(?:[.,]\d+)?|-+|S\/N)\s+(APR|RPB|NSP|ABD|EQV|SUF|REP|APROBADA|REPROBADA)\b/i;

  // Pattern B: CODE  NAME  UV  [SECTION]  YEAR-PERIOD (e.g. 2024-1 or 2024 - II PAC)  GRADE  OBS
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

    const name = m[2].replace(/\s+/g, ' ').trim().slice(0, 160);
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
      name: matched ? matched.name : name,
      grade,
      uv,
      period,
      observation: observation.slice(0, 24),
      matchedExistingCode: matched ? matched.code : '',
    });
  }

  return { rows, detectedCareer };
}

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
            'Pega la información de tu Historial Académico del Sistema de Registro UNAH o Campus Virtual, o sube el archivo PDF/HTML/captura.',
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

      // 1. Fast deterministic extraction for Sistema de Registro UNAH tables (text, CSV, HTML)
      if (plainInputText.trim()) {
        const { rows: deterministicRows, detectedCareer } = extractRegistroUnahDeterministic(
          plainInputText,
          existingCourses
        );

        if (deterministicRows.length > 0) {
          // Classify difficulty only for new approved courses not already in existingCourses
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

      // 2. Fallback to Gemini AI for PDFs, screenshots, or unstructured Campus Virtual text
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'Falta GEMINI_API_KEY en el servidor.' });
      }

      const existingByNorm = new Map<string, string>();
      for (const c of existingCourses) {
        existingByNorm.set(normalizeCourseCode(c.code), c.code);
      }

      const pensumContext =
        Array.isArray(existingCourses) && existingCourses.length > 0
          ? `\n\nAsignaturas ya existentes en el pensum del estudiante (úsalas para emparejar "matchedExistingCode" cuando corresponda, ignorando guiones como MM110 vs MM-110):\n${JSON.stringify(existingCourses.slice(0, 120))}`
          : '';

      const promptText = `Eres un extractor experto de registros académicos de la Universidad Nacional Autónoma de Honduras (UNAH).
El documento puede provenir de:
A) El Historial Académico del Sistema de Registro / Servicios Estudiantiles UNAH (/Estudiantes/HistorialEstudiante.aspx), que incluye columnas como Código, Asignatura, UV, Sección, Año, Período (1, 2 o 3), Calificación y Observación (APR = Aprobada, RPB = Reprobada, NSP = No se presentó, ABD = Abandonó, EQV = Equivalencia, SUF = Suficiencia).
B) El reporte general de calificaciones del Campus Virtual Trimestral UNAH (/grade/report/overview/index.php).

Extrae TODAS las asignaturas encontradas con sus calificaciones y datos, además del nombre de la carrera si aparece en el encabezado ("detectedCareer").${pensumContext}

Reglas:
1. Limpia el código oficial UNAH (ej. "MM-110", "IS-310", "EG-011") quitando números de sección como "-1400" o "-0800", y deja el nombre legible de la asignatura en español.
2. Si la clase coincide con una asignatura existente del pensum del estudiante (incluyendo variaciones sin guion como MM110 vs MM-110), coloca su código exacto en "matchedExistingCode" (si no coincide, deja "").
3. Convierte la calificación a número entre 0 y 100. Si aparece "-", vacío o sin nota aún, usa -1.
4. Extrae las Unidades Valorativas ("uv", entero 1-12; si no aparece en Campus Virtual, estima según UNAH o usa 4).
5. Extrae el período académico normalizado como "YYYY - I PAC", "YYYY - II PAC" o "YYYY - III PAC" si aparecen Año y Período en el historial (ej. Año 2025, Período 2 -> "2025 - II PAC"). Si no aparece período, deja "".
6. Extrae "observation" si aparece (ej. "APR", "RPB", "NSP", "ABD", "EQV", "SUF", o "" si no aparece).
7. Clasifica "difficulty" ("facil", "media" o "dificil") con "difficultyScore" (1-10) y "difficultyReason" breve en español.${plainInputText ? `\n\nContenido copiado:\n${plainInputText.slice(0, 80000)}` : ''}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (fileBase64 && mimeType && !textMimes.includes(mimeType)) {
        parts.push({
          inlineData: { mimeType, data: fileBase64 },
        });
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
            String(item.matchedExistingCode ?? '').trim().toUpperCase().slice(0, 24) ||
            matchedByNorm;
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
            'No se encontraron asignaturas o calificaciones válidas. Copia toda la tabla del Historial Académico del Sistema de Registro o sube el PDF/captura.',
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
            'No se pudo decodificar el código QR localmente en la imagen. Asegúrate de que la captura esté nítida y sin recortar el código.',
        });
      }

      const safeMime =
        mimeType && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(mimeType)
          ? mimeType
          : 'image/png';

      const response = await generateWithResilience({
        contents: {
          parts: [
            { inlineData: { mimeType: safeMime, data: fileBase64 } },
            {
              text: 'Lee el contenido exacto codificado dentro del código QR presente en esta imagen (normalmente una dirección URL de verificación de la UNAH o texto de Forma 03 / perfil estudiantil). Devuelve únicamente el texto o URL decodificado en "decodedText". Si no existe ningún QR legible, deja "decodedText" vacío.',
            },
          ],
        },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            decodedText: {
              type: Type.STRING,
              description: 'Contenido textual o URL exacta codificada en el código QR.',
            },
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

  function isAllowedUnahHost(hostname: string): boolean {
    const host = hostname.toLowerCase();
    return host === 'unah.edu.hn' || host.endsWith('.unah.edu.hn');
  }

  app.post('/api/unah/qr-inspect', async (req, res) => {
    try {
      const { qrUrl, existingCourses = [] } = req.body as {
        qrUrl?: string;
        existingCourses?: Array<{ code: string; name: string }>;
      };

      const raw = String(qrUrl ?? '').trim();
      if (!raw) {
        return res.status(400).json({ error: 'Ingresa o pega la dirección del código QR.' });
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(raw);
      } catch {
        return res.status(400).json({
          error: 'El contenido no es una dirección URL válida (debe iniciar con https:// o http://).',
        });
      }

      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return res.status(400).json({ error: 'Solo se permiten enlaces http:// o https://.' });
      }

      if (!isAllowedUnahHost(parsedUrl.hostname)) {
        return res.status(400).json({
          error:
            'Por seguridad, solo se pueden consultar enlaces oficiales del dominio *.unah.edu.hn. Puedes guardar igualmente cualquier dirección QR en tu perfil.',
        });
      }

      let html = '';
      let finalUrl = parsedUrl.toString();
      try {
        const response = await fetch(parsedUrl.toString(), {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(7000),
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; UNAHScore/1.0)',
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
          },
        });
        if (response.url) {
          const redirected = new URL(response.url);
          if (!isAllowedUnahHost(redirected.hostname)) {
            return res.status(400).json({
              error: 'El enlace redirigió fuera del dominio oficial unah.edu.hn.',
            });
          }
          finalUrl = redirected.toString();
        }
        if (!response.ok) {
          return res.json({
            ok: true,
            requiresLogin: false,
            unreachable: true,
            url: finalUrl,
            detectedCareer: '',
            courses: [],
            message: `El servidor de la UNAH respondió con estado HTTP ${response.status}. Verifica si el enlace requiere sesión abierta o si el sistema está temporalmente caído.`,
          });
        }
        html = (await response.text()).slice(0, 220000);
      } catch {
        return res.json({
          ok: true,
          requiresLogin: false,
          unreachable: true,
          url: finalUrl,
          detectedCareer: '',
          courses: [],
          message:
            'No se pudo conectar directamente con el enlace UNAH (puede requerir sesión iniciada o estar caído temporalmente).',
        });
      }

      const plainText = htmlToStructuredText(html);
      const lower = plainText.toLowerCase();
      const { rows: registroRows, detectedCareer } = extractRegistroUnahDeterministic(
        plainText,
        existingCourses
      );

      // Detect course codes from Forma 03 / Enrollment confirmation pages
      const existingByNorm = new Map<string, { code: string; name: string }>();
      for (const c of existingCourses) {
        existingByNorm.set(normalizeCourseCode(c.code), c);
      }

      const enrolledMap = new Map<
        string,
        { code: string; name: string; uv: number; period: string }
      >();

      for (const r of registroRows) {
        enrolledMap.set(normalizeCourseCode(r.code), {
          code: r.code,
          name: r.name,
          uv: r.uv,
          period: r.period,
        });
      }

      if (enrolledMap.size === 0) {
        const lines = plainText.split(/\r?\n/);
        for (const line of lines) {
          const cleaned = line.replace(/[\t;,]+/g, ' ').replace(/\s+/g, ' ').trim();
          const m = cleaned.match(/^([A-Z]{2,6}-?\d{2,4}[A-Z]?)\s+([A-ZÁÉÍÓÚÑ0-9 ,./()-]{3,120})(?:\s+(\d{1,2})\b)?/i);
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
            });
          }
        }
      }

      const foundCourses = Array.from(enrolledMap.values());
      const looksLikeLogin =
        foundCourses.length === 0 &&
        (lower.includes('iniciar sesión') ||
          lower.includes('iniciar sesion') ||
          lower.includes('número de cuenta') ||
          lower.includes('numero de cuenta') ||
          lower.includes('contraseña') ||
          lower.includes('login'));

      if (looksLikeLogin) {
        return res.json({
          ok: true,
          requiresLogin: true,
          unreachable: false,
          url: finalUrl,
          detectedCareer,
          courses: [],
          message:
            'El enlace del código QR apunta al portal privado de Servicios Estudiantiles UNAH que requiere sesión activa. Abre el enlace en tu navegador y pega el texto de tu Forma 03 o matrículas si deseas inscribirlas automáticamente.',
        });
      }

      return res.json({
        ok: true,
        requiresLogin: false,
        unreachable: false,
        url: finalUrl,
        detectedCareer,
        courses: foundCourses,
        message:
          foundCourses.length > 0
            ? `Se detectaron ${foundCourses.length} asignaturas desde el código QR.`
            : 'El enlace QR de la UNAH respondió correctamente, pero no contenía un listado público de asignaturas en curso.',
      });
    } catch (error) {
      console.error('Error inspecting UNAH QR URL:', error);
      return res.status(500).json({ error: 'No se pudo consultar el enlace del código QR.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UNAH Score server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
