import { useCallback, useRef } from "react";
import {
  SettingOutlined,
  HomeOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";
import { ChevronRight, ChevronLeft } from "lucide-react";
import {
  Dock,
  AnimatedThemeToggler,
  Avatar,
  DockIcon,
  DockIconButton,
} from "../../components";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import "./HeaderDock.css"; // 自定义样式文件

export interface HeaderDockProps {}
export function HeaderDock({}: HeaderDockProps) {
  const appRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { messages = [], requirements = [] } = {} as {
    messages?: Message[];
    requirements?: Requirement[];
  };
  const handHome = useCallback(() => {
    if (location && location.pathname == "/") {
      return;
    } else {
      navigate("/", {
        state: { messages, requirements },
      });
    }
  }, [navigate, messages, requirements]);
  const handleOverview = useCallback(() => {
    navigate("/overviewHistory", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);
  return (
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
          <SettingOutlined />
        </DockIconButton>
      </DockIcon>
      <DockIcon>
        <DockIconButton aria-label="History" onClick={() => handleOverview()}>
          <ClockCircleOutlined />
        </DockIconButton>
      </DockIcon>

      <DockIcon>
        <DockIconButton aria-label="History" onClick={() => handHome()}>
          <HomeOutlined />
        </DockIconButton>
      </DockIcon>

      <DockIcon>
        <AnimatedThemeToggler />
      </DockIcon>
    </Dock>
  );
}

export default HeaderDock;
