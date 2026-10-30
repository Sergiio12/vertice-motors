"""Modelos con control de versiones para el aviso interno exclusivo de administradores."""
from __future__ import annotations

from django.conf import settings
from django.db import models

from vertice_config.crypto import EncryptedTextField

INITIAL_DEVELOPER_NOTICE_TITLE = "AVISO INTERNO PARA ADMINISTRADORES — USO Y RESPONSABILIDAD"

INITIAL_DEVELOPER_NOTICE_BODY = (
    "«La plataforma VÉRTICE Motors se entrega al cliente para su gestión y utilización conforme a los "
    "términos del encargo. El desarrollador no asume, por la mera puesta a disposición del software, "
    "responsabilidad por el uso que el cliente o terceros hagan de la web ni por las actividades, "
    "anuncios, contenidos o transacciones que se realicen a través de ella, en los términos permitidos "
    "por la legislación aplicable y sin perjuicio de las responsabilidades que legalmente correspondan. "
    "Este aviso es informativo y no sustituye las condiciones contractuales ni el asesoramiento jurídico "
    "que pueda resultar necesario»."
)

INITIAL_LEGAL_REVIEW_ADVISORY = (
    "Borrador informativo interno. No constituye garantía de inmunidad jurídica. Antes de emplearlo como "
    "cláusula contractual o declaración formal de exoneración, debe ser revisado por asesoría jurídica "
    "cualificada y adaptado al contrato de encargo y a la normativa vigente."
)


class DeveloperLiabilityNotice(models.Model):
    singleton_key = models.CharField(max_length=32, unique=True, default="primary")
    title = EncryptedTextField(default=INITIAL_DEVELOPER_NOTICE_TITLE, crypto_context="internal_notice_title")
    body = EncryptedTextField(default=INITIAL_DEVELOPER_NOTICE_BODY, crypto_context="internal_notice_body")
    legal_review_advisory = EncryptedTextField(
        default=INITIAL_LEGAL_REVIEW_ADVISORY,
        crypto_context="internal_notice_advisory",
    )
    current_version = models.PositiveIntegerField(default=1)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="updated_internal_notices",
    )
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def get_or_bootstrap(cls) -> DeveloperLiabilityNotice:
        notice, created = cls.objects.get_or_create(
            singleton_key="primary",
            defaults={
                "title": INITIAL_DEVELOPER_NOTICE_TITLE,
                "body": INITIAL_DEVELOPER_NOTICE_BODY,
                "legal_review_advisory": INITIAL_LEGAL_REVIEW_ADVISORY,
                "current_version": 1,
            },
        )
        if not created and not settings.IS_PRODUCTION and (not notice.title or not notice.body):
            notice.title = INITIAL_DEVELOPER_NOTICE_TITLE
            notice.body = INITIAL_DEVELOPER_NOTICE_BODY
            notice.legal_review_advisory = INITIAL_LEGAL_REVIEW_ADVISORY
            notice.save(update_fields=["title", "body", "legal_review_advisory", "updated_at"])
        if created or not notice.versions.exists():
            DeveloperLiabilityNoticeVersion.objects.get_or_create(
                notice=notice,
                version_number=notice.current_version,
                defaults={
                    "title": notice.title,
                    "body": notice.body,
                    "legal_review_advisory": notice.legal_review_advisory,
                    "change_reason": "Versión inicial del encargo (borrador informativo interno).",
                },
            )
        return notice


class DeveloperLiabilityNoticeVersion(models.Model):
    notice = models.ForeignKey(
        DeveloperLiabilityNotice,
        on_delete=models.CASCADE,
        related_name="versions",
    )
    version_number = models.PositiveIntegerField()
    title = EncryptedTextField(crypto_context="internal_notice_ver_title")
    body = EncryptedTextField(crypto_context="internal_notice_ver_body")
    legal_review_advisory = EncryptedTextField(crypto_context="internal_notice_ver_advisory")
    change_reason = EncryptedTextField(crypto_context="internal_notice_ver_reason")
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
    )
    changed_by_identifier = EncryptedTextField(
        blank=True,
        default="sistema",
        crypto_context="internal_notice_ver_actor",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-version_number"]
        unique_together = [("notice", "version_number")]
