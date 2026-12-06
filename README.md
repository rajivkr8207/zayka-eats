# Docker

## Development

```sh
docker compose up --build
```

## Production

Set production values in `backend/.env` before deployment. Use a production MongoDB URI and set `FRONTEND_URL` to the site's public origin (for example, `https://example.com`). Do not commit `.env` or use development/test credentials in production.

Build and start the production app and its private Redis service:

```sh
docker compose -f docker-compose.prod.yml up --build -d
```

The app serves both the frontend and API on port `8000`; port `5173` is only for development. Put an HTTPS reverse proxy such as Nginx or Caddy in front of the app for a public production deployment.

View status and logs:

```sh
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f
```