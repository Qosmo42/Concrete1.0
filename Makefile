SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c
-include .env
export

GCS_BASE := gs://${BUCKET_NAME}/${GCS_PREFIX}
RAW_CSV := input/globalAirQuality.csv
KAFKA_IP = $(shell gcloud compute instances describe ${KAFKA_VM} --project=${PROJECT_ID} --zone=${ZONE} --format='get(networkInterfaces[0].networkIP)')

.PHONY: spawn-kafka spawn-dataproc spawn-all destroy-all kafka-ip kafka-tail kafka-reset upload run-consumer run-producer

spawn-kafka:
	gcloud compute instances create ${KAFKA_VM} \
		--project=${PROJECT_ID} \
		--zone=${ZONE} \
		--machine-type=e2-medium \
		--image-family=ubuntu-2204-lts \
		--image-project=ubuntu-os-cloud \
		--subnet=default \
		--metadata=kafka-topic=${KAFKA_TOPIC} \
		--metadata-from-file=startup-script=infra/kafka-startup.sh

spawn-dataproc:
	gcloud dataproc clusters import ${DP_CLUSTER} \
		--project=${PROJECT_ID} \
		--region=${LOCATION} \
		--source=cluster-config.yaml

spawn-all: spawn-kafka spawn-dataproc

destroy-all:
	gcloud dataproc clusters delete ${DP_CLUSTER} --project=${PROJECT_ID} --region=${LOCATION} --quiet || true
	gcloud compute instances delete ${KAFKA_VM} --project=${PROJECT_ID} --zone=${ZONE} --quiet || true

kafka-ip:
	@echo "$(KAFKA_IP)"

kafka-tail:
	gcloud compute ssh ${KAFKA_VM} --project=${PROJECT_ID} --zone=${ZONE} -- \
		"/opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server $(KAFKA_IP):9092 --topic ${KAFKA_TOPIC} --from-beginning --property print.key=true"

kafka-reset:
	gcloud compute ssh ${KAFKA_VM} --project=${PROJECT_ID} --zone=${ZONE} -- \
		"/opt/kafka/bin/kafka-topics.sh --bootstrap-server $(KAFKA_IP):9092 --delete --topic ${KAFKA_TOPIC} || true; sleep 2; /opt/kafka/bin/kafka-topics.sh --bootstrap-server $(KAFKA_IP):9092 --create --if-not-exists --topic ${KAFKA_TOPIC} --partitions 1 --replication-factor 1"
	gcloud storage rm -r ${GCS_BASE}/checkpoints/streaming ${GCS_BASE}/output/rankings 2>/dev/null || true

upload:
	gcloud storage cp ${RAW_CSV} ${GCS_BASE}/input/
	gcloud storage cp scripts/batch_producer.py scripts/streaming_consumer.py ${GCS_BASE}/scripts/

run-consumer:
	gcloud dataproc jobs submit pyspark ${GCS_BASE}/scripts/streaming_consumer.py \
		--cluster=${DP_CLUSTER} --project=${PROJECT_ID} --region=${LOCATION} \
		--properties=spark.dynamicAllocation.enabled=false,spark.executor.instances=1,spark.executor.cores=2,spark.sql.shuffle.partitions=8 \
		-- \
		--bootstrap $(KAFKA_IP):9092 \
		--topic ${KAFKA_TOPIC} \
		--checkpoint ${GCS_BASE}/checkpoints/streaming \
		--output ${GCS_BASE}/output/rankings \
		--max-offsets 250

run-producer:
	gcloud dataproc jobs submit pyspark ${GCS_BASE}/scripts/batch_producer.py \
		--cluster=${DP_CLUSTER} --project=${PROJECT_ID} --region=${LOCATION} \
		-- \
		--input ${GCS_BASE}/input/globalAirQuality.csv \
		--bootstrap $(KAFKA_IP):9092 \
		--topic ${KAFKA_TOPIC} \
		--chunk-hours 24 \
		--delay-sec 1.0
