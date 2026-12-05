// Traspaso a Claude Pro, ChatGPT Plus o Gemini (Google AI Plus): arma el contexto, lo copia al portapapeles y abre la app con la pregunta.
// Lo privado (perfil, memoria) solo se incluye si el propietario lo marca, y viaja a SU cuenta, nunca a Gemini.

export type Destino = 'claude' | 'chatgpt' | 'gemini';
const MAX = 3500; // los enlaces muy largos se cortan: el texto completo va además al portapapeles

export function armarPrompt(partes: { pedido: string; contexto?: string; fuentes?: { titulo: string; medio: string; url: string }[]; perfil?: string; memoria?: string[] }): string {
  const bloques = [
    'Contexto preparado por STARK OS, mi sistema personal de inteligencia.',
    partes.perfil ? `Sobre mí:\n${partes.perfil}` : '',
    partes.memoria?.length ? `Notas que guardé:\n${partes.memoria.map((m) => `- ${m}`).join('\n')}` : '',
    partes.contexto ? `Lo que tengo hasta ahora:\n${partes.contexto}` : '',
    partes.fuentes?.length ? `Fuentes:\n${partes.fuentes.map((f, i) => `[${i + 1}] ${f.titulo} — ${f.medio}: ${f.url}`).join('\n')}` : '',
    `Lo que necesito:\n${partes.pedido}`,
    'Responde en español. Si algo no está en las fuentes, búscalo o dime que no lo sabes; no inventes datos.',
  ];
  return bloques.filter(Boolean).join('\n\n');
}

export function enlace(destino: Destino, texto: string): string {
  const q = encodeURIComponent(texto.length > MAX ? `${texto.slice(0, MAX)}\n[…el resto está en tu portapapeles]` : texto);
  if (destino === 'claude') return `https://claude.ai/new?q=${q}`;
  if (destino === 'chatgpt') return `https://chatgpt.com/?q=${q}`;
  // Gemini no admite abrir con la pregunta escrita: se abre la app y el pedido queda en el portapapeles.
  return 'https://gemini.google.com/app';
}

/** Copia y abre. Debe llamarse dentro del toque del usuario. */
export async function traspasar(destino: Destino, texto: string): Promise<string> {
  let copiado = false;
  try {
    await navigator.clipboard.writeText(texto);
    copiado = true;
  } catch {
    /* sin permiso de portapapeles: queda el enlace */
  }
  window.open(enlace(destino, texto), '_blank', 'noopener,noreferrer');
  if (destino === 'gemini') return copiado ? 'Abrí Gemini: pega el pedido que copié (mantén pulsado el cuadro y toca «Pegar»).' : 'Abrí Gemini, pero no pude copiar el pedido.';
  const app = destino === 'claude' ? 'Claude' : 'ChatGPT';
  return copiado ? `Abrí ${app} con tu pedido. Si no aparece completo, pega lo que copié.` : `Abrí ${app} con tu pedido.`;
}
