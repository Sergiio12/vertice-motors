""" Configuraciones de entorno y seguridad de VÉRTICE Motors."""
from __future__ import annotations

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent


def _load_dotenv_if_present(env_path: Path) -> None:
    """Carga variables clave=valor desde .env si aún no existen en el entorno (útil en Windows/macOS/Linux local)."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)


_load_dotenv_if_present(REPO_ROOT / ".env")

DJANGO_ENV = os.environ.get("DJANGO_ENV", "development").strip().lower()
IS_PRODUCTION = DJANGO_ENV == "production"

DEBUG_ENV = os.environ.get("DJANGO_DEBUG", "false" if IS_PRODUCTION else "true").strip().lower()
DEBUG = DEBUG_ENV in ("1", "true", "yes")

if IS_PRODUCTION and DEBUG:
    raise ImproperlyConfigured("DJANGO_DEBUG no puede estar activo en entorno de producción.")

SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "" if IS_PRODUCTION else "dev-only-local-key-vertice-motors-change-in-production-9f8e7d6c5b4a",
)

FIELD_ENCRYPTION_KEY = os.environ.get("DJANGO_FIELD_ENCRYPTION_KEY", "").strip()

if IS_PRODUCTION:
    if (
        not SECRET_KEY
        or len(SECRET_KEY) < 32
        or SECRET_KEY.startswith("dev-only-")
        or SECRET_KEY.startswith("CHANGE_ME")
    ):
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY segura (>= 32 caracteres aleatorios) es obligatoria en producción."
        )
    if (
        not FIELD_ENCRYPTION_KEY
        or len(FIELD_ENCRYPTION_KEY) < 32
        or FIELD_ENCRYPTION_KEY == SECRET_KEY
        or FIELD_ENCRYPTION_KEY.startswith("CHANGE_ME")
    ):
        raise ImproperlyConfigured(
            "DJANGO_FIELD_ENCRYPTION_KEY distinta de SECRET_KEY (>= 32 caracteres aleatorios) es obligatoria en producción."
        )

raw_hosts = os.environ.get("DJANGO_ALLOWED_HOSTS", "")
if IS_PRODUCTION:
    ALLOWED_HOSTS = [h.strip() for h in raw_hosts.split(",") if h.strip()]
    if not ALLOWED_HOSTS or "*" in ALLOWED_HOSTS:
        raise ImproperlyConfigured(
            "DJANGO_ALLOWED_HOSTS explícito (sin comodín '*') es obligatorio en producción."
        )
else:
    extra = [h.strip() for h in raw_hosts.split(",") if h.strip()]
    ALLOWED_HOSTS = list(dict.fromkeys(["localhost", "127.0.0.1", ".e2b.app", "testserver", *extra]))

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "apps.audit",
    "apps.accounts",
    "apps.platform_config",
    "apps.legal_internal",
    "apps.catalog",
    "apps.cms",
    "apps.notifications",
]

MIDDLEWARE = [
    # Compresión gzip en el propio proceso: la primera entrada ve la respuesta final de todas
    # las capas internas, incluidos los ETag del perímetro, y no depende del proxy del cliente.
    "vertice_config.compression.JsonResponseCompressionMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "vertice_config.api_security_middleware.ApiPerimeterAndCryptoMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "vertice_config.middleware.SecurityHeadersAndSessionMiddleware",
    # Debe ir después de AuthenticationMiddleware y de SecurityHeadersAndSessionMiddleware:
    # así request.user ya está resuelto y la denegación lleva cabeceras de seguridad.
    "vertice_config.api_access_policy.ApiAccessPolicyMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
]

API_REQUIRE_ENCRYPTED_CHANNEL = os.environ.get("API_REQUIRE_ENCRYPTED_CHANNEL", "false").strip().lower() in (
    "1",
    "true",
    "yes",
)

# None = decide según modules_features.require_login. Los tests lo desactivan por defecto
# y las pruebas de la puerta de API lo activan explícitamente.
API_REQUIRE_AUTH_FOR_ALL: bool | None = None
API_REQUIRE_JSON_CONTENT_TYPE = (
    os.environ.get("API_REQUIRE_JSON_CONTENT_TYPE", "true").strip().lower() in ("1", "true", "yes")
)

if IS_PRODUCTION:
    MIDDLEWARE.append("django.middleware.clickjacking.XFrameOptionsMiddleware")

ROOT_URLCONF = "vertice_config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "vertice_config.wsgi.application"
ASGI_APPLICATION = "vertice_config.asgi.application"

# Base de datos: PostgreSQL obligatorio en producción; soporte PostgreSQL + fallback SQLite controlado en sandbox/dev/test
POSTGRES_HOST = os.environ.get("POSTGRES_HOST", "").strip()
POSTGRES_DB = os.environ.get("POSTGRES_DB", "").strip()

if IS_PRODUCTION and (not POSTGRES_HOST or not POSTGRES_DB):
    raise ImproperlyConfigured(
        "PostgreSQL es obligatorio en producción (defina POSTGRES_HOST, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD)."
    )

if POSTGRES_HOST and POSTGRES_DB:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": POSTGRES_DB,
            "USER": os.environ.get("POSTGRES_USER", "vertice"),
            "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
            "HOST": POSTGRES_HOST,
            "PORT": os.environ.get("POSTGRES_PORT", "5432"),
            "CONN_MAX_AGE": int(os.environ.get("POSTGRES_CONN_MAX_AGE", "60")),
            "OPTIONS": {
                "connect_timeout": 5,
            },
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": Path(os.environ.get("SQLITE_PATH", str(BASE_DIR / "db.sqlite3"))),
            "OPTIONS": {
                "timeout": 20,
                "init_command": "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;",
            },
        }
    }

AUTH_USER_MODEL = "accounts.User"

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "es-es"
TIME_ZONE = "Europe/Madrid"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "/media/uploads/"
MEDIA_ROOT = BASE_DIR / "media_uploads"

# Límites duros de carga de archivos a nivel servidor
DATA_UPLOAD_MAX_MEMORY_SIZE = 12 * 1024 * 1024  # 12 MB
FILE_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024   # 6 MB

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Seguridad de cookies y sesiones (sin tokens en localStorage)
SESSION_COOKIE_NAME = "vm_sessionid"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = IS_PRODUCTION
SESSION_COOKIE_AGE = int(os.environ.get("SESSION_COOKIE_AGE", str(60 * 60 * 8)))  # 8 horas por defecto
SESSION_SAVE_EVERY_REQUEST = False

CSRF_COOKIE_NAME = "vm_csrftoken"
CSRF_COOKIE_HTTPONLY = False  # Necesario para lectura de token CSRF en cabeceras X-CSRFToken mismo origen
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = IS_PRODUCTION

raw_csrf_origins = os.environ.get("DJANGO_CSRF_TRUSTED_ORIGINS", "")
if IS_PRODUCTION:
    CSRF_TRUSTED_ORIGINS = [o.strip() for o in raw_csrf_origins.split(",") if o.strip()]
else:
    extra_origins = [o.strip() for o in raw_csrf_origins.split(",") if o.strip()]
    CSRF_TRUSTED_ORIGINS = list(
        dict.fromkeys(
            [
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:8000",
                "http://127.0.0.1:8000",
                "https://*.e2b.app",
                *extra_origins,
            ]
        )
    )

# CORS restrictivo
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = [
    "accept",
    "authorization",
    "content-type",
    "origin",
    "user-agent",
    "x-csrftoken",
    "x-requested-with",
    "x-idempotency-key",
    "x-vertice-channel",
    "x-vertice-encrypted",
    "x-vertice-accept-encrypted",
    "x-vertice-accept-binary",
    "x-vertice-accept-compressed",
]
CORS_EXPOSE_HEADERS = [
    "ETag",
    "X-Vertice-Sealed-Format",
    "X-Vertice-Sealed-IV",
    "X-Vertice-Sealed-Ts",
    "X-Vertice-Sealed-Encoding",
    "X-Vertice-Content-Encoding",
    "X-Vertice-Encrypted",
    "X-Vertice-Content-SHA256",
    "X-Idempotent-Replay",
]
raw_cors_origins = os.environ.get("DJANGO_CORS_ALLOWED_ORIGINS", "")
if IS_PRODUCTION:
    CORS_ALLOWED_ORIGINS = [o.strip() for o in raw_cors_origins.split(",") if o.strip()]
else:
    CORS_ALLOWED_ORIGINS = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        *[o.strip() for o in raw_cors_origins.split(",") if o.strip()],
    ]

# Cabeceras HTTPS de producción
if IS_PRODUCTION:
    SECURE_SSL_REDIRECT = os.environ.get("SECURE_SSL_REDIRECT", "true").lower() == "true"
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    X_FRAME_OPTIONS = "DENY"
    SECURE_CONTENT_TYPE_NOSNIFF = True

REDIS_URL = os.environ.get("REDIS_URL", "").strip()
if REDIS_URL:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.redis.RedisCache",
            "LOCATION": REDIS_URL,
            "KEY_PREFIX": "vertice",
        }
    }
else:
    # Un solo proceso API (Dockerfile usa --workers 1). Para más procesos, configure REDIS_URL.
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "vertice-motors-cache",
        }
    }

# Correo transaccional separado de las plantillas editables (sin exponer credenciales en BD/API)
EMAIL_BACKEND = os.environ.get(
    "EMAIL_BACKEND",
    os.environ.get(
        "DJANGO_EMAIL_BACKEND",
        "django.core.mail.backends.smtp.EmailBackend"
        if IS_PRODUCTION
        else "django.core.mail.backends.locmem.EmailBackend",
    ),
)
EMAIL_HOST = os.environ.get("EMAIL_HOST", "localhost")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "25") or 25)
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.environ.get("EMAIL_USE_TLS", "false").lower() in ("1", "true", "yes")
EMAIL_USE_SSL = os.environ.get("EMAIL_USE_SSL", "false").lower() in ("1", "true", "yes")
EMAIL_TIMEOUT = int(os.environ.get("EMAIL_TIMEOUT", "10") or 10)
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "no-responder@verticemotors.es")

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
    ],
    "DEFAULT_PAGINATION_CLASS": "vertice_config.pagination.SafePageNumberPagination",
    "PAGE_SIZE": 12,
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "600/minute",
        "user": "900/minute",
        "auth_sensitive": "20/minute",
        "contact_inquiry": "10/minute",
        "upload_media": "30/minute",
        "admin_mutations": "120/minute",
    },
    "EXCEPTION_HANDLER": "vertice_config.exceptions.safe_exception_handler",
}
