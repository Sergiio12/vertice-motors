"""
Motores 100 % Backend de cálculo fiscal/financiero exacto y matriz de comparación técnica.
El frontend jamás realiza operaciones financieras, tributarias ni de ranking comercial por su cuenta.
"""
from __future__ import annotations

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
