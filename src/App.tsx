import { lazy, Suspense, useEffect } from 'react';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { BotonCaptura } from './components/BotonCaptura';
import { VisorArchivos } from './components/VisorArchivos';
import { useEnLinea } from './lib/offline';
import { useRouter } from './lib/router';
import { Hoy } from './pages/Hoy';
import { NoEncontrado } from './pages/Modules';

// Hoy se carga de entrada; el resto de páginas, al visitarlas (y el service worker las guarda para usarlas sin conexión).
const Inteligencia = lazy(() => import('./pages/Inteligencia').then((m) => ({ default: m.Inteligencia })));
const Ingles = lazy(() => import('./pages/Ingles').then((m) => ({ default: m.Ingles })));
const LabIngles = lazy(() => import('./pages/LabIngles').then((m) => ({ default: m.LabIngles })));
const Caene = lazy(() => import('./pages/Caene').then((m) => ({ default: m.Caene })));
const Compartir = lazy(() => import('./pages/Compartir').then((m) => ({ default: m.Compartir })));
const Guardados = lazy(() => import('./pages/Guardados').then((m) => ({ default: m.Guardados })));
const Jarvis = lazy(() => import('./pages/Jarvis').then((m) => ({ default: m.Jarvis })));
const Aprender = lazy(() => import('./pages/Aprender').then((m) => ({ default: m.Aprender })));
const Personal = lazy(() => import('./pages/Personal').then((m) => ({ default: m.Personal })));
const Escalera = lazy(() => import('./pages/Escalera').then((m) => ({ default: m.Escalera })));
const Mapa = lazy(() => import('./pages/Mapa').then((m) => ({ default: m.Mapa })));
const Simulador = lazy(() => import('./pages/Simulador').then((m) => ({ default: m.Simulador })));
const CaeneIa = lazy(() => import('./pages/CaeneIa').then((m) => ({ default: m.CaeneIa })));
const Consejo = lazy(() => import('./pages/Consejo').then((m) => ({ default: m.Consejo })));
const RadarPreguntas = lazy(() => import('./pages/RadarPreguntas').then((m) => ({ default: m.RadarPreguntas })));
const Laboratorio = lazy(() => import('./pages/Laboratorio').then((m) => ({ default: m.Laboratorio })));
const Capturar = lazy(() => import('./pages/Capturar').then((m) => ({ default: m.Capturar })));
const Cierre = lazy(() => import('./pages/Cierre').then((m) => ({ default: m.Cierre })));
const Bitacora = lazy(() => import('./pages/Bitacora').then((m) => ({ default: m.Bitacora })));
const Mark = lazy(() => import('./pages/Mark').then((m) => ({ default: m.Mark })));
const AjustesRitmo = lazy(() => import('./pages/AjustesRitmo').then((m) => ({ default: m.AjustesRitmo })));
const Catalogo = lazy(() => import('./pages/Catalogo').then((m) => ({ default: m.Catalogo })));
const Chronos = lazy(() => import('./pages/Chronos').then((m) => ({ default: m.Chronos })));
const Biblioteca = lazy(() => import('./pages/Biblioteca').then((m) => ({ default: m.Biblioteca })));
const Radar = lazy(() => import('./pages/Radar').then((m) => ({ default: m.Radar })));
const Buscar = lazy(() => import('./pages/Buscar').then((m) => ({ default: m.Buscar })));
const Seguimientos = lazy(() => import('./pages/Seguimientos').then((m) => ({ default: m.Seguimientos })));
const Perfil = lazy(() => import('./pages/Perfil').then((m) => ({ default: m.Perfil })));
const Privado = lazy(() => import('./pages/Privado').then((m) => ({ default: m.Privado })));
const Diagnostico = lazy(() => import('./pages/Diagnostico').then((m) => ({ default: m.Diagnostico })));
const Casos = lazy(() => import('./pages/Casos').then((m) => ({ default: m.Casos })));
const Ideas = lazy(() => import('./pages/Ideas').then((m) => ({ default: m.Ideas })));
const Expo = lazy(() => import('./pages/Expo').then((m) => ({ default: m.Expo })));
const IndicePublico = lazy(() => import('./pages/IndicePublico').then((m) => ({ default: m.IndicePublico })));
const ExpoCarrusel = lazy(() => import('./pages/ExpoCarrusel').then((m) => ({ default: m.ExpoCarrusel })));
const Arc = lazy(() => import('./pages/Arc').then((m) => ({ default: m.Arc })));
const Aula = lazy(() => import('./pages/Executive').then((m) => ({ default: m.Aula })));
const Executive = lazy(() => import('./pages/Executive').then((m) => ({ default: m.Executive })));
const AcademiaIA = lazy(() => import('./pages/Executive').then((m) => ({ default: m.AcademiaIA })));
const LabIA = lazy(() => import('./pages/LabIA').then((m) => ({ default: m.LabIA })));
const Argos = lazy(() => import('./pages/Argos').then((m) => ({ default: m.Argos })));
const Reactor = lazy(() => import('./pages/Reactor').then((m) => ({ default: m.Reactor })));
const Repaso = lazy(() => import('./pages/Repaso').then((m) => ({ default: m.Repaso })));
const Revision = lazy(() => import('./pages/Revision').then((m) => ({ default: m.Revision })));
const LabVoz = lazy(() => import('./pages/LabVoz').then((m) => ({ default: m.LabVoz })));

/** 0.52: la ruta antigua de 12 semanas se retiró (su avance sigue guardado). Su dirección lleva a Aprender. */
function RutaRetirada() {
  const { go } = useRouter();
  useEffect(() => go('/aprender', { reemplazar: true }), [go]);
  return null;
}

const routes: Record<string, React.ComponentType> = {
  '/': Hoy,
  '/inteligencia': Inteligencia,
  '/radar': Radar,
  '/buscar': Buscar,
  '/seguimientos': Seguimientos,
  '/jarvis': Jarvis,
  '/arc': Arc,
  '/reactor': Reactor,
  '/caene': Caene,
  '/caene/ia': CaeneIa,
  '/argos': Argos,
  '/revision': Revision,
  '/compartir': Compartir,
  '/guardados': Guardados,
  '/aprender': Aprender,
  '/aprender/consejo': Consejo,
  '/mostrar': Expo,
  '/explorar': Personal,
  '/explorar/ritmo': AjustesRitmo,
  '/explorar/mark': Mark,
  '/explorar/bitacora': Bitacora,
  '/capturar': Capturar,
  '/mostrar/laboratorio': Laboratorio,
  '/mostrar/radar': RadarPreguntas,
  '/mostrar/simulador': Simulador,
  '/mostrar/mapa': Mapa,
  '/mostrar/escalera': Escalera,
  '/cierre': Cierre,
  '/explorar/academia': RutaRetirada,
  '/explorar/repaso': Repaso,
  '/explorar/executive': Executive,
  '/explorar/executive/aula': Aula,
  '/explorar/executive/laboratorio': LabVoz,
  '/explorar/ia': AcademiaIA,
  '/explorar/ingles': Ingles,
  '/explorar/ingles/laboratorio': LabIngles,
  '/explorar/ia/aula': Aula,
  '/explorar/ia/laboratorio': LabIA,
  '/explorar/catalogo': Catalogo,
  '/explorar/biblioteca': Biblioteca,
  '/explorar/chronos': Chronos,
  '/explorar/casos': Casos,
  '/explorar/ideas': Ideas,
  '/explorar/expo': Expo,
  '/explorar/expo/carrusel': ExpoCarrusel,
  '/perfil': Perfil,
  '/privado': Privado,
  '/diagnostico': Diagnostico,
};

export function App() {
  const { path, ubicacion } = useRouter();
  const Page = routes[path.replace(/\/+$/, '') || '/'] ?? NoEncontrado;
  // La encuesta del Índice es pública (solo con el enlace): se muestra sola, sin la navegación de STARK OS.
  if (path.replace(/\/+$/, '') === '/indice')
    return (
      <Suspense fallback={<p role="status" className="mt-8 text-center text-cuerpo text-muted">Cargando…</p>}>
        <IndicePublico />
      </Suspense>
    );
  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-bg">
        Saltar al contenido
      </a>
      <Header />
      <AvisoSinConexion />
      <main id="contenido" className="mx-auto max-w-xl px-4 pb-[calc(var(--nav-height)+var(--safe-bottom)+88px)]">
        <Suspense fallback={<p role="status" className="mt-8 text-center text-cuerpo text-muted">Cargando…</p>}>
          <Page key={ubicacion} />
        </Suspense>
      </main>
      <BotonCaptura />
      <BottomNav />
      <VisorArchivos />
    </>
  );
}

function AvisoSinConexion() {
  const enLinea = useEnLinea();
  if (enLinea) return null;
  return (
    <p role="status" className="mx-auto mt-2 max-w-xl rounded-xl border border-white/10 bg-surface px-4 py-2 text-center text-cuerpo text-muted">
      Sin conexión: ves lo último que se guardó en tu iPhone.
    </p>
  );
}
