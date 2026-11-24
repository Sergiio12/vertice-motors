"""Modelos de páginas informativas públicas y preguntas frecuentes configurables."""
from __future__ import annotations

from django.db import models

from vertice_config.crypto import EncryptedTextField


class PublicPage(models.Model):
    slug = models.SlugField(max_length=96, unique=True, db_index=True)
    title = models.CharField(max_length=180)
    summary = models.CharField(max_length=320, blank=True, default="")
    body_markdown = EncryptedTextField(crypto_context="cms_public_page_body")
    meta_title = models.CharField(max_length=180, blank=True, default="")
    meta_description = models.CharField(max_length=300, blank=True, default="")
    is_published = models.BooleanField(default=True, db_index=True)
    is_indexable = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["title"]


class FaqItem(models.Model):
    question = models.CharField(max_length=240)
    answer = EncryptedTextField(crypto_context="cms_faq_answer")
    category = models.CharField(max_length=64, default="general")
    display_order = models.PositiveSmallIntegerField(default=10)
    is_visible = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["display_order", "id"]


from django.db.models.signals import post_delete, post_save  # noqa: E402
from django.dispatch import receiver  # noqa: E402


@receiver([post_save, post_delete], sender=FaqItem)
def _invalidate_cms_faqs_cache(**_kwargs) -> None:
    from django.core.cache import cache

    cache.delete("vertice:cms_faqs:v1")


@receiver([post_save, post_delete], sender=PublicPage)
def _invalidate_cms_page_cache(instance: PublicPage, **_kwargs) -> None:
    from django.core.cache import cache

    from apps.catalog.models import bump_catalog_cache_epoch

    cache.delete(f"vertice:cms_page:{instance.slug}:v1")
    bump_catalog_cache_epoch()
