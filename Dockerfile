# Build the frontend assets.
FROM node:22-alpine AS frontend_builder

WORKDIR /app/frontend

COPY frontend/package*.json ./

RUN npm ci

COPY frontend/ ./

RUN npm run build

# Run the API and serve the built frontend.
FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY backend/package*.json ./

RUN npm ci --omit=dev

COPY backend/ ./
COPY --from=frontend_builder /app/frontend/dist ./public/dist

EXPOSE 8000

CMD ["node", "server.js"]