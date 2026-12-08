import FeedPost from '../components/feed/FeedPost.jsx'
import Button from '../components/ui/Button.jsx'
import { EmptyState, ErrorState, LoadingList } from '../components/ui/AsyncState.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { useNow } from '../hooks/useNow.js'
import { ROUTES } from '../routes.js'
import { getRecommendedEvents } from '../services/feedApi.js'
import { useSession } from '../services/session.js'
import { upcomingOnly } from '../utils/eventTiming.js'
import './ForYou.css'

function ForYou() {
  const session = useSession()
  const now = useNow()
  const { status, data, error, retry } = useAsync(getRecommendedEvents, Boolean(session))
  const events = status === 'success' ? upcomingOnly(data, now) : []

  return (
    <div className="container page-feed">
      <header className="page-feed__header">
        <h1>For you</h1>
        <p>Events picked for you around Thunder Bay.</p>
      </header>

      {!session && (
        <EmptyState
          title="Log in to see your feed"
          action={<Button to={ROUTES.login}>Log in</Button>}
        >
          Your recommendations appear here once you're logged in.
        </EmptyState>
      )}

      {session && status === 'loading' && <LoadingList label="Loading your recommendations..." />}

      {session && status === 'error' && (
        <ErrorState
          title="We couldn't load your feed"
          message={error?.message}
          onRetry={retry}
        />
      )}

      {session && status === 'success' && events.length === 0 && (
        <EmptyState
          title="Nothing to recommend yet"
          action={
            <Button to={ROUTES.search} variant="secondary">
              Find events
            </Button>
          }
        >
          Check back soon, or browse everything that's coming up.
        </EmptyState>
      )}

      {events.length > 0 && (
        <ul className="feed-list">
          {events.map((event) => (
            <li key={event.id}>
              <FeedPost event={event} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default ForYou