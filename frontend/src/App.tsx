import { Chat } from './screens/Chat'
import { PriceCheckForm } from './screens/PriceCheckForm'
import { PreviewPage } from './preview/PreviewPage'

// No router library: the chat is the main screen; /test is the manual price form (PLAN decision 25);
// /preview shows every UI state with fixture data (docs/DESIGN.md).
export default function App() {
  const path = window.location.pathname.replace(/\/$/, '')
  if (path === '/test') return <PriceCheckForm />
  if (path === '/preview') return <PreviewPage />
  return <Chat />
}
