import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastViewport } from './components/ui/ToastViewport';
import { AssetLibraryPage } from './pages/AssetLibraryPage';
import { IntelligencePage } from './pages/IntelligencePage';
import { LandingPage } from './pages/LandingPage';
import { NewScanPage } from './pages/NewScanPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudioPage } from './pages/StudioPage';
import { WorkspacePage } from './pages/WorkspacePage';

export const AppRoutes: React.FC = () => (
  <>
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/workspace" element={<WorkspacePage />} />
      <Route path="/scan/new" element={<NewScanPage />} />
      <Route path="/scan/:projectId" element={<NewScanPage />} />
      <Route path="/studio/:projectId" element={<StudioPage />} />
      <Route path="/intelligence" element={<IntelligencePage />} />
      <Route path="/library" element={<AssetLibraryPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    <ToastViewport />
  </>
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
};

export default App;
