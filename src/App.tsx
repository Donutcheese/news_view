import React, { useLayoutEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { HomeShell } from './components/HomeShell';
import { FeedPage } from './pages/FeedPage';
import { ArticleDetailPage } from './pages/ArticleDetailPage';
import { NotesPage } from './pages/NotesPage';
import { SettingsPage } from './pages/SettingsPage';

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname]);

  return null;
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route element={<HomeShell />}>
            <Route path="/" element={<Navigate to="/feed/all" replace />} />
            <Route path="/feed/all" element={<FeedPage category={null} />} />
            <Route path="/feed/ai" element={<FeedPage category="aiAgent" />} />
            <Route
              path="/feed/power"
              element={<FeedPage category="powerProtection" />}
            />
            <Route
              path="/feed/world"
              element={<FeedPage category="worldPolitics" />}
            />
            <Route path="/notes" element={<NotesPage />} />
          </Route>
          <Route path="/article/:id" element={<ArticleDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/feed/all" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;
