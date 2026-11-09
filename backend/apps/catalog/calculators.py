"""
Motores 100 % Backend de cálculo fiscal/financiero exacto y matriz de comparación técnica.
El frontend jamás realiza operaciones financieras, tributarias ni de ranking comercial por su cuenta.
"""
from __future__ import annotations

import unicodedata
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone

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
    clean_mode = "professional" if sale_mode == "professional" else "private"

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

    total_outlay_eur = dp_eur + principal_eur + total_interest_eur + opening_fee_eur
    if total_outlay_eur > 0:
        down_payment_share_pct = round((dp_eur / total_outlay_eur) * 100.0, 1)
        principal_share_pct = round((principal_eur / total_outlay_eur) * 100.0, 1)
        interest_and_fees_share_pct = round(
            max(0.0, 100.0 - down_payment_share_pct - principal_share_pct),
            1,
        )
    else:
        down_payment_share_pct = 0.0
        principal_share_pct = 0.0
        interest_and_fees_share_pct = 0.0

    terms_months = [m for m in (24, 36, 48, 60, 72, 84, 96, 108, 120) if m <= max_months]
    terms_labeled = [
        {
            "months": m,
            "label_es": f"{m} meses ({m // 12} {'año' if m == 12 else 'años'})",
        }
        for m in terms_months
    ]

    return {
        "regions_available": list(rates_map.keys()),
        "terms_available_months": terms_months,
        "terms_labeled": terms_labeled,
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
            "composition_shares_pct": {
                "down_payment_share_pct": down_payment_share_pct,
                "principal_share_pct": principal_share_pct,
                "interest_and_fees_share_pct": interest_and_fees_share_pct,
            },
        },
    }


COMPARE_PRIORITY_PROFILES: dict[str, str] = {
    "balanced": "Equilibrio global",
    "economy": "Menor coste total",
    "performance": "Prestaciones y potencia",
    "urban_eco": "Ciudad y etiqueta DGT",
}


def compute_comparison_highlights(
    listings: list[VehicleListing],
    *,
    region: str = "Madrid",
    annual_km: int = 15000,
    horizon_years: int = 5,
    priority_profile: str = "balanced",
) -> dict[str, Any]:
    clean_annual_km = max(3000, min(80000, int(annual_km or 15000)))
    clean_horizon = max(1, min(10, int(horizon_years or 5)))
    clean_profile = priority_profile if priority_profile in COMPARE_PRIORITY_PROFILES else "balanced"
    priority_label_es = COMPARE_PRIORITY_PROFILES[clean_profile]

    regional_cfg = get_published_section("regional")
    rates_map: dict[str, float] = regional_cfg.get("transfer_tax_rates_by_region") or {"Madrid": 4.0}
    clean_region = region if region in rates_map else ("Madrid" if "Madrid" in rates_map else next(iter(rates_map)))

    if not listings:
        return {
            "priority_profile": clean_profile,
            "priority_label_es": priority_label_es,
            "recommended_winner_public_id": None,
            "recommended_winner_title": "",
            "recommended_reason_es": "",
            "profile_scores_pct": {},
            "best_price_public_id": None,
            "best_turnkey_public_id": None,
            "best_horizon_outlay_public_id": None,
            "lowest_mileage_public_id": None,
            "highest_power_public_id": None,
            "newest_year_public_id": None,
            "lowest_monthly_public_id": None,
            "lowest_tco_public_id": None,
            "price_per_cv_eur": {},
            "turnkey_price_eur": {},
            "annual_tco_eur": {},
            "horizon_total_outlay_eur": {},
            "horizon_saving_vs_max_eur": 0,
            "plain_text_comparison_es": "",
            "comparison_filename": "comparativa-vertice-motors.txt",
            "differential_equipment": {},
            "verdict_es": "",
        }

    best_price = min(listings, key=lambda x: x.price_eur)
    lowest_km = min(listings, key=lambda x: x.mileage_km)
    highest_cv = max(listings, key=lambda x: x.power_cv)
    newest_yr = max(listings, key=lambda x: x.year)
    price_per_cv = {
        str(v.public_id): int(round(v.price_eur / max(1, v.power_cv)))
        for v in listings
    }
    monthly_by_id = {
        str(v.public_id): compute_quick_monthly_from_eur(v.price_eur)
        for v in listings
    }
    turnkey_by_id = {
        str(v.public_id): int(
            calculate_vehicle_quote(
                price_eur=v.price_eur,
                region=clean_region,
                sale_mode="professional" if getattr(v.owner, "seller_type", "individual") == "professional" else "private",
            )["transfer"]["total_acquisition_eur"]
        )
        for v in listings
    }
    annual_tco_by_id = {
        str(v.public_id): int(
            calculate_annual_ownership_cost(listing=v, annual_km=clean_annual_km)["total_annual_eur"]
        )
        for v in listings
    }
    horizon_outlay_by_id = {
        str(v.public_id): turnkey_by_id[str(v.public_id)] + annual_tco_by_id[str(v.public_id)] * clean_horizon
        for v in listings
    }

    lowest_monthly = min(listings, key=lambda x: monthly_by_id[str(x.public_id)])
    lowest_tco = min(listings, key=lambda x: annual_tco_by_id[str(x.public_id)])
    best_turnkey = min(listings, key=lambda x: turnkey_by_id[str(x.public_id)])
    best_horizon = min(listings, key=lambda x: horizon_outlay_by_id[str(x.public_id)])

    if len(listings) == 1:
        verdict_es = (
            f"Añade uno o dos vehículos más para comparar precio llave en mano en {clean_region}, "
            f"cuota mensual y coste real a {clean_horizon} años frente a {listings[0].title}."
        )
    else:
        km_str = f"{clean_annual_km:,}".replace(",", ".")
        horizon_str = f"{horizon_outlay_by_id[str(best_horizon.public_id)]:,}".replace(",", ".")
        tco_str = f"{annual_tco_by_id[str(lowest_tco.public_id)]:,}".replace(",", ".")
        verdict_es = (
            f"En {clean_region}, recorriendo {km_str} km/año durante {clean_horizon} años, "
            f"{best_horizon.title} ofrece el menor desembolso total real ({horizon_str} € incluyendo compra llave en mano y uso); "
            f"en gasto anual de uso destaca {lowest_tco.title} ({tco_str} €/año); "
            f"y en potencia pura lidera {highest_cv.title} ({highest_cv.power_cv} CV)."
        )

    has_distinct_price = len({v.price_eur for v in listings}) > 1
    has_distinct_km = len({v.mileage_km for v in listings}) > 1
    has_distinct_cv = len({v.power_cv for v in listings}) > 1
    has_distinct_yr = len({v.year for v in listings}) > 1
    has_distinct_turnkey = len(set(turnkey_by_id.values())) > 1
    has_distinct_horizon = len(set(horizon_outlay_by_id.values())) > 1
    has_distinct_monthly = len(set(monthly_by_id.values())) > 1
    has_distinct_tco = len(set(annual_tco_by_id.values())) > 1

    equip_by_id = {str(v.public_id): extract_listing_equipment_list(v) for v in listings}
    all_equip_counts: dict[str, int] = {}
    for eq_list in equip_by_id.values():
        for item in set(eq_list):
            all_equip_counts[item] = all_equip_counts.get(item, 0) + 1
    differential_equipment = {
        pid: [item for item in eq_list if all_equip_counts.get(item, 0) < len(listings)]
        for pid, eq_list in equip_by_id.items()
    }

    # Puntuación 0–100 ponderada según el perfil de prioridad del comprador (100 % en servidor)
    min_outlay = min(horizon_outlay_by_id.values())
    max_outlay = max(horizon_outlay_by_id.values())
    min_cv = min(v.power_cv for v in listings)
    max_cv = max(v.power_cv for v in listings)
    min_km = min(v.mileage_km for v in listings)
    max_km = max(v.mileage_km for v in listings)
    min_yr = min(v.year for v in listings)
    max_yr = max(v.year for v in listings)

    dgt_score_map = {"0": 100.0, "ECO": 88.0, "C": 62.0, "B": 42.0}
    weights_by_profile: dict[str, tuple[float, float, float, float]] = {
        # (economy, performance, freshness_km_year, eco_zbe)
        "balanced": (0.34, 0.24, 0.22, 0.20),
        "economy": (0.64, 0.08, 0.16, 0.12),
        "performance": (0.10, 0.68, 0.14, 0.08),
        "urban_eco": (0.24, 0.08, 0.16, 0.52),
    }
    w_eco, w_perf, w_fresh, w_zbe = weights_by_profile[clean_profile]

    profile_scores_pct: dict[str, int] = {}
    for v in listings:
        pid = str(v.public_id)
        econ_norm = (
            100.0
            if max_outlay == min_outlay
            else 55.0 + 45.0 * ((max_outlay - horizon_outlay_by_id[pid]) / (max_outlay - min_outlay))
        )
        perf_norm = (
            100.0
            if max_cv == min_cv
            else 50.0 + 50.0 * ((v.power_cv - min_cv) / (max_cv - min_cv))
        )
        km_norm = (
            100.0
            if max_km == min_km
            else 55.0 + 45.0 * ((max_km - v.mileage_km) / (max_km - min_km))
        )
        yr_norm = (
            100.0
            if max_yr == min_yr
            else 60.0 + 40.0 * ((v.year - min_yr) / (max_yr - min_yr))
        )
        fresh_norm = (km_norm * 0.6) + (yr_norm * 0.4)
        badge_code = compute_dgt_environmental_badge(
            category_slug=v.category.slug,
            fuel_type=v.fuel_type,
            year=v.year,
        )["code"]
        zbe_norm = dgt_score_map.get(badge_code, 28.0)

        weighted = (econ_norm * w_eco) + (perf_norm * w_perf) + (fresh_norm * w_fresh) + (zbe_norm * w_zbe)
        profile_scores_pct[pid] = max(40, min(99, int(round(weighted))))

    winner = max(
        listings,
        key=lambda v: (profile_scores_pct[str(v.public_id)], -horizon_outlay_by_id[str(v.public_id)], v.power_cv),
    )
    winner_pid = str(winner.public_id) if len(listings) >= 2 else None
    winner_outlay_fmt = f"{horizon_outlay_by_id[str(winner.public_id)]:,}".replace(",", ".")
    winner_badge = compute_dgt_environmental_badge(
        category_slug=winner.category.slug,
        fuel_type=winner.fuel_type,
        year=winner.year,
    )["label"]

    if len(listings) < 2:
        recommended_reason_es = ""
    elif clean_profile == "performance":
        recommended_reason_es = (
            f"Para el perfil «{priority_label_es}», destaca {winner.title} con {winner.power_cv} CV "
            f"y relación de {price_per_cv[str(winner.public_id)]} €/CV."
        )
    elif clean_profile == "economy":
        recommended_reason_es = (
            f"Para «{priority_label_es}», lidera {winner.title} con un desembolso total a {clean_horizon} años "
            f"de {winner_outlay_fmt} € en {clean_region}."
        )
    elif clean_profile == "urban_eco":
        recommended_reason_es = (
            f"Para «{priority_label_es}», se impone {winner.title} gracias a su {winner_badge} "
            f"y un coste anual contenido de {annual_tco_by_id[str(winner.public_id)]:,} €/año.".replace(",", ".")
        )
    else:
        recommended_reason_es = (
            f"En «{priority_label_es}», {winner.title} obtiene el mejor encaje global "
            f"({profile_scores_pct[str(winner.public_id)]}/100) combinando coste llave en mano, {winner.power_cv} CV y {winner_badge}."
        )

    horizon_saving_vs_max_eur = max(0, max_outlay - min_outlay) if len(listings) >= 2 else 0
    km_fmt = f"{clean_annual_km:,}".replace(",", ".")
    lines_es = [
        f"COMPARATIVA VÉRTICE MOTORS — {clean_region} ({clean_horizon} años · {km_fmt} km/año)",
        f"Prioridad seleccionada: {priority_label_es}",
    ]
    if winner_pid:
        lines_es.append(f"Opción recomendada: {winner.title} ({profile_scores_pct[winner_pid]}/100)")
        if horizon_saving_vs_max_eur > 0:
            sav_fmt = f"{horizon_saving_vs_max_eur:,}".replace(",", ".")
            lines_es.append(f"Diferencia máxima de desembolso a {clean_horizon} años: {sav_fmt} €")
    lines_es.append("-" * 64)
    for v in listings:
        pid = str(v.public_id)
        p_fmt = f"{v.price_eur:,}".replace(",", ".")
        tk_fmt = f"{turnkey_by_id[pid]:,}".replace(",", ".")
        mo_fmt = f"{monthly_by_id[pid]:,}".replace(",", ".")
        ho_fmt = f"{horizon_outlay_by_id[pid]:,}".replace(",", ".")
        lines_es.append(
            f"• {v.title} ({v.year} · {v.power_cv} CV): Contado {p_fmt} € | Llave en mano {tk_fmt} € | "
            f"Cuota desde {mo_fmt} €/mes | Total {clean_horizon} años {ho_fmt} € | {price_per_cv[pid]} €/CV"
        )
    plain_text_comparison_es = "\n".join(lines_es)

    return {
        "priority_profile": clean_profile,
        "priority_label_es": priority_label_es,
        "recommended_winner_public_id": winner_pid,
        "recommended_winner_title": winner.title if winner_pid else "",
        "recommended_reason_es": recommended_reason_es,
        "profile_scores_pct": profile_scores_pct,
        "best_price_public_id": str(best_price.public_id) if has_distinct_price else None,
        "best_turnkey_public_id": str(best_turnkey.public_id) if has_distinct_turnkey else None,
        "best_horizon_outlay_public_id": str(best_horizon.public_id) if has_distinct_horizon else None,
        "lowest_mileage_public_id": str(lowest_km.public_id) if has_distinct_km else None,
        "highest_power_public_id": str(highest_cv.public_id) if has_distinct_cv else None,
        "newest_year_public_id": str(newest_yr.public_id) if has_distinct_yr else None,
        "lowest_monthly_public_id": str(lowest_monthly.public_id) if has_distinct_monthly else None,
        "lowest_tco_public_id": str(lowest_tco.public_id) if has_distinct_tco else None,
        "price_per_cv_eur": price_per_cv,
        "turnkey_price_eur": turnkey_by_id,
        "annual_tco_eur": annual_tco_by_id,
        "horizon_total_outlay_eur": horizon_outlay_by_id,
        "horizon_saving_vs_max_eur": horizon_saving_vs_max_eur,
        "plain_text_comparison_es": plain_text_comparison_es,
        "comparison_filename": "comparativa-vertice-motors.txt",
        "differential_equipment": differential_equipment,
        "verdict_es": verdict_es,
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
        "estimated_buyer_monthly_eur": compute_quick_monthly_from_eur(ideal_eur),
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
                if sale_mode == "professional"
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


def compute_max_price_for_quick_monthly_eur(max_monthly_eur: int, regional_cfg: dict[str, Any] | None = None) -> int:
    """Invierte exactamente `compute_quick_monthly_from_eur` en servidor para filtrar SQL por cuota máxima."""
    if max_monthly_eur <= 0:
        return 0
    cfg = regional_cfg if regional_cfg is not None else get_published_section("regional")
    lo, hi = 0, 2_000_000
    best = 0
    while lo <= hi:
        mid = (lo + hi) // 2
        if compute_quick_monthly_from_eur(mid, cfg) <= max_monthly_eur:
            best = mid
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def build_dgt_badge_q(badge_code: str) -> Q | None:
    """Construye el predicado ORM exacto en servidor para filtrar por Distintivo Ambiental DGT."""
    code = (badge_code or "").strip().upper()
    q_ev = (
        Q(fuel_type__icontains="electric")
        | Q(fuel_type__icontains="eléctric")
        | Q(fuel_type__icontains="enchufable")
        | Q(fuel_type__iexact="phev")
    )
    q_eco = (
        Q(fuel_type__icontains="hibrid")
        | Q(fuel_type__icontains="híbrid")
        | Q(fuel_type__iexact="glp")
        | Q(fuel_type__iexact="gnc")
    ) & ~q_ev
    q_gas = Q(fuel_type__icontains="gasolina") & ~q_ev & ~q_eco
    q_diesel = (Q(fuel_type__icontains="diesel") | Q(fuel_type__icontains="diésel")) & ~q_ev & ~q_eco

    q_c = (
        (Q(category__slug="motos") & ~q_ev & ~q_eco & Q(year__gte=2007))
        | (~Q(category__slug="motos") & ((q_gas & Q(year__gte=2006)) | (q_diesel & Q(year__gte=2015))))
    )
    q_b = (
        (Q(category__slug="motos") & ~q_ev & ~q_eco & Q(year__gte=2003, year__lt=2007))
        | (
            ~Q(category__slug="motos")
            & ((q_gas & Q(year__gte=2001, year__lt=2006)) | (q_diesel & Q(year__gte=2006, year__lt=2015)))
        )
    )

    if code in ("0", "CERO"):
        return q_ev
    if code == "ECO":
        return q_eco
    if code == "C":
        return q_c
    if code == "B":
        return q_b
    if code == "SIN_DISTINTIVO":
        return ~(q_ev | q_eco | q_c | q_b)
    return None


def calculate_affordability_budget(
    *,
    max_monthly_eur: int,
    down_payment_eur: int = 3000,
    months: int = 60,
    region: str = "Madrid",
    sale_mode: str = "private",
    category_slug: str = "",
) -> dict[str, Any]:
    """
    Motor inverso 100 % Backend de presupuesto familiar:
    Dado cuánto puede pagar el comprador al mes y su ahorro inicial, calcula el precio máximo
    del vehículo reservando ya cambio de nombre e ITP autonómico para evitar sorpresas.
    """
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
    clean_mode = "professional" if sale_mode == "professional" else "private"
    max_months = int(regional_cfg.get("max_financing_months", 96))
    clean_months = max(12, min(max_months, int(months)))
    clean_monthly = max(50, min(20000, int(max_monthly_eur)))
    clean_dp = max(0, min(500000, int(down_payment_eur)))

    tin_pct = float(regional_cfg.get("reference_tin_pct", 6.45))
    opening_fee_pct = float(regional_cfg.get("opening_fee_pct", 1.5))
    dgt_fee = int(regional_cfg.get("dgt_transfer_fee_eur", 55))

    monthly_rate = (tin_pct / 100.0) / 12.0
    if monthly_rate <= 0:
        max_principal_eur = clean_monthly * clean_months
    else:
        factor = (monthly_rate * ((1.0 + monthly_rate) ** clean_months)) / (
            ((1.0 + monthly_rate) ** clean_months) - 1.0
        )
        max_principal_eur = int(Decimal(str(clean_monthly / factor)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))

    opening_fee_eur = _round_int((Decimal(str(max_principal_eur)) * Decimal(str(opening_fee_pct))) / Decimal("100"))
    net_effective = max(1.0, float(max_principal_eur - opening_fee_eur))
    effective_tae_pct = _solve_exact_annual_tae(net_effective, float(clean_monthly), clean_months)

    max_total_budget_eur = max_principal_eur + clean_dp
    itp_rate_dec = Decimal(str(rates_map.get(clean_region, 5.0))) if clean_mode == "private" else Decimal("0")
    effective_itp_multiplier = Decimal("1") + ((Decimal("0.80") * itp_rate_dec) / Decimal("100"))
    raw_max_vehicle = (Decimal(str(max(0, max_total_budget_eur - dgt_fee)))) / effective_itp_multiplier
    max_vehicle_price_eur = max(0, int(raw_max_vehicle))

    estimated_itp_eur = (
        _round_int(((Decimal(str(max_vehicle_price_eur)) * Decimal("0.80")) * itp_rate_dec) / Decimal("100"))
        if clean_mode == "private"
        else 0
    )
    estimated_transfer_eur = estimated_itp_eur + dgt_fee

    qs = (
        VehicleListing.objects.filter(
            status="published",
            category__is_active=True,
            price_eur__lte=max_vehicle_price_eur,
        )
        .select_related("category", "brand", "owner")
        .prefetch_related("images")
        .order_by("-is_featured", "-price_eur")
    )
    if category_slug:
        qs = qs.filter(category__slug=category_slug)

    matching_count = qs.count()
    top_items = list(qs[:3])

    return {
        "max_monthly_eur": clean_monthly,
        "down_payment_eur": clean_dp,
        "months": clean_months,
        "region": clean_region,
        "sale_mode": clean_mode,
        "max_financed_principal_eur": max_principal_eur,
        "max_total_budget_eur": max_total_budget_eur,
        "max_vehicle_price_eur": max_vehicle_price_eur,
        "estimated_transfer_eur": estimated_transfer_eur,
        "reference_tin_pct": round(tin_pct, 2),
        "effective_tae_pct": effective_tae_pct,
        "matching_vehicles_count": matching_count,
        "top_listings_objs": top_items,
        "summary_es": (
            f"Con hasta {clean_monthly:,} €/mes durante {clean_months} meses y {clean_dp:,} € de entrada "
            f"en {clean_region}, puedes adquirir un vehículo de hasta {max_vehicle_price_eur:,} € "
            f"(dejando ya cubiertos {estimated_transfer_eur:,} € de cambio de nombre e impuestos)."
        ).replace(",", "."),
    }


def calculate_annual_ownership_cost(*, listing: VehicleListing, annual_km: int = 15000) -> dict[str, Any]:
    """
    Calcula 100 % en el servidor el coste orientativo anual y mensual de mantener el vehículo en España:
    energía/combustible, impuesto municipal IVTM (con bonificaciones DGT 0/ECO), mantenimiento y calendario ITV (RD 920/2017).
    """
    clean_km = max(2000, min(80000, int(annual_km)))
    km_hundreds = Decimal(str(clean_km)) / Decimal("100")
    norm_fuel = _norm_token(listing.fuel_type)
    is_moto = _norm_token(listing.category.slug) == "motos"
    cv = max(10, int(listing.power_cv))
    age = max(0, 2026 - int(listing.year))

    badge = compute_dgt_environmental_badge(
        category_slug=listing.category.slug,
        fuel_type=listing.fuel_type,
        year=listing.year,
    )

    # 1. Energía / Combustible anual
    if "electric" in norm_fuel:
        kwh_per_100 = Decimal("7.5") if is_moto else (Decimal("15.5") + (Decimal(str(cv)) * Decimal("0.012")))
        energy_annual_eur = _round_int(km_hundreds * kwh_per_100 * Decimal("0.21"))
        energy_label = "Recarga eléctrica estimada"
    elif "hibrid" in norm_fuel:
        liters_per_100 = Decimal("3.8") if is_moto else (Decimal("4.9") + (Decimal(str(cv)) * Decimal("0.008")))
        energy_annual_eur = _round_int(km_hundreds * liters_per_100 * Decimal("1.58"))
        energy_label = "Consumo mixto híbrido estimado"
    elif "diesel" in norm_fuel:
        liters_per_100 = Decimal("4.4") + (Decimal(str(cv)) * Decimal("0.009"))
        energy_annual_eur = _round_int(km_hundreds * liters_per_100 * Decimal("1.52"))
        energy_label = "Gasóleo anual estimado"
    else:
        liters_per_100 = Decimal("4.1") if is_moto else (Decimal("6.1") + (Decimal(str(cv)) * Decimal("0.012")))
        energy_annual_eur = _round_int(km_hundreds * liters_per_100 * Decimal("1.61"))
        energy_label = "Gasolina anual estimada"

    # 2. Impuesto municipal de circulación (IVTM orientativo con bonificaciones DGT habituales)
    if is_moto:
        base_ivtm = Decimal("32") if cv < 75 else Decimal("68")
    elif cv < 120:
        base_ivtm = Decimal("68")
    elif cv < 190:
        base_ivtm = Decimal("142")
    else:
        base_ivtm = Decimal("224")

    if badge["code"] == "0":
        ivtm_eur = _round_int(base_ivtm * Decimal("0.25"))
        ivtm_note = "Incluye bonificación municipal habitual del 75 % por Etiqueta CERO."
    elif badge["code"] == "ECO":
        ivtm_eur = _round_int(base_ivtm * Decimal("0.50"))
        ivtm_note = "Incluye bonificación municipal habitual del 50 % por Etiqueta ECO."
    else:
        ivtm_eur = _round_int(base_ivtm)
        ivtm_note = "Tramo municipal estándar según potencia fiscal aproximada."

    # 3. Revisión preventiva y desgaste de neumáticos
    maint_base = Decimal("210") if is_moto else Decimal("340")
    if "electric" in norm_fuel:
        maint_base *= Decimal("0.72")  # Menor desgaste mecánico (sin aceite de motor ni embrague)
    km_wear = (Decimal(str(clean_km)) / Decimal("10000")) * (Decimal("95") if is_moto else Decimal("145"))
    age_surcharge = Decimal(str(min(age, 12))) * Decimal("18")
    maintenance_eur = _round_int(maint_base + km_wear + age_surcharge)

    # 4. Calendario oficial ITV en España (RD 920/2017)
    tariff_itv = Decimal("28") if is_moto else (Decimal("42") if "diesel" not in norm_fuel else Decimal("52"))
    if age < 4:
        itv_annual_eur = 0
        itv_schedule_es = f"Exento de ITV hasta cumplir 4 años ({int(listing.year) + 4})."
    elif is_moto or age <= 10:
        itv_annual_eur = _round_int(tariff_itv / Decimal("2"))
        itv_schedule_es = "Inspección ITV cada 2 años (importe prorrateado anualmente)."
    else:
        itv_annual_eur = _round_int(tariff_itv)
        itv_schedule_es = "Inspección ITV anual obligatoria (más de 10 años)."

    total_annual_eur = energy_annual_eur + ivtm_eur + maintenance_eur + itv_annual_eur
    total_monthly_eur = _round_int(Decimal(str(total_annual_eur)) / Decimal("12"))

    return {
        "annual_km": clean_km,
        "environmental_badge": badge,
        "energy_annual_eur": energy_annual_eur,
        "municipal_tax_ivtm_eur": ivtm_eur,
        "maintenance_and_tires_eur": maintenance_eur,
        "itv_annual_eur": itv_annual_eur,
        "itv_schedule_es": itv_schedule_es,
        "total_annual_eur": total_annual_eur,
        "total_monthly_eur": total_monthly_eur,
        "breakdown": [
            {"concept": energy_label, "annual_eur": energy_annual_eur, "detail": f"Calculado para {clean_km:,} km al año.".replace(",", ".")},
            {"concept": "Impuesto municipal (IVTM)", "annual_eur": ivtm_eur, "detail": ivtm_note},
            {"concept": "Mantenimiento y neumáticos", "annual_eur": maintenance_eur, "detail": "Revisión periódica y desgaste proporcional al uso."},
            {"concept": "Inspección técnica (ITV)", "annual_eur": itv_annual_eur, "detail": itv_schedule_es},
        ],
    }


def calculate_trade_in_upgrade_quote(
    *,
    listing: VehicleListing,
    region: str,
    sale_mode: str,
    months: int,
    trade_category_slug: str,
    trade_brand_name: str,
    trade_brand_slug: str,
    trade_model_name: str,
    trade_year: int,
    trade_mileage_km: int,
    trade_power_cv: int,
    trade_fuel_type: str,
    trade_transmission: str,
) -> dict[str, Any]:
    """
    Calcula 100 % en el servidor la operación combinada de compra entregando el vehículo actual
    como parte de pago: valoración de entrega + impuestos del nuevo vehículo + cuota sobre la diferencia.
    """
    retail_val = estimate_seller_vehicle_valuation(
        category_slug=trade_category_slug,
        brand_name=trade_brand_name,
        brand_slug=trade_brand_slug,
        model_name=trade_model_name,
        year=trade_year,
        mileage_km=trade_mileage_km,
        power_cv=trade_power_cv,
        fuel_type=trade_fuel_type,
        transmission=trade_transmission,
    )
    # Margen profesional de reacondicionamiento y garantía en entrega inmediata (86 % del valor de venta particular)
    rec_allow = max(800, _round_int((Decimal(str(retail_val["ideal_recommended_eur"])) * Decimal("0.86")) / Decimal("100")) * 100)
    min_allow = max(600, _round_int((Decimal(str(rec_allow)) * Decimal("0.92")) / Decimal("100")) * 100)
    max_allow = max(rec_allow + 200, _round_int((Decimal(str(rec_allow)) * Decimal("1.08")) / Decimal("100")) * 100)

    base_quote = calculate_vehicle_quote(
        price_eur=listing.price_eur,
        region=region,
        sale_mode=sale_mode,
        down_payment_pct=0,
        months=months,
    )
    target_total = int(base_quote["transfer"]["total_acquisition_eur"])
    net_diff = max(0, target_total - rec_allow)

    regional_cfg = get_published_section("regional")
    max_months = int(regional_cfg.get("max_financing_months", 96))
    clean_months = max(12, min(max_months, int(months)))
    tin_pct = float(regional_cfg.get("reference_tin_pct", 6.45))
    opening_fee_pct = float(regional_cfg.get("opening_fee_pct", 1.5))

    opening_fee_eur = _round_int((Decimal(str(net_diff)) * Decimal(str(opening_fee_pct))) / Decimal("100"))
    monthly_rate = (tin_pct / 100.0) / 12.0
    if net_diff == 0:
        monthly_eur = 0
        tae_pct = 0.0
    elif monthly_rate <= 0:
        monthly_eur = _round_int(Decimal(str(net_diff)) / Decimal(str(clean_months)))
        tae_pct = 0.0
    else:
        factor = (monthly_rate * ((1.0 + monthly_rate) ** clean_months)) / (
            ((1.0 + monthly_rate) ** clean_months) - 1.0
        )
        monthly_eur = _round_int(Decimal(str(net_diff * factor)))
        net_eff = max(1.0, float(net_diff - opening_fee_eur))
        tae_pct = _solve_exact_annual_tae(net_eff, float(monthly_eur), clean_months)

    return {
        "target_vehicle_title": listing.title,
        "target_total_acquisition_eur": target_total,
        "trade_in": {
            "suggested_description": retail_val["suggested_title"],
            "environmental_badge": retail_val["environmental_badge"],
            "min_allowance_eur": min_allow,
            "recommended_allowance_eur": rec_allow,
            "max_allowance_eur": max_allow,
        },
        "net_difference_eur": net_diff,
        "financing_on_balance": {
            "months": clean_months,
            "monthly_installment_eur": monthly_eur,
            "opening_fee_eur": opening_fee_eur,
            "tin_pct": round(tin_pct, 2),
            "tae_pct": tae_pct,
        },
        "summary_es": (
            f"Entregando tu {retail_val['suggested_title']} (valorado en {rec_allow:,} €), "
            f"el importe pendiente llave en mano se reduce a {net_diff:,} € "
            f"({monthly_eur:,} €/mes en {clean_months} cuotas)."
        ).replace(",", "."),
    }


def compute_market_price_indicator(
    *,
    category_slug: str,
    power_cv: int,
    year: int,
    mileage_km: int,
    fuel_type: str,
    transmission: str,
    price_eur: int,
) -> dict[str, Any]:
    """
    Termómetro comercial 100 % Backend y O(1) sin consultas adicionales:
    Clasifica cada vehículo frente a su curva de referencia en España en lenguaje llano.
    """
    age = max(0, 2026 - int(year or 2022))
    clean_cv = max(15, int(power_cv or 110))
    clean_km = max(0, int(mileage_km or 0))
    norm_cat = _norm_token(category_slug)
    norm_fuel = _norm_token(fuel_type)
    norm_trans = _norm_token(transmission)

    unit_per_cv = Decimal("145") if norm_cat == "motos" else Decimal("235")
    if "electric" in norm_fuel or "hibrid" in norm_fuel:
        unit_per_cv *= Decimal("1.08")
    if "automat" in norm_trans and norm_cat != "motos":
        unit_per_cv *= Decimal("1.05")

    age_factor = max(Decimal("0.22"), Decimal("1.00") - (Decimal(str(age)) * Decimal("0.075")))
    km_factor = max(Decimal("0.35"), Decimal("1.00") - ((Decimal(str(clean_km)) / Decimal("15000")) * Decimal("0.035")))
    ref_dec = Decimal(str(clean_cv)) * unit_per_cv * age_factor * km_factor
    reference_eur = max(1200, _round_int(ref_dec / Decimal("100")) * 100)

    dev_dec = ((Decimal(str(max(1, int(price_eur)))) - Decimal(str(reference_eur))) / Decimal(str(reference_eur))) * Decimal("100")
    deviation_pct = float(dev_dec.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))

    if deviation_pct <= -10.0:
        abs_pct = str(abs(round(deviation_pct, 1))).replace(".", ",")
        return {
            "tier": "great_deal",
            "label": "Precio excelente",
            "reference_eur": reference_eur,
            "deviation_pct": deviation_pct,
            "explanation_es": f"Situado un {abs_pct} % por debajo de la referencia orientativa para su potencia, año y kilometraje.",
        }
    if deviation_pct <= -2.5:
        abs_pct = str(abs(round(deviation_pct, 1))).replace(".", ",")
        return {
            "tier": "good_price",
            "label": "Buen precio",
            "reference_eur": reference_eur,
            "deviation_pct": deviation_pct,
            "explanation_es": f"Importe competitivo (un {abs_pct} % inferior a la media estimada de su segmento).",
        }
    if deviation_pct <= 12.0:
        return {
            "tier": "fair_price",
            "label": "Precio en mercado",
            "reference_eur": reference_eur,
            "deviation_pct": deviation_pct,
            "explanation_es": "Alineado con las referencias habituales para su año, potencia y kilometraje.",
        }
    return {
        "tier": "premium_spec",
        "label": "Unidad exclusiva",
        "reference_eur": reference_eur,
        "deviation_pct": deviation_pct,
        "explanation_es": "Unidad especial, baja producción o equipamiento superior a la serie estándar.",
    }


def recommend_similar_listings(*, listing: VehicleListing, limit: int = 3) -> list[ tuple[VehicleListing, str] ]:
    """Selecciona y puntúa en servidor hasta `limit` alternativas publicadas afines sin exponer borradores."""
    target_badge = compute_dgt_environmental_badge(
        category_slug=listing.category.slug,
        fuel_type=listing.fuel_type,
        year=listing.year,
    )["code"]
    candidates = list(
        VehicleListing.objects.filter(status="published", category__is_active=True)
        .exclude(pk=listing.pk)
        .select_related("category", "brand")
        .defer("description", "moderation_notes")
        .prefetch_related("images")[:30]
    )
    scored: list[tuple[int, int, VehicleListing, str]] = []
    base_price = max(1, int(listing.price_eur))

    for cand in candidates:
        score = 0
        reasons: list[str] = []
        if cand.category_id == listing.category_id:
            score += 45
            reasons.append("misma categoría")
        if cand.brand_id == listing.brand_id:
            score += 18
            reasons.append(f"misma marca ({cand.brand.name})")

        price_diff_ratio = abs(int(cand.price_eur) - base_price) / base_price
        if price_diff_ratio <= 0.30:
            score += 25
            reasons.append("presupuesto muy similar")
        elif price_diff_ratio <= 0.55:
            score += 12
            reasons.append("rango de precio cercano")

        cand_badge = compute_dgt_environmental_badge(
            category_slug=cand.category.slug,
            fuel_type=cand.fuel_type,
            year=cand.year,
        )["code"]
        if cand_badge == target_badge and cand_badge != "SIN_DISTINTIVO":
            score += 15
            reasons.append(f"etiqueta DGT {cand_badge}")

        reason_text = (
            "Alternativa seleccionada por " + ", ".join(reasons[:3]) + "."
            if reasons
            else "Alternativa verificada disponible actualmente en catálogo."
        )
        scored.append((score, -abs(int(cand.price_eur) - base_price), cand, reason_text))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [(item[2], item[3]) for item in scored[: max(1, limit)]]


def recommend_vehicles_for_buyer(
    *,
    usage_profile: str = "ciudad_diario",
    payment_mode: str = "monthly",
    max_monthly_eur: int = 400,
    down_payment_eur: int = 5000,
    months: int = 60,
    region: str = "Madrid",
    max_price_eur: int = 45000,
    needs_zbe_access: bool = False,
    limit: int = 6,
) -> dict[str, Any]:
    """
    Asesor comercial 100 % en servidor para compradores sin conocimientos técnicos:
    convierte preferencias cotidianas de uso, forma de pago y acceso ZBE en un ranking
    puntuado (0-100 %) con razones explicadas en español claro.
    """
    profile = str(usage_profile or "ciudad_diario").strip().lower()
    if profile not in ("ciudad_diario", "viajes_familia", "deportivo_pasion", "movilidad_agil_moto"):
        profile = "ciudad_diario"

    mode = "cash" if str(payment_mode or "").strip().lower() == "cash" else "monthly"
    if mode == "monthly":
        aff = calculate_affordability_budget(
            max_monthly_eur=max(80, min(15000, int(max_monthly_eur or 400))),
            down_payment_eur=max(0, min(500000, int(down_payment_eur or 0))),
            months=max(12, min(120, int(months or 60))),
            region=region or "Madrid",
            sale_mode="professional",
        )
        effective_ceiling_eur = int(aff["max_vehicle_price_eur"])
    else:
        effective_ceiling_eur = max(3000, min(1_500_000, int(max_price_eur or 45000)))

    candidates = list(
        VehicleListing.objects.filter(status="published", category__is_active=True)
        .select_related("category", "brand")
        .defer("description", "moderation_notes")
        .prefetch_related("images")[:60]
    )

    ranked: list[tuple[int, int, VehicleListing, list[str]]] = []
    for cand in candidates:
        score = 35
        reasons: list[str] = []
        cat_slug = cand.category.slug
        price = int(cand.price_eur)
        badge = compute_dgt_environmental_badge(
            category_slug=cat_slug,
            fuel_type=cand.fuel_type,
            year=cand.year,
        )
        indicator = compute_market_price_indicator(
            category_slug=cat_slug,
            year=cand.year,
            mileage_km=cand.mileage_km,
            power_cv=cand.power_cv,
            fuel_type=cand.fuel_type,
            transmission=cand.transmission,
            price_eur=price,
        )

        # 1. Encaje presupuestario
        if price <= effective_ceiling_eur:
            score += 28
            monthly_est = compute_quick_monthly_from_eur(price)
            if mode == "monthly":
                reasons.append(f"Cuota orientativa desde {monthly_est} €/mes dentro de tu presupuesto cómodo.")
            else:
                reasons.append(f"Precio de {price:,} € dentro de tu tope fijado.".replace(",", "."))
        elif price <= int(effective_ceiling_eur * 1.15):
            score += 10
            reasons.append("Muy cerca de tu presupuesto objetivo.")
        else:
            score -= 35

        # 2. Encaje según estilo de uso cotidiano
        if profile == "movilidad_agil_moto":
            if cat_slug == "motos":
                score += 26
                reasons.append("Agilidad en dos ruedas ideal para evitar atascos y aparcar fácil.")
            else:
                score -= 22
        else:
            if cat_slug == "coches":
                score += 12
            else:
                score -= 15

            if profile == "ciudad_diario":
                if badge["code"] in ("0", "ECO"):
                    score += 18
                    reasons.append(f"{badge['label']} ideal para uso diario urbano y estacionamiento bonificado.")
                if _norm_token(cand.transmission) == "automatico":
                    score += 8
                    reasons.append("Cambio automático cómodo para tráfico urbano.")
            elif profile == "viajes_familia":
                if cand.power_cv >= 150:
                    score += 14
                    reasons.append(f"Reserva solvente de potencia ({cand.power_cv} CV) para viajar con holgura.")
                if _norm_token(cand.fuel_type) in ("hibrido", "diesel", "gasolina"):
                    score += 10
                    reasons.append("Gran autonomía para trayectos largos por carretera.")
            elif profile == "deportivo_pasion":
                if cand.power_cv >= 300:
                    score += 24
                    reasons.append(f"Altas prestaciones verificadas ({cand.power_cv} CV).")
                elif cand.power_cv >= 200:
                    score += 12

        # 3. Necesidad de acceso a Zonas de Bajas Emisiones (ZBE)
        if needs_zbe_access:
            if badge["code"] in ("0", "ECO"):
                score += 16
                if not any("Zonas de Bajas Emisiones" in r or "Etiqueta" in r for r in reasons):
                    reasons.append(f"{badge['label']}: acceso sin restricciones a Zonas de Bajas Emisiones.")
            elif badge["code"] == "C":
                score += 6
                reasons.append("Etiqueta C con circulación permitida en Zonas de Bajas Emisiones.")
            else:
                score -= 30

        # 4. Bonificación por buen precio de mercado y bajo kilometraje
        if indicator["tier"] in ("great_deal", "good_price"):
            score += 7
            reasons.append(f"Calificado como «{indicator['label']}» frente a su segmento.")
        if cand.mileage_km <= 25000:
            score += 5

        clamped_score = max(15, min(99, score))
        if not reasons:
            reasons.append("Unidad verificada disponible inmediatamente en catálogo.")
        ranked.append((clamped_score, -price, cand, reasons[:3]))

    ranked.sort(key=lambda item: (item[0], item[1]), reverse=True)
    selected = [item for item in ranked if item[0] >= 40][: max(1, min(12, int(limit or 6)))]
    if not selected and ranked:
        selected = ranked[: max(1, min(4, int(limit or 6)))]

    profile_labels = {
        "ciudad_diario": "moverte a diario por ciudad",
        "viajes_familia": "viajar cómodo por carretera",
        "deportivo_pasion": "disfrutar de altas prestaciones",
        "movilidad_agil_moto": "moverte con agilidad en moto",
    }
    summary_es = (
        f"Hemos analizado el inventario publicado para {profile_labels[profile]} con un presupuesto real de hasta "
        f"{effective_ceiling_eur:,} €"
        + (" priorizando acceso libre a Zonas de Bajas Emisiones." if needs_zbe_access else ".")
    ).replace(",", ".")

    return {
        "usage_profile": profile,
        "payment_mode": mode,
        "effective_max_vehicle_price_eur": effective_ceiling_eur,
        "needs_zbe_access": bool(needs_zbe_access),
        "advisor_summary_es": summary_es,
        "matched_items": [
            {
                "listing": item[2],
                "match_score_pct": item[0],
                "match_reasons_es": item[3],
            }
            for item in selected
        ],
    }


def build_vehicle_inspection_guide(listing: Any) -> dict[str, Any]:
    """
    Genera 100 % en servidor una guía en lenguaje llano de puntos clave a revisar antes de comprar
    y preguntas sugeridas en 1 clic adaptadas a la motorización, categoría, edad y kilometraje del vehículo.
    """
    fuel_norm = str(getattr(listing, "fuel_type", "") or "").lower()
    cat_slug = str(getattr(getattr(listing, "category", None), "slug", "") or "").lower()
    trans_norm = str(getattr(listing, "transmission", "") or "").lower()
    km = int(getattr(listing, "mileage_km", 0) or 0)
    year = int(getattr(listing, "year", 2024) or 2024)
    current_year = timezone.now().year
    age_years = max(0, current_year - year)

    points: list[dict[str, str]] = [
        {
            "area": "Documentación e historial",
            "what_to_look_for_es": "Comprobar que el número de bastidor coincide con el permiso de circulación y solicitar informe actualizado de la DGT libre de cargas.",
            "why_it_matters_es": "Evita sorpresas con reservas de dominio, embargos o lecturas de kilómetros incoherentes.",
        }
    ]
    questions: list[str] = [
        "¿Dispone del historial de revisiones sellado o facturas de mantenimiento al día?",
    ]

    if "electric" in fuel_norm or "eléctric" in fuel_norm:
        summary = "Vehículo 100 % eléctrico: el elemento más importante es la salud real de la batería de tracción y los cables de recarga."
        points.append(
            {
                "area": "Salud de la batería y recarga",
                "what_to_look_for_es": "Solicitar informe reciente del estado de salud de la batería (SoH) y verificar que incluye cable doméstico y cable Tipo 2.",
                "why_it_matters_es": "Determina la autonomía real diaria y ahorra el coste de adquirir cables adicionales.",
            }
        )
        questions.append("¿Cuenta con informe reciente de salud de la batería (SoH) y se entregan ambos cables de carga?")
    elif "enchufable" in fuel_norm or "hibrid" in fuel_norm or "híbrid" in fuel_norm:
        summary = "Vehículo híbrido: conviene comprobar tanto el sistema eléctrico de apoyo como el mantenimiento periódico del motor térmico."
        points.append(
            {
                "area": "Sistema híbrido y batería auxiliar",
                "what_to_look_for_es": "Verificar transición suave entre modo eléctrico y motor térmico sin tirones ni avisos en el cuadro.",
                "why_it_matters_es": "Asegura el ahorro real de consumo en ciudad y la garantía del sistema híbrido.",
            }
        )
        questions.append("¿Se ha realizado el chequeo anual del sistema híbrido y la batería en servicio especializado?")
    elif "diesel" in fuel_norm or "diésel" in fuel_norm:
        summary = "Motor diésel ideal para largos recorridos: conviene verificar sistemas anticontaminación y arranque en frío."
        points.append(
            {
                "area": "Filtro de partículas y AdBlue",
                "what_to_look_for_es": "Arrancar en frío comprobando ausencia de humos anómalos o testigos del sistema de emisiones.",
                "why_it_matters_es": "Un uso exclusivamente urbano puede saturar el filtro de partículas si no se ha mantenido bien.",
            }
        )
        questions.append("¿Qué tipo de trayectos ha hecho habitualmente (carretera o ciudad) y cómo está el sistema AdBlue/filtro de partículas?")
    else:
        summary = "Motor de gasolina: revisión sencilla centrada en regularidad de cambios de aceite, bujías y suavidad de marcha."
        points.append(
            {
                "area": "Arranque en frío y refrigeración",
                "what_to_look_for_es": "Escuchar el ralentí en frío durante el primer minuto y revisar que el nivel de refrigerante esté limpio.",
                "why_it_matters_es": "Confirma un trato cuidadoso y ausencia de fugas térmicas.",
            }
        )

    if cat_slug == "motos":
        points.append(
            {
                "area": "Kit de arrastre, horquilla y neumáticos",
                "what_to_look_for_es": "Revisar tensión y desgaste de cadena/corona, ausencia de aceite en barras de horquilla y fecha de fabricación de neumáticos.",
                "why_it_matters_es": "En motocicleta el estado de suspensión y neumáticos es clave para tu seguridad inmediata.",
            }
        )
        questions.append("¿Cuándo se cambiaron por última vez neumáticos y kit de transmisión, y ha tenido alguna caída en parado?")
    else:
        if "auto" in trans_norm:
            points.append(
                {
                    "area": "Caja de cambios automática",
                    "what_to_look_for_es": "Comprobar que los cambios en maniobra (D a R) y en marcha entran con total suavidad sin tirones.",
                    "why_it_matters_es": "En cajas automáticas el cambio de aceite ATF según kilometraje prolonga muchos años su vida útil.",
                }
            )
            if km >= 60000:
                questions.append("¿Se ha realizado ya el mantenimiento de aceite de la caja de cambios automática?")
        else:
            points.append(
                {
                    "area": "Embrague y selector manual",
                    "what_to_look_for_es": "Comprobar que el pedal de embrague tiene tacto progresivo y no patina al acelerar en marchas largas.",
                    "why_it_matters_es": "Permite anticipar el desgaste natural por uso urbano.",
                }
            )

    if km >= 80000 and "electric" not in fuel_norm and "eléctric" not in fuel_norm:
        points.append(
            {
                "area": "Distribución y elementos de desgaste",
                "what_to_look_for_es": "Confirmar si lleva cadena o correa de distribución y, en su caso, factura de sustitución.",
                "why_it_matters_es": "A partir de este kilometraje es el mantenimiento preventivo más relevante en motores térmicos.",
            }
        )
        questions.append("Por kilometraje, ¿lleva cadena o ya tiene hecha la sustitución del kit de distribución?")
    else:
        points.append(
            {
                "area": "Neumáticos, frenos y carrocería",
                "what_to_look_for_es": "Revisar dibujo uniforme en las ruedas (descarta desalineado) y ajuste simétrico de puertas y paragolpes.",
                "why_it_matters_es": "Un desgaste regular indica buena geometría de dirección y ausencia de golpes estructurales.",
            }
        )

    if age_years >= 4:
        questions.append("¿Hasta qué fecha tiene la ITV en vigor y pasó la última inspección sin defectos?")
    else:
        questions.append("¿Dispone todavía de garantía oficial del fabricante o garantía profesional ampliable?")

    questions.append("¿Podríamos agendar una prueba o revisión previa en taller antes de cerrar la operación?")

    return {
        "vehicle_slug": listing.slug,
        "vehicle_title": listing.title,
        "powertrain_summary_es": summary,
        "inspection_points": points,
        "suggested_questions_es": questions[:4],
    }


def compute_available_appointment_slots(listing: Any, *, count: int = 6) -> list[dict[str, str]]:
    """
    Calcula 100 % en servidor los próximos huecos libres (mañana 11:00 y tarde 17:30 en Europe/Madrid),
    excluyendo domingos y cualquier tramo con cita pendiente/confirmada en ±60 minutos.
    """
    from apps.catalog.models import ViewingAppointment

    tz = ZoneInfo("Europe/Madrid")
    now_local = timezone.now().astimezone(tz)
    existing = list(
        ViewingAppointment.objects.filter(
            listing=listing,
            status__in=["pending", "confirmed"],
            scheduled_for__gte=timezone.now() - timedelta(hours=2),
        ).values_list("scheduled_for", flat=True)
    )

    weekday_names = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
    candidate_hours = [(11, 0), (17, 30)]
    slots: list[dict[str, str]] = []
    day_offset = 1
    target_count = max(2, min(10, int(count or 6)))

    while len(slots) < target_count and day_offset <= 21:
        day_date = (now_local + timedelta(days=day_offset)).date()
        if day_date.weekday() != 6:  # Excluir domingos
            for hh, mm in candidate_hours:
                slot_dt = datetime(
                    day_date.year,
                    day_date.month,
                    day_date.day,
                    hh,
                    mm,
                    tzinfo=tz,
                )
                if slot_dt <= now_local + timedelta(hours=2):
                    continue
                conflict = any(abs((slot_dt - booked).total_seconds()) < 3600 for booked in existing)
                if not conflict:
                    slots.append(
                        {
                            "datetime_local": slot_dt.strftime("%Y-%m-%dT%H:%M"),
                            "label_es": f"{weekday_names[day_date.weekday()]} {day_date:%d/%m} · {hh:02d}:{mm:02d}",
                        }
                    )
                    if len(slots) >= target_count:
                        break
        day_offset += 1

    return slots


def compute_financing_term_scenarios(*, price_eur: int, down_payment_pct: int = 20) -> dict[str, Any]:
    """
    Calcula 100 % en servidor tres escenarios comparables de plazo (36, 60 y 84 meses)
    con cuota exacta Decimal, coste total del crédito y TAE real mediante solver Newton-Raphson.
    """
    clean_dp = max(0, min(80, int(down_payment_pct or 20)))
    plan_specs = [
        (36, "Menos intereses totales", "Ideal si quieres terminar de pagarlo pronto ahorrando intereses."),
        (60, "Equilibrio recomendado", "La opción más elegida entre cuota cómoda y coste total."),
        (84, "Cuota mensual más baja", "Pensado para reducir al máximo el pago de cada mes."),
    ]
    scenarios: list[dict[str, Any]] = []
    for term_months, badge_es, tip_es in plan_specs:
        q = calculate_vehicle_quote(
            price_eur=price_eur,
            down_payment_pct=clean_dp,
            months=term_months,
        )["financing"]
        total_credit_cost = int(q["total_interest_eur"]) + int(q["opening_fee_eur"])
        scenarios.append(
            {
                "months": term_months,
                "badge_es": badge_es,
                "tip_es": tip_es,
                "down_payment_eur": int(q["down_payment_eur"]),
                "principal_eur": int(q["principal_eur"]),
                "monthly_installment_eur": int(q["monthly_installment_eur"]),
                "tae_pct": float(q["tae_pct"]),
                "tin_pct": float(q["tin_pct"]),
                "total_cost_of_credit_eur": total_credit_cost,
                "total_owed_eur": int(q["total_owed_eur"]),
            }
        )
    return {
        "price_eur": int(price_eur),
        "down_payment_pct": clean_dp,
        "scenarios": scenarios,
    }


def _strip_accents(value: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFD", value.lower()) if unicodedata.category(c) != "Mn"
    )


def parse_and_execute_smart_search(query_es: str, *, limit: int = 12) -> dict[str, Any]:
    """
    Traduce 100 % en servidor una petición en lenguaje cotidiano español en filtros SQL verificados
    para usuarios sin conocimientos técnicos ni manejo de menús complejos.
    """
    import re

    from apps.catalog.models import Brand

    raw_text = str(query_es or "").strip()[:300]
    norm = _strip_accents(raw_text)

    understood: dict[str, Any] = {}
    chips: list[str] = []

    # 1. Categoría
    if any(w in norm for w in ("moto", "motocicleta", "scooter", "naked", "trail")):
        understood["category"] = "motos"
        chips.append("Motocicletas")
    elif any(w in norm for w in ("suv", "todocamino", "4x4", "todoterreno")):
        understood["category"] = "suv-4x4"
        chips.append("SUV y 4x4")
    elif any(w in norm for w in ("furgoneta", "comercial", "industrial")):
        understood["category"] = "industriales"
        chips.append("Comerciales")
    elif any(w in norm for w in ("coche", "berlina", "compacto", "coupe", "deportivo", "familiar")):
        understood["category"] = "coches"
        chips.append("Coches")

    # 2. Marca reconocida en BD
    for b in Brand.objects.filter(is_active=True):
        b_norm = _strip_accents(b.name)
        if re.search(rf"\b{re.escape(b_norm)}\b", norm):
            understood["brand"] = b.slug
            chips.append(f"Marca: {b.name}")
            break

    # 3. Transmisión
    if "automatic" in norm:
        understood["transmission"] = "automatico"
        chips.append("Cambio automático")
    elif "manual" in norm:
        understood["transmission"] = "manual"
        chips.append("Cambio manual")

    # 4. Motorización / Distintivo DGT
    has_ev = any(w in norm for w in ("electric", "cero emisiones", "etiqueta 0", "etiqueta cero"))
    has_hyb = any(w in norm for w in ("hibrid", "etiqueta eco", "eco"))
    if has_ev and has_hyb:
        understood["eco_or_zero"] = True
        chips.append("Eléctrico o Híbrido (CERO/ECO)")
    elif has_ev:
        understood["environmental_badge"] = "0"
        chips.append("Etiqueta DGT CERO")
    elif has_hyb:
        understood["environmental_badge"] = "ECO"
        chips.append("Etiqueta DGT ECO")
    elif "diesel" in norm:
        understood["fuel_type"] = "diesel"
        chips.append("Diésel")
    elif "gasolina" in norm:
        understood["fuel_type"] = "gasolina"
        chips.append("Gasolina")

    # 5. Provincia española frecuente
    provinces = [
        ("madrid", "Madrid"),
        ("barcelona", "Barcelona"),
        ("valencia", "Valencia"),
        ("sevilla", "Sevilla"),
        ("malaga", "Málaga"),
        ("albacete", "Albacete"),
        ("caceres", "Cáceres"),
        ("badajoz", "Badajoz"),
        ("zaragoza", "Zaragoza"),
        ("bilbao", "Bizkaia"),
        ("vizcaya", "Bizkaia"),
        ("alicante", "Alicante"),
        ("murcia", "Murcia"),
    ]
    for p_norm, p_canon in provinces:
        if re.search(rf"\b{p_norm}\b", norm):
            understood["province"] = p_canon
            chips.append(f"Ubicación: {p_canon}")
            break

    # 6. Presupuesto mensual o precio de contado
    monthly_match = re.search(r"(\d[\d\.]*)\s*(?:€|eur|euros)?\s*(?:al\s+mes|/\s*mes|mensuales)", norm)
    if monthly_match:
        m_val = int(monthly_match.group(1).replace(".", ""))
        if 80 <= m_val <= 5000:
            understood["max_monthly_eur"] = m_val
            chips.append(f"Hasta {m_val:,} €/mes".replace(",", "."))
    else:
        price_match = re.search(
            r"(?:menos\s+de|hasta|maximo|por\s+debajo\s+de)\s+(\d[\d\.]*)\s*(?:mil\b|k\b|€|eur|euros)?",
            norm,
        )
        if price_match:
            raw_num = price_match.group(1).replace(".", "")
            p_val = int(raw_num)
            if p_val < 500 and ("mil" in price_match.group(0) or "k" in price_match.group(0)):
                p_val *= 1000
            if 1500 <= p_val <= 1_000_000:
                understood["max_price"] = p_val
                chips.append(f"Hasta {p_val:,} €".replace(",", "."))

    # Ejecución SQL verificada
    qs = VehicleListing.objects.filter(status="published").select_related("category", "brand", "owner").prefetch_related("images")
    if "category" in understood:
        qs = qs.filter(category__slug=understood["category"])
    if "brand" in understood:
        qs = qs.filter(brand__slug=understood["brand"])
    if "transmission" in understood:
        qs = qs.filter(transmission__icontains="auto" if understood["transmission"] == "automatico" else "manual")
    if understood.get("eco_or_zero"):
        q0 = build_dgt_badge_q("0")
        qeco = build_dgt_badge_q("ECO")
        if q0 is not None and qeco is not None:
            qs = qs.filter(q0 | qeco)
    elif "environmental_badge" in understood:
        qdgt = build_dgt_badge_q(understood["environmental_badge"])
        if qdgt is not None:
            qs = qs.filter(qdgt)
    elif "fuel_type" in understood:
        qs = qs.filter(fuel_type__icontains=understood["fuel_type"])
    if "province" in understood:
        qs = qs.filter(Q(province__iexact=understood["province"]) | Q(city__iexact=understood["province"]))
    if "max_price" in understood:
        qs = qs.filter(price_eur__lte=understood["max_price"])
    if "max_monthly_eur" in understood:
        max_p = compute_max_price_for_quick_monthly_eur(understood["max_monthly_eur"])
        qs = qs.filter(price_eur__lte=max_p)

    if not chips and raw_text:
        qs = qs.filter(
            Q(title__icontains=raw_text)
            | Q(brand__name__icontains=raw_text)
            | Q(model_name__icontains=raw_text)
        )
        chips.append(f"Texto: {raw_text}")

    items = list(qs.order_by("-is_featured", "price_eur")[: max(1, min(24, int(limit or 12)))])

    # Convertir filtros aplicables a URL de catálogo
    url_filters: dict[str, Any] = {
        k: v for k, v in understood.items() if k != "eco_or_zero"
    }
    if understood.get("eco_or_zero") and "environmental_badge" not in url_filters:
        url_filters["environmental_badge"] = "0"

    interpretation = (
        f"Hemos traducido tu búsqueda en {len(chips)} criterios claros ({', '.join(chips)}) "
        f"y encontrado {len(items)} {'vehículo disponible' if len(items) == 1 else 'vehículos disponibles'}."
        if chips
        else "Mostrando los vehículos destacados disponibles en catálogo."
    )
    return {
        "query_es": raw_text,
        "understood_filters": understood,
        "catalog_params": url_filters,
        "detected_chips": chips,
        "interpretation_es": interpretation,
        "matched_listings": items,
    }


def compute_seller_listing_quality_score(listing: Any) -> dict[str, Any]:
    """
    Evalúa 100 % en servidor la presentación comercial de un anuncio propio del vendedor
    con lenguaje claro y consejos accionables para acelerar la venta.
    """
    score = 0
    strengths: list[str] = []
    improvements: list[str] = []

    images_count = listing.images.count() if hasattr(listing, "images") else 0
    if images_count >= 3 or (images_count >= 1 and getattr(listing, "primary_image_url", "")):
        score += 30
        strengths.append("Dispone de material fotográfico principal listo para escaparate.")
    elif images_count >= 1:
        score += 20
        strengths.append("Ya cuenta con fotografía inicial cargada.")
        improvements.append("Añade al menos 3 fotografías variadas (exterior, interior y cuadro) para atraer más visitas.")
    else:
        improvements.append("Sube fotografías reales y luminosas del vehículo: los anuncios con fotos reciben muchas más consultas.")

    desc_len = len(str(getattr(listing, "description", "") or "").strip())
    if desc_len >= 140:
        score += 25
        strengths.append("Descripción amplia y detallada que transmite confianza al comprador.")
    elif desc_len >= 50:
        score += 15
        improvements.append("Amplía un poco la descripción indicando historial de mantenimiento, número de llaves y estado de neumáticos.")
    else:
        improvements.append("Escribe una descripción más completa (al menos 3 o 4 frases claras sobre su estado y revisiones).")

    if getattr(listing, "color", "") and getattr(listing, "city", "") and getattr(listing, "province", ""):
        score += 15
        strengths.append("Ubicación exacta y color exterior bien informados.")
    else:
        score += 5
        improvements.append("Completa el color exterior y la localidad exacta para facilitar búsquedas cercanas.")

    tags = getattr(listing, "commercial_tags", None) or []
    if len(tags) >= 1:
        score += 15
        strengths.append("Etiquetas comerciales destacadas activas en el catálogo.")
    else:
        improvements.append("Añade alguna etiqueta comercial real (por ejemplo, «Único propietario» o «Libro de mantenimiento»).")

    ind = compute_market_price_indicator(
        category_slug=listing.category.slug,
        year=listing.year,
        mileage_km=listing.mileage_km,
        power_cv=listing.power_cv,
        fuel_type=listing.fuel_type,
        transmission=listing.transmission,
        price_eur=listing.price_eur,
    )
    if ind["tier"] in ("great_deal", "good_price", "fair_price"):
        score += 15
        strengths.append(f"Posicionamiento competitivo en el mercado ({ind['label']}).")
    else:
        score += 5
        improvements.append("Revisa si puedes ajustar ligeramente el precio o destacar equipamiento extra para ganar atractivo frente a modelos similares.")

    score = max(0, min(100, score))
    if score >= 85:
        grade = "Anuncio excelente — listo para destacar"
    elif score >= 65:
        grade = "Buen anuncio — pequeños retoques lo harán brillar"
    else:
        grade = "Anuncio con margen de mejora comercial"

    from django.db.models import Q
    from apps.catalog.models import SellerContactRequest
    from apps.notifications.models import SavedSearchAlert

    cat_slug = getattr(listing.category, "slug", "")
    brand_slug = getattr(listing.brand, "slug", "")
    brand_name = getattr(listing.brand, "name", "")
    matching_saved_alerts_count = (
        SavedSearchAlert.objects.filter(is_active=True)
        .exclude(user_id=getattr(listing, "owner_id", None))
        .filter(Q(category_slug="") | Q(category_slug=cat_slug))
        .filter(Q(brand_slug="") | Q(brand_slug=brand_slug))
        .filter(Q(fuel_type="") | Q(fuel_type__iexact=listing.fuel_type))
        .filter(Q(transmission="") | Q(transmission__iexact=listing.transmission))
        .filter(Q(province="") | Q(province__iexact=listing.province))
        .filter(Q(min_price__isnull=True) | Q(min_price__lte=listing.price_eur))
        .filter(Q(max_price__isnull=True) | Q(max_price__gte=listing.price_eur))
        .filter(Q(min_year__isnull=True) | Q(min_year__lte=listing.year))
        .filter(Q(max_mileage__isnull=True) | Q(max_mileage__gte=listing.mileage_km))
        .count()
    )
    inquiries_count = (
        SellerContactRequest.objects.filter(listing_id=listing.pk).count()
        if getattr(listing, "pk", None)
        else 0
    )
    val_est = estimate_seller_vehicle_valuation(
        category_slug=cat_slug,
        brand_name=brand_name,
        brand_slug=brand_slug,
        model_name=listing.model_name,
        year=listing.year,
        mileage_km=listing.mileage_km,
        power_cv=listing.power_cv,
        fuel_type=listing.fuel_type,
        transmission=listing.transmission,
    )
    ideal_market_price_eur = int(val_est["ideal_recommended_eur"])

    if score >= 80 and ind["tier"] in ("great_deal", "good_price"):
        sale_window = "Rotación ágil estimada (15–30 días)"
    elif score >= 65 and ind["tier"] in ("great_deal", "good_price", "fair_price"):
        sale_window = "Rotación equilibrada estimada (30–55 días)"
    else:
        sale_window = "Venta selecta (conviene reforzar fotos o precio)"

    return {
        "listing_public_id": str(listing.public_id),
        "listing_title": listing.title,
        "score_pct": score,
        "grade_label_es": grade,
        "completed_strengths_es": strengths,
        "next_improvements_es": improvements,
        "matching_saved_alerts_count": matching_saved_alerts_count,
        "inquiries_count": inquiries_count,
        "ideal_market_price_eur": ideal_market_price_eur,
        "estimated_sale_window_label_es": sale_window,
    }


def build_buyer_plain_summary_sheet(listing: Any) -> dict[str, Any]:
    """
    Genera 100 % en servidor una ficha resumen en español llano lista para copiar o descargar (.txt)
    y comentarla en casa o con un mecánico de confianza.
    """
    badge = compute_dgt_environmental_badge(
        fuel_type=listing.fuel_type,
        year=listing.year,
        category_slug=listing.category.slug,
    )
    monthly_from = compute_quick_monthly_from_eur(listing.price_eur)
    quote = calculate_vehicle_quote(
        price_eur=listing.price_eur,
        region=listing.province or "Madrid",
        sale_mode="professional" if listing.owner.seller_type == "professional" else "private",
        down_payment_pct=20,
        months=60,
    )
    tco = calculate_annual_ownership_cost(listing=listing, annual_km=15000)
    guide = build_vehicle_inspection_guide(listing)

    price_fmt = f"{listing.price_eur:,} €".replace(",", ".")
    total_key_fmt = f"{quote['transfer']['total_acquisition_eur']:,} €".replace(",", ".")
    monthly_fmt = f"{monthly_from:,} €/mes".replace(",", ".")
    tco_fmt = f"{tco['total_annual_eur']:,} €/año".replace(",", ".")

    top_points_lines = "\n".join(
        f"  - {pt['area']}: {pt['what_to_look_for_es']}" for pt in guide["inspection_points"][:3]
    )

    plain_text = (
        f"RESUMEN CLARO DE VEHÍCULO — VÉRTICE Motors\n"
        f"==================================================\n"
        f"Vehículo: {listing.title} ({listing.year})\n"
        f"Ubicación: {listing.city} ({listing.province})\n"
        f"Kilometraje y potencia: {listing.mileage_km:,} km · {listing.power_cv} CV\n"
        f"Distintivo ambiental: {badge['label']} ({badge['zbe_summary']})\n\n"
        f"RESUMEN ECONÓMICO ORIENTATIVO (CALCULADO EN SERVIDOR)\n"
        f"  - Precio al contado: {price_fmt}\n"
        f"  - Total llave en mano estimado ({quote['transfer']['region']}): {total_key_fmt}\n"
        f"  - Cuota orientativa desde: {monthly_fmt}\n"
        f"  - Gasto anual estimado de uso y mantenimiento (15.000 km/año): {tco_fmt}\n\n"
        f"QUÉ REVISAR ANTES DE DECIDIR\n"
        f"{top_points_lines}\n"
    ).replace(",", ".")

    return {
        "filename": f"resumen-{listing.slug}.txt",
        "vehicle_title": listing.title,
        "plain_text_summary_es": plain_text,
        "highlights": {
            "price_eur": int(listing.price_eur),
            "total_key_in_hand_eur": int(quote["transfer"]["total_acquisition_eur"]),
            "monthly_from_eur": int(monthly_from),
            "annual_tco_eur": int(tco["total_annual_eur"]),
            "dgt_label": badge["label"],
        },
    }


def compute_cash_vs_financing_comparison(
    listing: VehicleListing,
    *,
    region: str = "Madrid",
    down_payment_pct: float = 20.0,
    months: int = 60,
) -> dict[str, Any]:
    """
    Comparador llave en mano 100 % Backend: Pago al Contado vs. Financiación.
    Entrega todas las cifras cerradas y explicadas en español cotidiano sin que el navegador sume ni reste nada.
    """
    sale_mode = "professional" if getattr(listing.owner, "seller_type", "") == "professional" else "private"
    quote = calculate_vehicle_quote(
        price_eur=listing.price_eur,
        region=region or listing.province or "Madrid",
        sale_mode=sale_mode,
        down_payment_pct=down_payment_pct,
        months=months,
    )
    tr = quote["transfer"]
    fin = quote["financing"]

    taxes_and_fees_eur = int(tr["itp_tax_eur"]) + int(tr["dgt_fee_eur"])
    cash_total_eur = int(tr["total_acquisition_eur"])

    fin_initial_eur = int(fin["down_payment_eur"]) + int(fin["opening_fee_eur"]) + taxes_and_fees_eur
    fin_total_eur = int(fin["down_payment_eur"]) + int(fin["total_owed_eur"]) + taxes_and_fees_eur
    extra_cost_eur = max(0, fin_total_eur - cash_total_eur)
    liquidity_preserved_eur = max(0, cash_total_eur - fin_initial_eur)

    extra_fmt = f"{extra_cost_eur:,} €".replace(",", ".")
    liq_fmt = f"{liquidity_preserved_eur:,} €".replace(",", ".")
    monthly_fmt = f"{int(fin['monthly_installment_eur']):,} €/mes".replace(",", ".")

    recommendation_es = (
        f"Pagando al contado ahorras {extra_fmt} en intereses y comisión de apertura. "
        f"Financiando a {int(fin['months'])} meses conservas {liq_fmt} de liquidez el primer día "
        f"a cambio de una cuota orientativa de {monthly_fmt}."
    )

    return {
        "region": tr["region"],
        "sale_mode": sale_mode,
        "cash_option": {
            "label_es": "Pago al contado llave en mano",
            "vehicle_price_eur": int(listing.price_eur),
            "taxes_and_dgt_eur": taxes_and_fees_eur,
            "initial_outlay_eur": cash_total_eur,
            "total_outlay_eur": cash_total_eur,
            "summary_es": "Un único pago inicial con cambio de nombre incluido, sin intereses ni comisiones.",
        },
        "financed_option": {
            "label_es": f"Financiado en {int(fin['months'])} meses llave en mano",
            "down_payment_pct": float(fin["down_payment_pct"]),
            "down_payment_eur": int(fin["down_payment_eur"]),
            "opening_fee_eur": int(fin["opening_fee_eur"]),
            "taxes_and_dgt_eur": taxes_and_fees_eur,
            "initial_outlay_eur": fin_initial_eur,
            "months": int(fin["months"]),
            "monthly_installment_eur": int(fin["monthly_installment_eur"]),
            "tin_pct": float(fin["tin_pct"]),
            "tae_pct": float(fin["tae_pct"]),
            "total_interest_eur": int(fin["total_interest_eur"]),
            "total_outlay_eur": fin_total_eur,
            "summary_es": f"Entrada más trámites iniciales y {int(fin['months'])} cuotas fijas orientativas.",
        },
        "extra_financing_cost_eur": extra_cost_eur,
        "liquidity_preserved_day_one_eur": liquidity_preserved_eur,
        "recommendation_es": recommendation_es,
    }


def compute_seller_price_impact_simulation(
    listing: VehicleListing,
    *,
    simulated_price_eur: int,
) -> dict[str, Any]:
    """
    Simulador 100 % Backend de impacto comercial al modificar el precio de un anuncio propio:
    calcula etiqueta de mercado resultante, nueva cuota mensual visible para compradores
    y elegibilidad automática en 'Oportunidades con rebaja reciente de precio' de portada.
    """
    clean_sim = max(500, min(2_500_000, int(simulated_price_eur)))
    current_price = int(listing.price_eur)
    delta_eur = clean_sim - current_price
    delta_pct = float(
        (
            (Decimal(str(delta_eur)) / Decimal(str(max(1, current_price)))) * Decimal("100")
        ).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    )

    current_ind = compute_market_price_indicator(
        category_slug=listing.category.slug,
        power_cv=listing.power_cv,
        year=listing.year,
        mileage_km=listing.mileage_km,
        fuel_type=listing.fuel_type,
        transmission=listing.transmission,
        price_eur=current_price,
    )
    new_ind = compute_market_price_indicator(
        category_slug=listing.category.slug,
        power_cv=listing.power_cv,
        year=listing.year,
        mileage_km=listing.mileage_km,
        fuel_type=listing.fuel_type,
        transmission=listing.transmission,
        price_eur=clean_sim,
    )
    new_monthly = compute_quick_monthly_from_eur(clean_sim)
    qualifies_drop = bool(listing.status == "published" and delta_eur < 0)

    watchers_cnt = 0
    if qualifies_drop:
        from apps.notifications.services import count_price_drop_watchers

        watchers_cnt = count_price_drop_watchers(
            listing=listing,
            previous_price_eur=current_price,
            new_price_eur=clean_sim,
        )

    abs_delta_fmt = f"{abs(delta_eur):,} €".replace(",", ".")
    monthly_fmt = f"{new_monthly:,} €/mes".replace(",", ".")
    if delta_eur < 0:
        spotlight_msg = (
            " Además, al tratarse de un vehículo publicado, destacará automáticamente en la portada dentro de «Oportunidades con rebaja reciente»."
            if qualifies_drop
            else ""
        )
        watchers_msg = (
            f" Notificará automáticamente a {watchers_cnt} {'comprador' if watchers_cnt == 1 else 'compradores'} con seguimiento activo."
            if watchers_cnt > 0
            else ""
        )
        explanation_es = (
            f"Con una rebaja de {abs_delta_fmt} ({str(delta_pct).replace('.', ',')} %), tu vehículo mostrará la etiqueta "
            f"«{new_ind['label']}» y una cuota orientativa desde {monthly_fmt}.{spotlight_msg}{watchers_msg}"
        )
    elif delta_eur > 0:
        explanation_es = (
            f"Con un ajuste al alza de {abs_delta_fmt} (+{str(delta_pct).replace('.', ',')} %), tu vehículo pasará a situarse como "
            f"«{new_ind['label']}» con cuota orientativa desde {monthly_fmt}."
        )
    else:
        explanation_es = (
            f"Manteniendo el precio actual, tu vehículo conserva la valoración «{new_ind['label']}» "
            f"y una cuota orientativa desde {monthly_fmt}."
        )

    return {
        "listing_public_id": str(listing.public_id),
        "current_price_eur": current_price,
        "simulated_price_eur": clean_sim,
        "delta_eur": delta_eur,
        "delta_pct": delta_pct,
        "current_market_indicator": current_ind,
        "new_market_indicator": new_ind,
        "buyer_monthly_from_eur": int(new_monthly),
        "qualifies_for_homepage_drop_spotlight": qualifies_drop,
        "newly_notified_watchers_count": watchers_cnt,
        "plain_explanation_es": explanation_es,
    }


def compute_personal_economy_check(
    listing: VehicleListing,
    *,
    monthly_net_income_eur: int,
    down_payment_eur: int = 0,
    months: int = 60,
    region: str = "Madrid",
    annual_km: int = 15000,
) -> dict[str, Any]:
    """
    Comprobador 100 % Backend de economía doméstica prudente:
    suma cuota exacta sobre saldo neto + gasto mensual real de uso/mantenimiento (TCO/12),
    calcula qué porcentaje de los ingresos netos mensuales absorbe el vehículo y sugiere
    la entrada recomendada para situarse por debajo del umbral prudente del 20 %.
    """
    regional_cfg = get_published_section("regional")
    clean_income = max(600, min(100_000, int(monthly_net_income_eur)))
    price_eur = max(0, int(listing.price_eur))
    clean_dp = max(0, min(price_eur, int(down_payment_eur)))
    max_months = int(regional_cfg.get("max_financing_months", 96))
    clean_months = max(12, min(max_months, int(months)))
    clean_km = max(3000, min(80_000, int(annual_km)))

    sale_mode = "professional" if getattr(listing.owner, "seller_type", "private") == "professional" else "private"
    base_quote = calculate_vehicle_quote(
        price_eur=price_eur,
        region=region,
        sale_mode=sale_mode,
        down_payment_pct=0,
        months=clean_months,
    )
    transfer_taxes_eur = int(base_quote["transfer"]["total_acquisition_eur"]) - price_eur

    principal_eur = max(0, price_eur - clean_dp)
    tin_pct = float(regional_cfg.get("reference_tin_pct", 6.45))
    monthly_rate = (tin_pct / 100.0) / 12.0

    if principal_eur == 0:
        monthly_installment_eur = 0
        factor = 0.0
    elif monthly_rate <= 0:
        monthly_installment_eur = _round_int(Decimal(str(principal_eur)) / Decimal(str(clean_months)))
        factor = 1.0 / clean_months
    else:
        factor = (monthly_rate * ((1.0 + monthly_rate) ** clean_months)) / (
            ((1.0 + monthly_rate) ** clean_months) - 1.0
        )
        monthly_installment_eur = _round_int(Decimal(str(principal_eur * factor)))

    tco = calculate_annual_ownership_cost(listing=listing, annual_km=clean_km)
    monthly_running_cost_eur = int(tco["total_monthly_eur"])
    total_monthly_impact_eur = monthly_installment_eur + monthly_running_cost_eur

    effort_dec = (Decimal(str(total_monthly_impact_eur)) / Decimal(str(clean_income))) * Decimal("100")
    income_effort_pct = float(effort_dec.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))

    target_max_monthly = int(Decimal(str(clean_income)) * Decimal("0.20"))
    max_affordable_installment = max(0, target_max_monthly - monthly_running_cost_eur)
    if factor > 0 and monthly_installment_eur > max_affordable_installment:
        max_principal = int(max_affordable_installment / factor)
        recommended_down_payment_eur = min(price_eur, max(clean_dp, price_eur - max_principal))
    else:
        recommended_down_payment_eur = 0

    effort_str = str(income_effort_pct).replace(".", ",")
    total_fmt = f"{total_monthly_impact_eur:,} €/mes".replace(",", ".")

    if income_effort_pct <= 20.0:
        tier = "comfortable"
        label_es = "Holgado para tu bolsillo"
        verdict = (
            f"Supone unos {total_fmt} sumando cuota y uso ({effort_str} % de tus ingresos mensuales), "
            "dentro del margen doméstico más holgado y recomendable."
        )
    elif income_effort_pct <= 30.0:
        tier = "reasonable"
        label_es = "Ajustado pero asumible"
        verdict = (
            f"Supone unos {total_fmt} al mes con gastos de uso incluidos ({effort_str} % de tus ingresos). "
            "Es viable si no acumulas otros préstamos importantes."
        )
    else:
        tier = "demanding"
        label_es = "Exigente para tus ingresos actuales"
        rec_fmt = f"{recommended_down_payment_eur:,} €".replace(",", ".")
        verdict = (
            f"Absorbería unos {total_fmt} mensuales ({effort_str} % de tus ingresos). "
            f"Para llevarlo con holgura convendría aportar alrededor de {rec_fmt} de entrada o elegir una unidad más económica."
        )

    return {
        "tier": tier,
        "label_es": label_es,
        "monthly_installment_eur": monthly_installment_eur,
        "monthly_running_cost_eur": monthly_running_cost_eur,
        "total_monthly_impact_eur": total_monthly_impact_eur,
        "income_effort_pct": income_effort_pct,
        "transfer_taxes_eur": max(55, transfer_taxes_eur),
        "recommended_down_payment_eur": recommended_down_payment_eur,
        "plain_verdict_es": verdict,
    }


SUPPORTED_ZBE_CITIES: dict[str, dict[str, Any]] = {
    "madrid": {
        "name": "Madrid",
        "base_ser_annual_eur": 540,
        "base_ivtm_eur": 148,
        "special_zone_note_c": "En Madrid ZBE general circula sin restricción; para entrar a Distrito Centro o Plaza Elíptica debe estacionar en un parking público o concertado.",
    },
    "barcelona": {
        "name": "Barcelona",
        "base_ser_annual_eur": 520,
        "base_ivtm_eur": 144,
        "special_zone_note_c": "Circulación permitida en toda la ZBE Rondes de Barcelona dentro y fuera del horario laboral.",
    },
    "caceres": {
        "name": "Cáceres",
        "base_ser_annual_eur": 310,
        "base_ivtm_eur": 118,
        "special_zone_note_c": "Circulación permitida en el perímetro urbano y ZBE de Cáceres (respetando calles peatonales exclusivas de residentes del casco monumental).",
    },
    "valencia": {
        "name": "Valencia",
        "base_ser_annual_eur": 410,
        "base_ivtm_eur": 134,
        "special_zone_note_c": "Circulación permitida en la Zona de Bajas Emisiones de Valencia.",
    },
    "sevilla": {
        "name": "Sevilla",
        "base_ser_annual_eur": 390,
        "base_ivtm_eur": 132,
        "special_zone_note_c": "Circulación permitida en ZBE Cartuja y accesos urbanos de Sevilla.",
    },
    "bilbao": {
        "name": "Bilbao",
        "base_ser_annual_eur": 430,
        "base_ivtm_eur": 140,
        "special_zone_note_c": "En la ZBE de Bilbao las unidades con etiqueta C circulan con normalidad conforme al calendario municipal.",
    },
    "zaragoza": {
        "name": "Zaragoza",
        "base_ser_annual_eur": 370,
        "base_ivtm_eur": 128,
        "special_zone_note_c": "Circulación permitida en la ZBE de Zaragoza con distintivo ambiental registrado.",
    },
    "malaga": {
        "name": "Málaga",
        "base_ser_annual_eur": 380,
        "base_ivtm_eur": 130,
        "special_zone_note_c": "Circulación autorizada en la Zona de Bajas Emisiones de Málaga.",
    },
}


def compute_zbe_urban_mobility_check(
    listing: VehicleListing,
    *,
    city: str = "Madrid",
    parks_on_street: bool = True,
) -> dict[str, Any]:
    """
    Calcula íntegramente en servidor el régimen práctico de movilidad urbana ZBE 2026,
    bonificación en parquímetros regulados (SER / ORA / AREA) y bonificación orientativa IVTM,
    explicado en lenguaje cotidiano para conductores sin conocimientos técnicos.
    """
    raw_city = (city or "Madrid").strip()
    norm_key = (
        raw_city.lower()
        .replace("á", "a")
        .replace("é", "e")
        .replace("í", "i")
        .replace("ó", "o")
        .replace("ú", "u")
    )
    city_cfg = SUPPORTED_ZBE_CITIES.get(
        norm_key,
        {
            "name": raw_city[:48] or "Madrid",
            "base_ser_annual_eur": 360,
            "base_ivtm_eur": 125,
            "special_zone_note_c": f"Circulación permitida en la ZBE general de {raw_city[:48] or 'tu municipio'} según ordenanza vigente.",
        },
    )
    city_name = city_cfg["name"]

    badge_info = compute_dgt_environmental_badge(
        category_slug=listing.category.slug,
        fuel_type=listing.fuel_type,
        year=listing.year,
    )
    code = badge_info["code"]  # "0", "ECO", "C", "B", "SIN_DISTINTIVO"
    is_moto = listing.category.slug == "motos"

    base_ser = int(city_cfg["base_ser_annual_eur"]) if (parks_on_street and not is_moto) else 0
    base_ivtm = int(city_cfg["base_ivtm_eur"] * (0.45 if is_moto else 1.0))

    if code == "0":
        access_status = "libre_total"
        ser_discount = 100
        ivtm_discount = 75
        verdict_title = f"Acceso libre total en {city_name} y parquímetro gratuito"
        explanation = (
            f"Con distintivo DGT CERO Emisiones puedes entrar y aparcar sin restricciones en todas las Zonas de Bajas Emisiones de {city_name}, "
            "incluidas áreas centrales de especial protección, con bonificación del 100 % en zona regulada SER/ORA y del 75 % en el impuesto municipal."
        )
    elif code == "ECO":
        access_status = "permitido_bonificado"
        ser_discount = 75 if norm_key == "madrid" else 50
        ivtm_discount = 75 if norm_key in {"madrid", "barcelona"} else 50
        verdict_title = f"Circulación libre en ZBE de {city_name} con ahorro en parquímetro"
        explanation = (
            f"Con etiqueta DGT ECO circulas libremente por la ZBE de {city_name} y disfrutas de hasta un {ser_discount} % de descuento "
            f"al aparcar en zona regulada y un {ivtm_discount} % de bonificación orientativa en el impuesto municipal."
        )
    elif code == "C":
        access_status = "permitido_condicionado" if norm_key == "madrid" else "permitido_bonificado"
        ser_discount = 10 if norm_key == "madrid" else 0
        ivtm_discount = 0
        verdict_title = (
            f"Acceso permitido en {city_name} (en Distrito Centro con parking)"
            if norm_key == "madrid"
            else f"Circulación permitida en la ZBE de {city_name}"
        )
        explanation = city_cfg["special_zone_note_c"]
    elif code == "B":
        access_status = "permitido_condicionado"
        ser_discount = 0
        ivtm_discount = 0
        verdict_title = f"Acceso condicionado en Zonas de Bajas Emisiones de {city_name}"
        explanation = (
            f"Con etiqueta DGT B conviene revisar las calles centrales restringidas de {city_name}: en zonas de especial protección suele exigirse estacionar en parking subterráneo."
        )
    else:
        access_status = "restringido_zbe"
        ser_discount = 0
        ivtm_discount = 0
        verdict_title = f"Acceso restringido en la ZBE de {city_name}"
        explanation = (
            f"Al no contar con distintivo ambiental DGT, la entrada a las Zonas de Bajas Emisiones de {city_name} está limitada salvo excepciones municipales (vehículos históricos o residentes autorizados)."
        )

    annual_saving_eur = int(round((base_ser * ser_discount / 100.0) + (base_ivtm * ivtm_discount / 100.0)))

    return {
        "city": city_name,
        "badge_code": code,
        "badge_label_es": badge_info["label"],
        "access_status": access_status,
        "verdict_title_es": verdict_title,
        "explanation_es": explanation,
        "ser_parking_discount_pct": ser_discount,
        "ivtm_tax_discount_pct": ivtm_discount,
        "parks_on_street": bool(parks_on_street),
        "estimated_annual_urban_saving_eur": annual_saving_eur,
    }


SPANISH_CITY_COORDS: dict[str, tuple[float, float]] = {
    "madrid": (40.4168, -3.7038),
    "alcobendas": (40.5475, -3.6420),
    "las rozas": (40.4929, -3.8737),
    "pozuelo": (40.4329, -3.8146),
    "barcelona": (41.3874, 2.1686),
    "caceres": (39.4753, -6.3724),
    "plasencia": (40.0312, -6.0885),
    "badajoz": (38.8794, -6.9707),
    "merida": (38.9161, -6.3437),
    "sevilla": (37.3891, -5.9845),
    "valencia": (39.4699, -0.3763),
    "malaga": (36.7213, -4.4214),
    "marbella": (36.5101, -4.8824),
    "bilbao": (43.2630, -2.9350),
    "vizcaya": (43.2630, -2.9350),
    "bizkaia": (43.2630, -2.9350),
    "san sebastian": (43.3183, -1.9812),
    "zaragoza": (41.6488, -0.8891),
    "a coruna": (43.3623, -8.4115),
    "vigo": (42.2406, -8.7207),
    "pontevedra": (42.4310, -8.6444),
    "alicante": (38.3452, -0.4810),
    "murcia": (37.9922, -1.1307),
    "valladolid": (41.6523, -4.7245),
    "salamanca": (40.9701, -5.6635),
    "toledo": (39.8628, -4.0273),
    "cordoba": (37.8882, -4.7794),
    "granada": (37.1773, -3.5986),
    "oviedo": (43.3619, -5.8494),
    "asturias": (43.3619, -5.8494),
    "santander": (43.4623, -3.8099),
    "cantabria": (43.4623, -3.8099),
    "pamplona": (42.8125, -1.6458),
    "navarra": (42.8125, -1.6458),
    "palma": (39.5696, 2.6502),
    "baleares": (39.5696, 2.6502),
}


def compute_city_distance_km(origin_name: str, target_city: str, target_province: str) -> int | None:
    """Calcula en servidor la distancia geodésica aproximada (Haversine) en kilómetros entre localidades españolas."""
    import math

    orig_key = _norm_token(origin_name)
    if not orig_key or orig_key not in SPANISH_CITY_COORDS:
        return None

    tgt_city_key = _norm_token(target_city)
    tgt_prov_key = _norm_token(target_province)
    target_coords = SPANISH_CITY_COORDS.get(tgt_city_key) or SPANISH_CITY_COORDS.get(tgt_prov_key)
    if target_coords is None:
        return None

    lat1, lon1 = SPANISH_CITY_COORDS[orig_key]
    lat2, lon2 = target_coords
    if abs(lat1 - lat2) < 1e-5 and abs(lon1 - lon2) < 1e-5:
        return 0

    r_km = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return int(round(r_km * c))


def extract_listing_equipment_list(listing: VehicleListing) -> list[str]:
    """Extrae de forma normalizada y limpia en servidor el equipamiento destacado de un anuncio."""
    dyn = listing.dynamic_attributes if isinstance(listing.dynamic_attributes, dict) else {}
    raw_eq = dyn.get("equipamiento")
    items: list[str] = []
    if isinstance(raw_eq, list):
        items.extend(str(x).strip() for x in raw_eq if str(x).strip())
    elif isinstance(raw_eq, str) and raw_eq.strip():
        items.extend(part.strip() for part in raw_eq.split(",") if part.strip())

    traccion = str(dyn.get("traccion") or "").strip()
    if traccion and traccion not in items:
        items.append(f"Tracción {traccion}")

    tags = listing.commercial_tags if isinstance(listing.commercial_tags, list) else []
    for tag in tags:
        clean_tag = str(tag).strip()
        if clean_tag and clean_tag not in items:
            items.append(clean_tag)

    return items[:10]


def compute_consumption_label_es(listing: VehicleListing) -> str:
    """Devuelve el consumo homologado WLTP registrado o una estimación técnica coherente calculada en servidor."""
    dyn = listing.dynamic_attributes if isinstance(listing.dynamic_attributes, dict) else {}
    explicit = str(dyn.get("consumo_wltp") or "").strip()
    if explicit:
        return explicit

    fuel_norm = _norm_token(listing.fuel_type)
    cv = max(40, int(listing.power_cv or 120))
    cat_slug = getattr(listing.category, "slug", "coches")

    if "electric" in fuel_norm:
        kwh = round(15.2 + (cv / 120.0) * 1.15, 1)
        return f"{str(kwh).replace('.', ',')} kWh/100 km"
    if "hibrid" in fuel_norm:
        liters = round(1.4 + (cv / 260.0) * 0.9, 1)
        return f"{str(liters).replace('.', ',')} l/100 km (PHEV/HEV)"
    if cat_slug == "motos":
        liters = round(4.2 + (cv / 95.0) * 0.85, 1)
        return f"{str(liters).replace('.', ',')} l/100 km"
    if "diesel" in fuel_norm:
        liters = round(4.8 + (cv / 110.0) * 0.75, 1)
        return f"{str(liters).replace('.', ',')} l/100 km"

    liters = round(6.4 + (cv / 95.0) * 0.85, 1)
    return f"{str(liters).replace('.', ',')} l/100 km"


HIGH_RETENTION_BRAND_SLUGS = {
    "porsche": 0.032,
    "ferrari": 0.038,
    "lamborghini": 0.035,
    "aston-martin": 0.025,
    "ducati": 0.026,
    "bmw": 0.016,
    "mercedes-benz": 0.016,
    "audi": 0.014,
    "lexus": 0.022,
    "toyota": 0.022,
    "honda": 0.020,
}


def calculate_residual_value_projection(
    listing: VehicleListing,
    *,
    annual_km: int = 15000,
    horizon_years: int = 5,
) -> dict[str, Any]:
    """
    Proyección 100 % Backend de valor residual, curva anual de depreciación
    y coste neto mensual de depreciación a 1, 3 y 5 años.
    """
    from django.utils import timezone

    safe_km = max(3000, min(60000, int(annual_km or 15000)))
    safe_horizon = max(1, min(8, int(horizon_years or 5)))
    current_price = max(500, int(listing.price_eur or 0))
    current_year = timezone.now().year
    vehicle_age = max(0, current_year - int(listing.year or current_year))

    cat_slug = getattr(listing.category, "slug", "coches")
    brand_slug = getattr(listing.brand, "slug", "").lower()
    fuel_norm = _norm_token(listing.fuel_type)

    # Base annual depreciation rate (shallower for older vehicles already past initial drop)
    if vehicle_age <= 1:
        base_rate = 0.115 if cat_slug != "motos" else 0.098
    elif vehicle_age <= 4:
        base_rate = 0.088 if cat_slug != "motos" else 0.076
    else:
        base_rate = 0.068 if cat_slug != "motos" else 0.058

    brand_bonus = HIGH_RETENTION_BRAND_SLUGS.get(brand_slug, 0.0)
    fuel_adj = -0.008 if "hibrid" in fuel_norm else (0.006 if "diesel" in fuel_norm else 0.0)
    km_adj = ((safe_km - 12000) / 100000.0) * 0.14  # +0.0322/yr at 35k km vs -0.0028/yr at 10k km

    max_year = max(5, safe_horizon)
    values_by_year: dict[int, int] = {}
    running_val = float(current_price)
    floor_val = max(400, int(round(current_price * 0.24)))

    for yr in range(1, max_year + 1):
        # Age progression softens annual percentage decay slightly each subsequent year
        step_rate = max(0.032, min(0.22, base_rate - brand_bonus + fuel_adj + km_adj - (yr - 1) * 0.005))
        next_val = int(round(running_val * (1.0 - step_rate), -1))
        prev_int = int(round(running_val))
        if next_val >= prev_int:
            next_val = max(floor_val, prev_int - 100)
        next_val = max(floor_val, next_val)
        values_by_year[yr] = next_val
        running_val = float(next_val)

    yearly_curve: list[dict[str, int]] = []
    start_km = max(0, int(listing.mileage_km or 0))
    for yr in range(1, safe_horizon + 1):
        est_val = values_by_year[yr]
        yearly_curve.append(
            {
                "year_offset": yr,
                "projected_mileage_km": start_km + safe_km * yr,
                "estimated_value_eur": est_val,
                "cumulative_depreciation_eur": max(0, current_price - est_val),
            }
        )

    val_1y = values_by_year[1]
    val_3y = values_by_year[3]
    val_5y = values_by_year[5]
    horizon_val = values_by_year[safe_horizon]

    ret_3y_pct = round((val_3y / current_price) * 100.0, 1)
    ret_5y_pct = round((val_5y / current_price) * 100.0, 1)
    monthly_dep_eur = max(1, int(round((current_price - horizon_val) / float(safe_horizon * 12))))

    if ret_5y_pct >= 62.0:
        tier = "high"
        tier_label = "Alta retención de valor"
    elif ret_5y_pct >= 50.0:
        tier = "solid"
        tier_label = "Retención sólida en mercado"
    else:
        tier = "standard"
        tier_label = "Depreciación estándar del segmento"

    ret_5_fmt = str(ret_5y_pct).replace(".", ",")
    val_5_fmt = f"{val_5y:,} €".replace(",", ".")
    summary_es = (
        f"Recorriendo {safe_km:,} km/año, se estima que este {listing.brand.name} {listing.model_name} "
        f"conserve alrededor del {ret_5_fmt} % de su valor tras 5 años ({val_5_fmt} estimados)."
    ).replace(",", ".", 1)

    return {
        "current_price_eur": current_price,
        "horizon_years": safe_horizon,
        "annual_km": safe_km,
        "value_1y_eur": val_1y,
        "value_3y_eur": val_3y,
        "value_5y_eur": val_5y,
        "retention_3y_pct": ret_3y_pct,
        "retention_5y_pct": ret_5y_pct,
        "monthly_net_depreciation_eur": monthly_dep_eur,
        "retention_tier": tier,
        "retention_tier_label_es": tier_label,
        "yearly_curve": yearly_curve,
        "plain_summary_es": summary_es,
    }


def _ics_escape(raw_value: Any, max_len: int = 240) -> str:
    """Sanea texto para RFC 5545 eliminando saltos CR/LF e inyección de cabeceras iCalendar."""
    cleaned = str(raw_value or "").replace("\r\n", " - ").replace("\r", " - ").replace("\n", " - ").strip()
    cleaned = cleaned[:max_len]
    return (
        cleaned.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
    )


def build_appointment_ics_payload(appt: Any) -> dict[str, str]:
    """Genera un archivo RFC 5545 .ics seguro y listo para importar en calendario móvil o de escritorio."""
    from datetime import datetime, timedelta, timezone as dt_tz
    from django.utils import timezone

    start_utc = appt.scheduled_for.astimezone(dt_tz.utc)
    end_utc = start_utc + timedelta(minutes=60)
    stamp_utc = timezone.now().astimezone(dt_tz.utc)

    kind_map = {
        "visita_presencial": "Visita presencial",
        "prueba_dinamica": "Prueba dinámica",
        "videollamada": "Videollamada en directo",
    }
    kind_label = kind_map.get(appt.appointment_kind, "Cita concertada")
    listing = appt.listing
    summary = _ics_escape(f"VÉRTICE Motors · {kind_label} — {listing.title}", 160)
    location_str = _ics_escape(
        "Videollamada concertada" if appt.appointment_kind == "videollamada" else f"{listing.city}, {listing.province}".strip(", "),
        120,
    )
    desc_parts = [
        f"Modalidad: {kind_label}",
        f"Vehículo: {listing.title} ({listing.year})",
    ]
    if getattr(appt, "seller_response", ""):
        desc_parts.append(f"Confirmación: {appt.seller_response}")
    if getattr(appt, "notes", ""):
        desc_parts.append(f"Notas: {appt.notes}")
    description = _ics_escape(" | ".join(desc_parts), 360)

    fmt = "%Y%m%dT%H%M%SZ"
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//VERTICE Motors//Citas//ES",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:appt-{appt.public_id}@vertice-motors.es",
        f"DTSTAMP:{stamp_utc.strftime(fmt)}",
        f"DTSTART:{start_utc.strftime(fmt)}",
        f"DTEND:{end_utc.strftime(fmt)}",
        f"SUMMARY:{summary}",
        f"LOCATION:{location_str}",
        f"DESCRIPTION:{description}",
        "STATUS:CONFIRMED" if appt.status == "confirmed" else "STATUS:TENTATIVE",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
    ]
    safe_slug = "".join(ch if ch.isalnum() or ch == "-" else "-" for ch in str(listing.slug or "vehiculo"))[:36].strip("-")
    return {
        "filename": f"cita-vertice-{safe_slug or 'vehiculo'}.ics",
        "ics_content": "\r\n".join(lines),
    }


DELIVERY_DISPLAY_CITIES = [
    "Madrid",
    "Barcelona",
    "Cáceres",
    "Badajoz",
    "Mérida",
    "Valencia",
    "Sevilla",
    "Málaga",
    "Bilbao",
    "San Sebastián",
    "Zaragoza",
    "A Coruña",
    "Vigo",
    "Alicante",
    "Murcia",
    "Valladolid",
    "Salamanca",
    "Toledo",
    "Córdoba",
    "Granada",
    "Oviedo",
    "Santander",
    "Pamplona",
    "Palma",
]


def _clean_doc_line(raw_value: Any, fallback: str, max_len: int = 120) -> str:
    cleaned = " ".join(str(raw_value or "").replace("\r", " ").replace("\n", " ").split()).strip()
    if not cleaned:
        return fallback
    return cleaned[:max_len]


def _fmt_eur_es(amount: int) -> str:
    return f"{int(amount):,} €".replace(",", ".")


def build_vehicle_contract_draft(
    listing: VehicleListing,
    *,
    document_kind: str = "compraventa",
    agreed_price_eur: int | None = None,
    deposit_eur: int = 1500,
    reservation_days: int = 10,
    region: str = "Madrid",
    buyer_full_name: str = "",
    buyer_doc_id: str = "",
    buyer_city: str = "",
    seller_full_name: str = "",
    seller_doc_id: str = "",
) -> dict[str, Any]:
    """
    Genera en memoria un borrador estructurado en español de Contrato de Compraventa
    o Acuerdo de Señal y Reserva para coches y motocicletas (sin persistir datos personales).
    """
    from django.utils import timezone

    kind = "senal_reserva" if str(document_kind).strip().lower() in ("senal_reserva", "reserva") else "compraventa"
    price = max(250, min(5_000_000, int(agreed_price_eur if agreed_price_eur else listing.price_eur)))
    safe_days = max(2, min(45, int(reservation_days or 10)))
    safe_deposit = 0 if kind == "compraventa" else max(100, min(price - 50, int(deposit_eur or 1500)))
    pending_balance = max(0, price - safe_deposit)

    owner = getattr(listing, "owner", None)
    seller_mode = "professional" if getattr(owner, "seller_type", "private") == "professional" else "private"
    clean_region = _clean_doc_line(region or listing.province, "Madrid", 64)
    quote = calculate_vehicle_quote(
        price_eur=price,
        region=clean_region,
        sale_mode=seller_mode,
        down_payment_pct=20,
        months=60,
    )
    transfer = quote["transfer"]
    badge = compute_dgt_environmental_badge(
        category_slug=listing.category.slug,
        fuel_type=listing.fuel_type,
        year=listing.year,
    )

    seller_name = _clean_doc_line(
        seller_full_name or (getattr(owner, "company_name", "") if seller_mode == "professional" else ""),
        "[Nombre completo o razón social de la parte vendedora]",
    )
    seller_id = _clean_doc_line(seller_doc_id, "[DNI / NIE / NIF de la parte vendedora]", 40)
    buyer_name = _clean_doc_line(buyer_full_name, "[Nombre completo de la parte compradora]")
    buyer_id = _clean_doc_line(buyer_doc_id, "[DNI / NIE de la parte compradora]", 40)
    place_city = _clean_doc_line(buyer_city or listing.city or listing.province, "Madrid", 64)
    today_str = timezone.localtime(timezone.now()).strftime("%d/%m/%Y")

    safe_slug = "".join(ch if ch.isalnum() or ch == "-" else "-" for ch in str(listing.slug or "vehiculo"))[:36].strip("-")

    tax_label_es = (
        "Factura con IVA incluido (exento de ITP)"
        if seller_mode == "professional"
        else f"ITP {transfer['region']} ({transfer['itp_rate_pct']}%)"
    )
    transfer_costs_eur = int(transfer["itp_tax_eur"]) + int(transfer["dgt_fee_eur"])

    if kind == "senal_reserva":
        doc_title = "Acuerdo orientativo de señal y reserva temporal de vehículo"
        filename = f"acuerdo-reserva-{safe_slug or 'vehiculo'}.txt"
        clauses = [
            f"PRIMERA — Objeto de la reserva: La parte vendedora reserva en exclusiva a favor de la parte compradora el vehículo {listing.title} ({listing.brand.name} {listing.model_name}, año {listing.year}, {listing.mileage_km:,} km declarados, {listing.power_cv} CV, distintivo {badge['label']}).".replace(",", ".", 1),
            f"SEGUNDA — Precio pactado y señal entregada: El precio total acordado de compraventa se fija en {_fmt_eur_es(price)}. En este acto se entrega en concepto de señal y reserva la cantidad de {_fmt_eur_es(safe_deposit)}, restando un saldo pendiente de {_fmt_eur_es(pending_balance)} a abonar en la firma definitiva.",
            f"TERCERA — Plazo de vigencia: La presente reserva permanecerá vigente durante {safe_days} días naturales desde la fecha de firma, comprometiéndose la parte vendedora a no transmitir el vehículo a terceros dentro de dicho plazo.",
            "CUARTA — Verificación documental e inspección previa: Antes del vencimiento del plazo, la parte compradora podrá solicitar informe actualizado de titularidad y cargas en la DGT y comprobación mecánica en taller acordado.",
            "QUINTA — Resolución por cargas ocultas o discrepancia grave: Si el informe oficial de la DGT revelase embargos, reserva de dominio activa, precinto o discrepancia sustancial con los datos declarados, la parte vendedora restituirá íntegramente el importe de la señal.",
            f"SEXTA — Gastos e impuestos estimados de cambio de titularidad ({transfer['region']}): {tax_label_es} ({_fmt_eur_es(transfer['itp_tax_eur'])}) + tasa DGT ({_fmt_eur_es(transfer['dgt_fee_eur'])}) = {_fmt_eur_es(transfer_costs_eur)} orientativos.",
        ]
        header = "ACUERDO DE SEÑAL Y RESERVA DE VEHÍCULO USADO"
    else:
        doc_title = "Contrato orientativo de compraventa de vehículo usado"
        filename = f"contrato-compraventa-{safe_slug or 'vehiculo'}.txt"
        legal_regime = (
            "la normativa vigente de defensa de consumidores y usuarios aplicable a vendedores profesionales con entrega de factura"
            if seller_mode == "professional"
            else "los artículos 1445 y 1484 a 1490 del Código Civil español aplicables a la compraventa entre particulares respecto a vicios o defectos ocultos preexistentes"
        )
        clauses = [
            f"PRIMERA — Identificación del vehículo: {listing.title} · Marca: {listing.brand.name} · Modelo: {listing.model_name} · Año de matriculación: {listing.year} · Potencia: {listing.power_cv} CV · Combustible: {listing.fuel_type} · Transmisión: {listing.transmission} · Color: {listing.color or 'Declarado en ficha'} · Distintivo: {badge['label']} · Matrícula: [Indicar matrícula] · Bastidor (VIN): [Indicar 17 caracteres VIN].",
            f"SEGUNDA — Kilometraje y estado conocido: El vehículo cuenta en el momento de la entrega con {listing.mileage_km:,} km declarados en odómetro, habiendo podido la parte compradora examinar su estado exterior, interior y mecánico.".replace(",", "."),
            f"TERCERA — Precio y medio de pago: Las partes pactan un precio cierto de compraventa de {_fmt_eur_es(price)}, que se abona mediante transferencia bancaria trazable / medio acordado en unidad de acto con la entrega de llaves y documentación.",
            f"CUARTA — Ausencia de cargas y gravámenes: La parte vendedora declara bajo su responsabilidad que el vehículo es de su legítima propiedad y se transmite libre de cargas, embargos, precintos, reservas de dominio e impuestos municipales (IVTM) vencidos pendientes.",
            f"QUINTA — Régimen legal aplicable: La operación se rige por {legal_regime}.",
            f"SEXTA — Cambio de titularidad en la DGT e impuestos ({transfer['region']}): Las partes formalizarán la notificación de venta y solicitud de cambio de titularidad ante la Dirección General de Tráfico (DGT) en el plazo máximo de 15 a 30 días, previa liquidación de {tax_label_es} ({_fmt_eur_es(transfer['itp_tax_eur'])}) y tasa oficial DGT ({_fmt_eur_es(transfer['dgt_fee_eur'])}; coste total orientativo llave en mano: {_fmt_eur_es(transfer['total_acquisition_eur'])}).",
            "SÉPTIMA — Documentación entregada en el acto: Permiso de circulación, tarjeta de inspección técnica (ITV), juegos de llaves disponibles ([1 / 2] juegos) y justificante del último recibo del impuesto municipal de circulación.",
        ]
        header = "CONTRATO DE COMPRAVENTA DE VEHÍCULO USADO"

    lines = [
        header,
        "=" * len(header),
        f"En {place_city}, a {today_str} (hora de firma: [HH:MM])",
        "",
        "REUNIDOS",
        f"- PARTE VENDEDORA: {seller_name}, con documento {seller_id}.",
        f"- PARTE COMPRADORA: {buyer_name}, con documento {buyer_id}.",
        "",
        "CLÁUSULAS",
        *[f"\n{cl}" for cl in clauses],
        "",
        "FIRMAS DE CONFORMIDAD",
        "",
        "La parte vendedora                         La parte compradora",
        "Fdo.: ______________________               Fdo.: ______________________",
        "",
        "Nota informativa: Borrador orientativo generado en servidor a partir de los datos técnicos de la ficha.",
        "Las partes deben completar matrícula, bastidor (VIN) e identificaciones oficiales y revisar su contenido antes de firmar.",
    ]

    return {
        "document_kind": kind,
        "document_title_es": doc_title,
        "filename": filename,
        "agreed_price_eur": price,
        "deposit_eur": safe_deposit,
        "pending_balance_eur": pending_balance,
        "transfer_summary": transfer,
        "clauses_count": len(clauses),
        "contract_text_es": "\n".join(lines),
    }


def calculate_vehicle_delivery_estimate(
    listing: VehicleListing,
    *,
    destination_city: str = "Madrid",
) -> dict[str, Any]:
    """
    Calcula 100 % en servidor la distancia geodésica (Haversine) y las tres opciones reales
    de traslado en España: recogida personal, portavehículos abierto y transporte cubierto.
    """
    dest_clean = _clean_doc_line(destination_city, "Madrid", 64)
    origin_label = listing.city or listing.province or "Madrid"
    dist_km = compute_city_distance_km(dest_clean, listing.city, listing.province)
    if dist_km is None:
        dist_km = 320

    cat_slug = getattr(listing.category, "slug", "coches")
    fuel_norm = _norm_token(listing.fuel_type)
    cv = max(40, int(listing.power_cv or 150))

    dest_norm = _norm_token(dest_clean)
    orig_norm = _norm_token(f"{listing.city} {listing.province}")
    involves_island = any(tok in (dest_norm, orig_norm) or tok in orig_norm for tok in ("palma", "baleares", "canarias"))

    if dist_km == 0 and not involves_island:
        return {
            "origin_city": origin_label,
            "destination_city": dest_clean,
            "distance_km": 0,
            "is_local": True,
            "personal_pickup_eur": 0,
            "open_carrier_eur": 85 if cat_slug == "motos" else 110,
            "enclosed_carrier_eur": 150 if cat_slug == "motos" else 195,
            "estimated_days_min": 1,
            "estimated_days_max": 2,
            "supported_cities": DELIVERY_DISPLAY_CITIES,
            "summary_es": f"El vehículo ya se encuentra en {origin_label}: puedes revisarlo y recogerlo localmente sin gastos de desplazamiento interurbano.",
        }

    road_km = max(25, int(round(dist_km * 1.18)))
    # Coste de energía/combustible de vuelta + billete orientativo de ida
    if "electric" in fuel_norm:
        energy_per_100 = 4.2 + (cv / 180.0)
    elif cat_slug == "motos":
        energy_per_100 = 7.8 + (cv / 110.0)
    else:
        energy_per_100 = 11.2 + (cv / 100.0)

    outbound_ticket = 28 + int(round(road_km * 0.085))
    return_fuel = int(round((road_km / 100.0) * energy_per_100))
    island_ferry_pickup = 145 if involves_island else 0
    personal_pickup_eur = max(35, outbound_ticket + return_fuel + island_ferry_pickup)

    if cat_slug == "motos":
        open_base, open_km_rate = 115, 0.42
        enc_base, enc_km_rate = 185, 0.68
    else:
        open_base, open_km_rate = 145, 0.58
        enc_base, enc_km_rate = 255, 0.96

    island_surcharge = 240 if involves_island else 0
    open_carrier_eur = max(personal_pickup_eur + 45, int(round(open_base + road_km * open_km_rate + island_surcharge, -1)))
    enclosed_carrier_eur = max(open_carrier_eur + 70, int(round(enc_base + road_km * enc_km_rate + island_surcharge * 1.25, -1)))

    days_min = 3 if involves_island else (1 if dist_km <= 220 else 2)
    days_max = 6 if involves_island else (3 if dist_km <= 350 else 5)

    return {
        "origin_city": origin_label,
        "destination_city": dest_clean,
        "distance_km": dist_km,
        "is_local": False,
        "personal_pickup_eur": personal_pickup_eur,
        "open_carrier_eur": open_carrier_eur,
        "enclosed_carrier_eur": enclosed_carrier_eur,
        "estimated_days_min": days_min,
        "estimated_days_max": days_max,
        "supported_cities": DELIVERY_DISPLAY_CITIES,
        "summary_es": (
            f"Distancia geodésica aproximada de {dist_km} km entre {origin_label} y {dest_clean} "
            f"(entrega orientativa externa en {days_min}–{days_max} días laborables)."
        ),
    }


PAYMENT_METHOD_LABELS_ES: dict[str, str] = {
    "cash": "pago al contado mediante transferencia inmediata",
    "financing": "operación sujeta a financiación",
    "trade_in": "operación aportando vehículo como parte de pago",
}


def build_purchase_offer_preview(
    listing: VehicleListing,
    *,
    offered_price_eur: int,
    payment_method: str = "cash",
    region: str = "Madrid",
    timeline_days: int = 7,
) -> dict[str, Any]:
    """
    Evalúa en servidor una propuesta económica formal del comprador:
    - Calcula desviación exacta respecto al precio publicado.
    - Estima probabilidades de aceptación según prácticas reales del mercado español.
    - Devuelve el coste total llave en mano (propuesta + ITP/IVA + tasa DGT) y cuota mensual.
    - Redacta un mensaje cortés y estructurado listo para enviar al vendedor.
    """
    listed = max(250, int(listing.price_eur))
    offered = max(250, min(5_000_000, int(offered_price_eur or listed)))
    safe_days = max(1, min(60, int(timeline_days or 7)))
    method_key = str(payment_method or "cash").strip().lower()
    if method_key not in PAYMENT_METHOD_LABELS_ES:
        method_key = "cash"
    method_label = PAYMENT_METHOD_LABELS_ES[method_key]

    delta_eur = offered - listed
    discount_pct = round(max(0.0, ((listed - offered) / listed) * 100.0), 1)
    pct_str = str(discount_pct).replace(".", ",")

    if offered >= listed:
        tier = "firm_price"
        tier_label = "Precio íntegro solicitado"
        explanation = (
            "Tu propuesta iguala o supera el precio publicado: es la vía más directa para asegurar prioridad en la reserva."
        )
    elif discount_pct <= 6.0:
        tier = "strong_offer"
        tier_label = f"Propuesta razonable (-{pct_str} %)"
        explanation = (
            "Se sitúa dentro del margen habitual de negociación respetuosa en compraventa verificada (entre el 2 % y el 6 %)."
        )
    elif discount_pct <= 12.5:
        tier = "negotiable_margin"
        tier_label = f"Propuesta ajustada (-{pct_str} %)"
        explanation = (
            "Exige cierta flexibilidad por parte del anunciante; ofrecer cierre rápido y pago ágil mejora sus opciones."
        )
    else:
        tier = "low_probability"
        tier_label = f"Propuesta alejada del precio publicado (-{pct_str} %)"
        explanation = (
            "Supera el margen habitual de ajuste (> 12,5 %). Te recomendamos acercar el importe para facilitar respuesta."
        )

    owner = getattr(listing, "owner", None)
    seller_mode = "professional" if getattr(owner, "seller_type", "private") == "professional" else "private"
    clean_region = _clean_doc_line(region or listing.province, "Madrid", 64)

    quote = calculate_vehicle_quote(
        price_eur=offered,
        region=clean_region,
        sale_mode=seller_mode,
        down_payment_pct=20,
        months=60,
    )
    transfer = quote["transfer"]
    financing = quote["financing"]
    taxes_and_fees = int(transfer["itp_tax_eur"]) + int(transfer["dgt_fee_eur"])

    courteous_message = (
        f"Hola, estoy muy interesado en el {listing.title} ({listing.year}, {listing.mileage_km:,} km). ".replace(",", ".", 1)
        + f"Tras revisar la ficha, me gustaría trasladar respetuosamente una propuesta formal de {_fmt_eur_es(offered)} "
        f"con {method_label} y disponibilidad para cerrar la operación en un plazo aproximado de {safe_days} "
        f"{'día' if safe_days == 1 else 'días'}, previa comprobación documental y estado del vehículo. Quedo atento a su respuesta."
    )

    return {
        "listed_price_eur": listed,
        "offered_price_eur": offered,
        "delta_eur": delta_eur,
        "discount_pct": discount_pct,
        "acceptability_tier": tier,
        "acceptability_label_es": tier_label,
        "explanation_es": explanation,
        "payment_method": method_key,
        "timeline_days": safe_days,
        "region": transfer["region"],
        "transfer_taxes_and_fees_eur": taxes_and_fees,
        "turnkey_total_eur": int(transfer["total_acquisition_eur"]),
        "estimated_monthly_60m_eur": int(financing["monthly_installment_eur"]),
        "suggested_topic_es": "Propuesta económica de compra",
        "courteous_message_es": courteous_message,
    }


SELLER_SMART_REPLY_INTENTS: dict[str, str] = {
    "accept": "Aceptación cordial",
    "counteroffer": "Contraoferta cordial",
    "schedule_visit": "Invitación a visita o prueba",
    "provide_details": "Confirmación de estado y revisiones",
}


def build_seller_smart_reply(
    *,
    listing: VehicleListing,
    sender_name: str,
    intent: str = "schedule_visit",
    counter_price_eur: int | None = None,
) -> dict[str, Any]:
    """
    Redacta 100 % en el servidor una respuesta comercial clara, educada y contextualizada
    para que el propietario conteste consultas o propuestas en un solo toque desde móvil o escritorio.
    """
    clean_intent = intent if intent in SELLER_SMART_REPLY_INTENTS else "schedule_visit"
    buyer_label = (sender_name or "interesado").strip()[:80]
    city_label = (listing.city or listing.province or "España").strip()
    listed_eur = max(250, int(listing.price_eur))

    effective_counter: int | None = None
    if clean_intent == "counteroffer":
        if counter_price_eur is not None and int(counter_price_eur) >= 250:
            effective_counter = int(counter_price_eur)
        else:
            # Ajuste orientativo de cortesía (-2,5 % redondeado a centena) calculado en servidor
            effective_counter = max(250, int(round((listed_eur * 0.975) / 100.0) * 100))

    km_fmt = f"{int(listing.mileage_km):,}".replace(",", ".")

    if clean_intent == "accept":
        reply_text = (
            f"Hola {buyer_label}, muchas gracias por tu interés en mi {listing.title}. "
            f"Me parece bien avanzar con las condiciones planteadas; el vehículo se encuentra en {city_label} "
            f"con {km_fmt} km y documentación lista para revisión y trámite. ¿Qué día te viene mejor para verlo?"
        )
    elif clean_intent == "counteroffer" and effective_counter is not None:
        reply_text = (
            f"Hola {buyer_label}, agradezco mucho tu propuesta por el {listing.title} ({listing.year}, {km_fmt} km). "
            f"Teniendo en cuenta su estado de conservación y mantenimiento al día, podría ajustar el precio a "
            f"{_fmt_eur_es(effective_counter)} para cerrar la operación con total transparencia en {city_label}. "
            f"Quedo a tu disposición si deseas concertar una visita."
        )
    elif clean_intent == "provide_details":
        reply_text = (
            f"Hola {buyer_label}, encantado de saludarte. Te confirmo que el {listing.title} ({listing.year}) "
            f"cuenta con {km_fmt} km reales, revisiones al día y se entrega libre de cargas en {city_label}. "
            f"Si necesitas algún dato concreto adicional o prefieres revisarlo en persona, indícamelo sin compromiso."
        )
    else:
        reply_text = (
            f"Hola {buyer_label}, gracias por escribirme respecto al {listing.title}. "
            f"El vehículo está disponible en {city_label} para que puedas revisarlo con calma o realizar una "
            f"videollamada previa. Indícame qué franja horaria te resulta más cómoda y lo cuadramos enseguida."
        )

    return {
        "intent": clean_intent,
        "intent_label_es": SELLER_SMART_REPLY_INTENTS[clean_intent],
        "counter_price_eur": effective_counter,
        "listed_price_eur": listed_eur,
        "reply_text_es": reply_text,
    }


def build_regional_transfer_matrix(
    *,
    price_eur: int,
    sale_mode: str = "private",
) -> dict[str, Any]:
    """Calcula en servidor la comparativa autonómica completa de transferencia e ITP."""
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
    clean_mode = sale_mode if sale_mode in ("private", "professional") else "private"

    raw_rows: list[dict[str, Any]] = []
    for reg_name in rates_map.keys():
        quote = calculate_vehicle_quote(
            price_eur=int(price_eur),
            region=str(reg_name),
            sale_mode=clean_mode,
            down_payment_pct=20,
            months=60,
        )["transfer"]
        raw_rows.append(
            {
                "region": str(reg_name),
                "itp_rate_pct": quote["itp_rate_pct"],
                "itp_tax_eur": quote["itp_tax_eur"],
                "dgt_fee_eur": quote["dgt_fee_eur"],
                "total_acquisition_eur": quote["total_acquisition_eur"],
            }
        )

    raw_rows.sort(key=lambda r: (r["total_acquisition_eur"], r["region"]))
    min_total = raw_rows[0]["total_acquisition_eur"] if raw_rows else int(price_eur)
    max_total = raw_rows[-1]["total_acquisition_eur"] if raw_rows else int(price_eur)

    enriched_rows = [
        {
            **row,
            "saving_vs_highest_eur": max(0, max_total - row["total_acquisition_eur"]),
            "is_lowest_tax": row["total_acquisition_eur"] == min_total,
        }
        for row in raw_rows
    ]

    return {
        "sale_mode": clean_mode,
        "lowest_region": enriched_rows[0]["region"] if enriched_rows else "Madrid",
        "highest_region": enriched_rows[-1]["region"] if enriched_rows else "Madrid",
        "max_regional_saving_eur": max(0, max_total - min_total),
        "regions": enriched_rows,
    }


def calculate_seller_net_proceeds(
    *,
    asking_price_eur: int,
    outstanding_loan_eur: int = 0,
    pre_sale_prep_eur: int = 0,
    region: str = "Madrid",
) -> dict[str, Any]:
    """Calcula en servidor cuánto importe limpio percibirá el vendedor y la cuota atractiva para el comprador."""
    clean_asking = max(500, min(5_000_000, int(asking_price_eur or 0)))
    clean_loan = max(0, min(5_000_000, int(outstanding_loan_eur or 0)))
    clean_prep = max(0, min(250_000, int(pre_sale_prep_eur or 0)))

    net_in_pocket_eur = clean_asking - clean_loan - clean_prep
    buyer_monthly_from_eur = compute_quick_monthly_from_eur(clean_asking)
    quote = calculate_vehicle_quote(
        price_eur=clean_asking,
        region=region or "Madrid",
        sale_mode="private",
        down_payment_pct=20,
        months=60,
    )
    buyer_turnkey_eur = int(quote["transfer"]["total_acquisition_eur"])
    clean_region = str(quote["transfer"]["region"])

    net_fmt = f"{net_in_pocket_eur:,}".replace(",", ".")
    if net_in_pocket_eur >= 0:
        if clean_loan > 0 or clean_prep > 0:
            summary_es = (
                f"Recibirás {net_fmt} € limpios tras cancelar préstamo/reserva pendiente y gastos previos de preparación. "
                f"En el catálogo tu vehículo se mostrará desde {buyer_monthly_from_eur:,} €/mes.".replace(",", ".")
            )
        else:
            summary_es = (
                f"Sin cargas financieras ni gastos previos declarados, percibirás {net_fmt} € íntegros en la operación "
                f"(precio llave en mano comprador en {clean_region}: {buyer_turnkey_eur:,} €).".replace(",", ".")
            )
    else:
        deficit_fmt = f"{abs(net_in_pocket_eur):,}".replace(",", ".")
        summary_es = (
            f"Atención: la deuda pendiente supera el precio de venta en {deficit_fmt} € ({net_fmt} €). "
            f"Deberás cubrir esa diferencia para levantar la reserva antes del cambio de titularidad."
        )

    return {
        "asking_price_eur": clean_asking,
        "outstanding_loan_eur": clean_loan,
        "pre_sale_prep_eur": clean_prep,
        "region": clean_region,
        "net_in_pocket_eur": net_in_pocket_eur,
        "buyer_monthly_from_eur": buyer_monthly_from_eur,
        "buyer_turnkey_eur": buyer_turnkey_eur,
        "has_loan_payoff": clean_loan > 0,
        "summary_es": summary_es,
    }


def evaluate_buyer_inspection_scorecard(
    *,
    listing: VehicleListing,
    checks: list[dict[str, Any]],
) -> dict[str, Any]:
    """Evalúa en servidor la lista de comprobación mecánica de visita y redacta consulta de seguimiento."""
    clean_checks: list[dict[str, str]] = []
    for item in (checks or [])[:20]:
        if not isinstance(item, dict):
            continue
        area = str(item.get("area") or "").strip()[:140]
        raw_status = str(item.get("status") or "pending").strip().lower()
        status_val = raw_status if raw_status in ("ok", "attention", "pending") else "pending"
        if area:
            clean_checks.append({"area": area, "status": status_val})

    total_points = max(1, len(clean_checks))
    ok_areas = [c["area"] for c in clean_checks if c["status"] == "ok"]
    attention_areas = [c["area"] for c in clean_checks if c["status"] == "attention"]
    pending_areas = [c["area"] for c in clean_checks if c["status"] == "pending"]

    checked_count = len(ok_areas) + len(attention_areas)
    completion_pct = int(round((checked_count / total_points) * 100))

    raw_score = ((len(ok_areas) * 100.0) + (len(attention_areas) * 45.0) + (len(pending_areas) * 30.0)) / total_points
    readiness_score_pct = max(25, min(100, int(round(raw_score))))

    if len(attention_areas) == 0 and len(pending_areas) == 0:
        verdict_level = "ready_to_close"
        verdict_title_es = "Unidad verificada para avanzar al cierre"
        recommended_next_step_es = (
            "Todos los puntos de la guía han quedado validados. Puedes avanzar a la propuesta económica o borrador bilateral."
        )
        followup_message_es = (
            f"Hola, he revisado los puntos clave de la ficha del {listing.title} y todo encaja con lo anunciado. "
            f"Quedo a disposición para concretar los pasos de reserva o compraventa."
        )
    elif len(attention_areas) > 0:
        verdict_level = "negotiate_adjustments"
        verdict_title_es = "Puntos con observación para aclarar antes de cerrar"
        recommended_next_step_es = (
            "Conviene aclarar con el propietario o ajustar en la negociación los apartados marcados con observación."
        )
        joined_att = ", ".join(attention_areas[:5])
        followup_message_es = (
            f"Hola, estoy interesado en el {listing.title}. Tras repasar la guía técnica de revisión, "
            f"me gustaría ampliar información o aclarar el estado de: {joined_att}. Muchas gracias."
        )
    else:
        verdict_level = "hold_until_verified"
        verdict_title_es = "Comprobaciones clave aún pendientes"
        recommended_next_step_es = (
            "Completa la verificación presencial o por videollamada de los puntos pendientes antes de entregar señal."
        )
        joined_pend = ", ".join(pending_areas[:5])
        followup_message_es = (
            f"Hola, antes de concertar el cierre del {listing.title}, ¿podríamos revisar juntos: {joined_pend}?"
        )

    return {
        "checked_count": checked_count,
        "total_points": len(clean_checks),
        "ok_count": len(ok_areas),
        "attention_count": len(attention_areas),
        "pending_count": len(pending_areas),
        "completion_pct": completion_pct,
        "readiness_score_pct": readiness_score_pct,
        "verdict_level": verdict_level,
        "verdict_title_es": verdict_title_es,
        "recommended_next_step_es": recommended_next_step_es,
        "followup_message_es": followup_message_es,
    }


def calculate_trip_and_energy_cost(
    *,
    listing: VehicleListing,
    trip_distance_km: int = 300,
    monthly_distance_km: int = 1200,
) -> dict[str, Any]:
    """Calcula en servidor el coste energético orientativo por trayecto e ida/vuelta y gasto mensual de uso."""
    clean_trip_km = max(10, min(5000, int(trip_distance_km or 300)))
    clean_monthly_km = max(50, min(15000, int(monthly_distance_km or 1200)))
    cat_slug = _norm_token(listing.category.slug)
    fuel_norm = _norm_token(listing.fuel_type)
    cv = max(15, int(listing.power_cv or 120))

    if "electric" in fuel_norm:
        kwh_per_100 = (9.5 if cat_slug == "motos" else 15.8) + min(7.5, cv / 120.0)
        unit_eur = 0.24  # media combinada recarga doméstica + pública
        cost_100_raw = kwh_per_100 * unit_eur
        cons_fmt = f"{kwh_per_100:.1f}".replace(".", ",")
        consumption_label_es = f"{cons_fmt} kWh/100 km"
        unit_price_label_es = "0,24 €/kWh media combinada"
    elif "hibrid" in fuel_norm:
        liters_per_100 = (3.8 if cat_slug == "motos" else 5.1) + min(3.8, cv / 150.0)
        unit_eur = 1.61
        cost_100_raw = liters_per_100 * unit_eur
        cons_fmt = f"{liters_per_100:.1f}".replace(".", ",")
        consumption_label_es = f"{cons_fmt} L/100 km"
        unit_price_label_es = "1,61 €/L orientativo"
    elif "diesel" in fuel_norm:
        liters_per_100 = 4.9 + min(3.6, cv / 140.0)
        unit_eur = 1.52
        cost_100_raw = liters_per_100 * unit_eur
        cons_fmt = f"{liters_per_100:.1f}".replace(".", ",")
        consumption_label_es = f"{cons_fmt} L/100 km"
        unit_price_label_es = "1,52 €/L orientativo"
    else:
        liters_per_100 = (4.4 if cat_slug == "motos" else 6.4) + min(5.4, cv / 115.0)
        unit_eur = 1.62
        cost_100_raw = liters_per_100 * unit_eur
        cons_fmt = f"{liters_per_100:.1f}".replace(".", ",")
        consumption_label_es = f"{cons_fmt} L/100 km"
        unit_price_label_es = "1,62 €/L orientativo"

    cost_per_100km_eur = max(1, int(round(cost_100_raw)))
    trip_one_way_eur = max(1, int(round((clean_trip_km / 100.0) * cost_100_raw)))
    trip_round_trip_eur = max(2, int(round(((clean_trip_km * 2) / 100.0) * cost_100_raw)))
    monthly_energy_eur = max(2, int(round((clean_monthly_km / 100.0) * cost_100_raw)))

    trip_km_fmt = f"{clean_trip_km:,}".replace(",", ".")
    summary_es = (
        f"Con un consumo orientativo de {consumption_label_es}, un trayecto de {trip_km_fmt} km supone aprox. "
        f"{trip_one_way_eur} € ({trip_round_trip_eur} € ida y vuelta)."
    )

    return {
        "consumption_label_es": consumption_label_es,
        "unit_price_label_es": unit_price_label_es,
        "cost_per_100km_eur": cost_per_100km_eur,
        "trip_distance_km": clean_trip_km,
        "trip_one_way_eur": trip_one_way_eur,
        "trip_round_trip_eur": trip_round_trip_eur,
        "monthly_distance_km": clean_monthly_km,
        "monthly_energy_eur": monthly_energy_eur,
        "summary_es": summary_es,
    }


def calculate_target_installment_plan(
    *,
    price_eur: int,
    target_monthly_eur: int,
    months: int = 60,
    extra_prepayment_eur: int = 0,
) -> dict[str, Any]:
    """
    Resuelve en servidor la entrada necesaria para alcanzar una cuota mensual objetivo
    y el ahorro real en intereses / meses al amortizar anticipadamente en el mes 12.
    """
    regional_cfg = get_published_section("regional")
    max_months = int(regional_cfg.get("max_financing_months", 96))
    clean_price = max(500, int(price_eur or 500))
    clean_target = max(50, int(target_monthly_eur or 350))
    clean_months = max(12, min(max_months, int(months or 60)))
    clean_prepay = max(0, min(clean_price, int(extra_prepayment_eur or 0)))

    tin_pct = float(regional_cfg.get("reference_tin_pct", 6.45))
    monthly_rate = (tin_pct / 100.0) / 12.0

    if monthly_rate <= 0:
        factor = 1.0 / clean_months
    else:
        factor = (monthly_rate * ((1.0 + monthly_rate) ** clean_months)) / (
            ((1.0 + monthly_rate) ** clean_months) - 1.0
        )

    affordable_principal = clean_target / factor
    required_down_payment_eur = max(0, min(clean_price, int(round(clean_price - affordable_principal))))
    required_down_payment_pct = round((required_down_payment_eur / clean_price) * 100.0, 1)
    recommended_slider_pct = max(0, min(70, int(round(required_down_payment_pct / 5.0) * 5)))
    feasible = required_down_payment_pct <= 70.0

    sim_quote = calculate_vehicle_quote(
        price_eur=clean_price,
        down_payment_pct=recommended_slider_pct,
        months=clean_months,
    )
    resulting_monthly_eur = int(sim_quote["financing"]["monthly_installment_eur"])
    base_principal = float(sim_quote["financing"]["principal_eur"])
    base_installment = max(1.0, float(resulting_monthly_eur))

    interest_saved = 0
    months_reduced = 0
    if clean_prepay > 0 and base_principal > 0 and resulting_monthly_eur > 0:
        # Simulación mes a mes sin amortización extra vs. amortizando en el mes 12 reduciendo plazo
        bal_std = base_principal
        int_std = 0.0
        m_std = 0
        while bal_std > 0.5 and m_std < clean_months + 12:
            m_std += 1
            i_m = bal_std * monthly_rate
            int_std += i_m
            pay = min(bal_std + i_m, base_installment)
            bal_std = max(0.0, bal_std + i_m - pay)

        bal_pre = base_principal
        int_pre = 0.0
        m_pre = 0
        while bal_pre > 0.5 and m_pre < clean_months + 12:
            m_pre += 1
            i_m = bal_pre * monthly_rate
            int_pre += i_m
            pay = min(bal_pre + i_m, base_installment)
            bal_pre = max(0.0, bal_pre + i_m - pay)
            if m_pre == 12 and bal_pre > 0:
                bal_pre = max(0.0, bal_pre - float(clean_prepay))

        interest_saved = max(0, int(round(int_std - int_pre)))
        months_reduced = max(0, m_std - m_pre)

    req_fmt = f"{required_down_payment_eur:,}".replace(",", ".")
    tgt_fmt = f"{clean_target:,}".replace(",", ".")
    if feasible:
        summary_es = (
            f"Para situar tu cuota en torno a {tgt_fmt} €/mes a {clean_months} meses necesitas una entrada "
            f"aproximada de {req_fmt} € ({recommended_slider_pct} % en el selector)."
        )
    else:
        summary_es = (
            f"Alcanzar {tgt_fmt} €/mes exigiría aportar {req_fmt} € ({required_down_payment_pct} % del precio). "
            f"Prueba a ampliar el plazo de financiación o ajustar la cuota objetivo."
        )

    return {
        "feasible": feasible,
        "target_monthly_eur": clean_target,
        "months": clean_months,
        "required_down_payment_eur": required_down_payment_eur,
        "required_down_payment_pct": required_down_payment_pct,
        "recommended_slider_pct": recommended_slider_pct,
        "resulting_monthly_eur": resulting_monthly_eur,
        "extra_prepayment_eur": clean_prepay,
        "interest_saved_with_prepayment_eur": interest_saved,
        "months_reduced_with_prepayment": months_reduced,
        "summary_es": summary_es,
    }


def compute_price_evolution_summary(
    *,
    current_price_eur: int,
    history_entries: list[Any],
) -> dict[str, Any]:
    """Resume 100 % en servidor el historial verificado de variaciones de precio del vehículo."""
    curr = max(0, int(current_price_eur or 0))
    if not history_entries:
        return {
            "has_history": False,
            "events_count": 0,
            "initial_price_eur": curr,
            "current_price_eur": curr,
            "net_change_eur": 0,
            "total_drop_eur": 0,
            "total_drop_pct": 0.0,
            "trend": "stable",
            "headline_es": "Precio estable desde su publicación",
            "events": [],
        }

    # history_entries llega ordenado de más reciente a más antiguo (Meta.ordering = ['-created_at', '-id'])
    ordered = sorted(
        list(history_entries),
        key=lambda item: (
            getattr(item, "created_at", None) or 0,
            getattr(item, "id", 0) or 0,
        ),
        reverse=True,
    )
    oldest = ordered[-1]
    initial_price = max(1, int(getattr(oldest, "previous_price_eur", curr) or curr))
    net_change = curr - initial_price

    if net_change < 0:
        total_drop = abs(net_change)
        total_drop_pct = round((total_drop / initial_price) * 100.0, 1)
        trend = "dropped"
        drop_fmt = f"{total_drop:,}".replace(",", ".")
        pct_fmt = f"{total_drop_pct:.1f}".replace(".", ",")
        headline_es = f"Rebaja acumulada verificada de {drop_fmt} € (-{pct_fmt} %)"
    elif net_change > 0:
        total_drop = 0
        total_drop_pct = 0.0
        trend = "increased"
        inc_fmt = f"{net_change:,}".replace(",", ".")
        headline_es = f"Actualización acumulada de +{inc_fmt} € sobre el importe inicial"
    else:
        total_drop = 0
        total_drop_pct = 0.0
        trend = "stable"
        headline_es = "Importe equivalente al de salida tras revisiones previas"

    events_out: list[dict[str, Any]] = []
    for item in ordered[:5]:
        prev_p = max(1, int(getattr(item, "previous_price_eur", curr) or curr))
        new_p = max(0, int(getattr(item, "new_price_eur", curr) or curr))
        delta = new_p - prev_p
        delta_pct = round((delta / prev_p) * 100.0, 1)
        pct_str = f"{delta_pct:.1f}".replace(".", ",")
        if delta < 0:
            direction = "down"
            d_fmt = f"{abs(delta):,}".replace(",", ".")
            label_es = f"-{d_fmt} € ({pct_str} %)"
        elif delta > 0:
            direction = "up"
            d_fmt = f"{delta:,}".replace(",", ".")
            label_es = f"+{d_fmt} € (+{pct_str} %)"
        else:
            direction = "flat"
            label_es = "Sin variación"
        created_val = getattr(item, "created_at", None)
        events_out.append(
            {
                "previous_price_eur": prev_p,
                "new_price_eur": new_p,
                "delta_eur": delta,
                "delta_pct": delta_pct,
                "direction": direction,
                "label_es": label_es,
                "created_at": created_val.isoformat() if hasattr(created_val, "isoformat") else str(created_val or ""),
            }
        )

    return {
        "has_history": True,
        "events_count": len(ordered),
        "initial_price_eur": initial_price,
        "current_price_eur": curr,
        "net_change_eur": net_change,
        "total_drop_eur": total_drop,
        "total_drop_pct": total_drop_pct,
        "trend": trend,
        "headline_es": headline_es,
        "events": events_out,
    }



















