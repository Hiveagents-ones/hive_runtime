export interface DocItemProps {
  id: number;
  name: string;
  introduction: string;
  imgSrc: string;
}

/*
---------------------------------
  WorkPreview 预览页面
---------------------------------
*/

export interface TabItemProps {
  id: number;
  label: string;
  avatar: string;
  status: number;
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
