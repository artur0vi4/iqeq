# --- сборка Mini App ---
FROM node:22-alpine AS frontend
WORKDIR /web
COPY miniapp/package*.json ./
RUN npm ci
COPY miniapp/ ./
RUN npm run build

# --- бэкенд + статика Mini App ---
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY pyproject.toml ./
COPY src ./src
RUN pip install --no-cache-dir .
COPY --from=frontend /web/dist ./miniapp/dist

# .env подключается снаружи: --env-file .env
# Бот запускается тем же образом с командой: iqeq-bot
CMD ["iqeq-api"]
