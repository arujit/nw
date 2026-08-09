#!/usr/bin/env bash
set -e

# Load .env if present
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

FLASK_PORT="${FLASK_PORT:-5000}"

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  echo "Shutting down..."
  [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null || true
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup SIGINT SIGTERM

# Backend
cd backend
python3 -m venv .venv
# shellcheck disable=SC1091
source .venv/bin/activate
pip install -r requirements.txt
FLASK_APP=wsgi:app flask run --port="$FLASK_PORT" &
BACKEND_PID=$!
cd ..

# Frontend
cd frontend
npm install
npm run dev &
FRONTEND_PID=$!
cd ..

echo "Backend: http://localhost:${FLASK_PORT}"
echo "Frontend: http://localhost:3000"
echo "Press Ctrl+C to stop both."
wait
