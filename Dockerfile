FROM node:20-slim AS frontend_builder

WORKDIR /app

COPY ./frontend/package*.json ./

RUN npm ci

COPY ./frontend ./

RUN npm run build

FROM node:20-alpine AS backend

WORKDIR /app

COPY ./backend/package*.json ./

RUN npm install --omit=dev

COPY ./backend ./

COPY --from=frontend_builder /app/dist ./public/dist

EXPOSE 8000

CMD ["node", "server.js"]