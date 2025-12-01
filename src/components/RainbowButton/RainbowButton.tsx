import React from 'react'
import { cn } from '@/lib/utils'
import './RainbowButton.css'

interface RainbowButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode
}

export function RainbowButton({
  children,
  className,
  ...props
}: RainbowButtonProps) {
  return (
    <button
      className={cn('rainbow-button', className)}
      {...props}
    >
      {children}
    </button>
  )
}

export default RainbowButton
