// 0.54 MARK · entrenamiento. Ruta privada que se descarga solo al abrirla: three.js, la figura 3D y el catálogo no
// pesan en el arranque de STARK OS. Tus datos (rutina, series, sesiones y peso) vienen de la API privada.
import { useEffect, useRef, useState } from 'react';
import { Link, useRouter } from '../lib/router';
import { ApiError } from '../lib/api';
import { markApi } from '../lib/mark';
import '../mark/mark.css';
import urlCatalogo from '../mark/datos/mark-catalogo.json?url';
import urlMalla from '../mark/datos/mark-malla.json?url';
import urlAnim from '../mark/datos/mark-anim.json?url';
import urlInstr from '../mark/datos/mark-instr.json?url';

const traer = (url: string) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error('datos');
    return r.json();
  });

export function Mark() {
  const raiz = useRef<HTMLDivElement>(null);
  const { go } = useRouter();
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  useEffect(() => {
    let limpiar: (() => void) | null = null;
    let vivo = true;
    let instr: Promise<string[][]> | null = null;
    Promise.all([markApi.estado(), import('three'), import('../mark/motor'), traer(urlCatalogo), traer(urlMalla), traer(urlAnim)])
      .then(([est, THREE, motor, catalogo, malla, anim]) => {
        if (!vivo || !raiz.current) return;
        setEstado('ok');
        limpiar = motor.montar(raiz.current, {
          THREE,
          D: malla,
          ANIM: anim,
          CAT: catalogo.cat,
          ES: catalogo.es,
          estado: est,
          api: markApi,
          instr: () => instr ?? (instr = traer(urlInstr).catch((e) => ((instr = null), Promise.reject(e)))),
          irA: (ruta: string) => go(ruta),
        });
      })
      .catch((e) => vivo && setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
    return () => {
      vivo = false;
      limpiar?.();
    };
  }, [go]);

  return (
    <>
      <header className="pt-6">
        <Link to="/" className="text-[14px] text-accent">
          ← Hoy
        </Link>
      </header>
      {estado === 'cargando' && <p className="mt-4 text-[15px] text-muted">Preparando MARK…</p>}
      {estado === 'sin_sesion' && (
        <p className="mt-4 text-[15px] text-muted">
          Tu entrenamiento es privado.{' '}
          <Link to="/perfil" className="text-accent underline-offset-2 hover:underline">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {estado === 'error' && <p className="mt-4 text-[15px] text-muted">No se pudo abrir MARK. Revisa tu conexión e inténtalo de nuevo.</p>}
      <div ref={raiz} className="mk mt-2" aria-label="MARK · entrenamiento" />
    </>
  );
}
