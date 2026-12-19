UV ?= $(or $(wildcard .tools/bin/uv),uv)
PY := .venv/bin/python
PORT ?= 8000
export PLAYWRIGHT_BROWSERS_PATH ?= $(CURDIR)/.playwright

.PHONY: setup test validate build serve format
setup:
	$(UV) sync --locked
	npm ci --ignore-scripts --no-audit --no-fund

test:
	$(PY) -m pytest -q

validate:
	$(PY) -m publisher.data

build: validate
	$(PY) -m publisher.build
	$(PY) -m scripts.check_site

serve: build
	$(PY) -m scripts.serve --port $(PORT)

format:
	.venv/bin/ruff format publisher scripts tests
	./node_modules/.bin/prettier --write publisher/static/*.css publisher/static/*.js

.PHONY: browsers browser-test
browsers:
	./node_modules/.bin/playwright install --only-shell chromium webkit

browser-test: build
	npm run test:browser
