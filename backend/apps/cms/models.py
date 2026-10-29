"""Modelos de páginas informativas públicas y preguntas frecuentes configurables."""
from __future__ import annotations

from django.db import models


class PublicPage(models.Model):
    slug = models.SlugField(max_length=96, unique=True, db_index=True)
    title = models.CharField(max_length=180)
    summary = models.CharField(max_length=320, blank=True, default="")
    body_markdown = models.TextField()
    meta_title = models.CharField(max_length=180, blank=True, default="")
    meta_description = models.CharField(max_length=300, blank=True, default="")
    is_published = models.BooleanField(default=True, db_index=True)
    is_indexable = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["title"]


class FaqItem(models.Model):
    question = models.CharField(max_length=240)
    answer = models.TextField()
    category = models.CharField(max_length=64, default="general")
    display_order = models.PositiveSmallIntegerField(default=10)
    is_visible = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["display_order", "id"]
