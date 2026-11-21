#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
env_file=.env.prod
if [[ ! -r "$env_file" ]]; then
  echo "Create $env_file from .env.example first." >&2
  exit 1
fi

read_plain_value() {
  awk -F= -v key="$1" '$1 == key { sub(/^[^=]*=/, ""); print; exit }' "$env_file"
}

DOMAIN="$(read_plain_value DOMAIN)"
CERTBOT_EMAIL="$(read_plain_value CERTBOT_EMAIL)"
AL_FALAH_IMAGE_PREFIX="$(read_plain_value AL_FALAH_IMAGE_PREFIX)"
IMAGE_TAG="$(read_plain_value IMAGE_TAG)"
if [[ -z "$DOMAIN" || -z "$CERTBOT_EMAIL" || -z "$AL_FALAH_IMAGE_PREFIX" ]]; then
  echo "Set DOMAIN, CERTBOT_EMAIL, and AL_FALAH_IMAGE_PREFIX in $env_file." >&2
  exit 1
fi
if [[ ! "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ || "$CERTBOT_EMAIL" != *@*.* ]]; then
  echo "DOMAIN or CERTBOT_EMAIL has an invalid format in $env_file." >&2
  exit 1
fi
export DOMAIN CERTBOT_EMAIL AL_FALAH_IMAGE_PREFIX
export IMAGE_TAG="${IMAGE_TAG:-latest}"

compose=(docker compose -f docker-compose.prod.yml -f docker-compose.bootstrap.yml --env-file "$env_file")
"${compose[@]}" pull api web
"${compose[@]}" up -d api web nginx
"${compose[@]}" run --rm certbot certonly \
  --webroot -w /var/www/certbot -d "$DOMAIN" \
  --email "$CERTBOT_EMAIL" --agree-tos --no-eff-email

docker compose -f docker-compose.prod.yml --env-file "$env_file" up -d nginx
curl --fail --show-error "https://$DOMAIN/api/v1/health"
