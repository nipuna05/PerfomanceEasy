# Performance Easy - hosted copy. Build: docker build -t performance-easy .
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PE_NO_SANDBOX=1 PE_DATA_DIR=/data PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY package*.json ./
RUN npm ci --include=dev && npx playwright install --with-deps chromium && rm -rf /var/lib/apt/lists/*
COPY . .
RUN npm run build && npm prune --omit=dev

VOLUME /data
EXPOSE 3100
CMD ["npm", "start"]
