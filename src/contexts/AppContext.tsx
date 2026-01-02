import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  type ReactNode,
} from "react";
import type { ProjectListItem } from "@/api";

// 全局事件：触发登录弹窗
export const AUTH_REQUIRED_EVENT = "auth:required";

export function emitAuthRequired() {
  window.dispatchEvent(new CustomEvent(AUTH_REQUIRED_EVENT));
}

interface AppContextValue {
  headerHidden: boolean;
  setHeaderHidden: (hidden: boolean) => void;

  // 项目全局数据
  project: ProjectListItem | null;
  setProject: (project: ProjectListItem) => void;

  // 登录弹窗状态
  showLoginModal: boolean;
  setShowLoginModal: (show: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [headerHidden, setHeaderHiddenState] = useState(false);
  const [project, setProjectState] = useState<ProjectListItem | null>(null);
  const [showLoginModal, setShowLoginModalState] = useState(false);

  const setHeaderHidden = useCallback((hidden: boolean) => {
    setHeaderHiddenState(hidden);
  }, []);
  const setProject = useCallback((project: ProjectListItem | null) => {
    setProjectState(project);
  }, []);
  const setShowLoginModal = useCallback((show: boolean) => {
    setShowLoginModalState(show);
  }, []);

  // 监听 401 事件，显示登录弹窗
  useEffect(() => {
    const handleAuthRequired = () => {
      setShowLoginModalState(true);
    };
    window.addEventListener(AUTH_REQUIRED_EVENT, handleAuthRequired);
    return () => {
      window.removeEventListener(AUTH_REQUIRED_EVENT, handleAuthRequired);
    };
  }, []);

  const value: AppContextValue = {
    headerHidden,
    setHeaderHidden,
    project,
    setProject,
    showLoginModal,
    setShowLoginModal,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useAppContext must be used within AppProvider");
  }
  return context;
}
