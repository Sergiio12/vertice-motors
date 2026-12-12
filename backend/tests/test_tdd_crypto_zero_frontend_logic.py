"""
Suite TDD Ciclo 5 (Red -> Green -> Refactor) — Criptografía Extremo a Extremo y 100 % Operaciones en Backend:
1. Cifrado autenticado en reposo (AES-256-GCM + HKDF-SHA256) para secretos MFA y datos personales sensibles en BD.
2. Canal API cifrado en capa de aplicación (ECDH P-256 + HKDF-SHA256 + AES-256-GCM) con protección anti-replay y AAD vinculada a método+ruta.
3. Modo estricto de sobre cifrado obligatorio (API_REQUIRE_ENCRYPTED_CHANNEL) y cortafuegos perimetral JSON (anti-null-byte, anti-prototype-pollution, límite de profundidad).
4. Motor 100 % Backend de cálculo fiscal/financiero exacto (/quote/), comparador servidor (/compare/) y acciones permitidas de máquina de estados (allowed_actions).
"""
from __future__ import annotations

import base64
import json
import os
import time
import uuid

import pyotp
import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.db import connection
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Brand, SellerContactRequest, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


def _make_listing(owner: User, *, slug: str = "porsche-gt3-touring", price: int = 100000, km: int = 6000, cv: int = 510) -> VehicleListing:
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    return VehicleListing.objects.create(
        slug=slug,
        owner=owner,
        category=cat,
        brand=brand,
        model_name="911 GT3 Touring",
        title=f"Porsche 911 GT3 {slug}",
        year=2024,
        price_eur=price,
        mileage_km=km,
        power_cv=cv,
        fuel_type="gasolina",
        transmission="manual",
        province="Madrid",
        city="Madrid",
        status="published",
        published_at=timezone.now(),
        description="Unidad revisada con historial completo de mantenimiento oficial.",
    )


def _perform_ecdh_handshake(client: APIClient) -> tuple[str, bytes]:
    client_priv = ec.generate_private_key(ec.SECP256R1())
    client_pub_spki = client_priv.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    resp = client.post(
        "/api/v1/security/channel/handshake/",
        {"clientPublicKeySpkiB64": base64.b64encode(client_pub_spki).decode("ascii")},
        format="json",
    )
    assert resp.status_code == 200
    body = resp.json()
    channel_id = body["channelId"]
    server_pub = serialization.load_der_public_key(base64.b64decode(body["serverPublicKeySpkiB64"]))
    shared_secret = client_priv.exchange(ec.ECDH(), server_pub)
    aes_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode("utf-8"),
        info=b"vertice-api-channel-v1",
    ).derive(shared_secret)
    return channel_id, aes_key


@pytest.mark.django_db
def test_sensitive_fields_encrypted_at_rest_in_database_with_aes256_gcm(users):
    secret_b32 = "JBSWY3DPEHPK3PXP"
    u = User.objects.create_user(
        email="crypto.admin@test.local",
        password="SafePassword!2026#Cry",
        full_name=" Laura Cripto ",
        phone="+34 699 888 777",
        role_slug="admin",
        mfa_enabled=True,
        mfa_secret=secret_b32,
    )
    listing = _make_listing(users["seller_b"])
    inq = SellerContactRequest.objects.create(
        listing=listing,
        sender_name="Comprador Privado",
        sender_email="priv@test.local",
        sender_phone="+34 611 000 111",
        message="Oferta confidencial sujeta a revisión mecánica.",
    )

    with connection.cursor() as cursor:
        cursor.execute("SELECT mfa_secret, phone FROM accounts_user WHERE id = %s", [u.pk])
        raw_mfa, raw_phone = cursor.fetchone()

        cursor.execute(
            "SELECT sender_phone, message FROM catalog_sellercontactrequest WHERE id = %s",
            [inq.pk],
        )
        raw_inq_phone, raw_inq_msg = cursor.fetchone()

    # En base de datos JAMÁS existe texto plano de secretos TOTP ni teléfonos/mensajes sensibles
    assert str(raw_mfa).startswith("enc:v1:")
    assert secret_b32 not in str(raw_mfa)
    assert str(raw_phone).startswith("enc:v1:")
    assert "699 888 777" not in str(raw_phone)
    assert str(raw_inq_phone).startswith("enc:v1:")
    assert str(raw_inq_msg).startswith("enc:v1:")
    assert "Oferta confidencial" not in str(raw_inq_msg)

    # Descifrado transparente en servidor al cargar por ORM
    u.refresh_from_db()
    inq.refresh_from_db()
    assert u.mfa_secret == secret_b32
    assert u.verify_totp(pyotp.TOTP(secret_b32).now()) is True
    assert u.phone == "+34 699 888 777"
    assert inq.message == "Oferta confidencial sujeta a revisión mecánica."


@pytest.mark.django_db
def test_ecdh_p256_aes256_gcm_encrypted_api_channel_roundtrip_and_anti_replay(users):
    listing = _make_listing(users["seller_b"])
    client = APIClient()
    client.force_login(users["buyer"])
    channel_id, aes_key = _perform_ecdh_handshake(client)
    aesgcm = AESGCM(aes_key)

    path = f"/api/v1/catalog/listings/{listing.slug}/contact/"
    ts = int(time.time())
    nonce = uuid.uuid4().hex
    iv = os.urandom(12)
    plaintext = json.dumps(
        {
            "sender_name": "Cliente Cifrado",
            "sender_email": "cifrado@test.local",
            "topic": "Solicitud de información general",
            "message": "Consulta transmitida íntegramente cifrada con AES-256-GCM.",
        }
    ).encode("utf-8")
    aad = f"POST:{path}:{ts}:{nonce}".encode()
    ct = aesgcm.encrypt(iv, plaintext, aad)

    envelope = {
        "v": 1,
        "alg": "A256GCM",
        "iv": base64.b64encode(iv).decode("ascii"),
        "ts": ts,
        "nonce": nonce,
        "ct": base64.b64encode(ct).decode("ascii"),
    }

    resp = client.post(
        path,
        envelope,
        format="json",
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED="1",
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
    )
    assert resp.status_code == 201
    assert resp["X-Vertice-Encrypted"] == "1"

    raw_resp_json = resp.json()
    assert raw_resp_json["alg"] == "A256GCM"
    assert "sent" not in raw_resp_json  # La carga útil real viaja cifrada dentro de 'ct'

    resp_aad = f"RESP:{resp.status_code}:{path}:{raw_resp_json['ts']}".encode()
    decrypted_bytes = aesgcm.decrypt(
        base64.b64decode(raw_resp_json["iv"]),
        base64.b64decode(raw_resp_json["ct"]),
        resp_aad,
    )
    decrypted_payload = json.loads(decrypted_bytes.decode("utf-8"))
    assert decrypted_payload["sent"] is True

    # Ataque de repetición (Replay) con idéntico sobre -> rechazado con 401
    replay_resp = client.post(
        path,
        envelope,
        format="json",
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED="1",
    )
    assert replay_resp.status_code == 401
    assert replay_resp.json()["error"]["code"] == "replay_detected"

    # Manipulación de 1 byte en el texto cifrado -> rechazado por etiqueta de autenticación GCM (400)
    tampered_ct = bytearray(ct)
    tampered_ct[0] ^= 0xFF
    bad_env = {
        **envelope,
        "nonce": uuid.uuid4().hex,
        "ct": base64.b64encode(bytes(tampered_ct)).decode("ascii"),
    }
    tampered_resp = client.post(
        path,
        bad_env,
        format="json",
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED="1",
    )
    assert tampered_resp.status_code == 400


@pytest.mark.django_db
def test_strict_encrypted_api_mode_and_perimeter_firewall_protections(users):
    client = APIClient()

    # 1. Cortafuegos perimetral bloquea claves de contaminación de prototipos (__proto__ / __globals__)
    proto_resp = client.post(
        "/api/v1/auth/login/",
        {"email": "a@b.es", "password": "123", "__proto__": {"isAdmin": True}},
        format="json",
    )
    assert proto_resp.status_code == 400
    assert proto_resp.json()["error"]["code"] == "malicious_payload_blocked"

    # 2. Cortafuegos bloquea inyección de bytes nulos (\x00)
    null_resp = client.get("/api/v1/catalog/listings/?q=porsche%00exploit")
    assert null_resp.status_code == 400

    # 3. Cortafuegos bloquea bombas de anidamiento profundo JSON (> 12 niveles)
    nested: dict = {"leaf": "ok"}
    for _ in range(16):
        nested = {"nested": nested}
    deep_resp = client.post("/api/v1/auth/login/", nested, format="json")
    assert deep_resp.status_code == 400

    # 4. Cabecera de integridad SHA-256 presente en respuestas JSON
    ok_resp = client.get("/api/v1/catalog/metadata/")
    assert ok_resp.status_code == 200
    assert len(ok_resp["X-Vertice-Content-SHA256"]) == 64

    # 5. Con API_REQUIRE_ENCRYPTED_CHANNEL=True, las llamadas sin sobre cifrado son bloqueadas
    with override_settings(API_REQUIRE_ENCRYPTED_CHANNEL=True):
        plain_blocked = client.get("/api/v1/catalog/listings/")
        assert plain_blocked.status_code == 426
        assert plain_blocked.json()["error"]["code"] == "encrypted_channel_required"
        # Mientras que la sonda de salud y el handshake siguen accesibles
        assert client.get("/api/v1/health/").status_code == 200


@pytest.mark.django_db
def test_100_percent_backend_quote_compare_and_state_machine_actions(users):
    v1 = _make_listing(users["seller_b"], slug="unidad-comparada-1", price=100000, km=12000, cv=450)
    v2 = _make_listing(users["seller_b"], slug="unidad-comparada-2", price=80000, km=5000, cv=520)

    anon = APIClient()

    # 1. Cálculo fiscal y financiero 100 % en servidor con precisión Decimal y TAE exacta
    quote_resp = anon.post(
        f"/api/v1/catalog/listings/{v1.slug}/quote/",
        {
            "region": "Extremadura",
            "sale_mode": "private",
            "down_payment_pct": 20,
            "months": 60,
        },
        format="json",
    )
    assert quote_resp.status_code == 200
    q = quote_resp.json()
    assert q["transfer"]["region"] == "Extremadura"
    assert q["transfer"]["itp_rate_pct"] == 6.0
    assert q["transfer"]["itp_tax_eur"] == 4800  # 6% sobre base orientativa 80.000 €
    assert q["transfer"]["total_acquisition_eur"] == 100000 + 4800 + 55
    assert q["financing"]["down_payment_eur"] == 20000
    assert q["financing"]["principal_eur"] == 80000
    assert q["financing"]["monthly_installment_eur"] > 1500
    assert q["financing"]["tae_pct"] > q["financing"]["tin_pct"]

    # 2. Comparación técnica computada íntegramente en backend
    cmp_resp = anon.post(
        "/api/v1/catalog/compare/",
        {"public_ids": [str(v1.public_id), str(v2.public_id)]},
        format="json",
    )
    assert cmp_resp.status_code == 200
    cmp_body = cmp_resp.json()
    assert len(cmp_body["vehicles"]) == 2
    assert cmp_body["highlights"]["best_price_public_id"] == str(v2.public_id)
    assert cmp_body["highlights"]["lowest_mileage_public_id"] == str(v2.public_id)
    assert cmp_body["highlights"]["highest_power_public_id"] == str(v2.public_id)
    assert str(v2.public_id) in cmp_body["highlights"]["price_per_cv_eur"]

    # 3. Máquina de estados devuelta por el backend (allowed_actions) sin adivinar reglas en frontend
    seller_client = login_api_client(users["seller_b"], "SafePassword!2026#SelB")
    own_resp = seller_client.get("/api/v1/seller/listings/")
    assert own_resp.status_code == 200
    actions = own_resp.json()["results"][0]["allowed_actions"]
    assert "pause" in actions
    assert "mark_sold" in actions
    assert "approve" not in actions  # Un vendedor jamás recibe acción 'approve'
