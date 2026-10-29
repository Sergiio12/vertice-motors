from rest_framework import serializers

from apps.legal_internal.models import DeveloperLiabilityNotice, DeveloperLiabilityNoticeVersion


class DeveloperLiabilityNoticeVersionSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeveloperLiabilityNoticeVersion
        fields = [
            "version_number",
            "title",
            "body",
            "legal_review_advisory",
            "change_reason",
            "changed_by_identifier",
            "created_at",
        ]


class DeveloperLiabilityNoticeSerializer(serializers.ModelSerializer):
    versions = DeveloperLiabilityNoticeVersionSerializer(many=True, read_only=True)
    can_edit = serializers.SerializerMethodField()

    class Meta:
        model = DeveloperLiabilityNotice
        fields = [
            "title",
            "body",
            "legal_review_advisory",
            "current_version",
            "updated_at",
            "can_edit",
            "versions",
        ]

    def get_can_edit(self, obj) -> bool:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return request.user.has_platform_perm("legal_internal.edit_developer_liability_notice")


class DeveloperLiabilityNoticeUpdateSerializer(serializers.Serializer):
    title = serializers.CharField(min_length=10, max_length=220)
    body = serializers.CharField(min_length=60, max_length=8000)
    legal_review_advisory = serializers.CharField(min_length=20, max_length=2000, required=False)
    change_reason = serializers.CharField(min_length=6, max_length=280)

    def validate(self, attrs):
        for field in ("title", "body", "legal_review_advisory"):
            val = attrs.get(field, "")
            if "<script" in val.lower() or "javascript:" in val.lower():
                raise serializers.ValidationError({field: "No se admite código ejecutable ni HTML activo."})
        return attrs
