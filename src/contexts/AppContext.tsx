import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

interface AppContextValue {
  headerHidden: boolean;
  setHeaderHidden: (hidden: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [headerHidden, setHeaderHiddenState] = useState(false);

  const setHeaderHidden = useCallback((hidden: boolean) => {
    setHeaderHiddenState(hidden);
  }, []);

  return (
    <AppContext.Provider value={{ headerHidden, setHeaderHidden }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used within AppProvider');
  }
  return context;
}
