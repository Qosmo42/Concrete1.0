export function duracionCorta(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 60000));
  const horas = Math.floor(total / 60);
  const minutos = total % 60;
  if (horas >= 24) return `${Math.floor(horas / 24)} d ${horas % 24} h`;
  if (horas > 0) return `${horas} h ${minutos} min`;
  return `${minutos} min`;
}

// Crear un Intl.DateTimeFormat es caro: se reutiliza uno por zona horaria.
const formatos = new Map<string, Intl.DateTimeFormat>();
function formato(clave: string, zona: string, opciones: Intl.DateTimeFormatOptions) {
  const k = `${clave}|${zona}`;
  let f = formatos.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat('es-AR', { ...opciones, timeZone: zona });
    formatos.set(k, f);
  }
  return f;
}

export function horaCorta(iso: string, zona: string): string {
  return formato('hora', zona, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function fechaCorta(iso: string, zona: string): string {
  return formato('fecha', zona, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}
