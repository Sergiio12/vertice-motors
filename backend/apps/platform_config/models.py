"""Modelos persistentes de configuración con borradores, publicación versionada y reversión."""
from __future__ import annotations

from django.conf import settings
from django.core.cache import cache
from django.db import models

from apps.platform_config.defaults import get_default_config_copy
from vertice_config.crypto import EncryptedJSONField, EncryptedTextField

PUBLISHED_CONFIG_CACHE_KEYS = ("vertice:published_platform_config:v1", "vertice:published_bundle:v2")


class PlatformConfigState(models.Model):
    singleton_key = models.CharField(max_length=32, unique=True, default="primary")
    published_config = EncryptedJSONField(
        default=get_default_config_copy,
        crypto_context="platform_published_config",
    )
    draft_config = EncryptedJSONField(
        default=get_default_config_copy,
        crypto_context="platform_draft_config",
    )
    published_version = models.PositiveIntegerField(default=1)
    has_unpublished_changes = models.BooleanField(default=False)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        for key in PUBLISHED_CONFIG_CACHE_KEYS:
            cache.delete(key)

    def delete(self, *args, **kwargs):
        res = super().delete(*args, **kwargs)
        for key in PUBLISHED_CONFIG_CACHE_KEYS:
            cache.delete(key)
        return res


class PlatformConfigVersion(models.Model):
    state = models.ForeignKey(PlatformConfigState, on_delete=models.CASCADE, related_name="versions")
    version_number = models.PositiveIntegerField()
    snapshot = EncryptedJSONField(crypto_context="platform_version_snapshot")
    change_summary = models.CharField(max_length=280)
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    published_by_identifier = EncryptedTextField(
        default="sistema",
        crypto_context="platform_version_author",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-version_number"]
        unique_together = [("state", "version_number")]


from django.db.models.signals import post_delete, post_save  # noqa: E402
from django.dispatch import receiver  # noqa: E402


@receiver([post_save, post_delete], sender=PlatformConfigState)
def _invalidate_admin_ribbon_on_config_change(**_kwargs) -> None:
    from django.core.cache import cache

    cache.delete("vertice:admin_ribbon_global:v1")
