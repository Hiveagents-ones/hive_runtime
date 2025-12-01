import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import './LiquidGlass.css';

type RefractionMode = 'standard' | 'prominent' | 'soft';

interface Position {
  x: number;
  y: number;
}

type CSSVarStyle = React.CSSProperties & Record<string, string | number | undefined>;

export interface LiquidGlassProps extends React.HTMLAttributes<HTMLDivElement> {
  /** 控制玻璃变形的强度，数值越大漂移越明显 */
  displacementScale?: number;
  /** 玻璃磨砂模糊程度，遵循 liquid-glass-react 语义，默认 0.08 */
  blurAmount?: number;
  /** 玻璃饱和度百分比 */
  saturation?: number;
  /** 色差强度，越大越有 RGB 散射感 */
  aberrationIntensity?: number;
  /** 弹性跟随程度，0 = 刚性，越大越柔顺 */
  elasticity?: number;
  /** 圆角像素值 */
  cornerRadius?: number;
  /** 内边距，传入任意合法的 CSS padding */
  padding?: string;
  /** 适配浅色背景时微调边缘亮度 */
  overLight?: boolean;
  /** 让玻璃跟随其他容器的鼠标 */
  mouseContainer?: React.RefObject<HTMLElement | null> | null;
  /** 不同折射风格 */
  mode?: RefractionMode;
  /** 直接传入全局鼠标坐标 */
  globalMousePos?: Position;
  /** 在计算坐标时偏移 */
  mouseOffset?: Position;
}

export function LiquidGlass({
  children,
  className,
  displacementScale = 70,
  blurAmount = 0.08,
  saturation = 140,
  aberrationIntensity = 2,
  elasticity = 0.18,
  cornerRadius = 22,
  padding,
  overLight = false,
  mouseContainer = null,
  mode = 'standard',
  globalMousePos,
  mouseOffset,
  style,
  ...rest
}: LiquidGlassProps) {
  const glassRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<Position>({ x: 0.5, y: 0.5 });
  const motionRef = useRef<Position>({ x: 0.5, y: 0.5 });
  const [renderPos, setRenderPos] = useState<Position>({ x: 0.5, y: 0.5 });
  const [isHovering, setIsHovering] = useState(false);
  const [isPressing, setIsPressing] = useState(false);

  const clamp = useCallback(
    (value: number, min: number, max: number) => Math.min(max, Math.max(min, value)),
    []
  );

  const updateTarget = useCallback(
    (clientX: number, clientY: number) => {
      const container = mouseContainer?.current ?? glassRef.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const offsetX = mouseOffset?.x ?? 0;
      const offsetY = mouseOffset?.y ?? 0;

      const x = clamp((clientX - rect.left - offsetX) / rect.width, 0, 1);
      const y = clamp((clientY - rect.top - offsetY) / rect.height, 0, 1);

      targetRef.current = { x, y };
    },
    [mouseContainer, mouseOffset, clamp]
  );

  useEffect(() => {
    const container = mouseContainer?.current ?? glassRef.current;
    if (!container) return;

    const handleMove = (event: PointerEvent) => updateTarget(event.clientX, event.clientY);
    const handleLeave = () => {
      targetRef.current = { x: 0.5, y: 0.5 };
      setIsHovering(false);
      setIsPressing(false);
    };

    container.addEventListener('pointermove', handleMove);
    container.addEventListener('pointerleave', handleLeave);
    return () => {
      container.removeEventListener('pointermove', handleMove);
      container.removeEventListener('pointerleave', handleLeave);
    };
  }, [mouseContainer, updateTarget]);

  useEffect(() => {
    if (!globalMousePos) return;
    updateTarget(globalMousePos.x, globalMousePos.y);
  }, [globalMousePos, updateTarget]);

  // 弹性插值：保留形变跟随，但高光位置固定
  useEffect(() => {
    let raf = 0;
    const stiffness = clamp(elasticity, 0.05, 0.45);

    const animate = () => {
      const { x: targetX, y: targetY } = targetRef.current;
      const nextX = motionRef.current.x + (targetX - motionRef.current.x) * (0.12 + stiffness);
      const nextY = motionRef.current.y + (targetY - motionRef.current.y) * (0.12 + stiffness);

      motionRef.current = { x: nextX, y: nextY };
      setRenderPos({ x: nextX, y: nextY });
      raf = window.requestAnimationFrame(animate);
    };

    raf = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(raf);
  }, [elasticity, clamp]);

  // 视觉参数：高光固定在中心
  const blurPx = useMemo(() => Math.max(4, blurAmount * 40), [blurAmount]);
  const saturationValue = useMemo(() => `${Math.max(80, saturation)}%`, [saturation]);
  const aberrationPx = useMemo(() => `${aberrationIntensity}px`, [aberrationIntensity]);
  const translateX = useMemo(
    () => ((renderPos.x - 0.5) * displacementScale).toFixed(2),
    [renderPos.x, displacementScale]
  );
  const translateY = useMemo(
    () => ((renderPos.y - 0.5) * displacementScale).toFixed(2),
    [renderPos.y, displacementScale]
  );
  const highlightRadius = useMemo(
    () => `${Math.max(180, Math.min(360, displacementScale * 3))}px`,
    [displacementScale]
  );
  const chromaRadius = useMemo(
    () => `${Math.max(150, Math.min(320, displacementScale * 2.5))}px`,
    [displacementScale]
  );
  const sheenRadius = useMemo(
    () => `${Math.max(220, Math.min(420, displacementScale * 4))}px`,
    [displacementScale]
  );

  const dynamicStyle: CSSVarStyle = {
    ...(style as React.CSSProperties),
    '--glass-x': '50%',
    '--glass-y': '50%',
    '--glass-shift-x': `${translateX}px`,
    '--glass-shift-y': `${translateY}px`,
    '--glass-blur': `${blurPx}px`,
    '--glass-saturation': saturationValue,
    '--glass-aberration': aberrationPx,
    '--glass-radius': `${cornerRadius}px`,
    '--glass-highlight-radius': highlightRadius,
    '--glass-chromatic-radius': chromaRadius,
    '--glass-sheen-radius': sheenRadius,
  };

  if (padding) {
    dynamicStyle['--glass-padding'] = padding;
  }

  const rootClass = cn(
    'liquid-glass',
    `liquid-glass--${mode}`,
    overLight && 'liquid-glass--light',
    isHovering && 'is-hover',
    isPressing && 'is-press',
    className
  );

  return (
    <div
      ref={glassRef}
      className={rootClass}
      style={dynamicStyle}
      onPointerEnter={(event) => {
        setIsHovering(true);
        updateTarget(event.clientX, event.clientY);
      }}
      onPointerLeave={() => {
        setIsHovering(false);
        setIsPressing(false);
      }}
      onPointerDown={() => setIsPressing(true)}
      onPointerUp={() => setIsPressing(false)}
      {...rest}
    >
      <div className="liquid-glass__surface">
        <div className="liquid-glass__sheen" aria-hidden="true" />
        <div className="liquid-glass__noise" aria-hidden="true" />
        <div className="liquid-glass__content">
          {children}
        </div>
      </div>
    </div>
  );
}

export default LiquidGlass;
