from django.apps import AppConfig


class PlatformConfigAppConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.platform_config"
    verbose_name = "Configuración Centralizada de Plataforma"
