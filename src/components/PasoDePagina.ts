// Chronos 0.33 · Paso de página como el del Kindle en el iPhone (page curl).
// La esquina de la hoja se levanta y se dobla en diagonal: el doblez es la mediatriz entre la esquina y el punto
// adonde la llevas. Por detrás de la hoja se transparenta el texto invertido, la solapa tiene brillo y sombra, y
// la hoja proyecta sombra sobre la página de abajo. Se dibuja con DOM y SVG (sin React) para ir a 60 cuadros.
// 0.33.3: como el Kindle, si tocas a media altura la hoja se enrolla en vertical (doblez recto, de arriba abajo);
// solo desde las esquinas se dobla en diagonal. El dorso es del mismo papel (sin brillo blanco), con el texto en espejo.
type P = { x: number; y: number };
/** Dónde tomaste la hoja: esquina de arriba, esquina de abajo o a media altura (enrollado vertical). */
export type Zona = 'arriba' | 'abajo' | 'centro';
/** Zona según la altura del toque (como el Kindle: el cuarto de arriba y el de abajo son esquinas). */
export const zonaDe = (y: number, alto: number): Zona => (y < alto * 0.25 ? 'arriba' : y > alto * 0.75 ? 'abajo' : 'centro');
/** En el enrollado vertical la solapa se ve más angosta (la hoja forma un rollo, no se pliega plana). */
const ROLLO = 0.62;

/** Recorta un polígono con el semiplano (X − M)·n ≥ 0 (lado = 1) o ≤ 0 (lado = −1). Sutherland–Hodgman. */
export function recortar(poli: P[], m: P, n: P, lado: 1 | -1): P[] {
  const f = (p: P) => lado * ((p.x - m.x) * n.x + (p.y - m.y) * n.y);
  const out: P[] = [];
  for (let i = 0; i < poli.length; i++) {
    const a = poli[i],
      b = poli[(i + 1) % poli.length];
    const fa = f(a),
      fb = f(b);
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) {
      const t = fa / (fa - fb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

/** Geometría del doblez para un avance p (0 = hoja plana, 1 = hoja ya pasada). */
export function geometria(W: number, H: number, p: number, zona: Zona, yDedo?: number) {
  const centro = zona === 'centro';
  const arriba = zona === 'arriba';
  const cy = arriba ? 0 : H;
  const c = { x: W, y: centro ? 0 : cy };
  const s = arriba ? 1 : -1;
  // La esquina viaja de la derecha a la izquierda (fuera de la pantalla) levantándose un poco, como en el Kindle.
  // A media altura el borde entero viaja recto: el doblez queda vertical.
  const k = centro ? ROLLO : 1;
  const x = W - 2.05 * W * p;
  const y = centro
    ? 0
    : yDedo !== undefined
      ? Math.min(H, Math.max(0, yDedo)) * 0.65 + (cy + s * H * 0.22 * Math.sin(Math.PI * p)) * 0.35
      : cy + s * H * 0.18 * Math.sin(Math.PI * Math.min(1, p * 1.1));
  const pt = { x, y };
  const n = { x: c.x - pt.x, y: c.y - pt.y };
  const largo = Math.hypot(n.x, n.y);
  const rect: P[] = [
    { x: 0, y: 0 },
    { x: W, y: 0 },
    { x: W, y: H },
    { x: 0, y: H },
  ];
  if (largo < 0.5) return { plana: true as const, rect };
  const u = { x: n.x / largo, y: n.y / largo };
  const m = { x: (c.x + pt.x) / 2, y: (c.y + pt.y) / 2 };
  const frente = recortar(rect, m, n, -1); // lo que sigue plano
  const levantada = recortar(rect, m, n, 1); // la parte que se levanta (deja ver la página de abajo)
  const mu = m.x * u.x + m.y * u.y;
  // Reflexión respecto del doblez (con el rollo, además, angostada): X' = X − (1+k)((X − M)·u)u  →  matrix(a, b, c, d, e, f).
  const f = 1 + k;
  const matriz = [1 - f * u.x * u.x, -f * u.x * u.y, -f * u.x * u.y, 1 - f * u.y * u.y, f * mu * u.x, f * mu * u.y] as const;
  const reflejar = (q: P) => {
    const d = f * ((q.x - m.x) * u.x + (q.y - m.y) * u.y);
    return { x: q.x - d * u.x, y: q.y - d * u.y };
  };
  const solapa = levantada.map(reflejar); // dónde se ve la solapa en pantalla
  const ancho = Math.max(1, ...levantada.map((q) => (q.x - m.x) * u.x + (q.y - m.y) * u.y)) * k;
  return { plana: false as const, rect, m, u, frente, levantada, solapa, matriz, ancho, rollo: centro };
}

const poligono = (ps: P[]) => (ps.length ? `polygon(${ps.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(',')})` : 'polygon(0 0,0 0,0 0)');
const puntos = (ps: P[]) => ps.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
const SVG = 'http://www.w3.org/2000/svg';

export type Curl = {
  mover: (p: number, yDedo?: number) => void;
  animar: (desde: number, hasta: number, ms?: number, yDedo?: number) => Promise<void>;
  quitar: () => void;
  p: () => number;
};

/**
 * Crea el efecto sobre `cont` (una capa del tamaño de la página). `frente` es la página que se pasa (una copia);
 * `debajo`, si se da, se pinta bajo todo (al volver atrás, la página que estaba a la vista).
 */
export function crearCurl(cont: HTMLElement, frente: HTMLElement, opc: { fondo: string; oscuro: boolean; debajo?: HTMLElement; zona?: Zona }): Curl {
  const W = cont.clientWidth || 1,
    H = cont.clientHeight || 1;
  const capa = (z: number) => {
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;inset:0;overflow:hidden;background:${opc.fondo};z-index:${z};`;
    return d;
  };
  const raiz = document.createElement('div');
  raiz.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  raiz.setAttribute('data-testid', 'hoja-gira');
  raiz.setAttribute('data-zona', opc.zona ?? 'abajo');
  if (opc.debajo) {
    const d = capa(1);
    d.appendChild(opc.debajo);
    raiz.appendChild(d);
  }
  const fr = capa(2);
  fr.appendChild(frente);
  raiz.appendChild(fr);
  // Solapa: la misma página reflejada. Como en el Kindle, el texto se ve en espejo, gris y nítido, sobre el mismo papel.
  const envoltura = document.createElement('div');
  envoltura.style.cssText = `position:absolute;inset:0;z-index:3;filter:drop-shadow(${opc.oscuro ? '0 0 10px rgba(0,0,0,0.9)' : '-4px 2px 10px rgba(0,0,0,0.32)'});`;
  const sol = capa(3);
  sol.style.transformOrigin = '0 0';
  const dorso = frente.cloneNode(true) as HTMLElement;
  dorso.style.opacity = opc.oscuro ? '0.3' : '0.4';
  dorso.setAttribute('data-testid', 'dorso');
  sol.appendChild(dorso);
  envoltura.appendChild(sol);
  raiz.appendChild(envoltura);
  // Sombras y brillo con degradados exactos sobre el doblez.
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', String(W));
  svg.setAttribute('height', String(H));
  svg.style.cssText = 'position:absolute;inset:0;z-index:4;overflow:visible;';
  const defs = document.createElementNS(SVG, 'defs');
  const grad = (id: string, stops: [number, string][]) => {
    const g = document.createElementNS(SVG, 'linearGradient');
    g.setAttribute('id', id);
    g.setAttribute('gradientUnits', 'userSpaceOnUse');
    for (const [o, c] of stops) {
      const s = document.createElementNS(SVG, 'stop');
      s.setAttribute('offset', String(o));
      s.setAttribute('stop-color', c);
      g.appendChild(s);
    }
    defs.appendChild(g);
    return g;
  };
  const sufijo = Math.random().toString(36).slice(2, 8);
  const gSombra = grad(`cs${sufijo}`, [
    [0, 'rgba(0,0,0,0.38)'],
    [1, 'rgba(0,0,0,0)'],
  ]);
  const gSolapa = grad(
    `cb${sufijo}`,
    opc.oscuro
      ? [
          [0, 'rgba(0,0,0,0.45)'],
          [0.12, 'rgba(255,255,255,0.03)'],
          [0.55, 'rgba(255,255,255,0.08)'],
          [1, 'rgba(0,0,0,0.25)'],
        ]
      : [
          // Papel por detrás: mismo tono, un poco más apagado; sombra del rollo junto al doblez y sin brillo blanco.
          [0, 'rgba(70,50,25,0.34)'],
          [0.07, 'rgba(70,50,25,0.14)'],
          [0.3, 'rgba(70,50,25,0.05)'],
          [0.75, 'rgba(70,50,25,0.04)'],
          [1, 'rgba(70,50,25,0.12)'],
        ],
  );
  svg.appendChild(defs);
  const sombra = document.createElementNS(SVG, 'polygon');
  sombra.setAttribute('fill', `url(#cs${sufijo})`);
  const brillo = document.createElementNS(SVG, 'polygon');
  brillo.setAttribute('fill', `url(#cb${sufijo})`);
  svg.appendChild(sombra);
  svg.appendChild(brillo);
  raiz.appendChild(svg);
  cont.appendChild(raiz);

  let actual = 0;
  let cuadro = 0;
  const mover = (p: number, yDedo?: number) => {
    actual = Math.max(0, Math.min(1, p));
    const g = geometria(W, H, actual, opc.zona ?? 'abajo', yDedo);
    if (g.plana) {
      fr.style.clipPath = 'none';
      envoltura.style.display = 'none';
      sombra.setAttribute('points', '');
      brillo.setAttribute('points', '');
      return;
    }
    envoltura.style.display = '';
    fr.style.clipPath = poligono(g.frente);
    sol.style.clipPath = poligono(g.levantada);
    sol.style.transform = `matrix(${g.matriz.map((v) => v.toFixed(5)).join(',')})`;
    // Sombra sobre la página de abajo, más marcada a mitad del giro.
    const intensidad = Math.sin(Math.PI * Math.min(1, actual * 1.2));
    gSombra.setAttribute('x1', String(g.m.x));
    gSombra.setAttribute('y1', String(g.m.y));
    gSombra.setAttribute('x2', String(g.m.x + g.u.x * (18 + 60 * intensidad)));
    gSombra.setAttribute('y2', String(g.m.y + g.u.y * (18 + 60 * intensidad)));
    sombra.setAttribute('points', puntos(g.levantada));
    sombra.setAttribute('opacity', String(0.4 + 0.6 * intensidad));
    gSolapa.setAttribute('x1', String(g.m.x));
    gSolapa.setAttribute('y1', String(g.m.y));
    gSolapa.setAttribute('x2', String(g.m.x - g.u.x * g.ancho));
    gSolapa.setAttribute('y2', String(g.m.y - g.u.y * g.ancho));
    brillo.setAttribute('points', puntos(g.solapa));
  };
  const animar = (desde: number, hasta: number, ms = 460, yDedo?: number) =>
    new Promise<void>((listo) => {
      cancelAnimationFrame(cuadro);
      const t0 = performance.now();
      const dur = Math.max(80, ms * Math.min(1, Math.abs(hasta - desde) + 0.15));
      const paso = (ahora: number) => {
        const k = Math.min(1, (ahora - t0) / dur);
        const e = 1 - Math.pow(1 - k, 3); // empieza rápido y frena suave, como el Kindle
        mover(desde + (hasta - desde) * e, yDedo);
        if (k < 1) cuadro = requestAnimationFrame(paso);
        else listo();
      };
      cuadro = requestAnimationFrame(paso);
    });
  const quitar = () => {
    cancelAnimationFrame(cuadro);
    raiz.remove();
  };
  mover(0);
  return { mover, animar, quitar, p: () => actual };
}
