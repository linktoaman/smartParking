set -euo pipefail

mode=$1
port=$2
api_port=$3
export PARKING_E2E_WEB_DIR="$PWD/../e2e/.tmp/web-$mode"
export PARKING_API_PROXY_TARGET="http://127.0.0.1:$api_port"
export VITE_PARKING_DEMO=false
export VITE_PARKING_COMPANY_SIGN_IN_PATH=''
if [[ "$mode" == demo ]]; then
  export VITE_PARKING_DEMO=true
fi

mkdir -p "$PARKING_E2E_WEB_DIR"
(
  flock 9
  if [[ ! -x node_modules/.bin/vite ]]; then
    npm ci
  fi
) 9>../e2e/.tmp/frontend-install.lock

if [[ ! -s "$PARKING_E2E_WEB_DIR/cert.pem" || ! -s "$PARKING_E2E_WEB_DIR/key.pem" ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj '/CN=127.0.0.1' \
    -keyout "$PARKING_E2E_WEB_DIR/key.pem" -out "$PARKING_E2E_WEB_DIR/cert.pem" 2>/dev/null
fi

npm run build -- --mode "$mode" --outDir "$PARKING_E2E_WEB_DIR/dist" --emptyOutDir
exec npm run preview -- --config ../e2e/support/preview.config.mjs --mode "$mode" \
  --outDir "$PARKING_E2E_WEB_DIR/dist" --host 127.0.0.1 --port "$port" --strictPort
