import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { BuddyApi, BuddyState, MusicState, UsageSnapshot, WidgetPrefs } from '../shared/types'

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
  onState: subscribe<BuddyState>('buddy:state'),
  onMusic: subscribe<MusicState>('buddy:music'),
  setInteractive: (interactive) => ipcRenderer.send('buddy:interactive', interactive),
  drag: (active) => ipcRenderer.send('buddy:drag', active)
}

contextBridge.exposeInMainWorld('buddy', api)
