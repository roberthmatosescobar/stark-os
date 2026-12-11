import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { useEnLinea } from './lib/offline';
import { useRouter } from './lib/router';
import { Inicio } from './pages/Inicio';
import { NoEncontrado } from './pages/Modules';
import { Caene } from './pages/Caene';
import { Compartir } from './pages/Compartir';
import { Guardados } from './pages/Guardados';
import { Jarvis } from './pages/Jarvis';
import { Academia, Explorar } from './pages/Academia';
import { Catalogo } from './pages/Catalogo';
import { Biblioteca } from './pages/Biblioteca';
import { Radar } from './pages/Radar';
import { Buscar } from './pages/Buscar';
import { Seguimientos } from './pages/Seguimientos';
import { Perfil } from './pages/Perfil';
import { Privado } from './pages/Privado';
import { Diagnostico } from './pages/Diagnostico';
import { Casos } from './pages/Casos';
import { Ideas } from './pages/Ideas';
import { Arc } from './pages/Arc';
import { Aula, Executive } from './pages/Executive';

const routes: Record<string, () => React.JSX.Element> = {
  '/': Inicio,
  '/radar': Radar,
  '/buscar': Buscar,
  '/seguimientos': Seguimientos,
  '/jarvis': Jarvis,
  '/arc': Arc,
  '/caene': Caene,
  '/compartir': Compartir,
  '/guardados': Guardados,
  '/explorar': Explorar,
  '/explorar/academia': Academia,
  '/explorar/executive': Executive,
  '/explorar/executive/aula': Aula,
  '/explorar/catalogo': Catalogo,
  '/explorar/biblioteca': Biblioteca,
  '/explorar/casos': Casos,
  '/explorar/ideas': Ideas,
  '/perfil': Perfil,
  '/privado': Privado,
  '/diagnostico': Diagnostico,
};

export function App() {
  const { path, ubicacion } = useRouter();
  const Page = routes[path.replace(/\/+$/, '') || '/'] ?? NoEncontrado;
  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-bg">
        Saltar al contenido
      </a>
      <Header />
      <AvisoSinConexion />
      <main id="contenido" className="mx-auto max-w-xl px-4 pb-[calc(var(--nav-height)+var(--safe-bottom)+40px)]">
        <Page key={ubicacion} />
      </main>
      <BottomNav />
    </>
  );
}

function AvisoSinConexion() {
  const enLinea = useEnLinea();
  if (enLinea) return null;
  return (
    <p role="status" className="mx-auto mt-2 max-w-xl rounded-xl border border-white/10 bg-surface px-4 py-2 text-center text-[14px] text-muted">
      Sin conexión: ves lo último que se guardó en tu iPhone.
    </p>
  );
}
