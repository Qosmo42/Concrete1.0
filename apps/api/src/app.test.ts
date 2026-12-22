import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from './app';

describe('GET /salud', () => {
  let servidor: Server;
  let puerto = 0;

  beforeAll(async () => {
    await new Promise<void>((resolver) => {
      servidor = crearApp().listen(0, () => resolver());
    });
    puerto = (servidor.address() as AddressInfo).port;
  });
  afterAll(() => {
    servidor.close();
  });

  it('responde ok', async () => {
    const respuesta = await fetch(`http://127.0.0.1:${puerto}/salud`);
    expect(await respuesta.json()).toEqual({ estado: 'ok' });
  });
});
