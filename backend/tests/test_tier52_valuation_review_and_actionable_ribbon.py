"""
Tier 52 TDD — Solicitudes reales de revisión de tasación (ValuationReviewRequest)
y barra superior de administración orientada exclusivamente a colas accionables.
"""
import pyotp
import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Brand, SellerContactRequest, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_valuation_review_request_lifecycle_and_status_ribbon_counter(users):
    VehicleListing.objects.all().delete()
    SellerContactRequest.objects.all().delete()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_porsche, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    brand_porsche.categories.add(cat_cars)

    admin_user = User.objects.create_user(
        email="admin.t52@verticemotors.es",
        password="Adm1n!StrongPass#2026",
        full_name="Elena Administradora",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    regular_user = User.objects.create_user(
        email="user.t52@verticemotors.es",
        password="User!StrongPass#2026",
        full_name="Carlos Usuario",
        role_slug="user",
        email_verified=True,
    )

    admin_client = login_api_client(admin_user, "Adm1n!StrongPass#2026", complete_mfa=True)
    user_client = login_api_client(regular_user, "User!StrongPass#2026")
    anon_client = APIClient()

    # 1. Estado inicial limpio: pending_valuations == 0
    r0 = admin_client.get("/api/v1/admin/status-ribbon/")
    assert r0.status_code == 200
    assert r0.json()["functional"]["pending_valuations"] == 0

    # 2. Un visitante o vendedor solicita revisión humana de tasación en servidor
    create_res = anon_client.post(
        "/api/v1/catalog/valuation-requests/",
        {
            "category_slug": "coches",
            "brand_slug": "porsche",
            "model_name": "911 Carrera GTS",
            "year": 2024,
            "mileage_km": 9500,
            "power_cv": 480,
            "fuel_type": "gasolina",
            "transmission": "automatico",
            "requester_name": "Alejandro Propietario",
            "requester_email": "alejandro@ejemplo.es",
            "requester_phone": "+34 622 333 444",
            "notes": "Libro oficial sellado, paquete Sport Chrono y pintura original.",
        },
        format="json",
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["reference_code"].startswith("VM-TAS-")
    assert created["status"] == "pending"
    assert created["estimated_ideal_eur"] > 0
    val_public_id = created["public_id"]

    # 3. Control de acceso estricto: anónimo y rol user NO pueden listar ni resolver tasaciones
    assert anon_client.get("/api/v1/admin/valuations/").status_code in (401, 403)
    assert user_client.get("/api/v1/admin/valuations/").status_code == 403

    # 4. El ribbon del administrador refleja pending_valuations == 1 sin inflar unread_inquiries
    r1 = admin_client.get("/api/v1/admin/status-ribbon/")
    assert r1.status_code == 200
    fn1 = r1.json()["functional"]
    assert fn1["pending_valuations"] == 1
    assert fn1["unread_inquiries"] == 0

    # 5. El administrador lista y resuelve la tasación en /api/v1/admin/valuations/
    list_res = admin_client.get("/api/v1/admin/valuations/")
    assert list_res.status_code == 200
    list_body = list_res.json()
    assert list_body["summary"]["pending_count"] == 1
    assert len(list_body["results"]) == 1
    assert list_body["results"][0]["requester_phone"] == "+34 622 333 444"

    review_res = admin_client.post(
        f"/api/v1/admin/valuations/{val_public_id}/review/",
        {
            "decision": "review",
            "admin_appraised_eur": 154500,
            "admin_notes": "Valoración confirmada atendiendo a estado y equipamiento Sport Chrono.",
        },
        format="json",
    )
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "reviewed"
    assert review_res.json()["admin_appraised_eur"] == 154500

    # 6. Tras resolver, pending_valuations vuelve a 0
    r2 = admin_client.get("/api/v1/admin/status-ribbon/")
    assert r2.status_code == 200
    assert r2.json()["functional"]["pending_valuations"] == 0
