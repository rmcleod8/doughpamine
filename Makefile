UV ?= $(or $(wildcard .tools/bin/uv),uv)
PY := .venv/bin/python
PORT ?= 8000
export PLAYWRIGHT_BROWSERS_PATH ?= $(CURDIR)/.playwright

.PHONY: setup test validate build serve format
setup:
	$(UV) sync --locked
	npm ci --ignore-scripts --no-audit --no-fund

.PHONY: bundle
bundle:
	npm run build

test: bundle
	npm run check
	npm test
	node --test worker/test/*.test.js
	$(PY) -m pytest -q

validate:
	$(PY) -m publisher.data

build: validate bundle
	$(PY) -m publisher.build
	$(PY) -m scripts.check_site

serve: build
	$(PY) -m scripts.serve --port $(PORT)

format:
	.venv/bin/ruff format publisher scripts tests
	./node_modules/.bin/prettier --write publisher/static/*.css publisher/static/*.js scripts/*.mjs importer tests/browser worker README.md docs/family-submission-auth-design.md playwright.config.ts

.PHONY: browsers browser-test
browsers:
	./node_modules/.bin/playwright install --only-shell chromium webkit

browser-test: build
	npm run test:browser
