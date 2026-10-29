"""Modelos de usuarios, roles configurables, sesiones revocables y recuperación de cuenta."""
from __future__ import annotations

import secrets
import uuid
from datetime import timedelta

import pyotp
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models, transaction
from django.utils import timezone
from django.utils.text import slugify

from apps.accounts.permissions_catalog import ALL_PERMISSIONS, DEFAULT_ROLE_DEFINITIONS
from vertice_config.crypto import EncryptedJSONField, EncryptedTextField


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

    def clean_permissions(self) -> list[str]:
        return [p for p in (self.permissions or []) if p in ALL_PERMISSIONS]

    def __str__(self) -> str:
        return f"{self.name} ({self.slug})"


class UserManager(BaseUserManager):
    def create_user(self, email: str, password: str | None = None, **extra_fields):
        if not email:
            raise ValueError("El correo electrónico es obligatorio.")
        normalized_email = self.normalize_email(email).strip().lower()
        role_slug = extra_fields.pop("role_slug", "buyer")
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
        extra_fields["role_slug"] = "superadmin"
        return self.create_user(email=email, password=password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    STATUS_CHOICES = [
        ("active", "Activa"),
        ("suspended", "Suspendida"),
        ("deleted", "Eliminada"),
    ]
    SELLER_TYPE_CHOICES = [
        ("private", "Particular"),
        ("dealer", "Profesional / Concesionario"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    email = models.EmailField(unique=True, db_index=True)
    full_name = models.CharField(max_length=140)
    phone = EncryptedTextField(blank=True, default="", crypto_context="user_phone")
    city = models.CharField(max_length=80, blank=True, default="")
    seller_type = models.CharField(max_length=24, choices=SELLER_TYPE_CHOICES, default="private")
    company_name = models.CharField(max_length=140, blank=True, default="")
    dealer_slug = models.SlugField(max_length=160, unique=True, null=True, blank=True, db_index=True)
    dealer_verified = models.BooleanField(default=False, db_index=True)
    dealer_bio = models.CharField(max_length=600, blank=True, default="")
    dealer_schedule = models.CharField(max_length=160, blank=True, default="")

    role_slug = models.SlugField(max_length=48, default="buyer", db_index=True)
    custom_permissions = EncryptedJSONField(
        default=list,
        blank=True,
        require_aead=True,
        crypto_context="user_custom_permissions",
    )

    account_status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="active", db_index=True)
    email_verified = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    # MFA TOTP (obligatorio para roles con requires_mfa=True) — cifrado en reposo AES-256-GCM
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
        if self.seller_type == "dealer" and not self.dealer_slug:
            base = slugify(self.company_name or self.full_name) or "concesionario"
            candidate = base[:140]
            if User.objects.exclude(pk=self.pk).filter(dealer_slug=candidate).exists():
                candidate = f"{base[:130]}-{str(self.public_id)[:6]}"
            self.dealer_slug = candidate
            if kwargs.get("update_fields") is not None:
                kwargs["update_fields"] = list(set(kwargs["update_fields"]) | {"dealer_slug"})
        super().save(*args, **kwargs)

    def get_role_definition(self) -> dict:
        role_obj = RoleDefinition.objects.filter(slug=self.role_slug).first()
        if role_obj is not None:
            return {
                "slug": role_obj.slug,
                "name": role_obj.name,
                "hierarchy_level": role_obj.hierarchy_level,
                "requires_mfa": role_obj.requires_mfa,
                "permissions": role_obj.clean_permissions(),
            }
        for preset in DEFAULT_ROLE_DEFINITIONS:
            if preset["slug"] == self.role_slug:
                return preset
        return DEFAULT_ROLE_DEFINITIONS[0]

    @property
    def hierarchy_level(self) -> int:
        if self.is_superuser or self.role_slug == "superadmin":
            return 100
        return int(self.get_role_definition()["hierarchy_level"])

    def requires_admin_mfa(self) -> bool:
        if self.is_superuser or self.role_slug in ("admin", "superadmin"):
            return True
        return bool(self.get_role_definition().get("requires_mfa", False))

    def get_effective_permissions(self) -> set[str]:
        if not self.is_active or self.account_status != "active":
            return set()
        if self.is_superuser and self.role_slug == "superadmin":
            return set(ALL_PERMISSIONS.keys())
        role_perms = set(self.get_role_definition().get("permissions", []))
        extra = {p for p in (self.custom_permissions or []) if p in ALL_PERMISSIONS}
        return role_perms | extra

    def has_platform_perm(self, perm_code: str) -> bool:
        return perm_code in self.get_effective_permissions()

    def ensure_mfa_secret(self) -> str:
        if not self.mfa_secret:
            self.mfa_secret = pyotp.random_base32()
            self.save(update_fields=["mfa_secret", "updated_at"])
        return self.mfa_secret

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

