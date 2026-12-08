import Button from './Button.jsx'
import './AsyncState.css'

export function LoadingList({ count = 3, label = 'Loading...' }) {
  return (
    <>
      <p className="visually-hidden" role="status">
        {label}
      </p>
      <ul className="async-list" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <li key={index} className="async-skeleton" />
        ))}
      </ul>
    </>
  )
}

export function ErrorState({ title = "We couldn't load this right now", message, onRetry }) {
  return (
    <div className="async-state" role="alert">
      <h2>{title}</h2>
      <p>{message || 'The server might be busy or offline. Please try again in a moment.'}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="async-state">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}