// ¿Este texto está realmente en español? Detecta traducciones a medias (portugués o inglés).
// La misma lógica vive en worker/idioma.ts para filtrar también las ediciones ya publicadas.
const PT_PALABRAS = /\b(n[aã]o|v[aã]o|s[aã]o|voc[eê]s?|tamb[eé]m|ent[aã]o|est[aá]o|s[oó]|mais|muito|pelo|pela|nas|nos|dos|das|uma|um|com|para o|para a|em|ao|aos|seu|sua|ainda|isso|esse|essa|onde|quando|como o|como a|senhas|trocar|redefinindo)\b/gi;
const PT_GRAFIAS = /[ãõç]|ções\b|ção\b|lh[aeo]|nh[aeo]s?\b/i;
const EN_PALABRAS = /\b(the|of|and|to|is|are|for|on|with|how|what|why|from|by|its|this|that|will|has|have|was|were|new|after|over|into|says?|could|would)\b/gi;
const ES_PALABRAS = /\b(el|la|los|las|de|del|que|y|en|por|para|con|una|un|es|se|al|su|sus|como|más|qué|cómo|según|tras|sobre|entre|hasta|desde|ante|son|está|están|fue|será|lo)\b/gi;

const cuenta = (re, t) => (t.match(re) || []).length;

export function pareceEspanol(texto) {
  const t = ` ${String(texto || '').toLowerCase()} `;
  if (!t.trim()) return true;
  const es = cuenta(ES_PALABRAS, t);
  const pt = cuenta(PT_PALABRAS, t) + (PT_GRAFIAS.test(t) ? 2 : 0);
  const en = cuenta(EN_PALABRAS, t);
  if (pt >= 2 && pt >= es) return false;
  if (PT_GRAFIAS.test(t) && /[ãõ]|ç[aãoõu]/i.test(t)) return false; // «ã», «õ» y «ç» no existen en español
  if (en >= 2 && en > es) return false;
  if (en >= 1 && es === 0) return false;
  return true;
}
