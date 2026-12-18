// Vite eliminates both the hooks and the optional instrument panel in production.
export type Track = 'Tabs' | 'Drag' | 'Ring'
export function trace(name: Track, duration: number) {
  if (import.meta.env.MODE === 'development') {
    window.dispatchEvent(new CustomEvent('clock-trace', {detail:{name, duration}}))
  }
}
