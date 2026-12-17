#!/usr/bin/env bash
# ==============================================================================
# 3D Magical Singing Christmas Tree (xmas-tree) Docker 一键部署脚本
#
# 用法:
#   ./deploy.sh              # 打包并部署到远程服务器 Docker
#   ./deploy.sh --help       # 查看帮助
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="${PROJECT_DIR:-${SCRIPT_DIR}}"
if [[ -f "${PROJECT_DIR}/.env" ]]; then
  set -a
  source "${PROJECT_DIR}/.env"
  set +a
fi

SSH_KEY="${SSH_KEY:-${HOME}/.ssh/id_rsa}"
SSH_USER="${SSH_USER:-root}"
SSH_HOST="${SSH_HOST:-114.215.167.166}"
REMOTE_DIR="${REMOTE_DIR:-/opt/xmas-tree}"
REMOTE_PKG_DIR="${REMOTE_PKG_DIR:-/opt/xmas-tree-release}"
HOST_PORT="${HOST_PORT:-8762}"
SITE_URL="${SITE_URL:-https://star362.shop/xmas/}"

STAMP="$(date +%Y%m%d%H%M%S)"
PACKAGE_NAME="xmas-tree-code-${STAMP}.tar.gz"
LOCAL_PACKAGE="/tmp/${PACKAGE_NAME}"

for arg in "$@"; do
  case "$arg" in
    --help|-h)
      printf 'xmas-tree 部署脚本用法:\n'
      printf '  ./deploy.sh  打包源码并在目标服务器构建/更新 Docker 容器\n'
      exit 0
      ;;
    *)
      printf '\033[1;33m[warn]\033[0m 未知参数: %s (已忽略)\n' "$arg"
      ;;
  esac
done

SSH_OPTS=(
  -o StrictHostKeyChecking=accept-new
  -o ServerAliveInterval=30
  -o ServerAliveCountMax=10
  -o ConnectTimeout=15
)
if [[ -f "${SSH_KEY}" ]]; then
  SSH_OPTS=(-i "${SSH_KEY}" "${SSH_OPTS[@]}")
fi

log() { printf '\033[1;34m[deploy]\033[0m %s\n' "$*"; }
ok() { printf '\033[1;32m[ok]\033[0m %s\n' "$*"; }
err() { printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; }
die() { err "$*"; exit 1; }

remote() {
  ssh "${SSH_OPTS[@]}" "${SSH_USER}@${SSH_HOST}" "$@"
}

cleanup_local() {
  rm -f "${LOCAL_PACKAGE}"
}
trap cleanup_local EXIT

[[ -d "${PROJECT_DIR}" ]] || die "找不到项目目录: ${PROJECT_DIR}"
[[ -f "${PROJECT_DIR}/Dockerfile" ]] || die "项目缺少 Dockerfile"
[[ -f "${PROJECT_DIR}/docker-compose.yml" ]] || die "项目缺少 docker-compose.yml"

log "目标服务器: ${SSH_USER}@${SSH_HOST}"
log "代码目录: ${REMOTE_DIR}"
log "容器映射端口: ${HOST_PORT} -> 80"

log "检查 SSH 连通性..."
remote "echo connected" >/dev/null
ok "SSH 连接成功"

remote "mkdir -p '${REMOTE_PKG_DIR}' '${REMOTE_DIR}'"

if remote "docker compose version >/dev/null 2>&1"; then
  COMPOSE_BIN="docker compose"
elif remote "command -v docker-compose >/dev/null"; then
  COMPOSE_BIN="docker-compose"
else
  die "远程服务器未安装 docker compose 或 docker-compose"
fi
ok "远程 Docker 环境就绪: ${COMPOSE_BIN}"

log "本机打包代码 (排除 node_modules、dist 与 .git)..."
COPYFILE_DISABLE=1 tar --no-xattrs -C "${PROJECT_DIR}" -czf "${LOCAL_PACKAGE}" \
  --exclude=node_modules \
  --exclude=dist \
  --exclude=.git \
  --exclude=.DS_Store \
  --exclude='*.log' \
  --exclude=.env \
  --exclude=.env.local \
  .

PKG_SIZE="$(du -h "${LOCAL_PACKAGE}" | awk '{print $1}')"
ok "代码打包完成: ${PACKAGE_NAME} (体积 ${PKG_SIZE})"

log "上传代码包到服务器..."
scp "${SSH_OPTS[@]}" "${LOCAL_PACKAGE}" \
  "${SSH_USER}@${SSH_HOST}:${REMOTE_PKG_DIR}/${PACKAGE_NAME}"
ok "上传完成"

log "服务器解压、构建镜像并启动容器..."
remote "set -euo pipefail
rm -rf '${REMOTE_DIR}.tmp'
mkdir -p '${REMOTE_DIR}.tmp'
tar -xzf '${REMOTE_PKG_DIR}/${PACKAGE_NAME}' -C '${REMOTE_DIR}.tmp'
cat > '${REMOTE_DIR}.tmp/.env' <<EOF
HOST_PORT=${HOST_PORT}
EOF
chmod 600 '${REMOTE_DIR}.tmp/.env'
if [ -d '${REMOTE_DIR}' ] && [ -f '${REMOTE_DIR}/docker-compose.yml' ]; then
  (cd '${REMOTE_DIR}' && ${COMPOSE_BIN} down --remove-orphans) || true
fi
rm -rf '${REMOTE_DIR}'
mv '${REMOTE_DIR}.tmp' '${REMOTE_DIR}'
cd '${REMOTE_DIR}'
${COMPOSE_BIN} build
${COMPOSE_BIN} up -d --force-recreate
docker image prune -f >/dev/null 2>&1 || true
"
ok "容器已启动"

log "查看容器运行状态..."
remote "cd '${REMOTE_DIR}' && ${COMPOSE_BIN} ps"

log "探测站点本地响应 http://127.0.0.1:${HOST_PORT}/healthz ..."
if remote "wget -qO- --timeout=8 http://127.0.0.1:${HOST_PORT}/healthz >/dev/null || curl -fsS --max-time 8 http://127.0.0.1:${HOST_PORT}/healthz >/dev/null"; then
  ok "服务已在服务器端口 ${HOST_PORT} 正常响应"
else
  die "容器已启动，但探测端口 ${HOST_PORT} 未及时响应，请检查日志"
fi

printf '\n'
ok "============================================="
ok "xmas-tree 部署完成！"
printf '线上访问地址 (HTTPS): %s\n' "${SITE_URL}"
printf '容器宿主机端口地址:   http://%s:%s\n' "${SSH_HOST}" "${HOST_PORT}"
ok "============================================="
