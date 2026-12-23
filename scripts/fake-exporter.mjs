/** A stand-in for node_exporter on 127.0.0.1:9100, for trying live data: its CPU is always 42% busy and eth0 80% full downwards. */
import { createServer } from "node:http";

const started = Date.now();
createServer((_request, response) => {
  const seconds = (Date.now() - started) / 1000;
  response.end(`node_cpu_seconds_total{cpu="0",mode="idle"} ${seconds * 0.58}
node_cpu_seconds_total{cpu="0",mode="user"} ${seconds * 0.42}
node_memory_MemTotal_bytes 8000000000
node_memory_MemAvailable_bytes 2000000000
node_filesystem_size_bytes{mountpoint="/"} 1000
node_filesystem_avail_bytes{mountpoint="/"} 50
node_load1 0.7
node_network_receive_bytes_total{device="eth0"} ${Math.round(seconds * 100_000_000)}
node_network_transmit_bytes_total{device="eth0"} ${Math.round(seconds * 25_000_000)}
node_network_speed_bytes{device="eth0"} 125000000
`);
}).listen(9100, "127.0.0.1", () => console.error("fake exporter at http://127.0.0.1:9100/metrics"));
