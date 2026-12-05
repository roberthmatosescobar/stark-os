// Biblioteca semanal (pública): se pide una vez y se comparte entre Biblioteca y Academia.
import { useEffect, useState } from 'react';
import { api, ApiError } from './api';

export interface Libro {
  id: string;
  titulo: string;
  tituloEs?: string;
  autor: string;
  anio: number;
  idioma?: string;
  temas: string[];
  resumen: string;
  importancia: string;
  notaEspecial?: string;
  portada: string | null;
  url: string;
}
export interface Novedad {
  id: string;
  titulo: string;
  autor: string;
  publicado: string;
  editorial: string | null;
  resumen: string;
  idioma: string;
  portada: string | null;
  url: string;
}
export interface Curso {
  id: string;
  titulo: string;
  proveedor: string;
  url: string;
  idioma: string;
  temas: string[];
  nivel: string;
  resumen: string;
  utilidad: string;
  nota?: string;
  verificado: string;
}
export interface Medio {
  id: string;
  nombre: string;
  autor?: string;
  region: 'PE' | 'LATAM' | 'INT';
  imagen: string | null;
  url: string;
  ultimo: { titulo: string | null; fecha: string; url: string; miniatura?: string | null } | null;
}
export interface Biblioteca {
  semana: string;
  generado: string;
  tema: string;
  libros: Libro[];
  especial: Libro | null;
  novedades: Novedad[];
  cursos: Curso[];
  podcasts: Record<'PE' | 'LATAM' | 'INT', Medio[]>;
  canales: Record<'PE' | 'LATAM' | 'INT', Medio[]>;
}

let cache: Promise<Biblioteca | null> | null = null;

export function useBiblioteca() {
  const [datos, setDatos] = useState<Biblioteca | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'vacia' | 'error'>('cargando');
  const [error, setError] = useState('');
  useEffect(() => {
    let vivo = true;
    cache ??= api.get<{ biblioteca: Biblioteca | null }>('/api/public/biblioteca').then((r) => r.biblioteca);
    cache
      .then((b) => {
        if (!vivo) return;
        setDatos(b);
        setEstado(b ? 'ok' : 'vacia');
      })
      .catch((e: unknown) => {
        cache = null;
        if (!vivo) return;
        setError(e instanceof ApiError ? e.message : 'No se pudo cargar la biblioteca.');
        setEstado('error');
      });
    return () => {
      vivo = false;
    };
  }, []);
  return { datos, estado, error };
}

export const REGIONES_BIB = [
  { id: 'PE', nombre: 'Perú' },
  { id: 'LATAM', nombre: 'Latinoamérica' },
  { id: 'INT', nombre: 'Resto del mundo' },
] as const;

export const NOMBRE_TEMA: Record<string, string> = {
  diagnostico: 'Diagnóstico',
  fundamentos: 'Fundamentos',
  genai: 'IA generativa',
  herramientas: 'Herramientas',
  gobernanza: 'Gobernanza',
  programacion: 'Programación',
  agentes: 'Agentes',
  rag: 'RAG',
  gestion: 'Gestión',
  estrategia: 'Estrategia',
  finanzas: 'Finanzas',
  investigacion: 'Investigación',
  liderazgo: 'Liderazgo',
};

export const fechaCorta = (iso: string) => new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'America/Lima' }).format(new Date(iso));
