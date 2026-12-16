import { useEffect, useRef, useState } from 'react'

/**
 * Voice → text with the browser's speech recognition (Chrome on Android / Windows, Safari).
 * In Chrome the audio is recognised by Google's service, so it needs the internet.
 * Where it is not available the microphone button is simply not shown.
 */
interface Rec {
  lang: string
  /** on-device recognition (Chrome 139+): works offline once the language pack is installed */
  processLocally?: boolean
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult:
    | ((e: {
        resultIndex: number
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
      }) => void)
    | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable'
type RecCtor = (new () => Rec) & {
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<Availability>
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>
}

const ctor = (): RecCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const speechSupported = () => typeof window !== 'undefined' && !!ctor()

const LANGS: Record<string, string> = { uk: 'uk-UA', ru: 'ru-RU', en: 'en-US' }

/** can this language be recognised on the device (offline)? asks to download the pack when possible */
async function localStatus(C: RecCtor, lang: string): Promise<Availability> {
  if (!C.available) return 'unavailable'
  try {
    const st = await C.available({ langs: [lang], processLocally: true })
    // get it ready for the next time there is no internet (needs the internet now)
    if (st === 'downloadable' && navigator.onLine && C.install)
      void C.install({ langs: [lang], processLocally: true }).catch(() => false)
    return st
  } catch {
    return 'unavailable'
  }
}

/** for Settings: is offline voice input possible in this language on this device */
export async function offlineVoiceStatus(language: string): Promise<Availability> {
  const C = ctor()
  return C ? localStatus(C, LANGS[language] ?? 'uk-UA') : 'unavailable'
}

export function useSpeech(language: string) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const rec = useRef<Rec | null>(null)

  useEffect(() => () => rec.current?.abort(), [])

  const start = async (onFinal: (text: string) => void) => {
    const C = ctor()
    if (!C || listening) return
    const lang = LANGS[language] ?? 'uk-UA'
    // online: Google's recognition (best quality); offline: the on-device pack, if this phone has one
    const local = await localStatus(C, lang)
    if (!navigator.onLine && local !== 'available') {
      setError(local === 'downloadable' || local === 'downloading' ? 'offline-pack' : 'network')
      return
    }
    const r = new C()
    r.lang = lang
    if (!navigator.onLine && local === 'available') r.processLocally = true
    r.interimResults = true
    r.continuous = false
    r.maxAlternatives = 1
    let finalText = ''
    r.onresult = (e) => {
      let live = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!
        if (res.isFinal) finalText += res[0]!.transcript
        else live += res[0]!.transcript
      }
      setInterim(finalText + live)
    }
    r.onerror = (e) => setError(e.error)
    r.onend = () => {
      setListening(false)
      setInterim('')
      rec.current = null
      if (finalText.trim()) onFinal(finalText.trim())
    }
    setError(null)
    setInterim('')
    rec.current = r
    setListening(true)
    try {
      r.start()
    } catch {
      setListening(false)
    }
  }

  const stop = () => rec.current?.stop()

  return { supported: speechSupported(), listening, interim, error, start, stop }
}
