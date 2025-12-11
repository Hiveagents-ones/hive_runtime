interface filesItemProps {
  id: number;
  name: string;
}
export interface fileListProps {
  id: number;
  type: string;
  name: string;
  expanded: boolean;
  files: filesItemProps[];
}
