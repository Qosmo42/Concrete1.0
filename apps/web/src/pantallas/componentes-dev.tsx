import { useState } from 'react';
import EmptyState from '../vendor/kokonut/empty-state';
import InlineAlert from '../vendor/kokonut/inline-alert';
import MetricCard from '../vendor/kokonut/metric-card';
import PromiseToast from '../vendor/kokonut/promise-toast';
import SmoothDrawer from '../vendor/kokonut/smooth-drawer';
import UptimeCard from '../vendor/kokonut/uptime-card';

function Bloque({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col items-center gap-3">
      <h2 className="text-sm font-medium text-tinta-suave">{t}</h2>
      {children}
    </section>
  );
}

/** Galería de desarrollo (/dev/componentes): los componentes de Kokonut UI con su estilo original. */
export function ComponentesDev() {
  const [oscuro, setOscuro] = useState(document.documentElement.dataset.tema === 'oscuro');
  const alternar = () => {
    const n = !oscuro;
    document.documentElement.dataset.tema = n ? 'oscuro' : 'claro';
    setOscuro(n);
  };
  return (
    <div className="min-h-dvh overflow-auto bg-papel p-6 text-tinta">
      <button
        type="button"
        onClick={alternar}
        className="tecla mb-6 h-9 rounded-control px-3 text-sm"
      >
        Modo {oscuro ? 'claro' : 'oscuro'}
      </button>
      <div className="grid gap-10 md:grid-cols-2">
        <Bloque t="Promise Toast">
          <PromiseToast />
        </Bloque>
        <Bloque t="Inline Alert">
          <InlineAlert />
        </Bloque>
        <Bloque t="Empty State">
          <EmptyState />
        </Bloque>
        <Bloque t="Smooth Drawer">
          <SmoothDrawer />
        </Bloque>
        <Bloque t="Metric Card">
          <MetricCard />
        </Bloque>
        <Bloque t="Uptime Card">
          <UptimeCard />
        </Bloque>
      </div>
    </div>
  );
}
