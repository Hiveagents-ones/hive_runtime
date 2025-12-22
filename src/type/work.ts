export interface WorkProps {
  onClosePage: () => void;
  projectId?: number;
}

export interface DocItemProps {
  id: number;
  name: string;
  introduction: string;
  imgSrc: string;
  checked: boolean;
  url: string;
  size: number;
  type?: string;
  preview?: boolean;
}

/*
---------------------------------
  WorkPreview 预览页面
---------------------------------
*/
export interface WorkPreviewProps {
  onClosePage: () => void;
  projectId?: number;
  agentId?: number | null;
}

export interface TabItemProps {
  id: number;
  label: string;
  avatar: string;
  status: string;
  workerName?: string;
  workerPosition?: string;
  workerDescription?: string;
  workerDepartment?: string;
}

export interface WorkerPopupProps {
  visible: boolean;
  position: { x: number; y: number };
  workerInfo?: {
    name: string;
    position: string;
    description: string;
    department: string;
    avatar?: string;
  };
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}
