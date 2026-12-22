import { describe, expect, it } from 'vitest';
import { art } from '../pruebas/fixtures';
import {
  esPalabraBaja,
  procesarPalabraBaja,
  puedeRecibirAvisos,
  type RegistroConsentimiento,
  registrarAlta,
  registrarBaja,
  tienePermiso,
} from './consentimientos';

const registro = (cambios: Partial<RegistroConsentimiento>): RegistroConsentimiento => ({
  tipo: 'atencion',
  accion: 'alta',
  origen: 'enlace',
  versionTexto: 1,
  creadaEn: art('2026-12-01', '10:00'),
  mensajeIdMeta: null,
  ...cambios,
});

const ahora = art('2026-12-21', '10:00');

describe('consentimientos separados de atención y de avisos', () => {
  it('sin registros no hay permiso', () => {
    expect(tienePermiso([], 'atencion')).toBe(false);
    expect(tienePermiso([], 'avisos')).toBe(false);
  });

  it('el alta de uno no da el otro', () => {
    const registros = [registro({ tipo: 'atencion' })];
    expect(tienePermiso(registros, 'atencion')).toBe(true);
    expect(tienePermiso(registros, 'avisos')).toBe(false);
  });

  it('la baja de avisos no afecta la atención, y al revés', () => {
    const base = [registro({ tipo: 'atencion' }), registro({ tipo: 'avisos' })];
    const sinAvisos = [
      ...base,
      registro({ tipo: 'avisos', accion: 'baja', creadaEn: art('2026-12-10', '10:00') }),
    ];
    expect(tienePermiso(sinAvisos, 'avisos')).toBe(false);
    expect(tienePermiso(sinAvisos, 'atencion')).toBe(true);
    const sinAtencion = [
      ...base,
      registro({ tipo: 'atencion', accion: 'baja', creadaEn: art('2026-12-10', '10:00') }),
    ];
    expect(tienePermiso(sinAtencion, 'atencion')).toBe(false);
    expect(tienePermiso(sinAtencion, 'avisos')).toBe(true);
  });

  it('vale el último registro por fecha, sin importar el orden de la lista', () => {
    const registros = [
      registro({ tipo: 'avisos', accion: 'baja', creadaEn: art('2026-12-10', '10:00') }),
      registro({ tipo: 'avisos', accion: 'alta', creadaEn: art('2026-12-01', '10:00') }),
    ];
    expect(tienePermiso(registros, 'avisos')).toBe(false);
  });

  it('se puede volver a dar el alta después de una baja', () => {
    const registros = [
      registro({ tipo: 'avisos', accion: 'alta', creadaEn: art('2026-12-01', '10:00') }),
      registro({ tipo: 'avisos', accion: 'baja', creadaEn: art('2026-12-10', '10:00') }),
      registro({ tipo: 'avisos', accion: 'alta', creadaEn: art('2026-12-15', '10:00') }),
    ];
    expect(tienePermiso(registros, 'avisos')).toBe(true);
  });
});

describe('registrar altas y bajas (solo se agregan filas)', () => {
  it('el alta guarda origen, versión del texto y mensaje de Meta', () => {
    expect(
      registrarAlta([], {
        tipo: 'avisos',
        origen: 'qr',
        versionTexto: 2,
        ahora,
        mensajeIdMeta: 'wamid.1',
      }),
    ).toEqual({
      tipo: 'avisos',
      accion: 'alta',
      origen: 'qr',
      versionTexto: 2,
      creadaEn: ahora,
      mensajeIdMeta: 'wamid.1',
    });
  });

  it('si ya tenía el permiso, no agrega otra fila', () => {
    expect(
      registrarAlta([registro({ tipo: 'avisos' })], {
        tipo: 'avisos',
        origen: 'enlace',
        versionTexto: 1,
        ahora,
      }),
    ).toBeNull();
  });

  it('la baja sin permiso previo no agrega fila', () => {
    expect(
      registrarBaja([], { tipo: 'avisos', origen: 'mensaje', versionTexto: 1, ahora }),
    ).toBeNull();
  });

  it('la baja con permiso agrega la fila', () => {
    const baja = registrarBaja([registro({ tipo: 'avisos' })], {
      tipo: 'avisos',
      origen: 'papel',
      versionTexto: 1,
      ahora,
    });
    expect(baja).toMatchObject({ tipo: 'avisos', accion: 'baja', origen: 'papel' });
  });

  it('exige una versión de texto válida', () => {
    for (const versionTexto of [0, -1, 1.5]) {
      expect(() =>
        registrarAlta([], { tipo: 'atencion', origen: 'enlace', versionTexto, ahora }),
      ).toThrow();
    }
  });
});

describe('la palabra BAJA', () => {
  it('se reconoce sin importar mayúsculas, espacios ni signos', () => {
    for (const texto of ['BAJA', 'baja', ' Baja ', 'baja.', 'BAJA!', '¡Baja!']) {
      expect(esPalabraBaja(texto), texto).toBe(true);
    }
  });

  it('no se confunde con frases que la contienen', () => {
    for (const texto of ['quiero dar de baja mi cuota', 'baja de luz', 'bajar', 'bajas', '']) {
      expect(esPalabraBaja(texto), texto).toBe(false);
    }
  });

  it('retira el permiso de avisos pero deja seguir consultando', () => {
    const registros = [registro({ tipo: 'atencion' }), registro({ tipo: 'avisos' })];
    const resultado = procesarPalabraBaja(registros, {
      texto: 'BAJA',
      ahora,
      mensajeIdMeta: 'wamid.9',
    });
    expect(resultado.esBaja).toBe(true);
    expect(resultado.registro).toMatchObject({
      tipo: 'avisos',
      accion: 'baja',
      origen: 'mensaje',
      mensajeIdMeta: 'wamid.9',
    });
    expect(resultado.sigueAtendido).toBe(true);
    expect(
      tienePermiso([...registros, ...(resultado.registro ? [resultado.registro] : [])], 'atencion'),
    ).toBe(true);
  });

  it('si ya estaba de baja no agrega otra fila', () => {
    const registros = [registro({ tipo: 'avisos', accion: 'baja' })];
    expect(procesarPalabraBaja(registros, { texto: 'baja', ahora }).registro).toBeNull();
  });

  it('un mensaje común no es una baja', () => {
    expect(
      procesarPalabraBaja([registro({ tipo: 'avisos' })], { texto: 'hola', ahora }),
    ).toMatchObject({
      esBaja: false,
      registro: null,
    });
  });
});

describe('quién recibe avisos', () => {
  it('requiere permiso de avisos vigente y afiliación activa', () => {
    const conPermiso = [registro({ tipo: 'avisos' })];
    expect(puedeRecibirAvisos({ registros: conPermiso, afiliadoActivo: true })).toBe(true);
    expect(puedeRecibirAvisos({ registros: conPermiso, afiliadoActivo: false })).toBe(false);
    expect(
      puedeRecibirAvisos({ registros: [registro({ tipo: 'atencion' })], afiliadoActivo: true }),
    ).toBe(false);
  });
});
