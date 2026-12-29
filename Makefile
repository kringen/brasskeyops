COMPOSE ?= podman compose

.PHONY: help dev-api dev-web test fmt build validate-operations validate-packs compose-build compose-up compose-down compose-logs clean

help:
	@echo "Brass Key Ops — Available targets:"
	@echo "  make dev-api              Run Go API locally on :8080"
	@echo "  make dev-web              Run Vite dev server locally on :5173"
	@echo "  make test                 Run Go vet and unit tests"
	@echo "  make fmt                  Format Go source files with gofmt"
	@echo "  make build                Build Go API binary and Vite production bundle"
	@echo "  make validate-operations  Validate operation YAML files against schema & Koch pool"
	@echo "  make validate-packs       Validate embedded corpus JSON packs against JSON Schemas"
	@echo "  make compose-build       Build container images with $(COMPOSE)"
	@echo "  make compose-up          Start containerized stack in background"
	@echo "  make compose-down        Stop containerized stack"
	@echo "  make compose-logs        Tail container logs"
	@echo "  make clean               Remove build artifacts"

dev-api:
	cd api && go run .

dev-web:
	cd web && npm run dev

fmt:
	cd api && gofmt -w .

test:
	cd api && go vet ./... && go test -count=1 -v ./...

build:
	cd api && go build -o ../bin/brasskeyops-api .
	cd web && npm run build

validate-operations:
	python3 -c "\
	import glob, json, sys, yaml; \
	from jsonschema import validate; \
	schema = json.load(open('operations/schema.json')); \
	files = sorted(glob.glob('operations/*/missions/*.yaml')); \
	assert files, 'No mission files found'; \
	[validate(yaml.safe_load(open(p)), schema) or print('OK:', p) for p in files]"

validate-packs:
	python3 -c "\
	import json; \
	from jsonschema import validate; \
	pairs = [('words', 'words'), ('abbreviations', 'abbreviations'), ('templates', 'templates')]; \
	[validate(json.load(open(f'api/transmission/packs/{p}.json')), json.load(open(f'api/transmission/schemas/{s}.schema.json'))) or print('OK:', p) for p, s in pairs]"

compose-build:
	$(COMPOSE) build

compose-up:
	$(COMPOSE) up -d --build

compose-down:
	$(COMPOSE) down

compose-logs:
	$(COMPOSE) logs -f

clean:
	rm -rf bin web/dist
