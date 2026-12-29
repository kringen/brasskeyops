FROM golang:1.25-alpine AS builder

WORKDIR /src

COPY api/go.mod api/go.sum ./api/
RUN cd api && go mod download

COPY api/ ./api/
RUN cd api && CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/brasskeyops-api .

FROM alpine:3.21

RUN addgroup -S app && adduser -S app -G app
WORKDIR /app

COPY --from=builder /out/brasskeyops-api /app/brasskeyops-api
COPY operations/ /app/operations/

ENV LISTEN_ADDR=:8080
ENV OPERATIONS_DIR=/app/operations

EXPOSE 8080
USER app

CMD ["/app/brasskeyops-api"]
