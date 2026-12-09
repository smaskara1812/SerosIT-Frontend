import { STATE } from './emailNotificationLetter'

export default function SentPill({ state }) {
  const [text, cls] = STATE[state] || STATE.draft
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{text}</span>
}
