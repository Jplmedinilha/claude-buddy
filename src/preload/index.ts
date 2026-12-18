import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { SettingsView } from '../shared/prefs'
import type { ShowLevel } from '../shared/workday'
import type { Away, FlightLook } from '../shared/flight'
import type { BuddyApi, CrewMember, MeetingState, MusicState, UsageSnapshot, WidgetPrefs } from '../shared/types'

/** Assina um canal main → renderer e devolve a função que cancela a assinatura. */
function subscribe<T>(channel: string) {
  return (cb: (value: T) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, value: T): void => cb(value)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

const api: BuddyApi = {
  ready: () => ipcRenderer.send('buddy:ready'),
  onPrefs: subscribe<WidgetPrefs>('buddy:prefs'),
  onUsage: subscribe<UsageSnapshot>('buddy:usage'),
  onCrew: subscribe<CrewMember[]>('buddy:crew'),
  onMusic: subscribe<MusicState>('buddy:music'),
  onMeeting: subscribe<MeetingState>('buddy:meeting'),
  onIntegration: subscribe<boolean>('buddy:integration'),
  onShow: subscribe<ShowLevel>('buddy:show'),
  setupIntegration: () => ipcRenderer.send('buddy:setup'),
  setInteractive: (interactive) => ipcRenderer.send('buddy:interactive', interactive),
  setAlwaysInteractive: (interactive) => ipcRenderer.send('buddy:interactive-always', interactive),
  drag: (active) => ipcRenderer.send('buddy:drag', active),
  showNews: () => ipcRenderer.send('buddy:news'),
  grab: (g) => ipcRenderer.send('buddy:grab', g),
  throwBuddy: (slot) => ipcRenderer.send('buddy:throw', slot),
  buddyHome: (slot, p) => ipcRenderer.send('buddy:home', slot, p),
  onAway: subscribe<Away>('buddy:away'),
  onFlight: subscribe<FlightLook>('buddy:flight'),
  flightReady: () => ipcRenderer.send('buddy:flight-ready'),
  onSettings: subscribe<SettingsView>('buddy:settings'),
  settingsReady: () => ipcRenderer.send('buddy:settings-ready'),
  set: (change) => ipcRenderer.send('buddy:set', change),
  settingsAction: (action) => ipcRenderer.send('buddy:settings-action', action),
  checkUpdates: () => ipcRenderer.invoke('buddy:check-updates'),
  guardTest: (text) => ipcRenderer.invoke('buddy:guard-test', text)
}

contextBridge.exposeInMainWorld('buddy', api)
