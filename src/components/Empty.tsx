import type { ReactNode } from 'react'
import { Icon } from './Icon'
import s from './Empty.module.css'

/**
 * A quiet stand-in where a list has nothing to show: says why, and offers the one step that
 * brings content back when there is one. Grey, never amber: an empty list is not a problem.
 */
export function Empty({
  icon = 'search',
  title,
  body,
  action,
  tone,
}: {
  icon?: 'search' | 'alert' | 'check'
  title: string
  body?: ReactNode
  action?: { label: string; run: () => void }
  tone?: 'fail'
}) {
  return (
    <div className={`${s.empty} ${tone === 'fail' ? s.fail : ''}`} role="status">
      <span className={s.icon}>
        <Icon name={icon} size={15} />
      </span>
      <span className={s.title}>{title}</span>
      {body && <span className={s.body}>{body}</span>}
      {action && (
        <button className={s.action} onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
  )
}
