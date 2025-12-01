import { ArrowRight, type LucideIcon } from 'lucide-react'
import './InteractiveHoverButton.css'

interface InteractiveHoverButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode
  /** Custom icon component, defaults to ArrowRight */
  icon?: LucideIcon
}

export function InteractiveHoverButton({
  children,
  className = '',
  icon: Icon = ArrowRight,
  ...props
}: InteractiveHoverButtonProps) {
  return (
    <button
      className={`interactive-hover-button ${className}`}
      {...props}
    >
      <div className="interactive-hover-button__content">
        <div className="interactive-hover-button__dot" />
        <span className="interactive-hover-button__text">{children}</span>
      </div>
      <div className="interactive-hover-button__hover-content">
        <span>{children}</span>
        <Icon size={16} />
      </div>
    </button>
  )
}
