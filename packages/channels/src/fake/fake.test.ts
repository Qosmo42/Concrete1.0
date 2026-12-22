import { describe, expect, it } from 'vitest';
import { crearAdaptadorFalso } from './fake';

const ahora = new Date('2026-12-21T12:00:00Z');

describe('adaptador falso de canal', () => {
  it('un evento construido se normaliza a un mensaje entrante', () => {
    const adaptador = crearAdaptadorFalso('instagram');
    const payload = adaptador.construirEvento({
      cuentaExterna: 'fake-instagram-demo',
      idContacto: 'ig-1',
      nombrePerfil: 'Lucía',
      texto: 'Hola',
      ahora,
    });
    const [mensaje, ...resto] = adaptador.normalizarEntrante(payload);
    expect(resto).toEqual([]);
    expect(mensaje).toMatchObject({
      canal: 'instagram',
      cuentaExterna: 'fake-instagram-demo',
      idContacto: 'ig-1',
      nombrePerfil: 'Lucía',
      telefono: null,
      texto: 'Hola',
      recibidoEn: ahora,
    });
  });

  it('los identificadores llevan el prefijo fake_ para no confundirse con los de Meta', () => {
    const adaptador = crearAdaptadorFalso('whatsapp');
    const [mensaje] = adaptador.normalizarEntrante(
      adaptador.construirEvento({ cuentaExterna: 'c', idContacto: '5490000', texto: 'x', ahora }),
    );
    expect(mensaje?.idEvento.startsWith('fake_')).toBe(true);
    expect(mensaje?.idMensaje.startsWith('fake_')).toBe(true);
  });

  it('WhatsApp usa el id del contacto como teléfono; los otros canales no tienen teléfono', () => {
    const wa = crearAdaptadorFalso('whatsapp');
    const [mensaje] = wa.normalizarEntrante(
      wa.construirEvento({ cuentaExterna: 'c', idContacto: '5490000', texto: 'x', ahora }),
    );
    expect(mensaje?.telefono).toBe('5490000');
  });

  it('cada evento tiene un id distinto', () => {
    const adaptador = crearAdaptadorFalso('messenger');
    const ids = new Set(
      Array.from({ length: 20 }, () =>
        adaptador
          .normalizarEntrante(
            adaptador.construirEvento({ cuentaExterna: 'c', idContacto: 'u', texto: 'x', ahora }),
          )
          .map((m) => m.idEvento)
          .join(),
      ),
    );
    expect(ids.size).toBe(20);
  });

  it('un payload inválido se rechaza', () => {
    const adaptador = crearAdaptadorFalso('whatsapp');
    expect(() => adaptador.normalizarEntrante({ cualquier: 'cosa' })).toThrow();
    expect(() => adaptador.normalizarEntrante(null)).toThrow();
  });

  it('un payload de otro canal se rechaza', () => {
    const payload = crearAdaptadorFalso('instagram').construirEvento({
      cuentaExterna: 'c',
      idContacto: 'u',
      texto: 'x',
      ahora,
    });
    expect(() => crearAdaptadorFalso('messenger').normalizarEntrante(payload)).toThrow();
  });

  it('enviar registra el mensaje y devuelve un id', async () => {
    const adaptador = crearAdaptadorFalso('whatsapp');
    const resultado = await adaptador.enviar({
      canal: 'whatsapp',
      cuentaExterna: 'c',
      idContacto: '1',
      texto: 'Hola',
      claveIdempotencia: 'k1',
    });
    expect(resultado).toMatchObject({ duplicado: false });
    expect(resultado.idMeta.startsWith('fake_')).toBe(true);
    expect(adaptador.enviados).toHaveLength(1);
  });

  it('reintentar con la misma clave nunca duplica el envío', async () => {
    const adaptador = crearAdaptadorFalso('whatsapp');
    const mensaje = {
      canal: 'whatsapp' as const,
      cuentaExterna: 'c',
      idContacto: '1',
      texto: 'Hola',
      claveIdempotencia: 'k1',
    };
    const primero = await adaptador.enviar(mensaje);
    const segundo = await adaptador.enviar(mensaje);
    expect(segundo).toEqual({ idMeta: primero.idMeta, duplicado: true });
    expect(adaptador.enviados).toHaveLength(1);
  });
});
