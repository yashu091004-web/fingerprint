import FingerprintJS from '@fingerprintjs/fingerprintjs'
import { inject } from '@vercel/analytics'
import { rpc } from './config.js'

// Page views for the Vercel Analytics tab (only active once Analytics is enabled on the Vercel project).
inject()

// One row per page load in the Supabase visit log. visitor_id is the FingerprintJS hash,
// so the admin page can tell repeat visits from new people. IP and country are added by the server.
async function logVisit() {
  let visitorId = null
  try {
    const agent = await FingerprintJS.load({ monitoring: false })
    visitorId = (await agent.get()).visitorId
  } catch {
    /* still log the visit without an id */
  }
  await rpc(
    'log_visit',
    {
      p: {
        visitor_id: visitorId,
        user_agent: navigator.userAgent,
        language: navigator.language,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        screen: `${screen.width}x${screen.height}`,
        referrer: document.referrer || null,
        path: location.pathname,
      },
    },
    { keepalive: true },
  )
}

logVisit().catch(() => {})
