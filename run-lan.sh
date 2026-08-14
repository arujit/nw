#!/usr/bin/env bash
# Serve the app on the local network (LAN). Same as run.sh, but binds both
# servers to 0.0.0.0 and points the browser bundle + CORS at this machine's
# LAN IP. Override detection with: LAN_IP=192.168.x.x ./run-lan.sh
set -e

# Load .env if present
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

FLASK_PORT="${FLASK_PORT:-5001}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"

# Auto-detect the Wi-Fi/Ethernet LAN IP unless one was provided.
LAN_IP="${LAN_IP:-$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)}"
if [ -z "$LAN_IP" ]; then
  echo "Could not detect a LAN IP. Run: make lan LAN_IP=192.168.x.x" >&2
  exit 1
fi

# NEXT_PUBLIC_* is inlined into the browser bundle, so it must be the LAN IP
# (not localhost) or phones will call themselves. FRONTEND_ORIGIN must match the
# origin the browser uses, or the backend's CORS blocks the requests.
export NEXT_PUBLIC_API_URL="http://${LAN_IP}:${FLASK_PORT}"
export FRONTEND_ORIGIN="http://${LAN_IP}:${FRONTEND_PORT}"

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  echo "Shutting down..."
  [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null || true
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup SIGINT SIGTERM

# Backend (bound to all interfaces)
cd backend
python3 -m venv .venv
# shellcheck disable=SC1091
source .venv/bin/activate
pip install -r requirements.txt
FLASK_APP=wsgi:app flask run --host 0.0.0.0 --port="$FLASK_PORT" &
BACKEND_PID=$!
cd ..

# Frontend (bound to all interfaces)
cd frontend
npm install
npm run dev -- -H 0.0.0.0 -p "$FRONTEND_PORT" &
FRONTEND_PID=$!
cd ..

echo ""
echo "Serving on the LAN as ${LAN_IP}:"
echo "  Frontend: http://${LAN_IP}:${FRONTEND_PORT}   <-- open this on other devices"
echo "  Backend:  http://${LAN_IP}:${FLASK_PORT}"
echo ""
echo "WARNING: no authentication — anyone on this network can view/edit the data."
echo "Press Ctrl+C to stop both."
wait
