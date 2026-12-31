import { expect, test, type Page } from '@playwright/test';

// Diseño 2.0 · contraste medido: todo texto visible cumple WCAG AA (4,5:1; 3:1 si es grande) en modo oscuro y claro.
test.use({ serviceWorkers: 'block' });
const RUTAS = ['/', '/aprender', '/jarvis', '/caene', '/mostrar', '/explorar'];

async function fallas(page: Page) {
  return page.evaluate(() => {
    const rgb = (s: string) => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = '1'] = m[1].split(/[ ,/]+/).filter(Boolean);
      return [Number(r), Number(g), Number(b), Number(a)];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const mezcla = (arriba: number[], abajo: number[]) => [0, 1, 2].map((i) => arriba[i] * arriba[3] + abajo[i] * (1 - arriba[3])).concat(1);
    const fondo = (el: Element): number[] => {
      const capas: number[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = rgb(getComputedStyle(e).backgroundColor);
        if (c && c[3] > 0) {
          capas.push(c);
          if (c[3] >= 1) break;
        }
      }
      let base = rgb(getComputedStyle(document.body).backgroundColor) ?? [0, 0, 0, 1];
      for (const c of capas.reverse()) base = mezcla(c, base);
      return base;
    };
    const out: string[] = [];
    let revisados = 0;
    for (const el of document.querySelectorAll('body *')) {
      const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join('');
      if (!t) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (!r.width || cs.visibility === 'hidden' || Number(cs.opacity) < 0.95 || el.closest('[aria-hidden="true"],svg')) continue;
      const tx = rgb(cs.color);
      if (!tx) continue;
      revisados++;
      const bg = fondo(el);
      const fg = mezcla(tx, bg);
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      const px = parseFloat(cs.fontSize);
      const grande = px >= 24 || (px >= 18.6 && Number(cs.fontWeight) >= 600);
      if (ratio < (grande ? 3 : 4.5)) out.push(`${ratio.toFixed(2)} · ${px}px · ${t.slice(0, 40)}`);
    }
    return { out, revisados };
  });
}

for (const modo of ['dark', 'light'] as const) {
  test(`contraste AA en modo ${modo === 'dark' ? 'oscuro' : 'claro'}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: modo });
    // El tema se fija para no depender de la hora (en automático, de noche siempre es oscuro).
    await page.addInitScript((t) => localStorage.setItem('stark-tema', t), modo === 'dark' ? 'oscuro' : 'claro');
    const todas: string[] = [];
    let revisados = 0;
    for (const r of RUTAS) {
      await page.goto(r);
      await page.waitForTimeout(800);
      const f = await fallas(page);
      revisados += f.revisados;
      todas.push(...f.out.map((x) => `${r} · ${x}`));
    }
    expect(revisados).toBeGreaterThan(60);
    expect(todas).toEqual([]);
  });
}
