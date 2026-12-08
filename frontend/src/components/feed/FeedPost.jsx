import { useState } from 'react'
import EventCard from '../events/EventCard.jsx'
import ShareButton from '../events/ShareButton.jsx'
import Button from '../ui/Button.jsx'
import { eventPath } from '../../routes.js'
import './FeedPost.css'

function FeedPost({ event }) {
  const [imageFailed, setImageFailed] = useState(false)
  const path = eventPath(event.id)
  const showImage = event.image_url && !imageFailed

  return (
    <article className="feed-post" aria-label={event.title}>
      {showImage && (
        <img
          className="feed-post__image"
          src={event.image_url}
          alt=""
          loading="lazy"
          onError={() => setImageFailed(true)}
        />
      )}

      <EventCard event={event} to={path} headingLevel={2} />

      <div className="feed-post__actions">
        <Button to={path} size="sm">
          View event
        </Button>
        <ShareButton url={`${window.location.origin}${path}`} />
      </div>
    </article>
  )
}

export default FeedPost