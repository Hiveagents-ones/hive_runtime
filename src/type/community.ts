export interface projectItemProps {
  id: number;
  name: string;
  description: string;
  imgSrc: string;
  liked: boolean;
  tagList: string[];
  avatarList: string[];
}

export interface PositionProps {
  top: number;
  left: number;
  viewportTop: number;
  viewportLeft: number;
}

export interface projectListProps {
  projectList: projectItemProps[];
}

export interface projectDetailProps {
  showAgentDetail: boolean;
  onToggleAgentDetail: () => void;
}

export interface agentItemProps {
  id: number;
  name: string;
  job: string;
  description: string;
  avatar: string;
  price: number;
  rate: string;
}
