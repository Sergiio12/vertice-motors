import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { PlatformProvider, usePlatform } from "./context/PlatformContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { SimpleHeader } from "./components/SimpleHeader";
import { SimpleFooter } from "./components/SimpleFooter";
import { CompareProvider, useCompare } from "./context/CompareContext";
import { ToastProvider } from "./context/ToastContext";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { CompareDock } from "./components/CompareDock";

// Carga diferida de rutas y superficies pesadas para reducir al máximo el bundle inicial de portada
const CompareModal = lazy(() =>
  import("./components/CompareModal").then((m) => ({ default: m.CompareModal }))
);
// La barra superior administrativa es exclusiva del rol admin: los visitantes y usuarios normales
// no descargan su código (menos bytes en el arranque de la portada pública).
const AdminStatusRibbon = lazy(() =>
  import("./components/AdminStatusRibbon").then((m) => ({ default: m.AdminStatusRibbon }))
);
const HomePage = lazy(() =>
  import("./pages/HomePage").then((m) => ({ default: m.HomePage }))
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
const SimpleHomePage = lazy(() =>
  import("./pages/simple/SimpleHomePage").then((m) => ({ default: m.SimpleHomePage }))
);
const SimpleCatalogPage = lazy(() =>
  import("./pages/simple/SimpleCatalogPage").then((m) => ({ default: m.SimpleCatalogPage }))
);
const SimpleVehicleDetailPage = lazy(() =>
  import("./pages/simple/SimpleVehicleDetailPage").then((m) => ({ default: m.SimpleVehicleDetailPage }))
);
const SimpleAuthPage = lazy(() =>
  import("./pages/simple/SimpleAuthPage").then((m) => ({ default: m.SimpleAuthPage }))
);
const SimpleAccountPage = lazy(() =>
  import("./pages/simple/SimpleAccountPage").then((m) => ({ default: m.SimpleAccountPage }))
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
  const { user, loading, mfaSatisfied } = useAuth();
  const { config } = usePlatform();
  const location = useLocation();
  const simpleMode = config.sections.modules_features?.simple_mode === true;
  const requireLogin = simpleMode && config.sections.modules_features?.require_login === true;
  const hasCompareDock = !simpleMode && compared.length > 0 && !isModalOpen;
  const showAdminRibbon = Boolean(user && user.role_slug === "admin" && mfaSatisfied);

  if (requireLogin && loading) {
    return <RouteFallback />;
  }

  const isPublicAuthRoute =
    location.pathname === "/acceso" ||
    location.pathname.startsWith("/p/") ||
    location.pathname.startsWith("/pagina/");

  if (requireLogin && !user && !isPublicAuthRoute) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={"/acceso?next=" + next} replace />;
  }

  return (
    <div
      className={hasCompareDock ? "vm-has-compare-dock" : undefined}
      style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}
    >
      <a href="#contenido-principal" className="vm-skip-link skip-link">
        Saltar al contenido principal
      </a>
      <div className={!simpleMode || showAdminRibbon ? "vm-sticky-chrome" : undefined}>
        {showAdminRibbon && (
          <Suspense
            fallback={
              <div className="vm-admin-ribbon-bar" style={{ minHeight: "38px" }} aria-hidden="true" />
            }
          >
            <AdminStatusRibbon simpleMode={simpleMode} />
          </Suspense>
        )}
        {simpleMode ? <SimpleHeader /> : <Header />}
      </div>
      <main id="contenido-principal" tabIndex={-1} className={simpleMode ? "vm-simple-page" : undefined} style={{ flex: 1 }}>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={simpleMode ? <SimpleHomePage /> : <HomePage />} />
            <Route path="/catalogo" element={simpleMode ? <SimpleCatalogPage /> : <CatalogPage />} />
            <Route path="/vehiculo/:slug" element={simpleMode ? <SimpleVehicleDetailPage /> : <VehicleDetailPage />} />
            <Route path="/comparar" element={simpleMode ? <Navigate to="/catalogo" replace /> : <ComparePage />} />
            <Route path="/acceso" element={simpleMode ? <SimpleAuthPage /> : <AuthPage />} />
            <Route path="/ayuda" element={simpleMode ? <Navigate to="/catalogo" replace /> : <HelpManualPage />} />
            <Route path="/p/:slug" element={<PublicContentPage />} />
            <Route path="/pagina/:slug" element={<PublicContentPage />} />
            <Route
              path="/mi-cuenta"
              element={
                simpleMode ? (
                  <ProtectedRoute>
                    <SimpleAccountPage />
                  </ProtectedRoute>
                ) : (
                  <ProtectedRoute>
                    <AccountPortalPage />
                  </ProtectedRoute>
                )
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
      {!simpleMode && <CompareDock />}
      {!simpleMode && isModalOpen && (
        <Suspense fallback={null}>
          <CompareModal />
        </Suspense>
      )}
      {simpleMode ? <SimpleFooter /> : <Footer />}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <PlatformProvider>
        <AuthProvider>
          <ToastProvider>
            <CompareProvider>
              <AppShell />
            </CompareProvider>
          </ToastProvider>
        </AuthProvider>
      </PlatformProvider>
    </BrowserRouter>
  );
};

export default App;
