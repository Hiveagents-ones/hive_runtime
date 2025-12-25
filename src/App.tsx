import { useState, useEffect, useRef, useCallback } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { FileSearch, ChevronRight, ChevronLeft } from "lucide-react";
import { Badge, Avatar as AvataAnt, notification, Input } from "antd";
import type { GetProps } from "antd";
import {
  Header,
  AnimatedThemeToggler,
  Avatar,
  FilePreviewDialog,
  Dock,
  DockIcon,
  InteractiveGridPattern,
  DockIconButton,
} from "./components";
import {
  HomePage,
  TeamBuildingPage,
  LoginPage,
  MonitoringPage,
  OverviewHistory,
  StartUsingPage,
  CommunityPage,
} from "./pages";
import { AppProvider, useAppContext } from "./contexts/AppContext";
import "./App.css";
import {
  BellOutlined,
  SearchOutlined,
  HomeOutlined,
  SettingOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";
import type { Message, Requirement, PreviewFile } from "./components";
import Delivery from "./pages/Delivery/Delivery";
const { Search } = Input;
type SearchProps = GetProps<typeof Input.Search>;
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
  const [showDock, setShowDock] = useState(true);
  const [isLogin, setIsLogin] = useState(false);
  const appRef = useRef<HTMLDivElement>(null);
  const [api, contextHolder] = notification.useNotification();
  const navigate = useNavigate();
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };
  // Hide header actions on monitoring page
  const isMonitoringPage = location.pathname === "/monitoring";
  // Header should fade out when headerHidden is true (from context)
  const shouldFadeHeader = headerHidden;
  const handHome = useCallback(() => {
    navigate("/", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);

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

  const openNotification = () => {
    api.open({
      message: (
        <div style={{ color: "var( --color-text-heading)" }}>
          Notification Title
        </div>
      ),
      description: (
        <div style={{ color: "var( --color-text-heading)" }} >
          This is the content of the notification. This is the content of the
          notification. This is the content of the notification
        </div>
      ),
      icon: (
        <div style={{ marginTop: "30px" }}>
          <Badge dot={true}>
            <BellOutlined
              style={{ fontSize: "22px", color: "var( --color-text-heading)" }}
            />
          </Badge>
        </div>
      ),
      onClick: () => {
        // 点击消息  跳转对应界面。
        console.log("Notification Clicked!");
      },
      style: {
        backgroundColor: "var(--color-brand-secondary-lightest)",
      },
    });
  };

  //全局搜索
  return (
    <div ref={appRef} className="app">
      {contextHolder}
      <InteractiveGridPattern
        width={40}
        height={40}
        squares={[50, 30]}
        className="app__grid "
      />
      {!showDock && !isLogin && (
        <div
          className={`header-wrapper ${
            shouldFadeHeader ? "header-wrapper--hidden" : ""
          }`}
        >
          <Header
            onLogoClick={() => console.log("Logo clicked")}
            hidden={isMonitoringPage}
            right={
              <>
                <Input
                  placeholder="Search for sth"
                  allowClear
                  className="app-search"
                  suffix={
                    <SearchOutlined
                      style={{ fontSize: "25px", color: "#d9d9d9" }}
                    />
                  }
                />
                {/* <button
                  className="demo-link-btn"
                  onClick={() => setShowFilePreview(true)}
                  title="文件预览演示"
                >
                  <FileSearch size={20} />
                </button> */}
                <AnimatedThemeToggler />
                <HomeOutlined
                  style={{ color: "#4f4d4d", fontSize: "25px" }}
                  onClick={() => handHome()}
                />

                <Badge dot={true}>
                  <AvataAnt
                    size={43}
                    icon={<BellOutlined />}
                    onClick={openNotification}
                  />
                </Badge>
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
          <DockIcon>
            <DockIconButton aria-label="Settings">
              <HomeOutlined
                style={{ color: "#4f4d4d", fontSize: "20px" }}
                onClick={() => handHome()}
              />
            </DockIconButton>
          </DockIcon>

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
        {/* <Route path="/login" element={<LoginPage />} /> */}
        {/* 登录页 */}
        <Route path="/monitoring" element={<MonitoringPage />} />
        <Route path="/overviewHistory" element={<OverviewHistory />} />
        {/* 交付页面 */}
        <Route path="/delivery" element={<Delivery />} />
        {/* 社区也米啊吗 */}
        <Route path="/community" element={<CommunityPage />} />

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
