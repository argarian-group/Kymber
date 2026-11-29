FROM golang:1.27.3-alpine AS build

WORKDIR /src/apps/backend

COPY apps/backend/go.mod apps/backend/go.sum ./
RUN go mod download

COPY apps/backend/ ./
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X kymber/backend/internal/auth.Version=${VERSION}" -o /out/api ./cmd/api \
	&& CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server \
	&& CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/supervisor ./cmd/supervisor

FROM gcr.io/distroless/static-debian12:nonroot AS api

COPY --from=build --chown=nonroot:nonroot /out/api /api
COPY --from=build --chown=nonroot:nonroot /out/server /server
COPY --from=build --chown=nonroot:nonroot /out/supervisor /supervisor

EXPOSE 8080

ENTRYPOINT ["/supervisor"]
