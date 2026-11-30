FROM node:26-bookworm-slim AS app-build
WORKDIR /build/app
COPY app/package*.json ./
RUN npm ci
COPY app/ ./
RUN npm run build

FROM node:26-bookworm-slim AS server-build
WORKDIR /build/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build

FROM node:26-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8000
ENV APP_MODE=demo
ENV DEMO_MODE=true
ENV DB_PATH=/data/kaamkatha.sqlite
ENV STATIC_DIR=/app/app/dist
COPY --from=app-build /build/app/dist ./app/dist
COPY --from=server-build /build/server/dist ./server/dist
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev && cd .. && mkdir -p /data
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 CMD node -e "fetch('http://127.0.0.1:8000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/dist/src/index.js"]
