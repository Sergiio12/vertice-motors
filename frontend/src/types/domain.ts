export interface HeaderLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface PublicConfigPayload {
  version: number;
  isPreview: boolean;
  sections: {
    visual_identity: {
      brand_name: string;
      brand_monogram: string;
      brand_tagline: string;
      logo_primary_url: string;
      logo_alt_url: string;
      favicon_url: string;
      theme_mode: "dark" | "light";
      allow_user_theme_toggle: boolean;
      bg_primary: string;
      bg_surface: string;
      bg_elevated: string;
      brand_forest: string;
      brand_accent: string;
      text_on_accent: string;
      text_primary: string;
      text_secondary: string;
      border_subtle: string;
      status_success: string;
      status_warning: string;
      status_danger: string;
      font_display: string;
      font_body: string;
      font_mono: string;
      radius_profile: "sharp" | "precision" | "soft" | "pill";
      button_style?: "solid" | "outline" | "pill";
      border_style?: "subtle" | "defined" | "none";
      shadow_style?: "none" | "soft" | "deep";
      container_width?: "compact" | "standard" | "wide";
      card_density: string;
      ui_labels: Record<string, string>;
    };
    homepage: {
      hero_title: string;
      hero_subtitle: string;
      simple_hero_title?: string;
      simple_hero_subtitle?: string;
      hero_image_url: string;
      hero_primary_cta_label: string;
      hero_primary_cta_href: string;
      hero_secondary_cta_label: string;
      hero_secondary_cta_href: string;
      show_quick_search: boolean;
      featured_section_title?: string;
      featured_section_subtitle?: string;
      promo_banner_enabled: boolean;
      promo_banner_title: string;
      promo_banner_body: string;
      promo_banner_cta_label: string;
      promo_banner_cta_href: string;
      sections_order: string[];
      sections_visibility: Record<string, boolean>;
    };
    content_pages: {
      announcement_enabled: boolean;
      announcement_text: string;
      header_links: HeaderLink[];
      footer_links: HeaderLink[];
      corporate_info: {
        legal_entity_placeholder: string;
        contact_email: string;
        contact_phone: string;
        headquarters_address: string;
        business_hours: string;
      };
    };
    catalog_schema: {
      allowed_fuel_types: { value: string; label: string }[];
      allowed_transmissions: { value: string; label: string }[];
      commercial_tags: string[];
      sort_options: { value: string; label: string }[];
      default_sort: string;
      default_page_size: number;
      show_sold_in_catalog: boolean;
    };
    forms_workflows: {
      registration_require_phone: boolean;
      allow_seller_self_registration: boolean;
      listing_min_description_chars: number;
      listing_require_city: boolean;
      listing_require_year: boolean;
      contact_require_phone: boolean;
      contact_max_message_chars: number;
      contact_topics: string[];
    };
    modules_features: Record<string, boolean>;
    seo: {
      site_title_template: string;
      default_meta_description: string;
      og_image_url: string;
      allow_public_indexing: boolean;
      enable_vehicle_jsonld: boolean;
      disallow_private_routes_indexing: boolean;
    };
    regional: {
      default_locale: string;
      supported_locales: string[];
      currency_code: string;
      currency_symbol: string;
      supported_currencies: string[];
      distance_unit: string;
      power_unit: string;
      date_format: string;
      timezone_display: string;
      default_phone_prefix: string;
      market_country: string;
      dgt_transfer_fee_eur?: number;
      reference_tin_pct?: number;
      opening_fee_pct?: number;
      max_financing_months?: number;
      transfer_tax_rates_by_region?: Record<string, number>;
    };
    operational_public: {
      maintenance_banner_active: boolean;
      maintenance_message: string;
      read_only_marketplace: boolean;
      max_photos_per_listing: number;
      max_upload_size_mb: number;
    };
  };
}

export interface UserProfile {
  public_id: string;
  email: string;
  full_name: string;
  phone: string;
  city: string;
  seller_type: "private" | "professional";
  company_name: string;
  role_slug: string;
  role_name: string;
  account_status: string;
  sanction_reason?: string;
  sanctioned_at?: string | null;
  email_verified: boolean;
  mfa_enabled: boolean;
  requires_mfa: boolean;
  marketing_opt_in: boolean;
  permissions: string[];
  active_sessions_count?: number;
  published_listings_count?: number;
  created_at: string;
}

export interface AdminReportsSummary {
  total_count: number;
  open_count: number;
  high_priority_open_count: number;
  resolved_count: number;
  quarantined_listings_count: number;
  auto_quarantine_threshold: number;
}

export interface AdminUsersGovernanceSummary {
  total_accounts: number;
  admin_count: number;
  user_count: number;
  suspended_count: number;
  mfa_enabled_count: number;
  mfa_adoption_pct: number;
  active_sessions_count: number;
}

export interface AdminModerationTriageSummary {
  visible_count: number;
  ready_to_publish_count: number;
  needs_attention_count: number;
  price_anomaly_count: number;
  featured_count: number;
}

export interface VehicleCategory {
  id: number;
  slug: string;
  name: string;
  singular_name: string;
  description: string;
  is_active: boolean;
  display_order: number;
}

export interface Brand {
  id: number;
  slug: string;
  name: string;
  country_origin: string;
  category_slugs: string[];
  is_active: boolean;
  published_listings_count?: number;
}

export interface AdminCmsGovernanceSummary {
  total_pages: number;
  published_pages_count: number;
  hidden_pages_count: number;
  protected_legal_count: number;
  visible_faqs_count: number;
}

export interface SellerListingTraction {
  favorites_count: number;
  inquiries_count: number;
  unanswered_inquiries_count: number;
  appointments_count: number;
  days_on_market: number | null;
}

export interface DynamicAttributeDef {
  id: number;
  category_slug: string;
  category_name?: string;
  key: string;
  label: string;
  field_type: "text" | "number" | "select" | "boolean";
  field_type_label?: string;
  unit: string;
  options: string[];
  is_required: boolean;
  is_filterable: boolean;
  min_value: number | null;
  max_value: number | null;
  display_order: number;
  is_active: boolean;
}

export interface CatalogMetadata {
  categories: VehicleCategory[];
  brands: Brand[];
  models: {
    id: number;
    slug: string;
    name: string;
    brand_slug: string;
    category_slug: string;
    default_body_style: string;
  }[];
  dynamicAttributes: DynamicAttributeDef[];
}

export interface ListingImage {
  id: number;
  image_url: string;
  alt_text: string;
  width: number;
  height: number;
  display_order: number;
}

export interface ListingPriceHistoryItem {
  previous_price_eur: number;
  new_price_eur: number;
  created_at: string;
}

export interface MarketPriceIndicator {
  tier: "great_deal" | "good_price" | "fair_price" | "premium_spec" | "market_fair" | "collector_spec" | string;
  label: string;
  reference_eur: number;
  deviation_pct: number;
  explanation_es: string;
}

export interface CatalogPulseResponse {
  published_total: number;
  dgt_eco_zero_count: number;
  min_monthly_from_eur: number | null;
  recent_price_drops_count: number;
  price_drop_highlights: {
    slug: string;
    title: string;
    brand_name: string;
    previous_price_eur: number;
    new_price_eur: number;
    drop_eur: number;
  }[];
  categories_summary: {
    slug: string;
    name: string;
    published_count: number;
    from_price_eur: number | null;
  }[];
}

export interface SellerDashboardSummaryResponse {
  published_count: number;
  pending_moderation_count: number;
  draft_count: number;
  sold_count: number;
  total_portfolio_eur: number;
  favorites_received_count: number;
  unanswered_inquiries_count: number;
  pending_appointments_count: number;
  action_tips_es: string[];
}

export interface PriceEvolutionEvent {
  previous_price_eur: number;
  new_price_eur: number;
  delta_eur: number;
  delta_pct: number;
  direction: "down" | "up" | "flat";
  label_es: string;
  created_at: string;
}

export interface PriceEvolutionSummary {
  has_history: boolean;
  events_count: number;
  initial_price_eur: number;
  current_price_eur: number;
  net_change_eur: number;
  total_drop_eur: number;
  total_drop_pct: number;
  trend: "dropped" | "stable" | "increased";
  headline_es: string;
  events: PriceEvolutionEvent[];
}

export interface PriceDropHighlightItem {
  slug: string;
  title: string;
  brand_name: string;
  city?: string;
  previous_price_eur: number;
  new_price_eur: number;
  drop_eur: number;
  drop_pct: number;
  monthly_from_eur?: number;
}

export interface SellerInquiriesSummary {
  total_count: number;
  pending_count: number;
  answered_count: number;
  response_rate_pct: number;
  avg_response_minutes: number | null;
  status_label_es: string;
}

export interface BuyerInquiriesSummary {
  total_count: number;
  answered_count: number;
  awaiting_reply_count: number;
}

export interface AppointmentsSummary {
  total_count: number;
  pending_count: number;
  confirmed_count: number;
  cancelled_count: number;
}

export interface VehicleListing {
  public_id: string;
  slug: string;
  title: string;
  category_slug: string;
  category_name: string;
  brand_name: string;
  brand_slug: string;
  model_name: string;
  version_label?: string;
  condition_label?: string;
  year: number;
  price_eur: number;
  monthly_from_eur?: number;
  has_recent_price_drop?: boolean;
  price_indicator?: MarketPriceIndicator;
  affinity_reason_es?: string;
  comparison_delta?: {
    price_diff_eur: number;
    monthly_diff_eur: number;
    delta_badge_es: string;
  };
  match_score_pct?: number;
  match_reasons_es?: string[];
  mileage_km: number;
  power_cv: number;
  fuel_type: string;
  transmission: string;
  consumption_label_es?: string;
  color?: string;
  province: string;
  city: string;
  location_label_es?: string;
  distance_km_from_origin?: number | null;
  description?: string;
  commercial_tags: string[];
  equipment_preview?: string[];
  equipment_list?: string[];
  dynamic_attributes: Record<string, string | number | boolean | string[]>;
  environmental_badge?: {
    code: string;
    label: string;
    zbe_summary: string;
  };
  primary_image: string;
  gallery_preview_urls?: string[];
  image_count?: number;
  cover_image_url?: string;
  photo_count?: number;
  seller_badge_es?: string;
  moderation_readiness_es?: string;
  moderation_hints_es?: string[];
  price_triage?: {
    tier: string;
    label_es: string;
    reference_eur: number;
    deviation_pct: number;
    is_anomalous: boolean;
    anomaly_warning_es: string;
  };
  quick_review_templates_es?: string[];
  seller_traction?: SellerListingTraction;
  images?: ListingImage[];
  price_history?: ListingPriceHistoryItem[];
  price_evolution_summary?: PriceEvolutionSummary;
  is_featured: boolean;
  status: string;
  status_label?: string;
  allowed_actions?: string[];
  is_favorited: boolean;
  is_owner?: boolean;
  viewer_has_inquired?: boolean;
  moderation_notes?: string;
  seller?: {
    display_name: string;
    seller_type: "private" | "professional";
    city: string;
    member_since_year?: number;
    published_listings_count?: number;
    sold_listings_count?: number;
    response_rate_pct?: number | null;
    response_badge_es?: string;
  };
  published_at: string | null;
}

export interface HomeCuratedResponse {
  summary: {
    published_total: number;
    dgt_eco_zero_count: number;
    min_monthly_from_eur: number;
    brands_active_count: number;
  };
  featured_vehicles: VehicleListing[];
  latest_arrivals: VehicleListing[];
  exclusive_opportunities: VehicleListing[];
  most_searched_brands: {
    slug: string;
    name: string;
    country_origin: string;
    published_count: number;
    min_price_eur: number;
  }[];
  sports_vehicles: VehicleListing[];
  premium_suvs: VehicleListing[];
  executive_sedans: VehicleListing[];
  hybrid_electric_vehicles: VehicleListing[];
  editorial_selection: {
    vehicle: VehicleListing;
    curatorial_headline_es: string;
    curatorial_note_es: string;
  } | null;
}

export interface PaginatedResponse<T> {
  count: number;
  total_pages: number;
  current_page: number;
  page_size: number;
  next: string | null;
  previous: string | null;
  results: T[];
  facets?: {
    by_category: Record<string, number>;
    by_fuel_type: Record<string, number>;
    by_transmission: Record<string, number>;
    by_province: Record<string, number>;
    avg_mileage_km?: number;
    eco_zero_count?: number;
    eco_zero_pct?: number;
    price_range: { min_eur: number; avg_eur?: number; max_eur: number };
  };
}

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
  category: string;
  display_order: number;
  is_visible: boolean;
}

export interface CmsContentBlock {
  type: "heading" | "bullet_list" | "paragraph";
  text?: string;
  items?: string[];
}

export interface PublicPageData {
  id: number;
  slug: string;
  title: string;
  summary: string;
  body_markdown: string;
  content_blocks?: CmsContentBlock[];
  reading_time_label_es?: string;
  meta_title?: string;
  meta_description?: string;
  is_published: boolean;
  is_indexable?: boolean;
  updated_at: string;
}

export interface ServerVehicleQuoteResponse {
  regions_available: string[];
  terms_available_months: number[];
  terms_labeled?: { months: number; label_es: string }[];
  transfer: {
    price_eur: number;
    region: string;
    sale_mode: "private" | "professional";
    itp_rate_pct: number;
    estimated_tax_base_eur: number;
    itp_tax_eur: number;
    dgt_fee_eur: number;
    total_acquisition_eur: number;
  };
  financing: {
    price_eur: number;
    down_payment_pct: number;
    down_payment_eur: number;
    principal_eur: number;
    months: number;
    tin_pct: number;
    tae_pct: number;
    opening_fee_pct: number;
    opening_fee_eur: number;
    monthly_installment_eur: number;
    total_interest_eur: number;
    total_owed_eur: number;
    composition_shares_pct?: {
      down_payment_share_pct: number;
      principal_share_pct: number;
      interest_and_fees_share_pct: number;
    };
  };
}

export interface RegionalTransferMatrixResponse {
  sale_mode: "private" | "professional";
  lowest_region: string;
  highest_region: string;
  max_regional_saving_eur: number;
  regions: {
    region: string;
    itp_rate_pct: number;
    itp_tax_eur: number;
    dgt_fee_eur: number;
    total_acquisition_eur: number;
    saving_vs_highest_eur: number;
    is_lowest_tax: boolean;
  }[];
}

export interface ServerComparisonResponse {
  vehicles: VehicleListing[];
  remaining_slots?: number;
  profile?: {
    region: string;
    annual_km: number;
    horizon_years: number;
  };
  highlights: {
    best_price_public_id: string | null;
    best_turnkey_public_id?: string | null;
    best_horizon_outlay_public_id?: string | null;
    lowest_mileage_public_id: string | null;
    highest_power_public_id: string | null;
    newest_year_public_id: string | null;
    lowest_monthly_public_id?: string | null;
    lowest_tco_public_id?: string | null;
    price_per_cv_eur: Record<string, number>;
    turnkey_price_eur?: Record<string, number>;
    annual_tco_eur?: Record<string, number>;
    horizon_total_outlay_eur?: Record<string, number>;
    differential_equipment?: Record<string, string[]>;
    verdict_es?: string;
  };
}

export interface VehicleAdvisorResponse {
  usage_profile: "ciudad_diario" | "viajes_familia" | "deportivo_pasion" | "movilidad_agil_moto";
  payment_mode: "monthly" | "cash";
  effective_max_vehicle_price_eur: number;
  needs_zbe_access: boolean;
  advisor_summary_es: string;
  results: VehicleListing[];
}

export interface ValuationEstimateResponse {
  min_recommended_eur: number;
  ideal_recommended_eur: number;
  max_recommended_eur: number;
  suggested_title: string;
  environmental_badge: {
    code: string;
    label: string;
    zbe_summary: string;
  };
  comparable_count: number;
  explanation_es: string;
}

export interface SafePurchaseDossierResponse {
  vehicle: {
    slug: string;
    title: string;
    brand_name: string;
    model_name: string;
    year: number;
    mileage_km: number;
    power_cv: number;
    city: string;
    province: string;
    price_eur: number;
  };
  environmental_badge: {
    code: string;
    label: string;
    zbe_summary: string;
  };
  quote: ServerVehicleQuoteResponse;
  buyer_checklist: {
    step: number;
    title: string;
    detail: string;
  }[];
}

export interface AffordabilityBudgetResponse {
  max_monthly_eur: number;
  down_payment_eur: number;
  months: number;
  region: string;
  sale_mode: string;
  max_financed_principal_eur: number;
  max_total_budget_eur: number;
  max_vehicle_price_eur: number;
  estimated_transfer_eur: number;
  reference_tin_pct: number;
  effective_tae_pct: number;
  matching_vehicles_count: number;
  recommended_listings: VehicleListing[];
  summary_es: string;
}

export interface AnnualOwnershipCostResponse {
  annual_km: number;
  environmental_badge: {
    code: string;
    label: string;
    zbe_summary: string;
  };
  energy_annual_eur: number;
  municipal_tax_ivtm_eur: number;
  maintenance_and_tires_eur: number;
  itv_annual_eur: number;
  itv_schedule_es: string;
  total_annual_eur: number;
  total_monthly_eur: number;
  breakdown: {
    concept: string;
    annual_eur: number;
    detail: string;
  }[];
}

export interface TradeInUpgradeQuoteResponse {
  target_vehicle_title: string;
  target_total_acquisition_eur: number;
  trade_in: {
    suggested_description: string;
    environmental_badge: {
      code: string;
      label: string;
      zbe_summary: string;
    };
    min_allowance_eur: number;
    recommended_allowance_eur: number;
    max_allowance_eur: number;
  };
  net_difference_eur: number;
  financing_on_balance: {
    months: number;
    monthly_installment_eur: number;
    opening_fee_eur: number;
    tin_pct: number;
    tae_pct: number;
  };
  summary_es: string;
}

export interface VehicleInspectionGuideResponse {
  vehicle_slug: string;
  vehicle_title: string;
  powertrain_summary_es: string;
  inspection_points: {
    area: string;
    what_to_look_for_es: string;
    why_it_matters_es: string;
  }[];
  suggested_questions_es: string[];
}

export interface AvailableAppointmentSlot {
  datetime_local: string;
  label_es: string;
}

export interface SmartSearchResponse {
  query_es: string;
  understood_filters: Record<string, string | number | boolean>;
  catalog_params: Record<string, string | number>;
  detected_chips: string[];
  interpretation_es: string;
  results: VehicleListing[];
}

export interface FinancingTermScenario {
  months: number;
  badge_es: string;
  tip_es: string;
  down_payment_eur: number;
  principal_eur: number;
  monthly_installment_eur: number;
  tae_pct: number;
  tin_pct: number;
  total_cost_of_credit_eur: number;
  total_owed_eur: number;
}

export interface FinancingScenariosResponse {
  price_eur: number;
  down_payment_pct: number;
  scenarios: FinancingTermScenario[];
}

export interface SellerListingQualityScore {
  listing_public_id: string;
  listing_title: string;
  score_pct: number;
  grade_label_es: string;
  completed_strengths_es: string[];
  next_improvements_es: string[];
}

export interface ListingSummarySheet {
  filename: string;
  vehicle_title: string;
  plain_text_summary_es: string;
  highlights: {
    price_eur: number;
    total_key_in_hand_eur: number;
    monthly_from_eur: number;
    annual_tco_eur: number;
    dgt_label: string;
  };
}

export interface CashVsFinancingResponse {
  region: string;
  sale_mode: string;
  cash_option: {
    label_es: string;
    vehicle_price_eur: number;
    taxes_and_dgt_eur: number;
    initial_outlay_eur: number;
    total_outlay_eur: number;
    summary_es: string;
  };
  financed_option: {
    label_es: string;
    down_payment_pct: number;
    down_payment_eur: number;
    opening_fee_eur: number;
    taxes_and_dgt_eur: number;
    initial_outlay_eur: number;
    months: number;
    monthly_installment_eur: number;
    tin_pct: number;
    tae_pct: number;
    total_interest_eur: number;
    total_outlay_eur: number;
    summary_es: string;
  };
  extra_financing_cost_eur: number;
  liquidity_preserved_day_one_eur: number;
  recommendation_es: string;
}

export interface SellerPriceImpactSimulation {
  listing_public_id: string;
  current_price_eur: number;
  simulated_price_eur: number;
  delta_eur: number;
  delta_pct: number;
  current_market_indicator: MarketPriceIndicator;
  new_market_indicator: MarketPriceIndicator;
  buyer_monthly_from_eur: number;
  qualifies_for_homepage_drop_spotlight: boolean;
  plain_explanation_es: string;
}

export interface PersonalEconomyCheckResponse {
  tier: "comfortable" | "reasonable" | "demanding";
  label_es: string;
  monthly_installment_eur: number;
  monthly_running_cost_eur: number;
  total_monthly_impact_eur: number;
  income_effort_pct: number;
  transfer_taxes_eur: number;
  recommended_down_payment_eur: number;
  plain_verdict_es: string;
}

export interface ZbeMobilityCheckResponse {
  city: string;
  badge_code: string;
  badge_label_es: string;
  access_status: "libre_total" | "permitido_bonificado" | "permitido_condicionado" | "restringido_zbe";
  verdict_title_es: string;
  explanation_es: string;
  ser_parking_discount_pct: number;
  ivtm_tax_discount_pct: number;
  parks_on_street: boolean;
  estimated_annual_urban_saving_eur: number;
}








