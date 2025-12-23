export interface LoadingElementsProps {
  logo: HTMLElement | null;
  line: HTMLElement | null;
  round: HTMLElement | null;
  container: HTMLElement | null;
}

export interface AnimationConfigProps {
  totalDuration: number;
  delays: { logo: number; line: number; round: number };
  durations: { logo: number; line: number; round: number };
  glowStartTime: number;
  fadeOutTime: number;
  resetTime: number;
}
