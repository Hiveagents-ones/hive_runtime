export interface PokeProps {
  onClick: (position: { x: number; y: number }) => void;
  className?: string;
  initialPosition?: { x: number; y: number };
  visible?: boolean;
}
export interface PokeChatProps {
  visible?: boolean;
  showChat?: boolean;
  showRecord?: boolean;
  onCloseChat?: (dialogPosition?: { x: number; y: number }) => void;
  onClose?: () => void;
  initialMessages?: messageProps[];
  onMessageSend?: (content: string) => void;
  onConfirmClick?: () => void;
  pokePosition?: { x: number; y: number };
  draggable?: boolean;
  resizable?: boolean;
}

export interface messageProps {
  id: number;
  content: string;
  sender: string;
  avatar?: string;
}

export interface DialogPositionProps {
  x: number;
  y: number;
}

export interface DialogSizeProps {
  width: number;
  height: number;
}
