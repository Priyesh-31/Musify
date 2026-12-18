import { useEffect, useRef, useId } from 'react'
export default function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className={'modal ' + (wide ? 'modal-wide' : '')} aria-labelledby={headingId} onCancel={e => { e.preventDefault(); onClose() }}>
    <div className="modal-heading"><h2 id={headingId}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}>✕</button></div>
    {children}
  </dialog>
}
