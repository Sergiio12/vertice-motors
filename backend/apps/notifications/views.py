from __future__ import annotations

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record_audit_event
from apps.notifications.models import InAppNotification, SavedSearchAlert
from apps.notifications.serializers import InAppNotificationSerializer, SavedSearchAlertSerializer
from apps.platform_config.services import get_published_section


class SavedSearchAlertListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        mods = get_published_section("modules_features")
        if not mods.get("saved_search_alerts", True):
            return Response({"results": [], "disabled": True})
        alerts = list(SavedSearchAlert.objects.filter(user=request.user).order_by("-created_at"))
        if not alerts:
            return Response({"results": []})
        return Response({"results": SavedSearchAlertSerializer(alerts, many=True).data})

    def post(self, request):
        mods = get_published_section("modules_features")
        if not mods.get("saved_search_alerts", True):
            return Response(
                {
                    "error": {
                        "code": "alerts_disabled",
                        "message": "Las alertas de búsqueda guardadas están desactivadas temporalmente.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if SavedSearchAlert.objects.filter(user=request.user).count() >= 25:
            return Response(
                {
                    "error": {
                        "code": "alerts_quota_reached",
                        "message": "Ha alcanzado el máximo de 25 alertas activas por cuenta.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        ser = SavedSearchAlertSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        alert = ser.save(user=request.user)
        record_audit_event(
            domain="notifications",
            action="saved_search_created",
            summary=f"Alerta de búsqueda '{alert.name}' creada.",
            request=request,
            target_type="SavedSearchAlert",
            target_id=str(alert.public_id),
        )
        return Response(SavedSearchAlertSerializer(alert).data, status=status.HTTP_201_CREATED)


class SavedSearchAlertBulkToggleView(APIView):
    """Activa o pausa en 1 clic todas las alertas de búsqueda (o una selección) del usuario."""

    permission_classes = [IsAuthenticated]
    MAX_BULK_IDS = 25

    def post(self, request):
        mods = get_published_section("modules_features")
        if not mods.get("saved_search_alerts", True):
            return Response(
                {
                    "error": {
                        "code": "alerts_disabled",
                        "message": "Las alertas de búsqueda guardadas están desactivadas temporalmente.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        raw_active = request.data.get("is_active", None)
        if not isinstance(raw_active, bool):
            return Response(
                {
                    "error": {
                        "code": "invalid_state",
                        "message": "Indique si desea activar o pausar sus alertas.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        qs = SavedSearchAlert.objects.filter(user=request.user)
        raw_ids = request.data.get("public_ids")
        if raw_ids is not None:
            if not isinstance(raw_ids, list) or not raw_ids or len(raw_ids) > self.MAX_BULK_IDS:
                return Response(
                    {
                        "error": {
                            "code": "invalid_bulk_selection",
                            "message": "Seleccione entre 1 y 25 alertas propias para actualizar.",
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            clean_ids = [str(item).strip() for item in raw_ids if str(item).strip()]
            qs = qs.filter(public_id__in=clean_ids)

        updated = qs.update(is_active=raw_active, updated_at=timezone.now())
        if updated:
            record_audit_event(
                domain="notifications",
                action="saved_search_bulk_toggled",
                summary=(
                    f"{updated} alerta(s) de búsqueda {'activadas' if raw_active else 'pausadas'} en una operación."
                ),
                request=request,
            )

        return Response({"is_active": raw_active, "updated_count": updated}, status=status.HTTP_200_OK)


class SavedSearchAlertDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, public_id):
        alert = get_object_or_404(SavedSearchAlert, public_id=public_id, user=request.user)
        ser = SavedSearchAlertSerializer(alert, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)

    def delete(self, request, public_id):
        alert = get_object_or_404(SavedSearchAlert, public_id=public_id, user=request.user)
        alert.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        mods = get_published_section("modules_features")
        if not mods.get("notifications_center", True):
            return Response({"unread_count": 0, "results": [], "disabled": True})

        items = list(InAppNotification.objects.filter(recipient=request.user).order_by("-created_at", "-id")[:60])
        if len(items) < 60:
            unread_count = sum(1 for item in items if not item.is_read)
        else:
            unread_count = InAppNotification.objects.filter(recipient=request.user, is_read=False).count()
        return Response(
            {
                "unread_count": unread_count,
                "results": InAppNotificationSerializer(items, many=True).data,
            }
        )


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, public_id):
        notif = get_object_or_404(InAppNotification, public_id=public_id, recipient=request.user)
        if not notif.is_read:
            notif.is_read = True
            notif.read_at = timezone.now()
            notif.save(update_fields=["is_read", "read_at"])
        return Response({"ok": True})


class NotificationMarkAllReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        updated = InAppNotification.objects.filter(recipient=request.user, is_read=False).update(
            is_read=True,
            read_at=timezone.now(),
        )
        return Response({"ok": True, "marked_count": updated})
