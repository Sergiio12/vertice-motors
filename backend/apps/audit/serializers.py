from rest_framework import serializers

from apps.audit.models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    metadata = serializers.JSONField(read_only=True)

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor_identifier",
            "actor_role",
            "domain",
            "action",
            "target_type",
            "target_id",
            "outcome",
            "summary",
            "metadata",
            "prev_hash",
            "entry_hash",
            "created_at",
        ]
