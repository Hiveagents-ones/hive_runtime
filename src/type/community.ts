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

export interface agentItemProps {
  id: number;
  name: string;
  job: string;
  description: string;
  avatar: string;
  price: number;
  rate: string;
}
