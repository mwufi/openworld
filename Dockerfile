FROM node:24-bookworm-slim AS coast-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.js ./
COPY src/ src/
ARG VITE_DOOR_URL
RUN npm run build:coast

FROM debian:bookworm-slim AS garden-build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libfontconfig1 unzip \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Keep the large template download cached when the garden changes.
COPY tools/install-godot.sh tools/
RUN sh tools/install-godot.sh /usr/local/bin
COPY tools/export.sh tools/
COPY godot-license.txt godot-third-party.txt ./
COPY godot/ godot/
COPY garden/ garden/
RUN sh tools/export.sh

FROM nginx:alpine AS web
HEALTHCHECK --interval=5s --timeout=3s --retries=6 \
    CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

FROM web AS coast
COPY --from=coast-build /app/dist/coast/ /usr/share/nginx/html/

FROM web AS garden
COPY --from=garden-build /app/dist/garden/ /usr/share/nginx/html/
