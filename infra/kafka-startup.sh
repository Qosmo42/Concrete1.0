#!/usr/bin/env bash
set -euo pipefail

KAFKA_VER="3.9.0"
KAFKA_DIR="/opt/kafka"
META="http://metadata.google.internal/computeMetadata/v1/instance"
INTERNAL_IP=$(curl -sf -H "Metadata-Flavor: Google" "${META}/network-interfaces/0/ip")
TOPIC=$(curl -sf -H "Metadata-Flavor: Google" "${META}/attributes/kafka-topic" || echo "air-quality-events")

if [ ! -d "${KAFKA_DIR}" ]; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openjdk-17-jre-headless curl
  curl -sfL "https://archive.apache.org/dist/kafka/${KAFKA_VER}/kafka_2.13-${KAFKA_VER}.tgz" -o /tmp/kafka.tgz
  mkdir -p "${KAFKA_DIR}" /var/lib/kafka-logs
  tar -xzf /tmp/kafka.tgz -C "${KAFKA_DIR}" --strip-components=1
  rm -f /tmp/kafka.tgz
fi

CFG="${KAFKA_DIR}/config/kraft/server.properties"
sed -i \
  -e "s|^listeners=.*|listeners=PLAINTEXT://0.0.0.0:9092,CONTROLLER://localhost:9093|" \
  -e "s|^advertised.listeners=.*|advertised.listeners=PLAINTEXT://${INTERNAL_IP}:9092|" \
  -e "s|^log.dirs=.*|log.dirs=/var/lib/kafka-logs|" \
  "${CFG}"

if [ ! -f /var/lib/kafka-logs/meta.properties ]; then
  CLUSTER_ID=$("${KAFKA_DIR}/bin/kafka-storage.sh" random-uuid)
  "${KAFKA_DIR}/bin/kafka-storage.sh" format -t "${CLUSTER_ID}" -c "${CFG}"
fi

cat > /etc/systemd/system/kafka.service <<EOF
[Unit]
Description=Apache Kafka (KRaft)
After=network-online.target

[Service]
Type=simple
ExecStart=${KAFKA_DIR}/bin/kafka-server-start.sh ${CFG}
ExecStop=${KAFKA_DIR}/bin/kafka-server-stop.sh
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now kafka

for _ in $(seq 1 30); do
  if "${KAFKA_DIR}/bin/kafka-topics.sh" --bootstrap-server "${INTERNAL_IP}:9092" --list >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

"${KAFKA_DIR}/bin/kafka-topics.sh" \
  --bootstrap-server "${INTERNAL_IP}:9092" \
  --create --if-not-exists \
  --topic "${TOPIC}" \
  --partitions 1 --replication-factor 1
