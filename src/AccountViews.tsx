// The screens of the optional sign-in (src/useAccount.ts): the grown-up button, "Who is playing?", and the
// question before 🏠 leaves an unfinished level.

import type { KpUi } from '@kidsplayground/ui'
import { useEffect, useRef, type RefObject } from 'react'
import type { Child, Me } from './accountClient'
import type { Strings } from './i18n'

/** The app's own "For grown-ups" button (kp-ui's look); a tap asks the shared question, then the panel. */
export function GrownUpsButton({ ui, t }: { ui: RefObject<KpUi | null>; t: Strings }) {
  return (
    <button type="button" className="kpui-chip kpui-grownups" onClick={() => ui.current?.openGrownUps()}>
      {t.grownUps}
    </button>
  )
}

/** "Who is playing?": the family's children from Kids Playground, or play without coins. */
export function WhoScreen({ me, t, onPick }: { me: Me; t: Strings; onPick: (c: Child | null) => void }) {
  return (
    <section className="stage center who">
      <p>🧒 {t.who}</p>
      <div className="choices">
        {me.children.map(c => <button key={c.id} className="btn primary" onClick={() => onPick(c)}>{c.nickname}</button>)}
      </div>
      <div className="choices">
        <button className="btn" onClick={() => onPick(null)}>{t.playSignedOut}</button>
      </div>
    </section>
  )
}

/** Asked before 🏠 or the sign-in hint leaves a level that is not finished. */
export function LeaveDialog({ t, onStay, onLeave }: { t: Strings; onStay: () => void; onLeave: () => void }) {
  const stay = useRef<HTMLButtonElement>(null)
  useEffect(() => stay.current?.focus(), [])
  return (
    <div className="dialog-back" onClick={onStay}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="leave-q" onClick={e => e.stopPropagation()} onKeyDown={e => e.key === 'Escape' && onStay()}>
        <p id="leave-q">{t.leaveQ}</p>
        <div className="choices">
          <button ref={stay} className="btn primary" onClick={onStay}>{t.stay}</button>
          <button className="btn" onClick={onLeave}>{t.leave}</button>
        </div>
      </div>
    </div>
  )
}
