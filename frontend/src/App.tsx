import React from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { PlatformProvider } from "./context/PlatformContext";
import { AuthProvider } from "./context/AuthContext";
import { CompareProvider } from "./context/CompareContext";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { HomePage } from "./pages/HomePage";
import { CatalogPage } from "./pages/CatalogPage";
import { DealersPage } from "./pages/DealersPage";
import { DealerShowroomPage } from "./pages/DealerShowroomPage";
import { VehicleDetailPage } from "./pages/VehicleDetailPage";
import { ComparePage } from "./pages/ComparePage";
import { HelpManualPage } from "./pages/HelpManualPage";
import { PublicContentPage } from "./pages/PublicContentPage";
import { AuthPage } from "./pages/AuthPage";
import { AccountPortalPage } from "./pages/AccountPortalPage";
import { AdminWorkspacePage } from "./pages/admin/AdminWorkspacePage";
import { NotFoundPage } from "./pages/NotFoundPage";

export const AppShell: React.FC = () => {
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <Header />
      <main id="contenido-principal" style={{ flex: 1 }}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/catalogo" element={<CatalogPage />} />
          <Route path="/concesionarios" element={<DealersPage />} />
          <Route path="/concesionario/:slug" element={<DealerShowroomPage />} />
          <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
          <Route path="/comparar" element={<ComparePage />} />
          <Route path="/ayuda" element={<HelpManualPage />} />
          <Route path="/p/:slug" element={<PublicContentPage />} />
          <Route path="/acceso" element={<AuthPage />} />
          <Route path="/mi-cuenta" element={<AccountPortalPage />} />
          <Route path="/panel-admin" element={<AdminWorkspacePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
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
