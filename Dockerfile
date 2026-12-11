# Performance Easy - hosted copy. Build: docker build -t performance-easy .
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PE_NO_SANDBOX=1 PE_DATA_DIR=/data PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    ELECTRON_SKIP_BINARY_DOWNLOAD=1 NEXT_TELEMETRY_DISABLED=1

COPY package*.json ./
# dev dependencies are needed for the build (TypeScript); the desktop-app tooling is skipped
RUN npm ci --include=dev && npx playwright install --with-deps chromium && rm -rf /var/lib/apt/lists/*
COPY . .
RUN npm run build && npm prune --omit=dev

VOLUME /data
EXPOSE 3100
# Hosting platforms set PORT; locally it falls back to 3100
CMD ["sh", "-c", "node_modules/.bin/next start -p ${PORT:-3100} -H 0.0.0.0"]
