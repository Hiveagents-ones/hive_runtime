import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import type { ProjectListItem, Task } from "@/api";
interface AppContextValue {
  headerHidden: boolean;
  setHeaderHidden: (hidden: boolean) => void;

  // 项目全局数据
  project: ProjectListItem | null;
  setProject: (project: ProjectListItem) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [headerHidden, setHeaderHiddenState] = useState(false);
  const [project, setProjectState] = useState<ProjectListItem | null>(null);

  const setHeaderHidden = useCallback((hidden: boolean) => {
    setHeaderHiddenState(hidden);
  }, []);
  const setProject = useCallback((project: ProjectListItem | null) => {
    setProjectState(project);
  }, []);

  const value: AppContextValue = {
    headerHidden,
    setHeaderHidden,
    project,
    setProject,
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
