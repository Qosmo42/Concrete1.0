import { useNavigate } from '@tanstack/react-router';
import { Command } from 'cmdk';
import { CornerDownLeft, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { t } from '../textos/es-ar';
import type { EnlaceNavegacion } from './navegacion';
import { usePreferenciaModo } from './selector-modo';

const ICONO_MODO = { sistema: Monitor, claro: Sun, oscuro: Moon } as const;

/**
 * Paleta de comandos (cmdk). El estado `abierta` lo maneja quien la monta (atajo Ctrl/Cmd+K).
 * Navega a las secciones permitidas por el rol y ofrece cambiar de modo y cerrar sesión.
 */
export function PaletaComandos({
  abierta,
  alCambiar,
  enlaces,
  alCerrarSesion,
}: {
  abierta: boolean;
  alCambiar: (abierta: boolean) => void;
  enlaces: EnlaceNavegacion[];
  alCerrarSesion: () => void;
}) {
  const navegar = useNavigate();
  const { pref, siguiente } = usePreferenciaModo();
  const IconoModo = ICONO_MODO[pref];
  const ir = (a: string) => {
    alCambiar(false);
    void navegar({ to: a });
  };
  const item =
    'flex h-10 cursor-pointer items-center gap-3 px-3 text-sm text-tinta data-[selected=true]:bg-papel-3 data-[selected=true]:shadow-[inset_3px_0_0_var(--color-principal)]';
  return (
    <Command.Dialog
      open={abierta}
      onOpenChange={alCambiar}
      label={t.paleta.titulo}
      overlayClassName="velo fixed inset-0 z-40 bg-tinta/45"
      contentClassName="dialogo fixed top-[18vh] left-1/2 z-50 w-[min(34rem,92vw)] -translate-x-1/2 border border-linea bg-papel text-tinta shadow-canto"
    >
      <Command.Input
        autoFocus
        placeholder={t.paleta.placeholder}
        className="h-12 w-full border-0 border-b border-linea bg-transparent px-3 text-[15px] text-tinta outline-none placeholder:text-tinta-suave"
      />
      <Command.List className="max-h-[min(24rem,60vh)] overflow-auto py-1">
        <Command.Empty className="px-3 py-6 text-center text-[13px] text-tinta-suave">
          {t.paleta.sinResultados}
        </Command.Empty>
        <Command.Group
          heading={t.paleta.secciones}
          className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-tinta-suave"
        >
          {enlaces.map((e) => (
            <Command.Item key={e.a} value={e.texto} onSelect={() => ir(e.a)} className={item}>
              <e.icono className="size-4" strokeWidth={1.5} aria-hidden />
              {e.texto}
              <CornerDownLeft
                className="ml-auto size-3.5 text-tinta-suave opacity-0 [[data-selected=true]_&]:opacity-100"
                strokeWidth={1.5}
                aria-hidden
              />
            </Command.Item>
          ))}
        </Command.Group>
        <Command.Group
          heading={t.paleta.acciones}
          className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-tinta-suave"
        >
          <Command.Item value={t.modo.etiqueta} onSelect={siguiente} className={item}>
            <IconoModo className="size-4" strokeWidth={1.5} aria-hidden />
            {t.paleta.cambiarModo(t.modo[pref].toLowerCase())}
          </Command.Item>
          <Command.Item
            value={t.paleta.cerrarSesion}
            onSelect={() => {
              alCambiar(false);
              alCerrarSesion();
            }}
            className={item}
          >
            <LogOut className="size-4" strokeWidth={1.5} aria-hidden />
            {t.paleta.cerrarSesion}
          </Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
