"""Modelos de usuarios, roles configurables, sesiones revocables y recuperación de cuenta."""
from __future__ import annotations

import secrets
import uuid
from datetime import timedelta

import pyotp
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.cache import cache
from django.db import models, transaction
from django.utils import timezone

from apps.accounts.permissions_catalog import (
    ALL_PERMISSIONS,
    DEFAULT_ROLE_DEFINITIONS,
    normalize_role_slug,
)
from vertice_config.crypto import EncryptedJSONField, EncryptedTextField

ROLE_DEFINITIONS_CACHE_KEY = "vertice:role_defs_map:v2"


def invalidate_role_definitions_cache() -> None:
    cache.delete(ROLE_DEFINITIONS_CACHE_KEY)


def get_cached_role_definitions_map() -> dict[str, dict]:
    cached = cache.get(ROLE_DEFINITIONS_CACHE_KEY)
    if isinstance(cached, dict) and cached:
        return cached
    role_map: dict[str, dict] = {
        preset["slug"]: {
            "slug": preset["slug"],
            "name": preset["name"],
            "hierarchy_level": preset["hierarchy_level"],
            "requires_mfa": preset["requires_mfa"],
            "permissions": list(preset["permissions"]),
        }
        for preset in DEFAULT_ROLE_DEFINITIONS
    }
    for role_obj in RoleDefinition.objects.all():
        role_map[role_obj.slug] = {
            "slug": role_obj.slug,
            "name": role_obj.name,
            "hierarchy_level": role_obj.hierarchy_level,
            "requires_mfa": role_obj.requires_mfa,
            "permissions": role_obj.clean_permissions(),
        }
    cache.set(ROLE_DEFINITIONS_CACHE_KEY, role_map, timeout=600)
    return role_map


class RoleDefinition(models.Model):
    slug = models.SlugField(max_length=48, unique=True)
    name = models.CharField(max_length=96)
    description = models.CharField(max_length=300, blank=True, default="")
    hierarchy_level = models.PositiveSmallIntegerField(default=15)
    is_system = models.BooleanField(default=False)
    requires_mfa = models.BooleanField(default=False)
    permissions = EncryptedJSONField(
        default=list,
        blank=True,
        require_aead=True,
        crypto_context="role_permissions",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-hierarchy_level", "name"]

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        invalidate_role_definitions_cache()

    def delete(self, *args, **kwargs):
        res = super().delete(*args, **kwargs)
        invalidate_role_definitions_cache()
        return res

    def clean_permissions(self) -> list[str]:
        return [p for p in (self.permissions or []) if p in ALL_PERMISSIONS]

    def __str__(self) -> str:
        return f"{self.name} ({self.slug})"


class UserManager(BaseUserManager):
    def create_user(self, email: str, password: str | None = None, **extra_fields):
        if not email:
            raise ValueError("El correo electrónico es obligatorio.")
        normalized_email = self.normalize_email(email).strip().lower()
        raw_role = extra_fields.pop("role_slug", "user")
        role_slug = normalize_role_slug(raw_role)
        if role_slug == "admin":
            extra_fields.setdefault("is_staff", True)
        user = self.model(email=normalized_email, role_slug=role_slug, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields["role_slug"] = "admin"
        return self.create_user(email=email, password=password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    STATUS_CHOICES = [
        ("active", "Activa"),
        ("suspended", "Suspendida"),
        ("deleted", "Eliminada"),
    ]
    SELLER_TYPE_CHOICES = [
        ("private", "Particular"),
        ("professional", "Vendedor profesional"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    email = models.EmailField(unique=True, db_index=True)
    full_name = models.CharField(max_length=140)
    phone = EncryptedTextField(blank=True, default="", crypto_context="user_phone")
    city = models.CharField(max_length=80, blank=True, default="")
    seller_type = models.CharField(max_length=24, choices=SELLER_TYPE_CHOICES, default="private")
    company_name = models.CharField(max_length=140, blank=True, default="")

    role_slug = models.SlugField(max_length=48, default="user", db_index=True)
    custom_permissions = EncryptedJSONField(
        default=list,
        blank=True,
        require_aead=True,
        crypto_context="user_custom_permissions",
    )

    account_status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="active", db_index=True)
    sanction_reason = models.CharField(max_length=280, blank=True, default="")
    sanctioned_at = models.DateTimeField(null=True, blank=True)
    email_verified = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    # Segundo factor TOTP opcional (exigible por política administrativa) — cifrado en reposo AES-256-GCM
    mfa_enabled = models.BooleanField(default=False)
    mfa_secret = EncryptedTextField(blank=True, default="", crypto_context="user_mfa_secret")

    marketing_opt_in = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        if self.full_name:
            self.full_name = self.full_name.strip()
        self.role_slug = normalize_role_slug(self.role_slug)
        if self.role_slug == "admin":
            self.is_staff = True
        self.__dict__.pop("_role_def_cache", None)
        self.__dict__.pop("_effective_perms_cache", None)
        super().save(*args, **kwargs)

    @property
    def is_platform_admin(self) -> bool:
        return bool(
            self.is_active
            and self.account_status == "active"
            and (self.role_slug == "admin" or self.is_superuser)
        )

    def get_role_definition(self) -> dict:
        cached = self.__dict__.get("_role_def_cache")
        if cached is not None:
            return cached
        normalized = normalize_role_slug(self.role_slug)
        role_map = get_cached_role_definitions_map()
        resolved = role_map.get(normalized) or DEFAULT_ROLE_DEFINITIONS[0]
        self.__dict__["_role_def_cache"] = resolved
        return resolved

    @property
    def hierarchy_level(self) -> int:
        if self.is_superuser or self.role_slug == "admin":
            return 100
        return int(self.get_role_definition()["hierarchy_level"])

    def requires_admin_mfa(self) -> bool:
        """MFA obligatorio solo si la política publicada lo exige para administración."""
        if not (self.is_superuser or self.role_slug == "admin"):
            return bool(self.get_role_definition().get("requires_mfa", False))
        from apps.platform_config.services import get_published_section

        return bool(get_published_section("security_critical").get("require_admin_mfa", False))

    def get_effective_permissions(self) -> set[str]:
        cached = self.__dict__.get("_effective_perms_cache")
        if cached is not None:
            return cached
        if not self.is_active or self.account_status != "active":
            empty: set[str] = set()
            self.__dict__["_effective_perms_cache"] = empty
            return empty
        if self.is_superuser or self.role_slug == "admin":
            all_perms = set(ALL_PERMISSIONS.keys())
            self.__dict__["_effective_perms_cache"] = all_perms
            return all_perms
        role_perms = set(self.get_role_definition().get("permissions", []))
        extra = {p for p in (self.custom_permissions or []) if p in ALL_PERMISSIONS}
        effective = role_perms | extra
        self.__dict__["_effective_perms_cache"] = effective
        return effective

    def has_platform_perm(self, perm_code: str) -> bool:
        return perm_code in self.get_effective_permissions()

    def ensure_mfa_secret(self) -> str:
        if not self.mfa_secret:
            self.mfa_secret = pyotp.random_base32()
            self.save(update_fields=["mfa_secret", "updated_at"])
        return self.mfa_secret

    def mfa_provisioning_uri(self) -> str:
        return pyotp.TOTP(self.mfa_secret).provisioning_uri(
            name=self.email,
            issuer_name="VERTICE Motors",
        )

    def verify_totp(self, code: str) -> bool:
        if not self.mfa_secret or not code:
            return False
        normalized = str(code).strip().replace(" ", "")
        if not normalized.isdigit() or len(normalized) != 6:
            return False
        totp = pyotp.TOTP(self.mfa_secret)
        return bool(totp.verify(normalized, valid_window=1))

    def regenerate_mfa_backup_codes(self, count: int = 8) -> list[str]:
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        plaintext_codes: list[str] = []
        with transaction.atomic():
            self.mfa_backup_codes.all().delete()
            new_rows: list[MfaBackupCode] = []
            for _ in range(max(4, min(12, count))):
                raw = "".join(secrets.choice(alphabet) for _ in range(12))
                formatted = f"{raw[:4]}-{raw[4:8]}-{raw[8:]}"
                plaintext_codes.append(formatted)
                new_rows.append(
                    MfaBackupCode(
                        user=self,
                        code_prefix=raw[:4],
                        code_hash=make_password(raw),
                    )
                )
            MfaBackupCode.objects.bulk_create(new_rows)
        return plaintext_codes

    def consume_mfa_backup_code(self, raw_code: str) -> bool:
        normalized = str(raw_code or "").strip().upper().replace("-", "").replace(" ", "")
        if len(normalized) < 8:
            return False
        with transaction.atomic():
            candidates = list(
                self.mfa_backup_codes.select_for_update().filter(
                    used_at__isnull=True,
                    code_prefix=normalized[:4],
                )
            )
            for candidate in candidates:
                if check_password(normalized, candidate.code_hash):
                    candidate.used_at = timezone.now()
                    candidate.save(update_fields=["used_at"])
                    return True
        return False

    def __str__(self) -> str:
        return f"{self.email} ({self.role_slug})"


class UserSession(models.Model):
    session_token = models.CharField(max_length=64, unique=True, db_index=True)
    django_session_key = models.CharField(max_length=64, blank=True, default="", db_index=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="tracked_sessions")
    user_agent = EncryptedTextField(blank=True, default="", crypto_context="session_user_agent")
    ip_hash = models.CharField(max_length=64, blank=True, default="")
    mfa_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    is_revoked = models.BooleanField(default=False, db_index=True)

    class Meta:
        ordering = ["-last_seen_at"]

    @classmethod
    def create_for_request(
        cls,
        *,
        user: User,
        django_session_key: str,
        user_agent: str,
        ip_hash: str,
        mfa_verified: bool,
        ttl_minutes: int = 480,
    ) -> UserSession:
        return cls.objects.create(
            session_token=secrets.token_urlsafe(32),
            django_session_key=django_session_key or "",
            user=user,
            user_agent=(user_agent or "")[:240],
            ip_hash=ip_hash,
            mfa_verified=mfa_verified,
            expires_at=timezone.now() + timedelta(minutes=max(15, ttl_minutes)),
        )


class PasswordResetToken(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="password_reset_tokens")
    token_hash = models.CharField(max_length=64, unique=True, db_index=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class MfaBackupCode(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="mfa_backup_codes")
    code_prefix = models.CharField(max_length=8, db_index=True)
    code_hash = models.CharField(max_length=256)
    used_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
        indexes = [
            models.Index(fields=["user", "used_at", "code_prefix"]),
        ]


from django.db.models.signals import post_delete, post_save  # noqa: E402
from django.dispatch import receiver  # noqa: E402


@receiver([post_save, post_delete], sender=User)
def _invalidate_admin_ribbon_on_user_change(**_kwargs) -> None:
    from django.core.cache import cache

    cache.delete_many(("vertice:admin_ribbon_global:v1", "vertice:admin_analytics_overview:v1"))

