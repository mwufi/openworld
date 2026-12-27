FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && mkdir /data && chown node:node /data
COPY --chown=node:node *.js ./
USER node
ENV DOOR_DB=/data/door.sqlite HOST=0.0.0.0 PORT=8084
EXPOSE 8084
HEALTHCHECK --interval=5s --timeout=3s --retries=6 CMD node -e "fetch('http://127.0.0.1:8084/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","server.js"]
