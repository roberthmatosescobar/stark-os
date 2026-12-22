// Escáner de ISBN (0.31): lee el código de barras del libro con la cámara del teléfono.
// Usa el lector nativo del navegador (BarcodeDetector) cuando existe; si no (Safari en iPhone), carga ZXing solo en ese momento.
// La imagen nunca sale del teléfono: se procesa en el navegador y solo se usa el número leído.
import { useEffect, useRef, useState } from 'react';

/** Un ISBN-13 de libro empieza con 978 o 979 y su dígito de control es correcto. */
export function esIsbnLibro(codigo: string): boolean {
  const d = codigo.replace(/\D/g, '');
  if (!/^97[89]\d{10}$/.test(d)) return false;
  const suma = d
    .slice(0, 12)
    .split('')
    .reduce((a, x, i) => a + Number(x) * (i % 2 ? 3 : 1), 0);
  return (10 - (suma % 10)) % 10 === Number(d[12]);
}

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

export function EscanerIsbn({ alLeer, alCerrar }: { alLeer: (isbn: string) => void; alCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [estado, setEstado] = useState<'iniciando' | 'leyendo' | 'error'>('iniciando');
  const [mensaje, setMensaje] = useState('');

  useEffect(() => {
    let vivo = true;
    let stream: MediaStream | null = null;
    let parar: (() => void) | null = null;
    const listo = (codigo: string) => {
      if (!vivo || !esIsbnLibro(codigo)) return false;
      vivo = false;
      alLeer(codigo.replace(/\D/g, ''));
      return true;
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara.');
        const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        if (BD) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
          if (!video.current) return;
          video.current.srcObject = stream;
          await video.current.play();
          setEstado('leyendo');
          const detector = new BD({ formats: ['ean_13'] });
          const ciclo = async () => {
            if (!vivo || !video.current) return;
            try {
              const r = await detector.detect(video.current);
              if (r.some((x) => listo(x.rawValue))) return;
            } catch {
              /* cuadro sin código */
            }
            setTimeout(ciclo, 250);
          };
          void ciclo();
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          const lector = new BrowserMultiFormatReader();
          if (!video.current) return;
          setEstado('leyendo');
          const control = await lector.decodeFromConstraints({ video: { facingMode: 'environment' }, audio: false }, video.current, (r) => {
            if (r && listo(r.getText())) control.stop();
          });
          parar = () => control.stop();
          if (!vivo) control.stop();
        }
      } catch (e) {
        if (!vivo) return;
        setEstado('error');
        setMensaje(
          e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'No hay permiso para usar la cámara. Actívalo en los ajustes del navegador o escribe el ISBN a mano.'
            : e instanceof Error
              ? e.message
              : 'No pude abrir la cámara.',
        );
      }
    })();
    return () => {
      vivo = false;
      parar?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [alLeer]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Escanear el código de barras" className="fixed inset-0 z-50 flex flex-col bg-black/95 p-4">
      <p className="text-center text-[15px] text-white">Apunta al código de barras de la contratapa (el que empieza con 978 o 979).</p>
      <div className="relative mx-auto mt-4 aspect-[3/4] w-full max-w-sm overflow-hidden rounded-2xl bg-black">
        <video ref={video} muted playsInline className="h-full w-full object-cover" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-accent" />
      </div>
      <p role="status" className="mt-3 text-center text-[14px] text-white/80">
        {estado === 'iniciando' ? 'Abriendo la cámara…' : estado === 'leyendo' ? 'Buscando el código…' : mensaje}
      </p>
      <button type="button" onClick={alCerrar} className="mx-auto mt-4 min-h-11 rounded-full border border-white/30 px-6 text-[15px] text-white">
        Cancelar
      </button>
    </div>
  );
}
