import net from 'node:net';
import Aedes from 'aedes';

/**
 * Starts an embedded, 100% local MQTT broker (Aedes) so Windows 10 users
 * do not need to separately install or configure Mosquitto.
 */
export function createMqttBroker({ host = '127.0.0.1', port = 1883 } = {}) {
  const aedes = new Aedes();
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    aedes.handle(socket);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve({
        aedes,
        server,
        host,
        port: server.address().port,
        close: () =>
          new Promise((done) => {
            aedes.close(() => {
              for (const socket of sockets) socket.destroy();
              server.close(() => done());
            });
          }),
      });
    });
  });
}
