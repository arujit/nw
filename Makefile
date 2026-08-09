.PHONY: dev test

dev:
	./run.sh

test:
	cd backend && python -m pytest -q
