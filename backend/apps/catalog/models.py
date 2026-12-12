"""Modelos extensibles para categorías, marcas, atributos dinámicos, anuncios, fotos, favoritos y contactos."""
from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.text import slugify

from vertice_config.crypto import EncryptedTextField


class VehicleCategory(models.Model):
    slug = models.SlugField(max_length=48, unique=True)
    name = models.CharField(max_length=80)
    singular_name = models.CharField(max_length=80, default="Vehículo")
    description = models.CharField(max_length=260, blank=True, default="")
    is_active = models.BooleanField(default=True, db_index=True)
    display_order = models.PositiveSmallIntegerField(default=10)

    class Meta:
        ordering = ["display_order", "name"]

    def __str__(self) -> str:
        return self.name


class Brand(models.Model):
    slug = models.SlugField(max_length=64, unique=True)
    name = models.CharField(max_length=96)
    country_origin = models.CharField(max_length=64, blank=True, default="")
    categories = models.ManyToManyField(VehicleCategory, related_name="brands", blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class VehicleModel(models.Model):
    brand = models.ForeignKey(Brand, on_delete=models.CASCADE, related_name="models")
    category = models.ForeignKey(VehicleCategory, on_delete=models.CASCADE, related_name="vehicle_models")
    slug = models.SlugField(max_length=80)
    name = models.CharField(max_length=96)
    default_body_style = models.CharField(max_length=64, blank=True, default="")
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["brand__name", "name"]
        unique_together = [("brand", "category", "slug")]

    def __str__(self) -> str:
        return f"{self.brand.name} {self.name}"


class DynamicAttributeDefinition(models.Model):
    FIELD_TYPE_CHOICES = [
        ("text", "Texto corto"),
        ("number", "Numérico"),
        ("select", "Selección controlada"),
        ("boolean", "Sí / No"),
    ]

    category = models.ForeignKey(
        VehicleCategory,
        on_delete=models.CASCADE,
        related_name="attribute_definitions",
    )
    key = models.SlugField(max_length=64)
    label = models.CharField(max_length=96)
    field_type = models.CharField(max_length=16, choices=FIELD_TYPE_CHOICES, default="text")
    unit = models.CharField(max_length=24, blank=True, default="")
    options = models.JSONField(default=list, blank=True)
    is_required = models.BooleanField(default=False)
    is_filterable = models.BooleanField(default=True)
    min_value = models.FloatField(null=True, blank=True)
    max_value = models.FloatField(null=True, blank=True)
    display_order = models.PositiveSmallIntegerField(default=10)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["category", "display_order", "label"]
        unique_together = [("category", "key")]

    def __str__(self) -> str:
        return f"{self.category.slug}.{self.key}"


class VehicleListing(models.Model):
    STATUS_CHOICES = [
        ("draft", "Borrador"),
        ("pending_moderation", "En revisión"),
        ("published", "Publicado"),
        ("paused", "Pausado"),
        ("sold", "Vendido"),
        ("withdrawn", "Retirado"),
        ("rejected", "Rechazado"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    slug = models.SlugField(max_length=160, unique=True, db_index=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="listings",
    )
    category = models.ForeignKey(VehicleCategory, on_delete=models.PROTECT, related_name="listings")
    brand = models.ForeignKey(Brand, on_delete=models.PROTECT, related_name="listings")
    vehicle_model = models.ForeignKey(
        VehicleModel,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="listings",
    )
    model_name = models.CharField(max_length=96)
    title = models.CharField(max_length=160)
    year = models.PositiveSmallIntegerField(db_index=True)
    price_eur = models.PositiveIntegerField(db_index=True)
    mileage_km = models.PositiveIntegerField(default=0, db_index=True)
    power_cv = models.PositiveSmallIntegerField(default=0)
    fuel_type = models.CharField(max_length=32, db_index=True)
    transmission = models.CharField(max_length=32, db_index=True)
    color = models.CharField(max_length=48, blank=True, default="")
    province = models.CharField(max_length=64, db_index=True)
    city = models.CharField(max_length=80)
    description = models.TextField()

    commercial_tags = models.JSONField(default=list, blank=True)
    dynamic_attributes = models.JSONField(default=dict, blank=True)

    cover_image_url = models.CharField(max_length=280, blank=True, default="")
    is_featured = models.BooleanField(default=False, db_index=True)
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default="draft", db_index=True)
    moderation_notes = EncryptedTextField(blank=True, default="", crypto_context="listing_moderation_notes")

    published_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-is_featured", "-published_at", "-created_at"]
        indexes = [
            models.Index(fields=["status", "category", "-published_at"]),
            models.Index(fields=["status", "price_eur"]),
            models.Index(fields=["status", "mileage_km"]),
            models.Index(fields=["status", "-power_cv"]),
            models.Index(fields=["owner", "status"]),
            models.Index(fields=["status", "is_featured", "-published_at"]),
            models.Index(fields=["status", "category", "brand", "price_eur"]),
        ]

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(f"{self.brand.name}-{self.model_name}-{self.year}")[:120] or "vehiculo"
            self.slug = f"{base}-{str(self.public_id)[:8]}"
        super().save(*args, **kwargs)


class ListingImage(models.Model):
    listing = models.ForeignKey(VehicleListing, on_delete=models.CASCADE, related_name="images")
    image_url = models.CharField(max_length=280)
    alt_text = models.CharField(max_length=180, blank=True, default="")
    width = models.PositiveSmallIntegerField(default=0)
    height = models.PositiveSmallIntegerField(default=0)
    display_order = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["display_order", "id"]


class Favorite(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="favorites")
    listing = models.ForeignKey(VehicleListing, on_delete=models.CASCADE, related_name="favorited_by")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("user", "listing")]
        ordering = ["-created_at"]


class ActiveInquiryManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class SellerContactRequest(models.Model):
    STATUS_CHOICES = [
        ("new", "Nueva"),
        ("read", "Leída"),
        ("answered", "Respondida"),
        ("archived", "Archivada"),
    ]

    objects = ActiveInquiryManager()
    all_objects = models.Manager()

    listing = models.ForeignKey(VehicleListing, on_delete=models.CASCADE, related_name="inquiries")
    sender_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="sent_inquiries",
    )
    sender_name = models.CharField(max_length=120)
    sender_email = models.EmailField()
    sender_phone = EncryptedTextField(blank=True, default="", crypto_context="inquiry_phone")
    topic = models.CharField(max_length=120, default="Solicitud de información general")
    message = EncryptedTextField(crypto_context="inquiry_message")
    reply_message = EncryptedTextField(blank=True, default="", crypto_context="inquiry_reply")
    replied_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="new", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="deleted_inquiries",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["listing", "status"]),
            models.Index(fields=["status", "-created_at"]),
        ]

    @classmethod
    def user_has_inquired(cls, *, listing, user) -> bool:
        """Una consulta por persona y vehículo; incluye consultas antiguas hechas sin cuenta."""
        if not user or not getattr(user, "is_authenticated", False):
            return False
        sender_filter = Q(sender_user=user)
        if getattr(user, "email", ""):
            sender_filter |= Q(sender_user__isnull=True, sender_email__iexact=user.email)
        return cls.objects.filter(sender_filter, listing=listing).exists()


class ListingPriceHistory(models.Model):
    listing = models.ForeignKey(VehicleListing, on_delete=models.CASCADE, related_name="price_history")
    previous_price_eur = models.PositiveIntegerField()
    new_price_eur = models.PositiveIntegerField()
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="price_changes",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["listing", "-created_at"]),
        ]


class ViewingAppointment(models.Model):
    KIND_CHOICES = [
        ("visita_presencial", "Visita presencial en exposición"),
        ("prueba_dinamica", "Prueba dinámica en carretera"),
        ("videollamada", "Inspección guiada por videollamada"),
    ]
    STATUS_CHOICES = [
        ("pending", "Pendiente de confirmar"),
        ("confirmed", "Confirmada"),
        ("cancelled", "Cancelada"),
        ("completed", "Realizada"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    listing = models.ForeignKey(VehicleListing, on_delete=models.CASCADE, related_name="appointments")
    requester_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="requested_appointments",
    )
    appointment_kind = models.CharField(max_length=32, choices=KIND_CHOICES, default="visita_presencial")
    scheduled_for = models.DateTimeField(db_index=True)
    requester_name = models.CharField(max_length=120)
    requester_email = models.EmailField()
    requester_phone = EncryptedTextField(blank=True, default="", crypto_context="appointment_phone")
    notes = EncryptedTextField(blank=True, default="", crypto_context="appointment_notes")
    seller_response = EncryptedTextField(blank=True, default="", crypto_context="appointment_response")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["scheduled_for", "-created_at"]
        indexes = [
            models.Index(fields=["listing", "scheduled_for", "status"]),
        ]


class ListingAbuseReport(models.Model):
    REASON_CHOICES = [
        ("precio_enganoso", "Precio o condiciones engañosas"),
        ("kilometraje_manipulado", "Inconsistencia de kilometraje o historial"),
        ("suplantacion", "Suplantación o fotografías ajenas"),
        ("datos_incorrectos", "Ficha técnica incorrecta"),
        ("otro", "Otra incidencia de seguridad"),
    ]
    STATUS_CHOICES = [
        ("open", "Abierto"),
        ("upheld", "Confirmado / Acción aplicada"),
        ("dismissed", "Desestimado"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    listing = models.ForeignKey(VehicleListing, on_delete=models.CASCADE, related_name="abuse_reports")
    reporter_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="submitted_abuse_reports",
    )
    reason = models.CharField(max_length=40, choices=REASON_CHOICES)
    details = EncryptedTextField(crypto_context="report_details")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="open", db_index=True)
    resolution_notes = EncryptedTextField(blank=True, default="", crypto_context="report_resolution")
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="resolved_abuse_reports",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["listing", "status"]),
        ]


class ValuationReviewRequest(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pendiente de revisión"),
        ("reviewed", "Revisada"),
        ("archived", "Archivada"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    requester_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="valuation_requests",
    )
    category_slug = models.CharField(max_length=32, default="coches")
    brand_name = models.CharField(max_length=80)
    brand_slug = models.CharField(max_length=80, blank=True, default="")
    model_name = models.CharField(max_length=120)
    year = models.PositiveSmallIntegerField()
    mileage_km = models.PositiveIntegerField(default=0)
    power_cv = models.PositiveSmallIntegerField(default=150)
    fuel_type = models.CharField(max_length=32, default="gasolina")
    transmission = models.CharField(max_length=32, default="automatico")
    estimated_min_eur = models.PositiveIntegerField()
    estimated_ideal_eur = models.PositiveIntegerField()
    estimated_max_eur = models.PositiveIntegerField()
    requester_name = models.CharField(max_length=120)
    requester_email = models.EmailField()
    requester_phone = EncryptedTextField(blank=True, default="", crypto_context="valuation_phone")
    notes = EncryptedTextField(blank=True, default="", crypto_context="valuation_notes")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending", db_index=True)
    admin_appraised_eur = models.PositiveIntegerField(null=True, blank=True)
    admin_notes = EncryptedTextField(blank=True, default="", crypto_context="valuation_admin_notes")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_valuations",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    @property
    def reference_code(self) -> str:
        return f"VM-TAS-{str(self.public_id).split('-')[0].upper()}"

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["status", "created_at"]),
        ]


from django.db.models.signals import post_delete, post_save  # noqa: E402
from django.dispatch import receiver  # noqa: E402

CATALOG_EPOCH_CACHE_KEY = "vertice:catalog_epoch:v1"

CATALOG_CACHE_KEYS = (
    "vertice:catalog_metadata:v2",
    "vertice:home_curated:anon:v2",
    "vertice:catalog_pulse:v1",
    "vertice:admin_ribbon_global:v1",
    "vertice:admin_analytics_overview:v1",
)


def get_catalog_cache_epoch() -> int:
    from django.core.cache import cache

    val = cache.get(CATALOG_EPOCH_CACHE_KEY)
    if val is None:
        val = 1
        cache.set(CATALOG_EPOCH_CACHE_KEY, val, timeout=None)
    return int(val)


def bump_catalog_cache_epoch() -> int:
    from django.core.cache import cache

    try:
        return int(cache.incr(CATALOG_EPOCH_CACHE_KEY))
    except ValueError:
        nxt = int(cache.get(CATALOG_EPOCH_CACHE_KEY) or 1) + 1
        cache.set(CATALOG_EPOCH_CACHE_KEY, nxt, timeout=None)
        return nxt


@receiver([post_save, post_delete], sender=VehicleListing)
@receiver([post_save, post_delete], sender=ListingImage)
@receiver([post_save, post_delete], sender=ListingPriceHistory)
@receiver([post_save, post_delete], sender=Brand)
@receiver([post_save, post_delete], sender=VehicleCategory)
@receiver([post_save, post_delete], sender=DynamicAttributeDefinition)
def _invalidate_catalog_caches(**_kwargs) -> None:
    from django.core.cache import cache

    cache.delete_many(CATALOG_CACHE_KEYS)
    bump_catalog_cache_epoch()


@receiver([post_save, post_delete], sender=ValuationReviewRequest)
@receiver([post_save, post_delete], sender=ListingAbuseReport)
@receiver([post_save, post_delete], sender=SellerContactRequest)
@receiver([post_save, post_delete], sender=ViewingAppointment)
def _invalidate_admin_ribbon_cache(**_kwargs) -> None:
    from django.core.cache import cache

    cache.delete_many(("vertice:admin_ribbon_global:v1", "vertice:admin_analytics_overview:v1"))
    bump_catalog_cache_epoch()


