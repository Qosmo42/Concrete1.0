#!/usr/bin/env bash
# ==============================================================================
# Instalador y Optimizador del Tutor Visual de Adobe (Shiro-ls)
# Perfil objetivo: Mini PC KAMRUI E3B
#   AMD Ryzen 5 7530U (6 núcleos físicos / 12 hilos) · 16 GB LPDDR4X · Ubuntu
#
# Qué hace este script:
#   1. Respalda la configuración actual de ollama.service y crea el drop-in
#      /etc/systemd/system/ollama.service.d/kamrui-e3b.conf optimizado CPU-only.
#   2. Descarga los modelos locales bge-m3 y qwen2.5:3b si aún no están presentes.
#   3. Crea/actualiza el entorno virtual Python e instala requirements.txt (sin ChromaDB).
#   4. Configura y reinicia tutor-adobe.service (systemd) y verifica /salud.
#
# Uso:
#   chmod +x instalar_kamrui_ubuntu.sh
#   ./instalar_kamrui_ubuntu.sh
#
# Variables opcionales antes de ejecutar:
#   TUTOR_ADMIN_TOKEN="mi_clave_docente" ./instalar_kamrui_ubuntu.sh
#   TUTOR_PUERTO=8000 ./instalar_kamrui_ubuntu.sh
#
# Rollback de Ollama en 1 comando:
#   sudo rm -f /etc/systemd/system/ollama.service.d/kamrui-e3b.conf && \
#     sudo systemctl daemon-reload && sudo systemctl restart ollama
# ==============================================================================

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_USER="${SUDO_USER:-$USER}"
PUERTO="${TUTOR_PUERTO:-8000}"
ADMIN_TOKEN="${TUTOR_ADMIN_TOKEN:-}"
OLLAMA_DROPIN_DIR="/etc/systemd/system/ollama.service.d"
OLLAMA_DROPIN_FILE="${OLLAMA_DROPIN_DIR}/kamrui-e3b.conf"
TUTOR_SERVICE_FILE="/etc/systemd/system/tutor-adobe.service"

echo "============================================================"
echo "  Shiro-ls · Instalador Ubuntu — Perfil KAMRUI E3B (CPU)"
echo "============================================================"
echo "  Directorio : ${APP_DIR}"
echo "  Usuario    : ${APP_USER}"
echo "  Puerto API : ${PUERTO}"
echo ""

# ------------------------------------------------------------------------------
# 1. Verificar dependencias del sistema (Python 3.11+ y Ollama)
# ------------------------------------------------------------------------------
echo "[1/6] Verificando Python 3 y Ollama..."
if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: python3 no está instalado. Instala con: sudo apt update && sudo apt install -y python3 python3-venv python3-pip"
  exit 1
fi
python3 --version

if ! command -v ollama >/dev/null 2>&1; then
  echo "ERROR: ollama no está instalado. Instala desde https://ollama.com/download/linux"
  exit 1
fi
ollama --version

# ------------------------------------------------------------------------------
# 2. Respaldar y configurar drop-in systemd de Ollama para KAMRUI E3B
# ------------------------------------------------------------------------------
echo ""
echo "[2/6] Configurando drop-in systemd de Ollama (Flash Attention + KV Cache q8_0)..."
if systemctl list-unit-files | grep -q '^ollama\.service'; then
  BACKUP_OLLAMA="${HOME}/ollama.service.bak.$(date +%Y%m%d_%H%M%S)"
  systemctl cat ollama > "${BACKUP_OLLAMA}" || true
  echo "  + Respaldo guardado en: ${BACKUP_OLLAMA}"

  sudo mkdir -p "${OLLAMA_DROPIN_DIR}"
  sudo tee "${OLLAMA_DROPIN_FILE}" >/dev/null <<'EOF'
[Service]
# Perfil optimizado KAMRUI E3B (Ryzen 5 7530U · 6C/12T · 16 GB LPDDR4X · CPU-only)
Environment="OLLAMA_HOST=127.0.0.1:11434"
Environment="OLLAMA_FLASH_ATTENTION=1"
Environment="OLLAMA_KV_CACHE_TYPE=q8_0"
Environment="OLLAMA_MAX_LOADED_MODELS=2"
Environment="OLLAMA_NUM_PARALLEL=1"
Environment="OLLAMA_KEEP_ALIVE=60m"
EOF

  sudo systemctl daemon-reload
  sudo systemctl enable ollama >/dev/null 2>&1 || true
  sudo systemctl restart ollama
  echo "  + Drop-in aplicado en ${OLLAMA_DROPIN_FILE} y ollama.service reiniciado."
else
  echo "  ! AVISO: ollama.service no detectado en systemd. Asegúrate de exportar las variables OLLAMA_* manualmente."
fi

# Esperar brevemente a que Ollama responda en 127.0.0.1:11434
for _ in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

# ------------------------------------------------------------------------------
# 3. Descargar modelos locales (bge-m3 y qwen2.5:3b)
# ------------------------------------------------------------------------------
echo ""
echo "[3/6] Verificando modelos locales en Ollama (bge-m3 y qwen2.5:3b)..."
ollama pull bge-m3
ollama pull qwen2.5:3b

# ------------------------------------------------------------------------------
# 4. Crear/actualizar entorno virtual Python e instalar dependencias ligeras
# ------------------------------------------------------------------------------
echo ""
echo "[4/6] Preparando entorno virtual Python (sin ChromaDB)..."
cd "${APP_DIR}"
if [ ! -x "${APP_DIR}/venv/bin/python" ]; then
  python3 -m venv "${APP_DIR}/venv"
fi
"${APP_DIR}/venv/bin/pip" install --upgrade pip --quiet
"${APP_DIR}/venv/bin/pip" install -r "${APP_DIR}/requirements.txt" --quiet

# ------------------------------------------------------------------------------
# 5. Validar integridad de datos JSON antes de levantar el servicio
# ------------------------------------------------------------------------------
echo ""
echo "[5/6] Validando integridad de datos JSON..."
"${APP_DIR}/venv/bin/python" -c "from buscador_rag import validar_integridad_datos; print('Integridad OK:', validar_integridad_datos(lanzar_si_falla=True))"

# ------------------------------------------------------------------------------
# 6. Configurar y reiniciar servicio systemd tutor-adobe.service
# ------------------------------------------------------------------------------
echo ""
echo "[6/6] Configurando servicio systemd tutor-adobe.service..."
AUTH_ENV_DIR="/etc/shiro-ls"
AUTH_ENV_FILE="${AUTH_ENV_DIR}/auth.env"
sudo mkdir -p "${AUTH_ENV_DIR}"
if [ ! -f "${AUTH_ENV_FILE}" ]; then
  if [ -f "${APP_DIR}/.env.example" ]; then
    sudo cp "${APP_DIR}/.env.example" "${AUTH_ENV_FILE}"
    sudo chown "${APP_USER}:${APP_USER}" "${AUTH_ENV_FILE}"
    sudo chmod 600 "${AUTH_ENV_FILE}"
    echo "  + Plantilla creada en ${AUTH_ENV_FILE} (chmod 600). Edita TUTOR_MOODLE_DB_* antes de usar en producción."
  fi
fi

EXTRA_ADMIN_LINE=""
if [ -n "${ADMIN_TOKEN}" ]; then
  EXTRA_ADMIN_LINE="Environment=\"TUTOR_ADMIN_TOKEN=${ADMIN_TOKEN}\""
fi

sudo tee "${TUTOR_SERVICE_FILE}" >/dev/null <<EOF
[Unit]
Description=Shiro-ls Tutor Visual de Adobe (FastAPI + RAG NumPy + Ollama + Moodle Auth)
After=network-online.target ollama.service mariadb.service mysql.service
Wants=network-online.target ollama.service

[Service]
Type=simple
User=${APP_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=-${AUTH_ENV_FILE}
Environment="OLLAMA_HOST=http://127.0.0.1:11434"
Environment="TUTOR_HOST=0.0.0.0"
Environment="TUTOR_PUERTO=${PUERTO}"
Environment="TUTOR_AUTH_MODO=moodle"
Environment="TUTOR_NUM_THREAD=6"
Environment="TUTOR_CHAT_NUM_CTX=512"
Environment="TUTOR_MAX_CONCURRENCIA_LLM=1"
Environment="TUTOR_MAX_CONCURRENCIA_EMBED=2"
Environment="TUTOR_CACHE_POR_GUIA=1"
Environment="TUTOR_CACHE_SEMANTICA_UMBRAL=0.93"
${EXTRA_ADMIN_LINE}
ExecStart=${APP_DIR}/venv/bin/python ${APP_DIR}/servidor_tutor.py
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable tutor-adobe >/dev/null 2>&1
sudo systemctl restart tutor-adobe

echo "Esperando respuesta de http://127.0.0.1:${PUERTO}/salud..."
LISTO=0
for _ in $(seq 1 45); do
  if curl -fsS "http://127.0.0.1:${PUERTO}/salud" | grep -q '"estado":"activo"'; then
    LISTO=1
    break
  fi
  sleep 1
done

echo ""
if [ "${LISTO}" -eq 1 ]; then
  echo "============================================================"
  echo "  Instalación completada y servicio activo."
  curl -fsS "http://127.0.0.1:${PUERTO}/salud"
  echo ""
  echo "============================================================"
else
  echo "AVISO: El servicio inició pero /salud aún no reporta activo."
  echo "Revisa logs con: journalctl -u tutor-adobe -n 40 --no-pager"
fi
