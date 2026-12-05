import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { useRouter } from './lib/router';
import { Inicio } from './pages/Inicio';
import { NoEncontrado } from './pages/Modules';
import { Caene } from './pages/Caene';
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

const routes: Record<string, () => React.JSX.Element> = {
  '/': Inicio,
  '/radar': Radar,
  '/buscar': Buscar,
  '/seguimientos': Seguimientos,
  '/jarvis': Jarvis,
  '/caene': Caene,
  '/explorar': Explorar,
  '/explorar/academia': Academia,
  '/explorar/catalogo': Catalogo,
  '/explorar/biblioteca': Biblioteca,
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
      <main id="contenido" className="mx-auto max-w-xl px-4 pb-[calc(var(--nav-height)+var(--safe-bottom)+40px)]">
        <Page key={ubicacion} />
      </main>
      <BottomNav />
    </>
  );
}
