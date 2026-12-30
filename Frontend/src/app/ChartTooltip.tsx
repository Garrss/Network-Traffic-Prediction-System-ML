import { useEffect, type ComponentProps } from 'react'

type Props = ComponentProps<'div'> & { onDismiss: () => void }

export function ChartTooltip({ onDismiss, className, ...props }: Props) {
  useEffect(() => {
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') onDismiss()
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [onDismiss])

  return <div {...props} role="tooltip" className={'chart-tooltip ' + className} />
}
