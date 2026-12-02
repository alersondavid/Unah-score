import { ArrowRight, Compass, FileText, Link2, QrCode } from 'lucide-react';
import ayudaQrImg from '../assets/images/ayuda_qr_clases_1796113948416.jpg';
import ayudaPensumImg from '../assets/images/ayuda_subir_pensum_1796113946274.jpg';
import ayudaTrayectoriaImg from '../assets/images/ayuda_trayectoria_mapa_1796113948435.jpg';
import ayudaVincularImg from '../assets/images/ayuda_vincular_cuenta_1796113946701.jpg';

interface AyudaViewProps {
  onOpenUnahLink: () => void;
  onOpenUploadPensum: () => void;
  onGoToInProgress: () => void;
  onGoToTrayectoria: () => void;
}

export function AyudaView({
  onOpenUnahLink,
  onOpenUploadPensum,
  onGoToInProgress,
  onGoToTrayectoria,
}: AyudaViewProps) {
  const guides = [
    {
      step: 'Paso 1',
      title: 'Vincula tu Cuenta UNAH y Horas Artículo 140',
      description:
        'Ingresa tu usuario, contraseña y número de cuenta una única vez para conectar Registro UNAH, foto de carnet, horas del Artículo 140 (VOAE) por áreas y puntajes de Campus Virtual. También puedes descargar tu historial oficial en PDF con tu número de cuenta y credencial.',
      image: ayudaVincularImg,
      imageAlt: 'Ilustración de vinculación segura con portales UNAH',
      actionLabel: 'Vincular Cuenta UNAH',
      icon: Link2,
      onAction: onOpenUnahLink,
    },
    {
      step: 'Paso 2',
      title: 'Sube el Pensum y Consulta el Archivo Anual',
      description:
        'Descarga el PDF o guarda la página web (.html) del plan de estudios desde tu facultad. En el panel principal puedes comparar años completos (I, II y III PAC) en barras e instalar la app en Windows 10/11 o móvil con actualizaciones automáticas.',
      image: ayudaPensumImg,
      imageAlt: 'Ilustración de análisis de plan de estudio oficial',
      actionLabel: 'Subir Plan de Estudio',
      icon: FileText,
      onAction: onOpenUploadPensum,
    },
    {
      step: 'Paso 3',
      title: 'Clases en Curso, Código QR y Campus Virtual',
      description:
        'Pega o escanea el código QR de tu matrícula para cargar clases en curso (incluso sin puntaje publicado) y búscalas directamente en Campus Virtual UNAH para ver sus actividades y calificación parcial en tiempo real.',
      image: ayudaQrImg,
      imageAlt: 'Ilustración de escaneo QR y Campus Virtual',
      actionLabel: 'Ir a Clases en Curso',
      icon: QrCode,
      onAction: onGoToInProgress,
    },
    {
      step: 'Paso 4',
      title: 'Recorre tu Trayectoria y Planifica por Requisitos',
      description:
        'Explora tanto tus clases aprobadas como tus clases matriculadas en curso dentro del mapa interactivo por niveles, y genera tu plan de estudio sin repetir unidades cursadas ni aprobadas.',
      image: ayudaTrayectoriaImg,
      imageAlt: 'Ilustración de trayectoria académica por niveles',
      actionLabel: 'Ver Mi Trayectoria',
      icon: Compass,
      onAction: onGoToTrayectoria,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Centro de Ayuda Rápida · UNAH Score
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
          Guía visual sencilla para usar la plataforma en cuatro pasos sin complicaciones. Recuerda que todas tus notas aprobadas y puntajes del período provienen de los portales oficiales de la UNAH.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {guides.map((item) => {
          const Icon = item.icon;
          return (
            <article
              key={item.step}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/10] bg-slate-100 dark:bg-slate-800 overflow-hidden border-b border-slate-200 dark:border-slate-800">
                <img
                  src={item.image}
                  alt={item.imageAlt}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400 flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.step}</span>
                  </p>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={item.onAction}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors w-full sm:w-auto self-start"
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
