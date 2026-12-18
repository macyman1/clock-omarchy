import { Sheet, Toggle, useUI } from './ui'

export function Preferences({ close }: { close: () => void }) {
  const { settings, update } = useUI()
  return <Sheet title="Settings" close={close}>
    <div className="grouped">
      <div className="option">24-hour time
        <Toggle label="24-hour time" checked={settings.hour24} change={hour24 => update({hour24})} />
      </div>
      <div className="option">Show seconds
        <Toggle label="Show seconds" checked={settings.seconds} change={seconds => update({seconds})} />
      </div>
      <div className="option">Reduce motion
        <Toggle label="Reduce motion" checked={settings.reducedMotion} change={reducedMotion => update({reducedMotion})} />
      </div>
    </div>
    <p className="subnote">System reduced motion is always respected.</p>
  </Sheet>
}
