# Day 21: public deployment of Mekong RiceTwin as ONE service (web app + API on one origin), owner's decision to publish the live model.
# Build:  docker build -t ricetwin .
# Run:    docker run -p 8000:8000 -e RICETWIN_ALLOWED_HOSTS=localhost ricetwin     (then open http://localhost:8000)
# Render builds this file from render.yaml. Public mode, its limits and the open questions: docs/deployment/DEPLOY_PUBLIC.md.

# ---- 1. the web app (static files) ----
FROM node:22-bookworm-slim AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npx vite build

# ---- 2. the API, serving the web app ----
FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
COPY backend/requirements.lock backend/requirements.lock
RUN pip install -r backend/requirements.lock
COPY backend/pyproject.toml backend/pyproject.toml
COPY backend/src backend/src
COPY data/weather data/weather
COPY --from=web /src/frontend/dist web
RUN useradd --create-home --uid 10001 ricetwin && chown -R ricetwin /app
USER ricetwin

ENV RICETWIN_DEPLOYMENT_MODE=public \
    RICETWIN_STATIC_DIR=/app/web \
    RICETWIN_TRUST_PROXY=1 \
    PORT=8000
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD python -c "import urllib.request,os; urllib.request.urlopen('http://127.0.0.1:%s/api/health' % os.environ.get('PORT','8000'), timeout=4)"
CMD ["sh", "-c", "exec uvicorn ricetwin.api.app:app --app-dir backend/src --host 0.0.0.0 --port ${PORT} --workers 1"]
