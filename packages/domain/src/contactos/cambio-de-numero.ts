import type { Canal, EstadoValidacionContacto } from '@plataforma/shared';
import { CambioDeNumeroInvalido } from '../errores';

export type ContactoNumero = {
  id: string;
  canal: Canal;
  afiliadoId: string | null;
  estadoValidacion: EstadoValidacionContacto;
  dadoDeBajaEn: Date | null;
};

export function planificarCambioDeNumero(datos: {
  anterior: ContactoNumero;
  nuevo: ContactoNumero;
  ahora: Date;
}) {
  const { anterior, nuevo, ahora } = datos;
  if (anterior.id === nuevo.id)
    throw new CambioDeNumeroInvalido('El número nuevo es el mismo que el anterior');
  if (anterior.dadoDeBajaEn !== null)
    throw new CambioDeNumeroInvalido('El número anterior ya está dado de baja');
  if (anterior.canal !== 'whatsapp' || nuevo.canal !== 'whatsapp') {
    throw new CambioDeNumeroInvalido('El cambio de número aplica solo a WhatsApp');
  }
  if (
    nuevo.estadoValidacion !== 'validado' ||
    nuevo.afiliadoId === null ||
    nuevo.afiliadoId !== anterior.afiliadoId
  ) {
    throw new CambioDeNumeroInvalido(
      'El número nuevo tiene que estar validado para el mismo afiliado',
    );
  }
  return {
    moverHistorialDe: anterior.id,
    moverHistorialA: nuevo.id,
    bajaAnterior: { contactoId: anterior.id, dadoDeBajaEn: ahora, reemplazadoPorId: nuevo.id },
    // Los permisos son personales de cada número: el nuevo contacto da los suyos al validar.
    heredaConsentimientos: false as const,
  };
}
