export interface PokeChatProps {
  visible?: boolean;
  showChat?: boolean;
  showRecord?: boolean;
  onClose?: () => void;
  // 添加其他可能需要的props
  initialMessages?: messageProps[];
  onMessageSend?: (content: string) => void;
  onConfirmClick?: () => void;
}

export interface messageProps {
  id: number;
  content: string;
  sender: string;
  avatar?: string;
}
