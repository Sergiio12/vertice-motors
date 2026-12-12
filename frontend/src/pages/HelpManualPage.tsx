import React, { useContext, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { apiRequest } from "../api/client";
import type { FaqItem } from "../types/domain";
import {
  Bell,
  Calculator,
  Calendar,
  Car,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  Lock,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Tag,
} from "lucide-react";
import { SpotlightSurface } from "../components/MotionPrimitives";

interface ManualTopic {
  id: string;
  category: "comprar" | "vender" | "citas" | "finanzas" | "seguridad" | "gestion";
  categoryLabel: string;
  title: string;
  summary: string;
  steps: string[];
  ctaLabel: string;
  ctaHref: string;
  icon: React.ReactNode;
}

const MANUAL_TOPICS: ManualTopic[] = [
  {
    id: "buscar-filtrar",
    category: "comprar",
    categoryLabel: "Comprar",
    title: "Cómo buscar y filtrar el coche o la moto ideal",
    summary:
      "Encuentra en pocos segundos los vehículos que encajan con tu presupuesto, tu ciudad y el tipo de motor que prefieres.",
    steps: [
      "Entra en «Catálogo» desde el menú superior; si no sabes qué tipo de motor o modelo te conviene, pulsa «Ayúdame a elegir en 3 pasos» para que nuestro asesor automático te recomiende las mejores opciones según tu uso diario y tu cuota cómoda.",
      "Elige si buscas Coches o Motos, filtra con un clic por etiqueta ambiental DGT (CERO, ECO, C, B) o selecciona una marca o ciudad.",
      "Ajusta el precio máximo, el año mínimo o el tipo de cambio (Automático o Manual) y pulsa «Aplicar filtros».",
      "Ordena los resultados por menor precio, menor kilometraje o anuncios más recientes con el selector superior.",
    ],
    ctaLabel: "Ir al catálogo de vehículos",
    ctaHref: "/catalogo",
    icon: <Car size={20} aria-hidden="true" />,
  },
  {
    id: "comparar-vehiculos",
    category: "comprar",
    categoryLabel: "Comprar",
    title: "Cómo usar el comparador interactivo en ventana modal",
    summary:
      "Compara hasta 3 vehículos frente a frente, añade candidatos o retíralos mediante ventanas emergentes sin abandonar tu pantalla actual.",
    steps: [
      "En cualquier tarjeta del catálogo o dentro de la ficha de un vehículo, pulsa «Comparar».",
      "Pulsa «Comparador» en la barra superior o en el indicador flotante inferior para abrir el modal de comparación inmediata.",
      "Dentro del comparador puedes pulsar «Añadir vehículo» para buscar e incorporar nuevos coches o motocicletas en ventana emergente, cambiar tu Comunidad Autónoma y consultar el precio llave en mano y gasto anual orientativo.",
    ],
    ctaLabel: "Ir al catálogo",
    ctaHref: "/catalogo",
    icon: <Scale size={20} aria-hidden="true" />,
  },
  {
    id: "reservar-cita",
    category: "citas",
    categoryLabel: "Citas y mensajes",
    title: "Cómo reservar una visita o prueba en persona o por videollamada",
    summary:
      "Habla directamente con el anunciante o solicita día y hora para ver el vehículo sin llamadas invasivas.",
    steps: [
      "Abre la ficha del vehículo que te interese y pulsa «Qué revisar en este vehículo antes de comprar» para leer una guía sencilla adaptada a si es eléctrico, híbrido, gasolina, diésel o motocicleta.",
      "Para escribir una consulta sin dudar qué preguntar, pulsa cualquiera de las «Preguntas rápidas sugeridas» sobre el recuadro de mensaje (se escribe sola) y envía.",
      "Si prefieres verlo, pulsa «Reservar cita o prueba», elige con un clic uno de los «Próximos horarios libres recomendados» que el sistema comprueba automáticamente y confirma.",
      "En «Mi cuenta → Mis consultas y citas» puedes leer en cualquier momento las respuestas de los vendedores y, si no puedes acudir a una reserva, pulsar «Cancelar mi cita» para liberar el horario.",
    ],
    ctaLabel: "Explorar catálogo de vehículos",
    ctaHref: "/catalogo",
    icon: <Calendar size={20} aria-hidden="true" />,
  },
  {
    id: "impuestos-cuotas",
    category: "finanzas",
    categoryLabel: "Gastos y cuotas",
    title: "Cómo funcionan tu presupuesto mensual, el cambio de nombre, el gasto anual y entregar tu coche",
    summary:
      "Conoce el precio real llave en mano y lo que cuesta mantener el vehículo sin hacer una sola cuenta: nuestro servidor lo calcula todo por ti.",
    steps: [
      "En el «Catálogo» puedes escribir con tus propias palabras qué buscas (por ejemplo, «SUV híbrido automático en Madrid hasta 450 euros al mes») y pulsar «Buscar con mis palabras» o usar «Calcular mi presupuesto mensual».",
      "Dentro de la ficha de cualquier vehículo verás el termómetro de mercado («Precio excelente», «Buen precio» o «Precio en mercado»), los gastos de cambio de nombre (ITP + DGT) y el botón «Comparar plazos de un vistazo (36, 60 y 84 meses)» para ver lado a lado cuánto pagas al mes y cuánto ahorras en intereses.",
      "Pulsa «Calcular gasto anual de mantenimiento» para conocer el gasto orientativo en combustible o electricidad, impuesto municipal, revisiones e ITV, o consulta al final de la ficha las alternativas similares recomendadas.",
      "Si ya tienes coche o moto, pulsa «Entregar mi vehículo actual como parte de pago» para ver cuánto descuenta y en cuánto se queda la diferencia.",
    ],
    ctaLabel: "Explorar vehículos disponibles",
    ctaHref: "/catalogo",
    icon: <Calculator size={20} aria-hidden="true" />,
  },
  {
    id: "publicar-vender",
    category: "vender",
    categoryLabel: "Solicitar publicación",
    title: "Cómo enviar una solicitud de publicación de coche o motocicleta",
    summary:
      "Cualquier cuenta de usuario puede proponer la publicación de un coche o motocicleta; un administrador la revisa y aprueba antes de hacerla visible.",
    steps: [
      "Accede o crea tu cuenta de usuario desde el botón «Acceder».",
      "Entra en «Mi cuenta → Solicitar publicación», elige Coches o Motos, completa marca, modelo, año, kilometraje, potencia, precio y descripción.",
      "Adjunta fotografía si lo deseas (los metadatos EXIF de ubicación se eliminan automáticamente) y pulsa «Enviar solicitud al administrador».",
      "La solicitud quedará en estado «Pendiente de aprobación» hasta que un administrador la revise y apruebe; los vehículos en borrador nunca son visibles para usuarios no administradores.",
    ],
    ctaLabel: "Solicitar publicación",
    ctaHref: "/mi-cuenta?tab=publish",
    icon: <Tag size={20} aria-hidden="true" />,
  },
  {
    id: "favoritos-alertas",
    category: "comprar",
    categoryLabel: "Comprar",
    title: "Cómo guardar favoritos y recibir avisos si baja el precio",
    summary:
      "No pierdas de vista ninguna oportunidad: guarda tus candidatos o pide que te avisemos cuando entre un modelo nuevo.",
    steps: [
      "Pulsa el icono del corazón en cualquier anuncio para guardarlo en tu lista privada de favoritos.",
      "Si el vendedor rebaja el precio de un vehículo que tienes en favoritos, recibirás un aviso automático en la campana superior.",
      "En el catálogo también puedes pulsar «Guardar búsqueda» para que te avisemos en cuanto se publique un vehículo que coincida con lo que buscas.",
    ],
    ctaLabel: "Ver mis favoritos y avisos",
    ctaHref: "/mi-cuenta?tab=favorites",
    icon: <Bell size={20} aria-hidden="true" />,
  },
  {
    id: "privacidad-seguridad",
    category: "seguridad",
    categoryLabel: "Mi cuenta y seguridad",
    title: "Cómo protegemos tu cuenta, tus mensajes y tus datos personales",
    summary:
      "Toda la comunicación viaja cifrada y tienes control total sobre tus dispositivos abiertos y tus datos personales.",
    steps: [
      "Tus búsquedas, filtros, mensajes, teléfonos y datos sensibles viajan protegidos mediante canal cifrado extremo a extremo y se guardan cifrados en base de datos.",
      "En «Mi cuenta → Perfil y seguridad» puedes ver desde qué ordenadores o móviles tienes sesión abierta y cerrarlos con un solo clic.",
      "Desde esa misma pestaña puedes activar o desactivar la verificación en dos pasos (Microsoft Authenticator o compatible), descargar una copia completa de tus datos (derecho RGPD), gestionar tus códigos de respaldo o dar de baja tu cuenta cuando quieras.",
      "Si detectas cualquier anuncio con datos erróneos, pulsa «Reportar incidencia en este anuncio» dentro de su ficha para que administración lo revise de inmediato.",
    ],
    ctaLabel: "Revisar seguridad de mi cuenta",
    ctaHref: "/mi-cuenta?tab=profile",
    icon: <Lock size={20} aria-hidden="true" />,
  },
  {
    id: "administracion-sin-codigo",
    category: "gestion",
    categoryLabel: "Administración",
    title: "Control total de Administrador y barra superior funcional",
    summary:
      "El rol Administrador dispone de acceso completo a toda la plataforma, personalización del 100 % de colores, formas y textos, y una barra superior negra con resumen funcional a la izquierda y acceso a Administración a la derecha.",
    steps: [
      "Al iniciar sesión como Administrador (con verificación en dos pasos si la cuenta o la política lo exige), aparece arriba una barra negra con indicadores exclusivamente funcionales desplazados a la izquierda y el botón «Administración» en el extremo derecho.",
      "Desde «Administración» o desde cualquier ficha de vehículo puedes editar cualquier elemento, moverlo a borrador, aprobar solicitudes o eliminarlo definitivamente.",
      "En la sección de cuentas puedes gestionar todos los usuarios, alternar el rol (Usuario / Administrador), sancionar o suspender cuentas con motivo registrado, reactivarlas o eliminarlas.",
      "En «Personalización» puedes configurar el 100 % de colores, formas visuales (bordes, botones, densidad) y modificar o vaciar/ocultar cualquier texto de la plataforma.",
    ],
    ctaLabel: "Ir al panel de Administración",
    ctaHref: "/panel-admin",
    icon: <Settings size={20} aria-hidden="true" />,
  },
  {
    id: "resumen-claro-y-calidad-anuncio",
    category: "comprar",
    categoryLabel: "Comprar",
    title: "Cómo guardar un resumen claro del vehículo o mejorar tu anuncio",
    summary:
      "Comparte en un clic todos los números clave de un coche con tu familia o comprueba la calidad comercial de tus propios anuncios.",
    steps: [
      "Dentro de la ficha de cualquier vehículo, pulsa «Resumen claro para compartir o guardar».",
      "Verás en lenguaje llano el precio al contado, el total llave en mano con impuestos, la cuota orientativa, el gasto anual de mantenimiento y la etiqueta DGT.",
      "Pulsa «Copiar resumen» para enviarlo por mensajería o «Descargar resumen (.txt)» para guardarlo en tu móvil u ordenador.",
      "En el simulador financiero pulsa «¿Al contado o financiado? Ver diferencia real» para comprobar lado a lado cuánto desembolsas en total pagando al contado frente a financiarlo.",
      "Si además vendes un vehículo, entra en «Mi cuenta -> Mis anuncios»: pulsa «Analizar calidad comercial» para recibir tu nota sobre 100 o «Simular cambio de precio» para ver qué etiqueta y cuota verán los compradores antes de rebajarlo.",
    ],
    ctaLabel: "Explorar catálogo",
    ctaHref: "/catalogo",
    icon: <Search size={20} aria-hidden="true" />,
  },
];

const CATEGORY_FILTERS: { id: string; label: string }[] = [
  { id: "todos", label: "Todas las guías" },
  { id: "comprar", label: "Comprar" },
  { id: "vender", label: "Vender" },
  { id: "citas", label: "Citas y mensajes" },
  { id: "finanzas", label: "Gastos y cuotas" },
  { id: "seguridad", label: "Mi cuenta y seguridad" },
  { id: "gestion", label: "Gestión de tienda" },
];

export const HelpManualPage: React.FC = () => {
  const auth = useContext(AuthContext);
  const isLoggedIn = Boolean(auth?.user);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("todos");
  const [faqs, setFaqs] = useState<FaqItem[]>([]);

  useEffect(() => {
    document.title = "Guía práctica de uso — VÉRTICE Motors";
    let active = true;
    void apiRequest<{ results?: FaqItem[] }>("/api/v1/cms/faqs/")
      .then((res) => {
        if (active && Array.isArray(res?.results)) {
          setFaqs(res.results.filter((f) => f.is_visible !== false));
        }
      })
      .catch(() => {
        // Silencioso en entornos sin FAQs configuradas
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredFaqs = useMemo(() => {
    const cleanQ = query.trim().toLowerCase();
    if (!cleanQ) return faqs;
    return faqs.filter(
      (f) => f.question.toLowerCase().includes(cleanQ) || f.answer.toLowerCase().includes(cleanQ)
    );
  }, [faqs, query]);

  const filteredTopics = useMemo(() => {
    const cleanQ = query.trim().toLowerCase();
    return MANUAL_TOPICS.filter((topic) => {
      if (selectedCategory !== "todos" && topic.category !== selectedCategory) {
        return false;
      }
      if (!cleanQ) return true;
      const haystack = `${topic.title} ${topic.summary} ${topic.steps.join(" ")}`.toLowerCase();
      return haystack.includes(cleanQ);
    });
  }, [query, selectedCategory]);

  return (
    <div className="vm-container" style={{ paddingBlock: "var(--vm-space-6) var(--vm-space-8)" }}>
      <section
        className="vm-panel"
        style={{
          padding: "var(--vm-space-6)",
          marginBottom: "var(--vm-space-6)",
          border: "1px solid var(--vm-border-strong)",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "20px", alignItems: "center" }}>
          <div>
            <h1 style={{ marginBottom: "10px" }}>Guía práctica de uso paso a paso</h1>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "1.05rem", marginBottom: 0 }}>
              Aprende en un minuto cómo buscar vehículos, calcular gastos reales, reservar una prueba o vender tu coche o moto sin tecnicismos.
            </p>
          </div>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <Link to="/catalogo" className="vm-btn vm-btn-primary">
              Ver vehículos en venta
            </Link>
            {isLoggedIn ? (
              <Link to="/mi-cuenta" className="vm-btn vm-btn-secondary">
                Ir a mi área personal
              </Link>
            ) : (
              <Link to="/acceso" className="vm-btn vm-btn-secondary">
                Crear cuenta o entrar
              </Link>
            )}
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
            gap: "16px",
            marginTop: "24px",
            alignItems: "end",
          }}
        >
          <div className="vm-field">
            <label htmlFor="manual-search" className="vm-label">
              Buscar una duda o función
            </label>
            <div style={{ display: "flex", gap: "8px" }}>
              <input
                id="manual-search"
                type="search"
                className="vm-input"
                placeholder="Ej. cita, impuestos, vender, comparar, contraseña..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query.trim().length > 0 && (
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost vm-btn-sm"
                  onClick={() => setQuery("")}
                >
                  Limpiar
                </button>
              )}
            </div>
          </div>

          <div
            role="group"
            aria-label="Filtrar guía por tema"
            className="vm-pill-rail"
            style={{ minWidth: 0 }}
          >
            {CATEGORY_FILTERS.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  style={{ flexShrink: 0, whiteSpace: "nowrap" }}
                  onClick={() => setSelectedCategory(cat.id)}
                  aria-pressed={active}
                  className={`vm-btn vm-btn-sm ${active ? "vm-btn-primary" : "vm-btn-ghost"}`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          data-testid="help-quick-search-chips"
          style={{
            marginTop: "14px",
            paddingTop: "14px",
            borderTop: "1px solid var(--vm-border-subtle)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            minWidth: 0,
          }}
        >
          <div
            role="group"
            aria-label="Consultas frecuentes en un toque"
            className="vm-pill-rail"
            style={{ minWidth: 0 }}
          >
            {[
              { label: "Cambio de nombre", term: "cambio de nombre" },
              { label: "Reservar prueba", term: "horarios libres" },
              { label: "Comparar vehículos", term: "comparador" },
              { label: "Vender mi vehículo", term: "publicar" },
              { label: "Código MFA", term: "seguridad" },
            ].map((chip) => {
              const isSelected = query.trim().toLowerCase() === chip.term.toLowerCase();
              return (
                <button
                  key={chip.term}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedCategory("todos");
                    setQuery(isSelected ? "" : chip.term);
                  }}
                  className={`vm-segment-pill${isSelected ? " is-active" : ""}`}
                  style={{ fontSize: "0.78rem", padding: "5px 11px", flexShrink: 0 }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <span
            aria-live="polite"
            className="vm-mono"
            style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}
          >
            Mostrando {filteredTopics.length} de {MANUAL_TOPICS.length} guías prácticas
          </span>
        </div>
      </section>

      {filteredTopics.length === 0 ? (
        <div className="vm-panel" style={{ textAlign: "center", paddingBlock: "var(--vm-space-6)" }}>
          <Search size={28} aria-hidden="true" style={{ marginBottom: "8px", opacity: 0.7 }} />
          <h2 style={{ marginTop: 0, fontSize: "1.25rem" }}>No hemos encontrado ese término exacto</h2>
          <p style={{ color: "var(--vm-text-secondary)", marginInline: "auto" }}>
            Prueba con palabras sencillas como «comprar», «vender», «cita», «cuota» o muestra todas las guías disponibles.
          </p>
          <button
            type="button"
            className="vm-btn vm-btn-secondary"
            onClick={() => {
              setQuery("");
              setSelectedCategory("todos");
            }}
          >
            Ver todas las explicaciones
          </button>
        </div>
      ) : (
        <div
          key={selectedCategory}
          className="vm-stagger-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
            gap: "20px",
          }}
        >
          {filteredTopics.map((topic) => (
            <SpotlightSurface
              key={topic.id}
              className="vm-card"
              style={{
                padding: "22px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "16px",
              }}
            >
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    marginBottom: "12px",
                  }}
                >
                  <span className="vm-badge vm-badge-accent">{topic.categoryLabel}</span>
                  <span style={{ color: "var(--vm-accent-ink)" }}>{topic.icon}</span>
                </div>

                <h2 style={{ marginTop: 0, fontSize: "1.25rem", marginBottom: "8px" }}>{topic.title}</h2>
                <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>{topic.summary}</p>

                <ol
                  style={{
                    margin: 0,
                    paddingLeft: "20px",
                    display: "grid",
                    gap: "10px",
                    color: "var(--vm-text-primary)",
                    fontSize: "0.925rem",
                  }}
                >
                  {topic.steps.map((step, idx) => (
                    <li key={idx} style={{ paddingLeft: "4px" }}>
                      {step}
                    </li>
                  ))}
                </ol>
              </div>

              <div style={{ paddingTop: "12px", borderTop: "1px solid var(--vm-border-subtle)" }}>
                <Link to={topic.ctaHref} className="vm-btn vm-btn-secondary vm-btn-sm" style={{ width: "100%" }}>
                  {topic.ctaLabel}
                </Link>
              </div>
            </SpotlightSurface>
          ))}
        </div>
      )}

      {filteredFaqs.length > 0 && (
        <section
          aria-label="Preguntas frecuentes"
          className="vm-panel"
          style={{ marginTop: "var(--vm-space-6)", display: "grid", gap: "14px" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <HelpCircle size={20} style={{ color: "var(--vm-accent-ink)" }} aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: "1.25rem" }}>Preguntas frecuentes</h2>
          </div>
          <div style={{ display: "grid", gap: "10px" }}>
            {filteredFaqs.map((faq) => (
              <details key={faq.id} className="vm-faq-details">
                <summary>
                  <span>{faq.question}</span>
                  <ChevronDown size={18} aria-hidden="true" className="vm-faq-chevron" />
                </summary>
                <p
                  style={{
                    margin: "10px 0 0",
                    fontSize: "0.9rem",
                    color: "var(--vm-text-secondary)",
                    lineHeight: 1.6,
                  }}
                >
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      )}

      <section
        className="vm-panel"
        style={{
          marginTop: "var(--vm-space-6)",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "16px",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
          <ShieldCheck size={24} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
          <div>
            <h3 style={{ fontSize: "1.05rem", marginBottom: "4px" }}>Sin letra pequeña ni riesgos ocultos</h3>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.875rem", marginBottom: 0 }}>
              Todos los cálculos de impuestos, cuotas y comparativas se ejecutan íntegramente en servidor verificado.
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
          <CheckCircle2 size={24} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
          <div>
            <h3 style={{ fontSize: "1.05rem", marginBottom: "4px" }}>¿Necesitas atención personalizada?</h3>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.875rem", marginBottom: 0 }}>
              Consulta también nuestras páginas informativas en el pie de página o escribe directamente desde cualquier anuncio.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
