import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { PlatformProvider } from "./context/PlatformContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { CompareProvider, useCompare } from "./context/CompareContext";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { CompareDock } from "./components/CompareDock";
import { HomePage } from "./pages/HomePage";

// Carga diferida de rutas y superficies pesadas para reducir al máximo el bundle inicial de portada
const CompareModal = lazy(() =>
  import("./components/CompareModal").then((m) => ({ default: m.CompareModal }))
);
// La barra superior administrativa es exclusiva del rol admin: los visitantes y usuarios normales
// no descargan su código (menos bytes en el arranque de la portada pública).
const AdminStatusRibbon = lazy(() =>
  import("./components/AdminStatusRibbon").then((m) => ({ default: m.AdminStatusRibbon }))
);
const CatalogPage = lazy(() =>
  import("./pages/CatalogPage").then((m) => ({ default: m.CatalogPage }))
);
const VehicleDetailPage = lazy(() =>
  import("./pages/VehicleDetailPage").then((m) => ({ default: m.VehicleDetailPage }))
);
const ComparePage = lazy(() =>
  import("./pages/ComparePage").then((m) => ({ default: m.ComparePage }))
);
const AuthPage = lazy(() =>
  import("./pages/AuthPage").then((m) => ({ default: m.AuthPage }))
);
const AccountPortalPage = lazy(() =>
  import("./pages/AccountPortalPage").then((m) => ({ default: m.AccountPortalPage }))
);
const AdminWorkspacePage = lazy(() =>
  import("./pages/admin/AdminWorkspacePage").then((m) => ({ default: m.AdminWorkspacePage }))
);
const PublicContentPage = lazy(() =>
  import("./pages/PublicContentPage").then((m) => ({ default: m.PublicContentPage }))
);
const HelpManualPage = lazy(() =>
  import("./pages/HelpManualPage").then((m) => ({ default: m.HelpManualPage }))
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
);

const RouteFallback: React.FC = () => (
  <div className="vm-container vm-page-shell" role="status" aria-live="polite">
    <div className="vm-skeleton" style={{ height: "220px", borderRadius: "var(--vm-radius-lg)" }} />
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactElement; requireAdmin?: boolean }> = ({
  children,
  requireAdmin = false,
}) => {
  const { user, loading, hasPerm } = useAuth();

  if (loading) {
    return <RouteFallback />;
  }

  if (!user) {
    return <Navigate to="/acceso" replace />;
  }

  const canEnterAdmin =
    user.role_slug === "admin" ||
    hasPerm("config.view_admin") ||
    hasPerm("moderation.review_listings") ||
    hasPerm("users.view_directory") ||
    hasPerm("legal_internal.view_developer_liability_notice");

  if (requireAdmin && !canEnterAdmin) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export const AppShell: React.FC = () => {
  const { compared, isModalOpen } = useCompare();
  const { user, mfaSatisfied } = useAuth();
  const hasCompareDock = compared.length > 0 && !isModalOpen;
  const showAdminRibbon = Boolean(user && user.role_slug === "admin" && mfaSatisfied);

  return (
    <div
      className={hasCompareDock ? "vm-has-compare-dock" : undefined}
      style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}
    >
      <a href="#contenido-principal" className="vm-skip-link skip-link">
        Saltar al contenido principal
      </a>
      {/* Cabecera superior unificada y permanente: mantiene el header negro de Administración y la barra principal siempre visibles al hacer scroll */}
      <div className="vm-sticky-chrome">
        {showAdminRibbon && (
          <Suspense fallback={null}>
            <AdminStatusRibbon />
          </Suspense>
        )}
        <Header />
      </div>
      <main id="contenido-principal" tabIndex={-1} style={{ flex: 1 }}>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/catalogo" element={<CatalogPage />} />
            <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
            <Route path="/comparar" element={<ComparePage />} />
            <Route path="/acceso" element={<AuthPage />} />
            <Route path="/ayuda" element={<HelpManualPage />} />
            <Route path="/p/:slug" element={<PublicContentPage />} />
            <Route path="/pagina/:slug" element={<PublicContentPage />} />
            <Route
              path="/mi-cuenta"
              element={
                <ProtectedRoute>
                  <AccountPortalPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/panel-admin"
              element={
                <ProtectedRoute requireAdmin>
                  <AdminWorkspacePage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>
      <CompareDock />
      {isModalOpen && (
        <Suspense fallback={null}>
          <CompareModal />
        </Suspense>
      )}
      <Footer />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <AppShell />
          </CompareProvider>
        </AuthProvider>
      </PlatformProvider>
    </BrowserRouter>
  );
};

export default App;
