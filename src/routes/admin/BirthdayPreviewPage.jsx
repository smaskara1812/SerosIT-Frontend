import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Cake } from 'lucide-react'
import BirthdayGreeting from '@/components/BirthdayGreeting'
import { Button } from '@/components/ui/button'

// A look at the birthday celebration before it is switched on for everyone. Plays it for any name, saves nothing, and is not linked from the menu.
export default function BirthdayPreviewPage() {
  const [params] = useSearchParams()
  const [name, setName] = useState(params.get('name') || 'Soham')
  const [playing, setPlaying] = useState(false)
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 py-10">
      <h1 className="flex items-center gap-2 text-xl font-bold"><Cake className="h-5 w-5" aria-hidden /> Birthday celebration preview</h1>
      <p className="text-sm text-muted-foreground">Plays the greeting a person will see on their birthday, the first time they sign in that day. This is only a preview: nothing is saved and nobody is notified.</p>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        First name to show
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring" />
      </label>
      <Button onClick={() => setPlaying(true)} disabled={!name.trim()}>Play the celebration</Button>
      {playing && <BirthdayGreeting name={name.trim()} onClose={() => setPlaying(false)} />}
    </div>
  )
}
