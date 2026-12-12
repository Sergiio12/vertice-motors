"""Inicialización idempotente de roles, configuración base, aviso interno y datos sintéticos opcionales."""
from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection
from django.utils import timezone

from apps.accounts.models import RoleDefinition, User
from apps.accounts.permissions_catalog import DEFAULT_ROLE_DEFINITIONS
from apps.catalog.models import (
    Brand,
    DynamicAttributeDefinition,
    Favorite,
    ListingImage,
    ListingPriceHistory,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    VehicleModel,
    ViewingAppointment,
)
from apps.cms.models import FaqItem, PublicPage
from apps.legal_internal.models import DeveloperLiabilityNotice
from apps.notifications.models import InAppNotification, SavedSearchAlert
from apps.platform_config.defaults import get_default_config_copy
from apps.platform_config.services import get_or_bootstrap_state
from vertice_config.crypto import decrypt_field_value


class Command(BaseCommand):
    help = "Inicializa la estructura base de VÉRTICE Motors y opcionalmente datos sintéticos de demostración."

    def add_arguments(self, parser):
        parser.add_argument(
            "--with-demo-data",
            action="store_true",
            help="Crea catálogo sintético y cuentas locales de prueba (prohibido en producción).",
        )

    def handle(self, *args, **options):
        with_demo = bool(options.get("with_demo_data"))
        if with_demo and settings.IS_PRODUCTION:
            raise CommandError("No se permite cargar cuentas o datos sintéticos de demostración en producción.")

        # 1. Roles base del sistema (exclusivamente dos roles: admin y user).
        # Los permisos de los dos roles de sistema siguen el catálogo de código; no hay roles libres.
        for rdef in DEFAULT_ROLE_DEFINITIONS:
            RoleDefinition.objects.update_or_create(
                slug=rdef["slug"],
                defaults={
                    "name": rdef["name"],
                    "description": rdef["description"],
                    "hierarchy_level": rdef["hierarchy_level"],
                    "is_system": True,
                    "requires_mfa": rdef["requires_mfa"],
                    "permissions": rdef["permissions"],
                },
            )

        # 2. Estado de configuración centralizada (hidratando nuevas claves sin pisar personalización) y aviso interno
        cfg_state = get_or_bootstrap_state()
        defaults = get_default_config_copy()
        state_dirty = False
        if not settings.IS_PRODUCTION:
            with connection.cursor() as cur:
                cur.execute(
                    "SELECT published_config FROM platform_config_platformconfigstate WHERE id = %s",
                    [cfg_state.pk],
                )
                row = cur.fetchone()
                if row and row[0]:
                    try:
                        decrypt_field_value(str(row[0]), context="platform_published_config")
                    except Exception:  # noqa: BLE001
                        state_dirty = True
        for sec_key, sec_defaults in defaults.items():
            for payload in (cfg_state.published_config, cfg_state.draft_config):
                if sec_key not in payload or not isinstance(payload[sec_key], dict):
                    payload[sec_key] = dict(sec_defaults)
                    state_dirty = True
                else:
                    for fk, fv in sec_defaults.items():
                        if fk not in payload[sec_key]:
                            payload[sec_key][fk] = fv
                            state_dirty = True
            # Limpiar cualquier rastro heredado de Concesionarios, Certificaciones o el antiguo banner superior en configuraciones previas
            for payload in (cfg_state.published_config, cfg_state.draft_config):
                cp = payload.get("content_pages", {})
                if isinstance(cp, dict):
                    if cp.get("announcement_enabled") or "showroom digital en españa" in str(
                        cp.get("announcement_text", "")
                    ).lower():
                        cp["announcement_enabled"] = False
                        cp["announcement_text"] = ""
                        state_dirty = True
                    h_links = cp.get("header_links", [])
                    if isinstance(h_links, list):
                        filtered_h = [
                            item
                            for item in h_links
                            if item.get("href") not in ("/concesionarios", "/p/garantia-y-certificacion")
                            and "certific" not in str(item.get("label", "")).lower()
                            and "concesion" not in str(item.get("label", "")).lower()
                        ]
                        if filtered_h != h_links:
                            cp["header_links"] = filtered_h
                            state_dirty = True
                    f_links = cp.get("footer_links", [])
                    if isinstance(f_links, list):
                        filtered_f = [
                            item
                            for item in f_links
                            if item.get("href") not in ("/concesionarios", "/p/garantia-y-certificacion")
                            and "certific" not in str(item.get("label", "")).lower()
                            and "concesion" not in str(item.get("label", "")).lower()
                        ]
                        if filtered_f != f_links:
                            cp["footer_links"] = filtered_f
                            state_dirty = True
                hp = payload.get("homepage", {})
                if isinstance(hp, dict):
                    if "concesionarios" in str(hp.get("hero_subtitle", "")).lower():
                        hp["hero_subtitle"] = defaults["homepage"]["hero_subtitle"]
                        state_dirty = True
                    if hp.get("promo_banner_cta_href") == "/p/garantia-y-certificacion" or "certific" in str(
                        hp.get("promo_banner_cta_label", "")
                    ).lower():
                        hp["promo_banner_cta_label"] = defaults["homepage"]["promo_banner_cta_label"]
                        hp["promo_banner_cta_href"] = defaults["homepage"]["promo_banner_cta_href"]
                        hp["promo_banner_body"] = defaults["homepage"]["promo_banner_body"]
                        state_dirty = True
                vi = payload.get("visual_identity", {})
                if isinstance(vi, dict) and vi.get("brand_accent") in ("#B8F23A", None):
                    for vk in (
                        "bg_primary",
                        "bg_surface",
                        "bg_elevated",
                        "brand_forest",
                        "brand_accent",
                        "text_on_accent",
                        "text_primary",
                        "text_secondary",
                        "border_subtle",
                        "status_success",
                        "allow_user_theme_toggle",
                        "brand_tagline",
                    ):
                        vi[vk] = defaults["visual_identity"][vk]
                    state_dirty = True
                cs = payload.get("catalog_schema", {})
                if isinstance(cs, dict):
                    if isinstance(cs.get("commercial_tags"), list):
                        clean_tags = [
                            ("Historial verificado" if "garant" in str(t).lower() else t)
                            for t in cs["commercial_tags"]
                            if "certific" not in str(t).lower()
                        ]
                        if clean_tags != cs["commercial_tags"]:
                            cs["commercial_tags"] = clean_tags
                            state_dirty = True
                    if cs.get("sort_options") != defaults["catalog_schema"]["sort_options"]:
                        cs["sort_options"] = defaults["catalog_schema"]["sort_options"]
                        state_dirty = True
                up = payload.get("users_permissions", {})
                if isinstance(up, dict) and "max_active_listings_dealer" in up:
                    up.setdefault("max_active_listings_professional", up.pop("max_active_listings_dealer"))
                    state_dirty = True
                mf = payload.get("modules_features", {})
                if isinstance(mf, dict) and "dealer_directory" in mf:
                    mf.pop("dealer_directory", None)
                    state_dirty = True
                integ = payload.get("integrations", {})
                if isinstance(integ, dict) and "dealer_webhook_notifications_enabled" in integ:
                    integ.pop("dealer_webhook_notifications_enabled", None)
                    state_dirty = True
        if state_dirty:
            cfg_state.save(update_fields=["published_config", "draft_config", "updated_at"])

        DeveloperLiabilityNotice.get_or_bootstrap()

        # 3. Categorías base y atributos técnicos dinámicos
        # get_or_create no pisa nombres, descripciones ni estado editados por administración.
        cat_cars, _ = VehicleCategory.objects.get_or_create(
            slug="coches",
            defaults={
                "name": "Coches",
                "singular_name": "Coche",
                "description": "Turismos, deportivos, berlinas ejecutivas y SUV seleccionados.",
                "display_order": 1,
                "is_active": True,
            },
        )
        cat_motos, _ = VehicleCategory.objects.get_or_create(
            slug="motos",
            defaults={
                "name": "Motos",
                "singular_name": "Moto",
                "description": "Motocicletas deportivas, adventure touring, naked y clásicas modernas.",
                "display_order": 2,
                "is_active": True,
            },
        )

        car_attrs = [
            ("carroceria", "Carrocería", "select", "", ["Coupé", "Berlina", "SUV", "Compacto", "Familiar", "Cabrio"], True, True, None, None, 1),
            ("etiqueta_dgt", "Distintivo ambiental DGT", "select", "", ["0 Emisiones", "ECO", "C", "B"], True, True, None, None, 2),
            ("traccion", "Tracción", "select", "", ["Trasera (RWD)", "Total (AWD)", "Delantera (FWD)"], False, True, None, None, 3),
            ("puertas", "Puertas", "number", "puertas", [], False, False, 2, 5, 4),
        ]
        for key, label, ftype, unit, opts, req, filt, minv, maxv, order in car_attrs:
            DynamicAttributeDefinition.objects.get_or_create(
                category=cat_cars,
                key=key,
                defaults={
                    "label": label,
                    "field_type": ftype,
                    "unit": unit,
                    "options": opts,
                    "is_required": req,
                    "is_filterable": filt,
                    "min_value": minv,
                    "max_value": maxv,
                    "display_order": order,
                    "is_active": True,
                },
            )

        moto_attrs = [
            ("tipo_moto", "Segmento de moto", "select", "", ["Superbike / Sport", "Adventure / Trail", "Naked", "Café Racer / Classic", "Touring"], True, True, None, None, 1),
            ("cilindrada_cc", "Cilindrada", "number", "cc", [], True, False, 49, 2600, 2),
            ("carnet_requerido", "Carnet de conducir", "select", "", ["A", "A2", "A1 / B"], True, True, None, None, 3),
            ("peso_kg", "Peso en orden de marcha", "number", "kg", [], False, False, 80, 450, 4),
        ]
        for key, label, ftype, unit, opts, req, filt, minv, maxv, order in moto_attrs:
            DynamicAttributeDefinition.objects.get_or_create(
                category=cat_motos,
                key=key,
                defaults={
                    "label": label,
                    "field_type": ftype,
                    "unit": unit,
                    "options": opts,
                    "is_required": req,
                    "is_filterable": filt,
                    "min_value": minv,
                    "max_value": maxv,
                    "display_order": order,
                    "is_active": True,
                },
            )

        # 4. Marcas y modelos iniciales
        brands_spec = [
            ("porsche", "Porsche", "Alemania", [cat_cars]),
            ("bmw", "BMW", "Alemania", [cat_cars, cat_motos]),
            ("audi", "Audi", "Alemania", [cat_cars]),
            ("mercedes-benz", "Mercedes-Benz", "Alemania", [cat_cars]),
            ("land-rover", "Land Rover", "Reino Unido", [cat_cars]),
            ("ducati", "Ducati", "Italia", [cat_motos]),
            ("triumph", "Triumph", "Reino Unido", [cat_motos]),
            ("yamaha", "Yamaha", "Japón", [cat_motos]),
        ]
        brand_objs = {}
        for bslug, bname, origin, cats in brands_spec:
            b, _ = Brand.objects.update_or_create(
                slug=bslug,
                defaults={"name": bname, "country_origin": origin, "is_active": True},
            )
            b.categories.set(cats)
            brand_objs[bslug] = b

        models_spec = [
            ("porsche", cat_cars, "911-carrera-gts", "911 Carrera GTS", "Coupé"),
            ("porsche", cat_cars, "taycan-4s", "Taycan 4S Performance", "Berlina"),
            ("porsche", cat_cars, "cayenne-e-hybrid", "Cayenne S E-Hybrid", "SUV"),
            ("land-rover", cat_cars, "range-rover-sport", "Range Rover Sport P550e", "SUV"),
            ("mercedes-benz", cat_cars, "amg-e-53-hybrid", "AMG E 53 Hybrid 4MATIC+", "Berlina"),
            ("bmw", cat_cars, "m3-touring", "M3 Competition Touring", "Familiar"),
            ("ducati", cat_motos, "panigale-v4-s", "Panigale V4 S", "Superbike / Sport"),
            ("bmw", cat_motos, "r-1300-gs", "R 1300 GS Trophy", "Adventure / Trail"),
            ("triumph", cat_motos, "thruxton-rs", "Thruxton RS", "Café Racer / Classic"),
        ]
        for bslug, cat_obj, mslug, mname, style in models_spec:
            VehicleModel.objects.update_or_create(
                brand=brand_objs[bslug],
                category=cat_obj,
                slug=mslug,
                defaults={"name": mname, "default_body_style": style, "is_active": True},
            )

        # 5. Páginas públicas informativas y legales del operador (separadas del aviso interno)
        PublicPage.objects.filter(
            slug__in=["garantia-y-certificacion", "certificacion", "certificaciones"]
        ).delete()

        pages_spec = [
            (
                "sobre-nosotros",
                "Sobre VÉRTICE Motors",
                "Plataforma especializada en compra-venta transparente de coches y motocicletas.",
                (
                    "VÉRTICE Motors conecta a compradores exigentes con especialistas del motor "
                    "y propietarios particulares en toda España.\n\n"
                    "## Nuestro compromiso en cada operación\n\n"
                    "- Especificaciones contrastadas de kilometraje, potencia, año y distintivo ambiental DGT\n"
                    "- Cálculo inmediato del precio llave en mano según Comunidad Autónoma y opciones de cuota\n"
                    "- Trato directo y protegido con reserva de visita presencial o videollamada\n\n"
                    "Cada anuncio incorpora trazabilidad comercial completa y herramientas comparativas "
                    "para elegir entre coches y motocicletas con total claridad."
                ),
            ),
            (
                "aviso-legal-operador",
                "Aviso Legal y Condiciones Generales del Operador",
                "Información legal pública del titular comercial de la plataforma (pendiente de datos societarios definitivos del cliente).",
                (
                    "**Nota de configuración para el cliente empresarial:** esta página pública corresponde a las "
                    "obligaciones informativas frente a usuarios y consumidores (LSSI-CE / normativa de consumo). "
                    "Antes de la salida a producción comercial, el cliente debe completar desde el panel de "
                    "administración su denominación social, NIF, domicilio social, datos registrales y canales de contacto."
                ),
            ),
            (
                "privacidad",
                "Política de Privacidad y Protección de Datos",
                "Información sobre el tratamiento de datos personales conforme al RGPD y la LOPDGDD.",
                (
                    "VÉRTICE Motors aplica el principio de minimización de datos: únicamente se recaban los datos "
                    "estrictamente necesarios para gestionar cuentas registradas, publicar anuncios y tramitar "
                    "solicitudes de contacto con vendedores.\n\n"
                    "Los usuarios autenticados pueden revocar sus sesiones activas y solicitar la eliminación "
                    "y anonimización directa de su cuenta desde su área privada."
                ),
            ),
        ]
        for slug, title, summary, body in pages_spec:
            PublicPage.objects.update_or_create(
                slug=slug,
                defaults={
                    "title": title,
                    "summary": summary,
                    "body_markdown": body,
                    "meta_title": f"{title} | VÉRTICE Motors",
                    "meta_description": summary,
                    "is_published": True,
                    "is_indexable": True,
                },
            )

        faqs_spec = [
            (
                "¿Qué diferencia hay entre vendedores particulares y profesionales en VÉRTICE Motors?",
                "Cada ficha identifica claramente si el anunciante actúa como vendedor profesional con factura o como propietario particular, junto con la ubicación del vehículo y sus impuestos aplicables.",
                1,
            ),
            (
                "¿Cómo funciona la publicación y moderación de un coche o moto?",
                "Tras crear el anuncio y subir fotografías reales verificadas, el anuncio pasa a revisión del equipo de moderación antes de mostrarse públicamente en el catálogo.",
                2,
            ),
            (
                "¿Puedo comparar especificaciones técnicas entre varios vehículos?",
                "Sí. Puede añadir hasta tres vehículos simultáneos al comparador técnico para contrastar precio, potencia, kilometraje, combustible y atributos específicos.",
                3,
            ),
            (
                "¿Cómo gestiono mis sesiones o elimino mi cuenta?",
                "Desde 'Mi cuenta > Seguridad y sesiones' puede cerrar sesiones abiertas en otros dispositivos o ejecutar el borrado y anonimización inmediata de su perfil.",
                4,
            ),
        ]
        for q_txt, a_txt, order in faqs_spec:
            FaqItem.objects.update_or_create(
                question=q_txt,
                defaults={"answer": a_txt, "display_order": order, "is_visible": True},
            )

        if not settings.IS_PRODUCTION:
            for demo_email, demo_secret in (
                ("superadmin.demo@verticemotors.local", "JBSWY3DPEHPK3PXP"),
                ("admin.demo@verticemotors.local", "JBSWY3DPEHPK3PXQ"),
            ):
                existing_demo = User.objects.filter(email=demo_email).first()
                if existing_demo and existing_demo.mfa_enabled and not existing_demo.mfa_secret:
                    existing_demo.mfa_secret = demo_secret
                    existing_demo.save(update_fields=["mfa_secret", "updated_at"])

        if with_demo:
            self._seed_synthetic_demo_data(cat_cars, cat_motos, brand_objs)
            self.stdout.write(self.style.SUCCESS("Estructura base y catálogo sintético local inicializados."))
        else:
            self.stdout.write(self.style.SUCCESS("Estructura base de VÉRTICE Motors inicializada correctamente."))

    def _seed_synthetic_demo_data(self, cat_cars, cat_motos, brand_objs):
        # Cuentas sintéticas EXCLUSIVAMENTE para desarrollo/pruebas locales (nunca en producción)
        demo_accounts = [
            ("superadmin.demo@verticemotors.local", "VerticeDemo!2026#Sup", "Elena Vázquez (Administración)", "admin", "professional", "VÉRTICE Dirección", "Madrid", True, "JBSWY3DPEHPK3PXP", "superadmin"),
            ("admin.demo@verticemotors.local", "VerticeDemo!2026#Adm", "Carlos Mendoza (Administrador)", "admin", "professional", "VÉRTICE Operaciones", "Madrid", True, "JBSWY3DPEHPK3PXQ", "admin"),
            ("moderador.demo@verticemotors.local", "VerticeDemo!2026#Mod", "Laura Salas", "user", "private", "", "Cáceres", False, "", "moderator"),
            ("vendedor.demo@verticemotors.local", "VerticeDemo!2026#Sel", "Javier Ortega", "user", "professional", "Vértice Selección Madrid Norte", "Madrid", False, "", "seller"),
            ("comprador.demo@verticemotors.local", "VerticeDemo!2026#Buy", "Marta Domínguez", "user", "private", "", "Cáceres", False, "", "buyer"),
        ]
        users_by_role = {}
        for email, pwd, fname, role, stype, comp, city, mfa_on, mfa_sec, alias_key in demo_accounts:
            user, created = User.objects.get_or_create(
                email=email,
                defaults={
                    "full_name": fname,
                    "role_slug": role,
                    "seller_type": stype,
                    "company_name": comp,
                    "city": city,
                    "phone": "+34 600 123 456",
                    "email_verified": True,
                    "mfa_enabled": mfa_on,
                    "mfa_secret": mfa_sec,
                    "is_staff": role == "admin",
                    "is_superuser": alias_key == "superadmin",
                },
            )
            if created:
                user.set_password(pwd)
                user.save()
            else:
                updates = []
                if user.role_slug != role:
                    user.role_slug = role
                    updates.append("role_slug")
                if user.seller_type != stype:
                    user.seller_type = stype
                    updates.append("seller_type")
                if mfa_on and not user.mfa_secret:
                    user.mfa_secret = mfa_sec
                    updates.append("mfa_secret")
                if updates:
                    user.save(update_fields=updates)
            users_by_role[alias_key] = user

        seller = users_by_role["seller"]

        now = timezone.now()

        listings_spec = [
            {
                "slug": "porsche-911-carrera-gts-2024",
                "category": cat_cars,
                "brand": brand_objs["porsche"],
                "model_name": "911 Carrera GTS",
                "title": "Porsche 911 Carrera GTS Coupé PDK",
                "year": 2024,
                "price_eur": 168900,
                "mileage_km": 9400,
                "power_cv": 480,
                "fuel_type": "gasolina",
                "transmission": "automatico",
                "color": "Gris Ágata Metalizado",
                "province": "Madrid",
                "city": "Madrid",
                "cover_image_url": "/media/vehicles/porsche-911-gt.jpg",
                "extra_images": [
                    "/media/vehicles/porsche-911-gt.jpg",
                    "/media/vehicles/taycan-performance.jpg",
                    "/media/vehicles/suv-executive.jpg",
                ],
                "commercial_tags": ["Único propietario", "Libro mantenimiento oficial"],
                "dynamic_attributes": {
                    "version": "3.0 Twin-Turbo PDK Sport Chrono",
                    "carroceria": "Coupé",
                    "etiqueta_dgt": "C",
                    "traccion": "Trasera (RWD)",
                    "puertas": 2,
                    "estado_vehiculo": "Reestreno",
                    "consumo_wltp": "10,7 l/100 km",
                    "equipamiento": [
                        "Paquete Sport Chrono",
                        "Frenos cerámicos PCCB",
                        "Eje trasero direccional",
                        "Sistema de escape deportivo",
                        "Sonido Bose Surround",
                    ],
                },
                "is_featured": True,
                "status": "published",
                "description": (
                    "Unidad nacional de único propietario con historial íntegro en Centro Oficial. "
                    "Equipa paquete Sport Chrono, sistema de escape deportivo, eje trasero direccional "
                    "y frenos cerámicos PCCB. Estado estético y mecánico de reestreno absoluto."
                ),
            },
            {
                "slug": "porsche-taycan-4s-performance-plus-2025",
                "category": cat_cars,
                "brand": brand_objs["porsche"],
                "model_name": "Taycan 4S Performance Plus",
                "title": "Porsche Taycan 4S Batería Performance Plus AWD",
                "year": 2025,
                "price_eur": 109500,
                "mileage_km": 6200,
                "power_cv": 598,
                "fuel_type": "electrico",
                "transmission": "automatico",
                "color": "Plata Hielo Metalizado",
                "province": "Madrid",
                "city": "Alcobendas",
                "cover_image_url": "/media/vehicles/taycan-performance.jpg",
                "extra_images": [
                    "/media/vehicles/taycan-performance.jpg",
                    "/media/vehicles/porsche-911-gt.jpg",
                ],
                "commercial_tags": ["IVA deducible", "Historial verificado"],
                "dynamic_attributes": {
                    "version": "Performance Battery Plus 800V AWD",
                    "carroceria": "Berlina",
                    "etiqueta_dgt": "0 Emisiones",
                    "traccion": "Total (AWD)",
                    "puertas": 4,
                    "estado_vehiculo": "Reestreno",
                    "consumo_wltp": "18,4 kWh/100 km",
                    "equipamiento": [
                        "Suspensión neumática PASM",
                        "Techo panorámico fijo",
                        "Cargador de a bordo 22 kW",
                        "Faros HD-Matrix LED",
                        "Pantalla del acompañante",
                    ],
                },
                "is_featured": True,
                "status": "published",
                "description": (
                    "Arquitectura de 800V con batería Performance Plus de alta capacidad, suspensión neumática "
                    "adaptativa PASM y cargador de a bordo de 22 kW. Factura con IVA deducible para empresas."
                ),
            },
            {
                "slug": "range-rover-sport-p550e-autobiography-2025",
                "category": cat_cars,
                "brand": brand_objs["land-rover"],
                "model_name": "Range Rover Sport P550e",
                "title": "Land Rover Range Rover Sport P550e Autobiography PHEV",
                "year": 2025,
                "price_eur": 124800,
                "mileage_km": 14800,
                "power_cv": 550,
                "fuel_type": "hibrido",
                "transmission": "automatico",
                "color": "Verde Bosque Metalizado",
                "province": "Cáceres",
                "city": "Cáceres",
                "cover_image_url": "/media/vehicles/suv-executive.jpg",
                "extra_images": [
                    "/media/vehicles/suv-executive.jpg",
                    "/media/vehicles/taycan-performance.jpg",
                ],
                "commercial_tags": ["Entrega inmediata", "Historial verificado"],
                "dynamic_attributes": {
                    "version": "Autobiography PHEV AWD 550 CV",
                    "carroceria": "SUV",
                    "etiqueta_dgt": "0 Emisiones",
                    "traccion": "Total (AWD)",
                    "puertas": 5,
                    "estado_vehiculo": "Seminuevo",
                    "consumo_wltp": "1,6 l/100 km",
                    "equipamiento": [
                        "Techo panorámico deslizante",
                        "Cuero Windsor perforado",
                        "Sonido Meridian 3D Signature",
                        "Suspensión neumática dinámica",
                        "Cámaras periféricas 3D",
                    ],
                },
                "is_featured": True,
                "status": "published",
                "description": (
                    "Híbrido enchufable de seis cilindros con autonomía eléctrica real superior a 100 km WLTP. "
                    "Acabado Autobiography con cuero Windsor perforado, techo panorámico deslizante y sonido Meridian 3D."
                ),
            },
            {
                "slug": "mercedes-amg-e-53-hybrid-4matic-2025",
                "category": cat_cars,
                "brand": brand_objs["mercedes-benz"],
                "model_name": "AMG E 53 Hybrid 4MATIC+",
                "title": "Mercedes-Benz AMG E 53 Hybrid 4MATIC+ Edition 1",
                "year": 2025,
                "price_eur": 118400,
                "mileage_km": 4900,
                "power_cv": 585,
                "fuel_type": "hibrido",
                "transmission": "automatico",
                "color": "Verde Esmeralda Metalizado",
                "province": "Madrid",
                "city": "Pozuelo",
                "cover_image_url": "/media/vehicles/taycan-performance.jpg",
                "extra_images": [
                    "/media/vehicles/taycan-performance.jpg",
                    "/media/vehicles/porsche-911-gt.jpg",
                ],
                "commercial_tags": ["Único propietario", "IVA deducible", "Libro mantenimiento oficial"],
                "dynamic_attributes": {
                    "version": "AMG Edition 1 AMG Ride Control+",
                    "carroceria": "Berlina",
                    "etiqueta_dgt": "0 Emisiones",
                    "traccion": "Total (AWD)",
                    "puertas": 4,
                    "estado_vehiculo": "Reestreno",
                    "consumo_wltp": "1,4 l/100 km",
                    "equipamiento": [
                        "MBUX Superscreen",
                        "Sonido Burmester 4D",
                        "Eje trasero direccional AMG",
                        "Asientos AMG Performance Nappa",
                        "Digital Light con proyección",
                    ],
                },
                "is_featured": True,
                "status": "published",
                "description": (
                    "Berlina ejecutiva de altas prestaciones con seis cilindros en línea e hibridación enchufable AMG. "
                    "Configuración Verde Esmeralda sobre cuero Nappa negro con historial oficial completo."
                ),
            },
            {
                "slug": "porsche-cayenne-s-e-hybrid-coupe-2025",
                "category": cat_cars,
                "brand": brand_objs["porsche"],
                "model_name": "Cayenne S E-Hybrid",
                "title": "Porsche Cayenne S E-Hybrid Coupé Paquete SportDesign",
                "year": 2025,
                "price_eur": 132600,
                "mileage_km": 7800,
                "power_cv": 519,
                "fuel_type": "hibrido",
                "transmission": "automatico",
                "color": "Negro Cromita Metalizado",
                "province": "Málaga",
                "city": "Marbella",
                "cover_image_url": "/media/vehicles/suv-executive.jpg",
                "extra_images": [
                    "/media/vehicles/suv-executive.jpg",
                    "/media/vehicles/porsche-911-gt.jpg",
                ],
                "commercial_tags": ["IVA deducible", "Entrega inmediata"],
                "dynamic_attributes": {
                    "version": "Coupé SportDesign AWD Tiptronic S",
                    "carroceria": "SUV",
                    "etiqueta_dgt": "0 Emisiones",
                    "traccion": "Total (AWD)",
                    "puertas": 5,
                    "estado_vehiculo": "Reestreno",
                    "consumo_wltp": "1,7 l/100 km",
                    "equipamiento": [
                        "Paquete SportDesign en negro brillo",
                        "Suspensión neumática adaptativa",
                        "Llantas RS Spyder Design 22 pulgadas",
                        "Head-Up Display",
                        "Asientos confort ventilados 14 vías",
                    ],
                },
                "is_featured": False,
                "status": "published",
                "description": (
                    "SUV deportivo híbrido enchufable de 519 CV con etiqueta 0 Emisiones, paquete estético SportDesign "
                    "y equipamiento ejecutivo íntegro con factura desglosada."
                ),
            },
            {
                "slug": "ducati-panigale-v4-s-carbon-2025",
                "category": cat_motos,
                "brand": brand_objs["ducati"],
                "model_name": "Panigale V4 S",
                "title": "Ducati Panigale V4 S Stealth Carbon Edition",
                "year": 2025,
                "price_eur": 31900,
                "mileage_km": 2100,
                "power_cv": 216,
                "fuel_type": "gasolina",
                "transmission": "manual",
                "color": "Negro Carbono Mate",
                "province": "Madrid",
                "city": "Las Rozas",
                "cover_image_url": "/media/vehicles/ducati-panigale.jpg",
                "extra_images": ["/media/vehicles/ducati-panigale.jpg"],
                "commercial_tags": ["Único propietario", "Libro mantenimiento oficial"],
                "dynamic_attributes": {
                    "tipo_moto": "Superbike / Sport",
                    "cilindrada_cc": 1103,
                    "carnet_requerido": "A",
                    "peso_kg": 187,
                },
                "is_featured": True,
                "status": "published",
                "description": (
                    "Suspensión electrónica Öhlins Smart EC 3.0, pinzas radiales Brembo Hypure, llantas forjadas "
                    "y paquete electrónico completo con Ducati Quick Shift bidireccional. Jamás entrada en circuito."
                ),
            },
            {
                "slug": "bmw-r-1300-gs-adventure-pack-2025",
                "category": cat_motos,
                "brand": brand_objs["bmw"],
                "model_name": "R 1300 GS",
                "title": "BMW R 1300 GS Paquete Dinámico y Touring",
                "year": 2025,
                "price_eur": 22450,
                "mileage_km": 5800,
                "power_cv": 145,
                "fuel_type": "gasolina",
                "transmission": "manual",
                "color": "Plata Metalizado / Negro",
                "province": "Cáceres",
                "city": "Plasencia",
                "cover_image_url": "/media/vehicles/bmw-adventure-moto.jpg",
                "extra_images": ["/media/vehicles/bmw-adventure-moto.jpg"],
                "commercial_tags": ["Historial verificado", "Entrega inmediata"],
                "dynamic_attributes": {
                    "tipo_moto": "Adventure / Trail",
                    "cilindrada_cc": 1300,
                    "carnet_requerido": "A",
                    "peso_kg": 237,
                },
                "is_featured": True,
                "status": "published",
                "description": (
                    "Motor bóxer de nueva generación con control dinámico de altura adaptativa DSA, faro Matrix LED, "
                    "radar de crucero activo ACC y preinstalación de navegación conectada."
                ),
            },
            {
                "slug": "triumph-thruxton-rs-modern-classic-2024",
                "category": cat_motos,
                "brand": brand_objs["triumph"],
                "model_name": "Thruxton RS",
                "title": "Triumph Thruxton RS Edición Verde Competición",
                "year": 2024,
                "price_eur": 16800,
                "mileage_km": 4300,
                "power_cv": 105,
                "fuel_type": "gasolina",
                "transmission": "manual",
                "color": "Aluminio Cepillado y Verde Inglés",
                "province": "Sevilla",
                "city": "Sevilla",
                "cover_image_url": "/media/vehicles/triumph-cafe-racer.jpg",
                "extra_images": ["/media/vehicles/triumph-cafe-racer.jpg"],
                "commercial_tags": ["Único propietario", "Libro mantenimiento oficial"],
                "dynamic_attributes": {
                    "tipo_moto": "Café Racer / Classic",
                    "cilindrada_cc": 1200,
                    "carnet_requerido": "A",
                    "peso_kg": 197,
                },
                "is_featured": True,
                "status": "published",
                "description": (
                    "Café racer pura con horquilla Showa BPF, amortiguadores traseros Öhlins y pinzas Brembo M50. "
                    "Conservada en garaje climatizado con revisión anual recién sellada."
                ),
            },
            {
                "slug": "bmw-m3-competition-touring-vendido-2024",
                "category": cat_cars,
                "brand": brand_objs["bmw"],
                "model_name": "M3 Competition Touring",
                "title": "BMW M3 Competition M xDrive Touring",
                "year": 2024,
                "price_eur": 114900,
                "mileage_km": 11200,
                "power_cv": 510,
                "fuel_type": "gasolina",
                "transmission": "automatico",
                "color": "Gris Brooklyn",
                "province": "Barcelona",
                "city": "Barcelona",
                "cover_image_url": "/media/vehicles/porsche-911-gt.jpg",
                "extra_images": ["/media/vehicles/porsche-911-gt.jpg"],
                "commercial_tags": ["Libro mantenimiento oficial"],
                "dynamic_attributes": {
                    "carroceria": "Familiar",
                    "etiqueta_dgt": "C",
                    "traccion": "Total (AWD)",
                    "puertas": 5,
                },
                "is_featured": False,
                "status": "sold",
                "description": "Unidad adjudicada a través del programa Selección VÉRTICE. Mostrada como referencia de historial.",
            },
            {
                "slug": "ducati-monster-sp-en-revision-2025",
                "category": cat_motos,
                "brand": brand_objs["ducati"],
                "model_name": "Monster SP",
                "title": "Ducati Monster SP Termignoni Homologado",
                "year": 2025,
                "price_eur": 14950,
                "mileage_km": 1900,
                "power_cv": 111,
                "fuel_type": "gasolina",
                "transmission": "manual",
                "color": "Negro / Rojo GP",
                "province": "Valencia",
                "city": "Valencia",
                "cover_image_url": "/media/vehicles/ducati-panigale.jpg",
                "extra_images": ["/media/vehicles/ducati-panigale.jpg"],
                "commercial_tags": ["Único propietario"],
                "dynamic_attributes": {
                    "tipo_moto": "Naked",
                    "cilindrada_cc": 937,
                    "carnet_requerido": "A",
                    "peso_kg": 186,
                },
                "is_featured": False,
                "status": "pending_moderation",
                "description": "Anuncio pendiente de verificación por el equipo de moderación para validar el flujo de cola administrativa.",
            },
        ]

        for item in listings_spec:
            extra_imgs = item.pop("extra_images")
            slug = item.pop("slug")
            listing, _ = VehicleListing.objects.update_or_create(
                slug=slug,
                defaults={
                    "owner": seller,
                    "published_at": now if item["status"] in ("published", "sold") else None,
                    **item,
                },
            )
            if not listing.images.exists():
                for idx, url in enumerate(extra_imgs, start=1):
                    ListingImage.objects.create(
                        listing=listing,
                        image_url=url,
                        alt_text=f"{listing.title} — vista {idx}",
                        width=1600,
                        height=1000,
                        display_order=idx,
                    )

            if not listing.price_history.exists() and slug == "porsche-911-carrera-gts-2024":
                ListingPriceHistory.objects.create(
                    listing=listing,
                    previous_price_eur=174500,
                    new_price_eur=listing.price_eur,
                    changed_by=seller,
                )

        buyer = users_by_role["buyer"]
        SavedSearchAlert.objects.get_or_create(
            user=buyer,
            name="Deportivos y eléctricos Madrid",
            defaults={
                "category_slug": "coches",
                "province": "Madrid",
                "max_price": 180000,
                "frequency": "instant",
                "matches_count": 2,
                "is_active": True,
            },
        )
        if not InAppNotification.objects.filter(recipient=buyer).exists():
            InAppNotification.objects.create(
                recipient=buyer,
                category="price_drop",
                title="Bajada de precio: Porsche 911 Carrera GTS Coupé PDK",
                body="Ajuste verificado de 174.500 € a 168.900 € (-5.600 €).",
                action_url="/vehiculo/porsche-911-carrera-gts-2024",
            )

        # Vendedores regionales adicionales para representar inventario multi-provincia en España
        regional_sellers = [
            {
                "email": "motorrad.demo@verticemotors.local",
                "full_name": "Marc Serra",
                "company_name": "Vértice Motorrad Ibérica",
                "city": "Barcelona",
                "listing": {
                    "slug": "ducati-panigale-v4-sp2-barcelona-2025",
                    "category": cat_motos,
                    "brand": brand_objs["ducati"],
                    "model_name": "Panigale V4 S",
                    "title": "Ducati Panigale V4 SP2 Serie Numerada Embrague Seco",
                    "year": 2025,
                    "price_eur": 38900,
                    "mileage_km": 1400,
                    "power_cv": 215,
                    "fuel_type": "gasolina",
                    "transmission": "manual",
                    "color": "Winter Test Negro Mate / Carbono",
                    "province": "Barcelona",
                    "city": "Barcelona",
                    "cover_image_url": "/media/vehicles/ducati-panigale.jpg",
                    "commercial_tags": ["Edición numerada", "IVA deducible"],
                    "dynamic_attributes": {
                        "tipo_moto": "Superbike / Sport",
                        "cilindrada_cc": 1103,
                        "carnet_requerido": "A",
                        "peso_kg": 173,
                    },
                    "is_featured": False,
                    "status": "published",
                    "description": (
                        "Unidad numerada con llantas de fibra de carbono de 5 radios divididos, pinzas Brembo Stylema R "
                        "y embrague en seco STM-EVO SBK. Revisión oficial de rodaje completada."
                    ),
                },
            },
            {
                "email": "extremadura.demo@verticemotors.local",
                "full_name": "Álvaro Cáceres",
                "company_name": "Vértice Selección Extremadura",
                "city": "Cáceres",
                "listing": {
                    "slug": "range-rover-sport-d300-dynamic-caceres-2024",
                    "category": cat_cars,
                    "brand": brand_objs["land-rover"],
                    "model_name": "Range Rover Sport P550e",
                    "title": "Land Rover Range Rover Sport D300 Dynamic SE MHEV AWD",
                    "year": 2024,
                    "price_eur": 96500,
                    "mileage_km": 18500,
                    "power_cv": 300,
                    "fuel_type": "hibrido",
                    "transmission": "automatico",
                    "color": "Verde Giola Metalizado",
                    "province": "Cáceres",
                    "city": "Cáceres",
                    "cover_image_url": "/media/vehicles/suv-executive.jpg",
                    "commercial_tags": ["Etiqueta ECO", "Historial verificado"],
                    "dynamic_attributes": {
                        "carroceria": "SUV",
                        "etiqueta_dgt": "ECO",
                        "traccion": "Total (AWD)",
                        "puertas": 5,
                    },
                    "is_featured": False,
                    "status": "published",
                    "description": (
                        "Configuración ejecutiva microhíbrida con etiqueta ambiental ECO, suspensión neumática dinámica, "
                        "techo panorámico deslizante y sistema de sonido Meridian."
                    ),
                },
            },
        ]

        for rs in regional_sellers:
            s_user, s_created = User.objects.get_or_create(
                email=rs["email"],
                defaults={
                    "full_name": rs["full_name"],
                    "role_slug": "seller",
                    "seller_type": "professional",
                    "company_name": rs["company_name"],
                    "city": rs["city"],
                    "phone": "+34 927 000 420",
                    "email_verified": True,
                },
            )
            if s_created:
                s_user.set_password("VerticeDemo!2026#Reg")
                s_user.save()
            elif s_user.seller_type != "professional":
                s_user.seller_type = "professional"
                s_user.save(update_fields=["seller_type"])

            l_spec = dict(rs["listing"])
            l_slug = l_spec.pop("slug")
            reg_listing, _ = VehicleListing.objects.update_or_create(
                slug=l_slug,
                defaults={
                    "owner": s_user,
                    "published_at": now,
                    **l_spec,
                },
            )
            if not reg_listing.images.exists():
                ListingImage.objects.create(
                    listing=reg_listing,
                    image_url=reg_listing.cover_image_url,
                    alt_text=f"{reg_listing.title} — vista principal",
                    width=1600,
                    height=1000,
                    display_order=1,
                )

        # Limpiar etiqueta heredada Certificado VÉRTICE si existiera en anuncios previos
        for existing_listing in VehicleListing.objects.all():
            tags = existing_listing.commercial_tags or []
            cleaned = [t for t in tags if "certific" not in str(t).lower()]
            if cleaned != tags:
                existing_listing.commercial_tags = cleaned
                existing_listing.save(update_fields=["commercial_tags"])

        # Actividad comercial de demostración para comprador.demo (favoritos, consulta respondida y cita confirmada)
        buyer = users_by_role.get("buyer")
        taycan = VehicleListing.objects.filter(slug="porsche-taycan-4s-performance-plus-2025").first()
        gs_moto = VehicleListing.objects.filter(slug="bmw-r-1300-gs-adventure-pack-2025").first()
        if buyer and taycan:
            Favorite.objects.get_or_create(user=buyer, listing=taycan)
            if gs_moto:
                Favorite.objects.get_or_create(user=buyer, listing=gs_moto)

            if not SellerContactRequest.objects.filter(sender_user=buyer, listing=taycan).exists():
                SellerContactRequest.objects.create(
                    listing=taycan,
                    sender_user=buyer,
                    sender_name=buyer.full_name,
                    sender_email=buyer.email,
                    sender_phone="+34 611 240 890",
                    topic="Estado mecánico e historial",
                    message="Buenas tardes, ¿podrían confirmarme el estado de salud de la batería Performance Plus y si incluye cargador doméstico?",
                    reply_message="Hola Marta: dispone de informe oficial Porsche con 98 % de salud de batería (SoH) e incluye cargador Mobile Charger Connect.",
                    replied_at=now,
                    status="answered",
                )
            else:
                SellerContactRequest.objects.filter(status="replied").update(status="answered")

            if not ViewingAppointment.objects.filter(requester_user=buyer, listing=taycan).exists():
                slot_dt = (now + timedelta(days=3)).replace(hour=11, minute=0, second=0, microsecond=0)
                if slot_dt.weekday() == 6:
                    slot_dt += timedelta(days=1)
                ViewingAppointment.objects.create(
                    listing=taycan,
                    requester_user=buyer,
                    appointment_kind="prueba_dinamica",
                    scheduled_for=slot_dt,
                    requester_name=buyer.full_name,
                    requester_email=buyer.email,
                    requester_phone="+34 611 240 890",
                    notes="Interesada en revisar autonomía real y opciones de entrega de vehículo actual.",
                    seller_response="Cita confirmada en Madrid Norte. Tendremos la unidad cargada al 100 % para la prueba.",
                    status="confirmed",
                )

