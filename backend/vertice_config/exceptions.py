"""Gestión controlada de excepciones de API sin exponer trazas ni detalles internos."""
from __future__ import annotations

import logging

from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger("vertice.security")


def safe_exception_handler(exc: Exception, context: dict) -> Response:
    if isinstance(exc, DjangoValidationError):
        detail = exc.message_dict if hasattr(exc, "message_dict") else exc.messages
        return Response(
            {
                "error": {
                    "code": "validation_error",
                    "message": "Los datos proporcionados no superaron la validación del servidor.",
                    "details": detail,
                }
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    response = exception_handler(exc, context)
    if response is not None:
        code = getattr(exc, "default_code", "request_error")
        if isinstance(exc, Http404):
            code = "not_found"
        elif isinstance(exc, PermissionDenied):
            code = "permission_denied"
        elif isinstance(exc, APIException) and hasattr(exc, "get_codes"):
            raw_codes = exc.get_codes()
            if isinstance(raw_codes, str):
                code = raw_codes

        return Response(
            {
                "error": {
                    "code": str(code),
                    "message": _extract_safe_message(response.data),
                    "details": response.data if isinstance(response.data, dict) else {"items": response.data},
                }
            },
            status=response.status_code,
            headers=dict(response.headers),
        )

    # Excepción no prevista: se registra internamente y se devuelve respuesta genérica segura
    logger.exception("Error interno controlado en vista %s", context.get("view"))
    return Response(
        {
            "error": {
                "code": "internal_server_error",
                "message": "No ha sido posible completar la operación en este momento.",
            }
        },
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )


def _extract_safe_message(data: object) -> str:
    if isinstance(data, dict):
        if "detail" in data and isinstance(data["detail"], str):
            return data["detail"]
        for value in data.values():
            if isinstance(value, str):
                return value
            if isinstance(value, list) and value and isinstance(value[0], str):
                return value[0]
    if isinstance(data, list) and data and isinstance(data[0], str):
        return data[0]
    return "Solicitud rechazada por validación o permisos."
