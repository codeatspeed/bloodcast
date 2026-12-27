// Importing 'bloodcast' in a page defines the <blood-cast> element and the global `BloodCast`.
export function create(src: Source, element: HTMLElement, options?: Options): Player
export const BloodCast: BloodCastClass
export default BloodCast

type Json = Record<string, unknown>
type Data = string | ArrayBuffer | Uint8Array | Response | Json | unknown[]

export type Source = string | { url: string; fetchOpts?: RequestInit } | { data: Data | Promise<Data> | (() => Data | Promise<Data>) }
export type Location = number | string | { marker: number | 'prev' | 'next' }

/** The options of asciinema-player, and a few of our own. */
export interface Options {
  cols?: number
  rows?: number
  autoplay?: boolean
  autoPlay?: boolean
  loop?: boolean | number
  startAt?: number | string
  speed?: number
  idleTimeLimit?: number
  theme?: string
  poster?: string
  audioUrl?: string
  fit?: 'width' | 'height' | 'both' | 'none' | false
  controls?: boolean | 'auto'
  keystrokeOverlay?: boolean
  markers?: (number | [number, string])[]
  pauseOnMarkers?: boolean
  terminalFontSize?: string
  terminalFontFamily?: string
  terminalLineHeight?: number
  cursorMode?: 'blinking' | 'steady' | 'hidden'
  /** Draws a window frame with the title. */
  chrome?: boolean
  /** Leaves the page address alone. */
  noHash?: boolean
  /** Where bloodcast.wasm is. By default next to the script. */
  wasmUrl?: string
}

export interface Hit { t: number; ev: number; row: number; snippet: string }

export interface BloodCastElement extends HTMLElement {
  play(): Promise<void>
  pause(): void
  seek(to: Location): Promise<void>
  search(query: string, limit?: number): Hit[]
  stepFrame(delta?: number): void
  exportSvg(): string
  getCurrentTime(): number
  getDuration(): number | null
  loadBytes(cast: Uint8Array, wasm?: Uint8Array): Promise<void>
}

export interface Player {
  el: BloodCastElement
  play(): Promise<void>
  pause(): void
  seek(to: Location): Promise<void>
  getCurrentTime(): number
  getDuration(): number | null
  dispose(): void
  addEventListener(name: 'play' | 'playing' | 'pause' | 'ended', handler: () => void): void
  addEventListener(name: 'input', handler: (e: { data: string }) => void): void
  addEventListener(name: 'marker', handler: (e: { index: number; time: number; label: string }) => void): void
  addEventListener(name: 'error', handler: (e: { name: string; message: string }) => void): void
}

export interface BloodCastClass {
  new (): BloodCastElement
  create(src: Source, element: HTMLElement, options?: Options): Player
  wasmUrl?: string
}

declare global {
  var BloodCast: BloodCastClass
  interface HTMLElementTagNameMap { 'blood-cast': BloodCastElement }
}
