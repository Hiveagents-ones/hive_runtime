import { useState, useEffect, useRef } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { FileSearch, ChevronRight, ChevronLeft } from "lucide-react";
import {
  Header,
  AnimatedThemeToggler,
  Avatar,
  FilePreviewDialog,
  Dock,
  DockIcon,
} from "./components";
import { HomePage, TeamBuildingPage, MonitoringPage, OverviewHistory } from "./pages";
import { AppProvider, useAppContext } from "./contexts/AppContext";
import type { PreviewFile } from "./components";
import "./App.css";

// Demo file for FilePreviewDialog
const DEMO_FILE: PreviewFile = {
  name: "README.md",
  url: "data:text/plain;base64,IyBQcm9qZWN0IE92ZXJ2aWV3CgpUaGlzIGlzIGEgZGVtbyBtYXJrZG93biBmaWxlLgoKIyMgRmVhdHVyZXMKCi0gRmVhdHVyZSAxCi0gRmVhdHVyZSAyCi0gRmVhdHVyZSAz",
};

/**
 * AppContent - 包含路由的应用内容
 */
function AppContent() {
  const location = useLocation();
  const { headerHidden } = useAppContext();
  const [showFilePreview, setShowFilePreview] = useState(false);
  const [showDock, setShowDock] = useState(false);
  const appRef = useRef<HTMLDivElement>(null);

  // Hide header on team building page (has its own navigation)
  const hideHeader = location.pathname === "/team";
  // Hide header actions on monitoring page
  const isMonitoringPage = location.pathname === "/monitoring";
  const isOverviewHistory = location.pathname === "/overviewHistory";
  // Header should fade out when headerHidden is true (from context)
  const shouldFadeHeader = headerHidden;

  // Dock显示逻辑：等header渐隐完成后再显示
  useEffect(() => {
    if (headerHidden) {
      const timer = setTimeout(() => {
        setShowDock(true);
      }, 300); // 等header渐隐完成
      return () => clearTimeout(timer);
    } else {
      setShowDock(false);
    }
  }, [headerHidden]);

  return (
    <div ref={appRef} className="app">
      {!hideHeader && (
        <div className={`header-wrapper ${shouldFadeHeader ? 'header-wrapper--hidden' : ''}`}>
          <Header
            onLogoClick={() => console.log("Logo clicked")}
            hidden={isMonitoringPage}
            right={
              <>
                <button
                  className="demo-link-btn"
                  onClick={() => setShowFilePreview(true)}
                  title="文件预览演示"
                >
                  <FileSearch size={20} />
                </button>
                <AnimatedThemeToggler />
                <Avatar
                  fallback="Meiko"
                  onClick={() => console.log("Avatar clicked")}
                />
              </>
            }
          />
        </div>
      )}

      {/* Dock - Header隐藏后显示，配置与MonitoringPage一致 */}
      {showDock && !hideHeader && (
        <Dock
          className="app-dock"
          draggable
          dragConstraints={appRef}
          collapsible
          defaultCollapsed
          collapsedIcon={<Avatar fallback="M" />}
          expandIcon={<ChevronRight size={18} />}
          collapseIcon={<ChevronLeft size={18} />}
          initialPosition={{ x: 20, y: 20 }}
          iconSize={40}
          iconMagnification={52}
          iconDistance={100}
        >
          <DockIcon>
            <Avatar fallback="M" className="dock-avatar" />
          </DockIcon>
          <DockIcon>
            <AnimatedThemeToggler />
          </DockIcon>
        </Dock>
      )}

      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/team" element={<TeamBuildingPage />} />
        <Route path="/monitoring" element={<MonitoringPage />} />
        <Route path="/overviewHistory" element={<OverviewHistory />} />
      </Routes>

      {/* File Preview Dialog */}
      <FilePreviewDialog
        open={showFilePreview}
        onClose={() => setShowFilePreview(false)}
        file={DEMO_FILE}
      />
    </div>
  );
}

/**
 * App - 应用入口，提供路由
 */
function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </BrowserRouter>
  );
}

export default App;
