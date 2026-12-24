# Kubernetes

OpenModmail ships Kustomize manifests in [infrastructure/kubernetes](../../infrastructure/kubernetes) that run the API and the dashboard on several replicas and **scale them automatically** with HorizontalPodAutoscalers. They are written for plain Kubernetes 1.27 or newer plus an Ingress controller (ingress-nginx is assumed) and the [metrics-server](https://github.com/kubernetes-sigs/metrics-server), which the autoscalers need.

> [!NOTE]
> The manifests are rendered in CI, but they have not been run on a live cluster by the maintainers yet. Try them on a test cluster first and report problems.

## What scales and what does not

| Component   | Replicas                                         | Why                                                                                                                                                                                                                       |
| ----------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api`       | 2 to 8, autoscaled on CPU (65%) and memory (80%) | Stateless. Sessions live in PostgreSQL, realtime events travel over Redis pub/sub, webhook deliveries use `FOR UPDATE SKIP LOCKED`, and rate-limit counters are shared in Redis (with a local fallback if Redis is down). |
| `dashboard` | 2 to 6, autoscaled on CPU (70%)                  | Static files served by nginx.                                                                                                                                                                                             |
| `bot`       | exactly 1 (not autoscaled)                       | The Discord gateway allows one connection per bot token. A second copy would answer every message twice.                                                                                                                  |
| PostgreSQL  | external (recommended) or 1 StatefulSet          | Scale it with your database provider or an operator such as CloudNativePG.                                                                                                                                                |
| Redis       | external or 1 StatefulSet                        | Required when the API runs more than one replica.                                                                                                                                                                         |

How load is balanced:

- The Ingress routes `/` to the `dashboard` Service and `/api` and `/socket.io` directly to the `api` Service, which spread requests across their pods. Going directly keeps the real client address intact (`TRUST_PROXY=1` means one proxy hop), which the rate limits and login lockouts depend on.
- Socket.IO uses cookie affinity on its own Ingress, so a long-polling fallback stays on one pod. WebSocket connections stay on their pod for their lifetime. There is deliberately no Service-level `ClientIP` affinity: behind an Ingress it would pin all traffic to one API pod.
- Pods are spread across nodes, a PodDisruptionBudget keeps at least one replica during node drains, and scale-down is slow (5 minutes of stabilisation) because removing an API pod drops its open WebSocket connections, which clients re-establish on their own.
- Every API pod runs the same background workers (webhook delivery, hourly maintenance). They are safe to run in parallel: deliveries are claimed with row locks, and auto-close and cleanup re-check their conditions per row.

## Requirements

- A cluster with an Ingress controller, metrics-server and a StorageClass. The shared uploads volume needs **ReadWriteMany** (NFS, CephFS, EFS, Azure Files, Longhorn RWX, ...). Without RWX storage, change the PVC to `ReadWriteOnce` and set the API HPA `minReplicas` and `maxReplicas` to `1`.
- A PostgreSQL 16 database and Redis 7, either managed or the optional in-cluster ones below.
- Container images. **No public images are published yet**, so build and push your own.

## 1. Build and push the images

```bash
REG=registry.example.com
docker build -f infrastructure/docker/Dockerfile --target api       -t $REG/openmodmail-api:0.1.0 .
docker build -f infrastructure/docker/Dockerfile --target bot       -t $REG/openmodmail-bot:0.1.0 .
docker build -f infrastructure/docker/Dockerfile --target dashboard -t $REG/openmodmail-dashboard:0.1.0 .
docker push $REG/openmodmail-api:0.1.0 && docker push $REG/openmodmail-bot:0.1.0 && docker push $REG/openmodmail-dashboard:0.1.0
```

Then set the three `images:` entries in `infrastructure/kubernetes/base/kustomization.yaml` to those names and tags.

## 2. Configure

Edit these files in `infrastructure/kubernetes/base/`:

- `configmap.yaml`: `APP_URL` must be the public dashboard address.
- `ingress.yaml`: the host, ingress class and TLS secret.

Create the Secret (see `secret.example.yaml`). Never commit real values:

```bash
kubectl create namespace openmodmail
kubectl -n openmodmail create secret generic openmodmail-secrets \
  --from-literal=DATABASE_URL='postgresql://openmail:PASSWORD@postgres:5432/openmail' \
  --from-literal=REDIS_URL='redis://:REDIS_PASSWORD@redis:6379' \
  --from-literal=SESSION_SECRET="$(openssl rand -hex 32)" \
  --from-literal=DISCORD_TOKEN='...' \
  --from-literal=DISCORD_CLIENT_ID='...' \
  --from-literal=DISCORD_CLIENT_SECRET='...'
```

Other settings from [Environment variables](../configuration/environment.md) (SMTP, `ALLOWED_ORIGINS`, `DISCORD_TICKET_CATEGORY_ID`, `DISCORD_ROLE_MAP`, ...) can go into the ConfigMap, or the Secret if they hold credentials.

## 3. Install

Optional, to try it out: PostgreSQL and Redis inside the cluster. Create both passwords first and use them in `DATABASE_URL` and `REDIS_URL`. NetworkPolicies allow only the API and bot pods to reach them (this needs a CNI that enforces NetworkPolicy, such as Calico or Cilium):

```bash
kubectl -n openmodmail create secret generic openmodmail-postgres --from-literal=password='PASSWORD'
kubectl -n openmodmail create secret generic openmodmail-redis --from-literal=password='REDIS_PASSWORD'
kubectl apply -k infrastructure/kubernetes/datastores
```

Then OpenModmail itself:

```bash
kubectl apply -k infrastructure/kubernetes/base
kubectl -n openmodmail get pods,hpa
```

Database migrations run automatically in an init container before the API and the bot start. Open the dashboard host; **the first account you register becomes the Owner**. In the Discord Developer Portal, add `https://<your host>/api/v1/auth/discord/callback` as an OAuth2 redirect (see [Discord setup](../configuration/discord.md)).

## Tuning the autoscaling

The HPA settings are in `api.yaml` and `dashboard.yaml`. The API requests `200m` CPU and `256Mi` memory per pod and scales when the average goes above 65% of the CPU request. Raise `maxReplicas` for bigger communities, but keep `maxReplicas x connection_limit` below your PostgreSQL `max_connections`: add `?connection_limit=10&pool_timeout=10` to `DATABASE_URL` (see [Architecture](../../ARCHITECTURE.md)).

Autoscaling reacts to CPU and memory. It cannot make PostgreSQL faster, so watch database CPU and connections as you grow.

## Upgrading

Build and push new images, update the tags, and `kubectl apply -k infrastructure/kubernetes/base` again. The API rolls out one pod at a time with no downtime. The bot uses `Recreate`, so it is offline for a few seconds. Read [Upgrading](../upgrading.md) first.

## Troubleshooting

| Symptom                             | Check                                                                                                           |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| HPA shows `<unknown>` targets       | metrics-server is missing or not ready (`kubectl top pods`).                                                    |
| API pods stuck in `Pending`         | The uploads PVC cannot bind: your StorageClass has no ReadWriteMany support.                                    |
| Init container `migrate` fails      | `kubectl -n openmodmail logs deploy/api -c migrate`: usually a wrong `DATABASE_URL`.                            |
| Dashboard loads, `/api` returns 502 | The `api` Service has no ready pods: `kubectl -n openmodmail logs deploy/api`.                                  |
| Realtime updates missing            | The Ingress must allow WebSockets and long timeouts (see the annotations in `ingress.yaml`); check `REDIS_URL`. |
| Bot answers twice                   | More than one bot pod or another running bot with the same token. Keep `replicas: 1`.                           |
