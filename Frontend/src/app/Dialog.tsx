import type { ComponentPropsWithRef } from 'react'

// Native showModal handles inert siblings, Escape and returning focus to the opener.
export function Dialog({ onKeyDown, ...props }: ComponentPropsWithRef<'dialog'>) {
  return <dialog {...props} onKeyDown={event => {
    onKeyDown?.(event)
    if (event.defaultPrevented || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return

    // Recalculate after asynchronous content or disabled controls change.
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]',
    )).filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[inert]')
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
