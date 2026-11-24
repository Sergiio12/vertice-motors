"""TDD Tier 26: Lectura autorizada de detalle propio (GET /seller/listings/<public_id>/) y sincronización de portada al borrar imagen."""
from __future__ import annotations

import pytest

from apps.accounts.models import User
from apps.catalog.models import Brand, ListingImage, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_seller_listing_detail_get_returns_images_and_hides_drafts_from_standard_user(seeded_db):
    owner = User.objects.create_user(
        email="owner.t26@test.local",
        password="SafePassword!2026#Own",
        full_name="Propietario T26",
        role_slug="user",
    )
    stranger = User.objects.create_user(
        email="stranger.t26@test.local",
        password="SafePassword!2026#Str",
        full_name="Ajeno T26",
        role_slug="user",
    )
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.filter(categories=cat).first()

    listing = VehicleListing.objects.create(
        owner=owner,
        category=cat,
        brand=brand,
        model_name="911 Carrera",
        title="Porsche 911 Carrera T26",
        year=2023,
        price_eur=89000,
        mileage_km=14000,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        color="Negro",
        province="Madrid",
        city="Madrid",
        description="Unidad nacional cuidada.",
        cover_image_url="/media/vehicles/img1.jpg",
        status="pending_moderation",
    )
    img1 = ListingImage.objects.create(
        listing=listing,
        image_url="/media/vehicles/img1.jpg",
        alt_text="Frontal",
        display_order=0,
    )
    img2 = ListingImage.objects.create(
        listing=listing,
        image_url="/media/vehicles/img2.jpg",
        alt_text="Interior",
        display_order=1,
    )

    owner_client = login_api_client(owner, "SafePassword!2026#Own")
    stranger_client = login_api_client(stranger, "SafePassword!2026#Str")

    # El propietario obtiene su anuncio con todas sus fotografías aunque esté pendiente de revisión
    resp_ok = owner_client.get(f"/api/v1/seller/listings/{listing.public_id}/")
    assert resp_ok.status_code == 200
    assert len(resp_ok.json()["images"]) == 2

    # Un usuario ajeno recibe 403
    resp_forbidden = stranger_client.get(f"/api/v1/seller/listings/{listing.public_id}/")
    assert resp_forbidden.status_code == 403

    # Al borrar la primera foto (portada actual), cover_image_url se actualiza automáticamente a la siguiente foto
    del_resp = owner_client.delete(f"/api/v1/seller/listings/{listing.public_id}/images/{img1.pk}/")
    assert del_resp.status_code == 204
    listing.refresh_from_db()
    assert listing.cover_image_url == img2.image_url

    # Si un anuncio pasa a draft, el usuario estándar recibe 404 (aislamiento de borradores)
    listing.status = "draft"
    listing.save(update_fields=["status"])
    resp_draft = owner_client.get(f"/api/v1/seller/listings/{listing.public_id}/")
    assert resp_draft.status_code == 404
