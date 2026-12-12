FROM python:3.11-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN groupadd --system vertice && useradd --system --gid vertice --create-home vertice

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libjpeg62-turbo \
    zlib1g \
    libwebp7 \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /app/requirements.txt
RUN pip install --upgrade pip && pip install -r /app/requirements.txt

COPY --chown=vertice:vertice . /app

RUN mkdir -p /app/media_uploads /app/staticfiles && chown -R vertice:vertice /app/media_uploads /app/staticfiles

USER vertice

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8000/api/v1/health/ || exit 1

CMD ["sh", "-c", "python manage.py migrate --noinput && python manage.py seed_vertice && gunicorn vertice_config.wsgi:application --bind 0.0.0.0:8000 --workers 1 --threads 4 --timeout 60"]
