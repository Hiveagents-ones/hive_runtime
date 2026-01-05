import { useState, useEffect, useRef, useCallback } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { ChevronRight, ChevronLeft } from "lucide-react";
import {
  AnimatedThemeToggler,
  Avatar,
  FilePreviewDialog,
  Dock,
  DockIcon,
  InteractiveGridPattern,
  DockIconButton,
  HeaderSearch,
} from "./components";
import {
  HomePage,
  TeamBuildingPage,
  MonitoringPage,
  OverviewHistory,
  StartUsingPage,
  CommunityPage,
  LoginPage,
} from "./pages";
import { OAuthCallbackPage } from "./pages/OAuthCallbackPage";
import { AppProvider, useAppContext } from "./contexts/AppContext";
import "./App.css";
import { SettingOutlined, ClockCircleOutlined } from "@ant-design/icons";
import type { Message, Requirement, PreviewFile } from "./components";
import Delivery from "./pages/Delivery/Delivery";
import CommunityProject from "./pages/CommunityProject/CommunityProject";
// const { Search } = Input;
// type SearchProps = GetProps<typeof Input.Search>;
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
  const [showFilePreview, setShowFilePreview] = useState(false);
  const [showDock, setShowDock] = useState(true);
  const [isLogin, setIsLogin] = useState(false);
  const appRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { showLoginModal, setShowLoginModal } = useAppContext();
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };

  // const handHome = useCallback(() => {
  //   navigate("/", {
  //     state: { messages, requirements },
  //   });
  // }, [navigate, messages, requirements]);

  const handleOverview = useCallback(() => {
    navigate("/overviewHistory", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);
  // Dock显示逻辑：等header渐隐完成后再显示
  // useEffect(() => {
  //   console.log("headerHidden:", headerHidden);

  //   if (headerHidden) {
  //     const timer = setTimeout(() => {
  //       setShowDock(true);
  //     }, 300); // 等header渐隐完成
  //     return () => clearTimeout(timer);
  //   } else {
  //     // setShowDock(false);
  //   }
  // }, [headerHidden]);

  useEffect(() => {
    const hiddenDock =
      location.pathname === "/" || location.pathname === "/overviewHistory";
    setShowDock(!hiddenDock);
    const login = location.pathname === "/login";
    setIsLogin(login);
  });

  //全局搜索
  return (
    <div ref={appRef} className="app">
      <InteractiveGridPattern
        width={40}
        height={40}
        squares={[50, 30]}
        className="app__grid "
      />
      {/* 头部dock */}
      {!showDock && !isLogin && <HeaderSearch />}

      {/* Dock - Header隐藏后显示，配置与MonitoringPage一致 */}
      {showDock && !isLogin && (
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
          {/* <DockIcon>
            <DockIconButton aria-label="Settings">
              <HomeOutlined
                style={{ color: "#4f4d4d", fontSize: "20px" }}
                onClick={() => handHome()}
              />
            </DockIconButton>
          </DockIcon> */}

          <DockIcon>
            <DockIconButton aria-label="Settings">
              <SettingOutlined />
            </DockIconButton>
          </DockIcon>
          <DockIcon>
            <DockIconButton
              aria-label="History"
              onClick={() => handleOverview()}
            >
              <ClockCircleOutlined />
            </DockIconButton>
          </DockIcon>
          <DockIcon>
            <AnimatedThemeToggler />
          </DockIcon>
        </Dock>
      )}

      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<StartUsingPage />} /> {/* 首页Ones */}
        <Route path="/team" element={<TeamBuildingPage />} />
        {/* <Route path="/login1" element={<LoginPage />} />  */}
        {/* 登录页 */}
        <Route path="/monitoring" element={<MonitoringPage />} />
        <Route path="/monitoring/:projectId" element={<MonitoringPage />} />
        <Route path="/overviewHistory" element={<OverviewHistory />} />
        {/* 交付页面 */}
        <Route path="/delivery" element={<Delivery />} />
        {/* 社区页面 */}
        <Route path="/community" element={<CommunityPage />} />
        <Route path="/communityProject" element={<CommunityProject />} />
        {/* OAuth 回调 */}
        <Route path="/oauth/callback/:provider" element={<OAuthCallbackPage />} />
      </Routes>

      {/* File Preview Dialog */}
      <FilePreviewDialog
        open={showFilePreview}
        onClose={() => setShowFilePreview(false)}
        file={DEMO_FILE}
      />

      {/* Login Modal - 401 时自动弹出 */}
      {showLoginModal && (
        <LoginPage
          open={showLoginModal}
          onClose={() => setShowLoginModal(false)}
        />
      )}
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
