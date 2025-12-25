export interface projectItemProps {
  id: number;
  name: string;
  description: string;
  imgSrc: string;
  liked: boolean;
  tagList: string[];
  avatarList: string[];
}

export interface projectListProps {
  projectList: projectItemProps[];
}
