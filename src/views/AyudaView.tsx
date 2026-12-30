import { useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookCheck,
  CalendarRange,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  Compass,
  Download,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  KeyRound,
  Laptop,
  LayoutDashboard,
  Link2,
  MonitorDown,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import ayudaArt140Img from '../assets/images/ayuda_art140_voae_1796647917630.jpg';
import ayudaPdfImg from '../assets/images/ayuda_pdf_historial_1796647916243.jpg';
import ayudaPlanImg from '../assets/images/ayuda_planificador_pac_1796647916801.jpg';
import ayudaQrImg from '../assets/images/ayuda_qr_clases_1796113948416.jpg';
import ayudaPensumImg from '../assets/images/ayuda_subir_pensum_1796113946274.jpg';
import ayudaTrayectoriaImg from '../assets/images/ayuda_trayectoria_mapa_1796113948435.jpg';
import ayudaVincularImg from '../assets/images/ayuda_vincular_cuenta_1796113946701.jpg';
import {
  WindowsInstallStepVisual,
  type WindowsInstallVisualStep,
} from '../components/WindowsInstallStepVisual';
import {
  MobileInstallStepVisual,
  type MobileInstallVisualStep,
} from '../components/MobileInstallStepVisual';

interface AyudaViewProps {
  unahLinked?: boolean;
  registroLinked?: boolean;
  hasStudentName?: boolean;
  hasCarnetPhoto?: boolean;
  coursesCount?: number;
  approvedCount?: number;
  inProgressCount?: number;
  plannedCount?: number;
  art140Total?: number;
  onOpenUnahLink: () => void;
  onOpenUploadPensum: () => void;
  onGoToOverview?: () => void;
  onGoToGrades?: () => void;
  onGoToInProgress: () => void;
  onGoToPensum?: () => void;
  onGoToTrayectoria: () => void;
  onGoToPlan?: () => void;
  onGoToArt140?: () => void;
  onGoToDifficulty?: () => void;
}

type VisualWalkthroughId =
  | 'portales'
  | 'historial_pdf'
  | 'qr_curso'
  | 'trayectoria'
  | 'planificador'
  | 'art140';

interface GuideCardItem {
  step: string;
  sectionLabel: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  actionLabel: string;
  icon: typeof Link2;
  onAction: () => void;
}

export function AyudaView({
  unahLinked = false,
  registroLinked = false,
  hasStudentName = false,
  hasCarnetPhoto = false,
  coursesCount = 0,
  approvedCount = 0,
  inProgressCount = 0,
  plannedCount = 0,
  art140Total = 0,
  onOpenUnahLink,
  onOpenUploadPensum,
  onGoToOverview,
  onGoToGrades,
  onGoToInProgress,
  onGoToPensum,
  onGoToTrayectoria,
  onGoToPlan,
  onGoToArt140,
  onGoToDifficulty,
}: AyudaViewProps) {
  const [activeTopic, setActiveTopic] = useState<VisualWalkthroughId>('portales');
  const [expandedFaqIndex, setExpandedFaqIndex] = useState<number>(0);
  const [downloadingWinExe, setDownloadingWinExe] = useState(false);
  const [winExeError, setWinExeError] = useState<string | null>(null);
  const { isInstallable, isIOS, install } = usePWAInstall();
  const [installPlatform, setInstallPlatform] = useState<'windows' | 'android' | 'ios'>(() => {
    if (typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)) {
      return 'ios';
    }
    if (typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)) {
      return 'android';
    }
    return 'windows';
  });

  const handleDownloadWindowsExe = async () => {
    setDownloadingWinExe(true);
    setWinExeError(null);
    try {
      const response = await fetch(`/api/app/windows-installer-kit?t=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!response.ok) {
        throw new Error(`Error del servidor (${response.status})`);
      }
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.byteLength < 100000 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
        throw new Error('La respuesta recibida no es un ejecutable .exe válido.');
      }
      const blob = new Blob([buffer], { type: 'application/octet-stream' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'UNAH-Score-Setup-Windows-10-11.exe';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      setWinExeError(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el instalador .exe. Intenta de nuevo.'
      );
    } finally {
      setDownloadingWinExe(false);
    }
  };

  type InstallStepItem = {
    step: string;
    title: string;
    subtitle: string;
    description: string;
    tip: string;
    renderVisual: () => React.ReactNode;
  };

  const windowsInstallSteps: InstallStepItem[] = [
    {
      step: '01',
      title: 'Abre "Instalar App" en la barra superior',
      subtitle: 'Microsoft Edge · Google Chrome',
      description:
        'En la barra superior Liquid Glass de UNAH Score, haz clic en el botón "Instalar App" (junto al ícono de Pumas UNAH). También puedes hacer clic en el ícono de instalar que aparece al extremo derecho de la barra de direcciones en Edge o Chrome.',
      tip: 'Si ya usas la app instalada, ese botón se muestra como "Actualizaciones".',
      renderVisual: () => <WindowsInstallStepVisual step={'bar' as WindowsInstallVisualStep} />,
    },
    {
      step: '02',
      title: 'Elige tu método de instalación',
      subtitle: '1 clic o instalador local .exe',
      description:
        'Opción A (Recomendada): pulsa "Instalar UNAH Score ahora" para agregarla al instante desde tu navegador. Opción B (Instalador local): pulsa "Descargar Instalador .exe (Windows 10/11)" para guardar el asistente oficial en tu carpeta de Descargas.',
      tip: 'Ambos métodos instalan el mismo acceso rápido con actualizaciones automáticas.',
      renderVisual: () => <WindowsInstallStepVisual step={'modal' as WindowsInstallVisualStep} />,
    },
    {
      step: '03',
      title: 'Ejecuta el asistente en Windows 10 o 11',
      subtitle: 'Sin permisos de administrador',
      description:
        'Haz doble clic sobre el archivo UNAH-Score-Setup-Windows-10-11.exe. Si Windows Defender SmartScreen muestra un aviso preventivo por ser un ejecutable nuevo, haz clic en "Más información" y luego en "Ejecutar de todas formas". Sigue el asistente hasta finalizar.',
      tip: 'El instalador no pide privilegios de administrador e incluye desinstalador propio.',
      renderVisual: () => <WindowsInstallStepVisual step={'wizard' as WindowsInstallVisualStep} />,
    },
    {
      step: '04',
      title: 'Abre desde el Escritorio y mantente al día',
      subtitle: 'Escritorio · Menú Inicio · Actualización automática',
      description:
        'UNAH Score aparecerá en tu Escritorio y Menú Inicio con el ícono oficial Pumas UNAH. Puedes anclarlo a la barra de tareas haciendo clic derecho sobre el ícono. Tu información queda guardada localmente en el equipo y cada mejora se actualiza sola al abrir la app.',
      tip: 'Al abrir en ventana independiente disfrutarás más espacio sin barras del navegador.',
      renderVisual: () => <WindowsInstallStepVisual step={'desktop' as WindowsInstallVisualStep} />,
    },
  ];

  const androidInstallSteps: InstallStepItem[] = [
    {
      step: '01',
      title: 'Abre el menú de Chrome o Edge',
      subtitle: 'Android · Google Chrome / Microsoft Edge',
      description:
        'Entra a UNAH Score desde Google Chrome o Microsoft Edge en tu teléfono o tablet Android. Toca el ícono de tres puntos verticales ubicado en la esquina superior derecha del navegador.',
      tip: 'Si aparece el botón "Instalar en 1 clic" arriba en esta guía, puedes instalarla directamente sin abrir el menú.',
      renderVisual: () => <MobileInstallStepVisual step={'android-open' as MobileInstallVisualStep} />,
    },
    {
      step: '02',
      title: 'Selecciona "Instalar aplicación"',
      subtitle: 'Menú del navegador',
      description:
        'En el menú desplegable, toca "Instalar aplicación" (en algunas versiones de Android aparece como "Agregar a la pantalla principal"). Verás el ícono oficial de Pumas UNAH junto a la opción.',
      tip: 'En Samsung Internet también puedes pulsar el ícono de descarga en la barra inferior.',
      renderVisual: () => <MobileInstallStepVisual step={'android-menu' as MobileInstallVisualStep} />,
    },
    {
      step: '03',
      title: 'Confirma tocando "Instalar"',
      subtitle: 'Sin usar Play Store',
      description:
        'Se abrirá un cuadro de confirmación con el escudo de Pumas UNAH y el nombre UNAH Score. Pulsa el botón "Instalar" y espera unos segundos mientras Android crea la aplicación web nativa.',
      tip: 'Ocupa muy poco espacio y no requiere permisos invasivos en tu teléfono.',
      renderVisual: () => <MobileInstallStepVisual step={'android-confirm' as MobileInstallVisualStep} />,
    },
    {
      step: '04',
      title: 'Ábrela desde tu pantalla de inicio',
      subtitle: 'Pantalla completa · Auto-actualizable',
      description:
        'UNAH Score quedará instalada en tu pantalla de inicio y en el cajón de aplicaciones con su ícono oficial. Al abrirla se muestra en pantalla completa sin barras del navegador y se actualiza sola.',
      tip: 'Puedes mantenerla presionada para moverla a tu carpeta de estudio o barra inferior.',
      renderVisual: () => <MobileInstallStepVisual step={'android-home' as MobileInstallVisualStep} />,
    },
  ];

  const iosInstallSteps: InstallStepItem[] = [
    {
      step: '01',
      title: 'Abre UNAH Score en Safari y toca "Compartir"',
      subtitle: 'iPhone / iPad · Safari',
      description:
        'Abre la aplicación desde Safari en tu iPhone o iPad (es necesario Safari para instalar apps web en iOS). Luego toca el botón "Compartir" —el cuadro con la flecha hacia arriba— en la barra inferior.',
      tip: 'En iPad, el botón Compartir aparece en la barra superior derecha.',
      renderVisual: () => <MobileInstallStepVisual step={'ios-safari' as MobileInstallVisualStep} />,
    },
    {
      step: '02',
      title: 'Toca "Agregar a pantalla de inicio"',
      subtitle: 'Hoja de opciones de iOS',
      description:
        'Desliza hacia abajo en el menú de compartir hasta encontrar la opción "Agregar a pantalla de inicio" (con el ícono de cuadro con signo +) y selecciónala.',
      tip: 'Si no la ves enseguida, desplázate un poco más abajo debajo de "Agregar marcador".',
      renderVisual: () => <MobileInstallStepVisual step={'ios-sheet' as MobileInstallVisualStep} />,
    },
    {
      step: '03',
      title: 'Revisa el nombre y pulsa "Agregar"',
      subtitle: 'Confirmación en iOS',
      description:
        'Verifica que aparezca el ícono oficial Pumas UNAH y el nombre "UNAH Score". Cuando estés listo, toca el botón "Agregar" en la esquina superior derecha.',
      tip: 'Puedes personalizar el nombre si lo prefieres, pero "UNAH Score" se ajusta perfecto al ícono.',
      renderVisual: () => <MobileInstallStepVisual step={'ios-confirm' as MobileInstallVisualStep} />,
    },
    {
      step: '04',
      title: 'Usa la app en pantalla completa',
      subtitle: 'Pantalla de inicio · Sin barras de Safari',
      description:
        'El ícono de UNAH Score aparecerá junto a tus demás apps en tu iPhone o iPad. Al tocarlo abrirá en pantalla completa como una app independiente y se mantendrá actualizada automáticamente.',
      tip: 'Si quieres volver a verla en el navegador o desinstalarla, mantén presionado el ícono y elige Eliminar app.',
      renderVisual: () => <MobileInstallStepVisual step={'ios-home' as MobileInstallVisualStep} />,
    },
  ];

  const installPlatformMeta = {
    windows: {
      eyebrow: 'Windows 10 y Windows 11 · Guía Paso a Paso',
      title: 'Cómo instalar UNAH Score en tu computadora Windows',
      summary:
        'Sigue estos 4 pasos ilustrados para instalar la aplicación en Windows 10 o Windows 11 con el ícono oficial Pumas UNAH, acceso directo en Escritorio y Menú Inicio, y actualizaciones automáticas.',
      steps: windowsInstallSteps,
      eyebrowClass: 'text-blue-700 dark:text-blue-400',
      stepLabelClass: 'text-blue-700 dark:text-blue-400',
      cardBorderClass: 'border-blue-200/90 dark:border-blue-900/60',
      sectionAccentClass: 'border-t-blue-600 dark:border-t-blue-500',
      tabActiveClass:
        'bg-blue-600 dark:bg-blue-500 text-white border-blue-600 dark:border-blue-500 shadow-sm',
      tabInactiveClass:
        'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/70 hover:bg-blue-100 dark:hover:bg-blue-900/50',
      footerLeft: (
        <>
          Compatible con Windows 10 (64-bit) y Windows 11 · Microsoft Edge, Google Chrome o ejecutable local{' '}
          <span className="font-semibold text-slate-700 dark:text-slate-200">.exe</span>
        </>
      ),
      footerRight: 'Sin permisos de administrador · Desinstalador incluido en Configuración de Windows',
    },
    android: {
      eyebrow: 'Android · Guía Paso a Paso',
      title: 'Cómo instalar UNAH Score en tu teléfono o tablet Android',
      summary:
        'Instala la aplicación directamente desde Chrome o Edge con el ícono oficial Pumas UNAH, acceso en tu pantalla de inicio y actualizaciones automáticas sin pasar por Play Store.',
      steps: androidInstallSteps,
      eyebrowClass: 'text-emerald-700 dark:text-emerald-400',
      stepLabelClass: 'text-emerald-700 dark:text-emerald-400',
      cardBorderClass: 'border-emerald-200/90 dark:border-emerald-900/60',
      sectionAccentClass: 'border-t-emerald-600 dark:border-t-emerald-500',
      tabActiveClass:
        'bg-emerald-600 dark:bg-emerald-500 text-white border-emerald-600 dark:border-emerald-500 shadow-sm',
      tabInactiveClass:
        'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/50',
      footerLeft: 'Compatible con Android 8 o superior · Google Chrome, Microsoft Edge y Samsung Internet',
      footerRight: 'Instalación ligera · Sin permisos especiales · Actualización automática',
    },
    ios: {
      eyebrow: 'iOS (iPhone y iPad) · Guía Paso a Paso',
      title: 'Cómo instalar UNAH Score en tu iPhone o iPad',
      summary:
        'Usa Safari para añadir UNAH Score a tu pantalla de inicio con el ícono oficial Pumas UNAH y abrirla en pantalla completa como una aplicación independiente.',
      steps: iosInstallSteps,
      eyebrowClass: 'text-violet-700 dark:text-violet-400',
      stepLabelClass: 'text-violet-700 dark:text-violet-400',
      cardBorderClass: 'border-violet-200/90 dark:border-violet-900/60',
      sectionAccentClass: 'border-t-violet-600 dark:border-t-violet-500',
      tabActiveClass:
        'bg-violet-600 dark:bg-violet-500 text-white border-violet-600 dark:border-violet-500 shadow-sm',
      tabInactiveClass:
        'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70 hover:bg-violet-100 dark:hover:bg-violet-900/50',
      footerLeft: 'Compatible con iPhone y iPad (iOS 14 o superior) · Navegador Safari requerido',
      footerRight: isIOS
        ? 'Estás en un dispositivo iOS: toca Compartir en Safari para empezar'
        : 'Abre el enlace compartido desde Safari en tu iPhone o iPad',
    },
  } as const;

  const currentInstallGuide = installPlatformMeta[installPlatform];

  const flowStages = [
    {
      num: '01',
      title: 'Conecta Portales UNAH',
      subtitle: 'Cuenta + clave de Registro',
      done: Boolean(registroLinked || (unahLinked && hasStudentName)),
      statusLabel: registroLinked
        ? 'Registro vinculado'
        : unahLinked
          ? 'Falta clave Registro'
          : 'Pendiente',
      icon: Link2,
      onClick: onOpenUnahLink,
    },
    {
      num: '02',
      title: 'Pensum de tu Carrera',
      subtitle: 'Logo oficial y requisitos',
      done: coursesCount > 0,
      statusLabel: coursesCount > 0 ? `${coursesCount} clases cargadas` : 'Sin pensum',
      icon: FileSpreadsheet,
      onClick: onGoToPensum || onOpenUploadPensum,
    },
    {
      num: '03',
      title: 'Historial y PDF',
      subtitle: 'Nombre, foto y notas',
      done: approvedCount > 0 && hasStudentName,
      statusLabel: approvedCount > 0 ? `${approvedCount} aprobadas` : 'Sin notas aún',
      icon: BookCheck,
      onClick: onGoToGrades || onOpenUnahLink,
    },
    {
      num: '04',
      title: 'Plan y Art. 140 VOAE',
      subtitle: 'Próximos períodos y 60 h',
      done: plannedCount > 0 || art140Total > 0,
      statusLabel: `${plannedCount} plan · ${art140Total}h VOAE`,
      icon: Compass,
      onClick: onGoToPlan || onGoToArt140 || onGoToTrayectoria,
    },
  ];

  const walkthroughTopics: Array<{
    id: VisualWalkthroughId;
    tabLabel: string;
    heading: string;
    summary: string;
    primaryCta: string;
    onPrimary: () => void;
    secondaryCta?: string;
    onSecondary?: () => void;
    callouts: Array<{ num: string; title: string; detail: string }>;
  }> = [
    {
      id: 'portales',
      tabLabel: 'Portales y Nombre',
      heading: 'Cómo cargar tu nombre real, foto y clases automáticamente',
      summary:
        'Al ingresar tu número de cuenta (11 dígitos) y tu contraseña oficial de Registro UNAH, la plataforma consulta Registro, Artículo 140 y Campus Virtual de forma segura en el servidor.',
      primaryCta: 'Abrir Vinculación UNAH',
      onPrimary: onOpenUnahLink,
      secondaryCta: 'Ir a Resumen Académico',
      onSecondary: onGoToOverview,
      callouts: [
        {
          num: '1',
          title: 'Número de cuenta de 11 dígitos + clave de Registro',
          detail:
            'Registro UNAH y Artículo 140 usan tu número de cuenta (ej. 20211001234) y tu clave de Registro DIPP.',
        },
        {
          num: '2',
          title: 'Clave distinta para Campus Virtual (@unah.hn)',
          detail:
            'Si tu Campus Virtual usa la contraseña de tu correo Microsoft @unah.hn, marca la casilla opcional e ingrésala por separado para no bloquear Registro.',
        },
        {
          num: '3',
          title: 'Nombre completo y fotografía automáticos',
          detail:
            'Cuando Registro o Artículo 140 validan tus credenciales, tu nombre completo y tu foto de carnet aparecen automáticamente en la app y en el PDF.',
        },
      ],
    },
    {
      id: 'historial_pdf',
      tabLabel: 'Historial y PDF',
      heading: 'Cómo descargar tu historial de clases aprobadas en PDF',
      summary:
        'En la pestaña Clases Aprobadas puedes filtrar por período académico, revisar tu índice por PAC y exportar tu comprobante limpio en PDF.',
      primaryCta: 'Ir a Clases Aprobadas',
      onPrimary: onGoToGrades || onGoToOverview || onOpenUnahLink,
      callouts: [
        {
          num: '1',
          title: 'Encabezado institucional con logo de tu carrera',
          detail:
            'El PDF muestra el logotipo oficial de tu carrera en la UNAH y tu carrera profesional al inicio del documento.',
        },
        {
          num: '2',
          title: 'Nombre completo y Cuenta debajo de la carrera',
          detail:
            'Justo después del nombre de la carrera aparece tu nombre completo real y únicamente tu número de Cuenta junto a tu fotografía de carnet (sin código QR).',
        },
        {
          num: '3',
          title: 'Exportación por período o historial completo',
          detail:
            'Elige "Todos los períodos" o un PAC específico y pulsa "Descargar PDF" para generar tu documento listo para imprimir o guardar.',
        },
      ],
    },
    {
      id: 'qr_curso',
      tabLabel: 'Clases en Curso',
      heading: 'Cómo seguir tus clases matriculadas con Campus Virtual y Sincronización',
      summary:
        'Consulta tus asignaturas matriculadas del período actual, registra puntajes parciales desde Campus Virtual y promuévelas al aprobar.',
      primaryCta: 'Ir a Clases en Curso',
      onPrimary: onGoToInProgress,
      secondaryCta: 'Abrir Sincronización UNAH',
      onSecondary: onOpenUnahLink,
      callouts: [
        {
          num: '1',
          title: 'Sincroniza tu matrícula desde Sincronización UNAH',
          detail:
            'Abre "Sincronización UNAH" para conectar tu cuenta o usar el acceso por código QR exclusivamente dentro de ese apartado.',
        },
        {
          num: '2',
          title: 'Seguimiento de clases activas del período',
          detail:
            'Revisa tus materias actuales, unidades valorativas matriculadas y promedio proyectado del período en curso.',
        },
        {
          num: '3',
          title: 'Consulta de puntaje en Campus Virtual',
          detail:
            'Usa el botón de Campus Virtual en cada materia en curso para ver evaluaciones parciales y promoverlas al aprobar con 65 % o más.',
        },
      ],
    },
    {
      id: 'trayectoria',
      tabLabel: 'Pensum y Trayectoria',
      heading: 'Cómo explorar tu pensum y el mapa visual de requisitos',
      summary:
        'Controla el porcentaje completado de tu carrera por bloques y observa qué materias desbloquea cada asignatura en el mapa de Trayectoria.',
      primaryCta: 'Ver Mi Trayectoria',
      onPrimary: onGoToTrayectoria,
      secondaryCta: 'Abrir Control de Pensum',
      onSecondary: onGoToPensum || onOpenUploadPensum,
      callouts: [
        {
          num: '1',
          title: 'Importa o completa tu pensum oficial',
          detail:
            'Si tu carrera aún no tiene todas las materias, sube el PDF o HTML de tu plan de estudios desde "Subir Pensum".',
        },
        {
          num: '2',
          title: 'Estados visuales por color y etiqueta',
          detail:
            'Verde indica aprobada, azul indica cursando actualmente y neutro muestra asignaturas pendientes con sus requisitos.',
        },
        {
          num: '3',
          title: 'Modo Campus Día / Noche y Avatar de Carnet',
          detail:
            'Personaliza el escenario visual de tu trayectoria usando tu foto de carnet o el emblema oficial de tu facultad.',
        },
      ],
    },
    {
      id: 'planificador',
      tabLabel: 'Plan de Estudio',
      heading: 'Cómo armar períodos equilibrados sin chocar requisitos',
      summary:
        'El planificador organiza tus clases pendientes respetando los requisitos previos aprobados y equilibrando la carga por nivel de dificultad.',
      primaryCta: 'Ir al Planificador',
      onPrimary: onGoToPlan || onGoToTrayectoria,
      secondaryCta: 'Ajustar Dificultad',
      onSecondary: onGoToDifficulty || onGoToPlan,
      callouts: [
        {
          num: '1',
          title: 'Define cuántas clases llevar por período',
          detail:
            'Elige el total de asignaturas por PAC y mezcla clases fáciles, medias y difíciles según tu disponibilidad.',
        },
        {
          num: '2',
          title: 'Validación automática de requisitos previos',
          detail:
            'Nunca sugiere una materia si todavía debes su requisito en períodos anteriores ni duplica clases ya aprobadas.',
        },
        {
          num: '3',
          title: 'Calibra la dificultad real de cada clase',
          detail:
            'En "Dificultad de Clase" puedes ajustar qué materias te resultan más exigentes para mejorar los futuros planes generados.',
        },
      ],
    },
    {
      id: 'art140',
      tabLabel: 'Artículo 140 VOAE',
      heading: 'Cómo verificar tus 60 horas reglamentarias en 4 ámbitos',
      summary:
        'Visualiza tus horas científicas, culturales, deportivas y sociales sincronizadas desde el portal oficial Artículo 140 de la VOAE.',
      primaryCta: 'Abrir Artículo 140',
      onPrimary: onGoToArt140 || onOpenUnahLink,
      callouts: [
        {
          num: '1',
          title: 'Meta total de 60 horas distribuidas en 4 áreas',
          detail:
            'La UNAH requiere acumular horas en los ámbitos Científico/Académico, Cultural, Deportivo y Social.',
        },
        {
          num: '2',
          title: 'Sincronización automática con VOAE',
          detail:
            'Con tu número de cuenta y contraseña de Registro se consultan tus actividades certificadas directamente en Artículo 140.',
        },
        {
          num: '3',
          title: 'Seguimiento visual desde el Resumen Académico',
          detail:
            'Observa cuántas horas faltan en cada ámbito tanto en la pestaña Artículo 140 como en la tarjeta resumen del inicio.',
        },
      ],
    },
  ];

  const activeWalkthrough =
    walkthroughTopics.find((t) => t.id === activeTopic) || walkthroughTopics[0];

  const guides: GuideCardItem[] = [
    {
      step: 'Paso 01',
      sectionLabel: 'Vinculación Segura',
      title: 'Conecta Registro UNAH, Campus Virtual y Artículo 140',
      description:
        'Ingresa tu número de cuenta (11 dígitos) y tu contraseña oficial de Registro para descargar automáticamente tu nombre completo, fotografía de carnet, clases aprobadas y horas VOAE.',
      image: ayudaVincularImg,
      imageAlt: 'Guía visual para vincular cuenta UNAH con Registro y Campus Virtual',
      actionLabel: 'Vincular Cuenta UNAH',
      icon: Link2,
      onAction: onOpenUnahLink,
    },
    {
      step: 'Paso 02',
      sectionLabel: 'Plan de Estudios',
      title: 'Sube tu Pensum PDF o HTML y Compara por Año',
      description:
        'Carga el pensum oficial desde tu facultad o completa materias faltantes con un clic. En Resumen Académico puedes comparar el promedio y U.V. de cada PAC año tras año.',
      image: ayudaPensumImg,
      imageAlt: 'Guía visual para subir y organizar el pensum universitario',
      actionLabel: 'Subir Plan de Estudio',
      icon: FileText,
      onAction: onOpenUploadPensum,
    },
    {
      step: 'Paso 03',
      sectionLabel: 'Comprobante Oficial',
      title: 'Descarga tu Historial Aprobado en PDF con Nombre y Foto',
      description:
        'Filtra tus clases aprobadas por período o historial completo y genera un PDF limpio con el escudo oficial de tu carrera, tu nombre completo, tu cuenta y tu foto de carnet.',
      image: ayudaPdfImg,
      imageAlt: 'Guía visual del PDF descargable de clases aprobadas con foto y nombre',
      actionLabel: 'Ver Clases Aprobadas',
      icon: Download,
      onAction: onGoToGrades || onGoToOverview || onOpenUnahLink,
    },
    {
      step: 'Paso 04',
      sectionLabel: 'Matrícula Actual',
      title: 'Da Seguimiento a tus Clases en Curso y Campus Virtual',
      description:
        'Sincroniza tu matrícula desde Sincronización UNAH y consulta tus avances parciales en Campus Virtual antes del cierre del período.',
      image: ayudaQrImg,
      imageAlt: 'Guía visual de seguimiento de clases en curso y Campus Virtual',
      actionLabel: 'Ir a Clases en Curso',
      icon: Clock,
      onAction: onGoToInProgress,
    },
    {
      step: 'Paso 05',
      sectionLabel: 'Mapa Curricular',
      title: 'Recorre tu Trayectoria y Control de Pensum por Niveles',
      description:
        'Visualiza qué materias ya aprobaste, cuáles cursas actualmente y cuáles se desbloquean al aprobar cada requisito dentro del mapa interactivo de tu carrera.',
      image: ayudaTrayectoriaImg,
      imageAlt: 'Guía visual del mapa interactivo de trayectoria por niveles',
      actionLabel: 'Ver Mi Trayectoria',
      icon: Compass,
      onAction: onGoToTrayectoria,
    },
    {
      step: 'Paso 06',
      sectionLabel: 'Planificador PAC',
      title: 'Genera tu Plan de Estudio Equilibrado por Período',
      description:
        'Organiza tus próximos períodos académicos respetando requisitos previos y balanceando materias fáciles, medias y difíciles sin repetir clases aprobadas.',
      image: ayudaPlanImg,
      imageAlt: 'Guía visual del planificador académico por períodos PAC',
      actionLabel: 'Abrir Plan de Estudio',
      icon: CalendarRange,
      onAction: onGoToPlan || onGoToTrayectoria,
    },
    {
      step: 'Paso 07',
      sectionLabel: 'Horas VOAE',
      title: 'Monitorea tus 60 Horas del Artículo 140 por Ámbito',
      description:
        'Revisa automáticamente tus horas científicas, culturales, deportivas y sociales sincronizadas con Artículo 140 para verificar tu avance hacia la graduación.',
      image: ayudaArt140Img,
      imageAlt: 'Guía visual de horas Artículo 140 VOAE en sus cuatro ámbitos',
      actionLabel: 'Ver Artículo 140',
      icon: Award,
      onAction: onGoToArt140 || onOpenUnahLink,
    },
  ];

  const sectionAtlas = [
    {
      label: 'Resumen Académico',
      detail: 'Índice global, U.V., gráfica anual y resumen rápido',
      icon: LayoutDashboard,
      onClick: onGoToOverview || onOpenUnahLink,
    },
    {
      label: 'Clases Aprobadas',
      detail: 'Historial por PAC, filtro y descarga en PDF',
      icon: BookCheck,
      onClick: onGoToGrades || onGoToOverview || onOpenUnahLink,
    },
    {
      label: 'Clases en Curso',
      detail: 'Materias actuales y consulta Campus Virtual',
      icon: Clock,
      onClick: onGoToInProgress,
    },
    {
      label: 'Control de Pensum',
      detail: 'Lista completa de carrera y requisitos pendientes',
      icon: FileSpreadsheet,
      onClick: onGoToPensum || onOpenUploadPensum,
    },
    {
      label: 'Trayectoria',
      detail: 'Mapa visual por bloques y cadenas de requisitos',
      icon: Compass,
      onClick: onGoToTrayectoria,
    },
    {
      label: 'Plan de Estudio',
      detail: 'Proyección automática de I, II y III PAC',
      icon: CalendarRange,
      onClick: onGoToPlan || onGoToTrayectoria,
    },
    {
      label: 'Artículo 140',
      detail: 'Control de 60 horas VOAE por ámbito',
      icon: Award,
      onClick: onGoToArt140 || onOpenUnahLink,
    },
    {
      label: 'Dificultad de Clase',
      detail: 'Ajuste de carga académica para planificar mejor',
      icon: BarChart3,
      onClick: onGoToDifficulty || onGoToPlan || onGoToTrayectoria,
    },
  ];

  const quickHelpItems = [
    {
      question: '¿Por qué no aparece todavía mi nombre completo o aparece «Estudiante UNAH»?',
      answer:
        'Tu nombre real se descarga automáticamente cuando Registro UNAH o Artículo 140 validan tu número de cuenta (11 dígitos) y tu contraseña de Registro. Si usaste la clave de tu correo @unah.hn y es distinta a la de Registro, abre "Vincular Cuenta UNAH" y actualiza tu contraseña oficial de Registro.',
      actionLabel: 'Actualizar Clave de Registro',
      onAction: onOpenUnahLink,
    },
    {
      question: '¿Cómo pongo mi fotografía en la app y en el PDF de Clases Aprobadas?',
      answer:
        'Puedes descargarla automáticamente desde Sincronización UNAH (vinculando tu cuenta o el código QR dentro de ese apartado), o subirla manualmente en la tarjeta de Credencial Estudiantil.',
      actionLabel: 'Abrir Sincronización UNAH',
      onAction: onOpenUnahLink,
    },
    {
      question: '¿Qué diferencia hay entre Clases Aprobadas y Clases en Curso?',
      answer:
        'Clases Aprobadas reúne únicamente tus materias con nota final de 65 % o más y genera el historial descargable en PDF. Clases en Curso agrupa las materias matriculadas en el período actual sin nota definitiva aún.',
      actionLabel: 'Ver Clases en Curso',
      onAction: onGoToInProgress,
    },
    {
      question: '¿Cómo agrego materias si mi pensum aparece incompleto?',
      answer:
        'Abre "Subir Pensum" en la barra superior o visita "Control de Pensum" para importar el PDF/HTML oficial de tu carrera o sincronizar las materias faltantes de tu facultad sin perder tus notas ya guardadas.',
      actionLabel: 'Subir Pensum',
      onAction: onOpenUploadPensum,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Cabecera y Ruta Visual del Flujo de Uso */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1">
            <p className="text-xs font-semibold text-sky-700 dark:text-sky-400 flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Centro Visual de Ayuda · UNAH Score</span>
            </p>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 text-balance">
              Aprende a usar toda la plataforma de forma visual en 4 etapas
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Cada tarjeta y esquema interactivo te muestra dónde hacer clic, qué datos se llenan solos desde los portales oficiales de la UNAH y cómo generar tus reportes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenUnahLink}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{unahLinked ? 'Sincronizar UNAH' : 'Empezar: Vincular UNAH'}</span>
            </button>
          </div>
        </div>

        {/* Visual 4-Stage Progress Pipeline */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          {flowStages.map((stage, idx) => {
            const Icon = stage.icon;
            return (
              <button
                key={stage.num}
                type="button"
                onClick={stage.onClick}
                className="group relative text-left p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-400 dark:hover:border-sky-600 hover:bg-white dark:hover:bg-slate-800 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="w-6 h-6 rounded-md bg-slate-900 dark:bg-slate-700 text-white inline-flex items-center justify-center text-[11px]">
                      {stage.num}
                    </span>
                    <Icon className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                      stage.done
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {stage.done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate max-w-[130px]">{stage.statusLabel}</span>
                  </span>
                </div>

                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-sky-700 dark:group-hover:text-sky-400 transition-colors">
                    {stage.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {stage.subtitle}
                  </p>
                </div>

                {idx < flowStages.length - 1 && (
                  <ChevronRight
                    aria-hidden="true"
                    className="hidden lg:block w-4 h-4 text-slate-300 dark:text-slate-600 absolute -right-3.5 top-1/2 -translate-y-1/2 z-10 bg-white dark:bg-slate-900 rounded-full"
                  />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* 1.5 Guía Ilustrada de Instalación (Windows 10/11, Android e iOS) */}
      <section
        id="instalacion-windows"
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-4 ${currentInstallGuide.sectionAccentClass} rounded-xl p-6 space-y-5 transition-colors`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <p className={`text-xs font-semibold flex items-center gap-1.5 transition-colors ${currentInstallGuide.eyebrowClass}`}>
              {installPlatform === 'windows' ? (
                <MonitorDown className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{currentInstallGuide.eyebrow}</span>
            </p>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 text-balance">
              {currentInstallGuide.title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {currentInstallGuide.summary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isInstallable && installPlatform !== 'ios' && (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {installPlatform === 'windows' ? (
                  <Laptop className="w-3.5 h-3.5" />
                ) : (
                  <Smartphone className="w-3.5 h-3.5" />
                )}
                <span>Instalar en 1 clic</span>
              </button>
            )}
            {installPlatform === 'windows' && (
              <button
                type="button"
                onClick={() => void handleDownloadWindowsExe()}
                disabled={downloadingWinExe}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {downloadingWinExe
                    ? 'Generando instalador .exe...'
                    : 'Descargar Instalador .exe'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Platform selector tabs */}
        <div
          role="tablist"
          aria-label="Seleccionar plataforma de instalación"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              { id: 'windows', label: 'Windows 10 / 11', icon: Laptop },
              { id: 'android', label: 'Android', icon: Smartphone },
              { id: 'ios', label: 'iOS (iPhone / iPad)', icon: Smartphone },
            ] as const
          ).map((tab) => {
            const TabIcon = tab.icon;
            const active = installPlatform === tab.id;
            const theme = installPlatformMeta[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setInstallPlatform(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                  active ? theme.tabActiveClass : theme.tabInactiveClass
                }`}
              >
                <TabIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {winExeError && installPlatform === 'windows' && (
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
            {winExeError}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
          {currentInstallGuide.steps.map((item) => (
            <article
              key={`${installPlatform}-${item.step}`}
              className={`rounded-xl border ${currentInstallGuide.cardBorderClass} bg-slate-50/50 dark:bg-slate-950/40 overflow-hidden flex flex-col transition-colors`}
            >
              <div className="aspect-[16/9] bg-slate-100 dark:bg-slate-800 overflow-hidden border-b border-slate-200 dark:border-slate-800">
                {item.renderVisual()}
              </div>

              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className={`font-bold tabular-nums ${currentInstallGuide.stepLabelClass}`}>
                      Paso {item.step}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.subtitle}</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                  {item.tip}
                </p>
              </div>
            </article>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{currentInstallGuide.footerLeft}</span>
          <span>{currentInstallGuide.footerRight}</span>
        </div>
      </section>

      {/* 2. Explorador Visual Interactivo por Pantalla */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Recorrido Visual por Pantalla
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Selecciona una herramienta para ver un esquema anotado de cómo luce y qué hace cada elemento.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Secciones visuales de ayuda"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
          >
            {walkthroughTopics.map((topic) => {
              const active = topic.id === activeTopic;
              return (
                <button
                  key={topic.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTopic(topic.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {topic.tabLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch pt-1">
          {/* Left: Visual Interactive Mockup Blueprint (annotated zones 1, 2, 3) */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Esquema Visual · {activeWalkthrough.tabLabel}
              </span>
              <span>Referencias numeradas 1 · 2 · 3</span>
            </div>

            {activeTopic === 'portales' && (
              <div className="space-y-3 my-auto">
                <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <span className="w-5 h-5 rounded-full bg-sky-600 text-white inline-flex items-center justify-center text-[11px] font-mono">
                        1
                      </span>
                      <span>Número de Cuenta + Clave Registro UNAH</span>
                    </div>
                    <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                      Cuenta: 2021100XXXX
                    </div>
                    <div className="px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-500 dark:text-slate-400">
                      Clave Registro: ••••••••
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 inline-flex items-center justify-center text-[11px] font-mono font-bold shrink-0">
                      2
                    </span>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-100">
                        Casilla opcional: clave distinta para Campus Virtual (@unah.hn)
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Actívala si tu correo @unah.hn usa otra contraseña diferente a Registro DIPP.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="w-5 h-5 rounded-full bg-emerald-600 text-white inline-flex items-center justify-center text-[11px] font-mono font-bold shrink-0">
                      3
                    </span>
                    <div>
                      <p className="font-bold text-emerald-900 dark:text-emerald-200">
                        Resultado automático en tu perfil
                      </p>
                      <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                        Nombre completo real + Foto de carnet + Clases aprobadas + Horas Art. 140
                      </p>
                    </div>
                  </div>
                  <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                </div>
              </div>
            )}

            {activeTopic === 'historial_pdf' && (
              <div className="my-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 flex items-center justify-center shrink-0 relative">
                      <ShieldCheck className="w-5 h-5 text-sky-700 dark:text-sky-400" />
                      <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-sky-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                        1
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Ingeniería / Carrera Oficial UNAH
                      </p>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400">
                        <span className="w-4 h-4 rounded-full bg-amber-500 text-slate-950 text-[10px] font-mono font-bold inline-flex items-center justify-center">
                          2
                        </span>
                        <span>Nombre Completo del Estudiante</span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        Cuenta: {registroLinked ? '2021100XXXX' : 'Tu Número de Cuenta'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-10 h-12 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] text-slate-500 dark:text-slate-400 text-center leading-tight">
                      {hasCarnetPhoto ? 'Foto' : 'Carnet'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11px] font-mono tabular-nums">
                  <div className="grid grid-cols-12 text-slate-400 dark:text-slate-500 px-2">
                    <span className="col-span-3">Código</span>
                    <span className="col-span-5">Asignatura</span>
                    <span className="col-span-2 text-right">UV</span>
                    <span className="col-span-2 text-right">Nota</span>
                  </div>
                  <div className="grid grid-cols-12 px-2 py-1.5 rounded bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200">
                    <span className="col-span-3 font-semibold">MM-110</span>
                    <span className="col-span-5 truncate">Matemática I</span>
                    <span className="col-span-2 text-right">5</span>
                    <span className="col-span-2 text-right font-bold text-emerald-700 dark:text-emerald-400">88</span>
                  </div>
                  <div className="grid grid-cols-12 px-2 py-1.5 rounded bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200">
                    <span className="col-span-3 font-semibold">SC-101</span>
                    <span className="col-span-5 truncate">Sociología</span>
                    <span className="col-span-2 text-right">4</span>
                    <span className="col-span-2 text-right font-bold text-emerald-700 dark:text-emerald-400">91</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Solo muestra Cuenta, Nombre y Foto (sin QR)
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900 dark:bg-sky-600 text-white text-[11px] font-semibold">
                    <span className="w-4 h-4 rounded-full bg-emerald-500 text-white text-[10px] font-mono font-bold inline-flex items-center justify-center">
                      3
                    </span>
                    <Download className="w-3 h-3" />
                    <span>Descargar PDF</span>
                  </span>
                </div>
              </div>
            )}

            {activeTopic === 'qr_curso' && (
              <div className="my-auto space-y-3">
                <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-sky-100 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 flex items-center justify-center relative shrink-0">
                      <Link2 className="w-5 h-5 text-sky-700 dark:text-sky-300" />
                      <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-sky-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                        1
                      </span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Sincronización UNAH
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Conecta tu cuenta o acceso QR exclusivamente desde Sincronización UNAH
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-[11px] font-semibold">
                    Sincronización
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <span className="w-4 h-4 rounded-full bg-sky-600 text-white text-[10px] font-mono font-bold inline-flex items-center justify-center">
                        2
                      </span>
                      <span>Matrícula Activa</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Visualiza tus materias actuales, unidades valorativas y promedio proyectado.
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-mono font-bold inline-flex items-center justify-center">
                        3
                      </span>
                      <span>Campus Virtual</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Actuales en curso: {inProgressCount} · consulta puntaje acumulado y promuévelas al aprobar.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeTopic === 'trayectoria' && (
              <div className="my-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span>Flujo de Bloques Académicos y Requisitos</span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {coursesCount} clases en mapa
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-1">
                    <span className="font-bold text-emerald-800 dark:text-emerald-300 block">
                      1. Bloque Inicial
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold block">
                      Aprobadas (≥65%)
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-1">
                    <span className="font-bold text-sky-800 dark:text-sky-300 block">
                      2. Período Actual
                    </span>
                    <span className="text-sky-700 dark:text-sky-400 font-semibold block">
                      En Curso (Campus)
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1">
                    <span className="font-bold text-slate-800 dark:text-slate-200 block">
                      3. Siguientes
                    </span>
                    <span className="text-slate-600 dark:text-slate-400 font-semibold block">
                      Desbloqueables
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Al hacer clic en cualquier nodo del mapa visual puedes ver sus requisitos previos y qué materias abre.
                </p>
              </div>
            )}

            {activeTopic === 'planificador' && (
              <div className="my-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  {[
                    { pac: 'I PAC', easy: '1 Fácil', med: '2 Medias', hard: '1 Difícil', tag: '1' },
                    { pac: 'II PAC', easy: '2 Fáciles', med: '1 Media', hard: '1 Difícil', tag: '2' },
                    { pac: 'III PAC', easy: '1 Fácil', med: '2 Medias', hard: '1 Difícil', tag: '3' },
                  ].map((col) => (
                    <div
                      key={col.pac}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-100">
                        <span>{col.pac}</span>
                        <span className="w-4 h-4 rounded-full bg-sky-600 text-white text-[10px] font-mono inline-flex items-center justify-center">
                          {col.tag}
                        </span>
                      </div>
                      <p className="text-emerald-700 dark:text-emerald-400">{col.easy}</p>
                      <p className="text-amber-700 dark:text-amber-400">{col.med}</p>
                      <p className="text-rose-700 dark:text-rose-400">{col.hard}</p>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  El generador respeta la cadena de requisitos del pensum y excluye clases ya aprobadas o en curso.
                </p>
              </div>
            )}

            {activeTopic === 'art140' && (
              <div className="my-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    Progreso de 4 Ámbitos hacia 60 horas
                  </span>
                  <span className="font-mono font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                    {art140Total} / 60 h
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                  {[
                    { name: '1. Científico / Académico', pct: '15 h meta ref.' },
                    { name: '2. Cultural', pct: '15 h meta ref.' },
                    { name: '3. Deportivo', pct: '15 h meta ref.' },
                    { name: '4. Social', pct: '15 h meta ref.' },
                  ].map((area) => (
                    <div
                      key={area.name}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                    >
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{area.name}</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5 font-mono">{area.pct}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={activeWalkthrough.onPrimary}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap"
              >
                <span>{activeWalkthrough.primaryCta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              {activeWalkthrough.secondaryCta && activeWalkthrough.onSecondary && (
                <button
                  type="button"
                  onClick={activeWalkthrough.onSecondary}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>{activeWalkthrough.secondaryCta}</span>
                </button>
              )}
            </div>
          </div>

          {/* Right: Numbered Annotations Matching the Blueprint */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 text-balance">
                {activeWalkthrough.heading}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {activeWalkthrough.summary}
              </p>
            </div>

            <ol className="space-y-3 my-auto">
              {activeWalkthrough.callouts.map((c) => (
                <li
                  key={c.num}
                  className="flex items-start gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 last:border-b-0 last:pb-0"
                >
                  <span className="w-6 h-6 rounded-md bg-slate-900 dark:bg-sky-600 text-white font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    {c.num}
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{c.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {c.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* 3. Guías Ilustradas Paso a Paso */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Guía Ilustrada Completa (7 Herramientas Clave)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cada ilustración resume una función principal con acceso directo para abrirla de inmediato.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {guides.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.step}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[16/10] bg-gradient-to-br from-slate-100 to-sky-50 dark:from-slate-800 dark:to-slate-900 overflow-hidden border-b border-slate-200 dark:border-slate-800 relative">
                  <img
                    src={item.image}
                    alt={item.imageAlt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-400">
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono tabular-nums">{item.step}</span>
                      <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">{item.sectionLabel}</span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {item.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={item.onAction}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors w-full sm:w-auto self-start whitespace-nowrap"
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 4. Mapa Rápido del Menú + Soluciones Frecuentes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Mapa Rápido del Menú Lateral
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Haz clic en cualquier pestaña para ir directo a esa sección.
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sectionAtlas.map((sec) => {
              const Icon = sec.icon;
              return (
                <button
                  key={sec.label}
                  type="button"
                  onClick={sec.onClick}
                  className="group w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {sec.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {sec.detail}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ¿Qué hacer si...? Soluciones en 1 Clic
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Respuestas prácticas para los casos más comunes al comenzar.
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {quickHelpItems.map((faq, idx) => {
              const isOpen = expandedFaqIndex === idx;
              return (
                <div key={faq.question} className="py-3 first:pt-1 last:pb-0">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedFaqIndex(isOpen ? -1 : idx)}
                    className="w-full flex items-center justify-between gap-3 text-left text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-sky-700 dark:hover:text-sky-400 transition-colors"
                  >
                    <span>{faq.question}</span>
                    <ChevronRight
                      className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
                        isOpen ? 'rotate-90 text-sky-600 dark:text-sky-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="mt-2.5 space-y-2.5 pl-0">
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {faq.answer}
                      </p>
                      <button
                        type="button"
                        onClick={faq.onAction}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <span>{faq.actionLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
