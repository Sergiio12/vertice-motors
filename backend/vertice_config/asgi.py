"""ASGI config for VÉRTICE Motors."""
import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "vertice_config.settings")
application = get_asgi_application()
