export interface ProjectItemProps {
  id: number;
  imgSrc: string;
  name: string;
  description: string;
  tagList: string[];
  avatarList: string[];
  liked: boolean;
  isHovered?: boolean;
  isActive?: boolean;
  onClick?: (id: number, e: React.MouseEvent) => void;
  onLikeClick?: (id: number, e: React.MouseEvent) => void;
}
