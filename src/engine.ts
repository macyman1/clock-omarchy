import { useEffect, useRef, useState } from 'react'
import { Channel, invoke } from '@tauri-apps/api/core'
import { defaults, type Alarm, type AlarmControls, type AlarmInput, type Alert, type AlertAction, type Countdown,
  type Settings, type Sound, type TimerAction, type TimerControls, type Watch, type WatchAction } from './model'
import { syncMonotonic } from './time'

type Request =
  | { type:'get' }
  | { type:'settings', value:Settings }
  | { type:'watch', action: WatchAction }
  | { type:'timer', action:TimerAction, id:number }
  | { type:'createTimer', durationMs:number, sound:Sound }
  | { type:'saveAlarm', input:AlarmInput, id?:number }
  | { type:'enableAlarm', id:number, enabled:boolean }
  | { type:'deleteAlarm', id:number }
  | { type:'preview', sound:Sound }
  | { type:'alert', id:number, action:AlertAction }
type State = {watch:Watch,timers:Countdown[],alarms:Alarm[],settings:Settings,alerts:Alert[]}
type Snapshot = {
  state:State
  now:{wall:number,boot:number}
  revision:number
  instance:string
  warning:string|null
  createdId:number|null
}
type Reply = {kind:'view', view:Snapshot}|{kind:'error', message:string}

// Keep one subscription and serialize writes. Projection into the UI is always
// from a confirmed engine revision, except for immediate feedback on settings.
export function useEngine() {
  const [view,setView] = useState<Snapshot>()
  const [problem,report] = useState('')
  const [offline,setOffline] = useState('')
  const [settings,setSettings] = useState(defaults)
  const local = useRef(settings)
  const staged = useRef(0)
  const last = useRef<Snapshot | undefined>(undefined)
  const queue = useRef(Promise.resolve())
  function accept(snap:Snapshot, push=false) {
    const previous=last.current
    if (previous && (previous.instance !== snap.instance ? !push : previous.revision > snap.revision)) return
    syncMonotonic(snap.now.boot)
    if (previous && previous.revision===snap.revision && previous.instance===snap.instance) return
    last.current=snap
    setView(snap)
    if (!staged.current) {
      local.current=snap.state.settings
      setSettings(local.current)
    }
  }
  function send(request:Request) {
    const result = queue.current.then(() => invoke<Snapshot>('engine',{request})).then(snap => {
      accept(snap)
      return snap
    }).catch(e => {
      report(String(e))
      return undefined
    })
    queue.current=result.then(() => {})
    return result
  }
  useEffect(() => {
    const channel=new Channel<Reply>()
    channel.onmessage=reply=>{
      if (reply.kind==='error') {setOffline(reply.message); return}
      setOffline('')
      accept(reply.view,true)
    }
    void invoke('follow',{onEvent:channel}).catch(e=>setOffline(String(e)))
    const refresh=() => { if (!document.hidden) void send({type:'get'}) }
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('focus',refresh)
    return () => {
      document.removeEventListener('visibilitychange',refresh)
      window.removeEventListener('focus',refresh)
    }
  },[])
  useEffect(() => {
    if (!problem) return
    const id=window.setTimeout(()=>report(''),5000)
    return ()=>clearTimeout(id)
  },[problem])
  function update(patch:Partial<Settings>) {
    local.current={...local.current,...patch}
    setSettings(local.current)
    staged.current++
    void send({type:'settings',value:local.current}).finally(()=>{
      staged.current--
      if (!staged.current && last.current){
        local.current=last.current.state.settings
        setSettings(local.current)
      }
    })
  }
  const alarm:AlarmControls={
    alarms:view?.state.alarms ?? [],
    enable:(id,enabled)=>{void send({type:'enableAlarm',id,enabled})},
    save:async (input,id)=>!!await send({type:'saveAlarm',id,input}),
    remove:id=>{void send({type:'deleteAlarm',id})},
  }
  const timer:TimerControls={
    timers:view?.state.timers ?? [],
    create: async(durationMs,sound)=>(await send({type:'createTimer',durationMs,sound}))?.createdId ?? 0,
    control:(id,action)=>{void send({type:'timer',id,action})}
  }
  return {
    settings,update,
    ready:!!view,
    error:offline ? 'Reconnecting to Clock. ' + offline : problem || view?.warning,
    watch:view?.state.watch ?? {elapsedMs:0,since:null,laps:[]},
    onWatch:(action:WatchAction)=>{void send({type:'watch',action})},
    alarm,timer,alert:view?.state.alerts[0],
    act:(id:number,action:AlertAction)=>{void send({type:'alert',id,action})},
    preview:(sound:Sound)=>{void send({type:'preview',sound})},
  }
}
