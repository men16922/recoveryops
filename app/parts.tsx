import type { ReactNode } from 'react'
import { ArrowRight, Check, ChevronRight, LockKeyhole, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

export type Translate = (en: string, ko: string) => string
export function Action({
  id,
  children,
  onClick,
  tone = 'solid',
  arrow = true,
  disabled = false,
}: {
  id: string
  children: ReactNode
  onClick: () => void
  tone?: 'solid' | 'quiet' | 'outline'
  arrow?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      data-testid={id}
      className={'btn ' + tone}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
      {arrow && <ArrowRight size={18} />}
    </button>
  )
}
export function Line({ a, b, strong = false }: { a: ReactNode; b: ReactNode; strong?: boolean }) {
  return (
    <div className={strong ? 'line strong' : 'line'}>
      <span>{a}</span>
      <b>{b}</b>
    </div>
  )
}
export function Safe({ children }: { children: ReactNode }) {
  return (
    <p className="safe">
      <LockKeyhole size={15} />
      <span>{children}</span>
    </p>
  )
}
export function TextLink({
  id,
  children,
  onClick,
}: {
  id: string
  children: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" className="text-link" data-testid={id} onClick={onClick}>
      {children}
      <ChevronRight size={15} />
    </button>
  )
}
export function Progress({ index, t }: { index: number; t: Translate }) {
  return (
    <ol className="steps" aria-label={t('Order progress', '주문 진행 상태')}>
      {[t('Review', '확인'), t('Request', '요청'), t('Verify', '검증')].map((text, i) => (
        <li
          key={i}
          aria-current={i === index ? 'step' : undefined}
          className={i <= index ? 'active' : ''}
        >
          <span>{i < index ? <Check size={13} /> : i + 1}</span>
          {text}
        </li>
      ))}
    </ol>
  )
}
export function Dialog({
  title,
  children,
  close,
  t,
}: {
  title: string
  children: ReactNode
  close: () => void
  t: Translate
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">
        <header>
          <h2 id="dialog-title">{title}</h2>
          <button
            type="button"
            aria-label={t('Close', '닫기')}
            onClick={close}
            className="icon-btn"
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
