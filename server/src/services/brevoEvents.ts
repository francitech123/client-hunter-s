export interface EventEffect {
  message?: 'delivered' | 'failed';
  contact?: 'bounced' | 'invalid';
  suppress?: 'bounce' | 'spam' | 'unsubscribed';
}

/** Maps a Brevo transactional webhook event to what we should record. Unknown events change nothing. */
export function mapBrevoEvent(event: string): EventEffect {
  switch (event) {
    case 'delivered': return { message: 'delivered' };
    case 'hard_bounce': return { message: 'failed', contact: 'bounced', suppress: 'bounce' };
    case 'invalid_email': return { message: 'failed', contact: 'invalid', suppress: 'bounce' };
    case 'blocked': return { message: 'failed', contact: 'bounced' };
    case 'error': return { message: 'failed' };
    case 'spam': return { suppress: 'spam' };
    case 'unsubscribed': return { suppress: 'unsubscribed' };
    default: return {}; // soft_bounce, opened, click, deferred ... are ignored
  }
}
