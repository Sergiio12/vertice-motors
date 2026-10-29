/**
 * Diccionario de etiquetas en español claro para administradores sin conocimientos técnicos ni de programación.
 */
export const ADMIN_FIELD_LABELS_ES: Record<string, string> = {
  // Identidad visual
  brand_name: "Nombre comercial de la tienda",
  brand_monogram: "Siglas del logotipo (2-3 letras)",
  brand_tagline: "Lema comercial de acompañamiento",
  logo_primary_url: "Dirección de la imagen del logotipo principal",
  logo_alt_url: "Dirección del logotipo alternativo",
  favicon_url: "Icono de pestaña del navegador (favicon)",
  theme_mode: "Aspecto visual predeterminado",
  allow_user_theme_toggle: "Permitir al visitante alternar entre modo oscuro y claro",
  bg_primary: "Color de fondo principal de la página",
  bg_surface: "Color de paneles y tarjetas",
  bg_elevated: "Color de recuadros destacados",
  brand_forest: "Color verde corporativo de apoyo",
  brand_accent: "Color principal de botones y llamadas a la acción",
  text_on_accent: "Color del texto dentro de los botones principales",
  text_primary: "Color de titulares y textos principales",
  text_secondary: "Color de textos secundarios y descripciones",
  border_subtle: "Color de líneas divisorias y bordes",
  status_success: "Color para mensajes de confirmación",
  status_warning: "Color para avisos preventivos",
  status_danger: "Color para alertas de error",
  font_display: "Tipografía de titulares",
  font_body: "Tipografía de textos y lectura",
  font_mono: "Tipografía numérica para precios y datos técnicos",
  radius_profile: "Estilo de esquinas de botones y tarjetas",
  card_density: "Espaciado visual de las fichas",
  ui_labels: "Textos personalizados de botones y buscadores",

  // Portada
  hero_title: "Titular principal de bienvenida en portada",
  hero_subtitle: "Subtítulo explicativo de portada",
  hero_image_url: "Fotografía destacada de la portada",
  hero_primary_cta_label: "Texto del botón principal de portada",
  hero_primary_cta_href: "Destino del botón principal de portada",
  hero_secondary_cta_label: "Texto del segundo botón de portada",
  hero_secondary_cta_href: "Destino del segundo botón de portada",
  show_quick_search: "Mostrar buscador rápido de vehículos en portada",
  promo_banner_enabled: "Mostrar franja destacada promocional",
  promo_banner_title: "Título de la franja promocional",
  promo_banner_body: "Texto descriptivo de la franja promocional",
  promo_banner_cta_label: "Texto del botón promocional",
  promo_banner_cta_href: "Destino del botón promocional",
  sections_order: "Orden de aparición de los bloques de portada",
  sections_visibility: "Bloques visibles en la página de inicio",

  // Contenido y navegación
  announcement_enabled: "Mostrar aviso informativo superior en toda la web",
  announcement_text: "Mensaje del aviso superior",
  header_links: "Enlaces del menú superior",
  footer_links: "Enlaces informativos y legales del pie de página",
  corporate_info: "Datos de contacto y atención al cliente",
  legal_entity_placeholder: "Denominación social o titular del negocio",
  contact_email: "Correo electrónico de atención al público",
  contact_phone: "Teléfono de atención al cliente",
  headquarters_address: "Dirección física de exposición u oficinas",
  business_hours: "Horario comercial de atención",

  // Catálogo
  allowed_fuel_types: "Tipos de combustible o energía admitidos",
  allowed_transmissions: "Tipos de cambio de marchas admitidos",
  commercial_tags: "Etiquetas de confianza seleccionables en los anuncios",
  sort_options: "Opciones para ordenar resultados en el catálogo",
  default_sort: "Orden predeterminado del catálogo",
  default_page_size: "Número de vehículos mostrados por página",
  show_sold_in_catalog: "Mantener visibles los vehículos ya vendidos con distintivo",

  // Formularios y flujos
  registration_require_phone: "Pedir teléfono obligatorio al crear cuenta",
  allow_seller_self_registration: "Permitir que particulares y profesionales se registren para vender",
  listing_min_description_chars: "Longitud mínima de la descripción del vehículo (caracteres)",
  listing_require_city: "Exigir indicar localidad del vehículo",
  listing_require_year: "Exigir indicar año de matriculación",
  contact_require_phone: "Exigir teléfono al enviar una consulta al vendedor",
  contact_max_message_chars: "Longitud máxima de las consultas a vendedores",
  contact_topics: "Asuntos disponibles al escribir a un vendedor",

  // Módulos funcionales
  catalog_public: "Catálogo público abierto a visitantes",
  user_registration: "Registro de nuevas cuentas de clientes",
  user_listing_publication: "Publicación de vehículos por vendedores",
  prior_moderation: "Revisar y aprobar cada anuncio antes de que sea público",
  favorites: "Lista privada de vehículos favoritos",
  vehicle_comparison: "Comparador visual de hasta 3 vehículos",
  seller_contact: "Formulario de contacto con el vendedor",
  featured_vehicles: "Sección de vehículos destacados en portada",
  saved_searches: "Alertas automáticas de búsquedas guardadas",
  notifications_center: "Buzón interno de avisos y bajadas de precio",
  transfer_cost_calculator: "Calculadora oficial de cambio de nombre e impuestos",
  dealer_directory: "Directorio público de concesionarios verificados",
  appointment_booking: "Reserva online de citas presenciales o por videollamada",
  financing_simulator: "Simulador orientativo de cuota mensual y TAE",
  abuse_reporting: "Botón ciudadano para avisar de anuncios sospechosos",

  // Usuarios, seguridad y operativa
  max_active_listings_seller: "Máximo de anuncios activos por vendedor particular",
  max_active_listings_dealer: "Máximo de anuncios activos por concesionario profesional",
  session_lifetime_hours: "Duración máxima de la sesión abierta (horas)",
  reauth_window_minutes: "Minutos de validez tras confirmar contraseña en acciones sensibles",
  login_rate_limit_per_15m: "Intentos máximos de acceso cada 15 minutos",
  contact_rate_limit_per_15m: "Consultas máximas enviables cada 15 minutos",
  maintenance_banner_active: "Activar aviso de mantenimiento programado",
  maintenance_message: "Texto del aviso de mantenimiento",
  read_only_marketplace: "Modo solo lectura (pausa temporalmente nuevas altas y envíos)",
  max_photos_per_listing: "Máximo de fotografías permitidas por vehículo",
  max_upload_size_mb: "Peso máximo por fotografía subida (MB)",

  // Regional, fiscal y SEO
  default_locale: "Idioma principal",
  supported_locales: "Idiomas habilitados",
  currency_code: "Moneda oficial",
  currency_symbol: "Símbolo monetario",
  supported_currencies: "Monedas admitidas",
  distance_unit: "Unidad de kilometraje",
  power_unit: "Unidad de potencia del motor",
  date_format: "Formato de fecha",
  timezone_display: "Zona horaria comercial",
  default_phone_prefix: "Prefijo telefónico por defecto",
  market_country: "País principal de operación",
  dgt_transfer_fee_eur: "Tasa oficial de cambio de titularidad en DGT (€)",
  reference_tin_pct: "Tipo de interés nominal orientativo TIN (%)",
  opening_fee_pct: "Comisión de apertura orientativa (%)",
  max_financing_months: "Plazo máximo de financiación ofrecido (meses)",
  transfer_tax_rates_by_region: "Porcentaje de impuesto autonómico (ITP) por Comunidad Autónoma",
  site_title_template: "Formato del título en buscadores (Google)",
  default_meta_description: "Descripción resumen para buscadores",
  og_image_url: "Imagen al compartir enlaces por redes o mensajería",
  allow_public_indexing: "Permitir aparición de la tienda en Google y buscadores",
  enable_vehicle_jsonld: "Activar ficha enriquecida de vehículos para buscadores",
  disallow_private_routes_indexing: "Ocultar paneles privados a los buscadores",

  // Secciones de portada
  hero: "Cabecera principal y buscador rápido",
  categories_showcase: "Tarjetas visuales de Coches y Motos",
  value_pillars: "Garantías y ventajas del servicio",
  promo_banner: "Franja promocional destacada",
  faq: "Preguntas frecuentes en portada",
};

export function humanizeAdminKey(key: string): string {
  if (ADMIN_FIELD_LABELS_ES[key]) {
    return ADMIN_FIELD_LABELS_ES[key];
  }
  const clean = key.replace(/_/g, " ").trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}
