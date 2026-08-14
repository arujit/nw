.PHONY: dev lan test

# Run both servers locally (localhost only).
dev:
	./run.sh

# Serve on the local network so phones / other laptops on the same Wi-Fi can
# reach it. Auto-detects your LAN IP; override with: make lan LAN_IP=192.168.x.x
lan:
	@LAN_IP="$(LAN_IP)" FLASK_PORT="$(FLASK_PORT)" FRONTEND_PORT="$(FRONTEND_PORT)" ./run-lan.sh

test:
	cd backend && python -m pytest -q
