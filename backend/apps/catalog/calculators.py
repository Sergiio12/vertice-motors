"""
Motores 100 % Backend de cálculo fiscal/financiero exacto y matriz de comparación técnica.
El frontend jamás realiza operaciones financieras, tributarias ni de ranking comercial por su cuenta.
"""
from __future__ import annotations

import unicodedata
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from apps.catalog.models import VehicleListing
from apps.platform_config.services import get_published_section


def _round_int(val: Decimal) -> int:
    return int(val.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _solve_exact_annual_tae(net_disbursed: float, monthly_payment: float, months: int) -> float:
    """
    Calcula la TAE anual exacta mediante iteración de Newton-Raphson (normativa Banco de España / Directiva 2008/48/CE):
    net_disbursed = sum_{k=1..months} monthly_payment / (1 + i_m)^k, TAE = ((1 + i_m)^12 - 1) * 100
    """
    if net_disbursed <= 0 or monthly_payment <= 0 or months <= 0:
        return 0.0
    if monthly_payment * months <= net_disbursed:
        return 0.0

    r = 0.005  # Semilla 0.5% mensual (~6.17% anual)
    for _ in range(40):
        f_val = -net_disbursed
        df_val = 0.0
        for k in range(1, months + 1):
            denom = (1.0 + r) ** k
            f_val += monthly_payment / denom
            df_val -= (k * monthly_payment) / ((1.0 + r) ** (k + 1))
        if abs(df_val) < 1e-12:
            break
        next_r = r - f_val / df_val
        if abs(next_r - r) < 1e-10:
            r = next_r
            break
        r = max(1e-7, next_r)

    tae = ((1.0 + r) ** 12 - 1.0) * 100.0
    return round(max(0.0, tae), 2)


def calculate_vehicle_quote(
    *,
    price_eur: int,
    region: str = "Madrid",
    sale_mode: str = "private",
    down_payment_pct: int = 20,
    months: int = 60,
) -> dict[str, Any]:
    regional_cfg = get_published_section("regional")
    rates_map: dict[str, float] = regional_cfg.get("transfer_tax_rates_by_region") or {
        "Madrid": 4.0,
        "Andalucía": 4.0,
        "Cataluña": 5.0,
        "Comunidad Valenciana": 6.0,
        "Extremadura": 6.0,
        "Galicia": 8.0,
        "País Vasco": 4.0,
        "Castilla y León": 5.0,
        "Canarias": 5.5,
        "Otras comunidades": 5.0,
    }
    clean_region = region if region in rates_map else ("Madrid" if "Madrid" in rates_map else next(iter(rates_map)))
    clean_mode = "dealer" if sale_mode == "dealer" else "private"

    dgt_fee = int(regional_cfg.get("dgt_transfer_fee_eur", 55))
    price_dec = Decimal(str(max(0, price_eur)))
    itp_rate_dec = Decimal(str(rates_map.get(clean_region, 5.0))) if clean_mode == "private" else Decimal("0")
    tax_base_dec = price_dec * Decimal("0.80")
    itp_eur = _round_int((tax_base_dec * itp_rate_dec) / Decimal("100")) if clean_mode == "private" else 0
    total_transfer_eur = int(price_eur) + itp_eur + dgt_fee

    # Simulación financiera exacta en servidor
    max_months = int(regional_cfg.get("max_financing_months", 96))
    clean_months = max(12, min(max_months, int(months)))
    clean_dp_pct = max(0, min(80, int(down_payment_pct)))

    tin_pct = float(regional_cfg.get("reference_tin_pct", 6.45))
    opening_fee_pct = float(regional_cfg.get("opening_fee_pct", 1.5))

    dp_eur = _round_int((price_dec * Decimal(str(clean_dp_pct))) / Decimal("100"))
    principal_eur = max(0, int(price_eur) - dp_eur)
    principal_dec = Decimal(str(principal_eur))
    opening_fee_eur = _round_int((principal_dec * Decimal(str(opening_fee_pct))) / Decimal("100"))

    monthly_rate = (tin_pct / 100.0) / 12.0
    if principal_eur == 0:
        monthly_installment_eur = 0
    elif monthly_rate <= 0:
        monthly_installment_eur = _round_int(principal_dec / Decimal(str(clean_months)))
    else:
        factor = (monthly_rate * ((1.0 + monthly_rate) ** clean_months)) / (
            ((1.0 + monthly_rate) ** clean_months) - 1.0
        )
        monthly_installment_eur = _round_int(Decimal(str(principal_eur * factor)))

    total_installments_eur = monthly_installment_eur * clean_months
    total_interest_eur = max(0, total_installments_eur - principal_eur)
    total_owed_eur = total_installments_eur + opening_fee_eur

    # El capital neto efectivo considerando comisión de apertura determina la TAE real
    net_effective = max(1.0, float(principal_eur - opening_fee_eur))
    tae_pct = _solve_exact_annual_tae(net_effective, float(monthly_installment_eur), clean_months) if principal_eur > 0 else 0.0

    return {
        "regions_available": list(rates_map.keys()),
        "terms_available_months": [m for m in (24, 36, 48, 60, 72, 84, 96, 108, 120) if m <= max_months],
        "transfer": {
            "price_eur": int(price_eur),
            "region": clean_region,
            "sale_mode": clean_mode,
            "itp_rate_pct": float(itp_rate_dec),
            "estimated_tax_base_eur": _round_int(tax_base_dec),
            "itp_tax_eur": itp_eur,
            "dgt_fee_eur": dgt_fee,
            "total_acquisition_eur": total_transfer_eur,
        },
        "financing": {
            "price_eur": int(price_eur),
            "down_payment_pct": clean_dp_pct,
            "down_payment_eur": dp_eur,
            "principal_eur": principal_eur,
            "months": clean_months,
            "tin_pct": round(tin_pct, 2),
            "tae_pct": tae_pct,
            "opening_fee_pct": round(opening_fee_pct, 2),
            "opening_fee_eur": opening_fee_eur,
            "monthly_installment_eur": monthly_installment_eur,
            "total_interest_eur": total_interest_eur,
            "total_owed_eur": total_owed_eur,
        },
    }


def compute_comparison_highlights(listings: list[VehicleListing]) -> dict[str, Any]:
    if not listings:
        return {
            "best_price_public_id": None,
            "lowest_mileage_public_id": None,
            "highest_power_public_id": None,
            "newest_year_public_id": None,
            "price_per_cv_eur": {},
        }

    best_price = min(listings, key=lambda x: x.price_eur)
    lowest_km = min(listings, key=lambda x: x.mileage_km)
    highest_cv = max(listings, key=lambda x: x.power_cv)
    newest_yr = max(listings, key=lambda x: x.year)
    price_per_cv = {
        str(v.public_id): int(round(v.price_eur / max(1, v.power_cv)))
        for v in listings
    }
    return {
        "best_price_public_id": str(best_price.public_id),
        "lowest_mileage_public_id": str(lowest_km.public_id),
        "highest_power_public_id": str(highest_cv.public_id),
        "newest_year_public_id": str(newest_yr.public_id),
        "price_per_cv_eur": price_per_cv,
    }


def _norm_token(value: str | None) -> str:
    raw = unicodedata.normalize("NFKD", (value or "").strip().lower())
    return "".join(ch for ch in raw if not unicodedata.combining(ch))


def compute_dgt_environmental_badge(*, category_slug: str, fuel_type: str, year: int) -> dict[str, str]:
    """
    Determina el distintivo ambiental oficial de la DGT (España) en servidor:
    - CERO ('0'): 100 % eléctricos o híbridos enchufables de gran autonomía.
    - ECO: híbridos, microhíbridos y GLP/GNC homologados.
    - C (Verde): gasolina desde 2006 (motos Euro 3/4 desde 2007) y diésel desde 2015.
    - B (Amarilla): gasolina 2001-2005 (motos 2003-2006) y diésel 2006-2014.
    - SIN_DISTINTIVO: anteriores o clásicos.
    """
    fuel = _norm_token(fuel_type)
    cat = _norm_token(category_slug or "coches")
    yr = int(year or 2020)

    if "electric" in fuel or "enchufable" in fuel or fuel == "phev":
        return {
            "code": "0",
            "label": "Etiqueta CERO Emisiones",
            "zbe_summary": "Acceso y estacionamiento libre sin restricciones en Zonas de Bajas Emisiones (ZBE).",
        }
    if "hibrid" in fuel or fuel in ("glp", "gnc"):
        return {
            "code": "ECO",
            "label": "Etiqueta ECO",
            "zbe_summary": "Acceso permitido a Zonas de Bajas Emisiones y bonificaciones habituales en estacionamiento regulado.",
        }
    if cat == "motos":
        if yr >= 2007:
            return {
                "code": "C",
                "label": "Etiqueta C (Verde)",
                "zbe_summary": "Circulación permitida en Zonas de Bajas Emisiones según ordenanza municipal vigente.",
            }
        if yr >= 2003:
            return {
                "code": "B",
                "label": "Etiqueta B (Amarilla)",
                "zbe_summary": "Circulación general permitida; en ZBE céntricas puede requerir estacionamiento en parking público.",
            }
    else:
        if ("gasolina" in fuel and yr >= 2006) or ("diesel" in fuel and yr >= 2015):
            return {
                "code": "C",
                "label": "Etiqueta C (Verde)",
                "zbe_summary": "Circulación permitida en Zonas de Bajas Emisiones según ordenanza municipal vigente.",
            }
        if ("gasolina" in fuel and yr >= 2001) or ("diesel" in fuel and yr >= 2006):
            return {
                "code": "B",
                "label": "Etiqueta B (Amarilla)",
                "zbe_summary": "Circulación general permitida; en ZBE de especial protección puede requerir acceso a parking.",
            }

    return {
        "code": "SIN_DISTINTIVO",
        "label": "Clásico / Sin etiqueta ambiental",
        "zbe_summary": "Consulte las exenciones para vehículos históricos o residentes en su municipio.",
    }


def compute_quick_monthly_from_eur(price_eur: int, regional_cfg: dict[str, Any] | None = None) -> int:
    """Cuota mensual mínima orientativa en servidor (entrada 20 % al plazo máximo configurado), O(1) en memoria."""
    cfg = regional_cfg if regional_cfg is not None else get_published_section("regional")
    months = max(12, int(cfg.get("max_financing_months", 96)))
    tin_pct = float(cfg.get("reference_tin_pct", 6.45))
    principal = max(0, int(round(price_eur * 0.80)))
    if principal == 0:
        return 0
    monthly_rate = (tin_pct / 100.0) / 12.0
    if monthly_rate <= 0:
        return max(1, int(round(principal / months)))
    factor = (monthly_rate * ((1.0 + monthly_rate) ** months)) / (((1.0 + monthly_rate) ** months) - 1.0)
    return _round_int(Decimal(str(principal * factor)))


def estimate_seller_vehicle_valuation(
    *,
    category_slug: str,
    brand_name: str,
    brand_slug: str,
    model_name: str,
    year: int,
    mileage_km: int,
    power_cv: int,
    fuel_type: str,
    transmission: str,
) -> dict[str, Any]:
    """
    Asistente de tasación orientativa 100 % en servidor para vendedores sin experiencia comercial:
    combina referencias reales publicadas de la misma marca/categoría con curva determinista Decimal.
    """
    current_year = 2026
    age = max(0, current_year - int(year))
    clean_cv = max(15, int(power_cv))
    clean_km = max(0, int(mileage_km))

    norm_fuel = _norm_token(fuel_type)
    norm_trans = _norm_token(transmission)
    norm_cat = _norm_token(category_slug)

    # Base algorítmica por potencia, segmento y propulsión
    unit_per_cv = Decimal("145") if norm_cat == "motos" else Decimal("235")
    if "electric" in norm_fuel or "hibrid" in norm_fuel:
        unit_per_cv *= Decimal("1.08")
    if "automat" in norm_trans and norm_cat != "motos":
        unit_per_cv *= Decimal("1.05")

    base_new = Decimal(str(clean_cv)) * unit_per_cv
    age_factor = max(Decimal("0.22"), Decimal("1.00") - (Decimal(str(age)) * Decimal("0.075")))
    km_penalty_units = Decimal(str(clean_km)) / Decimal("15000")
    km_factor = max(Decimal("0.35"), Decimal("1.00") - (km_penalty_units * Decimal("0.035")))
    formula_estimate = base_new * age_factor * km_factor

    # Ponderación con inventario comparable real publicado en base de datos
    comparables = list(
        VehicleListing.objects.filter(
            status="published",
            category__slug=category_slug,
            brand__slug=brand_slug,
        ).values_list("price_eur", flat=True)[:20]
    )
    if comparables:
        avg_market = Decimal(str(sum(comparables))) / Decimal(str(len(comparables)))
        ideal_dec = (formula_estimate * Decimal("0.55")) + (avg_market * Decimal("0.45"))
        basis_note = f"combinando {len(comparables)} anuncios comparables publicados de {brand_name} con los años, potencia y kilometraje indicados"
    else:
        ideal_dec = formula_estimate
        basis_note = "según potencia declarada, antigüedad, kilometraje y tipo de motorización en el mercado español"

    ideal_eur = max(1200, _round_int(ideal_dec / Decimal("100")) * 100)
    min_eur = max(1000, _round_int((Decimal(str(ideal_eur)) * Decimal("0.91")) / Decimal("100")) * 100)
    max_eur = max(ideal_eur + 300, _round_int((Decimal(str(ideal_eur)) * Decimal("1.09")) / Decimal("100")) * 100)

    trans_txt = "Automático" if "automat" in norm_trans else "Manual"
    fuel_map = {"gasolina": "Gasolina", "diesel": "Diésel", "hibrido": "Híbrido", "electrico": "Eléctrico"}
    clean_model = (model_name or " Edición Selección").strip()
    suggested_title = f"{brand_name} {clean_model} {clean_cv} CV {trans_txt} ({year})".strip()

    badge = compute_dgt_environmental_badge(category_slug=category_slug, fuel_type=fuel_type, year=year)
    return {
        "min_recommended_eur": min_eur,
        "ideal_recommended_eur": ideal_eur,
        "max_recommended_eur": max_eur,
        "suggested_title": suggested_title[:155],
        "environmental_badge": badge,
        "comparable_count": len(comparables),
        "explanation_es": (
            f"Rango orientativo calculado por nuestro servidor {basis_note}. "
            f"Corresponde a motor {fuel_map.get(norm_fuel, fuel_type)} con {badge['label']}."
        ),
    }


def build_safe_purchase_dossier(
    *,
    listing: VehicleListing,
    region: str,
    sale_mode: str,
    down_payment_pct: int,
    months: int,
) -> dict[str, Any]:
    """Construye en servidor la Hoja Informativa de Compra Segura lista para revisar o imprimir."""
    quote = calculate_vehicle_quote(
        price_eur=listing.price_eur,
        region=region,
        sale_mode=sale_mode,
        down_payment_pct=down_payment_pct,
        months=months,
    )
    badge = compute_dgt_environmental_badge(
        category_slug=listing.category.slug,
        fuel_type=listing.fuel_type,
        year=listing.year,
    )
    checklist = [
        {
            "step": 1,
            "title": "Solicitar informe oficial de la DGT",
            "detail": "Confirma que la matrícula está libre de cargas, embargos o reserva de dominio antes de entregar señal.",
        },
        {
            "step": 2,
            "title": "Comprobar ficha técnica, ITV y libro de mantenimiento",
            "detail": "Verifica que el kilometraje anotado en las inspecciones ITV coincide con el marcador actual.",
        },
        {
            "step": 3,
            "title": "Realizar visita presencial, prueba en carretera o videollamada",
            "detail": "Usa el botón «Reservar cita o prueba» de esta misma ficha para acordar día y hora con constancia registrada.",
        },
        {
            "step": 4,
            "title": "Firmar contrato de compraventa o exigir factura profesional",
            "detail": (
                "Al tratarse de venta profesional, exige factura con IVA desglosado y cobertura de garantía legal."
                if sale_mode == "dealer"
                else "Entre particulares, firma contrato por duplicado indicando fecha y hora exacta de entrega."
            ),
        },
        {
            "step": 5,
            "title": "Liquidar impuesto autonómico (si procede) y cambio de nombre en DGT",
            "detail": f"Desembolso total llave en mano estimado para {quote['transfer']['region']}: {quote['transfer']['total_acquisition_eur']:,} €.".replace(",", "."),
        },
        {
            "step": 6,
            "title": "Activar seguro obligatorio antes de retirar el vehículo",
            "detail": "Contrata póliza activa desde el minuto de la entrega y conserva el justificante provisional.",
        },
    ]
    return {
        "vehicle": {
            "slug": listing.slug,
            "title": listing.title,
            "brand_name": listing.brand.name,
            "model_name": listing.model_name,
            "year": listing.year,
            "mileage_km": listing.mileage_km,
            "power_cv": listing.power_cv,
            "city": listing.city,
            "province": listing.province,
            "price_eur": listing.price_eur,
        },
        "environmental_badge": badge,
        "quote": quote,
        "buyer_checklist": checklist,
    }

