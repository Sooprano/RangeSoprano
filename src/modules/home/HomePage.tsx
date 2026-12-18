import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import {
  ArrowRight,
  Bitcoin,
  Calculator,
  Check,
  ChevronDown,
  Copy,
  Dices,
  Download,
  Dumbbell,
  Eye,
  Microscope,
  FileSearch,
  FolderInput,
  FolderOpen,
  HelpCircle,
  Pencil,
  Percent,
  PictureInPicture2,
  Save,
  Target,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { PageHeader } from '@/components/ui/PageHeader';
import { copyToClipboard } from '@/utils/exportRange';
import { pushToast } from '@/store/toastStore';
import {
  DONATION_YEAR,
  DONATION_GOAL_USD,
  DONATION_RECEIVED_USD,
  DONATION_RECEIVED_BTC,
} from '@/data/donations';
import { useFloatingToolsStore } from '@/store/floatingToolsStore';
import { useImportProfile } from '@/hooks/useImportProfile';
import { ImportProfileButton } from './ImportProfileButton';

const BTC_ADDRESS = 'bc1qyz4fd8msnedgjj9sv68qlu4theh7mdh57rea8w';

type ModuleCard = {
  to: string;
  command: string;
  label: string;
  icon: LucideIcon;
  description: string;
};

const MODULES: readonly ModuleCard[] = [
  {
    to: '/viewer',
    command: '/viewer',
    label: 'Visualizador',
    icon: Eye,
    description:
      'Tres vistas: Individual, Comparar (dos rangos en paralelo) y Resumen (mosaico de carpetas). Filtra por posición, situación, villano y acción. Exporta a PNG o imprime varias hojas a PDF con leyenda y etiquetas de stack/sizing.',
  },
  {
    to: '/trainer',
    command: '/trainer',
    label: 'Entrenador',
    icon: Target,
    description:
      'Entrena manos en mesa 6-max o Heads-Up contra un rango o una carpeta entera mezclada. Modos Clásico (auto-avance de 1.5s o instantáneo, lista de errores y foco en las manos borde), Velocidad (contrarreloj con tabla de líderes) y Dibujo (con peso para las manos mixtas). Acepta frecuencias mixtas, lee el spot en las fichas del villano y asigna tus propias hotkeys. Mesa personalizable.',
  },
  {
    to: '/editor',
    command: '/editor',
    label: 'Editor',
    icon: Pencil,
    description:
      'Crea y edita rangos con paleta de acciones por rango, pesos mixtos, notas, deshacer/rehacer, carpetas y sub-carpetas. Copia cualquier rango (entero o por color) en formato Flopzilla, e importa/exporta rangos individuales o el perfil completo.',
  },
  {
    to: '/calculadoras',
    command: '/calculadoras',
    label: 'Calculadoras',
    icon: Calculator,
    description:
      'Diecisiete herramientas de EV y matemática de poker para analizar tus manos y decisiones: fold equity, all-in, doble barrel, value/bluff, EV de checkear y de raise, multi-calle, implied odds, raise sizing, floating y más. Cada una con la fórmula explicada y los valores sustituidos en vivo.',
  },
  {
    to: '/analisis',
    command: '/analisis',
    label: 'Análisis de manos',
    icon: FileSearch,
    description:
      'Pega el historial .txt de una mano real (el que exporta PokerTracker 4) y la web extrae el spot (board, pot y apuesta de cada decisión) y por cada jugada de hero te abre la calculadora de EV adecuada, ya cargada con los números. La equity la traes de Flopzilla y la ingresas: la web hace el razonamiento de EV y te enseña qué herramienta usar.',
  },
  {
    to: '/sopranozilla',
    command: '/sopranozilla',
    label: 'Sopranozilla (beta)',
    icon: Microscope,
    description:
      'Analizador de manos postflop. Filtra el rango del villano por categorías (top pair, proyectos, filtros propios por palo) con pesos, calle por calle, y mira tu equity exacta y el EV de cada acción. Edita el rango desde el grid, deshace con Ctrl+Z e importa/exporta rangos. En spins y en cash elige solo el rango del villano según la línea preflop. Abre las manos de Análisis con un clic.',
  },
  {
    to: '/ejercicios',
    command: '/ejercicios',
    label: 'Ejercicios',
    icon: Dumbbell,
    description:
      'Drills cortos de matemática postflop, con puntaje, racha y atajos de teclado. Tres grupos: Conceptos (diez drills de EV: qué calculadora usar, conteo de combos, value/bluff, fold equity, SPR, runouts, floating, auto-profit raise y dos de river), Rangos (% y combos · Composición · Tipo de rango, sobre rangos GTO reales) y Tablas (Pot Odds y Push/Fold, con modo Estudio y Velocidad).',
  },
];

/**
 * FAQ groups. The list is kept FLAT (one array) because the FAQPage JSON-LD is
 * derived from it — grouping is a rendering concern only, so search engines
 * keep seeing every question.
 */
const FAQ_GROUPS = [
  'Sobre el proyecto',
  'Tus rangos y tus datos',
  'Entrenar y estudiar',
  'Exportar y herramientas',
] as const;
type FaqGroup = (typeof FAQ_GROUPS)[number];

type Faq = { q: string; a: React.ReactNode; aPlain?: string; group: FaqGroup };

const FAQS: readonly Faq[] = [
  {
    group: 'Sobre el proyecto',
    q: '¿Qué es Range Soprano?',
    a: 'Una herramienta web gratis para estudiar poker. Empezó con tres módulos para rangos preflop —Visualizador, Entrenador y Editor— y hoy suma Calculadoras de EV, Análisis de manos desde el historial .txt, el analizador postflop Sopranozilla (beta) y Ejercicios para practicar. Pensada para repasar, memorizar y comparar tus propios rangos (o copiados de un libro/solver) en mesa 6-max o Heads-Up, y para estudiar la matemática de tus decisiones.',
  },
  {
    group: 'Sobre el proyecto',
    q: '¿Por qué no hay login ni cuenta?',
    a: 'Tus datos viven sólo en tu navegador (localStorage). No subimos nada a ningún servidor → cero cuentas, cero contraseñas, cero tracking. Si quieres mover los rangos a otro dispositivo usas export/import .json.',
  },
  {
    group: 'Tus rangos y tus datos',
    q: '¿Qué es un archivo .json y para qué lo uso?',
    a: (
      <>
        Es un archivo de texto con todos tus rangos serializados. Lo descargas
        desde <span className="font-medium text-content">Editor → Export → Download all ranges JSON</span>{' '}
        y lo guardas donde quieras (Drive, Dropbox, pendrive). En otra PC o en
        el celular lo importas desde <span className="font-medium text-content">la barra lateral → Herramientas → Importar perfil</span>{' '}
        (o desde Home) y recuperas todo. El archivo también incluye los colores de tus carpetas
        y la configuración del randomizador (presets, sets, frecuencia), así
        que el perfil viaja completo.
      </>
    ),
    aPlain:
      'Es un archivo de texto con todos tus rangos serializados. Lo descargas desde Editor → Export → Download all ranges JSON y lo guardas donde quieras (Drive, Dropbox, pendrive). En otra PC o en el celular lo importas desde la barra lateral → Herramientas → Importar perfil (o desde Home) y recuperas todo. El archivo también incluye los colores de tus carpetas y la configuración del randomizador (presets, sets, frecuencia), así que el perfil viaja completo.',
  },
  {
    group: 'Exportar y herramientas',
    q: '¿Puedo exportar mis rangos a Flopzilla?',
    a: (
      <>
        Sí. En el{' '}
        <Link to="/editor" className="font-medium text-accent-light hover:underline">
          Editor
        </Link>{' '}
        o el{' '}
        <Link to="/viewer" className="font-medium text-accent-light hover:underline">
          Visualizador
        </Link>{' '}
        usa el botón <span className="font-medium text-content">Copiar</span>: copia el
        rango al portapapeles en{' '}
        <span className="font-medium text-content">formato Flopzilla</span>, listo para
        pegar. Puedes copiar el rango entero (<span className="font-medium text-content">Todo</span>)
        o solo un color/acción —por ejemplo solo las manos de{' '}
        <span className="font-medium text-content">Call</span> o solo las de{' '}
        <span className="font-medium text-content">raise</span>— usando la frecuencia real
        de cada mano (una mano 60% Call sale como{' '}
        <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
          [60]…[/60]
        </code>
        ). Ideal para llevar tus rangos a Flopzilla y correr equities, contar combos o
        estudiar el spot.
      </>
    ),
    aPlain:
      'Sí. En el Editor o el Visualizador usa el botón Copiar: copia el rango al portapapeles en formato Flopzilla, listo para pegar. Puedes copiar el rango entero (Todo) o solo un color/acción (por ejemplo solo las manos de Call o solo las de raise) usando la frecuencia real de cada mano (una mano 60% Call sale como [60]…[/60]). Ideal para llevar tus rangos a Flopzilla y correr equities, contar combos o estudiar el spot.',
  },
  {
    group: 'Exportar y herramientas',
    q: '¿Cómo funciona el randomizador?',
    a: (
      <>
        Vives en el <span className="font-medium text-content">Visualizador → Resumen</span>{' '}
        como una tarjeta fija arriba a la derecha. Clic en{' '}
        <span className="font-medium text-content">Tirar</span> (o tecla{' '}
        <kbd className="rounded border border-border bg-bg px-1 py-0.5 font-mono text-[10px] text-content">
          Espacio
        </kbd>
        ) tira un número del 1 al 100. Los 4 presets editables (
        <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
          60/40
        </code>
        ,{' '}
        <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
          50/50
        </code>
        , …) se iluminan en verde si el roll cae dentro de su threshold, así
        lees la decisión de un vistazo: si tu rango dice "AKo 50/50" y el preset{' '}
        <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
          50/50
        </code>{' '}
        está iluminado, haces la acción de la izquierda; si no, la de la derecha.
        Modo automático con{' '}
        <kbd className="rounded border border-border bg-bg px-1 py-0.5 font-mono text-[10px] text-content">
          A
        </kbd>{' '}
        y tres sets guardables para alternar configuraciones por formato.
      </>
    ),
    aPlain:
      'Vive en el Visualizador → Resumen como una tarjeta fija arriba a la derecha. Clic en Tirar (o tecla Espacio) tira un número del 1 al 100. Los 4 presets editables (60/40, 50/50, ...) se iluminan en verde si el roll cae dentro de su threshold, así lees la decisión de un vistazo: si tu rango dice "AKo 50/50" y el preset 50/50 está iluminado, haces la acción de la izquierda; si no, la de la derecha. Modo automático con A y tres sets guardables para alternar configuraciones por formato.',
  },
  {
    group: 'Exportar y herramientas',
    q: '¿Cómo funciona el cronómetro de sesión?',
    a: (
      <>
        Vives en el{' '}
        <span className="font-medium text-content">Visualizador → Resumen</span>{' '}
        como una tarjeta junto al randomizador. Play/pausa el timer, la
        bandera (🚩) marca el fin de una sesión y guarda su duración como{' '}
        <span className="font-medium text-content">vuelta</span>, y el reset (↺)
        limpia todo. La clave: el cronómetro solo cuenta tiempo mientras está
        corriendo, así que pausando durante los descansos las vueltas reflejan{' '}
        <span className="font-medium text-content">solo tu tiempo real de juego</span>{' '}
        — el descanso queda excluido. El estado persiste si recargas la página
        (si lo dejaste corriendo, retoma con el offset correcto).
      </>
    ),
    aPlain:
      'Vive en el Visualizador → Resumen como una tarjeta junto al randomizador. Play/pausa el timer, la bandera marca el fin de una sesión y guarda su duración como vuelta, y el reset limpia todo. La clave: el cronómetro solo cuenta tiempo mientras está corriendo, así que pausando durante los descansos las vueltas reflejan solo tu tiempo real de juego — el descanso queda excluido. El estado persiste si recargas la página (si lo dejaste corriendo, retoma con el offset correcto).',
  },
  {
    group: 'Exportar y herramientas',
    q: '¿Qué es la ventana flotante y para qué sirve?',
    a: (
      <>
        Es una ventana del sistema operativo que abre el cronómetro y el
        randomizador{' '}
        <span className="font-medium text-content">siempre encima</span> del
        cliente de poker. Útil para verlos sin hacer Alt+Tab mientras juegas en
        PokerStars, GG, WPT Global u otra mesa real. La abres desde{' '}
        <span className="font-medium text-content">
          la barra lateral → Herramientas → Sesión
        </span>{' '}
        (o con el icono ⊡ del cluster de tools en Visualizador → Resumen), y
        queda abierta aunque cambies de módulo.
        Es redimensionable arrastrando los bordes y comparte estado con la
        pestaña — tirar en la flotante también se ve en la pestaña, play/pausa
        del cronómetro idem. Funciona nativo en{' '}
        <span className="font-medium text-content">
          Chrome 116+, Edge, Brave y Opera
        </span>{' '}
        (Document Picture-in-Picture API); en Firefox y Safari abre una
        ventana normal del navegador, redimensionable pero no siempre-encima.
      </>
    ),
    aPlain:
      'Es una ventana del sistema operativo que abre el cronómetro y el randomizador siempre encima del cliente de poker. Útil para verlos sin hacer Alt+Tab mientras juegas en PokerStars, GG, WPT Global u otra mesa real. La abres desde la barra lateral → Herramientas → Sesión (o con el icono del cluster de tools en Visualizador → Resumen), y queda abierta aunque cambies de módulo. Es redimensionable arrastrando los bordes y comparte estado con la pestaña — tirar en la flotante también se ve en la pestaña, play/pausa del cronómetro idem. Funciona nativo en Chrome 116+, Edge, Brave y Opera (Document Picture-in-Picture API); en Firefox y Safari abre una ventana normal del navegador, redimensionable pero no siempre-encima.',
  },
  {
    group: 'Tus rangos y tus datos',
    q: '¿Mis rangos se borran si limpio el navegador?',
    a: 'Sí. localStorage muere si limpias caché/datos del sitio o usas navegación privada. Haz backup periódico exportando el .json — es la única copia que tienes.',
  },
  {
    group: 'Tus rangos y tus datos',
    q: '¿Cuántos rangos puedo guardar?',
    a: 'Hasta ~3.8 MB en localStorage (≈100 rangos llenos). Si te queda corto exporta unos a .json y bórralos del store.',
  },
  {
    group: 'Sobre el proyecto',
    q: '¿Sirve para 6-max y Heads-Up?',
    a: 'Sí. Cada rango se crea con un formato (6max o HU). El Entrenador pinta la mesa acorde y el Visualizador filtra por formato.',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Qué pasa con las manos de frecuencia mixta?',
    a: 'Cuentan como correctas todas las acciones que la celda juega. Si una mano es "Raise 18% / All in 83%", tanto Raise como All in son respuestas válidas: son las dos ramas de la estrategia. Al responder, cada botón muestra su frecuencia — en verde la línea principal (la que más se juega), en ámbar las minoritarias y apagadas las que esa mano no juega — y el feedback te dice si tomaste la principal o una rama chica, con su porcentaje. Además, junto a la precisión aparece un contador "Línea principal X/Y" que solo cuenta las manos que tenían mezcla, para que veas cuánto te vas a las ramas menos frecuentes sin que eso te baje la precisión.',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Puedo entrenar una carpeta entera, con todos sus rangos mezclados?',
    a: 'Sí. En el Entrenador, cada carpeta de la lista de la izquierda tiene un botón de dados: al pulsarlo entrenas todos los rangos que contiene (incluidos los de sus subcarpetas) mezclados. Cada mano sortea primero uno de esos rangos y después la mano, y la mesa te dice contra qué estás jugando sin nombrártelo: tu stack en fichas marca la profundidad (si la carpeta tiene tus BBvsBU de 25bb, 20bb, 16bb, 12bb, 10bb y 8bb, tienes que leerlo antes de elegir la acción) y las fichas delante del villano marcan lo que él ya hizo (Limp, Raise, 3-Bet o nada si te llega sin acción). Cuando la carpeta mezcla situaciones distintas, una pastilla sobre la mesa nombra el spot sin decirte el stack. Los botones de acción son solo los del rango de esa mano, y tus hotkeys mantienen la misma tecla en toda la sesión. Debajo del puntaje ves un desglose por rango, agrupado por subcarpeta, para detectar dónde fallas. Funciona en Clásico y en Velocidad, que guarda una tabla de líderes propia de la carpeta; el modo Dibujo queda para un rango a la vez, porque pintar el grid es pintar un rango.',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Puedo usar mis propias teclas (hotkeys) en el Entrenador?',
    a: 'Sí. En el Entrenador Clásico y Velocidad, haz clic derecho sobre el botón de una acción y presiona la tecla que quieras (por ejemplo f para Fold, r para Raise, d para Call), las mismas que usas en tu sala. Se guardan por nombre de acción, así que valen para todos los rangos de la misma familia y también en el modo Velocidad. Esc cancela y Backspace borra. Las acciones sin hotkey propia siguen respondiendo con su número (1-9), y todo queda guardado para la próxima sesión.',
  },
  {
    group: 'Exportar y herramientas',
    q: '¿Cómo imprimo varios rangos a PDF?',
    a: (
      <>
        En el <span className="font-medium text-content">Visualizador</span>, pestaña{' '}
        <span className="font-medium text-content">Resumen</span>, botón{' '}
        <span className="font-medium text-content">Imprimir PDF</span>. Configura rangos por
        página, etiquetas (stack/sizing), leyenda y badge de formato. Después usa
        <span className="font-medium text-content"> Print / Save as PDF</span> del navegador.
      </>
    ),
    aPlain:
      'En el Visualizador, pestaña Resumen, botón Imprimir PDF. Configura rangos por página, etiquetas (stack/sizing), leyenda y badge de formato. Después usa Print / Save as PDF del navegador.',
  },
  {
    group: 'Tus rangos y tus datos',
    q: '¿Funciona offline?',
    a: 'Sí, una vez cargada la página. Todo es JS estático servido desde GitHub Pages — no hay backend.',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Puedo personalizar la mesa del Entrenador?',
    a: (
      <>
        Sí. En el{' '}
        <Link to="/trainer" className="font-medium text-accent-light hover:underline">
          Entrenador
        </Link>{' '}
        el botón <span className="font-medium text-content">Mesa</span> abre un panel con
        vista previa en vivo: nueve preajustes de color (Navy, Wine, Emerald, Teal, Amber…)
        y, si quieres afinar, cada capa por separado —{' '}
        <span className="font-medium text-content">
          el fieltro, el borde, el marco, el riel interior y el fondo
        </span>
        . También eliges la <span className="font-medium text-content">forma</span> de la
        mesa (estadio o un oval más largo, como el de los replayers de escritorio), el
        estilo de las cajas de jugador (sólido, cristal o neón), el{' '}
        <span className="font-medium text-content">color del reverso</span> de las cartas y
        el de <span className="font-medium text-content">tus fichas</span> (siete colores de
        casino).
        Ese reverso es el de las cartas boca abajo del villano, que se sienta enfrente
        según la posición del rango: en un{' '}
        <span className="font-mono text-content">BBvsBTN</span> ves al BTN con sus dos
        cartas tapadas, así que el matchup se lee de un vistazo. Junto a tus cartas ves tu{' '}
        <span className="font-medium text-content">stack en fichas</span> («12bb»), que sale
        del campo Stack del Editor o, si lo dejaste vacío, del propio nombre del rango. El
        logo del paño y las fichas se pueden apagar. Todo se guarda en tu navegador y el
        botón Restablecer vuelve al diseño original.
      </>
    ),
    aPlain:
      'Sí. En el Entrenador el botón Mesa abre un panel con vista previa en vivo: nueve preajustes de color (Navy, Wine, Emerald, Teal, Amber...) y, si quieres afinar, cada capa por separado: el fieltro, el borde, el marco, el riel interior y el fondo. También eliges la forma de la mesa (estadio o un oval más largo, como el de los replayers de escritorio), el estilo de las cajas de jugador (sólido, cristal o neón), el color del reverso de las cartas y el de tus fichas (siete colores de casino). Ese reverso es el de las cartas boca abajo del villano, que se sienta enfrente según la posición del rango: en un BBvsBTN ves al BTN con sus dos cartas tapadas, así que el matchup se lee de un vistazo. Junto a tus cartas ves tu stack en fichas ("12bb"), que sale del campo Stack del Editor o, si lo dejaste vacío, del propio nombre del rango, y delante del villano las fichas de lo que él ya hizo (Limp, Raise, 3-Bet, All in…), según la situación del rango. Cuando abres desde el botón, la SB y la BB aparecen con sus ciegas y sus cartas boca abajo, para que se vea de un vistazo contra quiénes estás abriendo. El logo del paño, las fichas, las ciegas, la acción del villano y el nombre del spot se pueden apagar por separado. Todo se guarda en tu navegador y el botón Restablecer vuelve al diseño original.',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Sirve para aprender pot odds?',
    a: (
      <>
        Sí. En{' '}
        <Link to="/ejercicios" className="font-medium text-accent-light hover:underline">
          Ejercicios
        </Link>{' '}
        (grupo <span className="font-medium text-content">Tablas</span>) la pestaña{' '}
        <span className="font-medium text-content">Pot Odds</span> tiene cuatro tipos de pregunta:
        cuánta fold equity necesitas cuando bluffeas, qué equity necesitas para
        pagar, y las dos inversas (qué tamaño apostar dado un % de fold equity y
        hasta qué tamaño puedes pagar dado un % de equity). Multiple choice de 4
        opciones con feedback que muestra la fórmula resuelta. Al lado, la pestaña{' '}
        <span className="font-medium text-content">Push/Fold</span> entrena las tablas de
        Nash de empuje/pago heads-up para stacks cortos. Ninguna depende de tener
        rangos cargados: puedes practicar incluso desde un perfil vacío.
      </>
    ),
    aPlain:
      'Sí. En Ejercicios (grupo Tablas) la pestaña Pot Odds tiene cuatro tipos de pregunta: cuánta fold equity necesitas cuando bluffeas, qué equity necesitas para pagar, y las dos inversas (qué tamaño apostar dado un % de fold equity y hasta qué tamaño puedes pagar dado un % de equity). Multiple choice de 4 opciones con feedback que muestra la fórmula resuelta. Al lado, la pestaña Push/Fold entrena las tablas de Nash de empuje/pago heads-up para stacks cortos. Ninguna depende de tener rangos cargados: puedes practicar incluso desde un perfil vacío.',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Cómo uso las calculadoras de EV?',
    a: (
      <>
        Desde la barra lateral entra a{' '}
        <Link to="/calculadoras" className="font-medium text-accent-light hover:underline">
          Calculadoras
        </Link>
        . Tienes diecisiete herramientas:{' '}
        <span className="font-medium text-content">EV básico</span> (EV de una jugada con
        dos finales: pot, % que esperas ganar y lo que arriesgas),{' '}
        <span className="font-medium text-content">EV con fold equity</span> (semi-bluffs
        y shoves: F% de fold + showdown EV cuando te pagan),{' '}
        <span className="font-medium text-content">EV de bluff</span> (bluff puro sin
        equity en showdown — river bluffs y blocker bets — con breakeven F% automático),{' '}
        <span className="font-medium text-content">Doble barrel</span> (EV de la línea
        completa de apostar el turn y barrelear el river: muestra si el conjunto es +EV
        aunque el bet del turn solo sea −EV),{' '}
        <span className="font-medium text-content">EV multi-calle</span> (encadena el EV
        de dos calles —turn + river— ponderando cada cuánto se ve el river),{' '}
        <span className="font-medium text-content">Value / Bluff</span> (cuántos combos
        de farol puedes tener respecto a tus combos de valor para no desbalancear el
        rango de apuesta),{' '}
        <span className="font-medium text-content">Check vs Bet</span> (comparación lado a
        lado de check behind vs apostar el ríver con recomendación y delta de EV),{' '}
        <span className="font-medium text-content">EV de checkear</span> (cuánto rinde
        checkear juntando las dos ramas: check-call si apuesta y check-check si hace check
        behind),{' '}
        <span className="font-medium text-content">All-in EV</span> (shove preflop sobre
        la apuesta del villano: pot + call + shove + equity + fold, con tabla de
        sensibilidad ±5/±10% y breakeven F% automático),{' '}
        <span className="font-medium text-content">FE requerida</span> (fold equity que
        necesitas para shovear all-in teniendo en cuenta tu equity: muestra cómo el
        breakeven baja cuando vas con outs en flop o turn),{' '}
        <span className="font-medium text-content">Call vs Raise</span> (enfrentas una
        apuesta en el ríver y comparas pagar vs restear all-in encima, con fold como
        tercera opción si ambas son negativas),{' '}
        <span className="font-medium text-content">Raise sizing</span> (en el flop:
        dimensiona tu raise como % del pot, la conversión inversa a fichas y la equity
        que necesitas para pagar un raise),{' '}
        <span className="font-medium text-content">EV del raise</span> (EV de subir como
        bluff sobre la apuesta del villano, con fold% directo o derivado de combos),{' '}
        <span className="font-medium text-content">Implied Odds</span> (tienes un draw,
        ¿cuánto más necesitas ganarle en futuras calles cuando pegues para que el call sea
        rentable?),{' '}
        <span className="font-medium text-content">EV de flotar</span> (pagar el flop
        para robar el turn dadas las frecuencias de barrel y check-fold del villano),{' '}
        <span className="font-medium text-content">Fold equity combinada</span>{' '}
        (probabilidad de que todos los villanos foldeen en un shove multi-way — útil en
        BTN / SB cuando hay varios por hablar) y{' '}
        <span className="font-medium text-content">Call multi-way</span> (cuando pagas un
        shove preflop y hay jugadores por hablar que pueden coldcallar: modela el split HU
        vs MW con dos equities distintas y muestra tres escenarios HU only / actual / MW
        only). Cada calculadora muestra la fórmula y los valores sustituidos en un bloque
        colapsable, así sigues el cálculo paso a paso.
      </>
    ),
    aPlain:
      'Desde la barra lateral entra a Calculadoras. Tienes diecisiete herramientas: EV básico (EV de una jugada con dos finales: pot, % que esperas ganar y lo que arriesgas), EV con fold equity (semi-bluffs y shoves: F% de fold + showdown EV cuando te pagan), EV de bluff (bluff puro sin equity en showdown — river bluffs y blocker bets — con breakeven F% automático), Doble barrel (EV de la línea completa turn + barrel river: muestra si el conjunto es +EV aunque el bet del turn solo sea −EV), EV multi-calle (encadena el EV de dos calles turn + river ponderando cada cuánto se ve el river), Value / Bluff (cuántos combos de farol puedes tener respecto a tus combos de valor para no desbalancear el rango de apuesta), Check vs Bet (comparación lado a lado de check behind vs apostar el ríver con recomendación y delta de EV), EV de checkear (cuánto rinde checkear juntando check-call si el villano apuesta y check-check si hace check behind), All-in EV (shove preflop sobre la apuesta del villano: pot + call + shove + equity + fold, con tabla de sensibilidad ±5/±10% y breakeven F% automático), FE requerida (fold equity para shovear all-in teniendo en cuenta tu equity: el breakeven baja cuando vas con outs en flop o turn), Call vs Raise (enfrentando una apuesta en el ríver: pagar vs restear all-in encima, con fold como tercera opción), Raise sizing (en el flop: raise como % del pot, conversión inversa a fichas y equity para pagar un raise), EV del raise (EV de subir como bluff sobre la apuesta del villano, con fold% directo o derivado de combos), Implied Odds (tienes un draw, ¿cuánto más necesitas ganarle en futuras calles cuando pegues para que el call sea rentable?), EV de flotar (pagar el flop para robar el turn dadas las frecuencias de barrel y check-fold del villano), Fold equity combinada (probabilidad de que todos los villanos foldeen en un shove multi-way) y Call multi-way (pagar un shove preflop con potenciales overcallers detrás: modela HU vs MW con dos equities distintas y tres escenarios). Cada calculadora muestra la fórmula y los valores sustituidos en un bloque colapsable.',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Cómo analizo una mano que jugué?',
    a: (
      <>
        Entra a{' '}
        <Link to="/analisis" className="font-medium text-accent-light hover:underline">
          Análisis de manos
        </Link>{' '}
        y pega el historial{' '}
        <span className="font-medium text-content">.txt</span> que exporta PokerTracker 4.
        La web lo lee y arma una hoja de estudio: posiciones, stacks, board calle por calle y{' '}
        <span className="font-medium text-content">el pot y la apuesta de cada decisión</span>
        . Por cada jugada agresiva de hero te ofrece un botón{' '}
        <span className="font-medium text-content">Analizar</span> que abre la calculadora
        de EV adecuada —EV de bluff, doble barrel, all-in, call vs raise— ya pre-llenada con
        esos números. Tú solo ingresas la{' '}
        <span className="font-medium text-content">equity o el fold% que sacaste de Flopzilla</span>{' '}
        y la web hace el razonamiento de EV. No reproduce la mano (para eso ya tienes tu
        replayer) ni calcula equity (eso lo hace Flopzilla): lo que aporta es enseñarte qué
        herramienta usar y automatizar el cálculo. Puedes alternar entre fichas y BB y dejar
        tu conclusión escrita.
      </>
    ),
    aPlain:
      'Entra a Análisis de manos y pega el historial .txt que exporta PokerTracker 4. La web lo lee y arma una hoja de estudio: posiciones, stacks, board calle por calle y el pot y la apuesta de cada decisión. Por cada jugada agresiva de hero te ofrece un botón Analizar que abre la calculadora de EV adecuada (EV de bluff, doble barrel, all-in, call vs raise) ya pre-llenada con esos números. Tú solo ingresas la equity o el fold% que sacaste de Flopzilla y la web hace el razonamiento de EV. No reproduce la mano (para eso ya tienes tu replayer) ni calcula equity (eso lo hace Flopzilla): lo que aporta es enseñarte qué herramienta usar y automatizar el cálculo. Puedes alternar entre fichas y BB y dejar tu conclusión escrita.',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Qué es Sopranozilla?',
    a: (
      <>
        Es el analizador de manos postflop de Range Soprano, en{' '}
        <span className="font-medium text-content">versión beta</span>. Abres una mano (desde{' '}
        <Link to="/analisis" className="font-medium text-accent-light hover:underline">
          Análisis de manos
        </Link>
        , pegando el historial o con una mano de prueba) y en{' '}
        <Link to="/sopranozilla" className="font-medium text-accent-light hover:underline">
          Sopranozilla
        </Link>{' '}
        filtras el rango del villano por categorías —set, top pair, proyectos de color o
        escalera, o filtros propios con reglas de palo— dándole a cada una un peso. Si una mano
        está en dos categorías (una pareja con overcard, un gutshot con overcard) manda la de más
        arriba en la tabla, y en la ventana de las demás aparece con un candado para que no la
        cambies por error. La web calcula al instante tu{' '}
        <span className="font-medium text-content">equity exacta</span> contra lo que queda y
        el <span className="font-medium text-content">EV de cada acción</span> (check, bet de
        varios tamaños, call o raise), y encadena el rango del flop al turn y al river. Con{' '}
        <span className="font-medium text-content">Árbol</span> ves todas tus líneas como en un
        árbol de solver (clic en una rama y quedas en esa línea, con el EV de cada acción si
        después juegas lo mejor) y con{' '}
        <span className="font-medium text-content">Historial</span> ves la mano como se
        jugó al lado de la línea que analizas. Puedes editar el rango pintando el grid, ver los combos por palo, deshacer con Ctrl+Z e
        importar o exportar el rango de cada calle. El rango preflop se arma como en las
        herramientas de siempre: una barra de % que llena desde la mejor equity (y otra manija
        para sacar las mejores, lo que va a 3bet), botones All, Pocket, Broadway y Suited, y
        pesos. En manos de{' '}
        <span className="font-medium text-content">spins</span> (3 jugadores o heads-up) elige
        solo el rango del rival según la línea preflop (limp, open, raise sobre limp, 3bet,
        shove), el stack efectivo y el tamaño: GTO para un{' '}
        <span className="font-medium text-content">Regular</span> o rangos de recreacional para
        un <span className="font-medium text-content">Fish</span>, y puedes pasar a otro stack
        con un clic. En <span className="font-medium text-content">cash</span> elige el rango
        GTO del villano según su última decisión preflop (open, 3bet, 4bet o call) y el tamaño
        más cercano. Lee historiales de PokerStars,
        Winamax e iPoker (también en XML).
      </>
    ),
    aPlain:
      'Es el analizador de manos postflop de Range Soprano, en versión beta. Abres una mano (desde Análisis de manos, pegando el historial o con una mano de prueba) y en Sopranozilla filtras el rango del villano por categorías —set, top pair, proyectos de color o escalera, o filtros propios con reglas de palo— dándole a cada una un peso. Si una mano está en dos categorías (una pareja con overcard, un gutshot con overcard) manda la de más arriba en la tabla, y en la ventana de las demás aparece con un candado para que no la cambies por error. La web calcula al instante tu equity exacta contra lo que queda y el EV de cada acción (check, bet de varios tamaños, call o raise), y encadena el rango del flop al turn y al river. Con Árbol ves todas tus líneas como en un árbol de solver (clic en una rama y quedas en esa línea, con el EV de cada acción si después juegas lo mejor) y con Historial ves la mano como se jugó al lado de la línea que analizas. Puedes editar el rango pintando el grid, ver los combos por palo, deshacer con Ctrl+Z e importar o exportar el rango de cada calle. El rango preflop se arma como en las herramientas de siempre: una barra de % que llena desde la mejor equity (y otra manija para sacar las mejores, lo que va a 3bet), botones All, Pocket, Broadway y Suited, y pesos. En manos de spins (3 jugadores o heads-up) elige solo el rango del rival según la línea preflop (limp, open, raise sobre limp, 3bet, shove), el stack efectivo y el tamaño: GTO para un Regular o rangos de recreacional para un Fish, y puedes pasar a otro stack con un clic. En cash elige el rango GTO del villano según su última decisión preflop (open, 3bet, 4bet o call) y el tamaño más cercano. Lee historiales de PokerStars, Winamax e iPoker (también en XML).',
  },
  {
    group: 'Entrenar y estudiar',
    q: '¿Qué ejercicios de práctica hay?',
    a: (
      <>
        En{' '}
        <Link to="/ejercicios" className="font-medium text-accent-light hover:underline">
          Ejercicios
        </Link>{' '}
        hay tres grupos. <span className="font-medium text-content">Conceptos</span> reúne diez
        drills cortos. <span className="font-medium text-content">¿Qué calculadora?</span>:
        te mostramos un spot real —tu mano, el board y la apuesta de la decisión— y eliges
        entre cuatro calculadoras cuál usarías; al responder ves por qué es esa herramienta y
        qué datos traerías de Flopzilla (es el mismo razonamiento de{' '}
        <Link to="/analisis" className="font-medium text-accent-light hover:underline">
          Análisis de manos
        </Link>{' '}
        pero como entrenamiento). <span className="font-medium text-content">Conteo de combos</span>:
        te damos una mano (por ejemplo{' '}
        <span className="font-mono text-content">AK</span>), un board y tus cartas, y cuentas{' '}
        <span className="font-medium text-content">cuántos combos quedan tras los bloqueadores</span>
        ; el feedback descompone base − bloqueados = quedan.{' '}
        <span className="font-medium text-content">Value / Bluff</span>: dado el tamaño de tu
        apuesta y tus combos de valor, eliges cuántos faroles puedes tener para que el rango
        quede balanceado (medio bote ≈ 3:1 valor:farol, pot-size ≈ 2:1, overbet ≈ 1.5:1).{' '}
        <span className="font-medium text-content">Fold equity</span>: dado un bote y tu
        apuesta, el % de fold mínimo para que el bluff sea break-even (auto-profit) — el alpha,
        complemento de la MDF.{' '}
        <span className="font-medium text-content">SPR</span>: con tu equity (de Flopzilla) y
        el SPR, decides si comprometerte —pagar un all-in o hacerlo tú— es +EV o mejor fold,
        o calculas el EV exacto.{' '}
        <span className="font-medium text-content">Runouts</span>: estimas con qué frecuencia
        sale un runout determinado —en el turn (1 carta), en el river (1 carta) y completo (las
        dos cartas, por el método del complemento)— contando bloqueadores, como el capítulo de
        runouts del workbook.{' '}
        <span className="font-medium text-content">Floating</span>: calculas la EV de flotar
        (pagar un cbet con aire y apostar la siguiente calle cuando te checkean) según las
        frecuencias de barrel y check-fold del villano, a veces como valor de EV y a veces
        decidiendo si flotar es +EV.{' '}
        <span className="font-medium text-content">Auto-profit raise</span>: calculas el BE%
        (breakeven) de un raise —R/(R+P)— y decides si es auto-profit comparándolo con cuánto
        foldea el villano; si fold% &gt; BE%, el raise gana solo por la fold equity.{' '}
        <span className="font-medium text-content">River: call o shove</span>: enfrentando una
        apuesta de river, comparas el EV de pagar (tu equity vs su rango de apuesta) con el de
        ir all-in (su fold equity + lo que ganas cuando te paga) y eliges entre call, fold o
        shove — el insight es considerar el all-in, no solo call/fold.{' '}
        <span className="font-medium text-content">River: check o bet</span>: cuando el rival te
        checkea el river, comparas el EV de checkear behind con el de apostar a dos tamaños y
        eliges la línea de mayor EV — ves cómo un rango de continuación más ajustado baja el valor
        de apostar grande y cuándo conviene convertir una mano débil en bluff. El grupo{' '}
        <span className="font-medium text-content">Rangos</span> entrena la lectura de rangos GTO
        reales con tres drills:{' '}
        <span className="font-medium text-content">% y combos</span> (ves un rango resaltado en el
        grid y dices qué porcentaje del total y cuántos combos representa, en opción múltiple o
        modo experto con input numérico),{' '}
        <span className="font-medium text-content">Composición</span> (con qué manos concretas se
        arma un 3bet, una apertura, una defensa de BB o un cold-call, eligiendo entre mini-grids) y{' '}
        <span className="font-medium text-content">Tipo de rango</span> (qué morfología tiene:
        lineal, polarizado, mergeado o condensado), cada uno con filtros para elegir qué familias
        estudiar. El tercer grupo,{' '}
        <span className="font-medium text-content">Tablas</span>, son dos entrenadores con modo
        Estudio y Velocidad (con tabla de líderes local):{' '}
        <span className="font-medium text-content">Pot Odds</span> (fold equity al apostar y
        equity al pagar) y <span className="font-medium text-content">Push/Fold</span> (las
        tablas de Nash de empuje/pago heads-up para stacks cortos). Todos llevan puntaje, racha
        y atajos de teclado.
      </>
    ),
    aPlain:
      'En Ejercicios hay tres grupos. Conceptos reúne diez drills cortos. "¿Qué calculadora?": te mostramos un spot real (tu mano, el board y la apuesta de la decisión) y eliges entre cuatro calculadoras cuál usarías; al responder ves por qué es esa herramienta y qué datos traerías de Flopzilla (es el mismo razonamiento de Análisis de manos pero como entrenamiento). "Conteo de combos": te damos una mano (por ejemplo AK), un board y tus cartas, y cuentas cuántos combos quedan tras los bloqueadores; el feedback descompone base − bloqueados = quedan. "Value / Bluff": dado el tamaño de tu apuesta y tus combos de valor, eliges cuántos faroles para balancear el rango (medio bote ≈ 3:1 valor:farol, pot-size ≈ 2:1, overbet ≈ 1.5:1). "Fold equity": dado un bote y tu apuesta, el % de fold mínimo para que el bluff sea break-even (auto-profit), el alpha complemento de la MDF. "SPR": con tu equity (de Flopzilla) y el SPR, decides si comprometerte (pagar o hacer el all-in) es +EV o mejor fold, o calculas el EV exacto. "Runouts": estimas con qué frecuencia sale un runout determinado en el turn (1 carta), en el river (1 carta) y completo (las dos cartas, por el método del complemento), contando bloqueadores. "Floating": calculas la EV de flotar (pagar un cbet con aire y apostar la siguiente calle cuando te checkean) según las frecuencias de barrel y check-fold del villano, a veces como valor de EV y a veces decidiendo si flotar es +EV. "Auto-profit raise": calculas el BE% (breakeven) de un raise R/(R+P) y decides si es auto-profit comparándolo con cuánto foldea el villano; si fold% > BE%, el raise gana solo por la fold equity. "River: call o shove": enfrentando una apuesta de river, comparas el EV de pagar (tu equity vs su rango de apuesta) con el de ir all-in (su fold equity + lo que ganas cuando te paga) y eliges entre call, fold o shove — el insight es considerar el all-in, no solo call/fold. "River: check o bet": cuando el rival te checkea el river, comparas el EV de checkear behind con el de apostar a dos tamaños distintos y eliges la línea de mayor EV; ves cómo un rango de continuación más ajustado baja el valor de apostar grande y cuándo conviene convertir una mano débil en bluff. El grupo Rangos entrena la lectura de rangos GTO reales con tres drills: "% y combos" (ves un rango resaltado en el grid y dices qué porcentaje del total y cuántos combos representa, en opción múltiple o modo experto con input numérico), "Composición" (con qué manos concretas se arma un 3bet, una apertura, una defensa de BB o un cold-call, eligiendo entre mini-grids) y "Tipo de rango" (qué morfología tiene: lineal, polarizado, mergeado o condensado), cada uno con filtros para elegir qué familias estudiar. El tercer grupo, Tablas, son dos entrenadores con modo Estudio y Velocidad (con tabla de líderes local): Pot Odds (fold equity al apostar y equity al pagar) y Push/Fold (las tablas de Nash de empuje/pago heads-up para stacks cortos). Todos llevan puntaje, racha y atajos de teclado.',
  },
  {
    group: 'Sobre el proyecto',
    q: '¿Puedo contribuir al proyecto?',
    a: 'Si te resulta útil puedes dejar una propina en BTC desde la sección de abajo — cualquier monto suma y ayuda a mantener el proyecto vivo. Reportes de bugs y sugerencias también son bienvenidos.',
  },
];

type Shortcut = { keys: string; desc: string };

const SHORTCUTS: readonly Shortcut[] = [
  { keys: '1 – 9', desc: 'Entrenador · selecciona acción (o tu hotkey personalizada) / Editor · pincel rápido' },
  { keys: 'RightClick (en un botón)', desc: 'Entrenador Clásico / Velocidad · asigna tu propia hotkey a esa acción (Esc cancela · ⌫ borra)' },
  { keys: 'Enter / Space / N', desc: 'Entrenador Clásico · siguiente mano (también auto en 1.5 s)' },
  { keys: 'S', desc: 'Entrenador Clásico · saltear mano' },
  { keys: 'Ctrl + Z / Ctrl + Y', desc: 'Editor · Undo / Redo' },
  { keys: 'Ctrl + RightClick', desc: 'Editor / Trainer · Hand+ expansion (ej. 88+ pinta 88, 99, TT…)' },
  { keys: 'RightClick / doble toque', desc: 'Editor y Entrenador Dibujo · borra la celda (doble toque en móvil, sin clic derecho)' },
];

export default function HomePage() {
  useDocumentTitle('Range Soprano · Estudio de rangos preflop de poker');
  const [copied, setCopied] = useState(false);
  // `open()` must run from the click gesture itself — the PiP requestWindow
  // call happens synchronously before the first await.
  const openFloatingTools = useFloatingToolsStore((s) => s.open);
  const { inputRef, onChange, openPicker: openProfilePicker } = useImportProfile();

  useEffect(() => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-faq-jsonld', '');
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.aPlain ?? (typeof f.a === 'string' ? f.a : ''),
        },
      })),
    });
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, []);

  const onCopyBtc = async () => {
    const ok = await copyToClipboard(BTC_ADDRESS);
    if (ok) {
      setCopied(true);
      pushToast({ kind: 'success', message: 'Dirección BTC copiada' });
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      pushToast({ kind: 'error', message: 'No se pudo copiar la dirección' });
    }
  };

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        eyebrow="Range Soprano"
        title="Herramienta de estudio de rangos preflop"
        description="Visualiza, entrena y edita tus rangos en mesa 6-max o Heads-Up con paletas personalizables, comparación, exportación a PNG/PDF y entrenador con mesa personalizable y leaderboard local. Incluye calculadoras de EV, un módulo para analizar las manos que jugaste (importando el historial .txt de tu sala: iPoker, GGPoker, PokerStars o Winamax) y ejercicios para entrenar qué herramienta usar en cada spot. Cronómetro de sesión, randomizador para frecuencias mixtas y ventana flotante siempre-encima. Todo corre en tu navegador y los datos son tuyos."
        descriptionClassName="text-justify"
        actions={
          <ImportProfileButton
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface/60 px-3 py-1.5 text-sm font-medium text-content-muted shadow-sm transition-colors hover:bg-surface-hover hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light"
            label="Importar perfil (.json)"
          />
        }
      />

      <section aria-labelledby="modules-heading" className="flex flex-col gap-4">
        <h2
          id="modules-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Módulos
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {MODULES.map((m) => (
            <ModuleCardView key={m.to} card={m} />
          ))}
        </div>
      </section>

      {/* Herramientas are ACTIONS, not routes (same split as the sidebar), so
          they get their own block instead of a seventh module card: a card in
          the grid above promises a page you can navigate to and bookmark. */}
      <section aria-labelledby="tools-heading" className="flex flex-col gap-4">
        <h2
          id="tools-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Herramientas
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <ToolCardView
            icon={Timer}
            label="Sesión"
            cta="Abrir ventana"
            onClick={openFloatingTools}
            description="Abre el cronómetro de sesión y el randomizador en una ventana flotante siempre encima del cliente de poker: cronometras tu tiempo real de juego (el descanso no cuenta, con vueltas por sesión) y tiras el dado para tus frecuencias mixtas sin hacer Alt+Tab. Queda abierta aunque cambies de módulo."
          />
          <ToolCardView
            icon={FolderInput}
            label="Importar perfil"
            cta="Elegir archivo .json"
            onClick={openProfilePicker}
            description="Carga un .json exportado desde el Editor y recuperas todo tu perfil: rangos, carpetas con sus colores y la configuración del randomizador. Es la forma de pasar tu estudio a otra computadora o al celular, ya que no hay cuentas ni servidor."
          />
          <input
            ref={inputRef}
            type="file"
            accept="application/json,.json"
            onChange={onChange}
            className="hidden"
            aria-hidden
            tabIndex={-1}
          />
        </div>
      </section>

      <section aria-labelledby="what-heading" className="flex flex-col gap-3">
        <h2
          id="what-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          ¿Qué es un rango preflop?
        </h2>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 text-sm text-content-muted">
          <p>
            Un <span className="font-medium text-content">rango de poker preflop</span> es
            el conjunto de manos que decides jugar desde una posición
            específica antes del flop. En lugar de decidir mano a mano, defines un rango
            y lo aplicas de forma consistente: por ejemplo, abrir desde el botón con un
            rango más amplio que desde UTG, o defender la BB contra un raise con una mezcla
            de calls y 3-bets.
          </p>
          <p>
            Range Soprano es una{' '}
            <span className="font-medium text-content">herramienta gratis para el estudio de rangos de poker</span>
            {' '}que te permite visualizarlos sobre la grilla 13×13 estándar (pares en la
            diagonal, suited arriba, offsuit abajo) con{' '}
            <span className="font-medium text-content">frecuencias mixtas</span>: una misma
            mano puede ir 70% raise + 30% call, sumando hasta 100% por celda. Ideal para
            estudiar rangos de cash 6-max, MTTs y Heads-Up.
          </p>
        </div>
      </section>

      <section aria-labelledby="howto-heading" className="flex flex-col gap-3">
        <h2
          id="howto-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Cómo estudiar rangos de poker con Range Soprano
        </h2>
        <ol className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
          <li className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-content-muted">
              <Pencil className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="text-content-muted">
              <span className="font-medium text-content">1. Crear o importar tus rangos</span>
              {' — '}arma tu primer rango desde el{' '}
              <Link to="/editor" className="font-medium text-accent-light hover:underline">
                Editor
              </Link>
              {' '}pintando celdas con la paleta de acciones y ajustando pesos con el
              slider. También puedes{' '}
              <span className="font-medium text-content">pegar texto desde GTOWizard, Flopzilla, GTObase</span>
              {' '}u otras tools de poker: Range Soprano entiende el formato estándar
              (ej.{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
                22+,A2s+,KTs+,QJs,A5o+,KQo
              </code>
              ) con expansiones{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">+</code>
              , rangos{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">A5s-A2s</code>
              {' '}y pesos{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">[50%]AKs[/50%]</code>
              ; y también el formato combo-por-combo de GTOWizard (
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
                AcKs: 0.78, AdKc: 1, ...
              </code>
              ) con frecuencias mixtas exactas. O importa tu perfil completo en{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">.json</code>
              {' '}desde la sección{' '}
              <span className="font-medium text-content">Guardar y portabilidad</span>.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-content-muted">
              <Eye className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="text-content-muted">
              <span className="font-medium text-content">2. Repasar en el Visualizador</span>
              {' — '}usa la vista{' '}
              <span className="font-medium text-content">Individual</span> para revisar un rango,{' '}
              <span className="font-medium text-content">Comparar</span> para comparar dos
              en paralelo (ej. abrir vs defender) o{' '}
              <span className="font-medium text-content">Resumen</span> para ver el mosaico
              completo de tus carpetas.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-content-muted">
              <Target className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="text-content-muted">
              <span className="font-medium text-content">3. Memorizar con el Entrenador</span>
              {' — '}entrena la decisión preflop con el modo{' '}
              <span className="font-medium text-content">Clásico</span> (precisión),{' '}
              <span className="font-medium text-content">Velocidad</span> (contrarreloj
              con tabla de líderes local) o{' '}
              <span className="font-medium text-content">Dibujo</span> (pinta el rango de
              memoria, con peso para las manos mixtas, y compara con la verdad). En
              Clásico, <span className="font-medium text-content">Enfocar bordes</span>{' '}
              hace salir más las manos donde el rango cambia de acción (o solo esas),
              que son las que cuesta recordar. El botón{' '}
              <span className="font-medium text-content">Focus</span> deja solo la mesa,
              sin nada a los lados (con pantalla completa opcional). Las tres modalidades sobre mesa 6-max o HU,
              con el villano sentado enfrente y sus cartas boca abajo para que veas el
              matchup de un vistazo. Cuando ya te sepas los rangos de a uno, entrena{' '}
              <span className="font-medium text-content">toda una carpeta junta</span>: cada
              mano sortea uno de sus rangos y el stack del paño te dice cuál, como en la
              mesa real. Puedes asignar tus propias{' '}
              <span className="font-medium text-content">hotkeys</span> a cada acción (clic
              derecho en el botón) para responder con las mismas teclas de tu sala, y
              vestir la mesa a tu gusto desde el botón{' '}
              <span className="font-medium text-content">Mesa</span>.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-content-muted">
              <Download className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="text-content-muted">
              <span className="font-medium text-content">4. Imprimir o exportar</span>
              {' — '}genera un PDF imprimible con varios rangos por hoja para estudio
              offline, exporta una imagen PNG individual para compartir en foros y
              Discord, o copia cualquier rango en{' '}
              <span className="font-medium text-content">formato Flopzilla</span>{' '}
              (entero o por color) para correr equities y análisis.
            </div>
          </li>
        </ol>
      </section>

      <section aria-labelledby="analysis-heading" className="flex flex-col gap-3">
        <h2
          id="analysis-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Análisis de manos jugadas
        </h2>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 text-sm text-content-muted">
          <p>
            Pega el <span className="font-medium text-content">historial .txt</span> de
            una mano que jugaste —la herramienta lee los formatos de{' '}
            <span className="font-medium text-content">
              iPoker, GGPoker, PokerStars y Winamax
            </span>
            — y Range Soprano extrae el spot (board, bote y apuesta de cada calle) y abre la{' '}
            <Link to="/calculadoras" className="font-medium text-accent-light hover:underline">
              calculadora de EV
            </Link>{' '}
            adecuada, ya cargada con los números. Solo agregas la equity que obtienes en
            Flopzilla.
          </p>
          <p>
            Es ideal para revisar si un bluff, un barrel o un call fue rentable a largo
            plazo, sin volver a escribir los datos a mano. No reemplaza tu replayer ni a
            Flopzilla: automatiza el cálculo y te enseña qué herramienta usar en cada spot.
          </p>
          <p>
            ¿Quieres la equity sin salir de la web? Cada mano tiene un botón para abrirla en{' '}
            <Link to="/sopranozilla" className="font-medium text-accent-light hover:underline">
              Sopranozilla
            </Link>{' '}
            (beta): filtras el rango del villano por categorías, calle por calle, y ves tu
            equity exacta y el EV de cada acción.
          </p>
          <div>
            <Link
              to="/analisis"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-accent-light hover:bg-surface-hover hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light"
            >
              Abrir Análisis de manos
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.25} />
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="potodds-heading" className="flex flex-col gap-3">
        <h2
          id="potodds-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Pot odds — matemática esencial
        </h2>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 text-sm text-content-muted">
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent"
            >
              <Percent className="h-5 w-5" strokeWidth={2.25} />
            </span>
            <p>
              Saber qué manos van en cada rango no es suficiente: en mesa también
              necesitas saber <span className="font-medium text-content">cuándo apostar es rentable</span> y{' '}
              <span className="font-medium text-content">hasta qué tamaño puedes pagar</span> con tu equity.
              Esa matemática se llama <span className="font-medium text-content">pot odds</span> y se resume en dos tablas
              clásicas que conviene tener internalizadas.
            </p>
          </div>

          <ul className="grid gap-2 sm:grid-cols-2">
            <li className="rounded-md border border-border bg-bg p-3">
              <p className="font-medium text-content">Cuando tú apuestas (bluff)</p>
              <p className="text-xs">
                Tu apuesta necesita éxito X% del tiempo:{' '}
                <code className="font-mono text-content">bet / (pot + bet)</code>.
                Ej. <span className="font-medium text-content">1/2 pot → 33%</span>,{' '}
                <span className="font-medium text-content">pot-size → 50%</span>,{' '}
                <span className="font-medium text-content">2x pot → 66%</span>.
              </p>
            </li>
            <li className="rounded-md border border-border bg-bg p-3">
              <p className="font-medium text-content">Cuando villano apuesta (call)</p>
              <p className="text-xs">
                Pagar requiere tener X% de equity:{' '}
                <code className="font-mono text-content">bet / (pot + 2·bet)</code>.
                Ej. <span className="font-medium text-content">vs 1/2 → 25%</span>,{' '}
                <span className="font-medium text-content">vs pot-size → 33%</span>,{' '}
                <span className="font-medium text-content">vs 2x → 40%</span>.
              </p>
            </li>
          </ul>

          <p>
            Range Soprano incluye un trainer de pot odds en{' '}
            <Link to="/ejercicios" className="font-medium text-accent-light hover:underline">
              Ejercicios → grupo Tablas → Pot Odds
            </Link>
            : cuatro tipos de pregunta (fold equity al apostar, equity al pagar, y
            las inversas — qué tamaño apostar / hasta qué bet puedes pagar) con
            multiple choice de 4 opciones, atajos{' '}
            <kbd className="rounded border border-border bg-bg px-1 py-0.5 font-mono text-[10px] text-content">
              1
            </kbd>
            –
            <kbd className="rounded border border-border bg-bg px-1 py-0.5 font-mono text-[10px] text-content">
              4
            </kbd>{' '}
            y feedback con la fórmula resuelta. No requiere tener rangos cargados.
          </p>
        </div>
      </section>

      <section aria-labelledby="randomizer-heading" className="flex flex-col gap-3">
        <h2
          id="randomizer-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Randomizador — mixed strategies en mesa
        </h2>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 text-sm text-content-muted">
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent"
            >
              <Dices className="h-5 w-5" strokeWidth={2.25} />
            </span>
            <p>
              Cuando juegas con frecuencias mixtas (ej. AKo va{' '}
              <span className="font-medium text-content">50% raise / 50% call</span>), la
              ejecución correcta requiere un dado: tiras un número del 1 al 100 y
              decides según ese valor. Range Soprano trae un{' '}
              <span className="font-medium text-content">randomizador integrado</span>{' '}
              en el{' '}
              <Link to="/viewer" className="font-medium text-accent-light hover:underline">
                Visualizador → Resumen
              </Link>
              {' '}para que tomes la decisión sin salir de la app mientras estudias.
            </p>
          </div>

          <ol className="flex flex-col gap-2">
            <li>
              <span className="font-medium text-content">1. Configura tus presets.</span>{' '}
              Cuatro botones editables (default{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
                60/40 · 50/50 · 25/75 · 10/90
              </code>
              ) que representan los splits más comunes de tus rangos. La etiqueta se
              autogenera al cambiar el valor (valor 25 → "25/75").
            </li>
            <li>
              <span className="font-medium text-content">2. Tira.</span> Botón{' '}
              <span className="font-medium text-content">Tirar</span> o tecla{' '}
              <kbd className="rounded border border-border bg-bg px-1 py-0.5 font-mono text-[10px] text-content">
                Espacio
              </kbd>{' '}
              te dan un número del 1 al 100. Los presets cuyo valor cubre el roll se
              iluminan en verde para que leas la decisión de un vistazo (el botón{' '}
              <kbd className="rounded border border-border bg-bg px-1 py-0.5 font-mono text-[10px] text-content">
                👁
              </kbd>{' '}
              alterna ese resaltado si solo quieres ver el número).
            </li>
            <li>
              <span className="font-medium text-content">3. Auto opcional.</span>{' '}
              Activa el modo automático con{' '}
              <kbd className="rounded border border-border bg-bg px-1 py-0.5 font-mono text-[10px] text-content">
                A
              </kbd>{' '}
              y el randomizador genera un nuevo número cada{' '}
              <span className="font-medium text-content">0.5 / 1 / 2 / 5 s</span> (config en
              el ⚙).
            </li>
            <li>
              <span className="font-medium text-content">4. Tres sets guardados.</span>{' '}
              Cambia entre{' '}
              <span className="font-medium text-content">Set 1 · Set 2 · Set 3</span>{' '}
              para tener varias configuraciones (ej. uno para SnG con frecuencias
              típicas de push/fold y otro para cash 6-max).
            </li>
          </ol>

          <p className="text-xs">
            La configuración se guarda automáticamente y viaja en el{' '}
            <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
              .json
            </code>{' '}
            cuando exportas tu perfil completo: al importarlo en otro dispositivo
            recuperas tus presets, sets y frecuencia tal como los dejaste.
          </p>
        </div>
      </section>

      <section aria-labelledby="chrono-heading" className="flex flex-col gap-3">
        <h2
          id="chrono-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Cronómetro de sesión — trackear tu tiempo de juego
        </h2>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 text-sm text-content-muted">
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent"
            >
              <Timer className="h-5 w-5" strokeWidth={2.25} />
            </span>
            <p>
              Profesionalizar el estudio y el juego de poker arranca por saber
              cuánto tiempo realmente pasas en mesa. Range Soprano incluye un{' '}
              <span className="font-medium text-content">
                cronómetro de sesión integrado
              </span>{' '}
              en el{' '}
              <Link to="/viewer" className="font-medium text-accent-light hover:underline">
                Visualizador → Resumen
              </Link>{' '}
              con horas, minutos, segundos y centisegundos. Empiezas con Play,
              marcas cada sesión con la bandera, y al final tienes la lista
              completa de cuánto duró cada una.
            </p>
          </div>

          <p>
            <span className="font-medium text-content">
              Pausa-aware: el descanso entre sesiones no cuenta.
            </span>{' '}
            Si juegas una hora, te tomas 15 minutos de descanso (y pausas el
            cronómetro), después juegas otra hora, la siguiente vuelta solo
            cuenta los 60 minutos de juego — el descanso queda excluido
            automáticamente. Esto te da la duración{' '}
            <span className="font-medium text-content">efectiva</span> de cada
            sesión, no el tiempo total transcurrido.
          </p>

          <ol className="flex flex-col gap-2">
            <li>
              <span className="font-medium text-content">1. Play.</span>{' '}
              Botón ▶ arranca el cronómetro al sentarte en la mesa.
            </li>
            <li>
              <span className="font-medium text-content">2. Bandera 🚩 al fin de cada sesión.</span>{' '}
              Guarda la duración como vuelta numerada y dispara un toast con
              el tiempo. La lista no se abre sola para no desplazar layout.
            </li>
            <li>
              <span className="font-medium text-content">3. Pausa durante el descanso.</span>{' '}
              Aprieta ⏸ cuando te levantas de la mesa. Al volver, ▶ retoma
              donde quedaste.
            </li>
            <li>
              <span className="font-medium text-content">4. Vueltas en panel desplegable.</span>{' '}
              El botón "N vueltas ↕" abre un panel absoluto con cada sesión
              (delta + total). No empuja contenido hacia abajo.
            </li>
            <li>
              <span className="font-medium text-content">5. Reset al final del día.</span>{' '}
              ↺ limpia todo y empiezas de cero la próxima jornada.
            </li>
          </ol>

          <p className="text-xs">
            El estado persiste en localStorage: si recargas la página o cierras
            el navegador con el cronómetro corriendo, al volver retoma con el
            offset correcto basado en{' '}
            <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
              Date.now()
            </code>
            . Hasta 50 vueltas guardadas por sesión.
          </p>
        </div>
      </section>

      <section aria-labelledby="floating-heading" className="flex flex-col gap-3">
        <h2
          id="floating-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Ventana flotante — tools siempre encima del cliente de poker
        </h2>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 text-sm text-content-muted">
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent"
            >
              <PictureInPicture2 className="h-5 w-5" strokeWidth={2.25} />
            </span>
            <p>
              Cuando juegas en{' '}
              <span className="font-medium text-content">
                PokerStars, GG, WPT Global, ACR, PartyPoker
              </span>{' '}
              o cualquier otra mesa real, hacer Alt+Tab para mirar la web rompe
              el flow. Range Soprano te permite{' '}
              <span className="font-medium text-content">
                sacar el cronómetro y el randomizador en una ventana flotante
              </span>{' '}
              del sistema operativo que queda{' '}
              <span className="font-medium text-content">siempre encima</span>{' '}
              del cliente de poker. Vía la API web nativa de{' '}
              <span className="font-medium text-content">
                Document Picture-in-Picture
              </span>{' '}
              — sin instalar nada.
            </p>
          </div>

          <ol className="flex flex-col gap-2">
            <li>
              <span className="font-medium text-content">1. Click en el icono ⊡.</span>{' '}
              Está arriba a la derecha del cluster de tools en{' '}
              <Link to="/viewer" className="font-medium text-accent-light hover:underline">
                Visualizador → Resumen
              </Link>
              .
            </li>
            <li>
              <span className="font-medium text-content">2. Ventana flotante 460×340.</span>{' '}
              Aparece con el cronómetro arriba y el randomizador abajo,
              redimensionable arrastrando los bordes. Llévala donde quieras
              en tu monitor.
            </li>
            <li>
              <span className="font-medium text-content">3. Estado sincronizado.</span>{' '}
              Tirar en la flotante también queda registrado en la pestaña;
              play/pausa/bandera del cronómetro idem. Es el mismo store —
              dos vistas del mismo estado.
            </li>
            <li>
              <span className="font-medium text-content">4. Volver a la página.</span>{' '}
              Cierra con la X del SO, click en "Volver a la página" dentro de
              la ventana, o click en el pill "En ventana flotante · Volver"
              del header — los cards vuelven a su sitio en la pestaña.
            </li>
          </ol>

          <div className="flex flex-col gap-1 rounded-md border border-border bg-bg p-3 text-xs">
            <p className="font-medium text-content">Soporte de navegador</p>
            <ul className="flex flex-col gap-0.5">
              <li>
                <span className="font-medium text-success">✓ Always-on-top real</span>{' '}
                en Chrome 116+, Edge, Brave y Opera (Document
                Picture-in-Picture API).
              </li>
              <li>
                <span className="font-medium text-content">~ Fallback</span> en
                Firefox y Safari: ventana normal del browser, redimensionable
                pero no siempre-encima. El tooltip del botón lo aclara.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="shortcuts-heading" className="flex flex-col gap-3">
        <h2
          id="shortcuts-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Atajos de teclado
        </h2>
        <ul className="grid gap-2 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2">
          {SHORTCUTS.map((s) => (
            <li key={s.keys} className="flex items-baseline gap-3 text-sm">
              <kbd className="shrink-0 rounded border border-border bg-bg px-2 py-0.5 font-mono text-[11px] text-content">
                {s.keys}
              </kbd>
              <span className="text-content-muted">{s.desc}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="organize-heading" className="flex flex-col gap-3">
        <h2
          id="organize-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Organizar rangos
        </h2>
        <ul className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
          <li className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-content-muted">
              <FolderOpen className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="text-content-muted">
              <span className="font-medium text-content">Crear una carpeta</span>
              {' — '}una carpeta nace al asignarle un grupo a un rango. Clic en{' '}
              <kbd className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] text-content">
                ···
              </kbd>{' '}
              junto al rango → <span className="font-medium text-content">Mover a grupo…</span> → escribe el
              nombre de la carpeta (ej.{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">Opening</code>) y Enter.
              Ojo: el campo <span className="font-medium text-content">Nombre</span> al crear un rango es el nombre del rango, no
              de la carpeta.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-content-muted">
              <FolderOpen className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="text-content-muted">
              <span className="font-medium text-content">Sub-carpetas</span>
              {' — '}usa{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">/</code>{' '}
              en el mismo campo de grupo. Ej.{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
                Preflop/Opening
              </code>{' '}
              crea o reutiliza la carpeta{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">Preflop</code> y dentro la
              sub-carpeta{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">Opening</code>.{' '}
              También puedes mover una carpeta ya existente dentro de otra desde el panel
              de doble click (ver abajo).
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-content-muted">
              <FolderInput className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="text-content-muted">
              <span className="font-medium text-content">Mover un rango</span>
              {' — '}mismo flujo: clic en{' '}
              <kbd className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] text-content">
                ···
              </kbd>{' '}
              → <span className="font-medium text-content">Mover a grupo…</span> → escribe otro nombre (con autocompletado) o
              deja vacío para sacarlo de toda carpeta.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-content-muted">
              <Pencil className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="text-content-muted">
              <span className="font-medium text-content">Renombrar o mover carpeta</span>
              {' — '}
              <span className="font-medium text-content">doble click</span> sobre el nombre
              de la carpeta en la barra lateral. Se abre un panel con dos campos:{' '}
              <span className="font-medium text-content">Carpeta padre</span> (elige del
              dropdown para moverla dentro de otra, o{' '}
              <code className="rounded bg-bg px-1 py-0.5 font-mono text-[11px] text-content">
                — Sin padre (raíz) —
              </code>{' '}
              para sacarla afuera) y{' '}
              <span className="font-medium text-content">Nombre</span>. Una línea{' '}
              <span className="font-mono text-content">Resultado:</span> en vivo te muestra
              el path final antes de guardar.
            </div>
          </li>
        </ul>
      </section>

      <section aria-labelledby="portability-heading" className="flex flex-col gap-3">
        <h2
          id="portability-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Guardar y portabilidad
        </h2>
        <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
          <p className="text-sm text-content-muted">
            Tus rangos se guardan automáticamente en{' '}
            <span className="font-mono text-content">localStorage</span> (cap 3.8 MB, suficiente
            para ~100 rangos completos).
            Si quieres moverlos a otro dispositivo, exporta un archivo JSON y vuelve a
            importarlo desde aquí.
          </p>

          <ol className="flex flex-col gap-3 text-sm">
            <Step
              icon={Save}
              title="Autoguardado"
              body="Cada cambio en el Editor persiste solo. No hace falta cuenta ni login."
            />
            <Step
              icon={Download}
              title="Exportar perfil completo"
              body={
                <>
                  Descarga un .json con todos tus rangos para hacer backup o moverlos
                  de dispositivo:
                  <ol className="mt-1 list-decimal pl-5 text-content-muted">
                    <li>
                      Ve al <Link to="/editor" className="font-medium text-accent-light hover:underline">Editor</Link>.
                    </li>
                    <li>
                      Abre el menú <span className="font-medium text-content">Export</span> en la barra superior.
                    </li>
                    <li>
                      Elige <span className="font-medium text-content">Download all ranges JSON</span> y guarda el
                      archivo donde quieras (Dropbox, Google Drive, pendrive).
                    </li>
                  </ol>
                </>
              }
            />
            <Step
              icon={ArrowRight}
              title="Importar perfil completo"
              body={
                <>
                  Sube el mismo .json en cualquier dispositivo y recuperas todos tus
                  rangos:
                  <ol className="mt-1 list-decimal pl-5 text-content-muted">
                    <li>
                      Toca el botón{' '}
                      <span className="font-medium text-content">
                        Importar perfil completo
                      </span>{' '}
                      aquí abajo.
                    </li>
                    <li>Elige el archivo .json que exportaste antes.</li>
                    <li>
                      Los rangos se suman a los actuales (no se pisa nada). Cap 3.8 MB
                      por archivo (~100 rangos).
                    </li>
                  </ol>
                </>
              }
            />
          </ol>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <ImportProfileButton />
            <Link
              to="/editor"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-content-muted hover:bg-surface-hover hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light"
            >
              Ir al Editor para exportar
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.25} />
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="faq-heading" className="flex flex-col gap-3">
        <h2
          id="faq-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Preguntas frecuentes
        </h2>
        {/* Grouped for readability: nineteen bordered cards in one flat column
            read as a wall. One container per theme with hairline dividers turns
            it into four short lists. The FAQS array stays flat so the FAQPage
            JSON-LD above still emits every question. */}
        <div className="flex flex-col gap-5">
          {FAQ_GROUPS.map((group) => {
            const items = FAQS.filter((f) => f.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="flex flex-col gap-2">
                <h3 className="text-xs font-medium text-content-muted">
                  {group}
                  <span className="ml-2 text-content-disabled">{items.length}</span>
                </h3>
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
                  {items.map((f) => (
                    <li key={f.q}>
                      <details className="group">
                        <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-2.5 text-sm text-content transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-light group-open:font-medium">
                          <span aria-hidden className="mt-0.5 shrink-0 text-accent-light">
                            <HelpCircle className="h-4 w-4" strokeWidth={2.25} />
                          </span>
                          <span className="flex-1">{f.q}</span>
                          <span
                            aria-hidden
                            className="mt-0.5 shrink-0 text-content-muted transition-transform group-open:rotate-180"
                          >
                            <ChevronDown className="h-4 w-4" strokeWidth={2.25} />
                          </span>
                        </summary>
                        <div className="px-4 pb-4 pl-11 text-sm text-content-muted">
                          {f.a}
                        </div>
                      </details>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="donate-heading" className="flex flex-col gap-3">
        <h2
          id="donate-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.18em] text-content-muted"
        >
          Apoya el proyecto
        </h2>
        <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent"
            >
              <Bitcoin className="h-5 w-5" strokeWidth={2.25} />
            </span>
            <p className="text-sm text-content-muted">
              Range Soprano es gratis. Si te resulta útil puedes dejar una propina en
              BTC — cualquier monto suma.
            </p>
          </div>

          <div className="flex flex-col items-stretch gap-5 sm:flex-row sm:items-start">
            <div className="flex flex-col items-center gap-2 self-center sm:self-start">
              <div
                className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-border"
                aria-label="Código QR de la dirección Bitcoin"
              >
                <QRCodeSVG
                  value={`bitcoin:${BTC_ADDRESS}`}
                  size={140}
                  level="M"
                  bgColor="#ffffff"
                  fgColor="#000000"
                  marginSize={0}
                />
              </div>
              <p className="text-[11px] text-content-muted">
                Escanea con tu billetera
              </p>
            </div>

            <div className="flex flex-1 flex-col gap-2 sm:min-w-0">
              <code
                className="select-all break-all rounded-md border border-border bg-bg px-3 py-2 font-mono text-xs text-content"
                aria-label="Dirección Bitcoin"
              >
                {BTC_ADDRESS}
              </code>
              <button
                type="button"
                onClick={onCopyBtc}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-content hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light sm:self-start"
                aria-label="Copiar dirección Bitcoin"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={2.25} />
                    Copiar
                  </>
                )}
              </button>

              {(() => {
                const pct = Math.min(
                  100,
                  Math.round((DONATION_RECEIVED_USD / DONATION_GOAL_USD) * 100),
                );
                return (
                  <div className="mt-1 flex flex-col gap-2 rounded-md border border-border bg-bg/40 p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-content-muted">
                        Meta {DONATION_YEAR}
                      </span>
                      <span className="font-mono text-sm tabular-nums text-content">
                        ${DONATION_RECEIVED_USD.toFixed(2)}{' '}
                        <span className="text-content-muted">/ ${DONATION_GOAL_USD}</span>{' '}
                        <span className="text-accent-light">({pct}%)</span>
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`Donaciones recibidas: ${pct}% de $${DONATION_GOAL_USD}`}
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 overflow-hidden rounded-full bg-surface"
                    >
                      <div
                        className="h-full bg-accent transition-[width] duration-500 ease-out"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] leading-relaxed text-content-muted">
                      Range Soprano corre sobre dominio + servicios (~$15/año) y se
                      desarrolla con asistencia de Claude (suscripción mensual
                      recurrente). Toda contribución ayuda a bancar las próximas
                      mejoras y que siga gratis.{' '}
                      <span className="font-mono text-content">
                        {DONATION_RECEIVED_BTC.toFixed(8)} BTC
                      </span>{' '}
                      recibidos —{' '}
                      <a
                        href={`https://blockchain.com/explorer/addresses/btc/${BTC_ADDRESS}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent-light underline-offset-2 hover:underline"
                      >
                        verificar
                      </a>
                      .
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function ModuleCardView({ card }: { card: ModuleCard }) {
  const Icon = card.icon;
  return (
    <Link
      to={card.to}
      className="group flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 transition-colors hover:border-accent/40 hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light"
    >
      <div className="flex items-center justify-between">
        <span
          aria-hidden
          className="grid h-10 w-10 place-items-center rounded-lg bg-accent/15 text-accent"
        >
          <Icon className="h-5 w-5" strokeWidth={2.25} />
        </span>
        <code className="font-mono text-[11px] text-content-muted">
          {card.command}
        </code>
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-content">{card.label}</h3>
        <p className="text-sm text-content-muted">{card.description}</p>
      </div>
      <span className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-accent-light opacity-0 transition-opacity group-hover:opacity-100">
        Abrir
        <ArrowRight className="h-3 w-3" strokeWidth={2.5} />
      </span>
    </Link>
  );
}

/**
 * Same visual language as ModuleCardView, but it is a <button>: these open a
 * window or a file picker instead of navigating, so the route chip is replaced
 * by a "herramienta" tag and the hover affordance names the actual action.
 */
function ToolCardView({
  icon: Icon,
  label,
  description,
  cta,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  description: string;
  cta: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 text-left transition-colors hover:border-accent/40 hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light"
    >
      <div className="flex items-center justify-between">
        <span
          aria-hidden
          className="grid h-10 w-10 place-items-center rounded-lg bg-accent/15 text-accent"
        >
          <Icon className="h-5 w-5" strokeWidth={2.25} />
        </span>
        <code className="font-mono text-[11px] text-content-muted">herramienta</code>
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-content">{label}</h3>
        <p className="text-sm text-content-muted">{description}</p>
      </div>
      <span className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-accent-light opacity-0 transition-opacity group-hover:opacity-100">
        {cta}
        <ArrowRight className="h-3 w-3" strokeWidth={2.5} />
      </span>
    </button>
  );
}

function Step({
  icon: Icon,
  title,
  body,
}: {
  icon: LucideIcon;
  title: string;
  body: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden
        className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md bg-accent/10 text-accent-light"
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={2.25} />
      </span>
      <div className="flex flex-col gap-0.5">
        <span className="font-medium text-content">{title}</span>
        <span className="text-content-muted">{body}</span>
      </div>
    </li>
  );
}
