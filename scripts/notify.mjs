// Envía una alerta de STARK OS por ntfy.
// El tema es secreto (NTFY_TOPIC): quien lo conoce puede leer y publicar, por eso nunca va en el código.
// Regla de privacidad: el mensaje nunca lleva datos personales ni internos; solo estado y enlace.
//
// Uso: node scripts/notify.mjs --title "..." --message "..." [--priority 1-5] [--tags a,b] [--click URL]

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => (i % 2 === 0 ? [...pairs, [value.replace(/^--/, ''), all[i + 1]]] : pairs), []),
);

const topic = process.env.NTFY_TOPIC?.trim();
const server = (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/+$/, '');

if (!topic) {
  console.log('NTFY_TOPIC no está definido: no se envía la alerta.');
  process.exit(0);
}
if (topic.length < 20) {
  console.error('NTFY_TOPIC es demasiado corto para ser privado (mínimo 20 caracteres).');
  process.exit(1);
}

const body = {
  topic,
  title: (args.title || 'STARK OS').slice(0, 120),
  message: (args.message || '').slice(0, 1000),
  priority: Math.min(5, Math.max(1, Number(args.priority) || 3)),
  tags: args.tags ? args.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
  ...(args.click ? { click: args.click } : {}),
};

const headers = { 'Content-Type': 'application/json' };
if (process.env.NTFY_TOKEN) headers.Authorization = `Bearer ${process.env.NTFY_TOKEN}`;

for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    const res = await fetch(server, { method: 'POST', headers, body: JSON.stringify(body) });
    if (res.ok) {
      console.log(`Alerta enviada (intento ${attempt}).`);
      process.exit(0);
    }
    console.error(`ntfy respondió ${res.status} (intento ${attempt}).`);
  } catch (err) {
    console.error(`Fallo de red con ntfy (intento ${attempt}): ${err instanceof Error ? err.message : err}`);
  }
  await new Promise((r) => setTimeout(r, attempt * 2000));
}
process.exit(1);
