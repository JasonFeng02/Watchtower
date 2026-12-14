#!/usr/bin/env bash
# Never trace credentials, including when invoked with bash -x/-v.
set +vx
set -Eeuo pipefail

# WatchTower single-command installer.
# Install and upgrade from one complete, published GitHub release.
# Usage:
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/JasonFeng02/Watchtower/main/install.sh)"
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/JasonFeng02/Watchtower/main/install.sh)" -- upgrade

APP_DIR="${WATCHTOWER_INSTALL_DIR:-/data/watchtower}"
CONFIG_DIR="$APP_DIR"
EXISTING_PROJECT=""
RECOVERED_ENV_FILE=""
RECOVERED_ENV_KEYS="|"
UPGRADE_COMPOSE_FILE=""
GITHUB_REPO="${WATCHTOWER_GITHUB_REPO:-JasonFeng02/Watchtower}"
GITHUB_API_URL="https://api.github.com/repos/${GITHUB_REPO}/releases/latest"
RAW_BASE_URL_OVERRIDE="${WATCHTOWER_RAW_BASE_URL:-}"
GITHUB_AUTH_TOKEN="${GITHUB_TOKEN:-}"
GITHUB_TOKEN_FILE="${WATCHTOWER_GITHUB_TOKEN_FILE:-}"
# Keep the token out of Docker, package managers and other child environments.
unset GITHUB_TOKEN
export -n GITHUB_AUTH_TOKEN
FETCH_ERROR=""
MODE=""
NON_INTERACTIVE=0
REFRESH_COMPOSE="${WATCHTOWER_REFRESH_COMPOSE:-0}"
STAGING_DIR=""
STAGED_OVERRIDE=""
ORIGINAL_NATS_CONFIG=""
DEPLOYMENT_COMMITTED=0
NATS_DATA_MIGRATED=0
NATS_DATA_OWNER=""
NATS_LOGS_OWNER=""
NATS_AUTH_CANDIDATE=""
BOOTSTRAP_PASSWORD_PATH=""

RELEASE_PUBLIC_KEYS="${WATCHTOWER_RELEASE_PUBLIC_KEYS:-e127a3045e668203201597dc0fb2cc1ad7730dce1360913899d251bb1fb4a9f6}"
VERSION="${WATCHTOWER_VERSION:-latest}"
RELEASE_TAG=""
RESOLVED_VERSION=""
ADMIN_PASSWORD="${ADMIN_INITIAL_PASSWORD:-}"
CLICKHOUSE_PASSWORD="${CLICKHOUSE_PASSWORD:-}"
JWT_SECRET="${JWT_SECRET:-}"
NATS_AUTH_TOKEN="${NATS_AUTH_TOKEN:-}"
CLICKHOUSE_DB="${CLICKHOUSE_DB:-wt}"
SERVER_BASE_URL="${SERVER_BASE_URL:-}"
INSECURE_HTTP=0
TLS_CERT=""
TLS_KEY=""
TLS_RELEASE=0
TLS_MATERIAL=""
TLS_DEST=""
TLS_INSTALLED=0
TLS_VALIDITY_DAYS=3650
NATS_TRANSPORT=nats
NATS_SANS=()
HTTP_BIND_IP="${HTTP_BIND_IP:-0.0.0.0}"
NATS_BIND_IP="${NATS_BIND_IP:-0.0.0.0}"
# Compose must read the staged/restored deployment credentials, never inherit
# installation inputs that would override a customer's existing .env.
export -n ADMIN_INITIAL_PASSWORD CLICKHOUSE_PASSWORD JWT_SECRET NATS_AUTH_TOKEN \
  CLICKHOUSE_DB SERVER_BASE_URL HTTP_BIND_IP NATS_BIND_IP

info() { printf '\033[1;34m[watchtower]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[watchtower]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[watchtower] ERROR:\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
WatchTower installer

Usage:
  install.sh [install|upgrade] [options]
  install.sh nats-cert --nats-san HOST [--nats-san HOST ...] [--dir PATH]

Options:
  --dir PATH                    Installation directory (default: /data/watchtower)
  --version VERSION             WatchTower version or latest (default: latest)
  --admin-password PASSWORD     Initial admin password, 12 to 72 bytes
  --clickhouse-password VALUE   ClickHouse password
  --jwt-secret VALUE            JWT secret, at least 32 characters
  --nats-token VALUE            NATS server token
  --clickhouse-db NAME          ClickHouse database (default: wt)
  --server-base-url URL         Public API URL ending in /api/v1
  --tls-cert PATH               PEM certificate chain for the HTTPS frontend
  --tls-key PATH                Matching PEM private key for the HTTPS frontend
  --insecure-http               Allow plaintext Web and NATS on a new installation
  --http-bind-ip IP             Frontend bind address (default: 0.0.0.0)
  --nats-bind-ip IP             NATS bind address (default: 0.0.0.0)
  --nats-san HOST               Extra NATS certificate DNS name or IP (repeatable;
                                install or offline nats-cert only, no scheme/port)
  --raw-base-url URL            Fetch release assets from this URL
  --github-token-file PATH      Read a GitHub read-only token from a private file
  WATCHTOWER_REFRESH_COMPOSE=1  Refresh Compose during upgrade (default: preserve it)
  --non-interactive              Never prompt; missing values are generated where safe
  -h, --help                     Show this help

Environment variables with the same names are also supported.
If latest cannot be resolved, interactive mode prompts for a version.
Deployment files and checksums come from the selected GitHub Release; images are public.
GITHUB_TOKEN or WATCHTOWER_GITHUB_TOKEN_FILE is optional for private latest queries.
The token is used only for GitHub requests and is never saved in .env.
EOF
}

require_root() {
  [[ "$(id -u)" -eq 0 ]] || die "请使用 root 执行此脚本。"
}

check_architecture() {
  case "$(uname -m)" in
    x86_64|amd64) ;;
    *) die "当前架构不是 x86_64/amd64：$(uname -m)" ;;
  esac
}

random_hex() {
  command -v openssl >/dev/null 2>&1 || die "缺少 openssl，请先安装 openssl。"
  openssl rand -hex 32
}

read_admin_password() {
  local first second
  [[ "$NON_INTERACTIVE" -eq 0 && -t 0 ]] || die "非交互安装必须通过 ADMIN_INITIAL_PASSWORD 或 --admin-password 提供管理员密码。"
  while true; do
    read -r -s -p "请输入初始管理员密码（12 至 72 字节）：" first
    printf '\n' >&2
    read -r -s -p "请再次输入管理员密码：" second
    printf '\n' >&2
    [[ "$first" == "$second" ]] || { warn "两次密码不一致，请重新输入。"; continue; }
    printf '%s' "$first"
    return
  done
}

is_valid_version() {
  [[ "$1" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
}

validate_version() {
  is_valid_version "$1" || \
    die "版本号格式无效：仅支持正式版本 X.Y.Z 或 vX.Y.Z。"
}

read_manual_version() {
  local value
  [[ "$NON_INTERACTIVE" -eq 0 && -t 0 ]] || \
    die "无法自动确定版本；请使用 --version v4.4.2 显式指定版本后重试。"
  while true; do
    read -r -p "请输入版本号（例如 v4.4.2，直接回车取消）：" value || die "已取消安装或升级。"
    [[ -n "$value" ]] || die "已取消安装或升级。"
    if is_valid_version "${value#v}"; then
      RELEASE_TAG="v${value#v}"
      return
    fi
    warn "版本号格式无效，请输入 X.Y.Z 或 vX.Y.Z，例如 v4.4.2。"
  done
}

load_github_token() {
  [[ "$GITHUB_REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "GitHub 仓库名称无效。"
  if [[ -n "$GITHUB_TOKEN_FILE" ]]; then
    [[ -f "$GITHUB_TOKEN_FILE" && -r "$GITHUB_TOKEN_FILE" ]] || die "无法读取 GitHub Token 文件。"
    GITHUB_AUTH_TOKEN="$(cat "$GITHUB_TOKEN_FILE")"
    [[ -n "$GITHUB_AUTH_TOKEN" ]] || die "GitHub Token 文件为空。"
  fi
  [[ -z "$GITHUB_AUTH_TOKEN" || "$GITHUB_AUTH_TOKEN" =~ ^[A-Za-z0-9_]+$ ]] || \
    die "GitHub Token 格式无效。"
}

fetch_url() {
  local url="$1" destination="$2" accept="$3" context="$4" github_auth="${5:-0}"
  local status curl_exit=0
  local redirects=(--location)
  FETCH_ERROR=""
  # Authenticated requests use the GitHub API directly. Never forward credentials
  # to raw URL overrides or redirect destinations, even on older curl versions.
  if [[ "$github_auth" == 1 && -n "$GITHUB_AUTH_TOKEN" ]]; then
    [[ "$url" == "https://api.github.com/repos/${GITHUB_REPO}/"* ]] || {
      FETCH_ERROR="拒绝向非预期地址发送 GitHub 凭据。"
      return 1
    }
    redirects=(--max-redirs 0)
  fi
  status="$(
    {
      if [[ "$github_auth" == 1 && -n "$GITHUB_AUTH_TOKEN" ]]; then
        printf 'header = "Authorization: Bearer %s"\n' "$GITHUB_AUTH_TOKEN"
      fi
    } | curl -q --config - --silent "${redirects[@]}" \
      --proto '=https' --proto-redir '=https' --connect-timeout 10 --max-time 300 \
      -H "Accept: ${accept}" -H 'User-Agent: watchtower-installer' \
      -H 'X-GitHub-Api-Version: 2022-11-28' \
      --output "$destination" --write-out '%{http_code}' "$url" 2>/dev/null
  )" || curl_exit=$?
  if [[ "$curl_exit" -ne 0 ]]; then
    case "$curl_exit" in
      5|6) FETCH_ERROR="${context}：DNS 解析失败（curl ${curl_exit}）。" ;;
      7) FETCH_ERROR="${context}：无法连接服务器（curl 7）。" ;;
      28) FETCH_ERROR="${context}：请求超时（curl 28）。" ;;
      35|60) FETCH_ERROR="${context}：TLS 连接或证书校验失败（curl ${curl_exit}）。" ;;
      *) FETCH_ERROR="${context}：下载失败（curl ${curl_exit}）。" ;;
    esac
    return 1
  fi
  case "$status" in
    2[0-9][0-9]) return 0 ;;
    401) FETCH_ERROR="${context}：HTTP 401，GitHub 凭据无效或已过期。" ;;
    403|429) FETCH_ERROR="${context}：HTTP ${status}，访问被拒绝或 API 限流；请检查仓库只读权限和请求额度。" ;;
    404) FETCH_ERROR="${context}：HTTP 404，请求资源不存在或无权访问。" ;;
    5[0-9][0-9]) FETCH_ERROR="${context}：HTTP ${status}，服务器暂时不可用，请稍后重试。" ;;
    *) FETCH_ERROR="${context}：非预期 HTTP 状态 ${status}，请检查仓库地址。" ;;
  esac
  return 1
}

resolve_version() {
  local requested="$VERSION" response_file tag ref latest_error=""
  if [[ "$requested" == "latest" ]]; then
    load_github_token
    response_file="$(mktemp)"
    if fetch_url "$GITHUB_API_URL" "$response_file" 'application/vnd.github+json' '无法读取 GitHub 最新 Release' 1; then
      tag="$(tr '\n' ' ' < "$response_file" | \
        sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
      if [[ -z "$tag" ]]; then
        latest_error="GitHub 最新 Release 缺少 tag_name。"
      elif ! is_valid_version "${tag#v}"; then
        latest_error="GitHub 最新 Release 的版本号格式无效。"
      else
        RELEASE_TAG="$tag"
        info "Latest release: ${RELEASE_TAG}"
      fi
    else
      latest_error="$FETCH_ERROR"
    fi
    rm -f "$response_file"
    if [[ -n "$latest_error" ]]; then
      warn "$latest_error"
      read_manual_version
    fi
  else
    if [[ "$requested" == v* ]]; then
      RELEASE_TAG="$requested"
    else
      RELEASE_TAG="v${requested}"
    fi
  fi

  ref="${RELEASE_TAG#v}"
  validate_version "$ref"
  RESOLVED_VERSION="$ref"
  VERSION="$RESOLVED_VERSION"
  # Compose gives exported variables precedence over .env, including an inherited latest.
  export WATCHTOWER_VERSION="$RESOLVED_VERSION"
  info "Resolved WatchTower version: ${RESOLVED_VERSION}"
}

ensure_fetch_tools() {
  command -v curl >/dev/null 2>&1 && command -v openssl >/dev/null 2>&1 && return
  info "安装版本解析所需的 curl、openssl 和 CA 根证书。"
  if command -v apt-get >/dev/null 2>&1; then
    apt-get update
    apt-get install -y ca-certificates curl openssl
  elif command -v dnf >/dev/null 2>&1; then
    dnf -y install ca-certificates curl openssl
  elif command -v yum >/dev/null 2>&1; then
    yum -y install ca-certificates curl openssl
  elif command -v apk >/dev/null 2>&1; then
    apk add --no-cache ca-certificates curl openssl
  elif command -v pacman >/dev/null 2>&1; then
    pacman -Sy --noconfirm ca-certificates curl openssl
  elif command -v zypper >/dev/null 2>&1; then
    zypper --non-interactive install ca-certificates curl openssl
  else
    die "未找到可用于安装 curl/openssl 的包管理器。"
  fi
  command -v curl >/dev/null 2>&1 || die "curl 安装后仍不可用。"
  command -v openssl >/dev/null 2>&1 || die "openssl 安装后仍不可用。"
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      install|upgrade|nats-cert) MODE="$1" ;;
      --dir) shift; APP_DIR="${1:?--dir 需要参数}" ;;
      --version) shift; VERSION="${1:?--version 需要参数}" ;;
      --admin-password) shift; ADMIN_PASSWORD="${1:?--admin-password 需要参数}" ;;
      --clickhouse-password) shift; CLICKHOUSE_PASSWORD="${1:?--clickhouse-password 需要参数}" ;;
      --jwt-secret) shift; JWT_SECRET="${1:?--jwt-secret 需要参数}" ;;
      --nats-token) shift; NATS_AUTH_TOKEN="${1:?--nats-token 需要参数}" ;;
      --clickhouse-db) shift; CLICKHOUSE_DB="${1:?--clickhouse-db 需要参数}" ;;
      --server-base-url) shift; SERVER_BASE_URL="${1:?--server-base-url 需要参数}" ;;
      --insecure-http) INSECURE_HTTP=1 ;;
      --tls-cert) shift; TLS_CERT="${1:?--tls-cert 需要参数}" ;;
      --tls-key) shift; TLS_KEY="${1:?--tls-key 需要参数}" ;;
      --http-bind-ip) shift; HTTP_BIND_IP="${1:?--http-bind-ip 需要参数}" ;;
      --nats-bind-ip) shift; NATS_BIND_IP="${1:?--nats-bind-ip 需要参数}" ;;
      --nats-san) shift; add_nats_san "${1:?--nats-san 需要参数}" ;;
      --raw-base-url) shift; RAW_BASE_URL_OVERRIDE="${1:?--raw-base-url 需要参数}" ;;
      --github-token-file) shift; GITHUB_TOKEN_FILE="${1:?--github-token-file 需要参数}" ;;
      --non-interactive) NON_INTERACTIVE=1 ;;
      -h|--help) usage; exit 0 ;;
      *) die "未知参数：$1（使用 --help 查看用法）" ;;
    esac
    shift
  done
}

install_docker() {
  # /etc/os-release defines VERSION too; do not overwrite the selected image tag.
  local VERSION
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    info "Docker 和 Compose 已存在。"
    enable_docker_service
    return
  fi

  [[ -f /etc/os-release ]] || die "无法识别操作系统。"
  # shellcheck disable=SC1091
  . /etc/os-release

  info "安装 Docker Engine 和 Compose 插件。"
  if command -v apt-get >/dev/null 2>&1; then
    apt-get update
    apt-get install -y ca-certificates curl openssl
    if [[ "${ID:-}" == "debian" || "${ID:-}" == "ubuntu" ]]; then
      install -m 0755 -d /etc/apt/keyrings
      curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
      chmod a+r /etc/apt/keyrings/docker.asc
      printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/%s %s stable\n' \
        "$(dpkg --print-architecture)" "$ID" "${VERSION_CODENAME:?缺少发行版 VERSION_CODENAME}" \
        > /etc/apt/sources.list.d/docker.list
      apt-get update
      apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin \
        || apt-get install -y docker.io docker-compose-v2
    else
      apt-get install -y docker.io docker-compose-v2 || apt-get install -y docker.io docker-compose-plugin
    fi
  elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1; then
    local rpm_pm
    rpm_pm="$(command -v dnf || command -v yum)"
    if [[ "$(basename "$rpm_pm")" == "dnf" ]]; then
      "$rpm_pm" -y install dnf-plugins-core || true
      dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo || true
    else
      "$rpm_pm" -y install yum-utils || true
      yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo || true
    fi
    "$rpm_pm" -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin \
      || "$rpm_pm" -y install docker docker-compose-plugin \
      || die "Docker 官方仓库或发行版仓库中缺少可用的 Docker/Compose 包。"
  elif command -v apk >/dev/null 2>&1; then
    apk add --no-cache docker docker-cli-compose
  elif command -v pacman >/dev/null 2>&1; then
    pacman -Sy --noconfirm docker docker-compose
  elif command -v zypper >/dev/null 2>&1; then
    zypper --non-interactive install docker docker-compose
  else
    die "未识别可用的包管理器。请先手工安装 Docker Engine 和 Compose 插件后重试。"
  fi

  command -v docker >/dev/null 2>&1 || die "Docker 安装后仍不可用。"
  docker compose version >/dev/null 2>&1 || die "Docker Compose 插件安装后仍不可用。"
  enable_docker_service
}

enable_docker_service() {
  if command -v systemctl >/dev/null 2>&1; then
    systemctl enable --now docker >/dev/null 2>&1 || systemctl enable --now docker.service >/dev/null 2>&1 || \
      die "无法启动 Docker 服务。"
  elif command -v rc-update >/dev/null 2>&1 && command -v rc-service >/dev/null 2>&1; then
    rc-update add docker default >/dev/null 2>&1 || true
    rc-service docker start >/dev/null 2>&1 || die "无法启动 Docker 服务。"
  else
    warn "未找到服务管理器，请确认 Docker daemon 已运行。"
  fi
}

verify_release_checksums() {
  local dir="$1" key escaped keys
  command -v openssl >/dev/null || die "验证发布签名需要支持 Ed25519 的 OpenSSL 3。"
  [[ "$RELEASE_PUBLIC_KEYS" =~ ^[a-fA-F0-9]{64}(,[a-fA-F0-9]{64})*$ ]] || die "缺少可信发布公钥。请使用正式安装脚本或设置独立获取的 WATCHTOWER_RELEASE_PUBLIC_KEYS。"
  IFS=',' read -r -a keys <<< "$RELEASE_PUBLIC_KEYS"
  for key in "${keys[@]}"; do
    # DER SubjectPublicKeyInfo for an Ed25519 raw public key.
    escaped="$(printf '%s' "302a300506032b6570032100${key}" | sed 's/../\\x&/g')"
    printf '%b' "$escaped" > "$dir/installer-public.der"
    if openssl pkeyutl -verify -rawin -pubin -keyform DER -inkey "$dir/installer-public.der" \
        -in "$dir/SHA256SUMS" -sigfile "$dir/SHA256SUMS.sig" >/dev/null 2>&1; then return 0; fi
  done
  die "SHA256SUMS 的 Ed25519 发布签名验证失败。"
}

release_image() {
  local service="$1" image
  image="$(awk -v wanted="$service:" '/^  [a-zA-Z0-9_-]+:$/ {selected=($1==wanted)} selected && /^    image: / {print $2}' "$STAGING_DIR/release/docker-compose.yaml")"
  [[ "$image" =~ ^[a-zA-Z0-9./:_-]+@sha256:[a-f0-9]{64}$ ]] || die "正式 Compose 缺少已固定的镜像：$service"
  printf '%s' "$image"
}

# Never use branch-head templates: every asset must belong to the selected release.
prepare_release_assets() {
  local asset base expected actual
  install -d -m 0700 "$CONFIG_DIR"
  STAGING_DIR="$(mktemp -d "$CONFIG_DIR/.install.stage.XXXXXX")"
  trap cleanup_upgrade_files EXIT
  install -d -m 0755 "$STAGING_DIR/release" "$STAGING_DIR/deploy" "$STAGING_DIR/bootstrap"
  base="${RAW_BASE_URL_OVERRIDE:-https://github.com/${GITHUB_REPO}/releases/download/${RELEASE_TAG}}"
  for asset in SHA256SUMS SHA256SUMS.sig docker-compose.yaml nats.conf nats-entrypoint.sh "prober-${VERSION}-signed.tar.gz"; do
    if ! fetch_url "${base%/}/${asset}" "$STAGING_DIR/release/$asset" application/octet-stream "下载正式版本文件 ${asset}"; then
      die "$FETCH_ERROR"
    fi
  done
  verify_release_checksums "$STAGING_DIR/release"
  for asset in docker-compose.yaml nats.conf nats-entrypoint.sh "prober-${VERSION}-signed.tar.gz"; do
    expected="$(awk -v name="$asset" '$2 == name || $2 == "*" name {print $1}' "$STAGING_DIR/release/SHA256SUMS")"
    [[ "$expected" =~ ^[a-fA-F0-9]{64}$ ]] || die "SHA256SUMS 缺少唯一有效摘要：${asset}"
    if command -v sha256sum >/dev/null 2>&1; then
      actual="$(sha256sum "$STAGING_DIR/release/$asset")"
    else
      actual="$(shasum -a 256 "$STAGING_DIR/release/$asset")"
    fi
    [[ "${actual%% *}" == "$expected" ]] || die "正式版本文件摘要不匹配：${asset}"
  done
  install -m 0644 "$STAGING_DIR/release/nats.conf" "$STAGING_DIR/deploy/nats.conf"
  install -m 0755 "$STAGING_DIR/release/nats-entrypoint.sh" "$STAGING_DIR/deploy/nats-entrypoint.sh"
  install -m 0644 "$STAGING_DIR/release/prober-${VERSION}-signed.tar.gz" "$STAGING_DIR/bootstrap/prober-signed.tar.gz"
}

set_env_value() {
  local key="$1" value="$2" temporary found=0 line
  [[ "$value" != *$'\n'* && "$value" != *$'\r'* ]] || die "环境变量 ${key} 不能包含换行。"
  case "$value" in
    *[!a-zA-Z0-9_./:@=-]*)
      value="${value//\\/\\\\}"
      value="${value//\"/\\\"}"
      value="${value//\$/\$\$}"
      value="\"${value}\"" ;;
  esac
  temporary="$(mktemp "${ENV_FILE}.tmp.XXXXXX")"
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" == "${key}="* ]]; then
      printf '%s=%s\n' "$key" "$value" >> "$temporary"
      found=1
    else
      printf '%s\n' "$line" >> "$temporary"
    fi
  done < "$ENV_FILE"
  [[ "$found" -eq 1 ]] || printf '%s=%s\n' "$key" "$value" >> "$temporary"
  install -m 0600 "$temporary" "$ENV_FILE"
  rm -f "$temporary"
}

prepare_values() {
  local LC_ALL=C
  validate_version "$VERSION"
  if [[ "$MODE" == "install" ]]; then
    JWT_SECRET="${JWT_SECRET:-$(random_hex)}"
    CLICKHOUSE_PASSWORD="${CLICKHOUSE_PASSWORD:-$(random_hex)}"
    NATS_AUTH_TOKEN="${NATS_AUTH_TOKEN:-$(random_hex)}"
    if [[ -z "$ADMIN_PASSWORD" ]]; then
      ADMIN_PASSWORD="$(read_admin_password)"
    fi
    [[ "${#ADMIN_PASSWORD}" -ge 12 && "${#ADMIN_PASSWORD}" -le 72 && "$ADMIN_PASSWORD" != "Watchtower@123" ]] || die "ADMIN_INITIAL_PASSWORD 需要 12 至 72 字节的非默认密码。"
    [[ "${#JWT_SECRET}" -ge 32 ]] || die "JWT_SECRET 至少需要 32 个字符。"
    [[ -n "$CLICKHOUSE_PASSWORD" ]] || die "CLICKHOUSE_PASSWORD 不能为空。"
    [[ -n "$NATS_AUTH_TOKEN" ]] || die "NATS_AUTH_TOKEN 不能为空。"
  fi
}

prepare_files() {
  local source_env="$CONFIG_DIR/.env"
  [[ -z "$RECOVERED_ENV_FILE" ]] || source_env="$RECOVERED_ENV_FILE"
  if [[ "$MODE" == install ]]; then
    [[ ! -e "$CONFIG_DIR/docker-compose.yaml" ]] || die "安装目录已存在部署。"
    install -m 0644 "$STAGING_DIR/release/docker-compose.yaml" "$STAGING_DIR/docker-compose.yaml"
    : > "$STAGING_DIR/.env"
  else
    [[ -f "$CONFIG_DIR/docker-compose.yaml" ]] || die "缺少原 docker-compose.yaml。"
    if [[ "$REFRESH_COMPOSE" == 1 ]]; then
      install -m 0644 "$STAGING_DIR/release/docker-compose.yaml" "$STAGING_DIR/docker-compose.yaml"
    else
      install -m 0644 "${UPGRADE_COMPOSE_FILE:-$CONFIG_DIR/docker-compose.yaml}" "$STAGING_DIR/docker-compose.yaml"
    fi
    cp "$source_env" "$STAGING_DIR/.env"
  fi
  [[ -z "$RECOVERED_ENV_FILE" || "$RECOVERED_ENV_FILE" == "$STAGING_DIR/.env" ]] || rm -f "$RECOVERED_ENV_FILE"
  [[ -z "$UPGRADE_COMPOSE_FILE" || "$UPGRADE_COMPOSE_FILE" == "$STAGING_DIR/docker-compose.yaml" ]] || rm -f "$UPGRADE_COMPOSE_FILE"
  ENV_FILE="$STAGING_DIR/.env"
  set_env_value WATCHTOWER_VERSION "$VERSION"
  set_env_value WATCHTOWER_DATA_DIR "$APP_DIR"
  if ! awk '/^NATS_AUTH_TOKEN=./ {found=1} END {exit !found}' "$ENV_FILE"; then
    set_env_value NATS_AUTH_TOKEN "$(random_hex)"
  fi
  if [[ "$MODE" == install ]]; then
    set_env_value CLICKHOUSE_DB "$CLICKHOUSE_DB"
    set_env_value SERVER_BASE_URL "$SERVER_BASE_URL"
    set_env_value HTTP_BIND_IP "$HTTP_BIND_IP"
    set_env_value NATS_BIND_IP "$NATS_BIND_IP"
    set_env_value NATS_CONFIG_FILE "$CONFIG_DIR/deploy/nats.conf"
    set_env_value TENANT_NOTIFY_KEY "${TENANT_NOTIFY_KEY:-$(random_hex)}"
    set_env_value JWT_SECRET "$JWT_SECRET"
    set_env_value CLICKHOUSE_PASSWORD "$CLICKHOUSE_PASSWORD"
    set_env_value NATS_AUTH_TOKEN "$NATS_AUTH_TOKEN"
    if ! grep -q 'ADMIN_INITIAL_PASSWORD_FILE:' "$STAGING_DIR/docker-compose.yaml"; then
      # Older release images only accept this value via their environment.
      set_env_value ADMIN_INITIAL_PASSWORD "$ADMIN_PASSWORD"
    fi
  fi
  RECOVERED_ENV_FILE="$STAGING_DIR/.env"
  UPGRADE_COMPOSE_FILE="$STAGING_DIR/docker-compose.yaml"
  STAGED_OVERRIDE="$STAGING_DIR/docker-compose.watchtower.yaml"
}


add_nats_san() {
  local host="$1" label='[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?'
  # OpenSSL checks IP syntax when encoding the extension. Never accept raw
  # extension syntax, URLs or ports from the command line.
  if [[ "$host" =~ ^[0-9.]+$ || "$host" =~ ^[a-fA-F0-9:]*:[a-fA-F0-9:]*:[a-fA-F0-9:]*$ ]]; then
    NATS_SANS+=("IP:$host")
  elif [[ ${#host} -le 253 && "$host" =~ ^$label(\.$label)*$ ]]; then
    NATS_SANS+=("DNS:$host")
  else
    die "--nats-san 只接受单个域名或 IP，不带协议或端口。"
  fi
}

set_tls_dest() {
  TLS_DEST="$APP_DIR/tls"
  if [[ -d "$TLS_DEST" && ! -f "$TLS_DEST/public/ca.crt" ]]; then
    TLS_DEST="$APP_DIR/tls/watchtower"
  fi
}

sign_tls_leaf() {
  local issuer="$1" ca="$2" key="$3" san="$4" output="$5"
  printf '%s\n' 'basicConstraints=critical,CA:FALSE' 'keyUsage=critical,digitalSignature' 'extendedKeyUsage=serverAuth' "subjectAltName=$san" > "$issuer/server.ext"
  openssl x509 -req -in "$issuer/server.csr" -CA "$ca" -CAkey "$key" -passin pass: \
    -CAserial "$issuer/serial" -CAcreateserial -extfile "$issuer/server.ext" -days "$TLS_VALIDITY_DAYS" -sha256 -out "$output" >/dev/null 2>&1 || \
    die "签发证书失败，请检查安装 CA 和证书中的域名或 IP。"
}

nats_cert_covers() {
  local cert="$1" entry="$2" check=-verify_hostname
  if [[ "$entry" == IP:* ]]; then check=-verify_ip; fi
  openssl verify -trusted "$TLS_DEST/public/ca.crt" -purpose sslserver "$check" "${entry#*:}" "$cert" >/dev/null 2>&1
}

# Extend only the installer-managed broker leaf. No release download, private
# key rotation or changes to the Web identity or the running containers.
update_nats_cert() {
  [[ ${#NATS_SANS[@]} -gt 0 ]] || die "nats-cert 需要 --nats-san 域名或 IP。"
  set_tls_dest
  local dir="$TLS_DEST/nats" ca="$TLS_DEST/public/ca.crt" key="$TLS_DEST/issuer/ca.key"
  local cert="$dir/server.crt" san entry changed=0
  if [[ ! -f "$key" || ! -f "$cert" || -L "$cert" || ! -f "$dir/server.key" ]] ||
      ! grep -qFx '  cert_file: /etc/nats/watchtower-tls/server.crt' "$dir/tls.conf"; then
    die "未找到安装器管理的 NATS TLS 证书和安装 CA。"
  fi
  nats_cert_covers "$cert" DNS:watchtower-nats || die "现有 NATS 证书未通过安装 CA 校验。"
  san="$(openssl x509 -in "$cert" -noout -ext subjectAltName | sed '1d;s/IP Address:/IP:/g' | tr -d '[:space:]')"
  local item='(DNS:[a-zA-Z0-9.-]+|IP:[0-9a-fA-F:.]+)'
  [[ "$san" =~ ^$item(,$item)*$ ]] || die "无法安全保留已有 NATS 证书中的地址。"
  for entry in "${NATS_SANS[@]}"; do
    if ! nats_cert_covers "$cert" "$entry"; then
      san+=",$entry"
      changed=1
    fi
  done
  if [[ "$changed" == 0 ]]; then info "现有 NATS 证书已覆盖指定地址。"; return; fi

  STAGING_DIR="$(mktemp -d "$dir/.cert.XXXXXXXX")"
  trap cleanup_upgrade_files EXIT
  openssl x509 -in "$cert" -pubkey -noout > "$STAGING_DIR/cert.pub"
  openssl pkey -in "$dir/server.key" -passin pass: -pubout > "$STAGING_DIR/key.pub"
  cmp -s "$STAGING_DIR/cert.pub" "$STAGING_DIR/key.pub" || die "NATS 证书和私钥不匹配。"
  openssl x509 -in "$cert" -x509toreq -signkey "$dir/server.key" -passin pass: -out "$STAGING_DIR/server.csr" || die "无法使用现有 NATS 私钥生成证书请求。"
  sign_tls_leaf "$STAGING_DIR" "$ca" "$key" "$san" "$STAGING_DIR/server.crt"
  for entry in DNS:watchtower-nats "${NATS_SANS[@]}"; do
    nats_cert_covers "$STAGING_DIR/server.crt" "$entry" || die "新 NATS 证书校验失败。"
  done
  chmod 0644 "$STAGING_DIR/server.crt"
  mv -f "$STAGING_DIR/server.crt" "$cert"
  info "已更新 ${cert}，请向 watchtower-nats 发送 HUP 以加载证书。"
}

# Manage only releases whose verified frontend image expects TLS mounts. Keep
# the installation CA outside the web and NATS containers.
prepare_tls() {
  local authority host san name address component dir leaf_san
  if ! grep -q '/etc/nginx/watchtower-tls' "$STAGING_DIR/release/docker-compose.yaml"; then
    [[ "$MODE" != install || "$INSECURE_HTTP" == 1 ]] || die "所选旧版本不支持默认 HTTPS，请选择支持 TLS 的版本或显式传入 --insecure-http。"
    return
  fi
  TLS_RELEASE=1
  set_tls_dest
  if [[ -e "$TLS_DEST/public/ca.crt" ]]; then
    [[ ${#NATS_SANS[@]} == 0 ]] || die "已有安装 CA，请使用 nats-cert --nats-san 补充地址。"
    TLS_MATERIAL="$TLS_DEST"
    for name in public/ca.crt web/server.crt web/server.key nats/server.crt nats/server.key nats/tls.conf; do
      [[ -s "$TLS_MATERIAL/$name" ]] || die "已有 TLS 配置缺少 $name。"
    done
    [[ -z "$TLS_CERT" && -z "$TLS_KEY" ]] || die "请在已有安装的 tls/web 中轮换证书和私钥。"
    if [[ -e "$TLS_MATERIAL/web/plain-http.conf" ]]; then INSECURE_HTTP=1; fi
    [[ "$INSECURE_HTTP" == 0 || -f "$TLS_MATERIAL/web/plain-http.conf" ]] || die "--insecure-http 仅用于新安装。"
  else
    [[ ! -e "$TLS_DEST" && ! -L "$TLS_DEST" ]] || die "无法生成证书：$TLS_DEST 已存在。"
    TLS_MATERIAL="$STAGING_DIR/tls"
    install -d -m 0700 "$TLS_MATERIAL" "$STAGING_DIR/issuer"
    install -d -m 0755 "$TLS_MATERIAL/web" "$TLS_MATERIAL/nats" "$TLS_MATERIAL/public"
    if [[ -n "$SERVER_BASE_URL" ]]; then
      [[ "$SERVER_BASE_URL" == https://* || ( "$INSECURE_HTTP" == 1 && "$SERVER_BASE_URL" == http://* ) ]] || die "--server-base-url 必须使用 HTTPS。"
      authority="${SERVER_BASE_URL#*://}"
      authority="${authority%%/*}"
      if [[ "$authority" =~ ^\[([a-fA-F0-9:]+)\](:[0-9]+)?$ ]]; then host="${BASH_REMATCH[1]}"
      elif [[ "$authority" =~ ^([a-zA-Z0-9.-]+)(:[0-9]+)?$ ]]; then host="${BASH_REMATCH[1]}"
      else die "--server-base-url 主机名无效。"; fi
    else
      host="$(hostname -f 2>/dev/null || hostname)"
    fi
    [[ "$host" =~ ^[a-zA-Z0-9.:-]+$ ]] || die "请使用 --server-base-url 指定探针可达的服务器地址。"
    san="DNS:watchtower-nats,DNS:localhost,IP:127.0.0.1,IP:::1"
    if [[ "$host" == *:* || "$host" =~ ^[0-9.]+$ ]]; then san+=",IP:$host"; else san+=",DNS:$host"; fi
    for address in $(hostname -I 2>/dev/null || true); do
      if [[ "$address" =~ ^[0-9.]+$ || "$address" =~ ^[0-9a-fA-F:]*:[0-9a-fA-F:]*$ ]]; then san+=",IP:$address"; fi
    done
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -sha256 -days "$TLS_VALIDITY_DAYS" \
      -subj '/CN=WatchTower Install CA' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' \
      -keyout "$STAGING_DIR/issuer/ca.key" -out "$TLS_MATERIAL/public/ca.crt" >/dev/null 2>&1 || die "无法生成安装 CA。"
    for component in web nats; do
      dir="$TLS_MATERIAL/$component"
      if [[ "$component" == web && ( -n "$TLS_CERT" || -n "$TLS_KEY" ) ]]; then
        [[ -r "$TLS_CERT" && -r "$TLS_KEY" ]] || die "请同时提供可读的 --tls-cert 与 --tls-key。"
        openssl x509 -in "$TLS_CERT" -pubkey -noout > "$STAGING_DIR/issuer/cert.pub" || die "无法读取 Web 证书。"
        openssl pkey -in "$TLS_KEY" -passin pass: -pubout > "$STAGING_DIR/issuer/key.pub" || die "无法读取 Web 私钥。"
        cmp -s "$STAGING_DIR/issuer/cert.pub" "$STAGING_DIR/issuer/key.pub" || die "Web 证书和私钥不匹配。"
        install -m 0644 "$TLS_CERT" "$dir/server.crt"
        install -m 0600 "$TLS_KEY" "$dir/server.key"
      else
        openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -subj "/CN=$host" \
          -keyout "$dir/server.key" -out "$STAGING_DIR/issuer/server.csr" >/dev/null 2>&1 || die "无法为 $component 生成证书请求。"
        leaf_san="$san"
        if [[ "$component" == nats && ${#NATS_SANS[@]} -gt 0 ]]; then
          for address in "${NATS_SANS[@]}"; do leaf_san+=",$address"; done
        fi
        sign_tls_leaf "$STAGING_DIR/issuer" "$TLS_MATERIAL/public/ca.crt" "$STAGING_DIR/issuer/ca.key" "$leaf_san" "$dir/server.crt"
      fi
      chmod 0644 "$dir/server.crt"
      chmod 0600 "$dir/server.key"
    done
    chmod 0644 "$TLS_MATERIAL/public/ca.crt"
    if [[ "$INSECURE_HTTP" == 1 ]]; then
      printf '%s\n' "set \$watchtower_plain_http 1;" > "$TLS_MATERIAL/web/plain-http.conf"
      printf '%s\n' '# --insecure-http' > "$TLS_MATERIAL/nats/tls.conf"
    else
      cat > "$TLS_MATERIAL/nats/tls.conf" <<'EOF'
tls {
  cert_file: /etc/nats/watchtower-tls/server.crt
  key_file: /etc/nats/watchtower-tls/server.key
  min_version: "1.3"
}
EOF
    fi
    chmod 0644 "$TLS_MATERIAL/nats/tls.conf"
    [[ ! -f "$TLS_MATERIAL/web/plain-http.conf" ]] || chmod 0644 "$TLS_MATERIAL/web/plain-http.conf"
    install -d -m 0700 "$TLS_MATERIAL/issuer"
    install -m 0600 "$STAGING_DIR/issuer/ca.key" "$TLS_MATERIAL/issuer/ca.key"
    chown 101:101 "$TLS_MATERIAL/web/server.key"
    chown 10001:10001 "$TLS_MATERIAL/nats/server.key"
  fi
  if grep -q 'include ./watchtower-tls/tls.conf' "$STAGING_DIR/deploy/nats.conf"; then
    if [[ "$INSECURE_HTTP" != 1 ]]; then NATS_TRANSPORT=tls; fi
  elif [[ "$MODE" == install ]]; then
    die "版本的 NATS 配置缺少 TLS include。"
  fi
  if [[ "$MODE" == install ]]; then
    set_env_value NATS_SCHEME "$NATS_TRANSPORT"
    if [[ "$NATS_TRANSPORT" == tls ]]; then
      set_env_value WATCHTOWER_NATS_CA_FILE /app/tls/ca.crt
    else
      set_env_value WATCHTOWER_NATS_CA_FILE ""
    fi
  fi
}

# The original Compose remains customer-owned. Merge by container target to add only
# required runtime paths and migrate the two official application images.
write_managed_override() {
  local output="$1" files="$2" quoted_app quoted_files
  local monitor_mount="" monitor_service="" monitor_volume="" tls_server_mount="" tls_fe="" tls_nats_mount="" tls_server_env=""
  quoted_app="${APP_DIR//\'/\'\'}"
  quoted_files="${files//\'/\'\'}"
  if grep -q '^  watchtower-docker-proxy:$' "$STAGING_DIR/release/docker-compose.yaml"; then
    monitor_mount='      - monitor-run:/run/watchtower-monitor:ro'
    monitor_volume=$'volumes:\n  monitor-run:\n  docker-proxy-run:'
    # Replace legacy collector volumes as a group, including any old engine socket.
    monitor_service="$(awk '/^  watchtower-(docker-proxy|container-monitor):$/ { selected=1; print $0 " !override"; next }
      /^[^ ]|^  [^ ]/ { selected=0 }
      selected { print }' "$STAGING_DIR/release/docker-compose.yaml")"
  fi
  if [[ "$TLS_RELEASE" == 1 ]]; then
    local tls_dir="${TLS_MATERIAL//\'/\'\'}"
    tls_server_mount="      - '${tls_dir}/public:/app/tls:ro'"
    tls_nats_mount="      - '${tls_dir}/nats:/etc/nats/watchtower-tls:ro'"
    tls_fe="    ports:
      - \"\${HTTP_BIND_IP:-0.0.0.0}:443:443\"
    volumes:
      - '${tls_dir}/web:/etc/nginx/watchtower-tls:ro'"
    if [[ "$NATS_TRANSPORT" == tls ]]; then
      tls_server_env="      NATS_CA_FILE: /app/tls/ca.crt"
    elif [[ "$MODE" == install || -f "$TLS_MATERIAL/web/plain-http.conf" ]]; then
      tls_server_env='      NATS_CA_FILE: ""'
    fi
    tls_server_env+=$'\n      WATCHTOWER_TLS_CA_FILE: /app/tls/ca.crt'
  fi
  local server_image frontend_image nats_image clickhouse_image
  server_image="$(release_image watchtower-server)"
  frontend_image="$(release_image watchtower-fe)"
  nats_image="$(release_image watchtower-nats)"
  clickhouse_image="$(release_image watchtower-clickhouse)"
  cat > "$output" <<EOF
services:
  watchtower-server:
    image: ${server_image}
    environment:
      PROBER_BOOTSTRAP_ARCHIVE: /app/bootstrap/prober-signed.tar.gz
      NATS_AUTH_OUTPUT: /app/nats-auth/authorization.conf
      NATS_URL: ${NATS_TRANSPORT}://watchtower-server:\${NATS_AUTH_TOKEN:?Missing NATS_AUTH_TOKEN}@watchtower-nats:4222
${tls_server_env}
      NATS_PROBE_AUTH: "1"
      WATCHTOWER_PROBE_NATS_TRUST: \${WATCHTOWER_PROBE_NATS_TRUST:-auto}
      NATS_REQUIRE_PROBE_SUBJECTS: "1"
    volumes:
${monitor_mount}
${tls_server_mount}
      - type: bind
        source: '${quoted_app}/nats-auth'
        target: /app/nats-auth
      - type: bind
        source: '${quoted_files}/bootstrap/prober-signed.tar.gz'
        target: /app/bootstrap/prober-signed.tar.gz
        read_only: true
${monitor_service}
  watchtower-fe:
    image: ${frontend_image}
${tls_fe}
  watchtower-clickhouse:
    image: ${clickhouse_image}
  watchtower-nats:
    image: ${nats_image}
    user: '10001:10001'
    environment:
      NATS_AUTH_TOKEN: \${NATS_AUTH_TOKEN:?Missing NATS_AUTH_TOKEN}
    entrypoint: ['/bin/sh', '/usr/local/bin/nats-entrypoint.sh']
    command: ['nats-server', '--config', '/etc/nats/nats.conf']
    volumes:
${tls_nats_mount}
      - type: bind
        source: '${quoted_files}/deploy/nats.conf'
        target: /etc/nats/nats.conf
        read_only: true
      - type: bind
        source: '${quoted_files}/deploy/nats-entrypoint.sh'
        target: /usr/local/bin/nats-entrypoint.sh
        read_only: true
      - type: bind
        source: '${quoted_app}/nats-auth'
        target: /etc/nats/auth
        read_only: true
${monitor_volume}
EOF
}

select_mode() {
  [[ -n "$MODE" ]] && return
  if [[ -f "$CONFIG_DIR/docker-compose.yaml" ]]; then MODE=upgrade; else MODE=install; fi
}

discover_existing_deployment() {
  local ids id records project directory config source found_project="" found_directory=""
  local containers=()
  command -v docker >/dev/null 2>&1 || return 0
  # A running server identifies the live deployment; ignore partially created replacements.
  ids="$(docker ps --quiet --filter label=com.docker.compose.service=watchtower-server 2>/dev/null)" || return 0
  while IFS= read -r id; do
    [[ -n "$id" ]] && containers+=("$id")
  done <<< "$ids"
  [[ "${#containers[@]}" -gt 0 ]] || return 0
  records="$(docker inspect --type container --format \
    '{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.project.working_dir"}}|{{index .Config.Labels "com.docker.compose.project.config_files"}}|{{range .Mounts}}{{if eq .Destination "/app/data"}}{{.Source}}{{end}}{{end}}' \
    "${containers[@]}")" || die "无法识别现有 WatchTower 部署。"
  while IFS='|' read -r project directory config source; do
    [[ "$source" == "${APP_DIR%/}/server/data" ]] || continue
    [[ "$project" =~ ^[a-z0-9][a-z0-9_-]*$ && "$directory" == /* ]] || die "现有部署的 Compose 标签无效。"
    [[ "$config" == "$directory/docker-compose.yaml" || "$config" == "$directory/docker-compose.yaml,$directory/docker-compose.watchtower.yaml" ]] || \
      die "已有项目 ${project} 使用自定义或多个 Compose 文件，请使用其原有配置升级：${config}"
    [[ -f "$directory/docker-compose.yaml" && -r "$directory/docker-compose.yaml" ]] || die "找到了项目 ${project}，但其原 Compose 文件缺失或不可读：${config}"
    [[ -z "$found_project" || ( "$found_project" == "$project" && "$found_directory" == "$directory" ) ]] || \
      die "多个运行中的 WatchTower 项目共用 ${APP_DIR}/server/data，请先排查重复部署。"
    found_project="$project"
    found_directory="$directory"
  done <<< "$records"
  [[ -n "$found_project" ]] || return 0
  [[ "$MODE" != install ]] || die "${APP_DIR} 的数据已由项目 ${found_project} 使用，请执行 upgrade。"
  [[ -z "${COMPOSE_PROJECT_NAME:-}" || "$COMPOSE_PROJECT_NAME" == "$found_project" ]] || \
    die "COMPOSE_PROJECT_NAME 与现有项目 ${found_project} 不一致。"
  [[ -z "${COMPOSE_FILE:-}" || "$COMPOSE_FILE" == "$found_directory/docker-compose.yaml" ]] || \
    die "COMPOSE_FILE 与现有项目的配置不一致：${found_directory}/docker-compose.yaml"
  CONFIG_DIR="$found_directory"
  EXISTING_PROJECT="$found_project"
  export COMPOSE_PROJECT_NAME="$found_project"
  export COMPOSE_FILE="$CONFIG_DIR/docker-compose.yaml"
  info "复用现有项目 ${found_project}：配置目录 ${CONFIG_DIR}，数据目录 ${APP_DIR}。"
}

compose() {
  # Staged Compose files still describe paths relative to the installed project.
  local args=(compose --project-directory "$CONFIG_DIR")
  [[ -z "$RECOVERED_ENV_FILE" ]] || args+=(--env-file "$RECOVERED_ENV_FILE")
  args+=(-f "${UPGRADE_COMPOSE_FILE:-$CONFIG_DIR/docker-compose.yaml}")
  if [[ -n "$STAGED_OVERRIDE" ]]; then
    args+=(-f "$STAGED_OVERRIDE")
  elif [[ -f "$CONFIG_DIR/docker-compose.watchtower.yaml" ]]; then
    args+=(-f "$CONFIG_DIR/docker-compose.watchtower.yaml")
  fi
  docker "${args[@]}" "$@"
}

cleanup_upgrade_files() {
  [[ -z "$BOOTSTRAP_PASSWORD_PATH" ]] || rm -f -- "$BOOTSTRAP_PASSWORD_PATH"
  [[ -z "$NATS_AUTH_CANDIDATE" ]] || rm -f "$NATS_AUTH_CANDIDATE"
  [[ "$DEPLOYMENT_COMMITTED" == 0 ]] || rollback_deployment
  [[ "$NATS_DATA_MIGRATED" == 0 ]] || restore_nats_data_ownership
  [[ -z "$RECOVERED_ENV_FILE" ]] || rm -f "$RECOVERED_ENV_FILE"
  [[ -z "$UPGRADE_COMPOSE_FILE" ]] || rm -f "$UPGRADE_COMPOSE_FILE"
  [[ -z "$STAGING_DIR" ]] || rm -rf "$STAGING_DIR"
}

prepare_upgrade_compose() {
  [[ "$MODE" == upgrade && "$REFRESH_COMPOSE" != 1 ]] || return 0
  [[ -f "$CONFIG_DIR/docker-compose.yaml" && -r "$CONFIG_DIR/docker-compose.yaml" ]] || \
    die "升级需要可读取的原 docker-compose.yaml：${CONFIG_DIR}"
  UPGRADE_COMPOSE_FILE="$(mktemp "$CONFIG_DIR/.compose.upgrade.XXXXXX")"
  trap cleanup_upgrade_files EXIT
  # Legacy Compose hardcodes :latest. Change only literal tags on the two
  # WatchTower images; retain the other settings, including inline credentials.
  awk -v version="$VERSION" '
    {
      if (match($0, /^[[:space:]]*image:[[:space:]]*[\042\047]?(harbor\.mulang\.tech:8443|harbor\.fung\.tel)\/(watchtower|watchtower-public)\/watchtower-(server|fe):/)) {
        prefix = substr($0, 1, RLENGTH)
        rest = substr($0, RLENGTH + 1)
        if (match(rest, /^(latest|v?[0-9]+\.[0-9]+\.[0-9]+)/)) {
          suffix = substr(rest, RLENGTH + 1)
          if (suffix ~ /^[\042\047]?[[:space:]]*(#.*)?$/)
            $0 = prefix version suffix
        }
      }
      print
    }
  ' "$CONFIG_DIR/docker-compose.yaml" > "$UPGRADE_COMPOSE_FILE"
  if cmp -s "$CONFIG_DIR/docker-compose.yaml" "$UPGRADE_COMPOSE_FILE"; then
    rm -f "$UPGRADE_COMPOSE_FILE"
    UPGRADE_COMPOSE_FILE=""
  fi
}

append_recovered_env() {
  local key="$1" value="$2"
  [[ "$key" =~ ^[A-Z][A-Z0-9_]*$ ]] || die "旧容器包含无法恢复的配置项名称。"
  [[ "$RECOVERED_ENV_KEYS" != *"|${key}|"* ]] || return 0
  [[ "$value" != *$'\n'* && "$value" != *$'\r'* ]] || die "旧容器的 ${key} 包含换行，无法自动恢复。"
  # Compose dotenv double quotes: escape backslashes/quotes and literal dollar signs.
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//\$/\$\$}"
  printf '%s="%s"\n' "$key" "$value" >> "$RECOVERED_ENV_FILE"
  RECOVERED_ENV_KEYS+="${key}|"
}

recover_container_env() {
  local service="$1" ids id values line key value template address published target
  local containers=()
  ids="$(docker ps --quiet --filter "label=com.docker.compose.project=${EXISTING_PROJECT}" \
    --filter "label=com.docker.compose.service=${service}")" || die "无法查找旧项目的 ${service} 容器。"
  while IFS= read -r id; do
    [[ -n "$id" ]] && containers+=("$id")
  done <<< "$ids"
  [[ "${#containers[@]}" -gt 0 ]] || return 0
  [[ "${#containers[@]}" == 1 ]] || die "旧项目包含多个 ${service} 容器，无法唯一确定运行配置。"
  # Docker Go-template variables must remain literal here.
  # shellcheck disable=SC2016
  template='{{range .Config.Env}}{{$key := index (split . "=") 0}}{{if or'
  for key in CLICKHOUSE_HOST CLICKHOUSE_USER CLICKHOUSE_PASSWORD CLICKHOUSE_DB JWT_SECRET \
    NATS_URL NATS_AUTH_TOKEN NATS_PROBE_AUTH NATS_REQUIRE_PROBE_SUBJECTS \
    SERVER_BASE_URL DOWNLOAD_BASE_URL REDIS_HOST REDIS_PASSWORD \
    CONFIG_FILE LISTEN_ADDR LICENSE_CERT_FILE LICENSE_CA_FILE; do
    template+=" (eq \$key \"${key}\")"
  done
  template+='}}{{if or (gt (len (split . "\n")) 1) (gt (len (split . "\r")) 1)}}{{println "@invalid"}}{{else}}{{println .}}{{end}}{{end}}{{end}}'
  # shellcheck disable=SC2016
  template+='{{range $port, $bindings := .NetworkSettings.Ports}}{{range $bindings}}@bind|{{.HostIp}}|{{.HostPort}}|{{$port}}{{println}}{{end}}{{end}}'
  values="$(docker inspect --type container --format "$template" "${containers[0]}" 2>/dev/null)" || \
    die "无法读取旧 ${service} 的运行配置。"
  while IFS= read -r line; do
    [[ -n "$line" ]] || continue
    [[ "$line" != '@invalid' ]] || die "旧容器配置包含多行值，无法安全自动恢复。"
    if [[ "$line" == '@bind|'* ]]; then
      IFS='|' read -r key address published target <<< "$line"
      # Preserve existing IPv4 exposure; the usual Docker dual-stack entry has :: too.
      [[ "$address" != *:* ]] || continue
      if [[ "$service" == watchtower-fe && "$published" == 80 && "$target" == 80/tcp ]]; then
        append_recovered_env HTTP_BIND_IP "${address:-0.0.0.0}"
      elif [[ "$service" == watchtower-nats && "$published" == 4222 && "$target" == 4222/tcp ]]; then
        append_recovered_env NATS_BIND_IP "${address:-0.0.0.0}"
      fi
      continue
    fi
    key="${line%%=*}"
    value="${line#*=}"
    append_recovered_env "$key" "$value"
    if [[ "$key" == NATS_URL && "$value" =~ ^nats://watchtower-server:([0-9a-fA-F]+)@ ]]; then
      append_recovered_env NATS_AUTH_TOKEN "${BASH_REMATCH[1]}"
    fi
  done <<< "$values"
}

prepare_upgrade_env() {
  local diagnostics
  [[ "$MODE" == upgrade ]] || return 0
  [[ -f "$CONFIG_DIR/docker-compose.yaml" && -r "$CONFIG_DIR/docker-compose.yaml" ]] || \
    die "升级需要可读取的原 docker-compose.yaml：${CONFIG_DIR}"
  if [[ -e "$CONFIG_DIR/.env" || -L "$CONFIG_DIR/.env" ]]; then
    [[ -f "$CONFIG_DIR/.env" && -r "$CONFIG_DIR/.env" ]] || die "原 .env 存在但不可读取，请修复其权限。"
    return 0
  fi
  RECOVERED_ENV_FILE="$(mktemp "$CONFIG_DIR/.env.recover.XXXXXX")"
  trap cleanup_upgrade_files EXIT
  RECOVERED_ENV_KEYS='|'
  append_recovered_env WATCHTOWER_VERSION "$VERSION"
  if [[ -n "$EXISTING_PROJECT" ]]; then
    append_recovered_env COMPOSE_PROJECT_NAME "$EXISTING_PROJECT"
    # The working server is authoritative; dependencies only fill absent keys.
    recover_container_env watchtower-server
    recover_container_env watchtower-clickhouse
    recover_container_env watchtower-nats
    recover_container_env watchtower-redis
    recover_container_env watchtower-fe
  fi
  append_recovered_env NATS_AUTH_TOKEN "$(random_hex)"
  if ! diagnostics="$(cd "$CONFIG_DIR" && compose config --quiet 2>&1)"; then
    die "原 Compose 所需配置未能从旧容器完整恢复；未保存恢复文件或重建容器。"
  fi
  # Compose only warns for unset ${VAR}; accepting that could erase credentials.
  [[ "$diagnostics" != *'variable is not set'* && "$diagnostics" != *'Defaulting to a blank string'* ]] || \
    die "原 Compose 仍有未恢复的环境变量；未保存恢复文件或重建容器。"
  info "原目录缺少 .env，已准备原运行配置并通过 Compose 校验。"
}

# Read only the project name and published ports from Compose's normalized YAML.
# The full config includes runtime secrets, so never print it or write it to logs.
compose_port_metadata() {
  compose config 2>/dev/null | awk '
    function clean(value) {
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", value)
      gsub(/^[\042\047]|[\042\047]$/, "", value)
      return value
    }
    function emit() {
      if (published != "")
        print service "|" (address == "" ? "0.0.0.0" : address) "|" published "|" (protocol == "" ? "tcp" : protocol)
      published = address = protocol = ""
    }
    /^name:/ { print "@project|" clean(substr($0, 6)) }
    /^[^[:space:]]/ { emit(); ports = 0; services = ($0 == "services:") }
    services && /^  [^[:space:]].*:$/ {
      emit(); ports = 0; service = clean(substr($0, 3, length($0) - 3))
    }
    services && /^    ports:/ { ports = 1; next }
    ports && /^    [^[:space:]]/ { emit(); ports = 0 }
    ports && /^      -/ { emit() }
    ports {
      line = $0
      sub(/^[[:space:]]*(-[[:space:]]*)?/, "", line)
      key = line; sub(/:.*/, "", key)
      value = line; sub(/^[^:]*:/, "", value); value = clean(value)
      if (key == "published") published = value
      if (key == "host_ip") address = value
      if (key == "protocol") protocol = value
    }
    END { emit() }
  '
}

bind_addresses_overlap() {
  [[ "$1" == "$2" || "$1" == '0.0.0.0' || "$2" == '0.0.0.0' ||
     "$1" == '::' || "$2" == '::' || "$1" == '*' || "$2" == '*' ]]
}

check_published_ports() {
  local metadata project="" ids bindings="" id service address port protocol
  local owner_id owner_name owner_project owner_service owner_address owner_port owner_protocol
  local owned conflict=0 listeners listener_address
  local containers=()
  metadata="$(compose_port_metadata)" || die "无法校验 Compose 配置。"
  while IFS='|' read -r service address port protocol; do
    [[ "$service" == '@project' ]] && project="$address"
  done <<< "$metadata"
  [[ -n "$project" ]] || die "无法确定 Compose 项目名称。"
  info "Compose 项目：${project}"
  ids="$(docker ps --quiet)" || die "无法读取运行中的容器。"
  while IFS= read -r id; do
    [[ -n "$id" ]] && containers+=("$id")
  done <<< "$ids"
  if [[ "${#containers[@]}" -gt 0 ]]; then
    bindings="$(docker inspect --type container --format \
      '{{range $port, $bindings := .NetworkSettings.Ports}}{{range $bindings}}{{$.Id}}|{{$.Name}}|{{index $.Config.Labels "com.docker.compose.project"}}|{{index $.Config.Labels "com.docker.compose.service"}}|{{.HostIp}}|{{.HostPort}}|{{$port}}{{println}}{{end}}{{end}}{{range .Mounts}}@mount|{{$.Name}}|{{index $.Config.Labels "com.docker.compose.project"}}|{{index $.Config.Labels "com.docker.compose.service"}}|{{.Source}}|{{.Destination}}|{{.Type}}{{println}}{{end}}' \
      "${containers[@]}")" || die "无法检查容器端口占用。"
  fi
  while IFS='|' read -r owner_id owner_name owner_project owner_service owner_address owner_port owner_protocol; do
    [[ "$owner_id" == '@mount' && "$owner_project" != "$project" ]] || continue
    case "$owner_address" in
      "$APP_DIR/server/data"|"$APP_DIR/clickhouse/data"|"$APP_DIR/nats/data")
        warn "数据目录冲突：${owner_name#/}（项目 ${owner_project:-无}）正在使用 ${owner_address}，与当前项目 ${project} 重叠。"
        conflict=1 ;;
    esac
  done <<< "$bindings"
  while IFS='|' read -r service address port protocol; do
    # Dynamic ports and published ranges remain subject to Docker's allocation.
    [[ "$service" != '@project' && "$port" =~ ^[0-9]+$ && "$port" != 0 ]] || continue
    owned=0
    while IFS='|' read -r owner_id owner_name owner_project owner_service owner_address owner_port owner_protocol; do
      [[ -n "$owner_id" && "$port" == "$owner_port" && "$protocol" == "${owner_protocol##*/}" ]] || continue
      bind_addresses_overlap "$address" "$owner_address" || continue
      if [[ "$project" == "$owner_project" && "$service" == "$owner_service" ]]; then
        owned=1
        continue
      fi
      warn "端口冲突：${service} 需要 ${address}:${port}/${protocol}，已被容器 ${owner_name#/} 占用（Compose 项目：${owner_project:-无}，服务：${owner_service:-无}）。"
      conflict=1
    done <<< "$bindings"
    # Docker may have no published-port record for a host process or host-network container.
    if [[ "$owned" == 0 && "$protocol" == tcp ]] && command -v ss >/dev/null 2>&1; then
      listeners="$(ss -H -ltn "sport = :${port}")" || die "无法检查宿主机监听端口 ${port}。"
      while IFS= read -r listener_address; do
        [[ -n "$listener_address" ]] || continue
        listener_address="${listener_address%:*}"
        listener_address="${listener_address#[}"
        listener_address="${listener_address%]}"
        if bind_addresses_overlap "$address" "$listener_address"; then
          warn "宿主机 ${listener_address}:${port}/tcp 已在监听；可用 ss -ltnp 'sport = :${port}' 确认占用进程。"
          conflict=1
        fi
      done < <(printf '%s\n' "$listeners" | awk '{print $4}')
    fi
  done <<< "$metadata"
  [[ "$conflict" == 0 ]] || die "部署冲突检查失败，尚未拉取镜像或启动新容器。请先确认并停止重复实例；原部署必须使用原 Compose 文件、.env 和 COMPOSE_PROJECT_NAME。"
}

check_backend_credentials() {
  local status=0
  # Use the service's effective environment, including legacy inline values.
  # Override the application entrypoint; no dependencies or application code run.
  # shellcheck disable=SC2016 # Expand secrets only inside the temporary container.
  compose run --rm --no-deps -T --entrypoint /bin/sh watchtower-server -ec '
    LC_ALL=C
    export LC_ALL
    jwt=${JWT_SECRET-}
    [ "${#jwt}" -ge 32 ] || exit 21
    case "$jwt" in
      *[cC][hH][aA][nN][gG][eE]-[mM][eE]*) exit 21 ;;
    esac
    password=${CLICKHOUSE_PASSWORD-}
    [ "$password" != watchtower123 ] || exit 22
    # Match Go strings.TrimSpace, including its non-ASCII Unicode whitespace.
    unicode_spaces=$(printf "\302\205 \302\240 \341\232\200 \342\200\200 \342\200\201 \342\200\202 \342\200\203 \342\200\204 \342\200\205 \342\200\206 \342\200\207 \342\200\210 \342\200\211 \342\200\212 \342\200\250 \342\200\251 \342\200\257 \342\201\237 \343\200\200")
    while [ -n "$password" ]; do
      case "$password" in
        [[:space:]]*) password=${password#?}; continue ;;
      esac
      previous=$password
      for space in $unicode_spaces; do
        case "$password" in
          "$space"*) password=${password#"$space"}; break ;;
        esac
      done
      [ "$password" != "$previous" ] || break
    done
    [ -n "$password" ] || exit 22
  ' >/dev/null 2>&1 || status=$?
  case "$status" in
    0) return 0 ;;
    21) die "后端凭据预检失败：JWT_SECRET 至少需要 32 字节且不能包含 change-me（不区分大小写）。请先轮换 JWT 密钥，并确认真实数据库与应用使用相同的非默认密码，再升级；尚未重建服务容器。" ;;
    22) die "后端凭据预检失败：CLICKHOUSE_PASSWORD 不能全为空白或使用旧默认密码。请先同步更新真实数据库与应用凭据，并确认 JWT 密钥合格，再升级；尚未重建服务容器。" ;;
    *) die "无法完成后端凭据预检（退出码 ${status}）；尚未重建服务容器。请检查 Docker 是否能够运行已拉取镜像的 /bin/sh。" ;;
  esac
}

find_original_nats_configuration() {
  [[ "$MODE" == upgrade ]] || return 0
  ORIGINAL_NATS_CONFIG="$(cd "$CONFIG_DIR" && compose config 2>/dev/null | awk '
    function clean(value) { gsub(/^[[:space:]]+|[[:space:]]+$/, "", value); gsub(/^[\042\047]|[\042\047]$/, "", value); return value }
    /^  watchtower-nats:$/ { selected=1; next }
    selected && /^  [^[:space:]]/ { selected=0 }
    selected && /^    volumes:/ { volumes=1; next }
    selected && volumes && /^    [^[:space:]]/ { volumes=0 }
    selected && volumes && /^[[:space:]]*source:/ { source=$0; sub(/^[[:space:]]*source:/,"",source); source=clean(source) }
    selected && volumes && /^[[:space:]]*target:[[:space:]]*\/etc\/nats\/nats.conf/ { print source }
  ')"
  ORIGINAL_NATS_CONFIG="${ORIGINAL_NATS_CONFIG:-$CONFIG_DIR/deploy/nats.conf}"
  [[ "$ORIGINAL_NATS_CONFIG" != *$'\n'* ]] || die "NATS 配置挂载不能唯一确定，原部署保持不变。"
  if [[ "$ORIGINAL_NATS_CONFIG" != "$CONFIG_DIR/deploy/nats.conf" ]]; then
    [[ -f "$ORIGINAL_NATS_CONFIG" && -r "$ORIGINAL_NATS_CONFIG" ]] || die "无法读取现有 NATS 配置，原部署保持不变。"
  fi
}

prepare_nats_configuration() {
  [[ "$MODE" == upgrade && -f "$ORIGINAL_NATS_CONFIG" ]] || return 0
  # Preserve ports, JetStream, TLS and other customer settings. Replace only the
  # old inline authorization block with the automatically maintained include.
  awk '
    function scan(text, i,c,escaped) {
      for (i=1;i<=length(text);i++) {
        c=substr(text,i,1)
        if (quoted) {
          if (escaped) escaped=0
          else if (c=="\\") escaped=1
          else if(c=="\"") quoted=0
        } else {
          if(c=="#") break
          if(c=="\"") quoted=1
          else if(c=="{") depth++
          else if(c=="}") depth--
        }
        if(started && depth==0 && !quoted) {
          if(substr(text,i+1) !~ /^[[:space:]]*(#.*)?$/) invalid=1
          skipping=0; return
        }
        if(depth>0) started=1
      }
    }
    /^[[:space:]]*include[[:space:]]+"?(\.\/auth|\/etc\/nats\/auth)\/authorization\.conf/ {
      if(included) { invalid=1; next }
      included=1; print "include ./auth/authorization.conf"; next
    }
    !skipping && /^[[:space:]]*authorization[[:space:]]*[:=]?[[:space:]]*\{/ {
      if(included || replaced) { invalid=1; next }
      print "include ./auth/authorization.conf"
      included=replaced=1; skipping=1; started=0; depth=0; quoted=0
      text=$0; sub(/^[^{]*/,"",text); scan(text); next
    }
    skipping { scan($0); next }
    { print }
    END {
      if(skipping || invalid) exit 1
      if(!included) print "include ./auth/authorization.conf"
    }
  ' "$ORIGINAL_NATS_CONFIG" > "$STAGING_DIR/deploy/nats.conf" || die "现有 NATS 授权配置无法安全自动迁移，原部署保持不变。"
}

prepare_runtime_directories() {
  install -d -m 0700 "$APP_DIR/server/data" "$APP_DIR/nats/data" "$APP_DIR/nats/logs" "$APP_DIR/nats-auth"
  [[ -d "$APP_DIR/clickhouse/data" ]] || install -d -m 0755 "$APP_DIR/clickhouse/data"
  [[ -d "$APP_DIR/clickhouse/logs" ]] || install -d -m 0755 "$APP_DIR/clickhouse/logs"
  if [[ ! -e "$APP_DIR/nats-auth/authorization.conf" ]]; then
    printf '%s\n' "authorization { users: [ { user: \"watchtower-server\", password: \$NATS_AUTH_TOKEN } ] }" > "$APP_DIR/nats-auth/authorization.conf"
    chmod 0600 "$APP_DIR/nats-auth/authorization.conf"
  fi
  chown -R 10001:10001 "$APP_DIR/server/data" "$APP_DIR/nats-auth"
  chmod 0700 "$APP_DIR/server/data" "$APP_DIR/nats-auth"
}

migrate_nats_data_ownership() {
  local record status=0 name owner
  # Resolve the real Compose mounts, including customer bind paths/named volumes.
  # Emit metadata before changing anything so rollback can restore the old uid.
  # shellcheck disable=SC2016
  record="$(compose run --rm --no-deps -T --user 0 --cap-add CHOWN --cap-add DAC_OVERRIDE --entrypoint /bin/sh watchtower-nats -ec '
    printf "data|%s\n" "$(stat -c %u:%g /data)"
    if [ -d /logs ]; then printf "logs|%s\n" "$(stat -c %u:%g /logs)"; fi
    chown -R 10001:10001 /data
    if [ -d /logs ]; then chown -R 10001:10001 /logs; fi
  ' 2>/dev/null)" || status=$?
  while IFS='|' read -r name owner; do
    [[ "$owner" =~ ^[0-9]+:[0-9]+$ ]] || continue
    if [[ "$name" == data ]]; then NATS_DATA_OWNER="$owner"; fi
    if [[ "$name" == logs ]]; then NATS_LOGS_OWNER="$owner"; fi
  done <<< "$record"
  [[ -z "$NATS_DATA_OWNER" ]] || NATS_DATA_MIGRATED=1
  [[ "$status" == 0 && -n "$NATS_DATA_OWNER" ]] || die "NATS 数据权限迁移失败（退出码 ${status}）。请检查 /data 和 /logs 的挂载及属主。"
}

prepare_legacy_nats_authorization() {
  local live="$APP_DIR/nats-auth/authorization.conf" snapshot="$STAGING_DIR/authorization.original"
  if [[ -n "$NATS_AUTH_CANDIDATE" ]]; then
    rm -f "$NATS_AUTH_CANDIDATE"
    NATS_AUTH_CANDIDATE=""
  fi
  [[ "$MODE" == upgrade && -f "$live" && ! -L "$live" ]] || return 0
  grep -Fxq ',' "$live" || return 0
  cp "$live" "$snapshot"
  # Before 4.4.16 the encoder ended each probe with a newline before appending
  # the next comma. Only migrate that generator's single-line JSON records.
  if ! awk '
    NR == 1 && $0 == "authorization { users: [ { user: \"watchtower-server\", password: $NATS_AUTH_TOKEN }," { expect="probe"; next }
    expect == "probe" && /^\{"password":.*,"permissions":\{.*,"user":"probe-[1-9][0-9]*"\}$/ { probes++; expect="separator"; next }
    expect == "separator" && $0 == "," { expect="probe"; next }
    expect == "separator" && $0 == "" { expect="end"; next }
    expect == "end" && $0 == "] }" { expect="done"; next }
    { exit 1 }
    END { if (probes < 2 || expect != "done") exit 1 }
  ' "$snapshot"; then
    return 0
  fi
  NATS_AUTH_CANDIDATE="$(mktemp "$APP_DIR/nats-auth/.authorization.upgrade.XXXXXX")"
  sed '/^,$/d' "$snapshot" > "$NATS_AUTH_CANDIDATE"
  chown 10001:10001 "$NATS_AUTH_CANDIDATE"
}

check_nats_configuration() {
  local args=(run --rm --no-deps -T) status=0
  if [[ -n "$NATS_AUTH_CANDIDATE" ]]; then
    args+=(-v "$NATS_AUTH_CANDIDATE:/etc/nats/auth/authorization.conf:ro")
  fi
  # Validate with the runtime entrypoint and UID. Parser diagnostics can contain tokens.
  compose "${args[@]}" watchtower-nats nats-server --config /etc/nats/nats.conf -t >/dev/null 2>&1 || status=$?
  [[ "$status" == 0 ]] || die "NATS 配置预检失败（退出码 ${status}）。请检查 nats.conf、授权文件及 TLS 挂载是否可由 10001:10001 读取。"
}

commit_nats_authorization() {
  [[ -n "$NATS_AUTH_CANDIDATE" ]] || return 0
  local live="$APP_DIR/nats-auth/authorization.conf"
  # Stop the writer only after preflight and within the normal rollback path.
  compose stop watchtower-server || die "无法停止旧主控以迁移 NATS 授权文件。"
  if ! cmp -s "$STAGING_DIR/authorization.original" "$live"; then
    prepare_legacy_nats_authorization
    check_nats_configuration
  fi
  if [[ -n "$NATS_AUTH_CANDIDATE" ]]; then
    mv -f "$NATS_AUTH_CANDIDATE" "$live"
    NATS_AUTH_CANDIDATE=""
    info "已迁移旧版 NATS 授权文件的探针记录分隔符。"
  fi
}

restore_nats_data_ownership() {
  [[ "$NATS_DATA_MIGRATED" == 1 ]] || return 0
  # shellcheck disable=SC2016
  compose run --rm --no-deps -T --user 0 --cap-add CHOWN --cap-add DAC_OVERRIDE --entrypoint /bin/sh watchtower-nats -ec '
    [ -z "$1" ] || chown -R "$1" /data
    if [ -n "$2" ] && [ -d /logs ]; then chown -R "$2" /logs; fi
  ' -- "$NATS_DATA_OWNER" "$NATS_LOGS_OWNER" >/dev/null 2>&1 || warn "NATS 旧数据权限恢复失败，请检查数据卷。"
  NATS_DATA_MIGRATED=0
}

commit_deployment() {
  local relative
  install -d -m 0700 "$STAGING_DIR/backup"
  for relative in docker-compose.yaml .env docker-compose.watchtower.yaml deploy/nats.conf deploy/nats-entrypoint.sh bootstrap/prober-signed.tar.gz; do
    if [[ -e "$CONFIG_DIR/$relative" || -L "$CONFIG_DIR/$relative" ]]; then
      install -d "$STAGING_DIR/backup/$(dirname "$relative")"
      cp -a "$CONFIG_DIR/$relative" "$STAGING_DIR/backup/$relative"
    else
      printf '%s\n' "$relative" >> "$STAGING_DIR/backup/absent"
    fi
  done
  DEPLOYMENT_COMMITTED=1
  if [[ "$TLS_MATERIAL" == "$STAGING_DIR/tls" ]]; then
    mv "$TLS_MATERIAL" "$TLS_DEST"
    TLS_MATERIAL="$TLS_DEST"
    TLS_INSTALLED=1
  fi
  install -d -m 0755 "$CONFIG_DIR/deploy" "$CONFIG_DIR/bootstrap"
  install -m 0644 "$STAGING_DIR/docker-compose.yaml" "$CONFIG_DIR/docker-compose.yaml"
  install -m 0600 "$STAGING_DIR/.env" "$CONFIG_DIR/.env"
  install -m 0644 "$STAGING_DIR/deploy/nats.conf" "$CONFIG_DIR/deploy/nats.conf"
  install -m 0755 "$STAGING_DIR/deploy/nats-entrypoint.sh" "$CONFIG_DIR/deploy/nats-entrypoint.sh"
  install -m 0644 "$STAGING_DIR/bootstrap/prober-signed.tar.gz" "$CONFIG_DIR/bootstrap/prober-signed.tar.gz"
  write_managed_override "$CONFIG_DIR/docker-compose.watchtower.yaml" "$CONFIG_DIR"
  RECOVERED_ENV_FILE=""
  UPGRADE_COMPOSE_FILE=""
  STAGED_OVERRIDE=""
}

rollback_deployment() {
  local relative
  [[ "$DEPLOYMENT_COMMITTED" == 1 ]] || return 0
  warn "新版本未就绪，恢复原部署文件和镜像。数据目录保留；数据库迁移不能由安装器回滚。"
  if [[ "$MODE" == install ]]; then
    (cd "$CONFIG_DIR" && compose down) >/dev/null 2>&1 || true
    restore_nats_data_ownership
  else
    # A pre-monitor version will not refer to this service after restoration.
    # Earlier releases that include it will recreate their own collector on up.
    compose rm -s -f watchtower-container-monitor watchtower-docker-proxy >/dev/null 2>&1 || true
  fi
  for relative in docker-compose.yaml .env docker-compose.watchtower.yaml deploy/nats.conf deploy/nats-entrypoint.sh bootstrap/prober-signed.tar.gz; do
    rm -f "$CONFIG_DIR/$relative"
    if [[ -e "$STAGING_DIR/backup/$relative" || -L "$STAGING_DIR/backup/$relative" ]]; then
      cp -a "$STAGING_DIR/backup/$relative" "$CONFIG_DIR/$relative"
    fi
  done
  if [[ "$TLS_INSTALLED" == 1 ]]; then
    mv "$TLS_DEST" "$STAGING_DIR/tls.rollback"
    TLS_INSTALLED=0
  fi
  DEPLOYMENT_COMMITTED=0
  RECOVERED_ENV_FILE=""
  UPGRADE_COMPOSE_FILE=""
  STAGED_OVERRIDE=""
  restore_nats_data_ownership
  if [[ "$MODE" == upgrade ]]; then
    # An exported new tag must not take precedence over the restored .env.
    unset WATCHTOWER_VERSION
    (cd "$CONFIG_DIR" && compose up -d) >/dev/null 2>&1 || warn "原部署恢复启动失败，请检查 Docker 状态。"
  fi
}

wait_ready() {
  local attempts="${WATCHTOWER_READY_ATTEMPTS:-90}" count=0
  [[ "$attempts" =~ ^[1-9][0-9]*$ ]] || die "WATCHTOWER_READY_ATTEMPTS 必须为正整数。"
  while (( count < attempts )); do
    if compose exec -T watchtower-server wget -q -O /dev/null http://127.0.0.1:3000/healthz/ready >/dev/null 2>&1; then return 0; fi
    count=$((count + 1))
    [[ "$count" == "$attempts" ]] || sleep 2
  done
  return 1
}

main() {
  parse_args "$@"
  CONFIG_DIR="$APP_DIR"
  require_root
  if [[ "$MODE" == nats-cert ]]; then
    update_nats_cert
    return
  fi
  check_architecture
  ensure_fetch_tools
  discover_existing_deployment
  select_mode
  [[ ${#NATS_SANS[@]} == 0 || ( "$MODE" == install && "$INSECURE_HTTP" == 0 ) ]] || die "--nats-san 仅用于 TLS 新安装；已有部署请使用 nats-cert --nats-san。"
  [[ "$MODE" == install || "$MODE" == upgrade ]] || die "模式必须是 install 或 upgrade。"
  resolve_version
  prepare_values
  prepare_release_assets
  install_docker
  prepare_upgrade_compose
  prepare_upgrade_env
  find_original_nats_configuration
  prepare_files
  prepare_nats_configuration
  prepare_tls
  write_managed_override "$STAGED_OVERRIDE" "$STAGING_DIR"
  # Keep the original project identity while candidate files live in staging.
  if [[ -z "${COMPOSE_PROJECT_NAME:-}" ]]; then
    COMPOSE_PROJECT_NAME="$(basename "$CONFIG_DIR" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-')"
    export COMPOSE_PROJECT_NAME
  fi
  cd "$CONFIG_DIR"
  compose config --quiet >/dev/null 2>&1 || die "Compose 配置校验失败；原部署保持不变。"
  check_published_ports
  compose pull || die "拉取镜像失败；原部署保持不变。"
  check_backend_credentials
  prepare_runtime_directories
  migrate_nats_data_ownership
  prepare_legacy_nats_authorization
  check_nats_configuration
  commit_deployment
  commit_nats_authorization
  if [[ "$MODE" == install ]] && grep -q 'ADMIN_INITIAL_PASSWORD_FILE:' "$CONFIG_DIR/docker-compose.yaml"; then
    local bootstrap_path="$APP_DIR/server/data/.bootstrap-admin-password"
    (umask 077; set -o noclobber; printf '%s' "$ADMIN_PASSWORD" > "$bootstrap_path") || die "无法创建初始管理员凭据文件"
    BOOTSTRAP_PASSWORD_PATH="$bootstrap_path"
    chown 10001:10001 "$bootstrap_path"
    unset ADMIN_PASSWORD
  fi
  if ! compose up -d || ! wait_ready; then
    rollback_deployment
    die "WatchTower 未能通过 /healthz/ready，请检查容器日志。"
  fi
  DEPLOYMENT_COMMITTED=0
  NATS_DATA_MIGRATED=0
  compose ps
  info "WatchTower ${VERSION} ${MODE} completed: ${CONFIG_DIR}"
  if [[ "$TLS_RELEASE" == 1 && "$INSECURE_HTTP" == 0 ]]; then
    info "使用 HTTPS 访问平台。安装 CA 证书位于 ${TLS_DEST}/public/ca.crt，探针消息地址在系统设置中配置。"
  else
    info "请按当前部署的对外地址访问 WebUI。"
  fi
  if [[ "$MODE" == install ]]; then
    info "管理员用户名：admin"
    info "管理员密码为安装时输入的密码，请妥善保管。"
  fi
}

if [[ "${BASH_SOURCE[0]:-$0}" == "$0" ]]; then
  main "$@"
fi
