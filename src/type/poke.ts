export interface PokeProps {
  onClick?: (position: { x: number; y: number }) => void;
  className?: string;
  initialPosition?: {
    x: number;
    y: number;
  };
  visible: boolean;
}
export interface PokeChatProps {
  visible?: boolean;
  showChat?: boolean;
  showRecord?: boolean;
  onCloseChat?: () => void;
  onClose?: () => void;
  // 添加其他可能需要的props
  initialMessages?: messageProps[];
  onMessageSend?: (content: string) => void;
  onConfirmClick?: () => void;
  pokePosition: {
    x: number;
    y: number;
  };
  draggable?: boolean;
}

export interface messageProps {
  id: number;
  content: string;
  sender: string;
  avatar?: string;
}
