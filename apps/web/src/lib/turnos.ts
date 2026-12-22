import { useEffect, useState } from 'react';

// Cola de montaje: cada componente pesado (un gráfico) espera su turno y se dibuja en su propio
// cuadro de pantalla. Así una pantalla con muchos gráficos no bloquea la interfaz al abrirse.
const cola: (() => void)[] = [];
let corriendo = false;

function siguiente() {
  const tarea = cola.shift();
  if (!tarea) {
    corriendo = false;
    return;
  }
  tarea();
  requestAnimationFrame(() => setTimeout(siguiente, 0));
}

export function useTurno(): boolean {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const tarea = () => setListo(true);
    cola.push(tarea);
    if (!corriendo) {
      corriendo = true;
      requestAnimationFrame(() => setTimeout(siguiente, 0));
    }
    return () => {
      const i = cola.indexOf(tarea);
      if (i >= 0) cola.splice(i, 1);
    };
  }, []);
  return listo;
}
