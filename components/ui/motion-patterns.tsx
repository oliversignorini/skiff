'use client'

import {
  useEffect,
  useOptimistic,
  useRef,
  useTransition,
  type ComponentProps,
  type ReactNode,
  type WheelEvent,
} from 'react'
import { animate, motion, useAnimate, useMotionValue, useReducedMotion } from 'motion/react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogOverlay, DialogPortal } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

// The kit's own timing, not new numbers: the primitives' 200ms ease-out (duration-200, used by IconSwap) for small
// feedback, and the site's reveal (0.6s, GSAP power3.out in components/home-motion.tsx) for anything entering the page.
const REVEAL = { duration: 0.6, ease: [0.215, 0.61, 0.355, 1] } as const
const SETTLE = { type: 'spring', stiffness: 400, damping: 30 } as const

export interface ConfirmButtonProps extends ComponentProps<typeof Button> {
  /** Change this (a counter or a timestamp) each time the action succeeds: the button pulses once. */
  confirmedAt?: number
}

/** A Button that pulses once on success. Under reduced motion it doesn't move; pair it with a label change. */
export function ConfirmButton({ confirmedAt, ...props }: ConfirmButtonProps) {
  const [scope, run] = useAnimate<HTMLButtonElement>()
  const reduce = useReducedMotion()
  useEffect(() => {
    if (confirmedAt && !reduce)
      run(scope.current, { scale: [1, 1.08, 1] }, { duration: 0.4, ease: 'easeOut' })
  }, [confirmedAt, reduce, run, scope])
  return <Button ref={scope} {...props} />
}

export interface IconSwapProps {
  /** false shows `from`, true shows `to`. */
  swapped: boolean
  from: ReactNode
  to: ReactNode
  className?: string
}

const iconShown = 'opacity-100 scale-100 blur-none'
const iconHidden = 'opacity-0 scale-25 blur-xs'

/** Two icons in one spot, crossfaded with scale and blur. Under reduced motion they swap at once. */
export function IconSwap({ swapped, from, to, className }: IconSwapProps) {
  return (
    <span
      className={cn(
        'inline-grid place-items-center *:col-start-1 *:row-start-1 *:transition-[opacity,scale,filter] *:duration-200 *:ease-out motion-reduce:*:transition-none',
        className
      )}
    >
      <span aria-hidden={swapped} className={cn('inline-flex', swapped ? iconHidden : iconShown)}>
        {from}
      </span>
      <span aria-hidden={!swapped} className={cn('inline-flex', swapped ? iconShown : iconHidden)}>
        {to}
      </span>
    </span>
  )
}

/** Content that wipes up out of a mask the first time it scrolls into view, instead of fading. */
export function MaskReveal({
  className,
  children,
  delay = 0,
}: {
  className?: string
  children: ReactNode
  delay?: number
}) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      // The server can't know the reader's setting, so the hidden start is always rendered; reduced motion just skips the wipe.
      initial={{ clipPath: 'inset(0 0 100% 0)', y: 12 }}
      whileInView={{ clipPath: 'inset(0 0 0% 0)', y: 0 }}
      viewport={{ once: true }}
      transition={reduce ? { duration: 0 } : { ...REVEAL, delay }}
    >
      {children}
    </motion.div>
  )
}

const STRETCH = 64 // the furthest the content gives past an edge, in px

/** A scroll box that stretches a little past its ends on the wheel, then springs back. Keyboard scrolling is native. */
export function RubberBand({ className, children, ...props }: ComponentProps<'div'>) {
  const y = useMotionValue(0)
  const reduce = useReducedMotion()
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(settle.current), [])

  // shortcut: wheel only; touch keeps the platform's own overscroll, add a pointer handler if Android needs it.
  function onWheel(e: WheelEvent<HTMLDivElement>) {
    const el = e.currentTarget
    const past =
      (el.scrollTop <= 0 && e.deltaY < 0) ||
      (el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && e.deltaY > 0)
    if (reduce || !past) return
    // Each pixel past the edge costs more than the last, so the stretch never reaches STRETCH.
    const at = y.get()
    y.set(at - e.deltaY * 0.5 * (1 - Math.abs(at) / STRETCH))
    clearTimeout(settle.current)
    settle.current = setTimeout(() => animate(y, 0, SETTLE), 80)
  }

  return (
    <div
      tabIndex={0}
      onWheel={onWheel}
      className={cn(
        'overflow-y-auto overscroll-contain outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        className
      )}
      {...props}
    >
      <motion.div style={{ y }}>{children}</motion.div>
    </div>
  )
}

// The same classes as components/ui/dialog's DialogContent; only the overlay differs.
/** DialogContent that stages the focus: the page behind dims further and blurs, so only the dialog is in focus. */
export function StagedDialogContent({
  className,
  children,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPortal>
      <DialogOverlay className="bg-black/60 backdrop-blur-sm motion-reduce:animate-none" />
      <DialogPrimitive.Content
        className={cn(
          'fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none sm:max-w-lg',
          className
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close className="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4">
          <XIcon />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

export interface OptimisticToggleProps extends Omit<
  ComponentProps<typeof Button>,
  'onClick' | 'children'
> {
  pressed: boolean
  /** Save the new value and set `pressed` when it lands. Reject and the toggle flips back; report the error yourself. */
  onPressedChange: (pressed: boolean) => Promise<void>
  children: (pressed: boolean) => ReactNode
}

/** A toggle that flips the moment it's pressed, then waits for the save. Well under the 400ms people notice. */
export function OptimisticToggle({
  pressed,
  onPressedChange,
  children,
  ...props
}: OptimisticToggleProps) {
  const [shown, setShown] = useOptimistic(pressed)
  const [, start] = useTransition()
  const toggle = () =>
    start(async () => {
      setShown(!shown)
      await onPressedChange(!shown).catch(() => {}) // a rejection ends the transition and shows `pressed` again
    })
  return (
    <Button aria-pressed={shown} onClick={toggle} {...props}>
      {children(shown)}
    </Button>
  )
}
