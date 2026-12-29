# Kubernetes Deployment (`k8s/`)

Deploys **Brass Key Ops** (`brasskeyops.org`) into the `brasskeyops-prod` namespace using NGINX Ingress + `cert-manager` (`letsencrypt-prod-http01`).

## Build & Push Images

```bash
podman build -f api/Dockerfile -t ghcr.io/kringen/brasskeyops-api:latest .
podman build -f web/Dockerfile -t ghcr.io/kringen/brasskeyops-web:latest ./web

podman push ghcr.io/kringen/brasskeyops-api:latest
podman push ghcr.io/kringen/brasskeyops-web:latest
```

## Deploy

```bash
kubectl apply -k k8s/
kubectl get pods,svc,ingress -n brasskeyops-prod
```

## Notes
- The Go API service is named `api` on port `8080` so `web/nginx.conf` (`proxy_pass http://api:8080/api/`) also works if routed through `brasskeyops-web`.
- `ingress.yaml` routes `/api` directly to `api:8080` and `/` to `brasskeyops-web:80` with TLS via `brasskeyops.org-tls`.
- No `ANTHROPIC_API_KEY` or external LLM secret is required; CW traffic generation runs deterministically inside the Go API container.
