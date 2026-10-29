"""Modelos persistentes de configuración con borradores, publicación versionada y reversión."""
from __future__ import annotations

from django.conf import settings
from django.db import models

from apps.platform_config.defaults import get_default_config_copy


class PlatformConfigState(models.Model):
    singleton_key = models.CharField(max_length=32, unique=True, default="primary")
    published_config = models.JSONField(default=get_default_config_copy)
    draft_config = models.JSONField(default=get_default_config_copy)
    published_version = models.PositiveIntegerField(default=1)
    has_unpublished_changes = models.BooleanField(default=False)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    updated_at = models.DateTimeField(auto_now=True)


class PlatformConfigVersion(models.Model):
    state = models.ForeignKey(PlatformConfigState, on_delete=models.CASCADE, related_name="versions")
    version_number = models.PositiveIntegerField()
    snapshot = models.JSONField()
    change_summary = models.CharField(max_length=280)
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    published_by_identifier = models.CharField(max_length=180, default="sistema")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-version_number"]
        unique_together = [("state", "version_number")]
