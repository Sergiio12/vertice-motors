"""Serializadores seguros de cuentas, perfiles, sesiones y administración de roles."""
from __future__ import annotations

from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from apps.accounts.models import RoleDefinition, User, UserSession
from apps.accounts.permissions_catalog import ALL_PERMISSIONS, ALLOWED_ROLE_SLUGS


class UserProfileSerializer(serializers.ModelSerializer):
    permissions = serializers.SerializerMethodField()
    role_name = serializers.SerializerMethodField()
    requires_mfa = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "public_id",
            "email",
            "full_name",
            "phone",
            "city",
            "seller_type",
            "company_name",
            "role_slug",
            "role_name",
            "account_status",
            "sanction_reason",
            "sanctioned_at",
            "email_verified",
            "mfa_enabled",
            "requires_mfa",
            "marketing_opt_in",
            "permissions",
            "created_at",
        ]
        read_only_fields = [
            "public_id",
            "email",
            "role_slug",
            "role_name",
            "account_status",
            "sanction_reason",
            "sanctioned_at",
            "email_verified",
            "mfa_enabled",
            "requires_mfa",
            "permissions",
            "created_at",
        ]

    def get_permissions(self, obj: User) -> list[str]:
        return sorted(obj.get_effective_permissions())

    def get_role_name(self, obj: User) -> str:
        return str(obj.get_role_definition().get("name", obj.role_slug))

    def get_requires_mfa(self, obj: User) -> bool:
        return bool(obj.mfa_enabled or obj.requires_admin_mfa())


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """Restringe estrictamente los campos editables por el titular de la cuenta."""

    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)

    FORBIDDEN_SELF_FIELDS = {
        "role_slug",
        "is_staff",
        "is_superuser",
        "custom_permissions",
        "account_status",
        "mfa_enabled",
        "mfa_secret",
        "email_verified",
    }

    class Meta:
        model = User
        fields = [
            "full_name",
            "phone",
            "city",
            "seller_type",
            "company_name",
            "marketing_opt_in",
        ]

    def validate(self, attrs):
        raw = getattr(self, "initial_data", {}) or {}
        attempted_forbidden = self.FORBIDDEN_SELF_FIELDS.intersection(raw.keys())
        if attempted_forbidden:
            raise serializers.ValidationError(
                {"security": "No está permitido modificar atributos de rol, estado o privilegios desde el perfil."}
            )
        return attrs


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=10, max_length=128)
    full_name = serializers.CharField(max_length=140)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    account_kind = serializers.ChoiceField(
        choices=[("user", "Usuario"), ("buyer", "Usuario"), ("seller", "Usuario")],
        required=False,
        default="user",
    )
    seller_type = serializers.ChoiceField(
        choices=[("private", "Particular"), ("professional", "Profesional")],
        required=False,
        default="private",
    )
    company_name = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    accept_terms = serializers.BooleanField(required=False, default=True)
    marketing_opt_in = serializers.BooleanField(required=False, default=False)

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email=normalized).exists():
            raise serializers.ValidationError("No es posible completar el registro con los datos indicados.")
        return normalized

    def validate_accept_terms(self, value: bool) -> bool:
        if not value:
            raise serializers.ValidationError("Debe aceptar las condiciones de uso y la política de privacidad.")
        return value

    def validate_password(self, value: str) -> str:
        validate_password(value)
        return value

    def validate(self, attrs):
        raw = getattr(self, "initial_data", {}) or {}
        for forbidden in ("role_slug", "is_superuser", "is_staff", "custom_permissions"):
            if forbidden in raw:
                raise serializers.ValidationError({forbidden: "Atributo protegido no admitido en el registro."})
        return attrs


class UserSessionSerializer(serializers.ModelSerializer):
    is_current = serializers.SerializerMethodField()
    device_summary_es = serializers.SerializerMethodField()

    class Meta:
        model = UserSession
        fields = [
            "session_token",
            "user_agent",
            "device_summary_es",
            "mfa_verified",
            "created_at",
            "last_seen_at",
            "expires_at",
            "is_revoked",
            "is_current",
        ]

    def get_is_current(self, obj: UserSession) -> bool:
        request = self.context.get("request")
        if not request:
            return False
        return request.session.get("vm_tracked_session_id") == obj.session_token

    def get_device_summary_es(self, obj: UserSession) -> str:
        ua = (obj.user_agent or "").lower()
        if "edg/" in ua or "edge/" in ua:
            browser = "Navegador Edge"
        elif "firefox/" in ua:
            browser = "Navegador Firefox"
        elif "chrome/" in ua or "chromium" in ua or "crios" in ua:
            browser = "Navegador Chrome"
        elif "safari/" in ua:
            browser = "Navegador Safari"
        else:
            browser = "Navegador web"

        if "iphone" in ua:
            platform = "iPhone"
        elif "ipad" in ua:
            platform = "iPad"
        elif "android" in ua:
            platform = "Teléfono Android"
        elif "macintosh" in ua or "mac os" in ua:
            platform = "Ordenador Mac"
        elif "windows" in ua:
            platform = "Ordenador Windows"
        elif "linux" in ua:
            platform = "Ordenador Linux"
        else:
            platform = "Dispositivo verificado"

        mfa_txt = "Doble verificación MFA activa" if obj.mfa_verified else "Acceso estándar protegido"
        return f"{browser} en {platform} · {mfa_txt}"


class RoleDefinitionSerializer(serializers.ModelSerializer):
    permissions = serializers.ListField(
        child=serializers.CharField(max_length=80),
        required=False,
        default=list,
    )

    class Meta:
        model = RoleDefinition
        fields = [
            "slug",
            "name",
            "description",
            "hierarchy_level",
            "is_system",
            "requires_mfa",
            "permissions",
            "updated_at",
        ]
        read_only_fields = ["is_system", "updated_at"]

    def validate_hierarchy_level(self, value: int) -> int:
        if value < 1 or value >= 100:
            raise serializers.ValidationError("El nivel jerárquico de roles personalizados debe situarse entre 1 y 95.")
        return value

    def validate_permissions(self, value: list[str]) -> list[str]:
        if not isinstance(value, list):
            raise serializers.ValidationError("Los permisos deben enviarse como una lista.")
        unknown = [p for p in value if p not in ALL_PERMISSIONS]
        if unknown:
            raise serializers.ValidationError(f"Permisos desconocidos no admitidos: {', '.join(unknown)}")
        return sorted(set(value))


class AdminUserUpdateSerializer(serializers.Serializer):
    account_status = serializers.ChoiceField(choices=["active", "suspended"], required=False)
    sanction_reason = serializers.CharField(max_length=280, required=False, allow_blank=True)
    role_slug = serializers.SlugField(max_length=48, required=False)
    full_name = serializers.CharField(max_length=140, required=False)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    city = serializers.CharField(max_length=80, required=False, allow_blank=True)
    seller_type = serializers.ChoiceField(choices=["private", "professional"], required=False)
    company_name = serializers.CharField(max_length=140, required=False, allow_blank=True)
    custom_permissions = serializers.ListField(
        child=serializers.CharField(max_length=80),
        required=False,
    )

    def validate_role_slug(self, value: str) -> str:
        slug = value.strip().lower()
        if slug not in ALLOWED_ROLE_SLUGS:
            raise serializers.ValidationError("Solo existen dos roles admitidos en la plataforma: 'admin' y 'user'.")
        return slug

    def validate_custom_permissions(self, value: list[str]) -> list[str]:
        unknown = [p for p in value if p not in ALL_PERMISSIONS]
        if unknown:
            raise serializers.ValidationError(f"Permisos desconocidos: {', '.join(unknown)}")
        return sorted(set(value))


def actor_can_grant_permissions(actor: User, requested_perms: set[str]) -> bool:
    if actor.role_slug == "admin" or actor.is_superuser:
        return requested_perms.issubset(ALL_PERMISSIONS.keys())
    return False
