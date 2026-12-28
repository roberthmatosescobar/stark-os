// @ts-nocheck — motor de MARK adaptado del prototipo (DOM imperativo, probado así). Se carga solo al abrir MARK.
// Todo vive dentro de `raiz`: sin escuchas globales, y `montar` devuelve la función que limpia la figura 3D y los relojes.
// Datos genéricos (catálogo, malla, animaciones) vienen de /assets; la rutina y los registros, de la API privada.

const MN = ['Pecho', 'Dorsales', 'Espalda media', 'Trapecios', 'Lumbares', 'Hombros', 'Bíceps', 'Tríceps', 'Antebrazos', 'Abdomen', 'Glúteos', 'Cuádriceps', 'Isquiotibiales', 'Pantorrillas', 'Aductores', 'Abductores', 'Cuello'];
const MZ = [[1], [21], [20], [20], [22], [3], [4], [2], [30, 31, 32], [10, 11, 12, 13, 15], [23], [40, 41, 42], [43], [44], [42], [41], []];
const ATRAS = [1, 2, 3, 4, 7, 10, 12, 13];
const EQN = ['Sin equipo', 'Mancuerna', 'Barra', 'Polea', 'Máquina', 'Pesa rusa', 'Banda', 'Balón medicinal', 'Balón suizo', 'Rodillo', 'Barra Z', 'Otro', 'Sin equipo'];
const NIV = ['Principiante', 'Intermedio', 'Avanzado'];
const CON3D = {
  580: 'flexion', 574: 'flex_cerrada', 96: 'sentadilla', 97: 'zancada', 111: 'puente', 820: 'superman', 551: 'plancha',
  // 0.58.1: brazos y hombros
  227: 'curl', 46: 'curl', 895: 'curl', 313: 'martillo', 117: 'martillo', 776: 'triceps2', 129: 'triceps2', 239: 'triceps1',
  163: 'dominada', 572: 'dominada_prono', 682: 'lateral', 244: 'escapular', 773: 'press', 247: 'press', 471: 'press',
  // 0.59.1: cuerpo completo (ejercicios de la rutina) y variantes que usan el movimiento de su ejercicio base
  195: 'bicho', 86: 'remo', 809: 'peso_muerto', 616: 'peso_muerto', 772: 'talones', 770: 'talones', 868: 'caminata',
  250: 'sentadilla', 306: 'goblet', 233: 'zancada', 243: 'zancada', 750: 'bulgara',
  // 0.64: calentamiento y estiramiento
  25: 'circ_brazos', 20: 'circ_tobillo', 782: 'circ_cadera', 354: 'flex_inclinada',
  156: 'est_pecho', 676: 'est_hombro', 850: 'est_triceps', 765: 'est_biceps', 162: 'postura_nino',
  409: 'flexor_cadera', 494: 'cuadriceps_lado', 652: 'isquios_sentado', 143: 'pantorrilla_pared', 400: 'rodilla_cruza',
  // 0.66 (M4.3, entrega 1): los ejercicios de casa de la rutina
  480: 'escaladores', 108: 'burpee', 148: 'gato', 702: 'puente1', 889: 'mejor_est', 386: 'pm_una', 628: 'carrera', 631: 'escap_colgado',
};
const DC = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const fecha = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const suave = (x) => x * x * (3 - 2 * x);

export function montar(raiz, ctx) {
  const { THREE, D, ANIM, CAT, ES, api, irA } = ctx;
  const RUT = ctx.estado.rutina;
  const HOY = (new Date().getDay() + 6) % 7;
  const G = { lugar: ctx.estado.ajustes.lugar, series: ctx.estado.ajustes.series, aviso: ctx.estado.ajustes.aviso !== false, avisoHora: ctx.estado.ajustes.aviso_hora || '07:00', log: ctx.estado.log || {}, pesos: ctx.estado.pesos || [], sesiones: new Set(ctx.estado.sesiones || []) };
  const lugarNombre = (l) => (l === 'sf' ? RUT?.nombres?.sf || 'Gimnasio' : RUT?.nombres?.casa || 'Casa');
  raiz.innerHTML = '<nav class="mk-tabs" aria-label="Secciones de MARK"></nav><p class="mk-aviso" role="status" aria-live="polite"></p><div class="mk-v"></div>';
  const v = raiz.querySelector('.mk-v');
  const navEl = raiz.querySelector('.mk-tabs');
  const avisoEl = raiz.querySelector('.mk-aviso');
  const $ = (id) => raiz.querySelector('#mk-' + id);
  let avisoT = 0;
  const aviso = (t) => {
    avisoEl.textContent = t;
    clearTimeout(avisoT);
    avisoT = setTimeout(() => (avisoEl.textContent = ''), 4000);
  };
  const guardar = (p) => p.catch(() => aviso('No se pudo guardar. Revisa tu conexión y vuelve a marcar.'));

  // Guardado de series: inmediato al marcar, y con una pausa breve mientras escribes kilos o repeticiones.
  const pend = {};
  const subir = (f, id) => guardar(api.series(f, id, G.log[f][id]));
  const subirLuego = (f, id) => {
    clearTimeout(pend[`${f}|${id}`]);
    pend[`${f}|${id}`] = setTimeout(() => {
      delete pend[`${f}|${id}`];
      subir(f, id);
    }, 700);
  };

  const lista = (dia, lugar) => (lugar === 'casa' && dia.casa ? dia.casa : dia.sf || []).map((x) => (!dia.suave && G.series === 4 && x[1] === 3 ? [x[0], 4, x[2], x[3]] : x));
  const hecho = (f) => Object.values(G.log[f] || {}).some((a) => a.some((s) => s.ok));
  function racha() {
    let n = 0;
    const d = new Date();
    if (!hecho(fecha(d))) d.setDate(d.getDate() - 1);
    while (hecho(fecha(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
  function semanaFechas() {
    const d = new Date();
    d.setDate(d.getDate() - HOY);
    return DC.map(() => {
      const f = fecha(d);
      d.setDate(d.getDate() + 1);
      return f;
    });
  }
  const semana = () =>
    `<div class="f sb">${semanaFechas().map((f, i) => `<div style="text-align:center"><div class="m">${DC[i]}</div><div class="dia ${hecho(f) ? 'si' : ''} ${i === HOY ? 'hoy' : ''}">${hecho(f) ? '✓' : ''}</div></div>`).join('')}</div>`;
  /** Mejor serie hecha antes de hoy: más peso; a igual peso, más repeticiones. */
  function record(id) {
    let r = null;
    for (const [f, dia] of Object.entries(G.log)) {
      if (f >= fecha()) continue;
      for (const s of dia[id] || []) {
        if (!s.ok) continue;
        const kg = +s.kg || 0,
          n = +s.n || 0;
        if (!kg && !n) continue;
        if (!r || kg > r.kg || (kg === r.kg && n > r.n)) r = { kg, n, f };
      }
    }
    return r;
  }
  const textoRecord = (r) => (r ? `${r.kg ? r.kg + ' kg × ' : ''}${r.n || '✓'}` : '');

  /* ---------- 3D ---------- */
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
  const n3 = D.n * 3,
    pa = new Float32Array(n3);
  const REST = Float32Array.from(new Int16Array(bytes(D.r)), (x) => x / 1000),
    PIEL = Float32Array.from(new Int16Array(bytes(D.s)), (x) => x / 10000),
    XTRA = Float32Array.from(new Uint8Array(bytes(D.x)), (x) => x / 100),
    IDX = new Uint16Array(bytes(D.i)),
    WI = new Uint8Array(bytes(D.wi)),
    WW = Float32Array.from(new Uint8Array(bytes(D.ww)), (x) => x / 255);
  // 0.70.1 Manos que agarran: la malla no tiene dedos articulados, así que hay una piel en reposo con los dedos cerrados
  // alrededor del mango (y el pulgar por delante). Se usa en la mano que lleva mancuerna o barra.
  const GI = D.gi ? new Uint16Array(bytes(D.gi)) : new Uint16Array(0),
    GS = D.gs ? Float32Array.from(new Int16Array(bytes(D.gs)), (x) => x / 10000) : new Float32Array(0),
    GN = D.gn ?? GI.length / 2;
  const PIELES = {};
  function piel(agarre) {
    if (agarre === 'no' || !GI.length) return PIEL;
    if (PIELES[agarre]) return PIELES[agarre];
    const p = PIEL.slice();
    for (let j = 0; j < GI.length; j++) {
      if (agarre === 'izq' && j >= GN) continue;
      const w = GI[j] * 3;
      p[w] = GS[j * 3];
      p[w + 1] = GS[j * 3 + 1];
      p[w + 2] = GS[j * 3 + 2];
    }
    return (PIELES[agarre] = p);
  }
  let SKIN = PIEL;
  const MOV = {};
  const mov = (e) => MOV[e] || (MOV[e] = Float32Array.from(new Int16Array(bytes(ANIM[e].m)), (x, i) => (i % 12 < 9 ? x / 30000 : x / 10000)));
  const T12 = new Float32Array(D.ns * 12);
  function postura(e, k, PIEL = SKIN) {
    const P = mov(e),
      f = ANIM[e].f,
      n = D.ns * 12,
      x = k * (f - 1),
      i = Math.min(Math.floor(x), f - 2),
      q = x - i;
    for (let j = 0; j < n; j++) T12[j] = P[i * n + j] + (P[i * n + n + j] - P[i * n + j]) * q;
    for (let w = 0; w < D.n; w++) {
      const px = PIEL[w * 3],
        py = PIEL[w * 3 + 1],
        pz = PIEL[w * 3 + 2];
      let X = 0,
        Y = 0,
        Z = 0;
      for (let c = 0; c < 4; c++) {
        const p = WW[w * 4 + c];
        if (!p) continue;
        const s = WI[w * 4 + c] * 12;
        X += p * (T12[s] * px + T12[s + 1] * py + T12[s + 2] * pz + T12[s + 9]);
        Y += p * (T12[s + 3] * px + T12[s + 4] * py + T12[s + 5] * pz + T12[s + 10]);
        Z += p * (T12[s + 6] * px + T12[s + 7] * py + T12[s + 8] * pz + T12[s + 11]);
      }
      pa[w * 3] = X;
      pa[w * 3 + 1] = Math.max(Y, 0);
      pa[w * 3 + 2] = Z;
    }
  }
  function dePie() {
    for (let j = 0; j < n3; j++) pa[j] = PIEL[j];
    let m = 1e9;
    for (let j = 1; j < n3; j += 3) m = Math.min(m, pa[j]);
    for (let j = 1; j < n3; j += 3) pa[j] -= m;
  }
  function geometria(pos) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('rest', new THREE.BufferAttribute(REST, 3));
    g.setAttribute('extra', new THREE.BufferAttribute(XTRA, 4));
    g.setIndex(new THREE.BufferAttribute(IDX, 1));
    g.computeVertexNormals();
    return g;
  }
  const N = D.m.length;
  const lineal = (h) => new THREE.Color(h).convertSRGBToLinear();
  const colores = (t) => D.m.map((m) => (t[m[7]] ? lineal(t[m[7]]) : new THREE.Color(0.6, 0.6, 0.61)));
  function material(tintes) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
    const mc = { value: colores(tintes) };
    mat.userData.mc = mc;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.mc = mc;
      sh.uniforms.ma = { value: D.m.map((m) => new THREE.Vector4(m[0], m[1], m[2], m[3])) };
      sh.uniforms.mb = { value: D.m.map((m) => new THREE.Vector4(m[4], m[5], m[6], m[7] * 2 + m[8])) };
      sh.vertexShader = 'attribute vec3 rest;attribute vec4 extra;varying vec3 vRest;varying vec4 vExtra;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=rest;vExtra=extra;');
      sh.fragmentShader =
        `uniform vec4 ma[${N}];uniform vec4 mb[${N}];uniform vec3 mc[${N}];varying vec3 vRest;varying vec4 vExtra;\n` +
        sh.fragmentShader.replace(
          '#include <color_fragment>',
          `{
      vec3 q=vec3(abs(vRest.x),vRest.yz),c1=vec3(.6,.6,.61);float arm=step(.5,vExtra.x),d1=9.,d2=9.,id1=0.,along=0.;
      for(int i=0;i<${N};i++){float g=mb[i].w,isarm=mod(g,2.),id=floor(g*.5);if(abs(isarm-arm)>.5)continue;
        vec3 a=ma[i].xyz,ab=mb[i].xyz-a;float t=clamp(dot(q-a,ab)/max(dot(ab,ab),1e-5),0.,1.);vec3 off=q-a-t*ab;float d=length(off)/ma[i].w;
        if(d<d1){if(abs(id-id1)>.5)d2=d1;d1=d;id1=id;c1=mc[i];along=dot(off,normalize(cross(ab,vec3(.3,.2,1.))));}else if(abs(id-id1)>.5&&d<d2)d2=d;}
      float zona=(1.-smoothstep(1.25,1.55,d1))*(1.-step(.5,vExtra.z))*(1.-step(.5,vExtra.y)*(1.-step(.15,c1.r-c1.b)));
      vec3 base=mix(vec3(.6,.6,.61),c1,zona);
      base*=1.-(1.-smoothstep(.02,.2,d2-d1))*zona*.72;
      base*=1.-zona*(.5+.5*sin(along*38.))*.15;
      diffuseColor.rgb=mix(base,vec3(.012,.013,.016),smoothstep(.4,.6,vExtra.y)*(1.-step(.15,c1.r-c1.b)*zona*.92));}`,
        );
    };
    return mat;
  }
  function escena(mat, geo) {
    const S = new THREE.Scene();
    S.add(new THREE.HemisphereLight(0xffffff, 0x24262c, 0.55));
    for (const [c, i, x, y, z] of [
      [0xffffff, 0.65, -1.5, 4, 2.5],
      [0xdfe6f5, 0.45, 2, 1.5, -3],
      [0xfff0d8, 0.28, -2, -1, 1.5],
    ]) {
      const l = new THREE.DirectionalLight(c, i);
      l.position.set(x, y, z);
      S.add(l);
    }
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    S.add(m);
    return [S, m];
  }
  // 0.64.1 Implementos: mancuernas en las manos (ejercicios con mancuerna) y mesa bajo las flexiones inclinadas.
  // Agarre de cada mano en la figura en reposo: centro de la palma y eje del mango (cruza la palma).
  const MANOS = [
    // 0.70.1: el centro es el del mango dentro de la mano cerrada (scripts/mark/agarre.py).
    [10, [0.5103, 0.1526, 0.2963], [-0.6237, 0.4368, 0.6482]],
    [18, [-0.5103, 0.1526, 0.2963], [-0.6237, -0.4368, -0.6482]],
  ];
  // Ejercicios con una sola mancuerna: tomada con ambas manos (centro) o con una mano (izquierda); sin mancuerna visible si no cuadra.
  const UNA = { 776: 'centro', 239: 'izq', 306: 'centro', 386: 'izq' };
  // Se muestran con mancuerna aunque el catálogo diga otro implemento (en casa se hacen con mancuerna).
  const CON_MANCUERNA = { 386: 1, 306: 1 };
  function mancuerna(metal) {
    const g = new THREE.Group();
    const mango = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 12), metal);
    g.add(mango);
    for (const y of [-0.1, 0.1]) {
      const disco = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.06, 20), metal);
      disco.position.y = y;
      g.add(disco);
    }
    g.visible = false;
    return g;
  }
  function implementos(S) {
    const metal = new THREE.MeshStandardMaterial({ color: 0x2f3136, metalness: 0.55, roughness: 0.45 });
    const madera = new THREE.MeshStandardMaterial({ color: 0x5a4632, metalness: 0, roughness: 0.8 });
    const pesas = [mancuerna(metal), mancuerna(metal)];
    pesas.forEach((p) => S.add(p));
    const mesa = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1, 0.95), madera);
    mesa.visible = false;
    S.add(mesa);
    // 0.66: barra de dominadas y cinta de la caminadora (tamaño 1 × 1 × 1, escalada según el movimiento).
    const barra = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 1, 14), metal);
    barra.rotation.x = Math.PI / 2;
    barra.visible = false;
    S.add(barra);
    const cinta = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x24262b, metalness: 0.1, roughness: 0.9 }));
    cinta.visible = false;
    S.add(cinta);
    return { pesas, mesa, barra, cinta, modo: 'no' };
  }
  const Y = new THREE.Vector3(0, 1, 0),
    VA = new THREE.Vector3(),
    VB = new THREE.Vector3();
  function agarre(j, out, eje) {
    const [b, c, a] = MANOS[j],
      s = b * 12;
    out.set(
      T12[s] * c[0] + T12[s + 1] * c[1] + T12[s + 2] * c[2] + T12[s + 9],
      T12[s + 3] * c[0] + T12[s + 4] * c[1] + T12[s + 5] * c[2] + T12[s + 10],
      T12[s + 6] * c[0] + T12[s + 7] * c[1] + T12[s + 8] * c[2] + T12[s + 11],
    );
    eje.set(T12[s] * a[0] + T12[s + 1] * a[1] + T12[s + 2] * a[2], T12[s + 3] * a[0] + T12[s + 4] * a[1] + T12[s + 5] * a[2], T12[s + 6] * a[0] + T12[s + 7] * a[1] + T12[s + 8] * a[2]).normalize();
  }
  function colocaImplementos() {
    const I = T3?.I;
    if (!I || I.modo === 'no') return;
    const [p0, p1] = I.pesas;
    if (I.modo === 'centro') {
      // Una mancuerna tomada con ambas manos: entre las dos palmas, en vertical.
      agarre(0, VA, VB);
      agarre(1, p0.position, VB);
      p0.position.add(VA).multiplyScalar(0.5);
      p0.quaternion.identity();
      return;
    }
    agarre(0, p0.position, VB);
    p0.quaternion.setFromUnitVectors(Y, VB);
    if (I.modo === 'dos') {
      agarre(1, p1.position, VB);
      p1.quaternion.setFromUnitVectors(Y, VB);
    }
  }
  const tintes = (id) => {
    const t = {};
    CAT[id][3].forEach((m) => MZ[m].forEach((z) => (t[z] = '#efd595')));
    CAT[id][2].forEach((m) => MZ[m].forEach((z) => (t[z] = '#e0a52c')));
    return t;
  };
  let T3 = null;
  function crea3D() {
    if (T3) return true;
    try {
      const R = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      R.setPixelRatio(Math.min(devicePixelRatio, 2));
      R.outputEncoding = THREE.sRGBEncoding;
      dePie();
      const geo = geometria(pa),
        mat = material({}),
        [S] = escena(mat, geo),
        C = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
      T3 = { R, S, C, geo, mat, id: null, an: null, giro: 0, alt: 0.1, k: -1, sucio: true, I: implementos(S) };
      R.setAnimationLoop(bucle);
      return true;
    } catch (e) {
      return false;
    }
  }
  function mide() {
    const an = T3.an ? ANIM[T3.an] : null;
    return an ? { w: an.w, h: an.h, y: an.h * 0.45 } : { w: 1, h: 1.75, y: 0.86 };
  }
  function camara() {
    const { C, giro, alt } = T3,
      m = mide(),
      tn = 0.268,
      d = Math.max((m.w * 0.6) / (tn * C.aspect), (m.h * 0.6) / tn, 2.6) + 0.3;
    C.position.set(Math.sin(giro) * Math.cos(alt) * d, m.y + Math.sin(alt) * d, Math.cos(giro) * Math.cos(alt) * d);
    C.lookAt(0, m.y, 0);
    T3.sucio = true;
  }
  const MENOS = matchMedia('(prefers-reduced-motion:reduce)').matches;
  // Con «Reducir movimiento» activado la figura empieza quieta; se avisa y el botón ▶ la pone en marcha.
  const avisoMov = () => (!anda && MENOS ? '<div class="m" role="note" style="text-align:center;margin:4px 0">Tu equipo tiene «Reducir movimiento» activado, por eso la figura empieza quieta. Toca ▶ para ver el ejercicio.</div>' : '');
  let anda = !MENOS,
    t = 0,
    prev = 0,
    caja = null;
  function pon(id) {
    T3.id = id;
    T3.an = CON3D[id] || null;
    T3.k = -1;
    // Un estiramiento quieto (sin movimiento o con «reducir movimiento») se muestra en la postura sostenida.
    t = CON3D[id] && ANIM[CON3D[id]]?.p === 'e' ? 3 : 0;
    T3.giro = T3.an ? ({ triceps1: 2.4, triceps2: 2.4, est_triceps: 2.4, est_biceps: 2.6, cuadriceps_lado: -1.2 }[T3.an] ?? -0.6) : ATRAS.includes(CAT[id][2][0]) ? Math.PI - 0.35 : 0.35;
    T3.alt = T3.an ? ({ superman: 0.42, puente: -0.18, plancha: -0.22, bicho: 0.3, postura_nino: 0.45, cuadriceps_lado: 0.75, rodilla_cruza: 0.75, isquios_sentado: 0.3, flexor_cadera: 0.2, escaladores: -0.1, gato: 0.1, puente1: -0.1, burpee: 0.15, escap_colgado: 0.05 }[T3.an] ?? 0.3) : 0.08;
    const c = colores(tintes(id));
    T3.mat.userData.mc.value.forEach((m, i) => m.copy(c[i]));
    const I = T3.I,
      una = UNA[id];
    I.modo = T3.an && (CAT[id][4] === 1 || CON_MANCUERNA[id]) ? (una === 'centro' || una === 'izq' || una === 'no' ? una : 'dos') : 'no';
    SKIN = piel(I.modo === 'no' ? (T3.an && ANIM[T3.an].barra ? 'dos' : 'no') : I.modo === 'izq' ? 'izq' : 'dos');
    I.pesas[0].visible = I.modo !== 'no';
    I.pesas[1].visible = I.modo === 'dos';
    const ms = T3.an ? ANIM[T3.an].mesa : null;
    I.mesa.visible = !!ms;
    if (ms) {
      I.mesa.scale.y = ms[2];
      I.mesa.position.set(ms[0] - 0.12, ms[2] / 2, ms[1]);
    }
    const br = T3.an ? ANIM[T3.an].barra : null;
    I.barra.visible = !!br;
    if (br) {
      I.barra.scale.y = br[3];
      I.barra.position.set(br[0], br[1], br[2]);
    }
    const cj = T3.an ? ANIM[T3.an].caja : null;
    I.cinta.visible = !!cj;
    if (cj) {
      I.cinta.scale.set(cj[3], cj[2], cj[4]);
      I.cinta.position.set(cj[0], cj[2] / 2, cj[1]);
    }
    if (T3.an) {
      postura(T3.an, 0);
      colocaImplementos();
    } else dePie();
    T3.geo.attributes.position.needsUpdate = true;
    T3.geo.computeVertexNormals();
  }
  function monta(el) {
    if (!crea3D()) {
      el.innerHTML = '<p class="m" style="padding:16px">No se pudo mostrar la figura 3D en este dispositivo. La técnica sigue abajo.</p>';
      return;
    }
    caja = el;
    el.appendChild(T3.R.domElement);
    const w = el.clientWidth || 320,
      h = el.clientHeight || 260;
    T3.R.setSize(w, h);
    T3.C.aspect = w / h;
    T3.C.updateProjectionMatrix();
    const id = +el.dataset.ex;
    if (T3.id !== id) pon(id);
    camara();
    let a = null;
    el.onpointerdown = (ev) => {
      a = [ev.clientX, ev.clientY];
      T3.arrastre = true;
      el.setPointerCapture(ev.pointerId);
    };
    el.onpointerup = el.onpointercancel = () => {
      a = null;
      T3.arrastre = false;
    };
    el.onpointermove = (ev) => {
      if (!a) return;
      T3.giro -= (ev.clientX - a[0]) * 0.01;
      T3.alt = Math.max(-0.8, Math.min(1.35, T3.alt + (ev.clientY - a[1]) * 0.008));
      a = [ev.clientX, ev.clientY];
      camara();
    };
  }
  function bucle(ms) {
    if (!caja || !caja.isConnected || ms - prev < 30) return;
    const dt = Math.min((ms - prev) / 1000, 0.05);
    prev = ms;
    const e = T3.an;
    if (!e && anda && !T3.arrastre) {
      T3.giro += dt * 0.6;
      camara();
    }
    if (e) {
      // Ritmo según el movimiento: cíclico (círculos), estiramiento (entra, sostiene y sale) o fuerza.
      const p = ANIM[e].p;
      const ciclo = p === 'c' ? ANIM[e].d || 3.2 : p === 'e' ? 7 : 4.2;
      if (anda) t = (t + dt) % ciclo;
      const k =
        p === 'c'
          ? t / ciclo
          : p === 'e'
            ? t < 1.6 ? suave(t / 1.6) : t < 5.2 ? 1 : t < 6.6 ? 1 - suave((t - 5.2) / 1.4) : 0
            : e === 'plancha'
              ? 0.5 - 0.5 * Math.cos((t / 4.2) * 2 * Math.PI)
              : t < 2 ? suave(t / 2) : t < 2.4 ? 1 : t < 3.6 ? 1 - suave((t - 2.4) / 1.2) : 0;
      if (Math.abs(k - T3.k) > 0.002) {
        T3.k = k;
        postura(e, k);
        colocaImplementos();
        T3.geo.attributes.position.needsUpdate = true;
        T3.geo.computeVertexNormals();
        T3.sucio = true;
      }
    }
    if (T3.sucio) {
      T3.sucio = false;
      T3.R.render(T3.S, T3.C);
    }
  }
  /* Miniaturas: se dibujan una vez, cuando hacen falta. */
  const MINI = {};
  let RM = null;
  function mini(id) {
    const an = CON3D[id],
      clave = an || 'm' + (CAT[id][2][0] ?? 0);
    if (MINI[clave]) return MINI[clave];
    try {
      RM = RM || new THREE.WebGLRenderer({ antialias: true, alpha: true });
      RM.outputEncoding = THREE.sRGBEncoding;
      RM.setSize(120, 120);
      const m = CAT[id][2][0] ?? 0,
        tin = {};
      (an ? CAT[id][2] : [m]).forEach((i) => MZ[i].forEach((z) => (tin[z] = '#e0a52c')));
      const C = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      if (an) {
        postura(an, an === 'plancha' ? 0 : 1, PIEL);
        const a = ANIM[an],
          d = Math.max((a.w * 0.58) / 0.268, (a.h * 0.62) / 0.268) + 0.2;
        C.position.set(-0.34 * d, a.h * 0.47 + 0.16 * d, 0.93 * d);
        C.lookAt(0, a.h * 0.47, 0);
      } else {
        dePie();
        const atras = ATRAS.includes(m),
          y = m >= 11 && m <= 15 ? 0.5 : m === 10 || m === 9 ? 1 : 1.3,
          d = m >= 11 && m <= 15 ? 2.3 : 1.6;
        C.position.set(0, y, atras ? -d : d);
        C.lookAt(0, y, 0);
      }
      const g = geometria(pa.slice()),
        mat = material(tin),
        [S] = escena(mat, g);
      RM.render(S, C);
      MINI[clave] = RM.domElement.toDataURL('image/png');
      g.dispose();
      mat.dispose();
      if (T3 && T3.id !== null) {
        T3.k = -1;
        if (!T3.an) dePie();
        else postura(T3.an, 0);
      }
    } catch (e) {
      MINI[clave] = 'data:,';
    }
    return MINI[clave];
  }
  const icono = (id, ok) => `<span class="ico ${ok ? 'ok-i' : ''}"><img alt="" data-mini="${id}"></span>`;
  let obs = null;
  function minis() {
    obs && obs.disconnect();
    if (typeof IntersectionObserver === 'undefined') return;
    obs = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            const i = e.target;
            obs.unobserve(i);
            i.src = mini(+i.dataset.mini);
          }
        }),
      { rootMargin: '200px' },
    );
    v.querySelectorAll('[data-mini]').forEach((i) => obs.observe(i));
  }

  /* ---------- pantallas ---------- */
  let ruta = 'inicio',
    dsel = HOY,
    sel = null,
    det = 0,
    tec = false,
    F = { q: '', lugar: 'casa', mus: '', n: 30 },
    descanso = null,
    reloj = null;
  const NAV = [
    ['inicio', 'Inicio'],
    ['plan', 'Entrenar'],
    ['biblio', 'Biblioteca'],
    ['progreso', 'Progreso'],
  ];
  const llama = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path fill="#e8913a" d="M12 2c1 5 7 7 7 13a7 7 0 01-14 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4 0-7 2-10z"/></svg>`;
  const donde = () =>
    `<div class="f" style="margin-top:10px"><button class="sm ${G.lugar === 'casa' ? 'on' : ''}" data-go="lugar:casa" aria-pressed="${G.lugar === 'casa'}" style="flex:1 1 0">${esc(lugarNombre('casa'))}</button><button class="sm ${G.lugar === 'sf' ? 'on' : ''}" data-go="lugar:sf" aria-pressed="${G.lugar === 'sf'}" style="flex:1 1 0">${esc(lugarNombre('sf'))}</button></div>`;
  const nivel = () =>
    `<div class="f" style="margin-top:8px"><button class="sm ${G.series !== 4 ? 'on' : ''}" data-go="series:3" style="flex:1 1 0">Base · 3 series</button><button class="sm ${G.series === 4 ? 'on' : ''}" data-go="series:4" style="flex:1 1 0">Avanzar · 4 series</button></div><div class="m" style="margin-top:6px">Pasa a 4 series tras dos semanas, solo si te recuperas bien.${G.lugar === 'casa' && RUT?.nota_casa ? ' ' + esc(RUT.nota_casa) : ''}</div>`;
  // M4.4: aviso diario por ntfy con la sesión de hoy (no llega si ya terminaste la sesión).
  const HORAS = Array.from({ length: 40 }, (_, i) => `${String(4 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
  const tarjetaAviso = () =>
    `<h2>Aviso diario</h2><div class="card"><div class="f sb"><span>Recordarme la sesión de hoy</span><button class="sm ${G.aviso ? 'on' : ''}" data-go="aviso:${G.aviso ? 'no' : 'si'}" aria-pressed="${G.aviso}">${G.aviso ? 'Activado' : 'Apagado'}</button></div>${G.aviso ? `<div class="f sb" style="margin-top:8px"><label for="mk-avh">Hora</label><select id="mk-avh" class="campo" aria-label="Hora del aviso">${HORAS.map((h) => `<option value="${h}" ${h === G.avisoHora ? 'selected' : ''}>${h}</option>`).join('')}</select></div>` : ''}<div class="m" style="margin-top:6px">Llega a tu iPhone por ntfy con el título de la sesión, los ejercicios y las series. Si ya terminaste la sesión, no llega.</div></div>`;
  const nom = (id) => esc(CAT[id][0]);
  /** Músculos principales de una lista de ejercicios, sin repetir, en orden de aparición. */
  const musculos = (arr) => [...new Set(arr.flatMap((x) => CAT[x[0]][2].map((m) => MN[m])))].slice(0, 5);
  const resumenDia = (d) => {
    const l = lista(d, G.lugar);
    const nombres = l.slice(0, 4).map((x) => nom(x[0]));
    return `${nombres.join(' · ')}${l.length > 4 ? ` · y ${l.length - 4} más` : ''}`;
  };
  const sub = (x) => `${x[1] > 1 ? x[1] + ' × ' : ''}${esc(x[2])}`;
  const filaEx = (x, go) => {
    const h = ((G.log[fecha()] || {})[x[0]] || []).filter((s) => s.ok).length;
    return `<button class="fila" data-go="${go}">${icono(x[0], h > 0)}<span style="flex:1"><span class="m">${sub(x)}${h ? ` · ${h} hechas` : ''}</span><br><b>${nom(x[0])}</b></span><span class="m">›</span></button>`;
  };
  const bloque = (titulo, nota, arr, pre) =>
    arr.length ? `<h2>${titulo}</h2>${nota ? `<div class="m">${nota}</div>` : ''}<div class="card" style="padding:6px 14px">${arr.map((x, i) => filaEx(x, `log:${pre}:${i}`)).join('')}</div>` : '';
  const bloques = () => {
    const d = RUT.dias[dsel];
    return { cal: d.c && RUT[d.c] ? RUT[d.c] : [], fue: lista(d, G.lugar), est: d.e && RUT[d.e] ? RUT[d.e] : [] };
  };
  const anterior = (id) =>
    Object.keys(G.log)
      .filter((f) => f < fecha() && G.log[f][id]?.some((s) => s.ok))
      .sort()
      .pop();
  function sets(x) {
    const f = fecha();
    G.log[f] = G.log[f] || {};
    let a = G.log[f][x[0]];
    if (!a) {
      const p = anterior(x[0]),
        ant = p ? G.log[p][x[0]] : [];
      a = G.log[f][x[0]] = Array.from({ length: x[1] }, (_, i) => ({ kg: ant[i]?.kg ?? '', n: ant[i]?.n ?? '', ok: false }));
    }
    return a;
  }
  const sinRutina = () =>
    `<div class="card"><b>Aún no cargas tu rutina</b><p class="m" style="margin:6px 0 0">Tu rutina semanal es privada: se carga una vez en tu base de datos, nunca en el código. Mientras tanto, la biblioteca y el progreso ya funcionan.</p>${ctx.estado.rutina_invalida ? '<p class="m" style="margin:6px 0 0;color:#f0a0a0">La rutina guardada no tiene el formato esperado (siete días con nombre y título).</p>' : ''}</div>`;
  const V = {
    inicio: () => {
      const cab = `<div class="f sb"><b style="letter-spacing:.2em">MARK</b><span class="sm f" style="min-height:36px">${llama(16)} ${racha()}</span></div>`;
      if (!RUT) return `${cab}<h1>Entrenamiento</h1>${sinRutina()}<h2>Esta semana</h2><div class="card">${semana()}</div>`;
      const d = RUT.dias[HOY],
        l = lista(d, G.lugar);
      return `${cab}<h1>Hoy: ${esc(d.t)}</h1>${donde()}
<button data-go="dia:${HOY}" class="card" style="width:100%;text-align:left"><span class="m">${esc(d.d).toUpperCase()}</span><br><b style="font-size:20px">${esc(d.t)}</b><br><span class="m">${l.length} ejercicios${d.c ? ' · con calentamiento y estiramiento' : ' · día suave'}${G.sesiones.has(fecha()) ? ' · sesión terminada ✓' : ''}</span><br><span style="font-size:14px">${resumenDia(d)}</span></button>
<button class="pill" data-go="dia:${HOY}">Ver sesión de hoy</button>
<h2>Esta semana</h2><div class="card">${semana()}</div>
<div class="card m">Las dos primeras semanas: termina cada serie con 2–3 repeticiones de reserva. Si aparece dolor agudo, dolor en el pecho o mareo, detente. Rutina y posturas auditadas por Claude con las guías del ACSM y la NSCA; no reemplaza a un entrenador que te vea moverte.</div>
${tarjetaAviso()}`;
    },
    plan: () =>
      RUT
        ? `<h1>Tu semana</h1>${RUT.nota ? `<div class="m">${esc(RUT.nota)}</div>` : ''}${donde()}
${RUT.dias.map((d, i) => `<button data-go="dia:${i}" class="card f" style="width:100%;text-align:left;${i === HOY ? 'border-color:var(--mk-g)' : ''}"><span class="dia ${hecho(semanaFechas()[i]) ? 'si' : ''}">${DC[i]}</span><span style="flex:1;min-width:0"><b>${esc(d.t)}</b><br><span class="m">${d.suave ? 'Día suave' : `Trabajas: ${esc(musculos(lista(d, G.lugar)).join(', '))}`}</span><br><span style="font-size:13px">${resumenDia(d)}</span></span><span class="m">›</span></button>`).join('')}`
        : `<h1>Tu semana</h1>${sinRutina()}`,
    dia: () => {
      const d = RUT.dias[dsel],
        b = bloques(),
        esHoy = dsel === HOY,
        terminada = esHoy && G.sesiones.has(fecha());
      return `<button data-go="plan" aria-label="Volver a tu semana" class="volver">←</button><h1>${esc(d.t)}</h1><div class="m">${esc(d.d)}${esHoy ? ' · hoy' : ''} · ${b.fue.length} ejercicios${b.fue.some((x) => CON3D[x[0]]) ? ` · ${b.fue.filter((x) => CON3D[x[0]]).length} con movimiento 3D` : ''}</div>${b.fue.length ? `<div class="card" style="margin-top:8px"><span class="m">Hoy trabajas</span><br><b>${esc(musculos(b.fue).join(', '))}</b></div>` : ''}${d.suave ? '' : donde() + nivel()}
${bloque('1 · Calentamiento', '8–10 min, aparte de la sesión', b.cal, 'cal')}${bloque(d.suave ? 'Sesión' : '2 · Ejercicios', d.suave ? '' : 'Antes de cada ejercicio pesado, una serie ligera.', b.fue, 'fue')}${bloque('3 · Estiramiento', '8–10 min, sin rebotes ni dolor', b.est, 'est')}
${esHoy ? `<button class="pill" data-go="terminar" ${terminada ? 'aria-pressed="true"' : ''}>${terminada ? 'Sesión terminada ✓' : 'Terminar sesión de hoy'}</button><div class="m" style="margin-top:6px;text-align:center">Al terminar se marca «Ejercicio» en Tu mañana.</div>` : ''}`;
    },
    log: () => {
      const [bl, i] = sel,
        arr = bloques()[bl],
        x = arr[i],
        id = x[0],
        a = sets(x),
        kg = bl === 'fue' && id !== 868 && ![0, 12, 9].includes(CAT[id][4]),
        p = anterior(id),
        ant = p ? G.log[p][id] : [],
        rec = record(id);
      return `<div class="f sb"><button data-go="dia:${dsel}" aria-label="Volver al día" class="volver">←</button><span class="m">${{ cal: 'Calentamiento', fue: 'Ejercicio', est: 'Estiramiento' }[bl]} ${i + 1} de ${arr.length}</span><span style="width:24px"></span></div>
<div style="position:relative"><div id="mk-escena" class="escena" data-ex="${id}" role="img" aria-label="Figura 3D: ${nom(id)}"></div><button class="sm" data-go="pausa" aria-label="${anda ? 'Pausar' : 'Continuar'} el movimiento" style="position:absolute;left:0;bottom:6px">${anda ? '❚❚' : '▶'}</button><button class="sm" data-go="tec" aria-expanded="${tec}" style="position:absolute;right:0;bottom:6px">Técnica</button></div>
${avisoMov()}<div class="m" style="text-align:center">${CON3D[id] ? (ANIM[CON3D[id]]?.p === 'e' ? 'Estiramiento: entra suave, sostén el tiempo de tu rutina sin rebotes y sal despacio · gira la figura con el dedo' : `Movimiento del ejercicio${CON_MANCUERNA[id] ? ' (se muestra con mancuerna, como lo harás en casa)' : ''} · gira la figura con el dedo`) : 'Este ejercicio aún no tiene movimiento: la figura solo marca los músculos que trabaja, no la postura. Guíate por la técnica de abajo.'}</div>
<div class="f sb" style="margin-top:8px"><div><b style="font-size:18px">${nom(id)}</b><br><span class="m">Objetivo: ${sub(x)}${rec ? ` · récord ${textoRecord(rec)}` : ''}</span></div>${x[3] ? `<button class="sm" data-go="desc" id="mk-desc">⏱ ${descanso ?? x[3]} s</button>` : ''}</div>
${tec ? `<ol class="card" style="padding-left:32px">${(ES[id] || ['Sin técnica en español todavía.']).map((p) => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
<table><thead><tr><th>SERIE</th><th>ANTERIOR</th>${kg ? '<th>KG</th>' : ''}<th>REPS / SEG</th><th></th></tr></thead><tbody>${a
        .map(
          (s, j) =>
            `<tr class="${s.ok ? 'ok' : ''}"><td>${j + 1}</td><td class="m">${ant[j]?.ok ? `${ant[j].kg ? esc(ant[j].kg) + ' kg × ' : ''}${esc(ant[j].n) || '✓'}` : '—'}</td>${kg ? `<td><input class="n" inputmode="decimal" data-j="${j}" data-k="kg" value="${esc(s.kg)}" aria-label="Kilos serie ${j + 1}"></td>` : ''}<td><input class="n" inputmode="numeric" data-j="${j}" data-k="n" value="${esc(s.n)}" aria-label="Repeticiones o segundos serie ${j + 1}"></td><td><button class="chk" data-go="ok:${j}" aria-pressed="${s.ok}" aria-label="Marcar serie ${j + 1}">✓</button></td></tr>`,
        )
        .join('')}</tbody></table>
${a.length < 10 ? '<button class="sm" data-go="mas" style="width:100%;margin-top:8px">+ Añadir serie</button>' : ''}
<button class="pill" data-go="sig">${i + 1 < arr.length ? 'Siguiente' : 'Terminar bloque'}</button>`;
    },
    biblio: () =>
      `<h1>${CAT.length} ejercicios</h1><input id="mk-q" class="campo" placeholder="Buscar ejercicio o músculo" aria-label="Buscar ejercicio" value="${esc(F.q)}">
<div class="f"><select id="mk-fl" class="campo" aria-label="Lugar"><option value="">Todo</option><option value="casa">En casa</option></select><select id="mk-fm" class="campo" aria-label="Músculo"><option value="">Todo músculo</option>${MN.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></div><div id="mk-res"></div>`,
    det: () => {
      const c = CAT[det];
      return `<button data-go="biblio" aria-label="Volver a la biblioteca" class="volver">←</button><h1>${nom(det)}</h1><div class="m">${EQN[c[4]]} · ${NIV[c[6]]}</div>
<div style="position:relative;margin:10px 0"><div id="mk-escena" data-ex="${det}" class="card escena" style="margin:0;padding:0;overflow:hidden" role="img" aria-label="Figura 3D: ${nom(det)}"></div><button class="sm" data-go="pausa" aria-label="${anda ? 'Pausar' : 'Continuar'} el movimiento" style="position:absolute;left:6px;bottom:6px">${anda ? '❚❚' : '▶'}</button></div>${avisoMov()}${CON_MANCUERNA[det] ? '<div class="m" style="text-align:center">La figura lo muestra con mancuerna, como lo harás en casa.</div>' : ''}${CON3D[det] && ANIM[CON3D[det]]?.p === 'e' ? '<div class="m" style="text-align:center">Estiramiento: entra suave, sostén el tiempo de tu rutina sin rebotes y sal despacio.</div>' : ''}
<div class="m">Principal: <b style="color:#e0a52c">${c[2].map((m) => MN[m]).join(', ')}</b>${c[3].length ? `<br>Secundario: <span style="color:#efd595">${c[3].map((m) => MN[m]).join(', ')}</span>` : ''}</div>
<h2>Técnica</h2><ol style="padding-left:22px">${(ES[det] || ['Sin técnica en español todavía.']).map((p) => `<li>${esc(p)}</li>`).join('')}</ol>`;
    },
    progreso: () => {
      const fs = semanaFechas(),
        por = {};
      let n = 0;
      fs.forEach((f) =>
        Object.entries(G.log[f] || {}).forEach(([id, a]) => {
          const k = a.filter((s) => s.ok).length;
          if (!k || !CAT[id]) return;
          n += k;
          const m = CAT[id][2][0];
          por[m] = (por[m] || 0) + k;
        }),
      );
      const max = Math.max(1, ...Object.values(por));
      const recs = [...new Set(Object.values(G.log).flatMap((d) => Object.keys(d)))]
        .map((id) => [id, record(id)])
        .filter(([id, r]) => r && CAT[id])
        .sort((a, b) => (b[1].f > a[1].f ? 1 : -1))
        .slice(0, 8);
      return `<h1>Progreso</h1><div class="card f sb"><div><b style="font-size:40px">${racha()}</b><div>días seguidos</div></div>${llama(52)}</div><div class="card">${semana()}</div>
<h2>Series por músculo esta semana</h2><div class="card">${n ? Object.entries(por).sort((a, b) => b[1] - a[1]).map(([m, k]) => `<div style="margin:6px 0"><div class="f sb"><span>${MN[m]}</span><span class="m">${k}</span></div><div class="barra"><i style="width:${(k / max) * 100}%"></i></div></div>`).join('') : '<div class="m">Aún no marcas series esta semana.</div>'}</div>
<h2>Récords</h2><div class="card">${recs.length ? recs.map(([id, r]) => `<div class="f sb" style="margin:6px 0"><span>${nom(id)}</span><span class="m">${textoRecord(r)} · ${esc(r.f)}</span></div>`).join('') : '<div class="m">Tus récords aparecen cuando marcas series en días distintos.</div>'}</div>
<h2>Peso corporal</h2><div class="card"><div class="f"><input id="mk-peso" class="campo" inputmode="decimal" placeholder="kg de hoy" aria-label="Peso de hoy en kilos" style="margin:0"><button class="sm on" data-go="peso">Guardar</button></div>${G.pesos.slice(-6).reverse().map(([f, k]) => `<div class="f sb m" style="margin-top:8px"><span>${esc(f)}</span><span>${esc(k)} kg</span></div>`).join('')}</div>
<div class="card m">Tus registros se guardan en tu STARK OS privado, detrás de tu passkey.</div>`;
    },
  };
  function resultados() {
    const r = $('res');
    if (!r) return;
    const q = norm(F.q.trim()).split(/\s+/).filter(Boolean);
    const l = CAT.map((c, i) => i).filter((i) => {
      const c = CAT[i];
      if (F.lugar && !c[5]) return false;
      if (F.mus !== '' && !c[2].includes(+F.mus)) return false;
      if (!q.length) return true;
      const h = norm(c[0] + ' ' + c[1] + ' ' + c[2].map((m) => MN[m]).join(' ') + ' ' + EQN[c[4]]);
      return q.every((w) => h.includes(w));
    });
    l.sort((a, b) => !!CON3D[b] - !!CON3D[a] || !!ES[b] - !!ES[a] || CAT[a][0].localeCompare(CAT[b][0], 'es'));
    r.innerHTML = `<div class="m" style="margin:10px 0">${l.length} resultados${F.lugar ? ' · filtro automático, revisa que tengas lo necesario' : ''}</div>${l
      .slice(0, F.n)
      .map((i) => `<button class="fila" data-go="det:${i}">${icono(i)}<span style="flex:1"><b>${nom(i)}</b><br><span class="m">${CAT[i][2].map((m) => MN[m]).join(', ')} · ${EQN[CAT[i][4]]}${CON3D[i] ? ' · 3D' : ''}</span></span><span class="m">›</span></button>`)
      .join('')}${l.length > F.n ? '<button class="pill" data-go="vermas">Ver más</button>' : ''}`;
    minis();
  }
  function pinta(arriba) {
    if (!RUT && (ruta === 'dia' || ruta === 'log')) ruta = 'plan';
    v.innerHTML = V[ruta]();
    const act = { dia: 'plan', log: 'plan', det: 'biblio' }[ruta] || ruta;
    navEl.innerHTML = NAV.map(([k, n]) => `<button data-go="${k}" ${k === act ? 'aria-current="page"' : ''}>${n}</button>`).join('');
    const es = $('escena');
    if (es) monta(es);
    const avh = $('avh');
    if (avh)
      avh.onchange = () => {
        G.avisoHora = avh.value;
        guardar(api.ajustes({ aviso_hora: avh.value }));
      };
    const q = $('q');
    if (q) {
      const fl = $('fl'),
        fm = $('fm');
      fl.value = F.lugar;
      fm.value = F.mus;
      q.oninput = () => {
        F.q = q.value;
        F.n = 30;
        resultados();
      };
      fl.onchange = fm.onchange = () => {
        F.lugar = fl.value;
        F.mus = fm.value;
        F.n = 30;
        resultados();
      };
      resultados();
    }
    v.querySelectorAll('input.n').forEach(
      (i) =>
        (i.oninput = () => {
          const [bl, k] = sel,
            x = bloques()[bl][k];
          sets(x)[i.dataset.j][i.dataset.k] = i.value;
          subirLuego(fecha(), x[0]);
        }),
    );
    if (ruta !== 'biblio') minis();
    if (arriba) window.scrollTo(0, 0);
  }
  const para = () => {
    clearInterval(reloj);
    descanso = null;
  };
  function clic(ev) {
    const b = ev.target.closest('[data-go]');
    if (!b || !raiz.contains(b)) return;
    const [a, x, y] = b.dataset.go.split(':');
    let arriba = true;
    if (a === 'dia') {
      dsel = +x;
      ruta = 'dia';
      para();
    } else if (a === 'log') {
      sel = [x, +y];
      ruta = 'log';
      tec = !CON3D[bloques()[x]?.[+y]?.[0]];
      para();
    } else if (a === 'sig') {
      const [bl, i] = sel;
      para();
      if (i + 1 < bloques()[bl].length) {
        sel = [bl, i + 1];
        tec = !CON3D[bloques()[bl][i + 1][0]];
      } else ruta = 'dia';
    } else if (a === 'ok') {
      const [bl, i] = sel,
        e = bloques()[bl][i],
        s = sets(e)[x];
      s.ok = !s.ok;
      clearTimeout(pend[`${fecha()}|${e[0]}`]);
      delete pend[`${fecha()}|${e[0]}`];
      subir(fecha(), e[0]);
      arriba = false;
      para();
      if (s.ok && e[3]) {
        descanso = e[3];
        const fin = Date.now() + e[3] * 1000;
        reloj = setInterval(() => {
          descanso = Math.ceil((fin - Date.now()) / 1000);
          if (descanso <= 0) para();
          const d = $('desc');
          if (d) d.textContent = `⏱ ${descanso ?? e[3]} s`;
        }, 500);
      }
    } else if (a === 'mas') {
      const [bl, i] = sel,
        e = bloques()[bl][i],
        arr = sets(e);
      if (arr.length < 10) arr.push({ kg: '', n: '', ok: false });
      subir(fecha(), e[0]);
      arriba = false;
    } else if (a === 'series') {
      G.series = +x;
      guardar(api.ajustes({ series: G.series }));
      arriba = false;
    } else if (a === 'aviso') {
      G.aviso = x === 'si';
      guardar(api.ajustes({ aviso: G.aviso }));
      arriba = false;
    } else if (a === 'lugar') {
      G.lugar = x;
      guardar(api.ajustes({ lugar: x }));
      arriba = false;
    } else if (a === 'tec') {
      tec = !tec;
      arriba = false;
    } else if (a === 'pausa') {
      anda = !anda;
      arriba = false;
    } else if (a === 'desc') {
      para();
      arriba = false;
    } else if (a === 'det') {
      det = +x;
      ruta = 'det';
    } else if (a === 'vermas') {
      F.n += 30;
      resultados();
      return;
    } else if (a === 'terminar') {
      arriba = false;
      api
        .sesion({ fecha: fecha(), dia: RUT.dias[HOY].t, lugar: G.lugar })
        .then((r) => {
          G.sesiones.add(fecha());
          aviso(r.paso_marcado ? 'Sesión terminada. «Ejercicio» quedó marcado en Tu mañana.' : 'Sesión terminada.');
          pinta(false);
        })
        .catch(() => aviso('No se pudo terminar la sesión. Revisa tu conexión.'));
    } else if (a === 'peso') {
      const k = $('peso').value.trim().replace(',', '.');
      if (k && +k > 25 && +k < 250) {
        G.pesos = G.pesos.filter((p) => p[0] !== fecha());
        G.pesos.push([fecha(), k]);
        guardar(api.peso(k));
      } else aviso('Escribe tu peso en kilos.');
      arriba = false;
    } else if (a === 'stark') {
      irA(x);
      return;
    } else {
      ruta = a;
      para();
    }
    pinta(arriba);
  }
  raiz.addEventListener('click', clic);
  pinta(false);

  return () => {
    raiz.removeEventListener('click', clic);
    para();
    clearTimeout(avisoT);
    // Lo que quedó escrito sin guardar se sube antes de salir.
    Object.entries(pend).forEach(([k, tm]) => {
      clearTimeout(tm);
      const [f, id] = k.split('|');
      subir(f, id);
    });
    obs && obs.disconnect();
    if (T3) {
      T3.R.setAnimationLoop(null);
      T3.geo.dispose();
      T3.mat.dispose();
      T3.R.dispose();
    }
    RM && RM.dispose();
    raiz.innerHTML = '';
  };
}
