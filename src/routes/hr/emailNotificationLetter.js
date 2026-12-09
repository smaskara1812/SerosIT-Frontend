export const MENU_KEY = 'hr.email_notification_letter'
export const API = '/api/hr/email-notification-letters/'
export const STATE = {
  draft: ['Not sent', 'bg-muted text-muted-foreground'],
  sent: ['Sent', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'],
  changed: ['Changed after sent', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'],
}
export const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '')
export const fmtDateTime = (v) => (v ? `${fmtDate(v)} ${new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : '')
