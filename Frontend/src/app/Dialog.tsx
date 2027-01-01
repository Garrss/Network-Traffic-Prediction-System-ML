import { useId, type ComponentPropsWithRef, type RefObject } from 'react'

// Native showModal handles inert siblings, Escape and returning focus to the opener.
export function Dialog({ onKeyDown, onClose, onCancel, ...props }: ComponentPropsWithRef<'dialog'>) {
  // React propagates close/cancel from a nested modal to its parent.
  return <dialog {...props} onClose={event => {
    if (event.target === event.currentTarget) onClose?.(event)
  }} onCancel={event => {
    if (event.target === event.currentTarget) onCancel?.(event)
  }} onKeyDown={event => {
    onKeyDown?.(event)
    if ((event.target as Element).closest('dialog') !== event.currentTarget) return
    if (event.defaultPrevented || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return

    // Recalculate after asynchronous content or disabled controls change.
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]',
    )).filter(node => node.closest('dialog') === event.currentTarget && node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[inert]')
      && node.getClientRects().length && getComputedStyle(node).visibility === 'visible')
    const first = controls[0]
    const last = controls.at(-1)
    if (!first || !last) {
      event.preventDefault()
      return
    }
    if (event.target === event.currentTarget || event.target === (event.shiftKey ? first : last)) {
      event.preventDefault()
      const destination = event.shiftKey ? last : first
      destination.focus()
    }
  }} />
}

export function ConfirmDialog({ dialog, title, description, keep, onConfirm, onClose }: {
  dialog: RefObject<HTMLDialogElement | null>
  title: string
  description: string
  keep: string
  onConfirm: () => void
  onClose: () => void
}) {
  const id = useId()
  return <Dialog ref={dialog} aria-labelledby={id} aria-describedby={id + '-note'}
    className="panel m-auto w-[min(28rem,92%)] border border-divider shadow-xl" onClose={onClose}>
    <h3 id={id} className="text-subtitle">{title}</h3>
    <p id={id + '-note'} className="my-4 text-support">{description}</p>
    <div className="flex flex-wrap gap-2 max-sm:flex-col">
      <button type="button" className="button-secondary flex-1" onClick={() => dialog.current?.close()}>{keep}</button>
      <button type="button" className="button-primary grow" onClick={() => {
        dialog.current?.close()
        onConfirm()
      }}>Confirm cancellation</button>
    </div>
  </Dialog>
}
